import { search, lookupBarcode, displayStatus, summarize, allAssessed, applyChanges, mergeSnapshot, checkSnapshot, groupIngredients, staleness, sortEvidence } from './core.js';
import { STR } from './i18n.js';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
const ICON = { verified_gf:'✔', considered_gf:'◐', conditional:'⚠', contains_gluten:'✖', unverified:'?' };

const state = { native: /GlutenFreePakistanAndroid/.test(navigator.userAgent), db: null, lang: 'en', city: 'c_karachi', tab: 'home', query: '', category: '', saved: [], shopping: [], pantry: [], savedArticles: [], newsFilter: 'all', ack: false, cfg: {}, scan: null, barcodeScanning: false, barcodeError: '', barcodeBusy: false, barcodeLookupBusy: false, ocrBusy: false, ocrProgress: 0, ocrText: '', ocrHits: [], ocrError: '', msg: null, syncing: false, storageOk: true };
const SECTION_TABS = [['home','navHome'],['food','navProducts'],['outlets','navEat'],['scan','navScan'],['more','navMore']];
const t = k => STR[state.lang][k] ?? STR.en[k] ?? k;
const wReason = w => w.reason_key ? t('wr_' + w.reason_key) : ((state.lang === 'ur' && w.reason_ur) || w.reason || '');
const mailto = (subject, body) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(state.cfg.contact_email || '') ? `mailto:${state.cfg.contact_email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}` : null;
const bdi = s => `<bdi>${esc(s)}</bdi>`;

const OCR_SCRIPT = 'https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/tesseract.min.js';
const OCR_WORKER = 'https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/worker.min.js';
const OCR_CORE = 'https://cdn.jsdelivr.net/npm/tesseract.js-core@7.0.0';
const OCR_LANG = 'https://tessdata.projectnaptha.com/4.0.0';
let ocrLibraryPromise = null;
const BARCODE_SCRIPT = 'https://cdn.jsdelivr.net/npm/@zxing/browser@0.2.1/umd/zxing-browser.min.js';
let barcodeLibraryPromise = null;
let barcodeReader = null;
let barcodeControls = null;
function loadOcrLibrary() {
  if (window.Tesseract) return Promise.resolve(window.Tesseract);
  if (ocrLibraryPromise) return ocrLibraryPromise;
  ocrLibraryPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = OCR_SCRIPT; script.async = true; script.crossOrigin = 'anonymous';
    script.onload = () => window.Tesseract ? resolve(window.Tesseract) : reject(new Error('OCR library did not initialise.'));
    script.onerror = () => reject(new Error('Could not load the OCR library.'));
    document.head.appendChild(script);
  });
  return ocrLibraryPromise;
}
function loadBarcodeLibrary() {
  if (window.ZXingBrowser) return Promise.resolve(window.ZXingBrowser);
  if (barcodeLibraryPromise) return barcodeLibraryPromise;
  barcodeLibraryPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = BARCODE_SCRIPT; script.async = true; script.crossOrigin = 'anonymous';
    script.onload = () => window.ZXingBrowser ? resolve(window.ZXingBrowser) : reject(new Error('Barcode scanner did not initialise.'));
    script.onerror = () => reject(new Error('Could not load the barcode scanner.'));
    document.head.appendChild(script);
  });
  return barcodeLibraryPromise;
}
async function lookupBarcodeOnline(code) {
  const local = lookupBarcode(state.db, code);
  if (local) { state.scan = { code, hit: local, source: 'local' }; renderView(); return; }
  state.barcodeLookupBusy = true; state.scan = { code, hit: null, lookupState: 'loading' }; renderView();
  try {
    const fields = 'code,product_name,product_name_en,brands,quantity,ingredients_text,ingredients_text_en,allergens,traces,labels,labels_tags,countries,last_modified_t';
    const response = await fetch('https://world.openfoodfacts.org/api/v3.6/product/' + encodeURIComponent(code) + '.json?fields=' + fields, { headers: { Accept: 'application/json' }, cache: 'no-store' });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const payload = await response.json();
    if (payload.status !== 1 || !payload.product) state.scan = { code, hit: null, lookupState: 'not_found' };
    else { const p = payload.product; state.scan = { code, hit: null, lookupState: 'found', remote: { name: p.product_name || p.product_name_en || 'Unnamed product', brands: p.brands || '', quantity: p.quantity || '', ingredients: p.ingredients_text_en || p.ingredients_text || '', allergens: p.allergens || '', traces: p.traces || '', labels: p.labels || '', url: 'https://world.openfoodfacts.org/product/' + encodeURIComponent(code) } }; }
  } catch (error) { state.scan = { code, hit: null, lookupState: 'error' }; }
  finally { state.barcodeLookupBusy = false; renderView(); }
}
function remoteBarcodeCard(sc) { const p = sc.remote || {}; return '<div class="card static"><div class="row"><strong>' + esc(p.name) + '</strong><span class="badge s-unverified">External listing · unverified</span></div><p>' + esc(p.brands) + ' ' + esc(p.quantity) + '</p><p><b>Ingredients:</b> ' + esc(p.ingredients || 'Not supplied') + '</p><p><b>Allergens:</b> ' + esc(p.allergens || 'Not supplied') + '</p><p><b>Traces:</b> ' + esc(p.traces || 'Not supplied') + '</p><p class="muted">Crowdsourced product information is not gluten-free verification. Check the exact pack and manufacturer.</p><a href="' + esc(p.url) + '" target="_blank" rel="noopener noreferrer">View Open Food Facts record ↗</a></div>'; }
function barcodeWebSearchCard(code, failed = false) {
  const q = encodeURIComponent(String(code));
  const google = 'https://www.google.com/search?q=' + q + '+barcode+product';
  const bing = 'https://www.bing.com/search?q=' + q + '+barcode+product';
  const lookup = 'https://www.barcodelookup.com/' + q;
  const heading = failed ? 'The product database could not be reached.' : 'No product was listed in Open Food Facts.';
  return `<div class="banner">${heading} The barcode has not been assessed and this is not a gluten-free verdict.</div><div class="card static"><strong>Search the wider web for barcode ${esc(code)}</strong><p class="muted">These searches open external websites. Check that any result matches the exact product, country and pack.</p><p><a href="${google}" target="_blank" rel="noopener noreferrer">Search Google ↗</a></p><p><a href="${bing}" target="_blank" rel="noopener noreferrer">Search Bing ↗</a></p><p><a href="${lookup}" target="_blank" rel="noopener noreferrer">Check Barcode Lookup ↗</a></p></div>`;
}
function stopBarcodeScan(render = true) {
  try { barcodeControls?.stop?.(); } catch {}
  try { barcodeReader?.reset?.(); } catch {}
  barcodeControls = null;
  barcodeReader = null;
  if (state.barcodeScanning) state.barcodeScanning = false;
  if (render && state.tab === 'scan') renderView();
}
async function startBarcodeScan() {
  if (state.barcodeBusy || state.barcodeScanning) return;
  state.barcodeBusy = true; state.barcodeError = ''; renderView();
  try {
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) throw new Error('Camera access is not available in this browser context.');
    const ZXing = await loadBarcodeLibrary();
    const Reader = ZXing.BrowserMultiFormatReader;
    if (!Reader) throw new Error('Barcode reader is unavailable.');
    state.barcodeScanning = true;
    state.barcodeBusy = false;
    renderView();
    const video = $('#barcodeVideo');
    if (!video) throw new Error('Camera preview could not be opened.');
    video.setAttribute('playsinline', '');
    video.setAttribute('autoplay', '');
    video.muted = true;
    barcodeReader = new Reader();
    barcodeControls = await barcodeReader.decodeFromVideoDevice(undefined, video, result => {
      if (!result || !state.barcodeScanning) return;
      const raw = String(result.getText?.() || result.text || '');
      const digits = raw.replace(/\D/g, '');
      if (!/^\d{8,14}$/.test(digits)) {
        state.barcodeError = t('scanNotProductBarcode');
        const message = $('#barcodeCameraMessage');
        if (message) message.textContent = state.barcodeError;
        return;
      }
      stopBarcodeScan(false);
      lookupBarcodeOnline(digits);
      state.barcodeError = '';
      renderView();
    });
  } catch (error) {
    state.barcodeBusy = false;
    state.barcodeScanning = false;
    const message = String(error?.message || '');
    state.barcodeError = /denied|permission|notallowed/i.test(message) ? t('scanCameraDenied')
      : /notfound|notavailable|device/i.test(message) ? t('scanCameraUnavailable') : t('scanCameraError');
    renderView();
  }
}
function normaliseOcrText(value) {
  return String(value || '').normalize('NFKC').toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ').replace(/\s+/g, ' ').trim();
}
function findLabelIngredients(text) {
  const haystack = ` ${normaliseOcrText(text)} `;
  const found = [];
  for (const ingredient of Object.values(state.db?.ingredients || {})) {
    const terms = [String(ingredient.canonical_name || '').replace(/_/g, ' '), ...(ingredient.aliases || [])];
    const matches = [...new Set(terms.filter(term => {
      const normalised = normaliseOcrText(term);
      return normalised && haystack.includes(` ${normalised} `);
    }))];
    if (matches.length) found.push({ ingredient, matches });
  }
  return found.sort((a, b) => String(a.ingredient.canonical_name).localeCompare(String(b.ingredient.canonical_name)));
}
async function readLabelPhoto() {
  const file = $('#labelPhoto')?.files?.[0];
  if (!file) { state.ocrError = t('scanNoPhoto'); return renderView(); }
  if (!navigator.onLine) { state.ocrError = t('scanNeedsInternet'); return renderView(); }
  if (file.size > 15 * 1024 * 1024) { state.ocrError = t('scanOcrError'); return renderView(); }
  state.ocrBusy = true; state.ocrProgress = 0; state.ocrText = ''; state.ocrHits = []; state.ocrError = '';
  renderView();
  let worker = null;
  try {
    const Tesseract = await loadOcrLibrary();
    worker = await Tesseract.createWorker('eng', 1, {
      workerPath: OCR_WORKER, corePath: OCR_CORE, langPath: OCR_LANG,
      logger: message => {
        if (message.status === 'recognizing text') {
          state.ocrProgress = Math.round((message.progress || 0) * 100);
          const progress = $('#ocrProgress');
          if (progress) progress.textContent = `${state.ocrProgress}%`;
        }
      }
    });
    const result = await worker.recognize(file);
    state.ocrText = String(result?.data?.text || '').trim();
    state.ocrHits = findLabelIngredients(state.ocrText);
    if (!state.ocrText) state.ocrError = t('scanOcrError');
  } catch {
    state.ocrError = t('scanOcrError');
  } finally {
    if (worker) { try { await worker.terminate(); } catch {} }
    state.ocrBusy = false; renderView();
  }
}
// Pick Urdu text when in Urdu mode; otherwise fall back to English and say so (never silently).
const loc = (o, f) => { const ur = o?.[f + '_ur']; return (state.lang === 'ur' && ur) ? { text: ur, fb: false } : { text: o?.[f], fb: state.lang === 'ur' && !!o?.[f] }; };
const nm = o => (state.lang === 'ur' && o.name_ur) ? o.name_ur : o.name_en;

