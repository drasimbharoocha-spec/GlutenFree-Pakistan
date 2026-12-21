import { search, lookupBarcode, displayStatus, summarize, allAssessed, applyChanges, mergeSnapshot, checkSnapshot, groupIngredients, staleness, sortEvidence } from './core.js';
import { STR } from './i18n.js';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
const ICON = { verified_gf:'✔', considered_gf:'◐', conditional:'⚠', contains_gluten:'✖', unverified:'?' };

const state = { native: /GlutenCheckAndroid/.test(navigator.userAgent), db: null, lang: 'en', city: '', tab: 'browse', query: '', category: '', saved: [], ack: false, cfg: {}, scan: null, msg: null, syncing: false, storageOk: true };
const t = k => STR[state.lang][k] ?? STR.en[k] ?? k;
const wReason = w => w.reason_key ? t('wr_' + w.reason_key) : ((state.lang === 'ur' && w.reason_ur) || w.reason || '');
const mailto = (subject, body) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(state.cfg.contact_email || '') ? `mailto:${state.cfg.contact_email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}` : null;
const bdi = s => `<bdi>${esc(s)}</bdi>`;
// Pick Urdu text when in Urdu mode; otherwise fall back to English and say so (never silently).
const loc = (o, f) => { const ur = o?.[f + '_ur']; return (state.lang === 'ur' && ur) ? { text: ur, fb: false } : { text: o?.[f], fb: state.lang === 'ur' && !!o?.[f] }; };
const nm = o => (state.lang === 'ur' && o.name_ur) ? o.name_ur : o.name_en;

// ---------- storage: IndexedDB, with in-memory fallback ----------
let idb = null;
const mem = new Map();
function openDb() {
  return new Promise(res => {
    try {
      const r = indexedDB.open('glutencheck', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => res(r.result);
      r.onerror = () => res(null);
    } catch { res(null); }
  });
}
const kvGet = k => new Promise(res => { if (!idb) return res(mem.get(k)); const q = idb.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result); q.onerror = () => res(undefined); });
const kvSet = (k, v) => new Promise(res => { if (!idb) { mem.set(k, v); state.storageOk = false; return res(); } const tx = idb.transaction('kv', 'readwrite'); tx.objectStore('kv').put(v, k); tx.oncomplete = res; tx.onerror = res; });

