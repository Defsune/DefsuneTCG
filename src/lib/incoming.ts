// Files waiting to be imported. They are kept on this phone until they are used or removed, so closing the app loses nothing.
import { useEffect, useState } from 'react'
import { getMeta, setMeta, sha256 } from './device'
import { readFile, type Opened } from './read'
import { isHeader } from './smart'
import { currentSpace } from './store'
import { unzip } from './zip'
import { isLocked } from './zip'
import { guessKind, isBlank, type AnyKind } from './moving'
export type Part = { where: string; rows: number; guess: AnyKind; into?: AnyKind }
export type Waiting = { id: string; name: string; zip?: string; kind: 'data' | 'image' | 'doc' | 'backup' | 'bad'; size: number; type: string; hash?: string; format?: string; parts?: Part[]; why?: string; to?: string; sure?: boolean; ok?: boolean; role?: string }
const at = () => 'incoming_' + currentSpace(), blobAt = (id: string) => 'incoming_f_' + id, tell = () => dispatchEvent(new Event('incoming'))
let now: { k: string; l: Waiting[] } | undefined
export async function waiting(): Promise<Waiting[]> { if (now?.k !== at()) now = { k: at(), l: (await getMeta<Waiting[]>(at()).catch(() => undefined)) ?? [] }; return now.l }
async function put(l: Waiting[]) { now = { k: at(), l }; await setMeta(at(), l.length ? l : undefined); tell() }
export const fileOf = async (w: Waiting) => { const b = await getMeta<Blob>(blobAt(w.id)); return b && new File([b], w.name, { type: w.type }) }
export const update = async (id: string, v: Partial<Waiting>) => put((await waiting()).map(w => w.id === id ? { ...w, ...v } : w))
export const updateAll = async (f: (w: Waiting) => Waiting) => put((await waiting()).map(f))
export async function drop(ids: string[]) { const gone = new Set(ids); await put((await waiting()).filter(w => !gone.has(w.id))); for (const id of ids) await setMeta(blobAt(id), undefined) }
export function useIncoming() { const [l, set] = useState<Waiting[]>(now?.k === at() ? now.l : []); useEffect(() => { const f = () => void waiting().then(set); f(); addEventListener('incoming', f); return () => removeEventListener('incoming', f) }, []); return l }

