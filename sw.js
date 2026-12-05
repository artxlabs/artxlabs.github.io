// ART DIRECTOR PRO service worker (hosted build only).
// App shell: network-first for navigations (a fresh index on every online launch), cache-first for hashed assets.
// Model files from the free Hugging Face / jsDelivr CDNs are cached after first use so analysis works offline.
const VERSION = '9.2.0';
const CACHE = `adp-v${VERSION}`;
const RUNTIME = 'adp-models-v1';
const SHELL = ['./', './index.html', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/icon.svg'];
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
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== RUNTIME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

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
    // Hashed assets never change: cache-first.
    e.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); } return res; })),
    );
    return;
  }

  if (CDN.test(req.url)) {
    e.respondWith(
      caches.open(RUNTIME).then((c) => c.match(req).then((hit) => hit || fetch(req).then((res) => { if (res.ok || res.type === 'opaque') c.put(req, res.clone()); return res; }))),
    );
  }
});
