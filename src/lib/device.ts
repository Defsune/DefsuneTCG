// Everything the app keeps on this phone. The collection is a list of changes, in order; every screen is worked out from it.
// Separate areas: real = your collection, test = invented data, previous = what a restore replaced (so it can be undone).
import type { Op } from './book'
export type Space = 'real' | 'test'
export type Change = Op & { operation_id: string; created_at: string; label: string }
export type Photo = { id: string; item_id: string; sha256: string; width: number; height: number; blob: Blob; thumb: string; before?: number; type?: string; name?: string }
/** When the same picture is used for several cards it is stored once; the others point to it. */
type Stored = Omit<Photo, 'blob'> & { area: Area; blob?: Blob; same?: string }
type Area = Space | 'previous'
/** An official card picture, kept once however many copies you own. "key" says exactly which card it is. */
export type Picture = { key: string; sha256: string; type: string; width: number; height: number; blob: Blob; thumb: Blob; at: number }
type Kept = Omit<Picture, 'blob'> & { blob?: Blob; same?: string }
/** Ties a physical card to its official picture. "who" is the card it was made for, so an edited card never keeps a wrong picture. */
export type Link = { item_id: string; key: string; who: string }
let opening: Promise<IDBDatabase> | null = null
export const req = <T>(r: IDBRequest<T>) => new Promise<T>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error) })
const open = () => opening ??= new Promise((ok, no) => {
  const r = indexedDB.open('defsunetcg-device', 2)
  r.onupgradeneeded = e => { const d = r.result; if (e.oldVersion < 1) { d.createObjectStore('changes', { keyPath: ['area', 'n'] }); d.createObjectStore('photos', { keyPath: ['area', 'id'] }); d.createObjectStore('meta') } if (e.oldVersion < 2) { d.createObjectStore('pictures', { keyPath: 'key' }); d.createObjectStore('links', { keyPath: ['area', 'item_id'] }) } }
  r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); opening = null }; ok(r.result) }
  r.onerror = () => { opening = null; no(r.error) }
})
const STORES = ['changes', 'photos', 'meta', 'pictures', 'links'] as const
type Store = typeof STORES[number]
/** All or nothing. It only resolves once the phone reports that the data is written. */
async function tx<T>(mode: IDBTransactionMode, work: (s: (n: Store) => IDBObjectStore) => Promise<T>): Promise<T> {
  const t = (await open()).transaction(STORES, mode, { durability: 'strict' }), done = new Promise<void>((ok, no) => { t.oncomplete = () => ok(); t.onabort = () => no(t.error ?? new Error('NOT_SAVED')) })
  done.catch(() => {}); let v: T
  try { v = await work(n => t.objectStore(n)) } catch (e) { try { t.abort() } catch { /* already over */ } throw e }
  await done; return v
}
const range = (a: Area) => IDBKeyRange.bound([a], [a, []])
export const getMeta = <T>(k: string) => tx('readonly', s => req(s('meta').get(k)) as Promise<T | undefined>)
export const setMeta = (k: string, v: unknown) => tx('readwrite', async s => { v === undefined ? s('meta').delete(k) : s('meta').put(v, k) })
export const changes = async (a: Area): Promise<Change[]> => (await tx('readonly', s => req(s('changes').getAll(range(a))))).map((r: any) => r.op)
/** For an emergency: reads record by record and leaves out only what cannot be read. Changes nothing. */
export const salvage = async (a: Area): Promise<{ list: Change[]; lost: number }> => {
  try { return { list: await changes(a), lost: 0 } } catch { /* one at a time */ }
  const keys = await tx('readonly', s => req(s('changes').getAllKeys(range(a)))), list: Change[] = []; let lost = 0
  for (const k of keys) try { list.push((await tx('readonly', s => req(s('changes').get(k))) as any).op) } catch { lost++ }
  return { list, lost }
}
export const photos = async (a: Area): Promise<Photo[]> => { const l = await tx('readonly', s => req(s('photos').getAll(range(a)))) as Stored[], by = new Map(l.map(p => [p.id, p])); return l.map(({ area, same, ...p }) => ({ ...p, blob: p.blob ?? by.get(same!)?.blob })).filter((p): p is Photo => !!p.blob) }
/** Only these photos, so one card never reads them all. */
export const photosOf = (a: Area, ids: string[]): Promise<Photo[]> => tx('readonly', async s => { const out: Photo[] = []; for (const id of ids) { const r = await req(s('photos').get([a, id])) as Stored | undefined; if (!r) continue; const { area, same, ...p } = r, blob = p.blob ?? (same ? (await req(s('photos').get([a, same])) as Stored | undefined)?.blob : undefined); if (blob) out.push({ ...p, blob }) } return out })
/** Adds changes after the ones this page already knows. If another tab saved something first, nothing is written. */
export const append = (a: Area, known: number, list: Change[], files: { photo: Photo; same?: string }[] = []) => tx('readwrite', async s => {
  const last = await req(s('changes').openKeyCursor(range(a), 'prev')), n = last ? (last.key as any[])[1] as number : 0
  if (n !== known) throw new Error('CHANGED_IN_ANOTHER_TAB')
  list.forEach((op, i) => s('changes').add({ area: a, n: n + i + 1, op })); for (const { photo, same } of files) { const { blob, before, ...rest } = photo; s('photos').put(same ? { area: a, ...rest, same } : { area: a, ...rest, blob }) }
})
/** Replaces an area in one step. What was there moves to "previous". */
export const replace = (a: Area, list: Change[], pics: Photo[], meta: Record<string, unknown> = {}, art?: { pictures: Picture[]; links: Link[] }) => tx('readwrite', async s => {
  const oldC = await req(s('changes').getAll(range(a))), oldP = await req(s('photos').getAll(range(a))), oldL = await req(s('links').getAll(range(a)))
  if (a === 'real') { s('changes').delete(range('previous')); s('photos').delete(range('previous')); s('links').delete(range('previous')); for (const r of oldL) s('links').put({ ...r, area: 'previous' }); for (const r of oldC) s('changes').put({ ...r, area: 'previous' }); for (const r of oldP) s('photos').put({ ...r, area: 'previous' }) }
  s('changes').delete(range(a)); s('photos').delete(range(a))
  list.forEach((op, i) => s('changes').put({ area: a, n: i + 1, op })); const first = new Map<string, string>(); for (const { blob, before, ...p } of pics) { const same = first.get(p.sha256); if (!same) first.set(p.sha256, p.id); s('photos').put(same ? { area: a, ...p, same } : { area: a, ...p, blob }) }
  if (art) { s('links').delete(range(a)); for (const l of art.links) s('links').put({ area: a, ...l }); for (const p of art.pictures) if (!await req(s('pictures').getKey(p.key))) s('pictures').put(p) }
  for (const [k, v] of Object.entries(meta)) v === undefined ? s('meta').delete(k) : s('meta').put(v, k)
})
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('')
export const sha256 = async (d: string | ArrayBuffer) => hex(await crypto.subtle.digest('SHA-256', typeof d === 'string' ? new TextEncoder().encode(d) : d))

