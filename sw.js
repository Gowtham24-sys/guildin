/* Guildin service worker: installable app + phone notifications.
   Static files only are cached (network first, cached copy when offline). Supabase / API / pages' data are never cached. */
const VERSION = 'guildin-v6';
const STATIC = /\.(?:js|css|png|jpg|jpeg|svg|webp|ico|json|html)$/i;
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin) return;                  // only our own files
  if (!STATIC.test(u.pathname) && u.pathname !== '/' && r.mode !== 'navigate') return;
  e.respondWith(
    fetch(r).then((res) => { if (res.ok && res.type === 'basic' && STATIC.test(u.pathname)) { const c = res.clone(); caches.open(VERSION).then((ch) => ch.put(r, c)); } return res; })
      .catch(() => caches.match(r).then((m) => m || caches.match('/index.html') || caches.match('index.html')))
  );
});

// ---- phone notifications ----
self.addEventListener('push', (e) => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch (_) { d = { title: 'Guildin', body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Guildin', {
    body: d.body || '', icon: '/notif-icon-192.png', badge: '/badge-96.png', tag: d.tag || 'guildin', renotify: true, data: { url: d.url || 'home.html' } }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || 'home.html', self.location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => {
    for (const c of cs) { if ('focus' in c) { if ('navigate' in c) c.navigate(url).catch(() => {}); return c.focus(); } }
    return self.clients.openWindow(url);
  }));
});
