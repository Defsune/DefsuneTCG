// Purchase contracts signed on the phone: your details are filled in, the seller writes theirs, both sign on the screen.
// A signed contract is kept exactly as it was signed. It can be voided with a reason, never changed.
import { useEffect, useRef, useState } from 'react'
import { actAll, isTest, newId, today, useBook } from '../lib/store'
import { saveFile } from '../lib/vault'
import { why } from '../lib/labels'
import { profileGaps, profileOf } from '../lib/accounts'
import { contractPdf } from '../lib/informes'
import { METHODS } from '../lib/payments'
import { Head, Note } from '../ui'
import { Money, Pick, Text } from './fields'
import type { Row } from '../lib/book'

const to = (r: string) => '#view-' + r
const eur = (c: number) => (c / 100).toLocaleString('es-ES', { style: 'currency', currency: 'EUR' })
const cents = (t: string) => { const v = t.trim().replace(',', '.'); if (!/^\d+(\.\d{1,2})?$/.test(v)) return null; return Math.round(+v * 100) }
const dayOf = (d: string) => d.split('-').reverse().join('/')
const CONDITIONS: [string, string][] = [['', 'Sin indicar'], ['Mint', 'Mint'], ['Near Mint', 'Near Mint'], ['Excellent', 'Excellent'], ['Good', 'Good'], ['Light Played', 'Light Played'], ['Played', 'Played'], ['Poor', 'Poor'], ['Graduada', 'Graduada'], ['Precintado', 'Precintado']]
const PAID_BY = ['cash', 'bizum', 'transfer', 'card', 'paypal'].filter(k => METHODS[k])
/** A Spanish DNI or NIE with its control letter, or a foreign passport-like ID of 5 to 20 letters and digits. */
export function idOk(t: string): boolean {
  const v = t.toUpperCase().replace(/[\s.-]/g, ''), m = /^([XYZ]?)(\d{7,8})([A-Z])$/.exec(v)
  if (m) { const n = +(({ X: '0', Y: '1', Z: '2' } as Record<string, string>)[m[1]] ?? '') + m[2]; return 'TRWAGMYFPDXBNJZSQVHLCKE'[+String(n) % 23] === m[3] }
  return /^[A-Z0-9]{5,20}$/.test(v) && !/^\d+[A-Z]?$/.test(v)
}
type Line = { key: string; text: string; condition: string; price: string }
type Ink = number[][][]
const line = (): Line => ({ key: newId(), text: '', condition: '', price: '' })
const number = (b: ReturnType<typeof useBook>['book']) => { const y = +today().slice(0, 4), l = b.all('signed_contracts').filter(x => x.year === y), seq = l.length ? Math.max(...l.map(x => x.seq)) + 1 : 1; return { year: y, seq, number: `CV-${y}-${String(seq).padStart(4, '0')}` } }
async function hand(name: string, b: Blob): Promise<string> { const f = new File([b], name, { type: b.type }); if (navigator.canShare?.({ files: [f] })) try { await navigator.share({ files: [f] }); return 'Shared.' } catch (e) { if ((e as Error).name === 'AbortError') return '' } return await saveFile(name, b) === 'saved' ? 'Saved to Downloads.' : 'The file was not saved.' }
const keep = async (name: string, b: Blob) => await saveFile(name, b) === 'saved' ? 'Saved to Downloads.' : 'The file was not saved.'

