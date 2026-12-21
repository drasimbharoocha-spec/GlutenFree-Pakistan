// GlutenCheck core logic. Pure functions, no DOM, no storage: runs in browser and Node.
// The rules here mirror docs/GlutenCheck_Pakistan_Data_Pack.md (safety model) and are
// covered by tests/core.test.mjs. Display code must go through displayStatus(), never
// read assessment.status directly.

export const STATUSES = ['verified_gf', 'considered_gf', 'conditional', 'contains_gluten', 'unverified'];
export const STALE_DAYS = { aging: 7, stale: 30 };

// ---------- text normalisation (English, Urdu script, Roman Urdu) ----------
const AR_MAP = { 'ي':'ی','ى':'ی','ئ':'ی','ك':'ک','ه':'ہ','ة':'ہ','ۀ':'ہ','ھ':'ہ','أ':'ا','إ':'ا','آ':'ا','ؤ':'و' };
const MARKS = /[\u064B-\u065F\u0670\u0640\u200C\u200D\u06D6-\u06ED]/g;

export function normalize(text) {
  if (text == null) return '';
  let s = String(text).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  s = s.replace(MARKS, '').replace(/[يىئكهةۀھأإآؤ]/g, ch => AR_MAP[ch] || ch);
  s = s.replace(/[^a-z0-9\u0600-\u06FF]+/g, ' ').trim().replace(/\s+/g, ' ');
  return s;
}

// Light phonetic key so common Roman Urdu spellings collide: sooji/suji, daal/dal, aloo/alu.
export function romanKey(s) {
  return normalize(s)
    .replace(/oo|ou/g, 'u').replace(/ee|ii/g, 'i').replace(/aa/g, 'a')
    .replace(/w/g, 'v').replace(/ph/g, 'f').replace(/(.)\1+/g, '$1');
}

function lev(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      dp[i][j] = Math.min(dp[i-1][j] + 1, dp[i][j-1] + 1, dp[i-1][j-1] + (a[i-1] === b[j-1] ? 0 : 1));
  return dp[a.length][b.length];
}

function tokenScore(qt, tokens) {
  let best = 0;
  const qr = romanKey(qt);
  for (const t of tokens) {
    if (t === qt) return 100;
    if (t.startsWith(qt)) best = Math.max(best, 80);
    else if (romanKey(t) === qr) best = Math.max(best, 70);
    else if (qt.length >= 3 && t.includes(qt)) best = Math.max(best, 55);
    else if (qt.length >= 4 && lev(qt, t, 1) <= 1) best = Math.max(best, 40);
  }
  return best;
}

function scoreKeys(qTokens, keys) {
  const tokens = [...new Set(keys.flatMap(k => normalize(k).split(' ')).filter(Boolean))];
  let sum = 0;
  for (const qt of qTokens) {
    const s = tokenScore(qt, tokens);
    if (s === 0) return 0;
    sum += s;
  }
  const avg = sum / qTokens.length;
  const whole = normalize(qTokens.join(' '));
  return keys.some(k => normalize(k) === whole) ? avg + 15 : avg;
}

// ---------- model helpers ----------
export function itemKeys(db, item) {
  const brand = db.brands?.[item.brand_id];
  return [item.name_en, item.name_ur, ...(item.aliases || []), brand?.name, brand?.name_ur,
          ...(item.variants || []).flatMap(v => [v.name, v.flavour])].filter(Boolean);
}

export function ingredientKeys(ing) {
  return [ing.canonical_name.replace(/_/g, ' '), ing.name_ur, ...(ing.aliases || [])].filter(Boolean);
}

export function allAssessed(item) {
  // [{variant|null, assessment|null, formulation|null}] — one entry per exact target.
  if (item.variants?.length) {
    return item.variants.map(v => ({ variant: v, assessment: v.assessment || null, formulation: v.formulation || null }));
  }
  return [{ variant: null, assessment: item.assessment || null, formulation: null }];
}

