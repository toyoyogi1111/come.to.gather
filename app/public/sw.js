const C = 'ctg-launch-10';
const FILES = ['./', 'index.html', 'manifest.webmanifest', 'rec.js', 'voice.css', 'charts.js', 'charts-ui.js', 'member.js', 'circle.js', 'musubi-library.js', 'hd-deck.js', 'vendor/astronomy.browser.min.js', 'img/shell.svg', 'img/voice.jpg', 'img/unity.jpg', 'img/reflect.jpg', 'img/hdcircle.jpg', 'img/journal.jpg', 'icons/icon-192.png'];
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(C).then((c) => c.addAll(FILES))); });
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== C).map((x) => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  if (req.mode === 'navigate') {
    // Network first for pages, so updates show up right away; fall back to the saved copy offline.
    e.respondWith(fetch(req).then((r) => { const copy = r.clone(); caches.open(C).then((c) => c.put(req, copy)); return r; }).catch(() => caches.match(req).then((r) => r || caches.match('index.html'))));
    return;
  }
  e.respondWith(caches.match(req).then((r) => r || fetch(req)));
});