// ---------- formatting ----------
const fmtDate = d => d ? new Date(d).toLocaleDateString(state.lang === 'ur' ? 'ur-PK' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
const country = c => c ? (STR[state.lang]['c_' + c] || c) : t('unknown');
const badge = (status, small) => `<span class="badge s-${status}${small ? ' small' : ''}"><span class="ic" aria-hidden="true">${ICON[status]}</span>${esc(t('status_' + status))}</span>`;
const wBadge = () => `<span class="badge s-withdrawn"><span class="ic" aria-hidden="true">⛔</span>${esc(t('withdrawn'))}</span>`;

// ---------- views ----------
function card(item) {
  const s = summarize(item);
  let badges;
  if (item.review_state === 'pending') badges = `<span class="badge s-unverified"><span class="ic" aria-hidden="true">⌛</span>${esc(t('reviewPending'))}</span>`;
  else if (s.kind === 'withdrawn') badges = wBadge();
  else if (s.kind === 'varies') {
    badges = `<span class="badge s-unverified"><span class="ic" aria-hidden="true">≠</span>${esc(t('varies'))}</span>` +
      allAssessed(item).map(a => `<span class="muted">${esc(country(a.variant?.manufacturing_country))}</span>${badge(displayStatus(item, a.variant).status, true)}`).join('');
  } else badges = badge(s.status);
  if (s.anyWithdrawn && s.kind !== 'withdrawn') badges += wBadge();
  const sub = item.outlet ? `${bdi(item.outlet.business + ' · ' + item.outlet.branch)}` : esc(state.db.brands[item.brand_id]?.[state.lang === 'ur' ? 'name_ur' : 'name'] || state.db.brands[item.brand_id]?.name || '');
  return `<button class="card" data-open="${esc(item.id)}"><h3>${esc(nm(item))}</h3><div class="muted">${esc(t('type_' + item.item_type))}${sub ? ' · ' + sub : ''}</div><div class="row">${badges}</div></button>`;
}

function ingredientCard(hit) {
  const ing = hit.ingredient;
  const cls = { contains_gluten: 's-contains_gluten', potential_source: 's-conditional' }[ing.gluten_relevance] || 's-unverified';
  const used = hit.usedIn.map(u => `<li><button class="linkbtn" data-open="${esc(u.item.id)}">${esc(nm(u.item))}</button></li>`).join('');
  return `<div class="card static"><h3>${esc(t('ingredient'))}: ${esc(nm({ name_en: ing.canonical_name.replace(/_/g, ' '), name_ur: ing.name_ur }))}</h3>
    <div class="row"><span class="badge ${cls}">${esc(t('rel_' + ing.gluten_relevance))}</span></div><p class="muted">${(() => { const n = loc(ing, 'note'); return bdi(n.text) + (n.fb ? ` (${esc(t('englishOnly'))})` : ''); })()}</p>
    ${used ? `<p><strong>${esc(t('usedIn'))}</strong></p><ul class="plain">${used}</ul>` : ''}</div>`;
}

function targetBlock(item, a) {
  const d = displayStatus(item, a.variant);
  const asm = a.assessment, f = a.formulation, v = a.variant;
  const head = v ? `<h3>${esc(v.name)}${v.flavour && !v.name.includes(v.flavour) ? ' · ' + esc(v.flavour) : ''}</h3>` : '';
  const facts = v ? `<dl class="kv"><dt>${esc(t('madeIn'))}</dt><dd><strong>${esc(country(v.manufacturing_country))}</strong></dd><dt>${esc(t('market'))}</dt><dd>${esc(country(v.market_country))}</dd>
     <dt>${esc(t('pack'))}</dt><dd>${bdi(v.pack_size || '')}</dd><dt>${esc(t('barcode'))}</dt><dd dir="ltr">${esc(v.barcode || '—')}</dd></dl>` : '';
  const warn = d.withdrawn ? `<div class="banner danger">⛔ ${esc(t('withdrawnOn'))} ${esc(fmtDate(d.withdrawn.at))}: ${bdi(wReason(d.withdrawn))}</div>` : '';
  const reason = d.reason && !d.withdrawn ? `<p class="muted">${esc(t('reason_' + d.reason))}</p>` : '';
  const overdue = d.overdue ? `<div class="banner">⏰ ${esc(t('overdue'))}</div>` : '';
  const disc = d.discontinued ? `<span class="badge s-unverified small">${esc(t('discontinued'))}</span>` : '';
  const shown = !d.withdrawn && d.status;
  const showDetail = asm && !d.withdrawn && d.reason === null;   // never show rationale of a gated/downgraded assessment
  const field = (key, label) => { if (!asm?.[key]) return ''; const { text, fb } = loc(asm, key);
    return `<p><strong>${esc(label)}:</strong> ${bdi(text)}${fb ? ` <span class="muted">(${esc(t('englishOnly'))})</span>` : ''}</p>`; };
  const detail = showDetail ? field('rationale', t('why')) + field('conditions', t('conditions')) + field('limitations', t('limitations')) : '';
  const form = f ? `<dl class="kv"><dt>${esc(t('ingredients'))}</dt><dd>${bdi(f.ingredients_text) || '—'}</dd><dt>${esc(t('allergens'))}</dt><dd>${bdi(f.allergen_text) || '—'}</dd>
     <dt>${esc(t('claim'))}</dt><dd>${f.manufacturer_claim ? bdi(f.manufacturer_claim) : esc(t('noneDeclared'))}</dd><dt>${esc(t('crossContact'))}</dt><dd>${f.cross_contact ? bdi(f.cross_contact) : esc(t('unknown'))}</dd></dl>` : '';
  const ev = showDetail && asm.evidence?.length ? `<h3>${esc(t('evidence'))}</h3><ul class="plain">${sortEvidence(asm.evidence).map(e =>
    `<li><strong>${esc(t('ev_' + e.type))}</strong>${e.date ? ' · ' + esc(fmtDate(e.date)) : ''}<br>${e.url ? `<a href="${esc(e.url)}" rel="noopener noreferrer">${bdi(e.title)}</a>` : bdi(e.title)}</li>`).join('')}</ul>` : '';
  const dates = asm && !d.withdrawn ? `<p class="muted">${esc(t('reviewed'))}: ${esc(fmtDate(asm.reviewed_at))} · ${esc(t('nextReview'))}: ${esc(fmtDate(asm.next_review_at))}</p>` : '';
  return `<section class="target t-${d.withdrawn ? 'unverified' : d.status}">${head}${facts}<div class="row">${d.withdrawn ? wBadge() : badge(shown)}${disc}</div>
    ${!d.withdrawn ? `<p class="muted">${esc(t('def_' + d.status))}</p>` : ''}${warn}${reason}${overdue}${detail}${form}${ev}${dates}</section>`;
}

function detailView(item) {
  const saved = state.saved.includes(item.id);
  const brand = state.db.brands[item.brand_id];
  const out = item.outlet ? `<dl class="kv"><dt>${esc(t('outlet'))}</dt><dd>${bdi(item.outlet.business + ' · ' + item.outlet.branch)}</dd><dt>${esc(t('address'))}</dt><dd>${bdi(item.outlet.address)}</dd>
     <dt>${esc(t('sharedEq'))}</dt><dd>${item.outlet.shared_equipment === true ? esc(t('yes')) : item.outlet.shared_equipment === false ? esc(t('no')) : esc(t('unknown'))}</dd></dl>` : '';
  const itemWarn = item.withdrawn ? `<div class="banner danger">⛔ ${esc(t('withdrawnOn'))} ${esc(fmtDate(item.withdrawn.at))}: ${bdi(wReason(item.withdrawn))}</div>` : '';
  const med = ['medicine', 'cosmetic', 'personal_care'].includes(item.item_type) ? `<div class="banner">💊 ${esc(t('medNote'))}</div>` : '';
  const candidate = item.review_state === 'pending' ? item.candidate || {} : null;
  const candidatePanel = candidate ? `<div class="banner"><strong>${esc(t('reviewPending'))}</strong><p>${esc(t('candidateNoVerdict'))}</p>
    ${candidate.pack ? `<p><strong>${esc(t('pack'))}:</strong> ${esc(candidate.pack)}</p>` : ''}
    ${candidate.source_sheet ? `<p class="muted">${esc(t('candidateSource'))}: ${esc(candidate.source_sheet)}</p>` : ''}
    ${candidate.source_label ? `<p class="muted">${esc(t('candidateOriginalLabel'))}: ${esc(candidate.source_label)} (${esc(t('notAssessment'))})</p>` : ''}
    ${candidate.note ? `<p>${esc(candidate.note)}</p>` : ''}
    ${candidate.sources?.length ? `<p><strong>${esc(t('evidence'))}:</strong></p><ul class="plain">${candidate.sources.map(u => `<li><a href="${esc(Array.isArray(u) ? u[1] : u)}" target="_blank" rel="noopener noreferrer">${esc(Array.isArray(u) ? u[0] : u)}</a></li>`).join('')}</ul>` : ''}
  </div>` : '';
  return `<button class="linkbtn" data-back>← ${esc(t('back'))}</button>
    <h2>${esc(nm(item))}</h2><p class="muted">${esc(t('type_' + item.item_type))}${brand ? ' · ' + esc(state.lang === 'ur' ? brand.name_ur || brand.name : brand.name) : ''}</p>
    ${itemWarn}${med}${out}${candidatePanel}${candidate ? '' : allAssessed(item).map(a => targetBlock(item, a)).join('')}
    <div class="row"><button class="btn${saved ? ' ghost' : ''}" data-save="${esc(item.id)}">${esc(saved ? t('unsave') : t('save'))}</button>
    ${(() => { const m = mailto(`GlutenCheck report: ${item.name_en} (${item.id})`, `Item: ${item.name_en}\nID: ${item.id}\nData version: ${state.db.version}\n\nWhat is wrong:\n`); return m ? `<a class="btn ghost" href="${esc(m)}" style="display:inline-grid;place-items:center;text-decoration:none">${esc(t('report'))}</a>` : ''; })()}</div>`;
}

function ingGuideCard(ing) {
  const cls = { contains_gluten: 's-contains_gluten', potential_source: 's-conditional' }[ing.gluten_relevance] || 's-unverified';
  const n = loc(ing, 'note'), aliases = (ing.aliases || []).map(a => `<span class="alias"><bdi>${esc(a)}</bdi></span>`).join('');
  return `<div class="card static"><h3>${esc(nm({ name_en: ing.canonical_name.replace(/_/g, ' '), name_ur: ing.name_ur }))}${state.lang === 'ur' && ing.name_ur ? ` <span class="muted"><bdi>${esc(ing.canonical_name.replace(/_/g, ' '))}</bdi></span>` : ''}</h3>
    <p class="muted">${bdi(n.text)}${n.fb ? ` (${esc(t('englishOnly'))})` : ''}</p>${aliases ? `<div>${esc(t('alsoWritten'))}: ${aliases}</div>` : ''}</div>`;
}
function ingredientsView() {
  return `<p class="muted">${esc(t('ingGuideIntro'))}</p>` + groupIngredients(state.db).map(g => `<h3><span class="badge ${{ contains_gluten: 's-contains_gluten', potential_source: 's-conditional' }[g.relevance] || 's-unverified'}">${esc(t('rel_' + g.relevance))}</span></h3>${g.list.map(ingGuideCard).join('')}`).join('');
}
function aboutView() {
  const order = ['verified_gf', 'considered_gf', 'conditional', 'contains_gluten', 'unverified'];
  return `<h2>${esc(t('aboutTitle'))}</h2>${order.map(s => `<div class="card static"><div class="row">${badge(s)}</div><p>${esc(t('def_' + s))}</p></div>`).join('')}
    <h2>${esc(t('principles'))}</h2><ul class="plain"><li>${esc(t('p1'))}</li><li>${esc(t('p2'))}</li><li>${esc(t('p3'))}</li><li>${esc(t('p4'))}</li></ul>
    ${(() => { const s = state.db.review?.statement?.[state.lang]; return s ? `<h2>${esc(t('contentReviewTitle'))}</h2><p>${bdi(s)}</p>` : ''; })()}
    <h2>${esc(t('privacyTitle'))}</h2><p>${esc(t('privacyText'))}</p><h2>${esc(t('termsTitle'))}</h2><p>${esc(t('termsText'))}</p>
    ${(() => { const m = mailto('GlutenCheck: report a problem or suggest a product', `Data version: ${state.db.version}\n\n`); return m ? `<p><a href="${esc(m)}">${esc(t('reportGeneral'))}</a></p>` : ''; })()}
    <p class="muted">${esc(t('dataVersion'))}: ${esc(state.db.version ?? '')} · ${esc(state.db.generated_at?.slice(0, 10))}</p>`;
}

function resultsList(r) {
  if (r.barcode) return `<h2>${esc(t('barcode'))}</h2>${card(r.barcode.item)}`;
  const parts = [...r.ingredients.map(ingredientCard), ...r.items.map(x => card(x.item))];
  return parts.length ? `<p class="muted">${parts.length} ${esc(t('itemsFound'))}</p>${parts.join('')}` : `<div class="empty">${esc(t('noResults'))}</div>`;
}

function renderView() {
  const db = state.db, v = $('#view');
  const id = (location.hash.match(/^#\/item\/(.+)$/) || [])[1];
  if (id && db.items[decodeURIComponent(id)]) { v.innerHTML = detailView(db.items[decodeURIComponent(id)]); return; }
  if (state.query.trim()) { v.innerHTML = resultsList(search(db, state.query, { cityId: state.city || null })); return; }
  if (state.tab === 'about') { v.innerHTML = aboutView(); return; }
  if (state.tab === 'ing') { v.innerHTML = ingredientsView(); return; }
  if (state.tab === 'saved') {
    const items = state.saved.map(i => db.items[i]).filter(Boolean);
    v.innerHTML = items.length ? items.map(card).join('') : `<div class="empty">${esc(t('savedEmpty'))}</div>`; return;
  }
  if (state.tab === 'scan') {
    const sc = state.scan;
    v.innerHTML = `<p class="muted">${esc(t('scanHelp'))}</p><div class="searchrow"><input id="bc" type="text" inputmode="numeric" dir="ltr" placeholder="${esc(t('barcodePh'))}" value="${esc(sc?.code || '')}"><button class="btn" data-scan>${esc(t('scanBtn'))}</button></div>
      ${sc ? (sc.hit ? card(sc.hit.item) + `<p class="muted">${esc(sc.hit.variant.name)} · ${esc(t('madeIn'))} ${esc(country(sc.hit.variant.manufacturing_country))}</p>` : `<div class="banner">${esc(t('noBarcode'))}</div>`) : ''}`;
    return;
  }
  if (!Object.keys(db.items).length) { v.innerHTML = `<div class="empty">${esc(t('emptyCatalogue'))}</div><div class="row" style="justify-content:center"><button class="btn" data-tab="ing">${esc(t('tabIngredients'))}</button></div>`; return; }
  const cats = Object.values(db.categories).filter(c => Object.values(db.items).some(i => i.category === c.id));
  const items = Object.values(db.items).filter(i => (!state.category || i.category === state.category) && !(state.city && i.cities?.length && !i.cities.includes(state.city)))
    .sort((a, b) => a.name_en.localeCompare(b.name_en));
  v.innerHTML = `<div class="chips"><button class="chip" data-cat="" aria-pressed="${!state.category}">${esc(t('all'))}</button>${cats.map(c => `<button class="chip" data-cat="${esc(c.id)}" aria-pressed="${state.category === c.id}">${esc(nm(c))}</button>`).join('')}</div>${items.map(card).join('')}`;
}

function renderChrome() {
  const db = state.db, S = STR[state.lang];
  document.documentElement.lang = state.lang; document.documentElement.dir = S.dir; document.body.dir = S.dir;
  $('#appName').innerHTML = esc(t('app')) + (db.channel === 'preview' ? `<span class="pillmark">${esc(t('previewPill'))}</span>` : db.channel === 'dev' ? `<span class="pillmark">${esc(t('devPill'))}</span>` : '');
  $('#tagline').textContent = t('tagline'); $('#langBtn').textContent = S.otherLang;
  $('#q').placeholder = t('search'); $('#q').value = state.query;
  $('#citySel').innerHTML = `<option value="">${esc(t('allPk'))}</option>` + Object.values(db.cities).map(c => `<option value="${esc(c.id)}"${state.city === c.id ? ' selected' : ''}>${esc(nm(c))}</option>`).join('');
  $('#tabs').innerHTML = [['browse', 'tabBrowse'], ['ing', 'tabIngredients'], ['scan', 'tabScan'], ['saved', 'tabSaved'], ['about', 'tabAbout']].map(([k, l]) => `<button class="tab" role="tab" data-tab="${k}" aria-selected="${state.tab === k}">${esc(t(l))}</button>`).join('');
  const st = staleness(db);
  let b = db.sample ? `<div class="banner sample">${esc(t('sampleBanner'))}</div>` : '';
  if (db.review && !db.review.medical) b += `<div class="banner danger">${esc(t('reviewMedical'))}</div>`;
  if (db.review && !db.review.urdu && state.lang === 'ur') b += `<div class="banner">${esc(t('reviewUrdu'))}</div>`;
  if (db.needs_resync) b += `<div class="banner danger">${esc(t('syncResync'))}</div>`;
  if (st.level === 'stale') b += `<div class="banner danger">${esc(t('staleWarn'))}</div>`; else if (st.level === 'aging') b += `<div class="banner">${esc(t('agingWarn'))}</div>`;
  if (state.msg) b += `<div class="banner">${esc((state.msg.n != null ? state.msg.n + ' ' : '') + t(state.msg.key))}</div>`;
  $('#banners').innerHTML = b;
  $('#disclaimer').textContent = t('disclaimer');
  const ack = $('#ack'); ack.hidden = state.ack;
  if (!state.ack) { ack.innerHTML = `<div class="sheet"><h2 id="ackT">${esc(t('ackTitle'))}</h2><p>${esc(t('disclaimer'))}</p><p class="muted">${esc(t('privacyText'))}</p><div class="row"><button class="btn" data-ack>${esc(t('ackBtn'))}</button><button class="pill" type="button" data-lang>${esc(STR[state.lang].otherLang)}</button></div></div>`; ack.querySelector('[data-ack]')?.focus(); }
  const ago = st.level === 'never' ? t('neverSynced') : `${t('updatedAgo')}: ${st.days === 0 ? t('today') : st.days + ' ' + t('daysAgo')}`;
  $('#syncline').innerHTML = `${esc(ago)} · #${esc(db.cursor)} · ✓ ${esc(t('offlineReady'))} · <button class="linkbtn" data-sync ${state.syncing ? 'disabled' : ''}>${esc(state.syncing ? t('syncing') : t('syncNow'))}</button>`;
}
const render = () => { renderChrome(); renderView(); };

// ---------- sync ----------
async function sync() {
  if (state.syncing) return; state.syncing = true; state.msg = null; renderChrome();
  try {
    // In the Android app the bundled copy is the starting point; updates come from the hosted site.
    const base = state.native && /^(https:\/\/|http:\/\/(127\.0\.0\.1|localhost)[:/])/.test(state.cfg.remote_base || '') ? state.cfg.remote_base : '';
    const snap = await fetch(base + 'data/bundle.json', { cache: 'no-cache' });   // revalidate: an unchanged file costs a tiny 304, not a full download
    if (!snap.ok) throw new Error('http ' + snap.status);
    const remote = await snap.json();
    const chk = checkSnapshot(state.db, remote);
    if (!chk.ok) { state.msg = { key: 'syncRejected' }; state.syncing = false; return render(); }
    const m = mergeSnapshot(state.db, remote);
    state.db = m.db;
    let applied = 0, halted = null;
    const res = await fetch(base + 'data/changes.json', { cache: 'no-store' });          // optional incremental feed (dev / future server); 404 is normal
    if (res.ok) { const r = applyChanges(state.db, await res.json()); state.db = r.db; applied = r.log.applied.length; halted = r.log.halted; }
    if (!halted) state.db.synced_at = new Date().toISOString();                   // we reached the server and are up to date
    await kvSet('db', state.db);
    state.msg = halted ? { key: 'syncResync' } : applied ? { key: 'syncOk', n: applied } : m.changed ? { key: 'syncSnapshot' } : { key: 'syncNone' };
  } catch { state.msg = { key: 'syncOffline' }; }
  state.syncing = false; render();
}

const savePrefs = () => kvSet('prefs', { lang: state.lang, city: state.city, saved: state.saved, ack: state.ack });

// ---------- events ----------
document.addEventListener('click', async e => {
  const el = e.target.closest('[data-open],[data-back],[data-save],[data-tab],[data-cat],[data-scan],[data-sync],[data-ack],[data-lang],#langBtn'); if (!el) return;
  if (el.hasAttribute('data-ack')) { state.ack = true; render(); return savePrefs(); }
  if (el.id === 'langBtn' || el.hasAttribute('data-lang')) { state.lang = state.lang === 'en' ? 'ur' : 'en'; render(); return savePrefs(); }
  if (el.dataset.open) { location.hash = '#/item/' + encodeURIComponent(el.dataset.open); return; }
  if (el.hasAttribute('data-back')) { history.length > 1 ? history.back() : (location.hash = ''); return; }
  if (el.dataset.save) { const i = state.saved.indexOf(el.dataset.save); i < 0 ? state.saved.push(el.dataset.save) : state.saved.splice(i, 1); renderView(); return savePrefs(); }
  if (el.dataset.tab) { state.tab = el.dataset.tab; state.query = ''; location.hash = ''; return render(); }
  if (el.hasAttribute('data-cat')) { state.category = el.dataset.cat; return renderView(); }
  if (el.hasAttribute('data-scan')) { const code = $('#bc').value; state.scan = { code, hit: lookupBarcode(state.db, code) }; return renderView(); }
  if (el.hasAttribute('data-sync')) return sync();
});
$('#q').addEventListener('input', e => { state.query = e.target.value; if (location.hash) history.replaceState(null, '', location.pathname); renderView(); });
$('#citySel').addEventListener('change', e => { state.city = e.target.value; renderView(); savePrefs(); });
addEventListener('hashchange', renderView);

// ---------- boot (offline-first: local copy first, network only to refresh) ----------
(async function boot() {
  idb = await openDb();
  const prefs = await kvGet('prefs'); if (prefs) Object.assign(state, { lang: prefs.lang || 'en', city: prefs.city || '', saved: prefs.saved || [], ack: !!prefs.ack });
  try { const r = await fetch('config.json'); if (r.ok) state.cfg = await r.json(); } catch {}
  state.db = await kvGet('db');
  if (!state.db) { state.db = await (await fetch('data/bundle.json')).json(); await kvSet('db', state.db); }
  render();
  if ('serviceWorker' in navigator && !state.native) navigator.serviceWorker.register('sw.js').catch(() => {});   // the Android app bundles its own files
  if (navigator.onLine) sync();
})();
