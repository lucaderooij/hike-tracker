const CACHE = 'ht-shell-v71';
const SHELL = [
  '/', '/index.html', '/css/app.css', '/manifest.webmanifest',
  '/js/login.js', '/js/sw-register.js', '/patrol.html', '/js/patrol.js', '/js/patrol/map.js', '/js/patrol/wachtrij.js', '/js/patrol/postPauze.js',
  '/js/shared/api.js', '/js/shared/format.js', '/js/shared/colors.js', '/js/shared/stand.js', '/js/shared/wakeLock.js', '/js/shared/geoSender.js', '/js/shared/closeOnOutside.js', '/js/shared/contact.js', '/js/shared/melding.js', '/js/shared/meldingVolgorde.js', '/js/shared/menu.js', '/js/shared/info.js', '/js/shared/telefoonCheck.js', '/socket.io/socket.io.js',
  '/vendor/leaflet/leaflet.js', '/vendor/leaflet/leaflet.css',
  '/icons/icon-192.png', '/icons/icon-512.png', '/icons/icon.svg', '/icons/maskable-192.png', '/icons/maskable-512.png', '/icons/apple-touch-icon.png', '/js/shared/installeer.js',
  '/leiding.html', '/js/leiding/main.js', '/js/leiding/map.js', '/js/leiding/panel.js', '/js/leiding/volgorde.js', '/js/leiding/chat.js', '/js/leiding/postscherm.js', '/js/leiding/postHerlaad.js', '/css/leiding.css',
  '/beheer.html', '/js/beheer.js', '/css/beheer.css', '/scan.html', '/js/scan.js',
  '/archief.html', '/js/archief.js', '/hike.html', '/js/hike.js', '/js/hike/tijdlijn.js', '/js/hike/logTekst.js', '/js/hike/voorstellen.js', '/js/shared/bron.js', '/css/archief.css',
  '/nauwkeurigheid.html', '/js/nauwkeurigheid.js', '/css/nauwkeurigheid.css', '/js/shared/mediaanBand.js',
  '/css/bospad.css', '/js/shared/icons.js', '/js/shared/bos.js', '/js/shared/ui.js',
  '/fonts/atkinson-hyperlegible-mono-latin-ext.woff2', '/fonts/atkinson-hyperlegible-mono-latin.woff2', '/fonts/atkinson-hyperlegible-next-latin-ext.woff2', '/fonts/atkinson-hyperlegible-next-latin.woff2', '/fonts/young-serif-latin-ext.woff2', '/fonts/young-serif-latin.woff2',
];
const NET_TIMEOUT_MS = 4000;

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
  // Network-first met time-out (slecht bereik in het veld): na ~4 s de cache; het netwerkantwoord
  // werkt de cache nog steeds bij als het later binnenkomt.
  const network = fetch(req).then((res) => store(req, res));
  e.waitUntil(network.catch(() => {}));
  const fallback = () => caches.match(req, { ignoreSearch: true })
    .then((r) => r || (isHtml ? caches.match('/index.html') : null));
  e.respondWith(new Promise((resolve) => {
    let done = false;
    const finish = (r) => { if (!done && r) { done = true; resolve(r); } };
    const timer = setTimeout(() => fallback().then(finish), NET_TIMEOUT_MS);
    network.then((r) => { clearTimeout(timer); finish(r); })
      .catch(() => { clearTimeout(timer); fallback().then((r) => { finish(r); if (!done) { done = true; resolve(Response.error()); } }); });
  }));
});
