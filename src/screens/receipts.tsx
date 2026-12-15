// Receipts: a photo, a screenshot or a PDF. Attached while entering a purchase, or added to it later.
import { useEffect, useRef, useState } from 'react'
import * as device from '../lib/device'
import { actAll, canKeep, currentSpace, newId, onSpace, useBook } from '../lib/store'
import { saveFile } from '../lib/vault'
import { why } from '../lib/labels'
import { Icon, Note } from '../ui'
import { PhotoButtons, Zoom } from './camera'

const DOC = 'M6 3h9l4 4v14H6zM14 3v5h5M9 13h6M9 17h6', key = () => `receipts-${currentSpace()}`
export const receiptOp = (p: device.Photo, transaction_id: string) => ({ operation_type: 'record.create', payload: { table: 'receipts', values: { id: p.id, transaction_id, sha256: p.sha256, mime_type: p.type ?? 'image/jpeg', name: p.name || null, width: p.width, height: p.height, size_bytes: p.blob.size, deleted_at: null } } })
/** Receipts of a purchase that is not confirmed yet. They wait on the phone too, so closing the app does not lose them. */
let waiting: device.Photo[] | null = null; const ls = new Set<() => void>(), tell = () => ls.forEach(f => f())
onSpace(() => { waiting = null; tell() })
export const setWaiting = (l: device.Photo[]) => { waiting = l; void device.setMeta(key(), l.length ? l : undefined).catch(() => {}); tell() }
export function useWaiting() { const [, set] = useState(0); useEffect(() => { const f = () => set(n => n + 1); ls.add(f); if (!waiting) void device.getMeta<device.Photo[]>(key()).then(l => { waiting ??= l ?? []; tell() }).catch(() => {}); return () => { ls.delete(f) } }, []); return waiting ?? [] }

const url = (b: Blob) => { const [u, set] = useState(''); useEffect(() => { const x = URL.createObjectURL(b); set(x); return () => URL.revokeObjectURL(x) }, [b]); return u }
function One({ p, remove }: { p: device.Photo; remove: () => void }) {
  const u = url(p.blob), pdf = p.type === 'application/pdf', [ask, setAsk] = useState(false), [msg, setMsg] = useState('')
  return <div className="receipt">{pdf ? <button type="button" className="pdf" onClick={async () => { const r = await saveFile((p.name || 'receipt.pdf').replace(/[^\w. ()-]/g, '_'), p.blob); setMsg(r === 'saved' ? 'Saved to Downloads' : 'Not saved') }}><Icon d={DOC} size={30} /><span className="clip">{p.name || 'PDF'}</span><span className="small accent">{msg || 'Save and open'}</span></button> : u && <Zoom src={u} alt="Receipt" />}
    {ask ? <div className="row pair"><button type="button" className="btn danger" onClick={remove}>Remove</button><button type="button" className="btn" onClick={() => setAsk(false)}>Keep</button></div> : <button type="button" className="btn quiet" onClick={() => setAsk(true)}>Remove receipt</button>}</div>
}
function Add({ take }: { take: (p: device.Photo) => void }) {
  const input = useRef<HTMLInputElement>(null), [error, setError] = useState('')
  const pdf = async (f: File) => { setError(''); try { take(await device.makeReceipt(f, f.name)) } catch (e) { setError((e as Error).message === 'PDF_TOO_LARGE' ? 'This PDF is larger than 10 MB. Take a photo of the receipt instead.' : 'This file could not be read as a PDF.') } }
  return <><PhotoButtons take={p => take({ ...p, type: 'image/jpeg', name: '' })} /><button type="button" className="btn wide" onClick={() => input.current?.click()}><Icon d={DOC} size={18} />Attach PDF</button><input ref={input} type="file" accept="application/pdf" hidden aria-label="PDF receipt" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void pdf(f) }} />{error && <Note tone="loss" title="Not attached.">{error}</Note>}</>
}
export function DraftReceipts() { const l = useWaiting(); return <section className="panel stack"><h2>Receipt{l.length > 0 && ` (${l.length})`}</h2>{l.length > 0 && <div className="receipts">{l.map(p => <One key={p.id} p={p} remove={() => setWaiting(l.filter(x => x.id !== p.id))} />)}</div>}{canKeep() ? <Add take={p => { if (!l.some(x => x.sha256 === p.sha256)) setWaiting([...l, p]) }} /> : <p className="muted">Receipts need browser storage.</p>}<p className="small slate">Optional. A photo, a screenshot or a PDF. You can also add it later.</p></section> }
export function Receipts({ id }: { id: string }) {
  const { book, version } = useBook(), [l, setL] = useState<device.Photo[]>([]), [msg, setMsg] = useState('')
  useEffect(() => { let off = false; const live = new Set(book.by('receipts', 'transaction_id', id).filter(r => !r.deleted_at).map(r => r.id)); void device.photos(currentSpace()).then(a => { if (!off) setL(a.filter(p => live.has(p.id))) }).catch(() => {}); return () => { off = true } }, [version, id])
  const add = async (p: device.Photo) => { if (l.some(x => x.sha256 === p.sha256)) return setMsg('This receipt is already attached.'); const f = { ...p, id: newId(), item_id: id }, e = await actAll([receiptOp(f, id)], 'Receipt added', f); setMsg(e ? why(e) : '') }
  const remove = async (k: string) => { const e = await actAll([{ operation_type: 'record.edit', payload: { table: 'receipts', key: k, base: { deleted_at: null }, changes: { deleted_at: new Date().toISOString() } } }], 'Receipt removed'); setMsg(e ? why(e) : '') }
  return <section className="panel stack"><h2>Receipts{l.length > 0 && ` (${l.length})`}</h2>{l.length > 0 && <div className="receipts">{l.map(p => <One key={p.id} p={p} remove={() => void remove(p.id)} />)}</div>}{canKeep() && <Add take={p => void add(p)} />}{msg && <Note tone="loss" title="Not saved.">{msg}</Note>}</section>
}
