// Offline support. The app page is fetched network-first so updates show up
// straight away, with the cached copy used when there's no signal in the shop.
const CACHE = 'shopping-v7';
const SHELL = ['./', 'index.html', 'sync-core.js', 'nav.css', 'cars.css', 'cars.js', 'family.css', 'family.js', 'push.js', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png', 'icons/apple-touch-icon.png',
  'wealth/', 'wealth/index.html', 'wealth/chart.umd.min.js'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  // sync requests always go to the server, never to the cache
  if (url.pathname.startsWith('/api/')) return;
  // network first, fall back to cache when offline
  e.respondWith(
    fetch(req)
      .then(res => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match('index.html')))
  );
});

// Reminders from the server (netlify/functions/remind.mts)
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Family app', {
    body: d.body || '', tag: d.tag || undefined, data: { url: d.url || './' },
    icon: 'icons/icon-192.png', badge: 'icons/icon-192.png',
  }));
});
// Tapping one opens the app at the right place (…/#family:people and so on)
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || './', self.registration.scope);
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(ws => {
    const w = ws.find(c => new URL(c.url).pathname === url.pathname) || ws[0];
    if (w) { w.postMessage({ go: url.hash }); return w.focus(); }
    return self.clients.openWindow(url.href);
  }));
});