const IMAGE = /\.(jpe?g|png|webp|gif|bmp|heic|heif|avif)$/i, DATA = /\.(xlsx|csv|tsv|json|txt|docx)$/i, TYPES: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', bmp: 'image/bmp', avif: 'image/avif', heic: 'image/heic', heif: 'image/heif', pdf: 'application/pdf' }
/** An Excel file or a JSON file can hold different things in each sheet, so each one gets its own destination. */
export const partsOf = (o: Opened, name: string): Part[] => { const apart = ['Excel', 'JSON'].includes(o.format) && new Set(o.blocks.map(b => b.where)).size > 1, l = apart ? [...new Set(o.blocks.map(b => b.where))] : ['']; return l.map(where => { const bs = o.blocks.filter(b => !where || b.where === where); return { where, rows: bs.reduce((a, b) => a + (b.grid ? Math.max(0, b.grid.filter(r => !isBlank(r)).length - 1) : (b.lines ?? []).filter(x => x.trim()).length), 0), guess: guessKind(bs, where || name) } }).filter(p => p.rows > 0) }
const LIMIT = 600e6
/** Looks at each file, says what it is, and keeps it. Nothing is imported here. */
export async function receive(files: File[], step: (text: string) => void = () => {}): Promise<{ added: number; again: number }> {
  const have = new Set((await waiting()).map(w => w.hash).filter(Boolean)); let added = 0, again = 0, list: Waiting[] = []; const flush = async () => { if (list.length) await put([...await waiting(), ...list]); list = [] }
  const one = async (f: File, zip?: string) => {
    const id = crypto.randomUUID(), base = { id, name: f.name, zip, size: f.size, type: f.type || TYPES[f.name.split('.').pop()!.toLowerCase()] || 'application/octet-stream' }, keep = async (w: Waiting) => { if (w.hash && have.has(w.hash)) { again++; return } if (w.hash) have.add(w.hash); await setMeta(blobAt(id), w.kind === 'bad' ? undefined : new Blob([f], { type: base.type })); list.push(w); added++; if (list.length >= 20) await flush() }
    if (IMAGE.test(f.name) || (!DATA.test(f.name) && f.type.startsWith('image/'))) return keep({ ...base, kind: 'image', hash: await sha256(await f.arrayBuffer()) })
    if (await isLocked(f)) return keep({ ...base, kind: 'backup' })
    if (/\.pdf$/i.test(f.name) && (zip || /factura|invoice|recibo|receipt|ticket|contrato|justificante|documento/i.test(f.name))) return keep({ ...base, kind: 'doc', hash: await sha256(await f.arrayBuffer()) })
    const head = new Uint8Array(await f.slice(0, 4).arrayBuffer()); if (head[0] === 0x50 && head[1] === 0x4b) { let z; try { z = await unzip(f) } catch { return keep({ ...base, kind: 'bad', why: 'NOT_READABLE' }) }
      if (z.has('backup.json')) return keep({ ...base, kind: 'backup' })
      if (!z.has('xl/workbook.xml') && !z.has('word/document.xml')) { const names = z.names().filter(n => !n.endsWith('/') && !/(^|\/)(__MACOSX|\.)/.test(n)); if (names.reduce((a, n) => a + z.sizeOf(n), 0) > LIMIT) return keep({ ...base, kind: 'bad', why: 'ZIP_TOO_LARGE' }); if (zip) return keep({ ...base, kind: 'bad', why: 'ZIP_IN_ZIP' })
        for (const [i, n] of names.entries()) { step(`Opening ${f.name}, file ${i + 1} of ${names.length}`); let b: ArrayBuffer | undefined; try { b = await z.get(n) } catch { /* below */ } const leaf = n.split('/').pop()!; if (!b) { list.push({ ...base, id: crypto.randomUUID(), name: n, zip: f.name, kind: 'bad', why: 'NOT_READABLE' }); continue } await one(new File([b], n, { type: TYPES[leaf.split('.').pop()!.toLowerCase()] ?? '' }), f.name) } return } }
    try { const o = await readFile(f, isHeader), parts = partsOf(o, f.name); if (!parts.length) throw new Error('NOTHING'); if (/\.[a-z0-9]{1,5}$/i.test(f.name) && !/\.(xlsx|xlsm|csv|tsv|tab|json|txt|md|docx|pdf)$/i.test(f.name)) throw new Error('NOT_SUPPORTED'); await keep({ ...base, kind: 'data', hash: o.hash, format: o.format, parts }) } catch (e) { const m = (e as Error).message, pdf = /\.pdf$/i.test(f.name); await keep(m === 'IS_BACKUP' ? { ...base, kind: 'backup' } : pdf && ['PDF_SCANNED', 'PDF_READER', 'NOTHING', 'PDF_LOCKED'].includes(m) ? { ...base, kind: 'doc', hash: await sha256(await f.arrayBuffer()), why: m } : { ...base, kind: 'bad', why: m }) }
  }
  for (const [i, f] of files.entries()) { step(files.length > 1 ? `Reading file ${i + 1} of ${files.length}` : `Reading ${f.name}`); await new Promise(r => setTimeout(r)); try { await one(f) } catch (e) { if ((e as Error).name === 'QuotaExceededError') { await flush(); throw new Error('PHONE_FULL') } throw e } } await flush(); return { added, again }
}
// what the next screen should open
export let handoff: { file: File; into?: AnyKind; where?: string; id: string } | null = null
export const hand = (h: typeof handoff) => { handoff = h }
export const takeHand = () => { const h = handoff; handoff = null; return h }