async function scaled(src: ImageBitmap, max: number) { const k = Math.min(1, max / Math.max(src.width, src.height)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(src.width * k)); c.height = Math.max(1, Math.round(src.height * k)); c.getContext('2d')!.drawImage(src, 0, 0, c.width, c.height); return c }
const jpeg = (c: HTMLCanvasElement, q: number) => new Promise<Blob>((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('PHOTO_NOT_READ')), 'image/jpeg', q))
/** Width and height written in a JPEG, read without unpacking it. */
async function jpegSize(f: Blob): Promise<[number, number] | null> {
  const d = new DataView(await f.slice(0, 262144).arrayBuffer()); if (d.byteLength < 4 || d.getUint16(0) !== 0xFFD8) return null
  for (let o = 2; o + 9 < d.byteLength;) { if (d.getUint8(o) !== 0xFF) return null; const m = d.getUint8(o + 1); if (m === 0xFF) { o++; continue } if (m >= 0xC0 && m <= 0xCF && ![0xC4, 0xC8, 0xCC].includes(m)) return [d.getUint16(o + 7), d.getUint16(o + 5)]; o += 2 + d.getUint16(o + 2) } return null
}
/** Opens a photo at about the size that is needed. A 200-megapixel photo would fill a gigabyte of memory, so a large JPEG is unpacked small from the start where Chrome can do that. */
export async function openPhoto(file: Blob, want: number): Promise<ImageBitmap> {
  const D = (globalThis as any).ImageDecoder, s = D && await jpegSize(file).catch(() => null), long = s ? Math.max(...s) : 0
  if (s && long > want * 1.2) try { const n = Math.min(8, Math.max(1, Math.ceil(8 * want / long))), d = new D({ type: 'image/jpeg', data: await file.arrayBuffer(), desiredWidth: Math.ceil(s[0] * n / 8), desiredHeight: Math.ceil(s[1] * n / 8) }), { image } = await d.decode(), c = document.createElement('canvas'); c.width = image.displayWidth; c.height = image.displayHeight; c.getContext('2d')!.drawImage(image, 0, 0); image.close(); d.close(); return await createImageBitmap(c) } catch { /* the ordinary way below */ }
  try { return await createImageBitmap(file) } catch { throw new Error(/^ftyp(hei|hev|mif|msf)/.test(new TextDecoder('latin1').decode(await file.slice(4, 11).arrayBuffer().catch(() => new ArrayBuffer(0)))) ? 'PHOTO_HEIF' : 'PHOTO_NOT_READ') }
}
/** Shrinks a photo for storage (about 200 to 400 kB) and makes its small preview. Location data in the original is not kept. */
export async function makePhoto(file: Blob, item_id: string): Promise<Photo> {
  const img = await openPhoto(file, 1600)
  const big = await scaled(img, 1600), small = await scaled(img, 260); let blob = await jpeg(big, .84); if (blob.size > 600_000) blob = await jpeg(big, .72); img.close()
  return { id: crypto.randomUUID(), item_id, sha256: await sha256(await blob.arrayBuffer()), width: big.width, height: big.height, blob, thumb: small.toDataURL('image/jpeg', .72), before: file.size }
}
/** Only the small preview, for photos that come back from a backup. */
export async function makeThumb(file: Blob): Promise<string> { let img: ImageBitmap; try { img = await createImageBitmap(file) } catch { throw new Error('PHOTO_NOT_READ') } const c = await scaled(img, 260); img.close(); return c.toDataURL('image/jpeg', .72) }
/** A receipt: a picture is made smaller like any photo, a PDF is kept exactly as it is. */
export async function makeReceipt(file: Blob, name = ''): Promise<Photo> {
  if (file.type !== 'application/pdf') return { ...await makePhoto(file, ''), type: 'image/jpeg', name }
  if (file.size > 10e6) throw new Error('PDF_TOO_LARGE'); const raw = await file.arrayBuffer(); if (new TextDecoder('latin1').decode(raw.slice(0, 5)) !== '%PDF-') throw new Error('PHOTO_NOT_READ')
  return { id: crypto.randomUUID(), item_id: '', sha256: await sha256(raw), width: 0, height: 0, blob: new Blob([raw], { type: 'application/pdf' }), thumb: '', type: 'application/pdf', name }
}
/** Two views for reading a card: the whole photo, and its lower part larger, where the small number is printed. */
export async function readingViews(file: Blob): Promise<Blob[]> { const img = await openPhoto(file, 3000), whole = await scaled(img, 1500), h = Math.round(img.height * .34), low = await createImageBitmap(img, 0, img.height - h, img.width, h), strip = await scaled(low, 1500); img.close(); low.close(); return [await jpeg(whole, .88), await jpeg(strip, .9)] }

