// ART DIRECTOR PRO service worker (hosted build only).
// App shell: network-first for navigations (a fresh index on every online launch), cache-first for hashed assets and /thumbs/.
// Model files from the free Hugging Face / jsDelivr CDNs are cached after first use so analysis works offline.
const VERSION = '10.1.12';
const CACHE = `adp-v${VERSION}-16b15a3e73`;
const RUNTIME = 'adp-models-v1';
// AI sample thumbnails never change once published: cache-first in their own cache so app updates keep them.
const THUMBS = 'adp-thumbs-v2';
// Link-preview image: network-only so a replaced og-image.jpg is never stuck in the asset cache. Crawlers do not run this worker.
const PREVIEW = /\/og-image(-v\d+)?\.(jpe?g|png)$/;
const SHELL = ['./', './index.html', './manifest.webmanifest', './icons/icon-v9106-192.png', './icons/icon-v9106-512.png', './icons/icon-v9106.svg'];
const ONLINE = /^https:\/\/(en\.wikipedia\.org|www\.wikidata\.org|[^/]*\.wikimedia\.org|api\.openverse\.org|collectionapi\.metmuseum\.org|images\.metmuseum\.org|openaccess-api\.clevelandart\.org|openaccess-cdn\.clevelandart\.org|api\.datamuse\.com|api\.vam\.ac\.uk|framemark\.vam\.ac\.uk|api\.smk\.dk|iip-thumb\.smk\.dk|data\.rijksmuseum\.nl|id\.rijksmuseum\.nl|images-api\.nasa\.gov|images-assets\.nasa\.gov|query\.wikidata\.org|www\.thecolorapi\.com|api\.inaturalist\.org|api\.artic\.edu)\//;
const CDN = /^https:\/\/(cdn\.jsdelivr\.net|huggingface\.co|cdn-lfs[^/]*\.hf\.co|cas-bridge\.xethub\.hf\.co|[^/]*\.hf\.co)\//;

self.addEventListener('install', (e) => {
  // No automatic skipWaiting: the page shows an "Update available" banner and asks us to take over.
  // One-time migration: pages from v8.x have no update banner, so take over straight away from them.
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(SHELL)).catch(() => undefined)
      .then(() => caches.keys())
      .then((keys) => { if (keys.some((k) => /^adp-v8\./.test(k))) return self.skipWaiting(); }),
  );
});

self.addEventListener('message', (e) => {
  if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== RUNTIME && k !== THUMBS).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // v9.10.5: visit counting (GoatCounter): never intercept or cache, always go to the network.
  if (url.hostname === 'gc.zgo.at' || url.hostname === 'goatcounter.com' || url.hostname.endsWith('.goatcounter.com')) return;

  if (url.origin === location.origin) {
    if (req.mode === 'navigate' || url.pathname.endsWith('/') || url.pathname.endsWith('/index.html')) {
      // Network-first so a new deploy is picked up on the first reload; cache when offline.
      e.respondWith(
        fetch(req)
          .then((res) => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put('./index.html', copy)); } return res; })
          .catch(() => caches.match(req).then((hit) => hit || caches.match('./index.html'))),
      );
      return;
    }
    if (url.pathname.endsWith('/sw.js')) return;
    // v9.8: the daily trends feed changes every day: network-first, cached copy only when offline.
    if (url.pathname.includes('/inspiration/')) {
      e.respondWith(
        fetch(req, { cache: 'no-store' })
          .then((res) => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); } return res; })
          .catch(() => caches.match(req).then((hit) => hit || new Response('{}', { status: 503, headers: { 'Content-Type': 'application/json' } }))),
      );
      return;
    }
    if (PREVIEW.test(url.pathname)) return;
    if (url.pathname.includes('/thumbs/') || url.pathname.includes('/gallery/')) {
      e.respondWith(
        caches.open(THUMBS).then((c) => c.match(req).then((hit) => hit || fetch(req).then((res) => { if (res.ok) c.put(req, res.clone()); return res; }))),
      );
      return;
    }
    // Hashed assets never change: cache-first.
    e.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); } return res; })),
    );
    return;
  }

  // Online search (Wikipedia / Wikidata APIs) and their thumbnails: network-only, never intercepted or cached here,
  // so the app's cross-origin fetches behave exactly as they would without a service worker.
  if (ONLINE.test(req.url)) return;

  if (CDN.test(req.url)) {
    e.respondWith(
      caches.open(RUNTIME).then((c) => c.match(req).then((hit) => hit || fetch(req).then((res) => { if (res.ok || res.type === 'opaque') c.put(req, res.clone()); return res; }))),
    );
  }
});
