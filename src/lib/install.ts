// Installing on Android and desktop, offline start, and updates that never interrupt you
type Prompt = Event & { prompt(): Promise<void>; userChoice: Promise<{ outcome: string }> }
let prompt: Prompt | null = null, waiting: ServiceWorker | null = null
const subs = new Set<() => void>(), tell = () => subs.forEach(f => f())
export const onInstall = (f: () => void) => { subs.add(f); return () => { subs.delete(f) } }
export const installState = () => ({ installed: matchMedia('(display-mode: standalone)').matches, canInstall: !!prompt, updateReady: !!waiting })
export async function install() { const p = prompt; if (!p) return; prompt = null; await p.prompt(); await p.userChoice; tell() }
export function applyUpdate() { navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true }); waiting?.postMessage('activate') }
export async function startInstall() {
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); prompt = e as Prompt; tell() })
  addEventListener('appinstalled', () => { prompt = null; tell() })
  if (!('serviceWorker' in navigator)) return
  const r = await navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' })
  const look = () => { if (r.waiting && navigator.serviceWorker.controller) { waiting = r.waiting; tell() } }
  look(); r.addEventListener('updatefound', () => r.installing?.addEventListener('statechange', look))
  document.addEventListener('visibilitychange', () => { if (!document.hidden) r.update().catch(() => {}) })
}
export const storageSafe = async () => (await navigator.storage?.persisted?.()) ?? false
export const askStorage = async () => (await navigator.storage?.persist?.()) ?? false
