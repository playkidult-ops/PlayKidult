// Minimal offline shell cache so the app opens even on a flaky connection.
// Data calls to the Apps Script backend still require internet (by design).
const CACHE = 'rc-shop-v1';
const ASSETS = [
  './', './index.html', './manifest.json',
  './css/styles.css', './js/config.js', './js/api.js', './js/vendor/qrcode.min.js', './js/vendor/html5-qrcode.min.js','./js/app.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ASSETS)));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  // Never cache calls to the Apps Script backend — always go to network.
  if (url.hostname.includes('script.google.com')) return;
  event.respondWith(
    caches.match(event.request).then((cached) => cached || fetch(event.request))
  );
});
