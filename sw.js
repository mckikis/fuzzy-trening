// service worker, ulozi subory aplikacie do cache, takze po prvom otvoreni funguje aj offline
// pri zmene ktoregokolvek suboru treba zvysit cislo verzie, aby sa nacitali nove subory
const VERZIA = 'pripravenost-v2';
const SUBORY = [
  './', 'index.html', 'app.css', 'app.js', 'fuzzy.js', 'model.json', 'manifest.webmanifest',
  'ikony/ikona-180.png', 'ikony/ikona-192.png', 'ikony/ikona-512.png', 'ikony/ikona-maskable-512.png',
];

// instalacia, stiahnutie vsetkych suborov do cache
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERZIA).then((c) => c.addAll(SUBORY)).then(() => self.skipWaiting()));
});

// aktivacia, zmazanie starych verzii cache
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((kluce) => Promise.all(kluce.filter((k) => k !== VERZIA).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// poziadavky, najprv sa skusi siet s overenim novej verzie, ak nie je dostupna, pouzije sa cache
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.location.origin)) return;
  e.respondWith(
    fetch(e.request.url, { cache: 'no-cache' })
      .then((odpoved) => {
        const kopia = odpoved.clone();
        caches.open(VERZIA).then((c) => c.put(e.request, kopia));
        return odpoved;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true })),
  );
});
