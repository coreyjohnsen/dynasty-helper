/* Fantasy Lab service worker.
   Network first, always: when the network answers, the page gets exactly what it would without this file, and a copy
   is kept. When it does not (offline, or a dead connection), the last copy is served instead, so the app opens and
   shows the league as it last saw it. Nothing is ever served stale while the network is up, which is what keeps a
   new deploy from mixing old and new scripts.
   Kept: the site's own files, and the league reads from Sleeper, FantasyCalc and DynastyProcess. Not kept: Sleeper's
   whole player database and weekly projections (the page already keeps those in IndexedDB), images, the visit counter. */
const CACHE = 'fantasylab-v1';
const KEEP_REMOTE = [
  /^https:\/\/api\.sleeper\.app\/v1\/(league|state|draft|user)\//,
  /^https:\/\/api\.sleeper\.app\/schedule\//,
  /^https:\/\/api\.fantasycalc\.com\/values\//,
  /^https:\/\/raw\.githubusercontent\.com\/dynastyprocess\//
];

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('fantasylab-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const own = url.origin === self.location.origin;
  if (!own && !KEEP_REMOTE.some(re => re.test(req.url))) return;
  if (own && /\.(png|jpg|ico)$/.test(url.pathname)) return;   // icons and pictures are not worth the space
  // a link with a hash or a query is the same page; keep one copy of it
  const key = own && (url.pathname === '/' || url.pathname.endsWith('/index.html')) ? new Request(url.origin + url.pathname) : req;
  e.respondWith(fetch(req).then(res => {
    if (res && res.ok && (res.type === 'basic' || res.type === 'cors')) {
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put(key, copy)).catch(() => { });
    }
    return res;
  }).catch(() => caches.match(key).then(hit => hit || Promise.reject(new Error('offline and not cached')))));
});
