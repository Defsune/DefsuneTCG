// Official card pictures. Each one is downloaded once from TCGdex, saved on this phone and linked to its cards.
// From then on only the saved copy is shown. Never a guess: expansion, number and name must all agree, or there is no picture.
// Downloading works at the app's own web address. The Claude page blocks it, but still shows pictures that came in a backup.
import { useEffect, useState } from 'react'
import * as device from './device'
import { listed, pathOf, plain, useCards, type Found } from './cards'
export const CAN_DOWNLOAD = __SITE__
const HOST = 'https://assets.tcgdex.net/', CODE: Record<string, string> = { English: 'en', Spanish: 'es', French: 'fr', German: 'de', Italian: 'it', Portuguese: 'pt', Japanese: 'ja' }
export type Card = { id?: string; kind: string; name: string; set: string; number: string; language: string }
type Local = { key: string; url: string; small: string; size: number }
let have = new Map<string, Local>(), links = new Map<string, device.Link>(), space: device.Space = 'real', version = 0
const none = new Set<string>(), coming = new Map<string, Promise<string>>(), ls = new Set<() => void>(), tell = () => { version++; ls.forEach(f => f()) }
export let full = false
const add = (p: device.Picture) => { have.get(p.key) ?? have.set(p.key, { key: p.key, url: URL.createObjectURL(p.blob), small: URL.createObjectURL(p.thumb), size: p.blob.size + p.thumb.size }) }
/** Called whenever a collection is opened. */
export async function readPictures(s: device.Space) { space = s; const [p, l] = [await device.pictures(), await device.links(s)], now = new Set(p.map(x => x.key)); for (const [k, v] of have) if (!now.has(k)) { URL.revokeObjectURL(v.url); URL.revokeObjectURL(v.small); have.delete(k) } p.forEach(add); links = new Map(l.map(x => [x.item_id, x])); tell() }
const tries = new Map<string, number>(), asData = (b: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = () => no(r.error); r.readAsDataURL(b) })
/** A saved picture did not open. Its file is read again and checked; only one that is really broken is dropped and downloaded again. */
export async function repair(key: string) {
  const n = (tries.get(key) ?? 0) + 1; tries.set(key, n); if (n > 2) return
  try {
    const p = (await device.pictures()).find(x => x.key === key); if (!p) throw new Error('GONE')
    const big = await p.blob.arrayBuffer(), small = await p.thumb.arrayBuffer(); if (await device.sha256(big) !== p.sha256) throw new Error('BROKEN')
    const a = new Blob([big], { type: p.type }), b = new Blob([small], { type: p.thumb.type }), direct = n > 1; have.set(key, { key, size: a.size + b.size, url: direct ? await asData(a) : URL.createObjectURL(a), small: direct ? await asData(b) : URL.createObjectURL(b) })
  } catch { await device.dropPicture(key).catch(() => {}); have.delete(key); dispatchEvent(new Event('pictures-missing')) }
  tell()
}
const who = (i: Card) => [i.name, i.set, i.number, i.language].join('|')
/** Which pictures are right for a card: its own language first, then the English print of the same card. */
export function candidates(i: Card): string[] {
  const code = CODE[i.language] ?? (Object.values(CODE).includes(i.language) ? i.language : ''); if (i.kind !== 'card' || !code) return []
  const f = listed({ ...i, language: code }); if (!f) return []
  const a = plain(i.name), b = plain(f.name); if (!a || !(a === b || a === plain(f.original) || a.includes(b) || b.includes(a))) return []
  return (code === 'en' || code === 'ja' ? [pathOf(f, code)] : [pathOf(f, code), pathOf(f, 'en')]).filter(Boolean)
}
export function local(i: Card): (Local & { english: boolean }) | undefined { const l = i.id ? links.get(i.id) : undefined, key = l && l.who === who(i) ? l.key : candidates(i).find(k => have.has(k)), p = key ? have.get(key) : undefined; return p && { ...p, english: p.key.startsWith('en/') && i.language !== 'English' && i.language !== 'en' } }
async function download(key: string): Promise<'saved' | 'none' | 'later'> {
  let r: Response; try { r = await fetch(`${HOST}${encodeURI(key)}/high.webp`, { mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(30000) }) } catch { return 'later' }
  if (r.status === 404) { none.add(key); return 'none' } if (!r.ok) return 'later'
  try { const p = await device.makePicture(key, await r.blob()); await device.savePicture(p); add(p); full = false; return 'saved' } catch (e) { if ((e as Error).name === 'QuotaExceededError') full = true; return 'later' }
}
/** Makes sure the picture of a card is on this phone. Nothing is downloaded if it is already here. */
export function ensure(i: Card): Promise<string> {
  const c = candidates(i), here = c.find(k => have.has(k)); if (here) return Promise.resolve(here)
  if (!CAN_DOWNLOAD || !c.length || !navigator.onLine) return Promise.resolve('')
  const id = c.join(); if (!coming.has(id)) coming.set(id, (async () => { for (const k of c) { if (none.has(k)) continue; const r = await download(k); if (r === 'saved') return k; if (r === 'later') return '' } return '' })().finally(() => { coming.delete(id); tell() })); tell(); return coming.get(id)!
}
let running = false, again: Card[] | null = null
/** Goes through the collection: downloads what is missing and links every picture to its card. */
export async function keepPictures(cards: Card[]) {
  if (running) { again = cards; return } running = true; const at = space
  try {
    const todo = cards.filter(i => { const l = links.get(i.id!); return i.kind === 'card' && !(l && l.who === who(i) && have.has(l.key)) }); let n = 0, made: device.Link[] = []
    const flush = async () => { const l = made; made = []; if (l.length && at === space) { await device.saveLinks(at, l); l.forEach(x => links.set(x.item_id, x)); tell() } }
    const worker = async () => { while (n < todo.length && at === space && !full) { const i = todo[n++], key = await ensure(i); if (key) { made.push({ item_id: i.id!, key, who: who(i) }); if (made.length >= 10) await flush() } else if (links.has(i.id!) && links.get(i.id!)!.who !== who(i) && candidates(i).length) { links.delete(i.id!); await device.dropLink(at, i.id!) } } }
    await Promise.all([worker(), worker(), worker()]); await flush(); if (!todo.length) await device.prunePictures()
  } catch (e) { if ((e as Error).name === 'QuotaExceededError') full = true }
  running = false; tell(); if (again) { const x = again; again = null; void keepPictures(x) }
}
export const status = (cards: Card[]) => { const c = cards.filter(i => i.kind === 'card'), here = c.filter(i => local(i)).length; return { cards: c.length, here, without: c.filter(i => !local(i) && candidates(i).every(k => none.has(k))).length } }
/** Redraws when a picture arrives. */
export function usePictures() { useCards(); const [, set] = useState(0); useEffect(() => { const f = () => set(version); ls.add(f); return () => { ls.delete(f) } }, []); return version }
export type Seen = { p?: Local & { english: boolean }; state: 'here' | 'coming' | 'offline' | 'none' | 'blocked' | 'later' }
export function usePicture(i: Card, fetchNow = false): Seen {
  usePictures(); const p = local(i), c = p ? [] : candidates(i), id = c.join(), gone = !p && c.every(k => none.has(k))
  useEffect(() => { if (fetchNow && id) void ensure(i) }, [fetchNow, id])
  return { p, state: p ? 'here' : !c.length || gone ? 'none' : !CAN_DOWNLOAD ? 'blocked' : coming.has(id) ? 'coming' : !navigator.onLine ? 'offline' : 'later' }
}
/** For search results: the saved picture, or a small preview from TCGdex that is not stored until you choose the card. */
export function preview(f: Found) { const k = pathOf(f, f.language), l = have.get(k); return l ? l.small : CAN_DOWNLOAD && k && !none.has(k) ? `${HOST}${encodeURI(k)}/low.webp` : '' }
/** Starts the offline copy of the app. A new version is taken the next time it opens. */
export function startSite() { if (CAN_DOWNLOAD && 'serviceWorker' in navigator) void navigator.serviceWorker.register('sw.js').catch(() => {}) }