/** Draw with a finger. The strokes are kept as points from 0 to 1, so they print at any size. */
export function SignPad({ label, ink, set }: { label: string; ink: Ink; set: (i: Ink) => void }) {
  const c = useRef<HTMLCanvasElement>(null), now = useRef<number[][] | null>(null), all = useRef<Ink>(ink)
  const draw = () => { const e = c.current; if (!e) return; const r = e.getBoundingClientRect(), k = devicePixelRatio || 1; if (e.width !== Math.round(r.width * k)) { e.width = Math.round(r.width * k); e.height = Math.round(r.height * k) } const g = e.getContext('2d')!; g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, r.width, r.height); g.strokeStyle = '#1E3A8A'; g.lineWidth = 2.2; g.lineCap = 'round'; g.lineJoin = 'round'; const done: Ink = all.current ?? [], live = now.current; for (const s of (live ? [...done, live] : done)) { g.beginPath(); s.forEach(([x, y], n) => n ? g.lineTo(x * r.width, y * r.height) : g.moveTo(x * r.width, y * r.height)); if (s.length === 1) g.lineTo(s[0][0] * r.width + .5, s[0][1] * r.height); g.stroke() } }
  useEffect(() => { all.current = ink; draw() }, [ink])
  useEffect(() => { const f = () => draw(); addEventListener('resize', f); return () => removeEventListener('resize', f) }, [])
  const at = (e: React.PointerEvent) => { const r = c.current!.getBoundingClientRect(); return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))].map(v => Math.round(v * 1000) / 1000) }
  return <div className="stack"><div className="row between"><strong>{label}</strong>{ink.length > 0 && <button type="button" className="btn quiet" onClick={() => set([])}>Borrar firma</button>}</div>
    <canvas ref={c} aria-label={label} className="signpad" style={{ width: '100%', aspectRatio: '3 / 1', touchAction: 'none', background: '#FFFFFF', borderRadius: 12, border: '1px solid #64748B' }}
      onPointerDown={e => { c.current!.setPointerCapture(e.pointerId); now.current = [at(e)]; draw() }}
      onPointerMove={e => { if (!now.current) return; now.current.push(at(e)); draw() }}
      onPointerUp={() => { if (now.current) { const s = now.current; now.current = null; set([...(all.current ?? []), s]) } }}
      onPointerCancel={() => { now.current = null; draw() }} />
    <p className="small slate">{ink.length ? 'Firmado.' : 'Firme con el dedo dentro del recuadro.'}</p></div>
}