// ---------- THE safety gate ----------
// Returns what the UI is allowed to show as the status for one exact target.
// Defensive: mirrors the server's publication rules so a bad/partial bundle can never
// make something look safer than the evidence supports.
export function displayStatus(item, variant, now = new Date()) {
  const assessment = variant ? variant.assessment : item.assessment;
  const formulation = variant ? variant.formulation : null;
  const base = { status: 'unverified', reason: null, withdrawn: null, overdue: false, discontinued: !!(variant && variant.is_active === false) };

  if (item.withdrawn) return { ...base, status: 'unverified', reason: 'item_withdrawn', withdrawn: item.withdrawn };
  if (variant?.withdrawn) return { ...base, reason: 'variant_withdrawn', withdrawn: variant.withdrawn };
  if (!assessment) return { ...base, reason: 'no_assessment' };
  if (assessment.withdrawn) return { ...base, reason: 'assessment_withdrawn', withdrawn: assessment.withdrawn };
  if (!STATUSES.includes(assessment.status)) return { ...base, reason: 'invalid_status' };

  const claimsSomething = assessment.status !== 'unverified';
  if (claimsSomething && !(assessment.evidence && assessment.evidence.length)) return { ...base, reason: 'missing_evidence' };
  // An assessment is only valid for the formulation it was made against.
  if (variant && assessment.formulation_id && formulation && assessment.formulation_id !== formulation.id)
    return { ...base, reason: 'formulation_changed' };

  const overdue = !!assessment.next_review_at && new Date(assessment.next_review_at) < now;
  return { ...base, status: assessment.status, reason: null, overdue };
}

// One badge row for list views. Never collapses different variants into one green tick.
export function summarize(item, now = new Date()) {
  const rows = allAssessed(item).map(t => displayStatus(item, t.variant, now));
  const withdrawn = rows.find(r => r.withdrawn);
  const set = [...new Set(rows.map(r => r.status))];
  if (item.withdrawn) return { kind: 'withdrawn', statuses: set };
  if (set.length === 1) return { kind: 'single', status: set[0], statuses: set, anyOverdue: rows.some(r => r.overdue), anyWithdrawn: !!withdrawn };
  return { kind: 'varies', statuses: set, anyOverdue: rows.some(r => r.overdue), anyWithdrawn: !!withdrawn };
}

// ---------- search ----------
export function lookupBarcode(db, code) {
  const digits = String(code || '').replace(/\D/g, '');
  if (digits.length < 8) return null;
  for (const item of Object.values(db.items))
    for (const v of item.variants || [])
      if (v.barcode && v.barcode.replace(/\D/g, '') === digits) return { item, variant: v };
  return null; // unknown barcode: the UI must say "not in database", never "safe"
}

export function search(db, query, { cityId = null, itemType = null, categoryId = null, limit = 40 } = {}) {
  const q = normalize(query);
  const result = { query, items: [], ingredients: [], barcode: null, empty: false };
  if (!q) return result;
  if (/^\d{8,14}$/.test(q.replace(/ /g, ''))) {
    result.barcode = lookupBarcode(db, q);
    result.empty = !result.barcode;
    return result;
  }
  const qTokens = q.split(' ');
  for (const item of Object.values(db.items)) {
    if (itemType && item.item_type !== itemType) continue;
    if (categoryId && item.category !== categoryId) continue;
    // Packaged goods are nationwide; outlet/street items are filtered by city.
    if (cityId && item.cities?.length && !item.cities.includes(cityId)) continue;
    const score = scoreKeys(qTokens, itemKeys(db, item));
    if (score > 0) result.items.push({ item, score });
  }
  result.items.sort((a, b) => b.score - a.score || a.item.name_en.localeCompare(b.item.name_en));
  result.items = result.items.slice(0, limit);

  for (const ing of Object.values(db.ingredients || {})) {
    const score = scoreKeys(qTokens, ingredientKeys(ing));
    if (score >= 70) result.ingredients.push({ ingredient: ing, score, usedIn: itemsUsing(db, ing) });
  }
  result.ingredients.sort((a, b) => b.score - a.score);
  result.empty = !result.items.length && !result.ingredients.length;
  return result;
}

