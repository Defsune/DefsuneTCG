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
// Chrome may wake the installed app now and then. What is due was prepared by the app and is read from its own storage; nothing is sent or received.
const meta = (mode, work) => new Promise((ok, no) => { const q = indexedDB.open('defsunetcg-device'); q.onupgradeneeded = () => q.transaction.abort(); q.onerror = () => no(q.error); q.onsuccess = () => { const d = q.result; try { const t = d.transaction('meta', mode), out = work(t.objectStore('meta')); t.oncomplete = () => { d.close(); ok(out.map(r => r.result)) }; t.onerror = () => { d.close(); no(t.error) } } catch (e) { d.close(); no(e) } } })
async function due() {
  const [on, plan, shown] = await meta('readonly', s => ['notices_on', 'notices_plan', 'notices_shown'].map(k => s.get(k))), now = Date.now(), was = shown || {}; let l = []
  if (on && plan && Notification.permission === 'granted') { l = plan.items.filter(x => x.at <= now && !was[x.key] && now - x.at < 30 * 864e5); const show = (title, body, tag, view) => self.registration.showNotification(title, { body, tag, silent: !!plan.silent, icon: 'icons/v3-icon-192.png', data: { view } })
    if (l.length > 3) await show('DEFSUNETCG', `${l.length} things need your attention`, 'notices', 'notifications'); else for (const x of l) await show(x.title, x.body, x.key, x.view) }
  await meta('readwrite', s => [s.put({ ...was, ...Object.fromEntries(l.map(x => [x.key, now])) }, 'notices_shown'), s.put({ at: now, shown: l.length }, 'notices_wake')])
}
self.addEventListener('periodicsync', e => { if (e.tag === 'notices') e.waitUntil(due().catch(() => {})) })
