// Offline shell. The shell is cached on install; data/bundle.json is cached so a cold, offline
// first reload still works. data/changes.json (the sync feed) is NEVER served from cache.
const VERSION = '20261226-scanner-controls-neutral-brand-v2';
const SHELL = 'gc-shell-' + VERSION;
const FILES = ['./', 'index.html', 'styles.css', 'app.js', 'online.js', 'core.js', 'i18n.js', 'config.json', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'assets/pakistan-landmarks-collage.webp', 'assets/pakistan-flag.svg', 'assets/gluten-free-symbol.svg', 'assets/NotoNastaliqUrdu[wght].ttf', 'data/bundle.json'];
self.addEventListener('install', e => { e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== SHELL).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.endsWith('/data/changes.json')) { e.respondWith(fetch(e.request, { cache: 'no-store' })); return; }
  if (url.pathname.endsWith('/data/bundle.json')) {   // network-first: new releases must reach users; cache is the offline fallback
    e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(res => { if (res.ok) { const copy = res.clone(); caches.open(SHELL).then(c => c.put(e.request, copy)); } return res; })
      .catch(() => caches.match(e.request, { ignoreSearch: true }))); return; }
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(hit => hit || fetch(e.request)));
});
