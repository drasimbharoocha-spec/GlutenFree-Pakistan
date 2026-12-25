import { search, lookupBarcode, displayStatus, summarize, allAssessed, applyChanges, mergeSnapshot, checkSnapshot, groupIngredients, staleness, sortEvidence } from './core.js';
import { STR } from './i18n.js';
import { searchOpenFoodFacts, submitCommunityRecord } from './online.js';

const $ = s => document.querySelector(s);
const tr = (en, ur) => state.lang === 'ur' ? ur : en;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
const ICON = { verified_gf:'✔', considered_gf:'◐', conditional:'⚠', contains_gluten:'✖', unverified:'?' };

const state = { native: /GlutenFreePakistanAndroid/.test(navigator.userAgent), db: null, lang: 'en', city: '', tab: 'home', query: '', queryDraft: '', category: '', saved: [], shopping: [], pantry: [], savedArticles: [], newsFilter: 'all', ack: false, cfg: {}, scan: null, barcodeScanning: false, barcodeError: '', barcodeBusy: false, ocrBusy: false, ocrProgress: 0, ocrText: '', ocrHits: [], ocrError: '', ocrConfidence: -1, ocrQualityWarning: '', ocrFileName: '', labelCameraActive: false, labelCameraStream: null, labelPhotoBlob: null, labelPhotoUrl: '', msg: null, syncing: false, storageOk: true, communityOptIn: false, onlineResults: [], onlineBusy: false, onlineError: '' };
const SECTION_TABS = [['home','navHome'],['food','navProducts'],['outlets','navEat'],['scan','navScan']];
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
      state.scan = { code: digits, hit: lookupBarcode(state.db, digits) };
      if (state.communityOptIn) submitCommunityRecord(state.cfg, {kind:'barcode',query:digits,barcode:digits,results:[],source:'local_catalogue'}).catch(()=>{});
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
async function runOnlineSearch(kind, value) {
  const query = String(value || '').trim();
  if (!query) { state.onlineError = t('onlineNeedQuery'); return renderView(); }
  if (!navigator.onLine) { state.onlineError = t('onlineNeedsInternet'); return renderView(); }
  state.onlineBusy = true; state.onlineError = ''; state.onlineResults = []; renderView();
  try {
    const results = await searchOpenFoodFacts(kind, query); state.onlineResults = results;
    if (state.communityOptIn) { const submitted = await submitCommunityRecord(state.cfg, { kind, query:query.slice(0,4000), barcode:kind === 'barcode' ? query : null, results:results.slice(0,8).map(x => ({code:x.code,product_name:x.product_name,brands:x.brands,ingredients_text:x.ingredients_text,allergens:x.allergens,traces:x.traces,url:x.url})), source:'open_food_facts' }); if (!submitted.ok && submitted.reason !== 'not_configured') state.onlineError = t('contributePending'); }
    if (!results.length) state.onlineError = t('onlineNoResults');
  } catch (error) { state.onlineError = `${t('onlineFailed')} ${String(error?.message || '').slice(0,120)}`; }
  state.onlineBusy = false; renderView();
}
function normaliseOcrText(value) {
  return String(value || '').normalize('NFKC').toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ').replace(/\s+/g, ' ').trim();
}
function editDistance(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 99;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, prev[j] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = next;
  }
  return prev[b.length];
}
function findLabelIngredients(text) {
  const normalised = normaliseOcrText(text);
  const haystack = ` ${normalised} `;
  const tokens = normalised.split(' ').filter(Boolean);
  const found = [];
  for (const ingredient of Object.values(state.db?.ingredients || {})) {
    const terms = [String(ingredient.canonical_name || '').replace(/_/g, ' '), ...(ingredient.aliases || [])];
    const exact = [];
    const possible = [];
    for (const term of [...new Set(terms)]) {
      const candidate = normaliseOcrText(term);
      if (!candidate) continue;
      if (haystack.includes(` ${candidate} `)) { exact.push(term); continue; }
      const parts = candidate.split(' ');
      if (parts.length !== 1 || candidate.length < 4) continue;
      const near = tokens.find(token => token.length >= 4 && token[0] === candidate[0] && editDistance(token, candidate) <= (candidate.length >= 9 ? 2 : 1));
      if (near) possible.push(`${term} (OCR read "${near}")`);
    }
    if (exact.length || possible.length) found.push({ ingredient, matches: [...new Set(exact)], possibleMatches: [...new Set(possible)] });
  }
  return found.sort((a, b) => String(a.ingredient.canonical_name).localeCompare(String(b.ingredient.canonical_name)));
}
async function startLabelCamera() {
  stopLabelCamera(false);
  state.ocrError = '';
  try {
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) throw new Error('Camera access is unavailable.');
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
    state.labelCameraStream = stream;
    state.labelCameraActive = true;
    renderView();
    const video = $('#labelCameraVideo');
    if (!video) throw new Error('Camera preview could not be displayed.');
    video.srcObject = stream;
    await video.play();
  } catch (error) {
    stopLabelCamera(false);
    const message = String(error?.message || '');
    state.ocrError = /denied|permission|notallowed/i.test(message) ? t('scanCameraDenied') : t('scanCameraError');
    renderView();
  }
}
function stopLabelCamera(render = true) {
  try { state.labelCameraStream?.getTracks?.().forEach(track => track.stop()); } catch {}
  state.labelCameraStream = null;
  state.labelCameraActive = false;
  if (render && state.tab === 'scan') renderView();
}
function captureLabelPhoto() {
  const video = $('#labelCameraVideo');
  if (!video || !video.videoWidth || !video.videoHeight) { state.ocrError = t('scanCameraError'); renderView(); return; }
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, 2400 / Math.max(video.videoWidth, video.videoHeight));
  canvas.width = Math.round(video.videoWidth * scale);
  canvas.height = Math.round(video.videoHeight * scale);
  canvas.getContext('2d', { alpha: false }).drawImage(video, 0, 0, canvas.width, canvas.height);
  canvas.toBlob(blob => {
    if (!blob) { state.ocrError = t('scanOcrError'); renderView(); return; }
    state.labelPhotoBlob = blob;
    if (state.labelPhotoUrl) URL.revokeObjectURL(state.labelPhotoUrl);
    state.labelPhotoUrl = URL.createObjectURL(blob);
    state.ocrFileName = 'Camera photo';
    state.ocrError = '';
    stopLabelCamera(false);
    renderView();
  }, 'image/jpeg', 0.95);
}
function imageToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || '').split(',')[1] || '');
    reader.onerror = () => reject(new Error('Could not prepare the captured image.'));
    reader.readAsDataURL(blob);
  });
}
async function enhanceLabelImage(blob) {
  const bitmap = await createImageBitmap(blob);
  const scale = Math.min(2, 2400 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext('2d', { alpha: false });
  ctx.filter = 'grayscale(1) contrast(1.35) brightness(1.04)';
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  return new Promise((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error('Could not enhance label image.')), 'image/jpeg', 0.94));
}
function nativeMlKitAvailable() {
  return !!(state.native && window.gfpOcr && typeof window.gfpOcr.postMessage === 'function');
}
let pendingNativeOcr = null;
if (window.gfpOcr) {
  window.gfpOcr.onmessage = event => {
    if (!pendingNativeOcr) return;
    try {
      const response = JSON.parse(event.data || '{}');
      const pending = pendingNativeOcr;
      pendingNativeOcr = null;
      clearTimeout(pending.timer);
      if (response.error) pending.reject(new Error(response.error));
      else pending.resolve({ text: String(response.text || ''), confidence: Number(response.confidence ?? -1) });
    } catch {
      if (pendingNativeOcr) {
        const pending = pendingNativeOcr;
        pendingNativeOcr = null;
        clearTimeout(pending.timer);
        pending.reject(new Error('Invalid response from on-device OCR.'));
      }
    }
  };
}
async function recognizeWithMlKit(blob) {
  if (!nativeMlKitAvailable()) throw new Error('On-device OCR is unavailable in this app build.');
  const image = await imageToBase64(blob);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pendingNativeOcr = null;
      reject(new Error('On-device OCR timed out. Try a closer, sharper photo.'));
    }, 45000);
    pendingNativeOcr = { resolve, reject, timer };
    try { window.gfpOcr.postMessage(JSON.stringify({ type: 'recognize', image })); }
    catch (error) { clearTimeout(timer); pendingNativeOcr = null; reject(error); }
  });
}
function ocrTextScore(result) {
  const words = String(result.text || '').match(/[\p{L}\p{N}]{2,}/gu) || [];
  const confidence = Number(result.confidence);
  return (confidence >= 0 ? confidence * 100 : 0) + Math.min(words.length, 120) * 0.25;
}
async function readLabelPhoto() {
  const file = state.labelPhotoBlob;
  if (!file) { state.ocrError = t('scanNoPhoto'); return renderView(); }
  if (!nativeMlKitAvailable() && !navigator.onLine) { state.ocrError = t('scanNeedsInternet'); return renderView(); }
  if (file.size > 15 * 1024 * 1024) { state.ocrError = t('scanOcrError'); return renderView(); }
  state.ocrBusy = true; state.ocrProgress = 0; state.ocrText = ''; state.ocrHits = []; state.ocrError = ''; state.ocrConfidence = -1; state.ocrQualityWarning = '';
  renderView();
  let worker = null;
  try {
    if (nativeMlKitAvailable()) {
      state.ocrProgress = 15; renderView();
      const original = await recognizeWithMlKit(file);
      state.ocrProgress = 55; renderView();
      const enhanced = await recognizeWithMlKit(await enhanceLabelImage(file));
      const best = ocrTextScore(enhanced) > ocrTextScore(original) ? enhanced : original;
      state.ocrText = best.text.trim();
      state.ocrConfidence = best.confidence;
      const wordCount = (state.ocrText.match(/[\p{L}\p{N}]{2,}/gu) || []).length;
      if (!state.ocrText || wordCount < 4 || (best.confidence >= 0 && best.confidence < 0.55)) state.ocrQualityWarning = t('scanLowConfidence');
    } else {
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
      state.ocrConfidence = Number(result?.data?.confidence ?? -1) / 100;
      if ((state.ocrText.match(/[\p{L}\p{N}]{2,}/gu) || []).length < 4) state.ocrQualityWarning = t('scanLowConfidence');
    }
    state.ocrHits = findLabelIngredients(state.ocrText);
    if (!state.ocrText) state.ocrError = t('scanOcrError');
  } catch (error) {
    const detail = String(error?.message || error || '').trim();
    state.ocrError = `${t('scanOcrError')}${detail ? ` (${detail.slice(0,220)})` : ''}`;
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

// Resolve product shopping links by the selected city. Never fall back to an overseas manufacturer page.
function productRetailerLinks(item) {
  const byCity = item.retailer_links || {};
  const links = state.city ? (byCity[state.city] || []) : Object.values(byCity).flat();
  const seen = new Set();
  return links.filter(x => {
    if (!x || typeof x.url !== 'string' || !/^https:\/\//i.test(x.url) || seen.has(x.url)) return false;
    seen.add(x.url); return true;
  });
}
function productPrimaryLink(item) {
  const links = productRetailerLinks(item);
  return links[0]?.url || '';
}

// ---------- views ----------
function card(item) {
  const summary = summarize(item);
  let badges;
  if (summary.kind === 'withdrawn') badges = wBadge();
  else if (summary.kind === 'varies') badges = `<span class="badge s-unverified">≠ ${esc(t('varies'))}</span>` +
    allAssessed(item).map(a => badge(displayStatus(item, a.variant).status, true)).join('');
  else badges = badge(summary.status);
  const brand = state.db.brands[item.brand_id];
  const sub = item.outlet ? item.outlet.business + (item.outlet.branch ? ' · ' + item.outlet.branch : '') : (brand?.name || '');
  const photo = item.image_url
    ? `<img class="product-thumb" src="${esc(item.image_url)}" data-brand-fallback="${esc(item.brand_logo_url || item.brand_wordmark_fallback_url || '')}" onerror="if(this.dataset.brandFallback){this.onerror=null;this.src=this.dataset.brandFallback}" alt="${esc(t('productPhoto'))}: ${esc(nm(item))}" loading="lazy">`
    : `<span class="image-placeholder">${esc(t('photoMissing'))}</span>`;
  const retailerUrl = productPrimaryLink(item);
  const productName = retailerUrl ? `<a class="product-name product-link" data-product-link href="${esc(retailerUrl)}" target="_blank" rel="noopener noreferrer">${esc(nm(item))}</a>` : `<strong class="product-name">${esc(nm(item))}</strong>`;
  return `<div class="card product-card" data-open="${esc(item.id)}" role="button" tabindex="0">${photo}<span class="product-copy">${productName}<span class="muted">${esc(t('type_' + item.item_type))}${sub ? ' · ' + esc(sub) : ''}</span><span class="row">${badges}</span></span></div>`;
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
  const saved = state.saved.includes(item.id), listed = state.shopping.includes(item.id), inPantry = state.pantry.includes(item.id);
  const brand = state.db.brands[item.brand_id], meta = item.catalogue || {};
  const photo = item.image_url
    ? `<img class="detail-photo" src="${esc(item.image_url)}" data-brand-fallback="${esc(item.brand_wordmark_fallback_url || item.brand_logo_url || '')}" onerror="if(this.dataset.brandFallback){this.onerror=null;this.src=this.dataset.brandFallback}" alt="${esc(t('productPhoto'))}: ${esc(nm(item))}" loading="lazy">`
    : `<div class="detail-photo-placeholder"><span aria-hidden="true">🍫</span><small>${esc(t('photoMissing'))}</small></div>`;
  const assessments = allAssessed(item);
  const assessment = assessments[0] || {};
  const status = assessment.status || 'unverified';
  const statusLabel = t('status_' + status) || t('rel_' + status);
  const itemWarn = item.withdrawn ? `<div class="banner danger">⛔ ${esc(t('withdrawnOn'))} ${esc(fmtDate(item.withdrawn.at))}: ${bdi(wReason(item.withdrawn))}</div>` : '';
  const med = ['medicine','cosmetic','personal_care'].includes(item.item_type) ? `<div class="banner">💊 ${esc(t('medNote'))}</div>` : '';
  const out = item.outlet ? `<dl class="kv"><dt>${esc(t('outlet'))}</dt><dd>${bdi(item.outlet.business + ' · ' + item.outlet.branch)}</dd><dt>${esc(t('address'))}</dt><dd>${bdi(item.outlet.address)}</dd><dt>${esc(t('sharedEq'))}</dt><dd>${item.outlet.shared_equipment === true ? esc(t('yes')) : item.outlet.shared_equipment === false ? esc(t('no')) : esc(t('unknown'))}</dd></dl>` : '';
  const pack = meta.pack || item.variants?.[0]?.pack_size || '';
  const facts = `<dl class="kv"><dt>${esc(t('category'))}</dt><dd>${esc(nm(state.db.categories[item.category] || {name_en:item.category || t('notRecorded')}))}</dd>${pack ? `<dt>${esc(t('pack'))}</dt><dd>${bdi(pack)}</dd>` : ''}<dt>${esc(t('manufacturer'))}</dt><dd>${esc(brand?.name || t('notRecorded'))}</dd><dt>${esc(t('madeIn'))}</dt><dd>${esc(item.variants?.[0]?.manufacturing_country ? country(item.variants[0].manufacturing_country) : t('notRecorded'))}</dd><dt>${esc(t('market'))}</dt><dd>${esc(item.variants?.[0]?.market_country ? country(item.variants[0].market_country) : t('notRecorded'))}</dd><dt>${esc(t('barcode'))}</dt><dd dir="ltr">${esc(item.variants?.[0]?.barcode || t('notRecorded'))}</dd></dl>`;
  const form = item.variants?.[0]?.formulation || item.formulation || {};
  const labelInfo = `<h3>${esc(t('labelDetails'))}</h3><dl class="kv"><dt>${esc(t('ingredients'))}</dt><dd>${esc(form.ingredients_text || t('notRecorded'))}</dd><dt>${esc(t('allergens'))}</dt><dd>${esc(form.allergen_text || t('notRecorded'))}</dd><dt>${esc(t('claim'))}</dt><dd>${esc(form.manufacturer_claim || t('notRecorded'))}</dd><dt>${esc(t('crossContact'))}</dt><dd>${esc(form.cross_contact || t('notRecorded'))}</dd></dl>`;
  const description = item.description ? `<p>${esc(item.description)}</p>` : '';
  const note = meta.note ? `<p>${esc(meta.note)}</p>` : '';
  const sourceMeta = meta.source_sheet ? `<p class="muted">${esc(t('sourceSheet'))}: ${esc(meta.source_sheet)} · ${esc(t('sourceLabel'))}: ${esc(meta.source_label || t('notRecorded'))}</p>` : '';
  const sourceLinks = (meta.sources || []).length ? `<h3>${esc(t('sources'))}</h3><ul class="plain">${meta.sources.map(u => { const label = Array.isArray(u) ? u[0] : u, url = Array.isArray(u) ? u[1] : u; return `<li><a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a></li>`; }).join('')}</ul>` : '';
  const retailerLinks = productRetailerLinks(item);
  const retailerCity = state.city ? nm(state.db.cities[state.city] || {name_en:state.city}) : '';
  const retailerHeading = state.city ? t('buyInCity').replace('{city}', retailerCity) : t('buyInPakistan');
  const retailerFallback = state.city ? t('noRetailerCity').replace('{city}', retailerCity) : t('noRetailerPakistan');
  const retailerSection = item.retailer_links ? `<h3>${esc(retailerHeading)}</h3>${retailerLinks.length ? `<ul class="plain">${retailerLinks.map(x => `<li><a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(x.label)}</a></li>`).join("")}</ul><p class="muted">${esc(t('retailerDeliveryNote'))}</p>` : `<p class="muted">${esc(retailerFallback)}</p>`}` : "";
  const verdict = status === 'verified_gf' ? '✓ Verified Gluten-Free' : statusLabel;
  return `<button class="linkbtn" data-back>← ${esc(t('back'))}</button>
    <section class="product-detail-hero"><div class="detail-photo-wrap">${photo}</div><div class="detail-title-block"><h2>${productPrimaryLink(item) ? `<a class="product-link" href="${esc(productPrimaryLink(item))}" target="_blank" rel="noopener noreferrer">${esc(nm(item))}</a>` : esc(nm(item))}</h2><p class="muted">${esc(brand?.name || t('notRecorded'))} · ${esc(pack || '')}</p><span class="detail-verdict ${status === 'verified_gf' ? 'verified' : ''}">${status === 'verified_gf' ? '✓' : '•'} ${esc(verdict)}</span></div></section>
    <section class="detail-safety-card"><span class="detail-safety-icon">${status === 'verified_gf' ? '✓' : 'i'}</span><div><strong>${status === 'verified_gf' ? 'Gluten-Free' : esc(statusLabel)}</strong><p>${esc(assessment.rationale || assessment.summary || meta.note || 'Review the current pack, ingredients and cross-contact information before use.')}</p></div></section>
    <nav class="detail-tabs" aria-label="Product information"><a href="#detail-facts">Details</a><a href="#detail-ingredients">Ingredients</a><a href="#detail-notes">Notes</a><a href="#detail-sources">Sources</a></nav>
    ${itemWarn}${med}<section id="detail-facts" class="detail-section">${facts}${out}</section>
    <section id="detail-ingredients" class="detail-section">${labelInfo}</section>
    <section id="detail-notes" class="detail-section">${assessments.map(x => targetBlock(item,x)).join('')}${description}${note}${sourceMeta}</section>
    <section id="detail-sources" class="detail-section">${sourceLinks}${retailerSection}</section>
    <div class="row detail-actions"><button class="btn${saved ? ' ghost' : ''}" data-save="${esc(item.id)}">${esc(saved ? t('unsave') : t('save'))}</button><button class="btn ghost" data-list="${esc(item.id)}">${esc(listed ? t('removeShopping') : t('addShopping'))}</button><button class="btn ghost" data-pantry="${esc(item.id)}">${esc(inPantry ? t('removePantry') : t('addPantry'))}</button></div>`;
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
  const order = ['verified_gf','considered_gf','conditional','contains_gluten','unverified'];
  return `<h2>${esc(t('aboutTitle'))}</h2><p>${esc(t('aboutIntro'))}</p>
    ${order.map(status => `<div class="card static"><div class="row">${badge(status)}</div><p>${esc(t('def_' + status))}</p></div>`).join('')}
    <h2>${esc(t('principles'))}</h2><ul class="plain"><li>${esc(t('p1'))}</li><li>${esc(t('p2'))}</li><li>${esc(t('p4'))}</li></ul>
    <h2>${esc(t('privacyTitle'))}</h2><p>${esc(t('privacyText'))}</p><div class="card static"><strong>${esc(t('contributeTitle'))}</strong><p>${esc(t('contributeText'))}</p><label class="row"><input type="checkbox" data-community-optin ${state.communityOptIn ? 'checked' : ''}> ${esc(t('contributeOptIn'))}</label><p class="muted">${esc(state.cfg.supabase_url && state.cfg.supabase_anon_key ? t('contributeConnected') : t('contributeNotConnected'))}</p></div><h2>${esc(t('termsTitle'))}</h2><p>${esc(t('termsText'))}</p>
    ${(() => { const m = mailto('Gluten Free Pakistan: report a problem or suggest a product', `Data version: ${state.db.version}\n\n`); return m ? `<p><a href="${esc(m)}">${esc(t('reportGeneral'))}</a></p>` : ''; })()}
    <p class="muted">${esc(t('dataVersion'))}: ${esc(state.db.version ?? '')} · ${esc(state.db.generated_at?.slice(0,10))}</p>`;
}

function globalSearch(query) {
  const base = search(state.db, query, { cityId: state.city || null });
  if (base.barcode) return { ...base, other: [] };
  const q = String(query || '').trim();
  const norm = value => String(value || '').normalize('NFKC').toLocaleLowerCase().replace(/[ً-ٰٟـ]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').replace(/\s+/g, ' ').trim();
  const needle = norm(q);
  const has = values => values.some(value => norm(value).includes(needle));
  const other = [];
  const add = (type, title, subtitle, description, url, tab) => other.push({ type, title, subtitle, description, url, tab });
  for (const n of state.db.news || []) {
    if (has([n.title_en,n.title_ur,n.title,n.summary_en,n.summary_ur,n.summary,n.source_name,n.source,n.region,n.category]))
      add('news', state.lang === 'ur' ? (n.title_ur || n.title_en || n.title) : (n.title_en || n.title || n.title_ur), n.source_name || n.source || n.region || '', state.lang === 'ur' ? (n.summary_ur || n.summary_en || n.summary) : (n.summary_en || n.summary || n.summary_ur), n.url, 'news');
  }
  for (const recipe of state.db.recipes || []) {
    if (has([recipe.title_en,recipe.title_ur,recipe.summary_en,recipe.summary_ur,recipe.chef,recipe.source]))
      add('recipe', state.lang === 'ur' ? (recipe.title_ur || recipe.title_en) : recipe.title_en, recipe.chef || '', state.lang === 'ur' ? (recipe.summary_ur || recipe.summary_en) : recipe.summary_en, recipe.url || recipe.source_url, 'recipes');
  }
  const directory = state.db.health_directory || {};
  for (const [type, rows] of [['doctor',directory.doctors],['hospital',directory.hospitals],['lab',directory.labs],['test',directory.tests]]) {
    for (const x of rows || []) {
      if (!has([x.name,x.city,x.cities,x.specialty,x.specialty_ur,x.affiliation,x.affiliation_ur,x.relevance,x.relevance_ur,x.services,x.services_ur,x.tests,x.note,x.note_ur,x.description,x.providers]))
        continue;
      add(type, x.name, [x.city || x.cities, x.specialty || x.services || (Array.isArray(x.tests) ? x.tests.join(', ') : '')].filter(Boolean).join(' · '),
        x.relevance || x.services || x.note || x.description || (Array.isArray(x.tests) ? x.tests.join(', ') : ''), x.url || x.contact_url || x.additional_url, 'health');
    }
  }
  for (const service of state.db.services || []) {
    if (has([service.provider,service.name,service.pack,service.note,service.city]))
      add('service', [service.provider,service.name].filter(Boolean).join(' · '), service.city || '', [service.pack,service.note].filter(Boolean).join(' — '), service.url, 'life');
  }
  return { ...base, other };
}
function resultsList(r) {
  if (r.barcode) return `<section class="page-intro"><p class="eyebrow">${esc(t('sectionScan'))}</p><h2>${esc(t('barcode'))}</h2></section><div class="product-grid">${card(r.barcode.item)}</div>`;
  const products = [...r.ingredients.map(ingredientCard), ...r.items.map(x => card(x.item))];
  const other = (r.other || []).map(x => `<article class="card static search-directory-result"><div class="row"><span class="badge s-unverified">${esc(x.type)}</span></div><h3>${esc(x.title || '')}</h3>${x.subtitle ? `<p class="muted">${esc(x.subtitle)}</p>` : ''}${x.description ? `<p>${esc(x.description)}</p>` : ''}<div class="row">${x.url ? `<a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(t('readMore'))} ↗</a>` : ''}<button class="linkbtn" type="button" data-tab="${esc(x.tab)}">${esc(t('openGuide'))}</button></div></article>`).join('');
  const count = products.length + (r.other || []).length;
  return `<section class="page-intro"><p class="eyebrow">${esc(t('search'))}</p><h2>${esc(t('itemsFound'))}</h2><p class="muted">${count} ${esc(t('itemsFound'))}</p><button class="btn ghost" data-online-products ${state.onlineBusy ? 'disabled' : ''}>${esc(state.onlineBusy ? t('onlineSearching') : t('onlineProducts'))}</button></section>${products.length ? `<div class="product-grid">${products.join('')}</div>` : `<div class="empty">${esc(t('noResults'))}</div>`}<div class="guide-grid">${other}</div>${state.onlineError ? `<p class="banner danger">${esc(state.onlineError)}</p>` : ''}${state.onlineResults.length ? `<section><h3>${esc(t('onlineCandidates'))}</h3>${state.onlineResults.map(x => `<article class="card static"><strong>${esc(x.product_name || 'Unnamed product')}</strong><p>${esc([x.brands,x.quantity,x.countries].filter(Boolean).join(' · '))}</p><p>${esc((x.ingredients_text || '').slice(0,700))}</p><p class="muted">Open Food Facts · ${esc(t('onlineNotVerified'))}</p><a href="${esc(x.url || '#')}" target="_blank" rel="noopener noreferrer">${esc(t('readSource'))}</a></article>`).join('')}</section>` : ''}`;
}


function homeView() {

  const quick = [
    ['food','quickFood','▣','food'],
    ['outlets','quickEat','♨','eat'],
    ['recipes','recipesTitle','📖','learn'],
    ['calculator','quickKitchen','🥣','kitchen'],
    ['scan','quickScan','⌗','scan']
  ];
  return `<section class="home-hero">
      <div class="home-hero-copy">
        <p class="eyebrow">${esc(t('heroEyebrow'))}</p>
        <h2>${state.lang === 'ur' ? 'السلام علیکم' : 'Assalamu Alaikum'}</h2>
        <p>${esc(t('homeDesc'))}</p>
        <span class="home-trust-line"><span aria-hidden="true">✓</span>${esc(t('welcomePromise'))}</span>
      </div>
      <div class="home-hero-photo" aria-hidden="true">
        <img class="home-pakistan-flag" src="./assets/pakistan-flag.svg" alt="Pakistan flag"><img class="home-gluten-free-mark" src="./assets/gluten-free-symbol.svg" alt="Gluten-free symbol">
      </div>
    </section>
    <div class="home-section-title"><div><p class="eyebrow">${esc(t('startWith'))}</p><h2>${esc(t('chooseNeed'))}</h2></div></div>
    <div class="home-pill-grid quick-grid" aria-label="${esc(t('startWith'))}">
      ${quick.map(([tab,key,icon,tone],index) => `<button class="home-pill home-pill-${tone}" data-tab="${tab}" type="button">
        <span class="home-pill-icon" aria-hidden="true">${icon}</span>
        <span class="home-pill-text"><strong>${esc(t(key))}</strong><small>${esc(t(key + 'Desc'))}</small></span>
        <span class="home-pill-chevron" aria-hidden="true">${state.lang === 'ur' ? '‹' : '›'}</span>
      </button>`).join('')}
    </div>
    ${homeVerifiedCarousel()}
    ${homeNewsFeedSliders()}
    <p class="home-footnote">${esc(t('homeFootnote'))}</p>`;
}

function homeVerifiedCarousel() {
  const verified = Object.values(state.db.items || {}).filter(item => {
    if (item.item_type !== 'food_product') return false;
    if (state.city && item.cities?.length && !item.cities.includes(state.city)) return false;
    const targets = allAssessed(item).filter(row => !row.variant || row.variant.is_active !== false);
    return targets.length > 0 && targets.every(row => displayStatus(item, row.variant).status === 'verified_gf');
  });
  // Shuffle once per render so users do not always see the same first product.
  for (let i = verified.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [verified[i], verified[j]] = [verified[j], verified[i]];
  }
  if (!verified.length) return '';
  return `<section class="home-featured-product home-verified-carousel" id="home-verified-carousel" aria-label="${esc(t('verifiedByCategory'))}">
    <div class="home-featured-heading"><div><p class="eyebrow">${esc(t('verifiedByCategory'))}</p><h2>${esc(t('verifiedCategorySlide'))}</h2></div><span class="home-featured-mark">GF</span></div>
    <div class="verified-carousel-track">
      ${verified.map((item,index) => `<section class="verified-product-slide${index === 0 ? ' is-active' : ''}" data-verified-slide="${index}" aria-hidden="${index !== 0}">${card(item)}</section>`).join('')}
    </div>
  </section>`;
}

let homeVerifiedTimer = null;
function startHomeVerifiedRotation() {
  if (homeVerifiedTimer) clearInterval(homeVerifiedTimer);
  homeVerifiedTimer = null;
  const root = $('#home-verified-carousel');
  if (!root) return;
  const slides = [...root.querySelectorAll('[data-verified-slide]')];
  if (slides.length < 2) return;
  let active = 0;
  const show = next => {
    active = (next + slides.length) % slides.length;
    slides.forEach((slide,i) => { slide.classList.toggle('is-active', i === active); slide.setAttribute('aria-hidden', String(i !== active)); });
  };
  homeVerifiedTimer = setInterval(() => {
    if (document.hidden || !root.isConnected) return;
    let next = Math.floor(Math.random() * (slides.length - 1));
    if (next >= active) next += 1;
    show(next);
  }, 5000);
}

function homeNewsFeedSliders() {
  const news = (state.db.news || []).filter(n => n.url && (n.title_en || n.title));
  const isPK = n => n.region_key === 'PK' || /pakistan/i.test(n.region || '');
  const tracks = [
    {key:'pk',label:'newsPakistan',items:news.filter(isPK)},
    {key:'intl',label:'newsInternational',items:news.filter(n=>!isPK(n))}
  ];
  const lanes = tracks.map(track => {
    const items=[...track.items].sort((a,b)=>String(b.date||'').localeCompare(String(a.date||'')));
    if(!items.length)return '';
    return `<section class="home-news-lane" data-home-news-lane="${track.key}">
      <div class="home-news-lane-heading"><h3>${esc(t(track.label))}</h3></div>
      <div class="home-news-slides">${items.map((n,i)=>`<article class="home-news-slide${i===0?' is-active':''}" data-home-news-slide="${track.key}-${i}" aria-hidden="${i!==0}">
        <div class="home-news-meta"><span>${esc(n.source_name||n.source||'')}</span><time>${esc(fmtDate(n.date))}</time></div>
        <h4>${esc(state.lang==='ur'&&n.title_ur?n.title_ur:(n.title_en||n.title))}</h4>
        <p>${esc(state.lang==='ur'&&n.summary_ur?n.summary_ur:(n.summary_en||n.summary||''))}</p>
        <a href="${esc(n.url)}" target="_blank" rel="noopener noreferrer">${esc(t('readMore'))} ↗</a>
      </article>`).join('')}</div>
    </section>`;
  }).join('');
  if(!lanes)return '';
  const stamp=state.db.news_updated_at?`<p class="home-news-updated">${esc(t('newsUpdated'))}: ${esc(fmtDate(state.db.news_updated_at))}</p>`:'';
  return `<section class="home-live-news"><div class="home-section-title"><div><p class="eyebrow">${esc(t('newsEyebrow'))}</p><h2>${esc(t('homeLiveNewsTitle'))}</h2></div><button class="linkbtn" type="button" data-tab="news">${esc(t('viewAllNews'))} →</button></div>${lanes}${stamp}</section>`;
}
let homeNewsTimer=null;
function startHomeNewsRotation(){
  if(homeNewsTimer)clearInterval(homeNewsTimer);homeNewsTimer=null;
  const root=$('.home-live-news');if(!root)return;
  const states=[...root.querySelectorAll('[data-home-news-lane]')].map(lane=>({lane,slides:[...lane.querySelectorAll('[data-home-news-slide]')],active:0}));
  const show=(s,next)=>{if(s.slides.length<2)return;s.active=(next+s.slides.length)%s.slides.length;s.slides.forEach((x,i)=>{x.classList.toggle('is-active',i===s.active);x.setAttribute('aria-hidden',String(i!==s.active));});};
  homeNewsTimer=setInterval(()=>{if(document.hidden||!root.isConnected)return;states.forEach(s=>{if(s.slides.length<2)return;let next=Math.floor(Math.random()*(s.slides.length-1));if(next>=s.active)next+=1;show(s,next);});},5000);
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

function categoryChips(tab) {
  const items = sectionItems(tab), ids = [...new Set(items.map(i => i.category))];
  const cats = ids.map(id => state.db.categories[id]).filter(Boolean);
  return `<div class="chips"><button class="chip" data-cat="" aria-pressed="${!state.category}">${esc(t('all'))}</button>${cats.map(c => `<button class="chip" data-cat="${esc(c.id)}" aria-pressed="${state.category === c.id}">${esc(nm(c))}</button>`).join('')}</div>`;
}

function learnView() {
  return `<section class="page-intro"><p class="eyebrow">${esc(t('learnEyebrow'))}</p>
    <h2>${esc(t('learnTitle'))}</h2><p>${esc(t('learnIntro'))}</p></section>
    <div class="learn-grid">
      <button class="learn-card" data-tab="ing"><strong>${esc(t('ingredientGuide'))}</strong><span>${esc(t('ingredientGuideDesc'))}</span><span class="linkbtn">${esc(t('openGuide'))} →</span></button>
      <a class="learn-card" href="https://celiac.org/about-celiac-disease/" target="_blank" rel="noopener noreferrer"><strong>${esc(t('celiacBasics'))}</strong><span>${esc(t('celiacBasicsDesc'))}</span><span class="linkbtn">${esc(t('openSource'))} ↗</span></a>
      <a class="learn-card" href="https://www.beyondceliac.org/celiac-disease/newly-diagnosed/" target="_blank" rel="noopener noreferrer"><strong>${esc(t('livingGlutenFree'))}</strong><span>${esc(t('livingGlutenFreeDesc'))}</span><span class="linkbtn">${esc(t('openSource'))} ↗</span></a>
      <a class="learn-card" href="https://www.coeliac.org.uk/information-and-support/" target="_blank" rel="noopener noreferrer"><strong>${esc(t('coeliacGuidance'))}</strong><span>${esc(t('coeliacGuidanceDesc'))}</span><span class="linkbtn">${esc(t('openSource'))} ↗</span></a>
    </div>
    <section class="guide-library">
      <h3>${esc(t('quickGuidesTitle'))}</h3><p class="muted">${esc(t('quickGuidesIntro'))}</p>
      <div class="guide-accordion">
        <div class="guide-heading"><strong>${esc(t('guideGrainsTitle'))}</strong><span>${esc(t('guideGrainsIntro'))}</span></div>
        <div class="guide-body"><p>${esc(t('guideGrainsBody'))}</p><p class="muted">${esc(t('guideNaturallyBody'))}</p>
          <a href="https://www.niddk.nih.gov/health-information/digestive-diseases/celiac-disease/eating-diet-nutrition" target="_blank" rel="noopener noreferrer">${esc(t('sourceNiddk'))} ↗</a>
          <a href="https://celiac.ca/living-with-celiac/reading-food-labels/" target="_blank" rel="noopener noreferrer">${esc(t('sourceCeliacCanada'))} ↗</a>
        </div>
      </div>
      <div class="guide-accordion">
        <div class="guide-heading"><strong>${esc(t('guideLabelsTitle'))}</strong><span>${esc(t('guideLabelsIntro'))}</span></div>
        <div class="guide-body"><p>${esc(t('guideLabelsBody'))}</p><p class="muted">${esc(t('guideCountryCaution'))}</p>
          <a href="https://celiac.ca/living-with-celiac/reading-food-labels/" target="_blank" rel="noopener noreferrer">${esc(t('sourceCeliacCanada'))} ↗</a>
          <a href="https://www.coeliac.org.uk/living-with-coeliac-disease/food-and-drink/food-and-drink-information/how-to-read-food-labels/" target="_blank" rel="noopener noreferrer">${esc(t('sourceCoeliacUK'))} ↗</a>
        </div>
      </div>
      <div class="guide-accordion">
        <div class="guide-heading"><strong>${esc(t('guideCrossTitle'))}</strong><span>${esc(t('guideCrossIntro'))}</span></div>
        <div class="guide-body"><p>${esc(t('guideCrossBody'))}</p>
          <a href="https://celiac.org/what-is-gluten/sources-of-gluten/" target="_blank" rel="noopener noreferrer">${esc(t('sourceCeliacFoundation'))} ↗</a>
        </div>
      </div>
      <div class="guide-accordion">
        <div class="guide-heading"><strong>${esc(t('guideEatingOutTitle'))}</strong><span>${esc(t('guideEatingOutIntro'))}</span></div>
        <div class="guide-body"><p>${esc(t('guideEatingOutBody'))}</p><p class="muted">${esc(t('guideMealIdeas'))}</p>
          <a href="https://www.beyondceliac.org/gluten-free-diet/eating-out/" target="_blank" rel="noopener noreferrer">${esc(t('sourceBeyondCeliac'))} ↗</a>
          <a href="https://www.coeliac.org.uk/information-and-support/living-gluten-free/the-gluten-free-diet/eating-out/" target="_blank" rel="noopener noreferrer">${esc(t('sourceCoeliacUK'))} ↗</a>
        </div>
      </div>
      <div class="guide-accordion">
        <div class="guide-heading"><strong>${esc(t('guideOatsTitle'))}</strong><span>${esc(t('guideOatsIntro'))}</span></div>
        <div class="guide-body"><p>${esc(t('guideOatsBody'))}</p>
          <a href="https://celiac.org/gluten-free-living/gluten-free-foods/" target="_blank" rel="noopener noreferrer">${esc(t('sourceCeliacFoundation'))} ↗</a>
        </div>
      </div>
      <div class="guide-accordion">
        <div class="guide-heading"><strong>${esc(t('guideSubstitutionsTitle'))}</strong><span>${esc(t('guideSubstitutionsIntro'))}</span></div>
        <div class="guide-body"><p>${esc(t('guideSubstitutionsBody'))}</p><p class="muted">${esc(t('guideCornFlourCaution'))}</p>
          <a href="https://www.niddk.nih.gov/health-information/digestive-diseases/celiac-disease/eating-diet-nutrition" target="_blank" rel="noopener noreferrer">${esc(t('sourceNiddk'))} ↗</a>
          <a href="https://www.coeliac.org.uk/information-and-support/living-gluten-free/the-gluten-free-diet/" target="_blank" rel="noopener noreferrer">${esc(t('sourceCoeliacUK'))} ↗</a>
        </div>
      </div>
    </section>
    <section class="card static learning-map">
      <p class="eyebrow">${tr("PAKISTANI FOOD, MADE PRACTICAL", "پاکستانی کھانے اور باورچی خانے کی عملی رہنمائی")}</p>
      <h3>${esc(t('pakistanKitchen'))}</h3>
      <p class="muted">${esc(t('pakistanKitchenIntro'))}</p>
      <article class="local-topic">
        <h4>${tr("1. Atta, maida, suji and flour replacements", "۱۔ آٹا، میدہ، سوجی اور ان کے متبادل")}</h4>
        <p><strong>${tr("What to know:", "یہ جاننا ضروری ہے:")}</strong> ${tr("Regular wheat atta, maida, suji (semolina) and dalia (broken wheat) contain gluten and are not suitable for a gluten-free diet. Barley flour and rye flour are also unsuitable.", "عام گندم کے آٹے، میدے، سوجی اور دلیے میں گلوٹن ہوتا ہے، اس لیے یہ گلوٹن فری غذا کے لیے موزوں نہیں۔ جو اور رائی کا آٹا بھی استعمال نہ کریں۔")}</p>
        <p><strong>${tr("Practical swaps:", "متبادل:")}</strong> ${tr("Use labelled gluten-free rice flour, maize flour (makai), certified gluten-free besan, millet (bajra) flour or sorghum (jowar) flour where the recipe suits them. These flours behave differently; rice flour alone usually makes a more fragile roti, while besan has a strong savoury flavour.", "ترکیب کے مطابق لیبل شدہ گلوٹن فری چاول کا آٹا، مکئی کا آٹا، تصدیق شدہ گلوٹن فری بیسن، باجرے یا جوار کا آٹا استعمال کیا جا سکتا ہے۔ ہر آٹے کا رویہ مختلف ہوتا ہے؛ صرف چاول کے آٹے کی روٹی عموماً جلد ٹوٹتی ہے جبکہ بیسن کا ذائقہ نمایاں ہوتا ہے۔")}</p>
        <p><strong>${tr("Buying rule:", "خریداری کا اصول:")}</strong> ${tr("“Naturally gluten-free” is not the same as safe in a shared mill. Ask whether the grain was milled, packed and stored separately from wheat, and check the current pack every time. Avoid loose flour from an unverified chakki.", "قدرتی طور پر گلوٹن سے پاک ہونا اس بات کی ضمانت نہیں کہ مشترکہ چکی میں پسنے کے بعد بھی چیز محفوظ ہے۔ پوچھیں کہ اناج گندم سے الگ پیسا، پیک اور محفوظ کیا گیا ہے یا نہیں۔ ہر بار نیا پیک چیک کریں اور غیر تصدیق شدہ چکی کا کھلا آٹا استعمال نہ کریں۔")}</p>
        <p class="muted">${tr("Do not assume “corn flour” means the same thing everywhere: in Pakistan it may mean fine maize starch or maize flour depending on the seller. Check the ingredient and intended use.", "یہ نہ سمجھیں کہ ہر جگہ “کارن فلور” ایک ہی چیز ہے۔ پاکستان میں دکاندار کے لحاظ سے اس سے مکئی کا باریک آٹا یا کارن اسٹارچ مراد ہو سکتا ہے۔ اجزاء اور استعمال ضرور دیکھیں۔")}</p>
      </article>
      <article class="local-topic">
        <h4>${tr("2. Roti, paratha and everyday breads", "۲۔ روٹی، پراٹھا اور روزمرہ کی ڈبل روٹی")}</h4>
        <p><strong>Roti:</strong> ${tr("Try a purpose-made gluten-free flour blend or a rice-and-millet blend with a binder such as psyllium, if tolerated. Roll between baking paper and cook on a clean, dedicated tawa. Expect a different texture from wheat chapati.", "خاص طور پر گلوٹن فری روٹی کے لیے تیار کردہ آٹے کا آمیزہ یا چاول اور باجرے کا آمیزہ استعمال کریں۔ اگر موافق ہو تو اسبغول بطور بائنڈر شامل کیا جا سکتا ہے۔ آٹے کو بیکنگ پیپر کے درمیان بیلیں اور صاف، مخصوص توے پر پکائیں۔ اس کی ساخت گندم کی روٹی جیسی نہیں ہوگی۔")}</p>
        <p><strong>Paratha:</strong> ${tr("Use a tested gluten-free dough and a clean pan with fresh oil or ghee. Do not use the family atta container, rolling board, rolling pin or flour-dusted surface.", "آزمودہ گلوٹن فری آٹا، صاف توّا اور تازہ تیل یا گھی استعمال کریں۔ گھر کے عام آٹے کا ڈبہ، بیلنے کا تختہ، بیلن یا گندم کے آٹے والی سطح استعمال نہ کریں۔")}</p>
        <p><strong>Commercial breads:</strong> ${tr("Check the full ingredient list and allergen statement. “Multigrain”, “brown”, “bran”, “healthy” and “gluten-friendly” do not mean gluten-free. Bakery counters and shared toasters are high cross-contact risks.", "اجزاء کی مکمل فہرست اور الرجی سے متعلق بیان پڑھیں۔ “ملٹی گرین”، “براؤن”، “بران”، “صحت بخش” یا “گلوٹن فرینڈلی” کا مطلب گلوٹن فری نہیں۔ بیکری کے کاؤنٹر اور مشترکہ ٹوسٹر میں ملاوٹ کا خطرہ زیادہ ہوتا ہے۔")}</p>
      </article>
      <article class="local-topic">
        <h4>${tr("3. Cakes, brownies, halwa and desserts", "۳۔ کیک، براؤنی، حلوہ اور مٹھائیاں")}</h4>
        <p><strong>Usually adaptable:</strong> ${tr("Some recipes can use rice flour, maize starch, besan or a labelled gluten-free baking blend. Choose the flour for the recipe; a one-for-one swap does not always work.", "بعض ترکیبوں میں چاول کا آٹا، مکئی کا اسٹارچ، بیسن یا لیبل شدہ گلوٹن فری بیکنگ مکس استعمال ہو سکتا ہے۔ آٹے کا انتخاب ترکیب کے مطابق کریں؛ ہر آٹے کو برابر مقدار میں بدلنا درست نتیجہ نہیں دیتا۔")}</p>
        <p><strong>Check carefully:</strong> ${tr("Suji halwa is wheat-based. Many bakery cakes, biscuits, rusks, brownies and pastries use maida or shared equipment. Traditional desserts may contain wheat-based vermicelli (seviyan), suji, biscuit crumbs or contaminated nuts.", "سوجی کا حلوہ گندم سے بنتا ہے۔ بیکری کے بہت سے کیک، بسکٹ، رسک، براؤنی اور پیسٹری میں میدہ یا مشترکہ سامان استعمال ہوتا ہے۔ روایتی مٹھائیوں میں گندم والی سویاں، سوجی، بسکٹ کے چورے یا آلودہ میوے شامل ہو سکتے ہیں۔")}</p>
        <p><strong>At sweet shops:</strong> ${tr("Ask for the complete ingredients and whether separate utensils, trays, oil and preparation surfaces are used. If staff cannot confirm, treat it as unknown rather than safe.", "تمام اجزاء پوچھیں اور تصدیق کریں کہ الگ برتن، ٹرے، تیل اور تیاری کی سطح استعمال ہوتی ہے۔ اگر عملہ یقین سے جواب نہ دے سکے تو اسے محفوظ سمجھنے کے بجائے غیر تصدیق شدہ سمجھیں۔")}</p>
      </article>
      <article class="local-topic">
        <h4>${tr("4. Pakistani masalas, whole spices and blended seasonings", "۴۔ پاکستانی مصالحے، ثابت مصالحے اور تیار شدہ مصالحہ مکس")}</h4>
        <p><strong>Whole spices:</strong> ${tr("Single-ingredient whole spices are a simpler starting point, but check for added ingredients and contamination during grinding or packing. Wash or sort only when appropriate for the product; do not rely on washing to remove gluten from flour contamination.", "ایک جزو پر مشتمل ثابت مصالحے نسبتاً آسان انتخاب ہیں، لیکن اضافی اجزاء اور پیسنے یا پیک کرنے کے دوران ملاوٹ کا امکان بھی چیک کریں۔ دھونا ہر قسم کی آلودگی دور نہیں کرتا؛ گندم کے آٹے کی ملاوٹ کو دھو کر ختم نہیں کیا جا سکتا۔")}</p>
        <p><strong>Blended masalas:</strong> ${tr("Read every ingredient. Check for wheat flour, maida, suji, malt, hydrolysed wheat protein, seasoning carriers and vague “starch” or flavouring declarations where the source is unclear. Contact the manufacturer if the label does not answer the question.", "ہر جزو پڑھیں۔ گندم کا آٹا، میدہ، سوجی، مالٹ، ہائیڈرولائزڈ وہیٹ پروٹین، مصالحے کے مکس میں شامل کیریئر اور غیر واضح “اسٹارچ” یا فلیورنگ پر توجہ دیں۔ لیبل سے بات واضح نہ ہو تو کمپنی سے رابطہ کریں۔")}</p>
        <p><strong>Kitchen tip:</strong> ${tr("Keep verified spices in closed, clearly marked containers. Never dip a flour-dusted spoon back into a shared spice jar.", "تصدیق شدہ مصالحے بند اور واضح نشان والے ڈبوں میں رکھیں۔ آٹے لگا چمچ دوبارہ مشترکہ مصالحے کے ڈبے میں ہرگز نہ ڈالیں۔")}</p>
      </article>
      <article class="local-topic">
        <h4>${tr("5. Street food and market snacks", "۵۔ اسٹریٹ فوڈ اور بازار کے اسنیکس")}</h4>
        <p><strong>Common traps:</strong> ${tr("Samosa and roll wrappers, naan, bread crumbs, papri, some chaat mixtures, battered pakoras, bakery snacks and shared fryer oil can introduce wheat. Chaat masala and chutneys also need ingredient checks.", "سموسے اور رول کی پٹیاں، نان، ڈبل روٹی کا چورا، پاپڑی، بعض چاٹ مکس، بیسن یا میدے میں ڈبو کر تلی ہوئی اشیا، بیکری اسنیکس اور مشترکہ فرائنگ آئل گندم کی ملاوٹ کا سبب بن سکتے ہیں۔ چاٹ مصالحہ اور چٹنیاں بھی چیک کریں۔")}</p>
        <p><strong>Ask before ordering:</strong> ${tr("Is the batter or coating made with wheat? Is the same oil used for samosas or other wheat-coated foods? Are the tongs, counter, chopping board and serving plate shared? Can the food be prepared from sealed, verified ingredients in a clean area?", "کیا بیٹر یا کوٹنگ میں گندم ہے؟ کیا یہی تیل سموسے یا گندم والی دوسری چیزیں تلنے کے لیے بھی استعمال ہوتا ہے؟ کیا چمٹے، کاؤنٹر، تختہ اور پلیٹ مشترکہ ہیں؟ کیا کھانا صاف جگہ پر بند اور تصدیق شدہ اجزاء سے تیار ہو سکتا ہے؟")}</p>
        <p><strong>Reality check:</strong> ${tr("Removing the visible bread or asking for “no maida” does not make a contaminated dish safe. If the vendor cannot explain preparation and shared equipment, choose another option.", "صرف نظر آنے والی روٹی ہٹا دینے یا “میدہ نہ ڈالیں” کہنے سے آلودہ کھانا محفوظ نہیں ہو جاتا۔ اگر دکاندار تیاری اور مشترکہ سامان کے بارے میں واضح جواب نہ دے سکے تو دوسری جگہ سے کھائیں۔")}</p>
      </article>
      <article class="local-topic">
        <h4>${tr("6. Restaurant orders and shared preparation", "۶۔ ریستوران میں آرڈر اور مشترکہ تیاری")}</h4>
        <p>${tr("Explain that this is a medical gluten-free requirement, not a preference. Ask the staff to check sauces, marinades, stock cubes, spice mixes, coatings and thickening agents. Confirm a clean pan, utensils, preparation surface and separate oil or water.", "واضح بتائیں کہ گلوٹن سے پرہیز طبی ضرورت ہے، محض پسند ناپسند نہیں۔ ساس، میرینیڈ، اسٹاک کیوب، مصالحہ مکس، کوٹنگ اور گاڑھا کرنے والے اجزاء چیک کروائیں۔ صاف پین، برتن، تیاری کی سطح اور الگ تیل یا پانی کی تصدیق کریں۔")}</p>
        <p>${tr("Ask the person preparing the food—not only the server. If the restaurant cannot answer clearly or cannot prevent contact with wheat flour, do not rely on the dish being safe. A plain-looking meal is not proof.", "صرف ویٹر نہیں بلکہ کھانا تیار کرنے والے شخص سے پوچھیں۔ اگر ریستوران واضح جواب نہ دے سکے یا گندم کے آٹے سے رابطہ روک نہ سکے تو کھانے کو محفوظ نہ سمجھیں۔ سادہ دکھائی دینے والا کھانا محفوظ ہونے کا ثبوت نہیں۔")}</p>
        <a href="https://www.beyondceliac.org/gluten-free-diet/eating-out/" target="_blank" rel="noopener noreferrer">Beyond Celiac: eating out ↗</a>
      </article>
      <a href="https://www.niddk.nih.gov/health-information/digestive-diseases/celiac-disease/eating-diet-nutrition" target="_blank" rel="noopener noreferrer">NIDDK: celiac disease diet and nutrition ↗</a>
    </section>
    <section class="card static learning-map">
      <p class="eyebrow">${tr("DAILY ROUTINES AND SAFETY", "روزمرہ معمولات اور حفاظت")}</p>
      <h3>${esc(t('everydayLiving'))}</h3>
      <p class="muted">${esc(t('everydayLivingIntro'))}</p>
      <article class="local-topic">
        <h4>${tr("1. Reading ingredient and allergen labels", "۱۔ اجزاء اور الرجی کے لیبل پڑھنا")}</h4>
        <p>${tr("Read the entire ingredient list every time, including small print and allergen statements. Look for wheat, barley, rye, malt, semolina/suji, durum, couscous and ordinary oats. Ingredients and manufacturing can change, so do not rely on an old photograph or a previous purchase.", "ہر بار اجزاء کی پوری فہرست، باریک چھپائی اور الرجی سے متعلق بیان پڑھیں۔ گندم، جو، رائی، مالٹ، سوجی، ڈورم، کسکس اور عام جئی پر نظر رکھیں۔ اجزاء اور تیاری کا طریقہ بدل سکتا ہے، اس لیے پرانی تصویر یا پچھلی خریداری پر بھروسا نہ کریں۔")}</p>
        <p>${tr("“Wheat-free” does not automatically mean gluten-free: barley and rye may still be present. If a label uses an unclear starch, flavouring or processing aid, ask the manufacturer. If the answer is not clear, leave the product unverified.", "“وہیٹ فری” لازماً گلوٹن فری نہیں ہوتا؛ اس میں جو یا رائی موجود ہو سکتی ہے۔ اگر اسٹارچ، فلیورنگ یا پروسیسنگ ایڈ واضح نہ ہو تو کمپنی سے پوچھیں۔ جواب واضح نہ ہو تو پراڈکٹ کو غیر تصدیق شدہ ہی سمجھیں۔")}</p>
      </article>
      <article class="local-topic">
        <h4>${tr("2. Hidden gluten and cross-contact", "۲۔ چھپا ہوا گلوٹن اور باہمی ملاوٹ")}</h4>
        <p>${tr("Gluten can enter food through shared fryers, toaster slots, sieves, colanders, wooden boards, rolling pins, flour dust, butter or jam jars with crumb-covered knives, and shared serving spoons.", "گلوٹن مشترکہ فرائیر، ٹوسٹر، چھلنی، کولینڈر، لکڑی کے تختے، بیلن، اڑتے آٹے، روٹی کے ذرات لگے چاقو سے مکھن یا جام کے ڈبے، اور مشترکہ چمچوں کے ذریعے کھانے میں شامل ہو سکتا ہے۔")}</p>
        <p>${tr("Use clean equipment and separate spreads, condiments and storage. A quick wipe is not a substitute for proper cleaning. Keep gluten-free food covered and prepare it away from airborne wheat flour.", "صاف سامان استعمال کریں اور مکھن، چٹنیاں اور ذخیرہ الگ رکھیں۔ صرف کپڑا پھیر دینا مناسب صفائی کا متبادل نہیں۔ گلوٹن فری کھانا ڈھانپ کر رکھیں اور اسے اڑتے ہوئے گندم کے آٹے سے دور تیار کریں۔")}</p>
      </article>
      <article class="local-topic">
        <h4>${tr("3. Kitchen setup and family pantry", "۳۔ باورچی خانے اور گھر کے راشن کا انتظام")}</h4>
        <p>${tr("Create a clearly marked gluten-free shelf and keep sealed ingredients separate from wheat flour. Store gluten-free food above wheat-containing food to reduce spills and crumbs. Use dedicated or thoroughly cleaned toaster, colander, chopping board, rolling pin and utensils.", "گلوٹن فری اشیا کے لیے واضح نشان والی الگ شیلف بنائیں اور بند اجزاء کو گندم کے آٹے سے الگ رکھیں۔ گلوٹن فری کھانا گندم والی اشیا سے اوپر رکھیں تاکہ ذرات نہ گریں۔ ٹوسٹر، کولینڈر، تختہ، بیلن اور برتن الگ رکھیں یا اچھی طرح صاف کریں۔")}</p>
        <p>${tr("Agree simple household rules: clean hands and surfaces, no double-dipping, separate butter and spreads, and never use a flour-covered cloth or sponge on gluten-free equipment.", "گھر میں چند اصول طے کریں: ہاتھ اور سطحیں صاف ہوں، ایک ہی چمچ بار بار مشترکہ ڈبے میں نہ ڈالیں، مکھن اور اسپریڈ الگ ہوں، اور آٹے والے کپڑے یا اسفنج سے گلوٹن فری سامان صاف نہ کریں۔")}</p>
      </article>
      <article class="local-topic">
        <h4>${tr("4. School, travel and social events", "۴۔ اسکول، سفر اور تقریبات")}</h4>
        <p>${tr("Pack a reliable snack and a backup meal. Tell the host, school or organiser exactly which ingredients and preparation risks matter. For travel, carry sealed familiar foods and check airline, hotel and destination arrangements in advance.", "اپنے ساتھ قابلِ اعتماد اسنیک اور متبادل کھانا رکھیں۔ میزبان، اسکول یا منتظم کو واضح بتائیں کہ کن اجزاء اور تیاری کے خطرات سے بچنا ہے۔ سفر میں بند پیک والی مانوس خوراک رکھیں اور ایئرلائن، ہوٹل اور منزل کے انتظامات پہلے معلوم کریں۔")}</p>
        <p>${tr("Do not assume “vegetarian”, “halal”, “homemade” or “healthy” means gluten-free. Ask about ingredients and shared preparation every time.", "“ویجیٹیرین”، “حلال”، “گھریلو” یا “صحت بخش” ہونے کا مطلب گلوٹن فری ہونا نہیں۔ ہر بار اجزاء اور مشترکہ تیاری کے بارے میں پوچھیں۔")}</p>
      </article>
      <article class="local-topic">
        <h4>${tr("5. Accidental exposure: what to do", "۵۔ غلطی سے گلوٹن کھا لیا جائے تو کیا کریں")}</h4>
        <p>${tr("Stop eating the suspected food and note what was eaten and when. Symptoms vary; some people have delayed or no obvious symptoms. Drink fluids if needed and follow the care plan given by your clinician.", "مشکوک کھانا کھانا فوراً روک دیں اور نوٹ کریں کہ کیا اور کب کھایا تھا۔ علامات ہر شخص میں مختلف ہو سکتی ہیں؛ بعض کو دیر سے یا بالکل واضح علامات نہیں ہوتیں۔ ضرورت کے مطابق پانی پئیں اور اپنے معالج کے دیے ہوئے منصوبے پر عمل کریں۔")}</p>
        <p>${tr("There is no proven home remedy that removes gluten or reverses the immune reaction. Do not induce vomiting or start medicines or supplements just to “flush it out”. Seek urgent medical care for severe symptoms such as difficulty breathing, fainting or signs of significant dehydration.", "ایسا کوئی ثابت شدہ گھریلو نسخہ نہیں جو گلوٹن کو جسم سے نکال دے یا مدافعتی ردعمل کو ختم کر دے۔ قے نہ کروائیں اور اسے “نکالنے” کے لیے خود سے دوا یا سپلیمنٹ نہ لیں۔ سانس میں دشواری، بے ہوشی یا شدید پانی کی کمی جیسی علامات ہوں تو فوری طبی مدد لیں۔")}</p>
      </article>
      <article class="local-topic">
        <h4>${tr("6. Nutrition, follow-up testing and dietitian support", "۶۔ غذائیت، فالو اَپ ٹیسٹ اور ڈائٹیشن کی مدد")}</h4>
        <p>${tr("A gluten-free diet can become low in fibre, iron, folate, B vitamins or other nutrients if it relies heavily on refined starches and packaged substitutes. Include a varied mix of naturally gluten-free foods such as pulses, vegetables, fruit, dairy or alternatives, eggs, meat, fish and suitable whole grains.", "اگر گلوٹن فری غذا زیادہ تر صاف شدہ نشاستے اور پیک شدہ متبادل پر مشتمل ہو تو اس میں فائبر، آئرن، فولیٹ، بی وٹامنز اور دیگر غذائی اجزاء کم ہو سکتے ہیں۔ دالیں، سبزیاں، پھل، دودھ یا اس کے متبادل، انڈے، گوشت، مچھلی اور موزوں ثابت اناج شامل کریں۔")}</p>
        <p>${tr("People with diagnosed coeliac disease should discuss follow-up blood tests, symptoms, bone health and nutritional assessment with their treating clinician. A dietitian familiar with coeliac disease can help plan a balanced diet. Do not use symptom improvement alone as proof that the intestine has healed.", "سیلیک بیماری کی تشخیص ہونے پر اپنے معالج سے فالو اَپ خون کے ٹیسٹ، علامات، ہڈیوں کی صحت اور غذائیت کے جائزے پر بات کریں۔ سیلیک بیماری سے واقف ڈائٹیشن متوازن غذا بنانے میں مدد دے سکتا ہے۔ صرف علامات کم ہونے کو آنتوں کے ٹھیک ہونے کا ثبوت نہ سمجھیں۔")}</p>
        <a href="https://www.coeliac.org.uk/information-and-support/your-gluten-free-hub/health-and-wellbeing/follow-up-appointments/" target="_blank" rel="noopener noreferrer">Coeliac UK: follow-up care ↗</a>
      </article>
      <a href="https://www.niddk.nih.gov/health-information/digestive-diseases/celiac-disease/eating-diet-nutrition" target="_blank" rel="noopener noreferrer">NIDDK: diet and nutrition ↗</a>
    </section>
    <section class="recipe-library">
      <div class="section-heading"><div><p class="eyebrow">${tr("PAKISTANI GLUTEN-FREE KITCHEN", "پاکستانی گلوٹن فری باورچی خانہ")}</p><h2>${tr("Everyday Recipes", "روزمرہ کی ترکیبیں")}</h2></div></div>
      <p class="muted">${tr("This collection combines original app recipes and linked recipes from external sources. Every item is marked as potential, conditional or source-only; verify ingredient labels and cross-contact before cooking.", "اس مجموعے میں ایپ کی اپنی اور بیرونی حوالوں سے منسلک تراکیب شامل ہیں۔ ہر ترکیب کو ممکنہ، مشروط یا صرف حوالہ کے طور پر نشان زد کیا گیا ہے؛ پکانے سے پہلے اجزاء اور ملاوٹ سے بچاؤ کی تصدیق کریں۔")}</p>
      <div class="guide-accordion"><div class="recipe-heading"><strong>Rice-flour chapati (چاول کی روٹی)</strong><span>${tr("Soft, simple stovetop flatbread · 4 small rotis", "نرم اور سادہ توے کی روٹی · ۴ چھوٹی روٹیاں")}</span></div>
        <div class="guide-body"><p><strong>${tr("Ingredients:", "اجزاء:")}</strong> ${tr("150 g labelled gluten-free rice flour, ¼ tsp salt, 1 tsp oil, about 160–190 ml hot water. Optional: 1 tsp psyllium husk powder for better flexibility.", "۱۵۰ گرام لیبل شدہ گلوٹن فری چاول کا آٹا، چوتھائی چائے کا چمچ نمک، ایک چائے کا چمچ تیل، تقریباً ۱۶۰ تا ۱۹۰ ملی لیٹر گرم پانی۔ اختیاری: لچک بہتر بنانے کے لیے ایک چائے کا چمچ اسبغول کا چھلکا پاؤڈر۔")}</p>
        <p><strong>${tr("Method:", "ترکیب:")}</strong> ${tr("Mix flour, salt and optional psyllium. Add hot water gradually and stir with a spoon. Rest 5 minutes, knead while warm until smooth. Divide into four balls; roll between two sheets of baking paper. Cook on a clean, dedicated tawa over medium heat, turning gently until cooked and lightly spotted. Brush lightly with oil if desired.", "آٹا، نمک اور اگر استعمال کر رہے ہوں تو اسبغول ملا لیں۔ گرم پانی تھوڑا تھوڑا ڈال کر چمچ سے ملائیں۔ پانچ منٹ ڈھانپ کر رکھیں، پھر نیم گرم حالت میں نرم ہونے تک گوندھیں۔ چار پیڑے بنائیں اور بیکنگ پیپر کی دو شیٹوں کے درمیان بیلیں۔ صاف اور مخصوص توے پر درمیانی آنچ پر دونوں طرف سے پکائیں۔ چاہیں تو ہلکا سا تیل لگا لیں۔")}</p>
        <p><strong>${tr("Tip:", "مشورہ:")}</strong> ${tr("Rice-flour dough cracks more easily than wheat dough. Keep it warm and roll between sheets. Do not use a tawa or rolling pin dusted with wheat flour.", "چاول کے آٹے کا پیڑا گندم کے آٹے کی نسبت جلد ٹوٹتا ہے۔ اسے نیم گرم رکھیں اور شیٹوں کے درمیان بیلیں۔ گندم کا آٹا لگا توّا یا بیلن استعمال نہ کریں۔")}</p>
        <a href="https://www.niddk.nih.gov/health-information/digestive-diseases/celiac-disease/eating-diet-nutrition" target="_blank" rel="noopener noreferrer">${tr("Celiac diet and food guidance", "سیلیک بیماری میں غذا سے متعلق رہنمائی")} ↗</a></div></div>
      <div class="guide-accordion"><div class="recipe-heading"><strong>Besan chilla (بیسن کا چِلّا)</strong><span>${tr("Savoury chickpea pancake · 4 medium chillas", "نمکین بیسن کا چِلّا · ۴ درمیانے چِلّے")}</span></div>
        <div class="guide-body"><p><strong>${tr("Ingredients:", "اجزاء:")}</strong> ${tr("120 g labelled gluten-free besan, 1 small finely chopped onion, 1 chopped tomato, green chilli and coriander to taste, ½ tsp cumin, ¼ tsp turmeric, salt, and 180–220 ml water.", "۱۲۰ گرام لیبل شدہ گلوٹن فری بیسن، ایک چھوٹی باریک کٹی پیاز، ایک کٹا ٹماٹر، حسب ذائقہ ہری مرچ اور دھنیا، آدھا چائے کا چمچ زیرہ، چوتھائی چائے کا چمچ ہلدی، نمک اور ۱۸۰ تا ۲۲۰ ملی لیٹر پانی۔")}</p>
        <p><strong>${tr("Method:", "ترکیب:")}</strong> ${tr("Whisk besan, spices and water into a pourable batter. Fold in vegetables and rest 10 minutes. Pour a ladle onto a lightly oiled, clean non-stick pan; spread gently. Cook on medium-low heat until the top looks set, flip and cook the other side. Serve hot.", "بیسن، مصالحے اور پانی پھینٹ کر ایسا آمیزہ بنائیں جو آسانی سے بہہ سکے۔ سبزیاں شامل کر کے دس منٹ رکھ دیں۔ صاف نان اسٹک توے پر ہلکا تیل لگا کر ایک ڈوئی آمیزہ ڈالیں اور آہستہ پھیلا دیں۔ درمیانی سے ہلکی آنچ پر اوپر کی سطح جم جائے تو پلٹ کر دوسری طرف پکائیں۔ گرم پیش کریں۔")}</p>
        <p><strong>${tr("Safety:", "احتیاط:")}</strong> ${tr("Besan is naturally made from chickpeas, but milling and packing cross-contact matter. Use a pack with suitable gluten-free controls; do not assume every besan is safe.", "بیسن چنے سے بنتا ہے، لیکن پیسنے اور پیک کرنے کے دوران گلوٹن کی ملاوٹ ہو سکتی ہے۔ مناسب گلوٹن فری احتیاط والا پیک استعمال کریں؛ ہر بیسن کو محفوظ نہ سمجھیں۔")}</p>
        <a href="https://celiac.org/what-is-gluten/sources-of-gluten/" target="_blank" rel="noopener noreferrer">${tr("Gluten sources and cross-contact basics", "گلوٹن کے ذرائع اور باہمی ملاوٹ کی بنیادی معلومات")} ↗</a></div></div>
      <div class="guide-accordion"><div class="recipe-heading"><strong>Aloo tikki (آلو ٹکی)</strong><span>${tr("Pan-fried potato patties · 6 patties", "توے پر تلی آلو کی ٹکیاں · ۶ ٹکیاں")}</span></div>
        <div class="guide-body"><p><strong>${tr("Ingredients:", "اجزاء:")}</strong> ${tr("400 g boiled potatoes, 2 tbsp labelled gluten-free rice flour or cornflour, 1 tbsp chopped coriander, ½ tsp cumin, chilli and salt to taste, and oil for shallow frying.", "۴۰۰ گرام ابلے آلو، دو کھانے کے چمچ لیبل شدہ گلوٹن فری چاول کا آٹا یا کارن فلور، ایک کھانے کا چمچ کٹا دھنیا، آدھا چائے کا چمچ زیرہ، حسب ذائقہ مرچ اور نمک، اور ہلکا تلنے کے لیے تیل۔")}</p>
        <p><strong>${tr("Method:", "ترکیب:")}</strong> ${tr("Mash cooled potatoes. Mix in flour, herbs and spices. Shape into six patties and chill for 15 minutes. Shallow-fry in fresh oil in a clean pan until both sides are crisp and golden. Serve with yoghurt or a verified gluten-free chutney.", "ٹھنڈے آلو میش کریں۔ آٹا، ہری بوٹیاں اور مصالحے ملا دیں۔ چھ ٹکیاں بنا کر پندرہ منٹ فریج میں رکھیں۔ صاف پین میں تازہ تیل کے ساتھ دونوں طرف سے سنہری اور خستہ ہونے تک ہلکا تلیں۔ دہی یا تصدیق شدہ گلوٹن فری چٹنی کے ساتھ پیش کریں۔")}</p>
        <p><strong>${tr("Safety:", "احتیاط:")}</strong> ${tr("Avoid shared fryers and oil previously used for battered wheat foods.", "مشترکہ فرائیر اور وہ تیل استعمال نہ کریں جس میں پہلے گندم کے بیٹر والی اشیا تلی گئی ہوں۔")}</p>
        <a href="https://celiac.org/about-the-foundation/featured-news/" target="_blank" rel="noopener noreferrer">${tr("Celiac Foundation food-safety and research updates", "Celiac Foundation کی غذائی حفاظت اور تحقیق سے متعلق تازہ معلومات")} ↗</a></div></div>
      <div class="guide-accordion"><div class="recipe-heading"><strong>Pakora with besan batter (بیسن کے پکوڑے)</strong><span>${tr("Onion or vegetable fritters · 3–4 servings", "پیاز یا سبزی کے پکوڑے · ۳ سے ۴ افراد کے لیے")}</span></div>
        <div class="guide-body"><p><strong>${tr("Ingredients:", "اجزاء:")}</strong> ${tr("150 g labelled gluten-free besan, 1 sliced onion or 250 g mixed vegetables, ½ tsp cumin, ½ tsp coriander powder, chilli, salt, water as needed, and fresh oil.", "۱۵۰ گرام لیبل شدہ گلوٹن فری بیسن، ایک کٹی پیاز یا ۲۵۰ گرام ملی جلی سبزیاں، آدھا چائے کا چمچ زیرہ، آدھا چائے کا چمچ پسا دھنیا، مرچ، نمک، حسب ضرورت پانی اور تازہ تیل۔")}</p>
        <p><strong>${tr("Method:", "ترکیب:")}</strong> ${tr("Combine besan and spices. Add water a little at a time to make a thick coating batter. Fold in vegetables. Drop small portions into medium-hot fresh oil and fry until cooked through and crisp. Drain on a clean rack or paper.", "بیسن اور مصالحے ملا لیں۔ تھوڑا تھوڑا پانی ڈال کر گاڑھا آمیزہ بنائیں۔ سبزیاں شامل کریں۔ چھوٹے حصے درمیانی گرم تازہ تیل میں ڈالیں اور اندر تک پکنے اور خستہ ہونے تک تلیں۔ صاف جالی یا کاغذ پر نکالیں۔")}</p>
        <p><strong>${tr("Safety:", "احتیاط:")}</strong> ${tr("Use a dedicated fryer or fresh oil and clean utensils. Restaurant pakoras are not safe merely because the batter is besan; shared oil is a major cross-contact risk.", "الگ مخصوص فرائیر یا تازہ تیل اور صاف برتن استعمال کریں۔ صرف بیسن کا بیٹر ہونے سے ریستوران کے پکوڑے محفوظ نہیں ہو جاتے؛ مشترکہ تیل ملاوٹ کا بڑا خطرہ ہے۔")}</p>
        <a href="https://www.coeliac.org.uk/information-and-support/" target="_blank" rel="noopener noreferrer">${tr("Coeliac UK practical living guidance", "Coeliac UK کی روزمرہ زندگی سے متعلق رہنمائی")} ↗</a></div></div>
      <div class="guide-accordion"><div class="recipe-heading"><strong>Syed Diet bread-flour mix: bread and pizza tutorials</strong><span>${tr("Manufacturer video instructions, not an independently tested recipe", "کمپنی کی ویڈیو میں دی گئی ہدایات؛ ایپ کی جانب سے الگ سے آزمودہ ترکیب نہیں")}</span></div>
        <div class="guide-body"><p>${tr("Syed Diet publishes separate demonstrations for bread, pizza dough, cake and cake rusk using its gluten-free bread flour mix. Follow the current video and pack instructions for exact quantities; the app does not invent missing measurements.", "Syed Diet اپنے گلوٹن فری بریڈ فلور مکس سے بریڈ، پیزا ڈو، کیک اور کیک رسک بنانے کی الگ ویڈیوز فراہم کرتا ہے۔ درست مقدار کے لیے موجودہ ویڈیو اور پیک پر درج ہدایات پر عمل کریں؛ ایپ نامعلوم مقداریں خود سے تجویز نہیں کرتی۔")}</p>
        <a href="https://syeddietproducts.pk/cooking-tutorials/" target="_blank" rel="noopener noreferrer">${tr("Syed Diet official cooking tutorials", "Syed Diet کی آفیشل کوکنگ ویڈیوز")} ↗</a>
        <a href="https://syeddietproducts.pk/shop/gluten-free-products/gluten-free-bread-flour-mix/" target="_blank" rel="noopener noreferrer">${tr("Syed Diet bread flour mix: ingredients and pack details", "Syed Diet بریڈ فلور مکس: اجزاء اور پیک کی تفصیل")} ↗</a></div></div>
    </section>
    <button class="learn-card recipe-entry-card" data-tab="recipes"><strong>${tr("Pakistani recipes", "پاکستانی تراکیب")}</strong><span>${tr("Browse recipes and open each one for ingredients, method and safety notes.", "ترکیبیں دیکھیں اور اجزاء، طریقہ اور حفاظتی نوٹس کھولیں۔")}</span><span class="linkbtn">${esc(t('openGuide'))} →</span></button>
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
      <h3>${esc(state.lang === 'ur' && n.title_ur ? n.title_ur : (n.title_en || n.title || ''))}</h3>
      ${(state.lang === 'ur' && n.summary_ur) || n.summary_en || n.summary ? `<p>${esc(state.lang === 'ur' && n.summary_ur ? n.summary_ur : (n.summary_en || n.summary))}${state.lang === 'ur' && !n.summary_ur ? ' · ' + esc(t('englishOnly')) : ''}</p>` : ''}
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

function recipeDetail(recipe) {
  const ur = state.lang === 'ur';
  const title = ur ? (recipe.title_ur || recipe.title_en) : recipe.title_en;
  const summary = ur ? (recipe.summary_ur || recipe.summary_en) : recipe.summary_en;
  const ingredients = (ur ? recipe.ingredients_ur : recipe.ingredients_en) || recipe.ingredients_en || [];
  const method = (ur ? recipe.method_ur : recipe.method_en) || recipe.method_en || [];
  const safety = ur ? (recipe.safety_ur || recipe.safety_en) : recipe.safety_en;
  const status = recipe.status === 'source_only' ? tr('Source link only — full recipe not retrieved', 'صرف اصل لنک — مکمل ترکیب دستیاب نہیں')
    : recipe.status === 'conditional' ? tr('Conditional — checks / substitutions required', 'مشروط — تصدیق یا متبادل ضروری')
    : tr('Potentially gluten-free — verify ingredients', 'ممکنہ گلوٹن فری — اجزاء کی تصدیق کریں');
  const badgeClass = recipe.status === 'source_only' ? 's-unverified' : 's-conditional';
  const ingredientHtml = ingredients.length ? '<h3>' + tr('Ingredients:', 'اجزاء:') + '</h3><ul class="plain">' + ingredients.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>' : '';
  const methodHtml = method.length ? '<h3>' + tr('Method:', 'ترکیب:') + '</h3><ol class="plain">' + method.map(x => '<li>' + esc(x) + '</li>').join('') + '</ol>' : '';
  const sourceHtml = (recipe.source_urls || []).filter(url => typeof url === 'string' && url.startsWith('https://')).map((url, i) => '<a class="recipe-source-link" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + tr('Original recipe / video', 'اصل ترکیب / ویڈیو') + ((recipe.source_urls || []).length > 1 ? ' ' + (i + 1) : '') + ' ↗</a>').join('');
  return '<div class="recipe-detail-head"><p class="eyebrow">' + tr('RECIPE DETAILS', 'ترکیب کی تفصیل') + '</p><h2>' + esc(title || '') + '</h2><p class="muted">' + esc(recipe.chef || '') + '</p><span class="badge ' + badgeClass + '">' + esc(status) + '</span></div>' +
    (summary ? '<p class="recipe-summary">' + esc(summary) + '</p>' : '') + ingredientHtml + methodHtml +
    (ingredientHtml || methodHtml ? '' : '<p>' + tr('The source does not expose the complete recipe text.', 'اصل ماخذ پر مکمل ترکیب دستیاب نہیں۔') + '</p>') +
    '<div class="recipe-safety-note">' + esc(safety || '') + '</div>' + sourceHtml;
}
function recipeDataCards() {
  const recipes = state.db.recipes || [];
  if (!recipes.length) return '';
  const notice = state.lang === 'ur' ? (state.db.recipes_notice_ur || state.db.recipes_notice_en || '') : (state.db.recipes_notice_en || '');
  const cards = recipes.map((recipe, index) => {
    const title = state.lang === 'ur' ? (recipe.title_ur || recipe.title_en) : recipe.title_en;
    const summary = state.lang === 'ur' ? (recipe.summary_ur || recipe.summary_en) : recipe.summary_en;
    const status = recipe.status === 'source_only' ? tr('Source link only', 'صرف اصل لنک')
      : recipe.status === 'conditional' ? tr('Conditional — verify', 'مشروط — تصدیق کریں')
      : tr('Potentially gluten-free — verify', 'ممکنہ گلوٹن فری — تصدیق کریں');
    const badgeClass = recipe.status === 'source_only' ? 's-unverified' : 's-conditional';
    return '<button type="button" class="recipe-list-card" data-recipe-open="' + index + '">' +
      '<span class="recipe-list-art" aria-hidden="true">🍽️</span><span class="recipe-list-copy"><strong>' + esc(title || '') + '</strong><small>' + esc(recipe.chef || '') + '</small><span class="badge ' + badgeClass + '">' + esc(status) + '</span>' +
      (summary ? '<span class="recipe-list-summary">' + esc(summary) + '</span>' : '') + '</span><span class="recipe-list-arrow" aria-hidden="true">›</span></button>';
  }).join('');
  return '<section class="page-intro"><p class="eyebrow">' + tr('RECIPE COLLECTION', 'ترکیبوں کا مجموعہ') + '</p><h2>' + tr('Recipes from Pakistani cooking shows', 'پاکستانی کوکنگ شوز کی تراکیب') + '</h2><p>' + esc(notice) + '</p></section><div class="recipe-list">' + cards + '</div>';
}
function recipesView() { return recipeDataCards(); }

function healthView() {
  const d = state.db.health_directory || {};
  const link = (url, label) => url ? '<a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + esc(label) + ' ↗</a>' : '';
  const doctors = (d.doctors || []).map(x => '<div class="guide-accordion"><div class="recipe-heading"><strong>' + esc(x.name) + '</strong><span>' + esc(x.city) + ' · ' + esc(state.lang === 'ur' ? (x.specialty_ur || x.specialty) : x.specialty) + '</span></div><div class="guide-body"><p><strong>' + tr('Affiliation:', 'وابستگی:') + '</strong> ' + esc(state.lang === 'ur' ? (x.affiliation_ur || x.affiliation || '') : (x.affiliation || '')) + '</p><p>' + esc(state.lang === 'ur' ? (x.relevance_ur || x.relevance || '') : (x.relevance || '')) + '</p>' + link(x.url, tr('Profile / source', 'پروفائل / حوالہ')) + '</div></div>').join('');
  const hospitals = (d.hospitals || []).map(x => '<div class="guide-accordion"><div class="recipe-heading"><strong>' + esc(x.name) + '</strong><span>' + esc(x.city) + '</span></div><div class="guide-body"><p>' + esc(state.lang === 'ur' ? (x.services_ur || x.services || '') : (x.services || '')) + '</p>' + link(x.url, tr('Service information', 'سروس کی معلومات')) + ' ' + link(x.contact_url, tr('Hospital website', 'ہسپتال کی ویب سائٹ')) + '</div></div>').join('');
  const labs = (d.labs || []).map(x => '<div class="guide-accordion"><div class="recipe-heading"><strong>' + esc(x.name) + '</strong><span>' + esc(x.cities || '') + '</span></div><div class="guide-body"><p><strong>' + tr('Listed tests:', 'درج ٹیسٹ:') + '</strong> ' + esc((x.tests || []).join(', ')) + '</p><p>' + esc(state.lang === 'ur' ? (x.note_ur || x.note || '') : (x.note || '')) + '</p>' + link(x.url, tr('Test details / source', 'ٹیسٹ کی تفصیل / حوالہ')) + ' ' + link(x.additional_url, tr('Additional test', 'اضافی ٹیسٹ')) + ' ' + link(x.contact_url, tr('Lab website', 'لیبارٹری کی ویب سائٹ')) + '</div></div>').join('');
  const tests = (d.tests || []).map(x => {
    const names = (x.providers || []).map(id => (d.labs || []).find(l => l.id === id)?.name).filter(Boolean);
    return '<div class="guide-accordion"><div class="recipe-heading"><strong>' + esc(x.name) + '</strong><span>' + esc(names.length ? names.join(' · ') : tr('Ask your gastroenterologist about availability', 'دستیابی کے لیے معدے کے ماہر سے پوچھیں')) + '</span></div><div class="guide-body"><p>' + esc(state.lang === 'ur' ? (x.purpose_ur || x.purpose || '') : (x.purpose || '')) + '</p><p class="muted">' + esc(x.note || '') + '</p>' + link(x.source_url, tr('Test information', 'ٹیسٹ کی معلومات')) + '</div></div>';
  }).join('');
  const support = (d.support || []).map(x => '<div class="card static"><strong>' + esc(x.name) + '</strong><p>' + esc(state.lang === 'ur' ? (x.scope_ur || x.scope || '') : (x.scope || '')) + '</p>' + link(x.url, tr('Open resource', 'حوالہ کھولیں')) + '</div>').join('');
  return '<section class="page-intro"><p class="eyebrow">' + tr('CLINICAL DIRECTORY', 'طبی رہنمائی') + '</p><h2>' + tr('Doctors, hospitals and tests', 'ڈاکٹر، ہسپتال اور ٹیسٹ') + '</h2><p>' + tr('A practical directory of gastroenterology contacts and diagnostic services in Pakistan.', 'پاکستان میں معدے کے ماہرین اور تشخیصی سہولیات کی عملی فہرست۔') + '</p></section>' +
    '<div class="banner">' + esc(state.lang === 'ur' ? (d.notice_ur || d.notice_en || '') : (d.notice_en || '')) + '</div>' +
    '<section class="guide-library"><h3>' + tr('Gastroenterologists and clinical contacts', 'معدے کے ماہرین اور طبی رابطے') + '</h3><p class="muted">' + tr('Profiles and affiliations are linked to their published sources. Confirm current clinic schedules and suitability before booking.', 'پروفائل اور وابستگیاں شائع شدہ حوالوں سے منسلک ہیں۔ اپائنٹمنٹ سے پہلے موجودہ اوقات اور موزونیت کی تصدیق کریں۔') + '</p>' + doctors +
    '<h3>' + tr('Hospitals and specialist centres', 'ہسپتال اور خصوصی مراکز') + '</h3>' + hospitals +
    '<h3>' + tr('Diagnostic laboratories', 'تشخیصی لیبارٹریاں') + '</h3>' + labs +
    '<h3>' + tr('Celiac tests and investigations', 'سیلیک کے ٹیسٹ اور تحقیقات') + '</h3><p class="muted">' + tr('Test choice depends on age, symptoms, gluten intake and clinical history. These are not instructions to self-order a panel.', 'ٹیسٹ کا انتخاب عمر، علامات، گلوٹن کے استعمال اور طبی تاریخ پر منحصر ہے۔ یہ خود سے ٹیسٹ کروانے کی ہدایات نہیں ہیں۔') + '</p>' + tests +
    '<h3>' + tr('Patient support and community resources', 'مریضوں کی مدد اور کمیونٹی وسائل') + '</h3>' + support + '</section>';
}

function moreView() {
  const groups = [
    { title: t('moreFoodTitle'), items: [['street','moreStreetTitle','moreStreetDesc','🥘'],['meds','moreMedsTitle','moreMedsDesc','💊']] },
    { title: t('moreKnowledgeTitle'), items: [['learn','moreLearnTitle','moreLearnDesc','📘'],['ing','moreIngredientsTitle','moreIngredientsDesc','🌿'],['calculator','converterMenuTitle','converterMenuDesc','⚖️']] },
    { title: t('morePersonalTitle'), items: [['news','moreNewsTitle','moreNewsDesc','🔔'],['life','moreLifeTitle','moreLifeDesc','♡'],['about','moreAboutTitle','moreAboutDesc','ⓘ']] }
  ];
  return `<section class="page-intro"><p class="eyebrow">${esc(t('moreEyebrow'))}</p><h2>${esc(t('moreTitle'))}</h2><p>${esc(t('moreIntro'))}</p></section>
    ${groups.map(g => `<section class="more-group"><h3>${esc(g.title)}</h3><div class="more-list">${g.items.map(([tab,title,desc,icon]) => `<button class="more-row" data-tab="${tab}"><span class="more-row-icon" aria-hidden="true">${icon}</span><span class="more-row-copy"><strong>${esc(t(title))}</strong><small>${esc(t(desc))}</small></span><span class="more-row-arrow" aria-hidden="true">›</span></button>`).join('')}</div></section>`).join('')}
    <section class="more-group"><h3>${tr("Health services", "طبی سہولیات")}</h3><div class="more-list"><button class="more-row" data-tab="health"><span class="more-row-icon" aria-hidden="true">🏥</span><span class="more-row-copy"><strong>${tr("Doctors, hospitals & tests", "ڈاکٹر، ہسپتال اور ٹیسٹ")}</strong><small>${tr("Gastroenterology contacts and celiac testing", "معدے کے ماہرین اور سیلیک ٹیسٹ")}</small></span><span class="more-row-arrow" aria-hidden="true">›</span></button></div></section>
    <div class="more-skyline" aria-hidden="true"><svg viewBox="0 0 420 125"><path d="M0 116H420" stroke="#6d9c64" stroke-width="2"/><g fill="#5e9561"><path d="M18 116V67h9V52h5v15h9v49ZM65 116V76h8V61h5v15h8v40ZM115 116V68h12V50h7V68h12v48ZM178 116V83h13V63h7V83h13v33ZM237 116V71h10V54h6v17h10v45ZM291 116V64h11V47h6v17h11v52ZM348 116V75h10V57h7v18h10v41Z"/></g><path d="M140 116V80q23-37 46 0v36M145 80h36M149 94h28M152 107h22" fill="none" stroke="#f7f5e9" stroke-width="3"/><path d="M285 116V82q18-27 36 0v34" fill="none" stroke="#f7f5e9" stroke-width="3"/></svg></div>`;
}

function lifeView() {
  const pantry = state.pantry.map(id => state.db.items[id]).filter(Boolean);
  const saved = state.saved.map(id => state.db.items[id]).filter(Boolean);
  const shopping = state.shopping.map(id => state.db.items[id]).filter(Boolean);
  const services = state.db.services || [];
  const savedNews = (state.db.news || []).filter((n,i) => state.savedArticles.includes(n.id || n.url || String(i)));
  return `<h2>${esc(t('lifeTitle'))}</h2><p class="muted">${esc(t('lifeIntro'))}</p>
    <section class="pantry-section"><h3>${esc(t('pantryTitle'))}</h3><p class="muted">${esc(t('pantryIntro'))}</p>
    ${pantry.length ? pantry.map(i => `<div class="shopping-row">${card(i)}<button class="linkbtn" data-pantry="${esc(i.id)}">${esc(t('removePantry'))}</button></div>`).join('') : `<p class="muted">${esc(t('pantryEmpty'))}</p>`}</section>
    <h3>${esc(t('tabSaved'))}</h3>${saved.length ? saved.map(card).join('') : `<p class="muted">${esc(t('savedEmpty'))}</p>`}
    <h3>${esc(t('shoppingList'))}</h3>${shopping.length ? shopping.map(i => `<div class="shopping-row">${card(i)}<button class="linkbtn" data-list="${esc(i.id)}">${esc(t('removeShopping'))}</button></div>`).join('') : `<p class="muted">${esc(t('shoppingEmpty'))}</p>`}
    <h3>${esc(t('savedArticles'))}</h3>${savedNews.length ? savedNews.map(n => `<div class="card static"><strong>${esc(state.lang === 'ur' ? (n.title_ur || n.title_en || n.title || '') : (n.title_en || n.title || ''))}</strong><p>${esc(state.lang === 'ur' ? (n.summary_ur || n.summary_en || n.summary || '') : (n.summary_en || n.summary || ''))}</p><p class="muted">${esc(state.lang === 'ur' ? (n.source_name_ur || n.source_name || n.source || '') : (n.source_name || n.source || ''))} · ${esc(fmtDate(n.date))}</p></div>`).join('') : `<p class="muted">${esc(t('noSavedArticles'))}</p>`}
    ${services.length ? `<section class="delivery-section"><h3>${esc(t('deliveryInfo'))}</h3>${services.map(x => `<div class="card static"><strong>${esc(x.provider)} · ${esc(x.name)}</strong><p>${esc(x.pack)}</p><p class="muted">${esc(x.note)}</p></div>`).join('')}</section>` : ''}`;
}

function scanView() {
  const sc = state.scan;
  const hits = state.ocrHits.map(hit => {
    const ing = hit.ingredient;
    const cls = { contains_gluten: 's-contains_gluten', potential_source: 's-conditional' }[ing.gluten_relevance] || 's-unverified';
    return `<div class="card static scan-hit"><div class="row"><strong>${esc(String(ing.canonical_name || '').replace(/_/g, ' '))}</strong><span class="badge ${cls}">${esc(t('rel_' + ing.gluten_relevance))}</span></div><p class="muted">${esc(hit.matches.join(', '))}</p>${hit.possibleMatches?.length ? `<p class="muted">${esc(t('scanPossibleMatch'))}: ${esc(hit.possibleMatches.join(', '))}</p>` : ''}<p>${esc(state.lang === 'ur' && ing.note_ur ? ing.note_ur : (ing.note || ''))}</p></div>`;
  }).join('');
  return `<section class="page-intro"><p class="eyebrow">${esc(t('scanEyebrow'))}</p><h2>${esc(t('sectionScan'))}</h2><p>${esc(t('scanIntro'))}</p></section>
    <section class="scan-reference-art" aria-label="Barcode scanning illustration">
      <div class="scan-pack"><div class="scan-pack-brand">${esc(t("scanPackLabel"))}</div><div class="scan-pack-name">${esc(t("scanPackIngredients"))}</div><div class="scan-pack-barcode"></div><small>${esc(t("scanPackInstruction"))}</small></div>
      <div class="scan-frame"><i></i><i></i><i></i><i></i><span class="scan-line"></span></div>
    </section>
    <section class="card static scan-panel barcode-panel">
      <h3>${esc(t('scanBarcodeTitle'))}</h3><p class="muted">${esc(t('scanBarcodeHelp'))}</p>
      <div class="barcode-camera">
        <video id="barcodeVideo" ${state.barcodeScanning ? '' : 'hidden'} muted playsinline></video>
        ${state.barcodeScanning ? `<div class="camera-guide" aria-hidden="true"></div>` : ''}
      </div>
      <div class="row camera-actions">
        <button class="btn" data-start-barcode ${state.barcodeScanning || state.barcodeBusy ? 'disabled' : ''}>${esc(state.barcodeBusy ? t('scanCameraStarting') : t('scanCameraStart'))}</button>
        ${state.barcodeScanning ? `<button class="btn ghost" data-stop-barcode>${esc(t('scanCameraStop'))}</button>` : ''}
      </div>
      <p id="barcodeCameraMessage" class="muted" role="status">${esc(state.barcodeError || (state.barcodeScanning ? t('scanCameraAim') : t('scanCameraPrivacy')))}</p>
      <div class="searchrow"><input id="bc" type="text" inputmode="numeric" dir="ltr" placeholder="${esc(t('barcodePh'))}" value="${esc(sc?.code || '')}"><button class="btn" data-scan>${esc(t('scanBtn'))}</button></div>
      ${sc ? `<section class="scan-result-panel"><div class="scan-result-code"><span class="barcode-mini" aria-hidden="true"></span><strong dir="ltr">${esc(sc.code)}</strong></div>${sc.hit ? `<div class="scan-result-found"><strong>✓ Product found in our database</strong><p>${esc(sc.hit.variant.name)} · ${esc(t('madeIn'))} ${esc(country(sc.hit.variant.manufacturing_country))}</p></div>${card(sc.hit.item)}` : `<div class="scan-result-missing"><strong>✕ Not found in our database</strong><p>${esc(t('noBarcode'))}</p></div>` }<div class="scan-external-links"><a href="https://www.google.com/search?q=${encodeURIComponent(sc.code)}" target="_blank" rel="noopener noreferrer"><b>G</b> Search on Google</a><a href="https://www.bing.com/search?q=${encodeURIComponent(sc.code)}" target="_blank" rel="noopener noreferrer"><b>⌕</b> Search on Bing</a><a href="https://www.barcodelookup.com/${encodeURIComponent(sc.code)}" target="_blank" rel="noopener noreferrer"><b>▥</b> Barcode Lookup</a></div><p class="scan-external-warning">ⓘ External results are not verified by Gluten Free Pakistan. Always read the ingredient label.</p></section>` : ''}
      ${sc ? `<button class="btn ghost" data-online-barcode ${state.onlineBusy ? 'disabled' : ''}>${esc(state.onlineBusy ? t('onlineSearching') : t('onlineBarcode'))}</button>` : ''}
      ${state.onlineError ? `<p class="banner danger">${esc(state.onlineError)}</p>` : ''}
      ${state.onlineResults.length ? `<div><h3>${esc(t('onlineCandidates'))}</h3>${state.onlineResults.map(x => `<article class="card static"><strong>${esc(x.product_name || 'Unnamed product')}</strong><p>${esc([x.brands,x.quantity,x.countries].filter(Boolean).join(' · '))}</p><p>${esc((x.ingredients_text || '').slice(0,700))}</p><p class="muted">Open Food Facts · ${esc(t('onlineNotVerified'))}</p><a href="${esc(x.url || '#')}" target="_blank" rel="noopener noreferrer">${esc(t('readSource'))}</a></article>`).join('')}</div>` : ''}
    </section>
    <section class="card static scan-panel">
      <h3>${esc(t('scanLabelTitle'))}</h3><p class="muted">${esc(t('scanLabelHelp'))}</p>
      <div class="barcode-camera">
        <video id="labelCameraVideo" ${state.labelCameraActive ? '' : 'hidden'} muted playsinline autoplay style="width:100%;max-height:360px;object-fit:cover;border-radius:14px"></video>
        ${state.labelPhotoUrl && !state.labelCameraActive ? `<img src="${esc(state.labelPhotoUrl)}" alt="Captured ingredients label" style="width:100%;max-height:360px;object-fit:contain;border-radius:14px">` : ''}
      </div>
      <div class="row camera-actions">
        <button class="btn" data-start-label-camera ${state.labelCameraActive ? 'disabled' : ''}>${state.lang === 'ur' ? 'کیمرہ کھولیں' : 'Open camera'}</button>
        ${state.labelCameraActive ? `<button class="btn" data-capture-label>${state.lang === 'ur' ? 'تصویر لیں' : 'Take photo'}</button><button class="btn ghost" data-stop-label-camera>${t('scanCameraStop')}</button>` : ''}
      </div>
      ${state.labelPhotoUrl ? `<div class="row camera-actions"><button class="btn ghost" data-retake-label>${state.lang === 'ur' ? 'دوبارہ تصویر لیں' : 'Retake photo'}</button><button class="btn" data-ocr ${state.ocrBusy ? 'disabled' : ''}>${esc(state.ocrBusy ? t('scanReading') : t('scanRead'))}</button></div>` : ''}
      ${state.ocrFileName ? `<p class="muted" role="status">${esc(state.ocrFileName)}</p>` : ''}
      ${state.ocrBusy ? `<p id="ocrProgress" class="muted">${esc(t('scanProgress'))}: ${state.ocrProgress}%</p>` : ''}
      ${state.ocrError ? `<div class="banner danger">${esc(state.ocrError)}</div>` : ''}
      ${state.ocrQualityWarning ? `<div class="banner danger">${esc(state.ocrQualityWarning)}</div>` : ''}
      ${state.ocrText ? `<label class="scan-text-label">${esc(t('scanReview'))}<textarea id="ocrText" rows="7" dir="auto">${esc(state.ocrText)}</textarea></label><button class="btn ghost" data-check-ocr>${esc(t('scanCheckTerms'))}</button><button class="btn ghost" data-online-ingredients ${state.onlineBusy ? 'disabled' : ''}>${esc(state.onlineBusy ? t('onlineSearching') : t('onlineIngredients'))}</button>` : ''}
      ${hits ? `<h3>${esc(t('scanMatchesTitle'))}</h3>${hits}` : (state.ocrText ? `<div class="banner">${esc(t('scanNoMatches'))}</div>` : '')}${state.onlineResults.length ? `<div><h3>${esc(t('onlineCandidates'))}</h3>${state.onlineResults.map(x => `<article class="card static"><strong>${esc(x.product_name || 'Unnamed product')}</strong><p>${esc([x.brands,x.quantity,x.countries].filter(Boolean).join(' · '))}</p><p>${esc((x.ingredients_text || '').slice(0,700))}</p><p class="muted">Open Food Facts · ${esc(t('onlineNotVerified'))}</p><a href="${esc(x.url || '#')}" target="_blank" rel="noopener noreferrer">${esc(t('readSource'))}</a></article>`).join('')}</div>` : ''}${state.onlineError ? `<p class="banner danger">${esc(state.onlineError)}</p>` : ''}
      <div class="banner">${esc(t('scanOnlineOnly'))} ${esc(t('scanSafety'))}</div>
    </section>`;
}

function renderView() {
  const db = state.db, v = $('#view');
  const searchRow = $('.searchrow');
  // Keep the search input in one stable DOM position. Reparenting it on the first keystroke
  // drops focus in Android WebView and can dismiss the soft keyboard.
  $('#tabs').before(searchRow);
  const id = location.hash.startsWith('#/item/') ? location.hash.slice(7) : null;
  const recipeId = location.hash.startsWith('#/recipe/') ? Number(location.hash.slice(9)) : null;
  if (Number.isInteger(recipeId) && db.recipes?.[recipeId]) { v.innerHTML = '<div class="product-modal-backdrop" data-recipe-close><section class="product-modal recipe-modal" role="dialog" aria-modal="true"><button class="product-modal-close" type="button" data-recipe-close aria-label="Close">×</button><div class="product-modal-content">' + recipeDetail(db.recipes[recipeId]) + '</div></section></div>'; return; }
  if (id && db.items[decodeURIComponent(id)]) { v.innerHTML = `<div class="product-modal-backdrop" data-modal-close><section class="product-modal" role="dialog" aria-modal="true"><button class="product-modal-close" type="button" data-modal-close aria-label="Close">×</button><div class="product-modal-content">${detailView(db.items[decodeURIComponent(id)])}</div></section></div>`; return; }
  if (state.query.trim()) { v.innerHTML = resultsList(globalSearch(state.query)); return; }
  if (state.tab === 'home') { state.category = ''; v.innerHTML = homeView(); startHomeVerifiedRotation(); startHomeNewsRotation(); return; }
  if (state.tab === 'more') { v.innerHTML = moreView(); return; }
  if (state.tab === 'health') { v.innerHTML = healthView(); return; }
  if (state.tab === 'about') { v.innerHTML = aboutView(); return; }
  if (state.tab === 'ing') { v.innerHTML = ingredientsView(); return; }
  if (state.tab === 'scan') { v.innerHTML = scanView(); return; }
  if (state.tab === 'learn') { v.innerHTML = learnView(); return; }
  if (state.tab === 'recipes') { v.innerHTML = recipesView(); return; }
  if (state.tab === 'calculator') { v.innerHTML = `<section class="calculator-embed"><div class="calculator-embed-head"><button class="back-btn" type="button" data-tab="more">← ${esc(t('navMore'))}</button><h2>${esc(t('calculatorTitle'))}</h2></div><iframe title="Gluten-Free Substitution Calculator" src="calculator.html" loading="eager"></iframe></section>`; return; }
  if (state.tab === 'news') { v.innerHTML = newsView(); return; }
  if (state.tab === 'life') { v.innerHTML = lifeView(); return; }
  if (['outlets','street'].includes(state.tab)) {
    const items = sectionItems(state.tab);
    const cityName = state.city ? nm(db.cities[state.city] || {name_en:state.city}) : t('cityKarachi');
    const photoFor = item => item.image_url ? `<img src="${esc(item.image_url)}" alt="${esc(nm(item))}" loading="lazy">` : `<div class="outlet-art outlet-art-${item.category === 'street_food' ? 'street' : 'cafe'}" aria-hidden="true"><span>${item.category === 'street_food' ? '🥘' : '🍽️'}</span><small>${esc(t('localFood'))}</small></div>`;
    v.innerHTML = `<section class="outlet-heading"><p class="eyebrow">${esc(t('outletEyebrow'))}</p><h2>${esc(t(state.tab === 'street' ? 'sectionStreet' : 'sectionOutlets'))}</h2><p>${esc(t('outletIntro'))}</p></section>
      <div class="chips outlet-filters">${categoryChips(state.tab)}</div>
      <div class="outlet-grid">${items.length ? items.map(item => `<button class="outlet-card" data-open="${esc(item.id)}"><div class="outlet-photo">${photoFor(item)}</div><div class="outlet-copy"><strong>${esc(nm(item))}</strong><span class="outlet-safe-note">${esc(t('outletSafeNote'))}</span><small>⌖ ${esc(item.outlet?.branch || cityName)}</small></div></button>`).join('') : `<div class="empty">${esc(t('outletEmpty'))}</div>`}</div>`;
    return;
  }
  if (['food','meds'].includes(state.tab)) {
    const labels = {food:'sectionFood',meds:'sectionMeds'};
    const items = sectionItems(state.tab);
    v.innerHTML = `<section class="page-intro"><p class="eyebrow">${esc(state.tab === 'food' ? t('navProducts') : t('moreMedsTitle'))}</p><h2>${esc(t(labels[state.tab]))}</h2><p>${esc(state.tab === 'food' ? t('homeDesc') : t('medNote'))}</p></section>${categoryChips(state.tab)}<div class="product-grid">${items.length ? items.map(card).join('') : `<div class="empty">${esc(t('noResults'))}</div>`}</div>`;
    return;
  }
  v.innerHTML = homeView();
}


function renderChrome() {
  const db = state.db, S = STR[state.lang];
  document.documentElement.lang = state.lang; document.documentElement.dir = S.dir; document.body.dir = S.dir;
  document.body.dataset.tab = state.tab;
  $('#appName').textContent = t('app');
  $('#tagline').textContent = t('tagline'); $('#langBtn').textContent = S.otherLang;
  $('[data-home]').setAttribute('aria-label', t('homeAria'));
  $('#langBtn').setAttribute('aria-label', t('switchLanguageAria'));
  $('#overflowBtn').setAttribute('aria-label', t('moreOptionsAria'));
  $('#q').setAttribute('aria-label', t('searchAria'));
  $('#citySel').setAttribute('aria-label', t('cityAria'));
  $('#citySel').textContent = state.city ? nm(db.cities[state.city] || {name_en:state.city}) : t('allPk');
  const splashBrand = document.querySelector('.splash-brand strong');
  if (splashBrand) splashBrand.innerHTML = state.lang === 'ur' ? 'گلوٹن فری<br>پاکستان' : 'Gluten Free<br>Pakistan';
  const splashTagline = document.querySelector('.splash-tagline');
  if (splashTagline) splashTagline.textContent = t('splashTagline');
  document.querySelector('.splash-mazaar')?.setAttribute('aria-label', t('splashImageAria'));
  const overflow = $('#overflowMenu');
  if (overflow) overflow.innerHTML = [['street','moreStreetTitle'],['recipes','recipesTitle'],['meds','moreMedsTitle'],['learn','moreLearnTitle'],['ing','ingredientGuide'],['calculator','calculatorTitle'],['health','healthDirectoryTitle'],['news','moreNewsTitle'],['life','moreLifeTitle'],['about','moreAboutTitle']].map(([tab,key]) => '<button type="button" data-tab="'+tab+'">'+esc(t(key))+'</button>').join('');
  $('#q').placeholder = t('search'); $('#q').value = state.queryDraft;
  $('#citySel').textContent = state.city ? nm(db.cities[state.city] || {name_en:state.city}) : t('allPk');
  const primaryTab = state.tab === 'food' ? 'food' : state.tab === 'outlets' ? 'outlets' : state.tab === 'scan' ? 'scan' : 'home';
  const navIcons = { home:'⌂', food:'▣', outlets:'♨', scan:'⌗' };
  $('#tabs').innerHTML = SECTION_TABS.map(([k,l]) => `<button class="tab" role="tab" data-tab="${k}" aria-selected="${primaryTab === k}"><span class="tab-icon" aria-hidden="true">${navIcons[k]}</span><span class="tab-label">${esc(t(l))}</span></button>`).join('');
  const st = staleness(db);
  let b = db.sample ? `<div class="banner sample">${esc(t('sampleBanner'))}</div>` : '';
  if (db.needs_resync) b += `<div class="banner danger">${esc(t('syncResync'))}</div>`;
  if (st.level === 'stale') b += `<div class="banner danger">${esc(t('staleWarn'))}</div>`; else if (st.level === 'aging') b += `<div class="banner">${esc(t('agingWarn'))}</div>`;
  if (state.msg && !['syncNone','syncSnapshot'].includes(state.msg.key)) b += `<div class="banner">${esc((state.msg.n != null ? state.msg.n + ' ' : '') + t(state.msg.key))}${state.msg.reason ? `<p class="sync-reason">${esc(t('syncReason'))}: ${esc(state.msg.reason)}</p>` : ''}</div>`;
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
    if (!chk.ok) { state.msg = { key: 'syncRejected', reason: chk.reason || 'unknown validation failure' }; state.syncing = false; return render(); }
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


const savePrefs = () => kvSet('prefs', { lang: state.lang, city: state.city, saved: state.saved, shopping: state.shopping, pantry: state.pantry, savedArticles: state.savedArticles, ack: state.ack, communityOptIn: state.communityOptIn });

// Direct button handler for Learning Centre disclosures. Inline binding avoids
// event-delegation edge cases inside Android WebView's nested view containers.
window.toggleLearningGuide = function(button) {
  const accordion = button.closest('.guide-accordion');
  if (!accordion) return;
  const body = accordion.querySelector('.guide-body');
  const open = button.getAttribute('aria-expanded') !== 'true';
  accordion.classList.toggle('is-open', open);
  button.setAttribute('aria-expanded', String(open));
  if (body) body.hidden = !open;
};

// Learning guides use native <details>/<button type="button" class="guide-summary" aria-expanded="false" onclick="toggleLearningGuide(this)"> disclosure controls.
// Avoid intercepting their click events: WebView and Chromium perform the toggle natively.

// ---------- events ----------
document.addEventListener('click', async e => {
  if (e.target.closest('[data-product-link]')) return;
  const el = e.target.closest('[data-open],[data-recipe-open],[data-recipe-close],[data-back],[data-save],[data-list],[data-pantry],[data-save-article],[data-news-filter],[data-tab],[data-cat],[data-category-home],[data-scan],[data-ocr],[data-check-ocr],[data-start-barcode],[data-stop-barcode],[data-start-label-camera],[data-capture-label],[data-stop-label-camera],[data-retake-label],[data-sync],[data-ack],[data-lang],[data-home],[data-online-products],[data-online-barcode],[data-online-ingredients],#langBtn,#overflowBtn'); if (!el) return;
  if (el.id === 'overflowBtn') { const menu = $('#overflowMenu'); const open = menu.hidden; menu.hidden = !open; el.setAttribute('aria-expanded', String(open)); return; }
  if (el.dataset.tab) { const menu = $('#overflowMenu'); if (menu) menu.hidden = true; $('#overflowBtn')?.setAttribute('aria-expanded','false'); }
  if (el.hasAttribute('data-ack')) { state.ack = true; render(); return savePrefs(); }
  if (el.hasAttribute('data-home')) { stopBarcodeScan(false); state.tab = 'home'; state.category = ''; state.query = ''; state.queryDraft = ''; location.hash = ''; return render(); }
  if (el.id === 'langBtn' || el.hasAttribute('data-lang')) { stopBarcodeScan(false); state.lang = state.lang === 'en' ? 'ur' : 'en'; render(); return savePrefs(); }
  if (el.hasAttribute('data-modal-close') || el.hasAttribute('data-recipe-close')) { history.back(); return; }
  if (el.dataset.recipeOpen !== undefined) { location.hash = '#/recipe/' + el.dataset.recipeOpen; return; }
  if (el.dataset.open) { location.hash = '#/item/' + encodeURIComponent(el.dataset.open); return; }
  if (el.hasAttribute('data-back')) { history.length > 1 ? history.back() : (location.hash = ''); return; }
  if (el.dataset.save) { const i = state.saved.indexOf(el.dataset.save); i < 0 ? state.saved.push(el.dataset.save) : state.saved.splice(i, 1); renderView(); return savePrefs(); }
  if (el.dataset.list) { const i = state.shopping.indexOf(el.dataset.list); i < 0 ? state.shopping.push(el.dataset.list) : state.shopping.splice(i, 1); render(); return savePrefs(); }
  if (el.dataset.pantry) { const i = state.pantry.indexOf(el.dataset.pantry); i < 0 ? state.pantry.push(el.dataset.pantry) : state.pantry.splice(i, 1); render(); return savePrefs(); }
  if (el.dataset.saveArticle) { const i = state.savedArticles.indexOf(el.dataset.saveArticle); i < 0 ? state.savedArticles.push(el.dataset.saveArticle) : state.savedArticles.splice(i, 1); render(); return savePrefs(); }
  if (el.dataset.newsFilter) { state.newsFilter = el.dataset.newsFilter; return renderView(); }
  if (el.hasAttribute('data-online-products')) return runOnlineSearch('product', state.query || '');
  if (el.hasAttribute('data-online-barcode')) return runOnlineSearch('barcode', state.scan?.code || '');
  if (el.hasAttribute('data-online-ingredients')) return runOnlineSearch('ingredients', $('#ocrText')?.value || state.ocrText || '');
  if (el.hasAttribute('data-start-barcode')) return startBarcodeScan();
  if (el.hasAttribute('data-stop-barcode')) return stopBarcodeScan();
  if (el.hasAttribute('data-start-label-camera')) return startLabelCamera();
  if (el.hasAttribute('data-capture-label')) return captureLabelPhoto();
  if (el.hasAttribute('data-stop-label-camera')) return stopLabelCamera();
  if (el.hasAttribute('data-retake-label')) { state.labelPhotoBlob = null; if (state.labelPhotoUrl) URL.revokeObjectURL(state.labelPhotoUrl); state.labelPhotoUrl = ''; state.ocrText = ''; state.ocrHits = []; state.ocrError = ''; return startLabelCamera(); }
  if (el.dataset.tab) { stopBarcodeScan(false); state.tab = el.dataset.tab; state.category = ''; state.query = ''; location.hash = ''; return render(); }
  if (el.dataset.categoryHome) { state.tab = 'food'; state.category = el.dataset.categoryHome; state.query = ''; state.queryDraft = ''; return render(); }
  if (el.hasAttribute('data-cat')) { state.category = el.dataset.cat; return renderView(); }
  if (el.hasAttribute('data-scan')) { stopBarcodeScan(false); const code = $('#bc').value; state.scan = { code, hit: lookupBarcode(state.db, code) }; state.onlineResults = []; state.onlineError = ''; if (state.communityOptIn && /^\d{8,14}$/.test(code)) submitCommunityRecord(state.cfg, {kind:'barcode',query:code,barcode:code,results:[],source:'local_catalogue'}).catch(()=>{}); return renderView(); }
  if (el.hasAttribute('data-ocr')) return readLabelPhoto();
  if (el.hasAttribute('data-check-ocr')) { state.ocrText = $('#ocrText')?.value || ''; state.ocrHits = findLabelIngredients(state.ocrText); state.ocrQualityWarning = ''; if (state.communityOptIn && state.ocrText.trim()) submitCommunityRecord(state.cfg, {kind:'ingredients',query:state.ocrText.slice(0,4000),barcode:null,results:[],source:'on_device_ocr_glossary'}).catch(()=>{}); return renderView(); }
  if (el.hasAttribute('data-sync')) return sync();
});
document.addEventListener('change', e => { if (e.target.matches('[data-community-optin]')) { state.communityOptIn = !!e.target.checked; savePrefs(); } });

// Product cards use role=button for their full-card click target; preserve keyboard activation too.
document.addEventListener('keydown', e => {
  if (e.target?.id === 'q') {
    if (e.key === 'Enter' && !e.isComposing && !e.repeat) {
      e.preventDefault();
      state.query = String(state.queryDraft || '').trim();
      state.onlineResults = []; state.onlineError = '';
      if (state.communityOptIn && state.query) submitCommunityRecord(state.cfg, {kind:'product',query:state.query.slice(0,4000),barcode:null,results:[],source:'local_catalogue'}).catch(()=>{});
      if (location.hash) history.replaceState(null, '', location.pathname);
      renderView();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      state.queryDraft = '';
      state.query = '';
      e.target.value = '';
      if (location.hash) history.replaceState(null, '', location.pathname);
      renderView();
    }
    return;
  }
  if (e.key === 'Escape' && (location.hash.startsWith('#/item/') || location.hash.startsWith('#/recipe/'))) { history.back(); return; }
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const card = e.target.closest?.('.product-card[data-open]');
  if (!card || e.target.closest('[data-product-link]')) return;
  e.preventDefault();
  location.hash = '#/item/' + encodeURIComponent(card.dataset.open);
});
// Keep typing separate from the submitted query. Search runs only on Enter.
$('#q').addEventListener('input', e => { state.queryDraft = e.target.value; });

function openCityPicker() {
  const existing = $('#cityPicker');
  if (existing) existing.remove();
  const options = [{id:'', name:t('allPk')}, ...Object.values(state.db.cities).map(city => ({id:city.id, name:nm(city)}))];
  const layer = document.createElement('div');
  layer.id = 'cityPicker';
  layer.className = 'city-picker-overlay';
  layer.setAttribute('role', 'dialog');
  layer.setAttribute('aria-modal', 'true');
  layer.setAttribute('aria-label', t('chooseCity'));
  layer.innerHTML = '<div class="city-picker-sheet"><div class="city-picker-head"><strong>' + esc(t('chooseCity')) + '</strong><button type="button" class="city-picker-close" data-city-close aria-label="Close">×</button></div><div class="city-picker-options">' +
    options.map(option => '<button type="button" class="city-picker-option' + (option.id === state.city ? ' is-selected' : '') + '" data-city-choice="' + esc(option.id) + '"' + (option.id === state.city ? ' aria-current="true"' : '') + '><span>' + esc(option.name) + '</span><span aria-hidden="true">' + (option.id === state.city ? '✓' : '') + '</span></button>').join('') +
    '</div></div>';
  document.body.appendChild(layer);
  layer.addEventListener('click', event => {
    if (event.target === layer || event.target.closest('[data-city-close]')) { layer.remove(); return; }
    const choice = event.target.closest('[data-city-choice]');
    if (!choice) return;
    state.city = choice.dataset.cityChoice || '';
    layer.remove();
    savePrefs();
    render();
  });
  layer.querySelector('[data-city-choice]')?.focus();
}
document.addEventListener('click', event => {
  const trigger = event.target.closest('#citySel');
  if (trigger) { event.preventDefault(); openCityPicker(); }
});
addEventListener('hashchange', renderView);
document.addEventListener('visibilitychange', () => { if (document.hidden) { stopBarcodeScan(false); stopLabelCamera(false); } });
addEventListener('pagehide', () => { stopBarcodeScan(false); stopLabelCamera(false); });

// ---------- boot (offline-first: local copy first, network only to refresh) ----------
(async function boot() {
  idb = await openDb();
  const prefs = await kvGet('prefs'); if (prefs) Object.assign(state, { lang: prefs.lang || 'en', city: prefs.city || '', saved: prefs.saved || [], shopping: prefs.shopping || [], pantry: prefs.pantry || [], savedArticles: prefs.savedArticles || [], ack: !!prefs.ack, communityOptIn: !!prefs.communityOptIn });
  try { const r = await fetch('config.json'); if (r.ok) state.cfg = await r.json(); } catch {}
  state.db = await kvGet('db');
  if (!state.db) { state.db = await (await fetch('data/bundle.json')).json(); await kvSet('db', state.db); }
  render();
  setTimeout(() => $('#launch-splash')?.classList.add('splash-hidden'), 1350);
  if ('serviceWorker' in navigator && !state.native) navigator.serviceWorker.register('sw.js').catch(() => {});   // the Android app bundles its own files
  if (navigator.onLine) sync();
})();
