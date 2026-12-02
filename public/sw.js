const CACHE = 'ht-shell-v4';
const SHELL = [
  '/', '/index.html', '/css/app.css', '/manifest.webmanifest',
  '/js/login.js', '/js/sw-register.js', '/patrol.html', '/js/patrol.js',
  '/js/shared/api.js', '/js/shared/format.js', '/js/shared/colors.js', '/js/shared/wakeLock.js', '/js/shared/geoSender.js', '/socket.io/socket.io.js',
  '/vendor/leaflet/leaflet.js', '/vendor/leaflet/leaflet.css',
  '/icons/icon-192.png', '/icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('ht-shell-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

/** Opslaan zonder querystring (geen /?code=XXXX-entries). */
function store(req, res) {
  if (res.ok) {
    const url = new URL(req.url); url.search = '';
    const copy = res.clone(); caches.open(CACHE).then((c) => c.put(url.href, copy));
  }
  return res;
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // Nooit onderscheppen: API en realtime.
  if (url.pathname.startsWith('/api/') || (url.pathname.startsWith('/socket.io/') && url.pathname !== '/socket.io/socket.io.js')) return;
  const isHtml = req.mode === 'navigate' || url.pathname.endsWith('.html') || url.pathname === '/';
  // Network-first voor alles (verse JS/CSS na een update), cache als fallback offline.
  e.respondWith(fetch(req).then((res) => store(req, res))
    .catch(() => caches.match(req, { ignoreSearch: true })
      .then((r) => r || (isHtml ? caches.match('/index.html') : Response.error()))));
});