// ---------- storage: IndexedDB, with in-memory fallback ----------
let idb = null;
const mem = new Map();
function openDb() {
  return new Promise(res => {
    try {
      const r = indexedDB.open('glutenfreepakistan', 1);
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
  const summary=summarize(item);let badges;
  if(summary.kind==='withdrawn')badges=wBadge();else if(summary.kind==='varies')badges=`<span class="badge s-unverified">≠ ${esc(t('varies'))}</span>`+allAssessed(item).map(x=>badge(displayStatus(item,x.variant).status,true)).join('');else badges=badge(summary.status);
  const brand=state.db.brands[item.brand_id],sub=item.outlet?item.outlet.business+(item.outlet.branch?' · '+item.outlet.branch:''):(brand?.name||'');
  const photo=item.image_url?`<img class="product-thumb" src="${esc(item.image_url)}" alt="${esc(t('productPhoto'))}: ${esc(nm(item))}" loading="lazy">`:`<span class="image-placeholder">${esc(t('photoMissing'))}</span>`;
  return `<button class="card product-card" data-open="${esc(item.id)}"><span class="product-media">${photo}</span><span class="product-copy"><span class="product-type">${esc(t('type_'+item.item_type))}</span><strong class="product-name">${esc(nm(item))}</strong>${sub?`<span class="product-brand">${esc(sub)}</span>`:''}<span class="product-status">${badges}</span><span class="product-open">${esc(t('openSection'))} <span aria-hidden="true">↗</span></span></span></button>`;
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
  const dates = asm && !d.withdrawn ? `<p class="muted">${esc(t('lastChecked'))}: ${esc(asm.reviewed_at ? fmtDate(asm.reviewed_at) : t('notRecorded'))}</p>` : '';
  return `<section class="target t-${d.withdrawn ? 'unverified' : d.status}">${head}${facts}<div class="row">${d.withdrawn ? wBadge() : badge(shown)}${disc}</div>
    ${!d.withdrawn ? `<p class="muted">${esc(t('def_' + d.status))}</p>` : ''}${warn}${reason}${overdue}${detail}${form}${ev}${dates}</section>`;
}

function detailView(item) {
  const saved=state.saved.includes(item.id),listed=state.shopping.includes(item.id),inPantry=state.pantry.includes(item.id),brand=state.db.brands[item.brand_id],meta=item.catalogue||{};
  const photo=item.image_url?'<img class="detail-photo" src="'+esc(item.image_url)+'" alt="'+esc(t('productPhoto'))+': '+esc(nm(item))+'" loading="lazy">':'<div class="detail-photo-placeholder"><span>▧</span>'+esc(t('photoMissing'))+'</div>';
  const status=summary(item),statusText=status.kind==='withdrawn'?t('withdrawn'):status.kind==='varies'?t('varies'):t(status.status);
  const pack=meta.pack||item.variants?.[0]?.pack_size||'';
  const facts=`<div class="detail-facts"><div><small>${esc(t('pack'))}</small><strong>${esc(pack||t('notRecorded'))}</strong></div><div><small>${esc(t('manufacturer'))}</small><strong>${esc(brand?.name||t('notRecorded'))}</strong></div><div><small>${esc(t('madeIn'))}</small><strong>${esc(item.variants?.[0]?.manufacturing_country?country(item.variants[0].manufacturing_country):t('notRecorded'))}</strong></div><div><small>${esc(t('barcode'))}</small><strong dir="ltr">${esc(item.variants?.[0]?.barcode||t('notRecorded'))}</strong></div></div>`;
  const form=item.variants?.[0]?.formulation||item.formulation||{};
  const labelInfo=`<dl class="kv"><dt>${esc(t('ingredients'))}</dt><dd>${esc(form.ingredients_text||t('notRecorded'))}</dd><dt>${esc(t('allergens'))}</dt><dd>${esc(form.allergen_text||t('notRecorded'))}</dd><dt>${esc(t('claim'))}</dt><dd>${esc(form.manufacturer_claim||t('notRecorded'))}</dd><dt>${esc(t('crossContact'))}</dt><dd>${esc(form.cross_contact||t('unknown'))}</dd></dl>`;
  const out=item.outlet?`<section class="detail-section"><h3>📍 ${esc(t('outlet'))}</h3><p><strong>${bdi(item.outlet.business)}</strong></p><p class="muted">${bdi(item.outlet.branch||'')} · ${bdi(item.outlet.address||'')}</p><p>${esc(t('sharedEq'))}: ${item.outlet.shared_equipment===true?esc(t('yes')):item.outlet.shared_equipment===false?esc(t('no')):esc(t('unknown'))}</p></section>`:'';
  const sourceLinks=(meta.sources||[]).length?`<section class="detail-section"><h3>${esc(t('sources'))}</h3><ul class="plain">${meta.sources.map(u=>{const label=Array.isArray(u)?u[0]:u,url=Array.isArray(u)?u[1]:u;return `<li><a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)} ↗</a></li>`;}).join('')}</ul></section>`:'';
  return `<div class="detail-topline"><button class="back-control" data-back>← ${esc(t('back'))}</button><div class="detail-top-actions"><button class="icon-action" data-save="${esc(item.id)}" aria-label="${esc(saved?t('unsave'):t('save'))}">${saved?'♥':'♡'}</button></div></div>
  <section class="detail-hero approved-detail-hero"><div class="detail-visual">${photo}</div><div class="detail-heading"><span class="detail-kicker">${esc(t('type_'+item.item_type))}</span><h2>${esc(nm(item))}</h2><p class="muted">${brand?esc(brand.name):esc(t('notRecorded'))}</p><span class="detail-status">${esc(statusText)}</span></div></section>
  ${item.withdrawn?`<div class="banner danger">⛔ ${esc(t('withdrawnOn'))} ${esc(fmtDate(item.withdrawn.at))}: ${bdi(wReason(item.withdrawn))}</div>`:''}
  <section class="detail-section safety-detail"><div class="detail-section-title"><span class="section-mark">✓</span><h3>${esc(t('evidence'))}</h3></div>${allAssessed(item).map(x=>targetBlock(item,x)).join('')}</section>
  <section class="detail-section"><div class="detail-section-title"><span class="section-mark">▤</span><h3>${esc(t('labelDetails'))}</h3></div>${labelInfo}</section>
  <section class="detail-section"><div class="detail-section-title"><span class="section-mark">⌁</span><h3>${esc(t('manufacturer'))}</h3></div>${facts}</section>${out}
  ${meta.note?`<section class="detail-section"><h3>${esc(t('notes'))}</h3><p>${esc(meta.note)}</p></section>`:''}${sourceLinks}
  <div class="detail-actions"><button class="btn" data-save="${esc(item.id)}">${esc(saved?t('unsave'):t('save'))}</button><button class="btn ghost" data-list="${esc(item.id)}">${esc(listed?t('removeShopping'):t('addShopping'))}</button><button class="btn ghost" data-pantry="${esc(item.id)}">${esc(inPantry?t('removePantry'):t('addPantry'))}</button></div>`;
}
function ingGuideCard(ing) {
  const cls = { contains_gluten: 's-contains_gluten', potential_source: 's-conditional' }[ing.gluten_relevance] || 's-unverified';
  const n = loc(ing, 'note'), aliases = (ing.aliases || []).map(a => `<span class="alias"><bdi>${esc(a)}</bdi></span>`).join('');
  return `<div class="card static"><h3>${esc(nm({ name_en: ing.canonical_name.replace(/_/g, ' '), name_ur: ing.name_ur }))}${state.lang === 'ur' && ing.name_ur ? ` <span class="muted"><bdi>${esc(ing.canonical_name.replace(/_/g, ' '))}</bdi></span>` : ''}</h3>
    <p class="muted">${bdi(n.text)}${n.fb ? ` (${esc(t('englishOnly'))})` : ''}</p>${aliases ? `<div>${esc(t('alsoWritten'))}: ${aliases}</div>` : ''}</div>`;
}
function ingredientsView() {
  const groups = groupIngredients(state.db);
  const count = groups.reduce((n,g) => n + g.list.length, 0);
  return `<section class="page-intro"><p class="eyebrow">${esc(t('app'))}</p><h2>${esc(t('moreIngredientsTitle'))}</h2><p>${esc(t('ingGuideIntro'))}</p><div class="intro-meta"><span>${count} ${esc(t('homeStatEntries'))}</span><span>${groups.length} ${esc(t('categories'))}</span></div></section><div class="ingredient-groups">` + groups.map(g => `<section class="ingredient-group"><div class="section-heading"><h3>${esc(t('rel_' + g.relevance))}</h3><span class="badge ${{ contains_gluten: 's-contains_gluten', potential_source: 's-conditional' }[g.relevance] || 's-unverified'}">${g.list.length}</span></div>${g.list.map(ingGuideCard).join('')}</section>`).join('') + '</div>';
}
function aboutView() {
  const order = ['verified_gf','considered_gf','conditional','contains_gluten','unverified'];
  return `<section class="page-intro"><p class="eyebrow">${esc(t('app'))}</p><h2>${esc(t('aboutTitle'))}</h2><p>${esc(t('aboutIntro'))}</p></section><div class="about-content">
    <section class="status-guide">${order.map(status => `<div class="card static"><div class="row">${badge(status)}</div><p>${esc(t('def_' + status))}</p></div>`).join('')}
    </section><section class="about-section"><h2>${esc(t('principles'))}</h2><ul class="plain"><li>${esc(t('p1'))}</li><li>${esc(t('p2'))}</li><li>${esc(t('p4'))}</li></ul>
    </section><section class="about-section"><h2>${esc(t('privacyTitle'))}</h2><p>${esc(t('privacyText'))}</p><h2>${esc(t('termsTitle'))}</h2><p>${esc(t('termsText'))}</p></section>
    ${(() => { const m = mailto('Gluten Free Pakistan: report a problem or suggest a product', `Data version: ${state.db.version}\n\n`); return m ? `<p><a href="${esc(m)}">${esc(t('reportGeneral'))}</a></p>` : ''; })()}
    <p class="muted data-version">${esc(t('dataVersion'))}: ${esc(state.db.version ?? '')} · ${esc(state.db.generated_at?.slice(0,10))}</p></div>`;
}

function resultsList(r) {
  if (r.barcode) return `<h2>${esc(t('barcode'))}</h2>${card(r.barcode.item)}`;
  const parts = [...r.ingredients.map(ingredientCard), ...r.items.map(x => card(x.item))];
  return parts.length ? `<p class="muted">${parts.length} ${esc(t('itemsFound'))}</p>${parts.join('')}` : `<div class="empty">${esc(t('noResults'))}</div>`;
}


function homeView() {
  const actions = [
    ['scan','▥','scan-tile','Scan product','Look up a barcode or label'],
    ['food','▣','products-tile','Food & products','Browse the product database'],
    ['outlets','♨','eat-tile','Where to eat','Restaurants, bakeries and street food'],
    ['calculator','♧','kitchen-tile','Kitchen converter','Convert measures and replace ingredients']
  ];
  const shortcuts=[['meds','✚','Medicines'],['learn','▤','Guides'],['ing','♨','Ingredients'],['news','▣','Updates']];
  return `<section class="replica-home">
    <div class="replica-welcome">
      <div class="replica-welcome-copy">
        <p class="replica-eyebrow">GLUTEN-FREE LIVING IN PAKISTAN</p>
        <h2>Assalamu Alaikum</h2>
        <p>Your gluten-free companion in Pakistan.</p>
      </div>
      <div class="replica-welcome-art" aria-hidden="true"><span class="art-wheat">🌾</span><span class="art-fruit">● ● ●</span></div>
    </div>
    <div class="replica-action-grid">${actions.map(([tab,icon,cls,title,desc])=>`<button class="replica-action ${cls}" data-tab="${tab}"><span class="replica-action-icon" aria-hidden="true">${icon}</span><span class="replica-action-copy"><strong>${title}</strong><small>${desc}</small></span></button>`).join('')}</div>
    <div class="replica-shortcuts">${shortcuts.map(([tab,icon,title])=>`<button class="replica-shortcut" data-tab="${tab}"><span aria-hidden="true">${icon}</span><strong>${title}</strong></button>`).join('')}</div>
    <section class="replica-trust"><h3>Gluten-free living, made more practical</h3>
      <div><span>✓</span><p><strong>Find safer products</strong><small>Check exact variants and evidence</small></p></div>
      <div><span>✓</span><p><strong>Eat out with more confidence</strong><small>Explore local choices and preparation cautions</small></p></div>
      <div><span>✓</span><p><strong>Cook, learn and stay informed</strong><small>Guides, substitutions and community resources</small></p></div>
    </section>
    <div class="section-heading"><h2>Browse categories</h2><button class="linkbtn" data-tab="food">All products →</button></div>
    <section class="category-grid approved-category-grid">${Object.values(state.db.categories).filter(c=>c.applies_to?.includes('food_product')).slice(0,8).map((c,i)=>`<button class="category-tile" data-tab="food" data-cat="${esc(c.id)}"><span class="category-visual">${['◇','◈','✦','◉','◌','⌘','✣','▱'][i]}</span><span class="category-copy"><strong>${esc(nm(c))}</strong><small>${Object.values(state.db.items).filter(x=>x.category===c.id).length} items</small></span></button>`).join('')}</section>
    <p class="home-footnote">Always check the exact product label and prevent cross-contact.</p>
  </section>`;
}

function sectionItems(tab) {
  return Object.values(state.db.items).filter(item => {
    if (state.city && item.cities?.length && !item.cities.includes(state.city)) return false;
    if (tab === 'food') return item.item_type === 'food_product';
    if (tab === 'outlets') return item.item_type === 'menu_item' && item.category !== 'street_food';
    if (tab === 'street') return item.item_type === 'street_food' || item.category === 'street_food';
    if (tab === 'meds') return ['medicine','cosmetic','personal_care'].includes(item.item_type);
    return false;
  }).filter(item => !state.category || item.category === state.category)
    .sort((a,b) => a.name_en.localeCompare(b.name_en));
}

function eatCard(item,index) {
  const photos=['https://images.unsplash.com/photo-1547592180-85f173990554?w=560&auto=format&fit=crop&q=82','https://images.unsplash.com/photo-1512621776951-a57141f2eefd?w=560&auto=format&fit=crop&q=82','https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=560&auto=format&fit=crop&q=82','https://images.unsplash.com/photo-1490645935967-10de6ba17061?w=560&auto=format&fit=crop&q=82'];
  const summary=summarize(item),status=summary.kind==='withdrawn'?wBadge():summary.kind==='varies'?'<span class="badge s-unverified">Check details</span>':badge(summary.status);
  const area=item.outlet?.branch||item.cities?.map(id=>nm(state.db.cities[id]||{})).filter(Boolean).join(', ')||'Pakistan';
  return '<button class="eat-result-card" data-open="'+esc(item.id)+'"><span class="eat-result-photo"><img src="'+photos[index%photos.length]+'" alt="Illustrative local food photograph" loading="lazy"><small>Illustrative photo</small></span><span class="eat-result-copy"><strong>'+esc(nm(item))+'</strong><span class="eat-result-place">⌖ '+esc(item.outlet?.business||area)+'</span><span class="eat-result-status">'+status+'</span><small>Open details and check ingredients and preparation</small></span><b aria-hidden="true">›</b></button>';
}
function categoryChips(tab) {
  const items=sectionItems(tab),ids=[...new Set(items.map(i=>i.category))],cats=ids.map(id=>state.db.categories[id]).filter(Boolean);
  return `<div class="chips category-filter"><button class="chip" data-cat="" aria-pressed="${!state.category}">${esc(t('all'))}</button>${cats.map(c=>`<button class="chip" data-cat="${esc(c.id)}" aria-pressed="${state.category===c.id}">${esc(nm(c))}</button>`).join('')}</div>`;
}

function learnView() {
  return `<section class="page-intro"><p class="eyebrow">${esc(t('learnEyebrow'))}</p>
    <h2>${esc(t('learnTitle'))}</h2><p>${esc(t('learnIntro'))}</p></section>
    <section class="health-hub">
      <div class="health-hub-head"><span class="health-kicker">HEALTH &amp; DIAGNOSIS</span><h2>Celiac health centre</h2><p>A practical starting point for recognising symptoms, getting properly tested and finding reliable support. This is education, not a substitute for an individual clinician.</p></div>
      <section class="health-section booklet-source"><h3>Children with Celiac Disease: A Gluten-Free Diet</h3><p><b>Original publication:</b> Atfaal Welfare Society (AWS), Karachi. <b>Booklet contribution:</b> Dr. Khurram Sajid. Available in English and Urdu. These editions are adapted from the supplied page photographs; they are not certified word-for-word translations.</p><div class="booklet-language-links"><a href="https://github.com/drasimbharoocha-spec/GlutenFree-Pakistan/blob/feature/celiac-health-centre/docs/aws-celiac-child-diet-booklet-english.md" target="_blank" rel="noopener noreferrer">Read the English edition ↗</a><a href="https://github.com/drasimbharoocha-spec/GlutenFree-Pakistan/blob/feature/celiac-health-centre/docs/dr-khurram-sajid-aws-booklet-urdu-notes.md" target="_blank" rel="noopener noreferrer">اردو خلاصہ اور تدوینی نوٹس ↗</a></div><details class="guide-accordion"><summary><strong>English booklet overview</strong><span>Symptoms, food groups, nutrients and practical guidance</span></summary><div class="guide-body"><h4>Understanding celiac disease</h4><p>Celiac disease is a condition in which eating gluten damages the small intestine and interferes with nutrient absorption. Gluten is found in wheat, barley and rye.</p><h4>Signs and symptoms in children</h4><p>Possible features described in the booklet include poor weight gain or weight loss, abdominal bloating, diarrhoea, constipation, abdominal pain, poor growth or short stature, anaemia, dental problems, weak or thinning hair, delayed physical development and learning difficulties. Not every child has all symptoms, and this list cannot diagnose celiac disease.</p><h4>Dietary treatment and food groups</h4><p>The booklet's central message is to avoid foods made from wheat, barley and rye and provide balanced alternatives. Food groups covered include cereals and starches, fruits, vegetables, milk and dairy, eggs, meat/poultry/fish, sweets, savoury foods and drinks.</p><p>Plain rice, maize, potatoes, pulses, fruit, vegetables, eggs, plain meat, fish and milk can be naturally gluten-free, but contamination and preparation matter. Check packaged ingredients and prevent cross-contact in kitchens.</p><h4>Nutrients</h4><p>The booklet highlights iron, folate, thiamine (B1), riboflavin (B2) and calcium. Do not use old table quantities as a prescription or start supplements without professional advice.</p><h4>Guidance for parents</h4><p>Provide a varied balanced diet, read ingredient labels each time, prevent cross-contact, ask food providers about shared equipment and arrange follow-up with the child's gastroenterologist and a dietitian experienced in celiac disease.</p><p><b>Modern clinical note:</b> Do not remove gluten before discussing diagnostic testing with a clinician. Confirmed celiac disease requires a strict lifelong gluten-free diet and professional follow-up. This educational booklet does not replace medical advice.</p><p><b>Credit:</b> Original publication by Atfaal Welfare Society (AWS), Karachi; booklet contributed by Dr. Khurram Sajid.</p></div></details></section>

      <section class="health-section booklet-source" lang="ur" dir="rtl"><h3>مریضوں اور والدین کے لیے مختصر رہنمائی</h3><details class="guide-accordion"><summary><strong>علامات، ٹیسٹ اور غلطی سے گلوٹن کھانے کی صورت میں کیا کریں؟</strong><span>اردو میں فوری رہنمائی</span></summary><div class="guide-body"><p><b>ممکنہ علامات:</b> مسلسل اسہال یا قبض، پیٹ پھولنا، پیٹ درد، وزن کم ہونا، خون یا آئرن کی کمی، تھکن، منہ کے چھالے، ہڈیوں کا درد، جلد پر خارش، اور بچوں میں قد یا وزن کی نشوونما متاثر ہونا۔ بعض مریضوں میں پیٹ کی واضح علامات نہیں ہوتیں۔</p><p><b>تشخیص:</b> عموماً ابتدائی خون کے ٹیسٹ tTG-IgA اور Total IgA ہوتے ہیں۔ ڈاکٹر ضرورت کے مطابق EMA-IgA، DGP یا IgG ٹیسٹ تجویز کر سکتا ہے۔ بالغوں میں اکثر اینڈوسکوپی کے ساتھ چھوٹی آنت کے ابتدائی حصے (ڈیوڈینم) کی بایوپسی درکار ہوتی ہے۔ ٹیسٹ سے پہلے اپنی مرضی سے گلوٹن بند نہ کریں۔</p><p><b>اگر غلطی سے گلوٹن کھا لیا ہو:</b> مشتبہ کھانا مزید نہ کھائیں، معمول کی سخت گلوٹن فری غذا پر واپس آئیں، برداشت کے مطابق پانی/سیال لیں اور علامات نوٹ کریں۔ کوئی ثابت شدہ detox یا antidote نہیں۔ شدید درد، بار بار قے، خون، بے ہوشی، الجھن، سانس میں دشواری یا پانی نہ ٹھہرنے پر فوری طبی مدد لیں۔</p><p><b>بچوں کے لیے:</b> بچوں کی تشخیص، غذا اور نشوونما کی نگرانی بچوں کے معدہ و آنت کے ماہر سے کروائیں۔ خود سے gluten challenge یا سپلیمنٹ شروع نہ کریں۔</p></div></details></section>

      <section class="health-section"><h3>Signs and symptoms</h3><p>Celiac disease can present at any age. Symptoms vary, and some people have few or no digestive symptoms.</p>
        <div class="health-topic-grid">
          <article><strong>Digestive</strong><ul><li>Chronic diarrhoea or constipation</li><li>Bloating, gas or abdominal pain</li><li>Nausea or vomiting</li><li>Greasy, bulky stools</li></ul></article>
          <article><strong>Nutrition and growth</strong><ul><li>Unexplained weight loss or poor weight gain</li><li>Iron-deficiency anaemia</li><li>Delayed growth or puberty in children</li><li>Vitamin and mineral deficiencies</li></ul></article>
          <article><strong>Beyond the gut</strong><ul><li>Fatigue, headaches or brain fog</li><li>Bone or joint pain; low bone density</li><li>Itchy blistering rash (dermatitis herpetiformis)</li><li>Mouth ulcers, enamel defects or fertility problems</li></ul></article>
          <article><strong>Who should discuss testing?</strong><ul><li>First-degree relatives of a person with celiac disease</li><li>People with type 1 diabetes or autoimmune thyroid disease</li><li>Unexplained persistent iron deficiency or raised liver enzymes</li><li>Children with growth faltering or delayed puberty</li></ul></article>
        </div><p class="health-note">Symptoms alone cannot confirm or exclude celiac disease. Many overlap with other conditions.</p>
      </section>

      <section class="health-section"><h3>Testing and diagnosis</h3><p>For most people, blood antibody testing is the first step, followed by specialist assessment and often an upper-GI endoscopy with duodenal biopsies.</p>
        <div class="health-test"><strong>1. tTG-IgA (anti-tissue transglutaminase IgA)</strong><p>Preferred first-line serology for most age groups. Usually order <b>total serum IgA</b> alongside it, so IgA deficiency is not missed.</p></div>
        <div class="health-test"><strong>2. EMA-IgA (endomysial antibody IgA)</strong><p>A highly specific antibody test that may be used to clarify results or as part of selected diagnostic pathways. Islamabad Diagnostic Centre lists Endomysial IgA among its tests. Confirm current availability, specimen requirements and method directly with the lab.</p><a href="https://idc.net.pk/service/immunology-serology/" target="_blank" rel="noopener noreferrer">IDC immunology &amp; serology test list ↗</a></div>
        <div class="health-test"><strong>3. Other blood tests a clinician may consider</strong><p>tTG-IgG or DGP-IgG when IgA deficiency is present; DGP tests in selected young children or uncertain cases. A clinician may also check CBC, ferritin/iron studies, folate, B12, vitamin D, calcium, liver enzymes and other tests guided by symptoms. These assess complications; they do not independently diagnose celiac disease.</p><p><b>Pakistan lab options documented online:</b> Chughtai Lab lists tTG-IgA, tTG-IgG, EMA-IgA, DGP-IgA and serum IgA. IDC lists Endomysial IgA, Celiac IgA and Celiac IgG in its immunology/serology service. Test naming and panels differ; confirm the exact assay, total IgA availability, sample requirements, location and current price before going.</p><a href="https://idc.net.pk/service/immunology-serology/" target="_blank" rel="noopener noreferrer">IDC immunology &amp; serology ↗</a></div>
        <div class="health-test"><strong>4. Upper-GI endoscopy and duodenal biopsy</strong><p>In adults, diagnosis is commonly confirmed with multiple samples from the duodenal bulb and distal duodenum. Ask the gastroenterologist and endoscopy unit whether the procedure includes adequate duodenal sampling and histopathology review. A normal-looking intestine alone does not rule out celiac disease.</p></div>
        <div class="health-test"><strong>5. HLA-DQ2 / HLA-DQ8 genetic testing</strong><p>Useful in selected unclear cases, especially after a gluten-free diet has already started. A negative result makes celiac disease very unlikely; a positive result does not diagnose it because these genes are common in people without celiac disease.</p></div>
        <div class="health-alert"><strong>Do not self-interpret a negative result</strong><p>Serology can be negative with low gluten intake, IgA deficiency or occasionally despite celiac disease. Persistent suspicion needs specialist review.</p></div>
      </section>

      <section class="health-section"><h3>What if gluten is eaten by mistake?</h3>
        <ol class="health-steps"><li><b>Stop the exposure.</b> Do not keep eating the suspected food. Keep the packaging or note the ingredients if useful.</li><li><b>Return to the usual strict gluten-free diet.</b> There is no proven antidote, cleanse or medicine that reverses the immune reaction.</li><li><b>Hydrate and rest.</b> Sip fluids; use familiar, tolerated gluten-free foods. Manage symptoms only with medicines previously considered safe for that person by their clinician or pharmacist.</li><li><b>Watch for dehydration or severe symptoms.</b> Seek urgent medical care for severe or worsening abdominal pain, repeated vomiting, blood in stool, fainting, confusion, inability to keep fluids down, very little urine, breathing difficulty or signs of an allergic reaction.</li><li><b>Record the suspected source.</b> Note food, timing and symptoms. If exposures recur, investigate cross-contact and discuss persistent symptoms with the care team.</li></ol>
        <p class="health-note">Accidental exposure does not mean the person has failed. Do not induce vomiting, fast, take unproven “gluten detox” products or deliberately challenge yourself at home.</p>
      </section>

      <section class="health-section"><h3>Ongoing medical care</h3><ul class="health-bullets"><li>Work with a gastroenterologist and a dietitian familiar with celiac disease.</li><li>Review symptoms, growth/weight, adherence and possible hidden gluten at follow-up.</li><li>Monitor blood count, iron and nutrient deficiencies as clinically indicated; repeat celiac serology may help assess response but is not a perfect measure of intestinal healing.</li><li>Assess bone health, vaccinations and associated autoimmune conditions based on age, history and clinical advice.</li><li>Children need growth-chart monitoring and paediatric specialist follow-up; do not use adult assumptions for a child’s diagnosis or diet.</li></ul></section>

      <section class="health-section"><h3>Pakistan: testing, societies and support</h3>
        <div class="health-directory-card"><strong>Pakistani Celiac Society</strong><p>National awareness and support organisation; its website includes Urdu-language education and background on the society.</p><a href="https://celiac.com.pk/" target="_blank" rel="noopener noreferrer">Official website ↗</a></div>
        <div class="health-directory-card"><strong>Karachi Celiac Society</strong><p>Community-led education and peer support in Karachi. Its website identifies Dr. Faisal Wasim Ismail (Aga Khan University gastroenterology) as medical advisor. Check its website for current activities and community contact routes.</p><a href="https://www.karachiceliacsociety.org/" target="_blank" rel="noopener noreferrer">Official website ↗</a></div>
        <div class="health-directory-card"><strong>Patient community and peer support</strong><p>Start with the Pakistani Celiac Society and Karachi Celiac Society for community connection, shared experience and local education. Peer groups are useful for practical living tips, but crowd-sourced claims about tests, medicines, restaurants or products must not replace medical advice or evidence checks. We are not presenting an unmoderated public forum as a medical authority.</p><a href="https://celiac.com.pk/en/main-page/" target="_blank" rel="noopener noreferrer">Pakistani Celiac Society · get involved ↗</a><br><a href="https://www.karachiceliacsociety.org/" target="_blank" rel="noopener noreferrer">Karachi Celiac Society ↗</a></div>
        <div class="health-directory-card"><strong>Islamabad Diagnostic Centre (IDC)</strong><p>IDC's published immunology list includes Endomysial IgA and celiac antibody testing. Confirm the exact test name, whether total IgA is available, current branch availability and reporting time before visiting.</p><a href="https://idc.net.pk/service/immunology-serology/" target="_blank" rel="noopener noreferrer">IDC test information ↗</a></div>
        <div class="health-directory-card"><strong>Chughtai Lab · celiac blood tests</strong><p>Its published catalogue lists Anti-tTG IgA, Anti-tTG IgG, EMA-IgA, DGP-IgA and total serum IgA. The lab's own patient information describes tTG-IgA as the usual first-line screen and total IgA as important when interpreting a negative result. Confirm current branch availability, prices and reporting times directly.</p><a href="https://chughtailab.com/tests/serum-anti-tissue-transglutaminase-iga/" target="_blank" rel="noopener noreferrer">Anti-tTG IgA ↗</a><br><a href="https://chughtailab.com/tests/serum-anti-tissue-transglutaminase-igg/" target="_blank" rel="noopener noreferrer">Anti-tTG IgG ↗</a><br><a href="https://chughtailab.com/tests/serum-anti-endomysial-iga/" target="_blank" rel="noopener noreferrer">EMA-IgA ↗</a><br><a href="https://chughtailab.com/tests/serum-iga/" target="_blank" rel="noopener noreferrer">Serum IgA ↗</a><br><a href="https://chughtailab.com/tests/serum-anti-gliadin-iga-anti-dgp-iga/" target="_blank" rel="noopener noreferrer">DGP-IgA ↗</a></div>
        <div class="health-directory-card"><strong>Karachi · Adult gastroenterologist with celiac disease listed</strong><p><b>Dr. Syedda Ayesha</b>, Consultant Gastroenterologist at Aga Khan University Hospital, lists celiac disease among conditions treated and upper-GI endoscopy/endoscopic biopsy among procedures. Confirm clinic location and availability with AKUH.</p><a href="https://hospitals.aku.edu/pakistan/doctor/38c81e65-a47a-4310-8d6b-af8e18074bf6" target="_blank" rel="noopener noreferrer">Official AKUH profile ↗</a></div>
        <div class="health-directory-card"><strong>Karachi · Usman Memorial Hospital</strong><p>The hospital's Gastroenterology service explicitly lists celiac disease and says it has an endoscopy suite. Ask whether duodenal biopsies for celiac diagnosis and histopathology are currently available, and whether a paediatric service is provided.</p><a href="https://www.umh.com.pk/gastroenterology/" target="_blank" rel="noopener noreferrer">Gastroenterology service ↗</a></div>
        <div class="health-directory-card"><strong>Karachi and Sukkur · Dr. Ziauddin Hospital</strong><p>The hospital's gastroenterology department explicitly lists celiac disease and endoscopic biopsy among its services. Confirm which campus offers the relevant consultant, upper-GI endoscopy and duodenal histopathology.</p><a href="https://www.ziauddinhospital.com/specialties/gastroenterology/" target="_blank" rel="noopener noreferrer">Gastroenterology department ↗</a></div>
        <div class="health-directory-card"><strong>Karachi · Paediatric gastroenterology</strong><p><b>Dr. Kamran Sadiq</b> — AKUH Associate Professor, Paediatric Gastroenterology. <b>Dr. Muhammad Salman Khoso</b> — AKUH Paediatric Gastroenterology; his published profile lists celiac disease among conditions treated. Confirm current clinic availability directly.</p><a href="https://hospitals.aku.edu/pakistan/doctor/a6fc0515-6212-4f6b-9057-65fdd6387fa7" target="_blank" rel="noopener noreferrer">Dr. Kamran Sadiq · AKUH ↗</a><br><a href="https://hospitals.aku.edu/pakistan/doctor/27ef60ac-5f4d-4750-b34d-8ae6b1de819b" target="_blank" rel="noopener noreferrer">Dr. Muhammad Salman Khoso · AKUH ↗</a></div>
        <div class="health-directory-card"><strong>Karachi · Adult gastroenterology</strong><p><b>Aga Khan University Hospital</b> publishes an adult Section of Gastroenterology and lists consultants including Prof. Saeed Sadiq Hamid and Prof. S. Hasnain Ali Shah. These are gastroenterology services, not a claim of a dedicated celiac clinic. Ask when booking about experience with celiac diagnosis and follow-up.</p><a href="https://hospitals.aku.edu/pakistan/others/departments/departments-of-medicine/gastroenterology" target="_blank" rel="noopener noreferrer">AKUH adult gastroenterology ↗</a><br><a href="https://hospitals.aku.edu/pakistan/doctor/7b6397b9-878d-4dcb-84f1-e9b794cd0699" target="_blank" rel="noopener noreferrer">Prof. Saeed Sadiq Hamid · AKUH ↗</a><br><a href="https://hospitals.aku.edu/pakistan/doctor/b63786be-5575-4ef8-96c7-89f1bea16680" target="_blank" rel="noopener noreferrer">Prof. S. Hasnain Ali Shah · AKUH ↗</a></div>
        <div class="health-directory-card"><strong>Karachi · Paediatric hospital service</strong><p><b>Liaquat National Hospital</b> publishes a Paediatric Gastroenterology, Hepatology and Nutrition Clinic and explicitly includes celiac disease in its chronic disease management. It also lists upper-GI endoscopy services. Confirm consultant roster and clinic schedule with LNH.</p><a href="https://www.lnh.edu.pk/specialty-clinics/paediatric-gastroenterology-hepatology-nutrition" target="_blank" rel="noopener noreferrer">LNH paediatric GI clinic ↗</a></div>
        <div class="health-directory-card"><strong>Karachi · Public-sector gastroenterology</strong><p><b>National Institute of Liver &amp; Gastrointestinal Diseases (NILGID), Dow University Ojha Campus</b> and <b>Sindh Institute of Advanced Endoscopy &amp; Gastroenterology (SIAG), Civil Hospital</b> publish specialist gastroenterology/endoscopy services. These are possible routes for assessment; confirm whether celiac serology, endoscopy and duodenal histopathology are available through the current clinic.</p><a href="https://www.duhs.edu.pk/national-institute-of-liver-gi-diseases/" target="_blank" rel="noopener noreferrer">Dow University / NILGID information ↗</a><br><a href="https://siagpk.org/" target="_blank" rel="noopener noreferrer">SIAG official website ↗</a></div>
        <div class="health-directory-card"><strong>Islamabad · Paediatric gastroenterology</strong><p><b>Dr. Nadia Waheed</b> is listed by Quaid-e-Azam International Hospital as a consultant paediatric gastroenterologist; the profile includes celiac disease among clinical services. Confirm her current OPD schedule before visiting.</p><a href="https://qih.com.pk/" target="_blank" rel="noopener noreferrer">Quaid-e-Azam International Hospital ↗</a></div>
        <div class="health-directory-card"><strong>Lahore · Paediatric gastroenterology</strong><p><b>Pakistan Kidney and Liver Institute (PKLI)</b> publishes a Paediatric Gastroenterology &amp; Hepatology service that explicitly includes coeliac disease. The Children's Hospital / University of Child Health Sciences also publishes a Gastroenterology department. Confirm current clinicians, referral requirements and endoscopy arrangements.</p><a href="https://pkli.org.pk/paediatric-gastroenterology/" target="_blank" rel="noopener noreferrer">PKLI paediatric gastroenterology ↗</a><br><a href="https://chich.edu.pk/gastroenterology" target="_blank" rel="noopener noreferrer">Children's Hospital Lahore gastroenterology ↗</a></div>
        <div class="health-directory-card"><strong>Endoscopy and biopsy: what to ask</strong><p>For celiac assessment, ask whether the unit performs upper-GI endoscopy (OGD) with multiple biopsies from the duodenal bulb and distal duodenum, and whether samples are reviewed by a pathologist familiar with celiac histology. A generic “endoscopy available” listing does not establish that the complete celiac biopsy pathway is available. SIAG publishes upper-GI endoscopy; LNH and Ziauddin publish endoscopy/biopsy services.</p><a href="https://siagpk.org/index.php/endoscopy-unit" target="_blank" rel="noopener noreferrer">SIAG Endoscopy Unit ↗</a><br><a href="https://www.lnh.edu.pk/departments/detail/gastroenterology" target="_blank" rel="noopener noreferrer">LNH Gastroenterology ↗</a></div>
        <div class="health-directory-card"><strong>Directory limitations</strong><p>These are publicly documented gastroenterology services and clinician profiles, not a ranking or endorsement. A celiac diagnosis may require a specific combination of blood tests and duodenal biopsies; call to confirm that exact pathway, age group, referral requirements and current clinician availability. We will expand adult and paediatric services in other cities after checking official sources.</p><span class="directory-status">Official service pages reviewed · 22 Dec 2026 · Call ahead to confirm availability</span></div>
      </section>

      <section class="health-section"><h3>Reliable international reading</h3><div class="health-links">
        <a href="https://www.niddk.nih.gov/health-information/digestive-diseases/celiac-disease" target="_blank" rel="noopener noreferrer"><b>NIDDK</b><span>Symptoms, diagnosis, treatment and diet</span></a>
        <a href="https://www.healthline.com/health/celiac-disease" target="_blank" rel="noopener noreferrer"><b>Healthline</b><span>Patient-friendly explainers; cross-check medical decisions with clinical guidelines</span></a>
        <a href="https://celiac.org/about-celiac-disease/" target="_blank" rel="noopener noreferrer"><b>Celiac Disease Foundation</b><span>Condition overview and practical resources</span></a>
        <a href="https://www.beyondceliac.org/" target="_blank" rel="noopener noreferrer"><b>Beyond Celiac</b><span>Research, diagnosis and living gluten-free</span></a>
        <a href="https://www.coeliac.org.uk/information-and-support/" target="_blank" rel="noopener noreferrer"><b>Coeliac UK</b><span>Evidence-based patient guidance</span></a>
        <a href="https://www.niddk.nih.gov/health-information/professionals/clinical-tools-patient-management/digestive-diseases/celiac-disease-health-care-professionals" target="_blank" rel="noopener noreferrer"><b>NIDDK: clinician testing guide</b><span>Serology, IgA deficiency and biopsy pathway</span></a>
      </div></section>
      <p class="health-disclaimer">Medical content is educational and should be reviewed periodically by a qualified gastroenterologist and dietitian. It does not diagnose, prescribe or replace emergency care. Test availability and hospital services can change; call ahead.</p>
    </section>
    <div class="learn-grid">
      <button class="learn-card" data-tab="ing"><strong>${esc(t('ingredientGuide'))}</strong><span>${esc(t('ingredientGuideDesc'))}</span><span class="linkbtn">${esc(t('openGuide'))} →</span></button>
      <a class="learn-card" href="https://celiac.org/about-celiac-disease/" target="_blank" rel="noopener noreferrer"><strong>${esc(t('celiacBasics'))}</strong><span>${esc(t('celiacBasicsDesc'))}</span><span class="linkbtn">${esc(t('openSource'))} ↗</span></a>
      <a class="learn-card" href="https://www.beyondceliac.org/celiac-disease/newly-diagnosed/" target="_blank" rel="noopener noreferrer"><strong>${esc(t('livingGlutenFree'))}</strong><span>${esc(t('livingGlutenFreeDesc'))}</span><span class="linkbtn">${esc(t('openSource'))} ↗</span></a>
      <a class="learn-card" href="https://www.coeliac.org.uk/information-and-support/" target="_blank" rel="noopener noreferrer"><strong>${esc(t('coeliacGuidance'))}</strong><span>${esc(t('coeliacGuidanceDesc'))}</span><span class="linkbtn">${esc(t('openSource'))} ↗</span></a>
    </div>
    <section class="guide-library">
      <h3>${esc(t('quickGuidesTitle'))}</h3><p class="muted">${esc(t('quickGuidesIntro'))}</p>
      <details class="guide-accordion">
        <summary><strong>${esc(t('guideGrainsTitle'))}</strong><span>${esc(t('guideGrainsIntro'))}</span></summary>
        <div class="guide-body"><p>${esc(t('guideGrainsBody'))}</p><p class="muted">${esc(t('guideNaturallyBody'))}</p>
          <a href="https://www.niddk.nih.gov/health-information/digestive-diseases/celiac-disease/eating-diet-nutrition" target="_blank" rel="noopener noreferrer">${esc(t('sourceNiddk'))} ↗</a>
          <a href="https://celiac.ca/living-with-celiac/reading-food-labels/" target="_blank" rel="noopener noreferrer">${esc(t('sourceCeliacCanada'))} ↗</a>
        </div>
      </details>
      <details class="guide-accordion">
        <summary><strong>${esc(t('guideLabelsTitle'))}</strong><span>${esc(t('guideLabelsIntro'))}</span></summary>
        <div class="guide-body"><p>${esc(t('guideLabelsBody'))}</p><p class="muted">${esc(t('guideCountryCaution'))}</p>
          <a href="https://celiac.ca/living-with-celiac/reading-food-labels/" target="_blank" rel="noopener noreferrer">${esc(t('sourceCeliacCanada'))} ↗</a>
          <a href="https://www.coeliac.org.uk/living-with-coeliac-disease/food-and-drink/food-and-drink-information/how-to-read-food-labels/" target="_blank" rel="noopener noreferrer">${esc(t('sourceCoeliacUK'))} ↗</a>
        </div>
      </details>
      <details class="guide-accordion">
        <summary><strong>${esc(t('guideCrossTitle'))}</strong><span>${esc(t('guideCrossIntro'))}</span></summary>
        <div class="guide-body"><p>${esc(t('guideCrossBody'))}</p>
          <a href="https://celiac.org/what-is-gluten/sources-of-gluten/" target="_blank" rel="noopener noreferrer">${esc(t('sourceCeliacFoundation'))} ↗</a>
        </div>
      </details>
      <details class="guide-accordion">
        <summary><strong>${esc(t('guideEatingOutTitle'))}</strong><span>${esc(t('guideEatingOutIntro'))}</span></summary>
        <div class="guide-body"><p>${esc(t('guideEatingOutBody'))}</p><p class="muted">${esc(t('guideMealIdeas'))}</p></div>
      </details>
      <details class="guide-accordion">
        <summary><strong>${esc(t('guideOatsTitle'))}</strong><span>${esc(t('guideOatsIntro'))}</span></summary>
        <div class="guide-body"><p>${esc(t('guideOatsBody'))}</p>
          <a href="https://celiac.org/gluten-free-living/gluten-free-foods/" target="_blank" rel="noopener noreferrer">${esc(t('sourceCeliacFoundation'))} ↗</a>
        </div>
      </details>
      <details class="guide-accordion">
        <summary><strong>${esc(t('guideSubstitutionsTitle'))}</strong><span>${esc(t('guideSubstitutionsIntro'))}</span></summary>
        <div class="guide-body"><p>${esc(t('guideSubstitutionsBody'))}</p><p class="muted">${esc(t('guideCornFlourCaution'))}</p></div>
      </details>
    </section>
    <section class="card static learning-map">
      <h3>${esc(t('pakistanKitchen'))}</h3><p class="muted">${esc(t('pakistanKitchenIntro'))}</p>
      <ul class="plain"><li>${esc(t('kitchenFlours'))}</li><li>${esc(t('kitchenBreads'))}</li><li>${esc(t('kitchenDesserts'))}</li><li>${esc(t('kitchenSpices'))}</li><li>${esc(t('kitchenStreetFood'))}</li><li>${esc(t('kitchenEatingOut'))}</li></ul>
    </section>
    <section class="card static learning-map">
      <h3>${esc(t('everydayLiving'))}</h3><p class="muted">${esc(t('everydayLivingIntro'))}</p>
      <ul class="plain"><li>${esc(t('livingLabels'))}</li><li>${esc(t('livingCrossContact'))}</li><li>${esc(t('livingKitchen'))}</li><li>${esc(t('livingSchoolTravel'))}</li><li>${esc(t('livingExposure'))}</li><li>${esc(t('livingFollowUp'))}</li></ul>
    </section>
    <div class="banner">${esc(t('substitutionNote'))}</div>
    <div class="banner">${esc(t('ocrRule'))}</div>
    <h3>${esc(t('emergencyInfo'))}</h3><p>${esc(t('emergencyInfoText'))}</p>`;
}

function newsView() {
  const news = state.db.news || [];
  const sources = state.db.news_sources || [];
  const filters = [['all','newsAll'],['pakistan','newsPakistan'],['research','newsResearch'],['recalls','newsRecalls'],['community','newsCommunity']];
  const matches = n => {
    if (state.newsFilter === 'all') return true;
    if (state.newsFilter === 'pakistan') return n.region_key === 'PK' || n.region === 'Pakistan';
    if (state.newsFilter === 'research') return n.category === 'research';
    if (state.newsFilter === 'recalls') return ['recalls','food_safety','regulatory_alert'].includes(n.category);
    return n.category === 'community';
  };
  const filtered = news.filter(matches).sort((a,b) => String(b.date || '').localeCompare(String(a.date || '')));
  const articleCards = filtered.map((n,i) => {
    const id = n.id || n.url || String(i);
    const saved = state.savedArticles.includes(id);
    const kind = t('newsType_' + (n.category || 'general'));
    return `<article class="news-card">
      <div class="news-meta"><span class="news-kind">${esc(kind)}</span><span class="news-region">${esc(n.region || t('newsRegionInternational'))}</span></div>
      <h3>${esc(n.title_en || n.title || '')}</h3>
      ${n.summary_en || n.summary ? `<p>${esc(n.summary_en || n.summary)}</p>` : ''}
      <div class="news-byline"><span>${esc(n.source_name || n.source || '')}</span><span>${esc(fmtDate(n.date))}</span></div>
      <div class="news-actions">${n.url ? `<a href="${esc(n.url)}" target="_blank" rel="noopener noreferrer">${esc(t('readMore'))} ↗</a>` : ''}
      <button class="linkbtn" data-save-article="${esc(id)}">${esc(saved ? t('removeArticle') : t('saveArticle'))}</button></div>
    </article>`;
  }).join('');
  const sourceCards = sources.map(src => `<a class="source-card" href="${esc(src.url)}" target="_blank" rel="noopener noreferrer">
    <span class="source-region">${esc(src.region || t('newsRegionInternational'))} · ${esc(src.delivery === 'feed' ? t('newsAutoSource') : t('newsManualSource'))}</span>
    <strong>${esc(src.name)}</strong><span>${esc(src.description || '')}</span><span class="source-open">${esc(t('openSource'))} ↗</span>
  </a>`).join('');
  const updated = state.db.news_updated_at ? `<p class="muted">${esc(t('newsUpdated'))}: ${esc(fmtDate(state.db.news_updated_at))}</p>` : '';
  return `<section class="page-intro"><p class="eyebrow">${esc(t('newsEyebrow'))}</p><h2>${esc(t('newsTitle'))}</h2>
    <p>${esc(t('newsIntro'))}</p><div class="banner">${esc(t('newsScopeNote'))}</div>${updated}</section>
    <div class="chips news-filters">${filters.map(([id,key]) => `<button class="chip" data-news-filter="${id}" aria-pressed="${state.newsFilter === id}">${esc(t(key))}</button>`).join('')}</div>
    ${articleCards || `<div class="empty">${esc(news.length ? t('newsNoFilter') : t('noNewsYet'))}</div>`}
    <section class="sources-section"><div class="section-heading"><h2>${esc(t('newsSourcesTitle'))}</h2><span class="muted">${sources.length} ${esc(t('sourcesTracked'))}</span></div>
      <p class="muted">${esc(t('newsSourcesIntro'))}</p><div class="source-grid">${sourceCards}</div>
    </section>`;
}

function moreView() {
 const groups=[
  {title:t('moreFoodTitle'),icon:'♨',items:[['street','moreStreetTitle','moreStreetDesc','♨'],['meds','moreMedsTitle','moreMedsDesc','✚'],['outlets','sectionOutlets','moreOutletsDesc','⌖']]},
  {title:t('moreKnowledgeTitle'),icon:'▤',items:[['learn','moreLearnTitle','moreLearnDesc','▤'],['ing','moreIngredientsTitle','moreIngredientsDesc','♧'],['calculator','calculatorTitle','calculatorDesc','⇄']]},
  {title:t('morePersonalTitle'),icon:'♡',items:[['news','moreNewsTitle','moreNewsDesc','▣'],['life','moreLifeTitle','moreLifeDesc','♡'],['about','moreAboutTitle','moreAboutDesc','⚙']]}
 ];
 return `<section class="page-intro more-intro"><p class="eyebrow">${esc(t('moreEyebrow'))}</p><h2>${esc(t('moreTitle'))}</h2><p>${esc(t('moreIntro'))}</p></section><div class="approved-more-groups">${groups.map(g=>`<section class="approved-more-group"><h3><span>${g.icon}</span>${esc(g.title)}</h3><div>${g.items.map(([tab,title,desc,icon])=>`<button class="approved-more-row" data-tab="${tab}"><span class="more-row-icon">${icon}</span><span class="more-row-copy"><strong>${esc(t(title))}</strong><small>${esc(t(desc))}</small></span><b aria-hidden="true">›</b></button>`).join('')}</div></section>`).join('')}</div>`;
}
function lifeView() {
  const pantry = state.pantry.map(id => state.db.items[id]).filter(Boolean);
  const saved = state.saved.map(id => state.db.items[id]).filter(Boolean);
  const shopping = state.shopping.map(id => state.db.items[id]).filter(Boolean);
  const services = state.db.services || [];
  const savedNews = (state.db.news || []).filter((n,i) => state.savedArticles.includes(n.id || n.url || String(i)));
  return `<section class="page-intro"><p class="eyebrow">${esc(t('app'))}</p><h2>${esc(t('lifeTitle'))}</h2><p>${esc(t('lifeIntro'))}</p></section><div class="personal-hub">
    <section class="pantry-section"><h3>${esc(t('pantryTitle'))}</h3><p class="muted">${esc(t('pantryIntro'))}</p>
    ${pantry.length ? pantry.map(i => `<div class="shopping-row">${card(i)}<button class="linkbtn" data-pantry="${esc(i.id)}">${esc(t('removePantry'))}</button></div>`).join('') : `<p class="muted">${esc(t('pantryEmpty'))}</p>`}</section>
    <h3>${esc(t('tabSaved'))}</h3>${saved.length ? saved.map(card).join('') : `<p class="muted">${esc(t('savedEmpty'))}</p>`}
    <h3>${esc(t('shoppingList'))}</h3>${shopping.length ? shopping.map(i => `<div class="shopping-row">${card(i)}<button class="linkbtn" data-list="${esc(i.id)}">${esc(t('removeShopping'))}</button></div>`).join('') : `<p class="muted">${esc(t('shoppingEmpty'))}</p>`}
    <h3>${esc(t('savedArticles'))}</h3>${savedNews.length ? savedNews.map(n => `<div class="card static"><strong>${esc(n.title_en || n.title || '')}</strong><p>${esc(n.summary_en || n.summary || '')}</p><p class="muted">${esc(n.source_name || n.source || '')} · ${esc(fmtDate(n.date))}</p></div>`).join('') : `<p class="muted">${esc(t('noSavedArticles'))}</p>`}
    <h3>${esc(t('deliveryInfo'))}</h3>${services.length ? services.map(x => `<div class="card static"><strong>${esc(x.provider)} · ${esc(x.name)}</strong><p>${esc(x.pack)}</p><p class="muted">${esc(x.note)}</p></div>`).join('') : ''}</div>`;
}

function scanView() {
 const sc=state.scan;
 const hits=state.ocrHits.map(hit=>{const ing=hit.ingredient,cls={contains_gluten:'s-contains_gluten',potential_source:'s-conditional'}[ing.gluten_relevance]||'s-unverified';return `<article class="scan-hit-card"><div><strong>${esc(String(ing.canonical_name||'').replace(/_/g,' '))}</strong><span class="badge ${cls}">${esc(t('rel_'+ing.gluten_relevance))}</span></div><small>${esc(hit.matches.join(', '))}</small><p>${esc(state.lang==='ur'&&ing.note_ur?ing.note_ur:(ing.note||''))}</p></article>`;}).join('');
 return `<section class="page-intro scan-intro"><p class="eyebrow">${esc(t('scanEyebrow'))}</p><h2>${esc(t('sectionScan'))}</h2><p>${esc(t('scanIntro'))}</p></section>
 <section class="approved-scan-card"><div class="scan-card-heading"><span>▥</span><div><h3>${esc(t('scanBarcodeTitle'))}</h3><p>${esc(t('scanBarcodeHelp'))}</p></div></div>
 <div class="approved-camera"><video id="barcodeVideo" ${state.barcodeScanning?'':'hidden'} muted playsinline></video>${state.barcodeScanning?'<div class="camera-guide" aria-hidden="true"></div>':'<div class="camera-placeholder"><span>▥</span><strong>Scan a product barcode</strong><small>Camera starts only when you tap below</small></div>'}</div>
 <div class="scan-controls"><button class="btn scan-primary" data-start-barcode ${state.barcodeScanning||state.barcodeBusy?'disabled':''}>${esc(state.barcodeBusy?t('scanCameraStarting'):t('scanCameraStart'))}</button>${state.barcodeScanning?`<button class="btn ghost" data-stop-barcode>${esc(t('scanCameraStop'))}</button>`:''}</div><p id="barcodeCameraMessage" class="muted scan-privacy" role="status">${esc(state.barcodeError||(state.barcodeScanning?t('scanCameraAim'):t('scanCameraPrivacy')))}</p>
 <div class="manual-lookup"><label for="bc">${esc(t('barcodePh'))}</label><div class="searchrow"><input id="bc" type="text" inputmode="numeric" dir="ltr" placeholder="893… " value="${esc(sc?.code||'')}"><button class="btn" data-scan>${esc(t('scanBtn'))}</button></div></div>
 ${sc?(sc.hit?card(sc.hit.item)+`<p class="muted">${esc(sc.hit.variant.name)} · ${esc(t('madeIn'))} ${esc(country(sc.hit.variant.manufacturing_country))}</p>`:sc.lookupState==='loading'?'<div class="banner">Checking online product database…</div>':sc.lookupState==='found'?remoteBarcodeCard(sc):barcodeWebSearchCard(sc.code,sc.lookupState==='error')):''}</section>
 <section class="approved-scan-card label-scan-card"><div class="scan-card-heading"><span>▤</span><div><h3>${esc(t('scanLabelTitle'))}</h3><p>${esc(t('scanLabelHelp'))}</p></div></div><label class="scan-photo"><span>▧　${esc(t('scanPhoto'))}</span><input id="labelPhoto" type="file" accept="image/*" capture="environment"></label><button class="btn" data-ocr ${state.ocrBusy?'disabled':''}>${esc(state.ocrBusy?t('scanReading'):t('scanRead'))}</button>${state.ocrBusy?`<p id="ocrProgress" class="muted">${esc(t('scanProgress'))}: ${state.ocrProgress}%</p>`:''}${state.ocrError?`<div class="banner danger">${esc(state.ocrError)}</div>`:''}${state.ocrText?`<label class="scan-text-label">${esc(t('scanReview'))}<textarea id="ocrText" rows="7" dir="auto">${esc(state.ocrText)}</textarea></label><button class="btn ghost" data-check-ocr>${esc(t('scanCheckTerms'))}</button>`:''}${hits?`<h3>${esc(t('scanMatchesTitle'))}</h3>${hits}`:state.ocrText?`<div class="banner">${esc(t('scanNoMatches'))}</div>`:''}<div class="banner">${esc(t('scanOnlineOnly'))} ${esc(t('scanSafety'))}</div></section>`;
}

function renderView() {
  const db = state.db, v = $('#view');
  const id = location.hash.startsWith('#/item/') ? location.hash.slice(7) : null;
  if (id && db.items[decodeURIComponent(id)]) { v.innerHTML = detailView(db.items[decodeURIComponent(id)]); return; }
  if (state.query.trim()) { v.innerHTML = `<section class="page-intro search-intro"><p class="eyebrow">${esc(t('search'))}</p><h2>${esc(t('itemsFound'))}</h2><p>${esc(state.query)}</p></section>${resultsList(search(db, state.query, { cityId: state.city || null }))}`; return; }
  if (state.tab === 'home') { state.category = ''; v.innerHTML = homeView(); return; }
  if (state.tab === 'calculator') { v.innerHTML = '<section class="visual-feature converter-feature"><img src="https://images.unsplash.com/photo-1518843875459-f738682238a6?w=1000&auto=format&fit=crop&q=82" alt="Rice flour and baking ingredients"><div><p class="eyebrow">KITCHEN TOOLS</p><h2>GF Kitchen Converter</h2><p>Replace gluten ingredients, convert measures and scale recipes.</p></div></section><iframe title="GF Kitchen Converter" src="calculator.html" class="calculator-frame"></iframe>'; return; }
  if (state.tab === 'more') { v.innerHTML = moreView(); return; }
  if (state.tab === 'about') { v.innerHTML = aboutView(); return; }
  if (state.tab === 'ing') { v.innerHTML = ingredientsView(); return; }
  if (state.tab === 'scan') { v.innerHTML = scanView(); return; }
  if (state.tab === 'learn') { v.innerHTML = '<section class="visual-feature learn-feature"><img src="https://images.unsplash.com/photo-1509440159596-0249088772ff?w=1000&auto=format&fit=crop&q=82" alt="Freshly baked bread"><div><p class="eyebrow">LEARNING CENTRE</p><h2>Learn, cook and stay informed</h2><p>Guides, food safety, recipes and community support.</p></div></section>' + learnView(); return; }
  if (state.tab === 'news') { v.innerHTML = newsView(); return; }
  if (state.tab === 'life') { v.innerHTML = lifeView(); return; }
  if (['food','outlets','street','meds'].includes(state.tab)) {
    const labels = {food:'sectionFood',outlets:'sectionOutlets',street:'sectionStreet',meds:'sectionMeds'};
    const items = sectionItems(state.tab);
    const featureImage = state.tab === 'outlets' || state.tab === 'street' ? '<img src="https://images.unsplash.com/photo-1547592180-85f173990554?w=1000&auto=format&fit=crop&q=82" alt="Prepared fresh meal"><div><p class="eyebrow">EAT OUT WITH CARE</p><h2>Eat Out &amp; Street Food</h2><p>Explore local options and ask about ingredients and cross-contact.</p></div>' : '';
    v.innerHTML = (featureImage ? '<section class="visual-feature eat-feature">' + featureImage + '</section>' : '') + `<section class="page-intro catalogue-intro"><p class="eyebrow">${esc(t('app'))}</p><h2>${esc(t(labels[state.tab]))}</h2><p>${items.length} ${esc(t('itemsFound'))}</p></section>${categoryChips(state.tab)}<div class="${state.tab === 'outlets' || state.tab === 'street' ? 'eat-results-list' : 'catalogue-list'}">${items.length ? (state.tab === 'outlets' || state.tab === 'street' ? items.map(eatCard).join('') : items.map(card).join('')) : `<div class="empty">${esc(t('noResults'))}</div>`}</div>`;
    return;
  }
  v.innerHTML = homeView();
}


function renderChrome() {
  const db = state.db, S = STR[state.lang];
  document.documentElement.lang = state.lang; document.documentElement.dir = S.dir; document.body.dir = S.dir;
  $('#appName').textContent = t('app');
  $('#tagline').textContent = t('tagline'); $('#langBtn').textContent = S.otherLang;
  $('#q').placeholder = t('search'); $('#q').value = state.query;
  $('#citySel').innerHTML = `<option value="">${esc(t('allPk'))}</option>` + Object.values(db.cities).map(c => `<option value="${esc(c.id)}"${state.city === c.id ? ' selected' : ''}>${esc(nm(c))}</option>`).join('');
  const primaryTab = state.tab === 'food' ? 'food' : state.tab === 'outlets' ? 'outlets' : ['home','scan'].includes(state.tab) ? state.tab : 'more';
  $('#tabs').innerHTML = SECTION_TABS.map(([k,l]) => `<button class="tab" role="tab" data-tab="${k}" aria-selected="${primaryTab === k}">${esc(t(l))}</button>`).join('');
  const st = staleness(db);
  let b = db.sample ? `<div class="banner sample">${esc(t('sampleBanner'))}</div>` : '';
  if (db.needs_resync) b += `<div class="banner danger">${esc(t('syncResync'))}</div>`;
  if (st.level === 'stale') b += `<div class="banner danger">${esc(t('staleWarn'))}</div>`; else if (st.level === 'aging') b += `<div class="banner">${esc(t('agingWarn'))}</div>`;
  if (state.msg && ['syncRejected','syncResync','syncOffline'].includes(state.msg.key)) b += `<div class="banner danger">${esc((state.msg.n != null ? state.msg.n + ' ' : '') + t(state.msg.key))}</div>`;
  $('#banners').innerHTML = b;
  $('#disclaimer').textContent = t('disclaimer');
  const ack = $('#ack'); ack.hidden = state.ack;
  if (!state.ack) {
    ack.innerHTML = `<div class="sheet"><h2 id="ackT">${esc(t('ackTitle'))}</h2><p>${esc(t('disclaimer'))}</p><p class="muted">${esc(t('privacyText'))}</p><div class="row"><button class="btn" data-ack>${esc(t('ackBtn'))}</button><button class="pill" type="button" data-lang>${esc(STR[state.lang].otherLang)}</button></div></div>`;
    ack.querySelector('[data-ack]')?.focus();
  }
  const ago = st.level === 'never' ? t('neverSynced') : `${t('updatedAgo')}: ${st.days === 0 ? t('today') : st.days + ' ' + t('daysAgo')}`;
  $('#syncline').innerHTML = `${esc(ago)} · #${esc(db.cursor)} · ✓ ${esc(t('offlineReady'))} · <button class="linkbtn" data-sync ${state.syncing ? 'disabled' : ''}>${esc(state.syncing ? t('syncing') : t('syncNow'))}</button> · <button class="linkbtn" data-tab="about">${esc(t('aboutTitle'))}</button>`;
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

const savePrefs = () => kvSet('prefs', { lang: state.lang, city: state.city, saved: state.saved, shopping: state.shopping, pantry: state.pantry, savedArticles: state.savedArticles, ack: state.ack });

// ---------- events ----------
document.addEventListener('click', async e => {
  const el = e.target.closest('[data-open],[data-back],[data-save],[data-list],[data-pantry],[data-save-article],[data-news-filter],[data-tab],[data-cat],[data-category-home],[data-scan],[data-ocr],[data-check-ocr],[data-start-barcode],[data-stop-barcode],[data-sync],[data-ack],[data-lang],[data-home],#langBtn'); if (!el) return;
  if (el.hasAttribute('data-ack')) { state.ack = true; render(); return savePrefs(); }
  if (el.hasAttribute('data-home')) { stopBarcodeScan(false); state.tab = 'home'; state.category = ''; state.query = ''; location.hash = ''; return render(); }
  if (el.id === 'langBtn' || el.hasAttribute('data-lang')) { stopBarcodeScan(false); state.lang = state.lang === 'en' ? 'ur' : 'en'; render(); return savePrefs(); }
  if (el.dataset.open) { location.hash = '#/item/' + encodeURIComponent(el.dataset.open); return; }
  if (el.hasAttribute('data-back')) { history.length > 1 ? history.back() : (location.hash = ''); return; }
  if (el.dataset.save) { const i = state.saved.indexOf(el.dataset.save); i < 0 ? state.saved.push(el.dataset.save) : state.saved.splice(i, 1); renderView(); return savePrefs(); }
  if (el.dataset.list) { const i = state.shopping.indexOf(el.dataset.list); i < 0 ? state.shopping.push(el.dataset.list) : state.shopping.splice(i, 1); render(); return savePrefs(); }
  if (el.dataset.pantry) { const i = state.pantry.indexOf(el.dataset.pantry); i < 0 ? state.pantry.push(el.dataset.pantry) : state.pantry.splice(i, 1); render(); return savePrefs(); }
  if (el.dataset.saveArticle) { const i = state.savedArticles.indexOf(el.dataset.saveArticle); i < 0 ? state.savedArticles.push(el.dataset.saveArticle) : state.savedArticles.splice(i, 1); render(); return savePrefs(); }
  if (el.dataset.newsFilter) { state.newsFilter = el.dataset.newsFilter; return renderView(); }
  if (el.hasAttribute('data-start-barcode')) return startBarcodeScan();
  if (el.hasAttribute('data-stop-barcode')) return stopBarcodeScan();
  if (el.dataset.tab) { stopBarcodeScan(false); state.tab = el.dataset.tab; state.category = ''; state.query = ''; location.hash = ''; return render(); }
  if (el.dataset.categoryHome) { state.tab = 'food'; state.category = el.dataset.categoryHome; state.query = ''; return render(); }
  if (el.hasAttribute('data-cat')) { state.category = el.dataset.cat; return renderView(); }
  if (el.hasAttribute('data-scan')) { stopBarcodeScan(false); const code = $('#bc').value; if (!/^\d{8,14}$/.test(String(code).replace(/\D/g, ''))) { state.barcodeError = t('scanNotProductBarcode'); return renderView(); } lookupBarcodeOnline(String(code).replace(/\D/g, '')); return renderView(); }
  if (el.hasAttribute('data-ocr')) return readLabelPhoto();
  if (el.hasAttribute('data-check-ocr')) { state.ocrText = $('#ocrText')?.value || ''; state.ocrHits = findLabelIngredients(state.ocrText); return renderView(); }
  if (el.hasAttribute('data-sync')) return sync();
});
document.addEventListener('input', e => { if (e.target.matches('[data-home-search]')) { state.query = e.target.value; $('#q').value = state.query; renderView(); return; } });
$('#q').addEventListener('input', e => { state.query = e.target.value; if (location.hash) history.replaceState(null, '', location.pathname); renderView(); });
$('#citySel').addEventListener('change', e => { state.city = e.target.value; renderView(); savePrefs(); });
addEventListener('hashchange', renderView);
document.addEventListener('visibilitychange', () => { if (document.hidden) stopBarcodeScan(false); });
addEventListener('pagehide', () => stopBarcodeScan(false));

// ---------- boot (offline-first: local copy first, network only to refresh) ----------
(async function boot() {
  idb = await openDb();
  const prefs = await kvGet('prefs'); if (prefs) Object.assign(state, { lang: prefs.lang || 'en', city: prefs.city || '', saved: prefs.saved || [], shopping: prefs.shopping || [], pantry: prefs.pantry || [], savedArticles: prefs.savedArticles || [], ack: !!prefs.ack });
  try { const r = await fetch('config.json'); if (r.ok) state.cfg = await r.json(); } catch {}
  state.db = await kvGet('db');
  if (!state.db) { state.db = await (await fetch('data/bundle.json')).json(); await kvSet('db', state.db); }
  render();
  if ('serviceWorker' in navigator && !state.native) navigator.serviceWorker.register('sw.js').catch(() => {});   // the Android app bundles its own files
  if (navigator.onLine) sync();
})();
