// Lets the app open without internet, Your records and images are in the app's own database and are never handled here.
const APP = 'app-__SW_VERSION__', FONTS = 'fonts-1', FILES = ['./', 'manifest.webmanifest', 'icons/v3-icon-192.png', 'icons/v3-icon-512.png', 'icons/v3-maskable-512.png', 'icons/apple-180.png', 'pdf.js']
self.addEventListener('install', e => e.waitUntil(caches.open(APP).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())))
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => (x.startsWith('app-') && x !== APP) || x === 'pictures-1').map(x => caches.delete(x)))).then(() => self.clients.claim())))
self.addEventListener('fetch', e => {
  const q = e.request, u = new URL(q.url); if (q.method !== 'GET') return
  if (q.mode === 'navigate' && u.origin === location.origin) { const saved = () => caches.open(APP).then(c => c.match('./')); return e.respondWith(Promise.race([fetch(q.url, { cache: 'no-cache' }).then(r => r.ok ? r : Promise.reject()), new Promise((_, no) => setTimeout(no, 4000))]).catch(() => saved().then(r => r ?? fetch(q)))) }
  if (u.hostname === 'fonts.googleapis.com' || u.hostname === 'fonts.gstatic.com') return e.respondWith(caches.open(FONTS).then(async c => (await c.match(q.url)) ?? fetch(q).then(r => { if (r.ok) c.put(q.url, r.clone()); return r })))
  if (u.origin === location.origin && !/(cards|games|market)\.json$/.test(u.pathname)) e.respondWith(caches.open(APP).then(c => c.match(q, { ignoreSearch: true })).then(r => r ?? fetch(q)))
})
// A tap on a price alert opens its card. The app itself decides when to show one; nothing is received from outside.
self.addEventListener('notificationclick', e => { e.notification.close(); const view = '#view-' + (e.notification.data?.view || 'alerts'); e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async l => { const w = l.find(x => x.url.startsWith(self.registration.scope)); if (w) { await w.focus().catch(() => {}); w.postMessage({ view }) } else await self.clients.openWindow(self.registration.scope + view) })) })