/** Checks that a download really is a picture, keeps it compact, and makes its small version. */
export async function makePicture(key: string, download: Blob): Promise<Picture> {
  const file = new Blob([await download.arrayBuffer()], { type: download.type })   // a real copy: some browsers keep only a reference to the download, which is gone after closing
  let img: ImageBitmap; try { img = await createImageBitmap(file) } catch { throw new Error('PHOTO_NOT_READ') }
  const out = async (c: HTMLCanvasElement, q: number) => new Promise<Blob>((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('PHOTO_NOT_READ')), 'image/webp', q))
  let blob = file.type ? file : new Blob([file], { type: 'image/webp' }); if (blob.size > 160_000) { const less = await out(await scaled(img, 825), .84); if (less.size < blob.size) blob = less }
  const thumb = await out(await scaled(img, 300), .8), r = { key, sha256: await sha256(await blob.arrayBuffer()), type: blob.type, width: img.width, height: img.height, blob, thumb, at: Date.now() }; img.close(); return r
}
export const pictures = async (): Promise<Picture[]> => { const l = await tx('readonly', s => req(s('pictures').getAll())) as Kept[], by = new Map(l.map(p => [p.key, p])); return l.map(({ same, ...p }) => ({ ...p, blob: p.blob ?? by.get(same!)?.blob })).filter((p): p is Picture => !!p.blob) }
/** Saved once. If another card already has exactly the same picture, only a pointer is stored. */
export const savePicture = (p: Picture) => tx('readwrite', async s => {
  if (!prints) { prints = new Map(); for (const x of await req(s('pictures').getAll()) as Kept[]) if (x.blob) prints.set(x.sha256, x.key) }
  const k = prints.get(p.sha256), twin = k && k !== p.key ? await req(s('pictures').get(k)) as Kept | undefined : undefined, own = !(twin?.blob && twin.sha256 === p.sha256), { blob, ...rest } = p; s('pictures').put(own ? p : { ...rest, same: k }); if (own) prints.set(p.sha256, p.key)
})
/** Fingerprints of the saved pictures, read once. What it says is always checked again before it is used. */
let prints: Map<string, string> | null = null
export const picture = (key: string): Promise<Picture | undefined> => tx('readonly', async s => { const r = await req(s('pictures').get(key)) as Kept | undefined; if (!r) return undefined; const { same, ...p } = r, blob = p.blob ?? (same ? (await req(s('pictures').get(same)) as Kept | undefined)?.blob : undefined); return blob && { ...p, blob } })
export const links = async (a: Area): Promise<Link[]> => (await tx('readonly', s => req(s('links').getAll(range(a))))).map(({ area, ...l }: any) => l)
export const saveLinks = (a: Area, l: Link[]) => tx('readwrite', async s => { l.forEach(x => s('links').put({ area: a, ...x })) })
export const dropLink = (a: Area, item_id: string) => tx('readwrite', async s => { s('links').delete([a, item_id]) })
export const dropPicture = (key: string) => tx('readwrite', async s => { prints = null; const all = await req(s('pictures').getAll()) as Kept[]; for (const p of all) if (p.key === key || p.same === key) s('pictures').delete(p.key) })
/** Removes pictures that no card uses any more, for example after choosing a card and not saving it. */
export const prunePictures = () => tx('readwrite', async s => { const all = await req(s('pictures').getAll()) as Kept[], used = new Set((await req(s('links').getAll())).map((l: any) => l.key)), keep = all.filter(p => used.has(p.key) || Date.now() - p.at < 864e5), held = new Set(keep.flatMap(p => [p.key, p.same ?? ''])); for (const p of all) if (!held.has(p.key)) s('pictures').delete(p.key) })
/** Frees the space of photos you removed. One that another card still shares is kept. */
export const dropPhotos = (a: Area, dead: Set<string>) => tx('readwrite', async s => { const all = await req(s('photos').getAll(range(a))) as Stored[], held = new Set(all.filter(p => !dead.has(p.id)).flatMap(p => [p.id, p.same ?? ''])); for (const p of all) if (!held.has(p.id)) s('photos').delete([a, p.id]) })