export function itemsUsing(db, ing) {
  const keys = ingredientKeys(ing).map(normalize).filter(Boolean);
  const out = [];
  for (const item of Object.values(db.items))
    for (const v of item.variants || []) {
      const text = ` ${normalize(v.formulation?.ingredients_text)} `;
      if (keys.some(k => text.includes(` ${k} `))) { out.push({ item, variant: v }); break; }
    }
  return out;
}

// ---------- staleness ----------
export function staleness(db, now = new Date()) {
  if (!db.synced_at) return { level: 'never', days: null };
  const days = Math.floor((now - new Date(db.synced_at)) / 86400000);
  const level = days > STALE_DAYS.stale ? 'stale' : days >= STALE_DAYS.aging ? 'aging' : 'fresh';
  return { level, days };
}

// ---------- incremental sync (client side of GET /rpc/get_sync_changes) ----------
// Properties enforced here, each covered by a test:
//   * idempotent: replaying a feed never changes the result
//   * ordered: applied by change_id; cursor never moves backwards
//   * older entity_version never overwrites a newer one
//   * withdrawals retain the record and mark it; nothing is silently deleted
//   * a change that cannot be applied halts the cursor and requests a full resync
//     (we never advance past something we could not apply)
export function applyChanges(db, changes, now = new Date()) {
  const out = structuredClone(db);
  out.cursor ??= 0;
  const log = { applied: [], ignored: [], halted: null };
  for (const c of [...changes].sort((a, b) => a.change_id - b.change_id)) {
    if (c.change_id <= out.cursor) { log.ignored.push([c.change_id, 'already applied']); continue; }
    const r = applyOne(out, c);
    if (r === 'halt') { log.halted = c.change_id; out.needs_resync = true; break; }
    (r === 'ok' ? log.applied : log.ignored).push([c.change_id, r]);
    out.cursor = c.change_id;
  }
  if (!log.halted) out.synced_at = now.toISOString();
  return { db: out, log };
}

function findAssessment(db, id) {
  for (const item of Object.values(db.items)) {
    if (item.assessment?.id === id) return item.assessment;
    for (const v of item.variants || []) if (v.assessment?.id === id) return v.assessment;
  }
  return null;
}

function applyOne(db, c) {
  const p = c.payload || {};
  const ver = c.entity_version ?? 1;
  switch (c.operation) {
    case 'upsert': {
      if (c.entity_type === 'catalog_item') {
        const cur = db.items[c.entity_id];
        if (cur && (cur.version ?? 0) > ver) return 'older version';
        const keep = cur?.withdrawn ? { withdrawn: cur.withdrawn } : {};
        db.items[c.entity_id] = { ...p, id: c.entity_id, version: ver, ...keep };
        return 'ok';
      }
      if (/_assessment$/.test(c.entity_type)) {
        const item = db.items[p.catalog_item_id];
        if (!item) return 'halt';
        const target = p.product_variant_id ? (item.variants || []).find(v => v.id === p.product_variant_id) : item;
        if (!target) return 'halt';
        if (target.assessment && (target.assessment.version ?? 0) > ver) return 'older version';
        target.assessment = { ...p.assessment, id: c.entity_id, version: ver, formulation_id: p.formulation_id ?? p.assessment?.formulation_id };
        return 'ok';
      }
      return 'unknown entity type';
    }
    case 'deactivate': {
      for (const item of Object.values(db.items)) for (const v of item.variants || []) if (v.id === c.entity_id) { v.is_active = false; return 'ok'; }
      return 'halt';
    }
    case 'withdraw': {
      const mark = { reason: p.reason || 'withdrawn', at: p.withdrawn_at || c.published_at, change_id: c.change_id };
      if (c.entity_type === 'catalog_item') { if (!db.items[c.entity_id]) return 'halt'; db.items[c.entity_id].withdrawn = mark; return 'ok'; }
      if (c.entity_type === 'product_variant') {
        for (const item of Object.values(db.items)) for (const v of item.variants || []) if (v.id === c.entity_id) { v.withdrawn = mark; return 'ok'; }
        return 'halt';
      }
      if (c.entity_type === 'safety_assessment') { const a = findAssessment(db, c.entity_id); if (!a) return 'halt'; a.withdrawn = mark; return 'ok'; }
      return 'unknown entity type';
    }
    default: return 'unknown operation';
  }
}

