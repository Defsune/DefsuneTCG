// One place the screens read from. Phone version: this phone's own list of changes. Cloud version (kept, not used): the copy of the cloud plus changes waiting to sync.
import { useEffect, useState } from 'react'
import { Book, type Op } from './book'
import { demoBook } from './demo'
import * as device from './device'
import { readPictures } from './pictures'
import { onChange, record, snapshot } from './sync'
const PHONE: boolean = __PREVIEW__
let book = new Book(), version = 0, ready = false
const listeners = new Set<() => void>(), spaceListeners = new Set<() => void>()
const tell = () => { version++; listeners.forEach(f => f()) }
export const today = () => new Date().toLocaleDateString('sv')
export const newId = () => crypto.randomUUID()

// ---------------------------------------------------------------- phone
let space: device.Space = 'test', base = today(), log: device.Change[] = [], keeps = true
let chosen: Map<string, string> = new Map(), pictures: Map<string, string> = new Map()
export const isTest = () => PHONE && space === 'test'
export const currentSpace = () => space
/** False when this browser refuses to store anything, for example in a private window. */
export const canKeep = () => keeps
export const allChanges = () => log
export const thumb = (item: string) => chosen.get(item)
export const onSpace = (f: () => void) => { spaceListeners.add(f) }
const tabs = PHONE && 'BroadcastChannel' in globalThis ? new BroadcastChannel('defsunetcg') : null
if (tabs) tabs.onmessage = () => void loadSpace(space)

/** Your own front photo comes first, then a reference picture, then the rest. Newest wins. */
export const photoRank = (r: Record<string, any>) => r.role === 'slab_front' ? -1 : r.role === 'front' ? 0 : r.role === 'reference' ? 1 : 2
export function replay(list: Op[], start: Book) { for (const [i, o] of list.entries()) { const r = start.apply(o); if (r.status !== 'applied') throw new Error(`CHANGE_${i + 1}_${r.error_code}`) } return start }
async function readThumbs() { const all = await device.photos(space), live = new Map(all.map(p => [p.id, p])); pictures = new Map(all.map(p => [p.sha256, p.id])); chosen = new Map(); for (const r of book.all('photos').filter(r => !r.deleted_at && r.role !== 'lot').sort((a, b) => photoRank(b) - photoRank(a))) { const p = live.get(r.id); if (p) chosen.set(r.item_id, p.thumb) } const dead = new Set([...book.all('photos'), ...book.all('receipts')].filter(r => r.deleted_at).map(r => r.id)); if (all.some(p => dead.has(p.id))) await device.dropPhotos(space, dead) }
async function loadSpace(s: device.Space, kept = false) {
  space = s
  try {
    log = await device.changes(s)
    if (s === 'test') { base = (await device.getMeta<string>('test_base')) ?? ''; if (!base || !log.length) { base = today(); await device.setMeta('test_base', base) } }
    book = replay(log, s === 'test' ? demoBook(base) : new Book()); await readThumbs(); await readPictures(s); keeps = true
  } catch (e) { if (kept || /^CHANGE_/.test((e as Error).message)) throw e;   // your collection exists but could not be read: say so, and never show an empty one
    keeps = false; base = today(); log = []; book = s === 'test' ? demoBook(base) : new Book() }
  ready = true; tell()
}
/** Opens the area used last. Returns null the first time. */
export async function openLast(): Promise<device.Space | null> { let s: device.Space | undefined; try { s = await device.getMeta<device.Space>('space') } catch { keeps = false } if (!s) return null; await loadSpace(s, true); return s }
export async function openSpace(s: device.Space) { try { await device.setMeta('space', s) } catch { keeps = false } await loadSpace(s); spaceListeners.forEach(f => f()) }
export async function resetTest() { base = today(); if (keeps) await device.replace('test', [], [], { test_base: base }); await loadSpace('test'); spaceListeners.forEach(f => f()) }
export const testChanges = () => log.length
export async function reloadSpace() { await loadSpace(space); tabs?.postMessage(1); spaceListeners.forEach(f => f()) }

