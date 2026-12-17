// Notifications outside the app. Chrome shows them; this file only prepares what to show and when.
// While the app is alive, a timer shows a reminder on time. With the app closed, Chrome may wake the installed app about twice a day, when it wants, and sw.js shows what is due.
import * as device from './device'
import { isTest } from './store'
import type { Planned } from './notices'
export const can = () => 'Notification' in window && 'serviceWorker' in navigator
export const permission = (): 'granted' | 'denied' | 'default' | 'none' => can() ? Notification.permission : 'none'
export const installed = () => matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: minimal-ui)').matches
/** Empty when the phone allows it. Otherwise, what to do. */
export async function allowNotifications(): Promise<string> { if (!can()) return 'This browser cannot show notifications for the app.'; const r = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission; return r === 'granted' ? '' : 'Notifications are blocked for this app. Allow them in the settings of your browser.' }
/** Shows a notification through the app's own service worker. False when the phone does not allow it. */
export async function notify(title: string, body: string, tag: string, where: string, silent = false): Promise<boolean> { try { if (!can() || Notification.permission !== 'granted') return false; const r = await navigator.serviceWorker?.getRegistration(); if (!r) return false; await r.showNotification(title, { body, tag, silent, icon: 'icons/v3-icon-192.png', data: { view: where } } as NotificationOptions); return true } catch { return false } }
export const isOn = async () => !!(await device.getMeta<boolean>('notices_on').catch(() => false))
export async function turnOn(on: boolean): Promise<string> { if (on) { const p = await allowNotifications(); if (p) return p } await device.setMeta('notices_on', on || undefined); await background(on); dispatchEvent(new Event('notices-changed')); return '' }
/** Asks Chrome to wake the installed app now and then. It decides if and when. */
export type Background = 'on' | 'not-installed' | 'unsupported' | 'refused' | 'off'
export async function background(want?: boolean): Promise<Background> {
  if (!can()) return 'unsupported'; const r = await navigator.serviceWorker.getRegistration() as any; if (!r?.periodicSync) return 'unsupported'
  try { if (want === false) { await r.periodicSync.unregister('notices'); return 'off' } const has = (await r.periodicSync.getTags()).includes('notices'); if (want === undefined) return has ? 'on' : installed() ? 'off' : 'not-installed'; const s = await navigator.permissions.query({ name: 'periodic-background-sync' as PermissionName }); if (s.state !== 'granted') return installed() ? 'refused' : 'not-installed'; await r.periodicSync.register('notices', { minInterval: 6 * 36e5 }); return 'on' } catch { return installed() ? 'refused' : 'not-installed' }
}
/** Kept outside the records, so the service worker can read it. Never from the test data. */
export const savePlan = async (items: Planned[], silent: boolean) => { if (!isTest()) await device.setMeta('notices_plan', { items, silent }) }
export const shownKeys = async () => (await device.getMeta<Record<string, number>>('notices_shown').catch(() => undefined)) ?? {}
export async function markShown(keys: string[]) { if (!keys.length) return; const o = await shownKeys(), now = Date.now(); await device.setMeta('notices_shown', Object.fromEntries([...Object.entries(o).filter(([, t]) => now - t < 400 * 864e5), ...keys.map(k => [k, now] as const)])) }
/** When Chrome last woke the app in the background. */
export const lastWake = () => device.getMeta<{ at: number; shown: number }>('notices_wake').catch(() => undefined)