// ---------- evidence presentation ----------
export const EVIDENCE_RANK = ['lab_report','manufacturer_document','package_label','qualified_professional','celiac_organisation',
  'community_resource','public_social_media','retailer_listing','consumer_report','other'];
export const sortEvidence = ev => [...(ev || [])].sort((a, b) => EVIDENCE_RANK.indexOf(a.type) - EVIDENCE_RANK.indexOf(b.type));

// ---------- static-release refresh ----------
// A newer snapshot replaces the catalogue, but nothing is silently dropped: an item the user already
// had that is missing from the new snapshot is KEPT and marked withdrawn ('removed'), never deleted.
export function mergeSnapshot(local, remote, now = new Date()) {
  if (!local) return { db: { ...structuredClone(remote), synced_at: now.toISOString() }, changed: true, removed: [] };
  if ((remote.version ?? 0) <= (local.version ?? 0)) return { db: local, changed: false, removed: [] };
  const db = structuredClone(remote), removed = [];
  for (const [id, item] of Object.entries(local.items || {})) {
    if (db.items[id]) continue;
    const kept = structuredClone(item);
    if (!kept.withdrawn) { kept.withdrawn = { reason_key: 'removed', at: now.toISOString() }; removed.push(id); }
    db.items[id] = kept;
  }
  db.synced_at = now.toISOString(); db.needs_resync = false;
  return { db, changed: true, removed };
}

const REL_ORDER = ['contains_gluten', 'potential_source', 'naturally_gf_ingredient', 'unknown', 'not_gluten_related'];
export function groupIngredients(db) {
  const all = Object.values(db.ingredients || {});
  return REL_ORDER.map(relevance => ({ relevance, list: all.filter(i => i.gluten_relevance === relevance).sort((a, b) => a.canonical_name.localeCompare(b.canonical_name)) }))
    .filter(g => g.list.length);
}

// A downloaded snapshot is DATA FROM THE NETWORK: validate its shape and refuse anything that would weaken what the user already has.
export function checkSnapshot(local, remote) {
  if (!remote || typeof remote !== 'object') return { ok: false, reason: 'not an object' };
  if (remote.schema_version !== 1) return { ok: false, reason: 'unknown schema_version' };
  if (!Number.isInteger(remote.version)) return { ok: false, reason: 'missing version' };
  for (const k of ['items', 'ingredients', 'categories', 'cities'])
    if (!remote[k] || typeof remote[k] !== 'object' || Array.isArray(remote[k])) return { ok: false, reason: 'missing ' + k };
  if (local?.channel === 'public' && remote.channel !== 'public') return { ok: false, reason: 'channel downgrade' };
  if (remote.channel !== 'dev' && remote.sample) return { ok: false, reason: 'sample data in a real channel' };
  for (const [id, item] of Object.entries(remote.items)) {
    const assessments = [item.assessment, ...(item.variants || []).map(v => v.assessment)].filter(Boolean);
    for (const a of assessments) {
      if (!STATUSES.includes(a.status)) return { ok:false, reason:`unknown status: ${id}` };
      if (a.status !== 'unverified' && !(a.evidence && a.evidence.length)) return { ok:false, reason:`claim without evidence: ${id}` };
    }
  }
  return { ok: true };
}
