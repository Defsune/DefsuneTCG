// Keeps the app's own files on the device so it starts without internet. Never stores your records or login.
const VERSION = '__SW_VERSION__', FILES = __SW_FILES__, APP = 'app-' + VERSION, FONTS = 'fonts-1'
self.addEventListener('install', e => e.waitUntil(caches.open(APP).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))))
self.addEventListener('message', e => { if (e.data === 'activate') self.skipWaiting() })
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== APP && x !== FONTS).map(x => caches.delete(x)))).then(() => self.clients.claim())))
self.addEventListener('fetch', e => {
  const q = e.request, u = new URL(q.url)
  if (q.method !== 'GET') return
  if (u.origin === location.origin) {
    if (u.pathname === '/config.json') return
    if (q.mode === 'navigate') return e.respondWith(caches.open(APP).then(c => c.match('/')).then(r => r ?? fetch(q)))
    return e.respondWith(caches.open(APP).then(c => c.match(q, { ignoreSearch: true })).then(r => r ?? fetch(q)))
  }
  if (u.hostname === 'fonts.googleapis.com' || u.hostname === 'fonts.gstatic.com') e.respondWith(caches.open(FONTS).then(async c => (await c.match(q)) ?? fetch(q).then(r => { if (r.ok) c.put(q, r.clone()); return r })))
})