// ---------------------------------------------------------------- cloud
let loading = false, again = false
async function load() {
  if (loading) { again = true; return }
  loading = true
  try {
    const s = await snapshot(), b = new Book()
    for (const r of s.records) b.table(r.table).set(String(r.key), r.value)
    for (const o of s.waiting) b.apply(o)                     // anything the cloud copy already contains is refused as a duplicate
    book = b; ready = true; tell()
  } finally { loading = false; if (again) { again = false; void load() } }
}
let started = false
function start() { if (started) return; started = true; if (!PHONE) { void load().catch(() => {}); onChange(() => void load().catch(() => {})) } }

/** Redraws the screen whenever the records change. */
export function useBook() { start(); const [, set] = useState(0); useEffect(() => { const f = () => set(version); listeners.add(f); f(); return () => { listeners.delete(f) } }, []); return { book, version, ready } }

/** Saves several changes as one step: all of them, or none. Each is checked first, so a mistake is explained straight away.
 *  Steps wait for each other, so a price refresh behind the screen never gets in the way of what you are saving. */
export function actAll(list: Op[], label: string, photo?: device.Photo | device.Photo[], touches: string[] = []): Promise<string | null> { const r = line.then(() => saveStep(list, label, photo, touches)); line = r.catch(() => {}); return r }
let line: Promise<unknown> = Promise.resolve()
async function saveStep(list: Op[], label: string, photo?: device.Photo | device.Photo[], touches: string[] = []): Promise<string | null> {
  if (!PHONE) { for (const o of list) { const r = book.apply(o); if (r.status !== 'applied') { await load().catch(() => {}); return r.error_code ?? 'UNKNOWN' } try { await record(o.operation_type, o.payload, { label, touches }) } catch { await load().catch(() => {}); return 'NOT_SAVED' } } tell(); return null }
  const files = photo ? Array.isArray(photo) ? photo : [photo] : []
  if (files.some(photo => book.by('photos', 'item_id', photo.item_id).some(r => !r.deleted_at && r.sha256 === photo.sha256))) return 'SAME_PHOTO'
  const undo = async () => { if (keeps) await loadSpace(space); else { book = replay(log, space === 'test' ? demoBook(base) : new Book()); tell() } }
  // a large import is worked through in short pieces, so the phone keeps answering. It is still saved as one step: all of it or nothing
  const big = list.length > 400, tell2 = (n: number) => { if (big) dispatchEvent(new CustomEvent('saving', { detail: { n, of: list.length } })) }; let t = performance.now()
  try { for (const [n, o] of list.entries()) { if (big && performance.now() - t > 40) { tell2(n); await new Promise(r => setTimeout(r)); t = performance.now() } const r = book.apply(o); if (r.status !== 'applied') { await undo(); return r.error_code ?? 'UNKNOWN' } } } finally { tell2(list.length) }
  const at = new Date().toISOString(), rows: device.Change[] = list.map(o => ({ ...o, operation_id: newId(), created_at: at, label }))
  if (keeps) try { await device.append(space, log.length, rows, files.map(photo => ({ photo, same: pictures.get(photo.sha256) }))) } catch (e) { await undo(); return (e as Error).message === 'CHANGED_IN_ANOTHER_TAB' ? 'CHANGED_IN_ANOTHER_TAB' : (e as Error).name === 'QuotaExceededError' ? 'PHONE_FULL' : 'NOT_SAVED' }
  log.push(...rows); if (files.length || list.some(o => ['photos', 'receipts'].includes(o.payload.table))) if (keeps) await readThumbs(); tell(); tabs?.postMessage(1); return null
}
export const act = (operation_type: string, payload: any, label: string, touches: string[] = []) => actAll([{ operation_type, payload }], label, undefined, touches)