export function NewContract() {
  const { book } = useBook(), p = profileOf(book), gaps = profileGaps(p), [lines, setLines] = useState<Line[]>([line()]), [s, setS] = useState({ name: '', nif: '', address: '', email: '' }), [place, setPlace] = useState(p.city), [date, setDate] = useState(today()), [method, setMethod] = useState('cash'), [paid, setPaid] = useState(true), [notes, setNotes] = useState(''), [ink, setInk] = useState<{ seller: Ink; buyer: Ink }>({ seller: [], buyer: [] }), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  const total = lines.reduce((a, l) => a + (cents(l.price) ?? 0), 0), used = lines.filter(l => l.text.trim() || l.price.trim()), no = number(book)
  const put = (k: string, v: Partial<Line>) => setLines(ls => ls.map(l => l.key === k ? { ...l, ...v } : l))
  const save = async () => {
    const e = gaps.length ? `Complete your own details first in Tax Settings: ${gaps.join(', ')}.` : !used.length ? 'Añada al menos una carta de la compra.' : used.some(l => !l.text.trim()) ? 'Describa cada carta de la compra.' : used.some(l => cents(l.price) == null) ? 'Escriba el precio de cada carta, por ejemplo 12,50. Use 0 si fue gratis.' : !s.name.trim() ? 'El vendedor debe escribir su nombre y apellidos.' : !idOk(s.nif) ? 'El DNI, NIE o pasaporte del vendedor no es válido. Revise el número y la letra.' : !place.trim() ? 'Escriba el lugar donde se firma.' : !date || date > today() ? 'Choose a date that is not in the future.' : !ink.seller.length ? 'Falta la firma del vendedor.' : !ink.buyer.length ? 'Falta su firma.' : ''
    if (e) return setError(e)
    setBusy(true); const { accountant, confirmed_by, confirmed_on, ...buyer } = p, id = newId()
    const seller = { name: s.name.trim(), nif: s.nif.toUpperCase().replace(/[\s.-]/g, ''), address: s.address.trim(), email: s.email.trim() }
    const r = await actAll([{ operation_type: 'record.create', payload: { table: 'signed_contracts', values: { id, year: no.year, seq: no.seq, number: no.number, issued_on: today(), acquired_on: date, place: place.trim(), record_ref: '', buyer: JSON.stringify(buyer), seller: JSON.stringify(seller), lines: JSON.stringify(used.map(l => ({ text: l.text.trim(), condition: l.condition || 'Sin indicar', price: cents(l.price)! }))), method, pay: paid ? 'paid' : 'pending', notes: notes.trim() || null, signs: JSON.stringify(ink), created_at: new Date().toISOString(), voided_at: null, void_reason: null } } }], `Signed purchase contract ${no.number}`)
    setBusy(false); if (r) return setError(why(r)); location.hash = to('contract-' + id)
  }
  return <><Head back={['contracts', 'Purchase Contracts']} title="New contract" />
    {gaps.length > 0 && <Note tone="warning" title="Your details are missing.">{gaps.join(', ')}. <a href={to('tax-settings')}>Tax Settings</a></Note>}
    <section className="panel stack"><h2>Comprador</h2><p>{p.name || '—'}{p.trade_name ? ` (${p.trade_name})` : ''}<span className="block small slate">NIF {p.nif || '—'}{p.address ? ` · ${p.address}` : ''}{p.city ? `, ${p.city}` : ''}</span></p><p className="small slate">Filled in from your Tax Settings.</p></section>
    <section className="panel stack"><h2>Lo que compro</h2>{lines.map((l, n) => <div key={l.key} className="inset stack"><Text label={`Carta ${n + 1}`} value={l.text} set={v => put(l.key, { text: v })} placeholder="Nombre, set, número, idioma" /><div className="two"><Pick label="Estado" value={l.condition} set={v => put(l.key, { condition: v })} options={CONDITIONS} /><Money label="Precio" value={l.price} set={v => put(l.key, { price: v })} /></div>{lines.length > 1 && <button type="button" className="btn quiet" onClick={() => setLines(ls => ls.filter(x => x.key !== l.key))}>Quitar esta carta</button>}</div>)}
      <button type="button" className="btn" onClick={() => setLines(ls => [...ls, line()])}>Añadir otra carta</button><p className="row between"><strong>Precio total</strong><strong className="num">{eur(total)}</strong></p>
      <div className="two"><Pick label="Forma de pago" value={method} set={setMethod} options={PAID_BY.map(k => [k, METHODS[k][1]] as const)} /><Pick label="¿Pagado ya?" value={paid ? 'yes' : 'no'} set={v => setPaid(v === 'yes')} options={[['yes', 'Sí, pagado al firmar'], ['no', 'No, se paga después']]} /></div></section>
    <section className="panel stack"><h2>Lugar y fecha</h2><div className="two"><Text label="Lugar donde se firma" value={place} set={setPlace} placeholder="Ciudad o evento" /><Text label="Fecha" type="date" max={today()} value={date} set={setDate} /></div><Text label="Otros acuerdos" value={notes} set={setNotes} placeholder="Opcional" /></section>
    <section className="panel stack"><h2>Datos del vendedor</h2><p className="small slate">Para rellenar por la persona que vende.</p><Text label="Nombre y apellidos" value={s.name} set={v => setS({ ...s, name: v })} /><Text label="DNI, NIE o pasaporte" value={s.nif} set={v => setS({ ...s, nif: v })} />{s.nif.trim().length >= 8 && !idOk(s.nif) && <p className="small loss">Revise el número y la letra.</p>}<Text label="Domicilio" value={s.address} set={v => setS({ ...s, address: v })} placeholder="Calle, número, código postal y ciudad (recomendado)" /><Text label="Email" type="email" value={s.email} set={v => setS({ ...s, email: v })} placeholder="Opcional, para enviarle una copia" />
      <p className="small">El vendedor declara que es el propietario de las cartas, que las vende como particular y no como empresario, y que ha leído el contrato.</p><button type="button" className="btn" onClick={() => { const { accountant, confirmed_by, confirmed_on, ...buyer } = p, u = URL.createObjectURL(contractPdf({ number: no.number, issued_on: today(), acquired_on: date, place, record_ref: '', buyer: JSON.stringify(buyer), seller: JSON.stringify({ name: s.name, nif: s.nif, address: s.address }), lines: JSON.stringify(used.map(l => ({ text: l.text, condition: l.condition || 'Sin indicar', price: cents(l.price) ?? 0 }))), method, pay: paid ? 'paid' : 'pending', notes: notes.trim() || null } as Row)); open(u, '_blank'); setTimeout(() => URL.revokeObjectURL(u), 60000) }}>Leer el contrato completo</button><SignPad label="Firma del vendedor" ink={ink.seller} set={v => setInk(i => ({ ...i, seller: v }))} /></section>
    <section className="panel stack"><h2>Su firma</h2><SignPad label="Firma del comprador" ink={ink.buyer} set={v => setInk(i => ({ ...i, buyer: v }))} /></section>
    <section className="panel stack">{error && <Note tone="loss" title="Not saved yet.">{error}</Note>}<button type="button" className="btn primary wide" disabled={busy} onClick={() => void save()}>Save signed contract {no.number}</button><p className="small slate">Once saved, it cannot be changed. You can void it with a reason and sign a new one.{isTest() ? ' This is a test. It changes only the test data.' : ''}</p></section></>
}

