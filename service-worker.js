// Minimal offline shell cache so the app opens even on a flaky connection.
// Data calls to the Apps Script backend still require internet (by design).
//
// IMPORTANT: bump the CACHE name (e.g. v2 -> v3) every time you change any
// cached file. Browsers only pick up changes when the service-worker.js file
// itself changes AND the cache name changes — otherwise phones can keep
// serving an old cached version indefinitely.
const CACHE = 'rc-shop-v4';
const ASSETS = [
  './', './index.html', './manifest.json',
  './css/styles.css', './js/config.js', './js/api.js', './js/app.js',
  './js/vendor/qrcode.min.js', './js/vendor/html5-qrcode.min.js',
  './assets/logo-banner.jpg', './assets/logo-badge.png',
  './fonts/baloo-2-latin-500-normal.woff2', './fonts/baloo-2-latin-600-normal.woff2',
  './fonts/baloo-2-latin-700-normal.woff2', './fonts/baloo-2-latin-800-normal.woff2',
  './fonts/poppins-latin-400-normal.woff2', './fonts/poppins-latin-500-normal.woff2',
  './fonts/poppins-latin-600-normal.woff2', './fonts/poppins-latin-700-normal.woff2'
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