export function ContractPage({ id }: { id: string }) {
  const { book } = useBook(), a = book.get('signed_contracts', id), [msg, setMsg] = useState(''), [ask, setAsk] = useState(false), [reason, setReason] = useState(''), [error, setError] = useState('')
  if (!a) return <><Head back={['contracts', 'Purchase Contracts']} title="Contract not found" /></>
  const s = JSON.parse(a.seller), lines = JSON.parse(a.lines) as { text: string; price: number }[], file = `${a.number}_contrato_compraventa.pdf`
  const cancel = async () => { if (!reason.trim()) return setError('Write a short reason.'); const e = await actAll([{ operation_type: 'record.edit', payload: { table: 'signed_contracts', key: id, base: { voided_at: null, void_reason: null }, changes: { voided_at: new Date().toISOString(), void_reason: reason.trim() } } }], `Contract void: ${a.number}`); if (e) setError(why(e)); else setAsk(false) }
  return <><Head back={['contracts', 'Purchase Contracts']} title={a.number} />
    {a.voided_at && <Note tone="warning" title="This contract is void.">{a.void_reason}</Note>}
    <section className="panel stack"><p><strong>{s.name}</strong><span className="block small slate">{s.nif} · {dayOf(a.acquired_on)} · {a.place}</span></p><ul className="small">{lines.map((l, n) => <li key={n}>{l.text}: {eur(l.price)}</li>)}</ul><p className="row between"><strong>Total</strong><strong className="num">{eur(lines.reduce((x, l) => x + l.price, 0))}</strong></p><p className="small slate">Signed by both on the phone. {METHODS[a.method]?.[0] ?? ''}{a.pay === 'paid' ? ', paid' : ', to be paid'}.</p></section>
    <section className="panel stack"><div className="row pair"><button type="button" className="btn primary" onClick={async () => setMsg(await hand(file, contractPdf(a)))}>Share PDF</button><button type="button" className="btn" onClick={async () => setMsg(await keep(file, contractPdf(a)))}>Save PDF</button></div>{msg && <p className="small muted" role="status">{msg}</p>}<p className="small slate">Share it to send the seller a copy. To count the cards in your stock, add them as a purchase: <a href={to('purchase-new')}>New purchase</a>.</p>
      {!a.voided_at && (ask ? <><Text label="Why is it void?" value={reason} set={setReason} /><div className="row pair"><button type="button" className="btn" onClick={() => void cancel()}>Void {a.number}</button><button type="button" className="btn quiet" onClick={() => setAsk(false)}>Keep it</button></div></> : <button type="button" className="btn quiet" onClick={() => setAsk(true)}>Void this contract</button>)}{error && <Note tone="loss" title="Not done.">{error}</Note>}</section></>
}

export function Contracts() {
  const { book } = useBook(), all = (book.all('signed_contracts') as Row[]).slice().sort((x, y) => (y.created_at as string).localeCompare(x.created_at))
  return <><Head title="Purchase Contracts"><a className="btn primary" href={to('contracts-new')}>New contract</a></Head>
    <section className="panel stack"><p className="muted">A purchase contract for a private seller, in Spanish. Your details are already in. The seller writes their name and ID, and both of you sign on the screen.</p><a className="btn primary wide" href={to('contracts-new')}>New contract</a></section>
    <section className="panel stack"><h2>Signed contracts</h2>{all.length ? all.map(a => { const s = JSON.parse(a.seller); return <a key={a.id} className="item row between" href={to('contract-' + a.id)}><span><strong>{a.number}</strong><span className="block small slate">{s.name} · {dayOf(a.acquired_on)}{a.voided_at ? ' · void' : ''}</span></span><span className="num">{eur((JSON.parse(a.lines) as { price: number }[]).reduce((x, l) => x + l.price, 0))}</span></a> }) : <p className="muted">None yet.</p>}</section></>
}
