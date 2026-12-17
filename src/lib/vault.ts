// Backups made and opened on the phone. ZIP = everything with photos and spreadsheets. JSON = everything except the photos.
import { CONTACT_COLS, contactRows } from './people'
import { ahead, unzip, zip, type Part, type Unzipped } from './zip'
import { Book } from './book'
import * as device from './device'
import { sales } from './sales'
import { MARKETS, itemsOf, listings } from './listings'
import { GAME, gameOf } from './labels'
import { PAYMENT, purchases } from './purchases'
import { STAGE, companyOf, investment, submissions } from './grading'
import type { Item } from '../screens/parts'
import { allChanges, currentSpace, reloadSpace, replay } from './store'

type File1 = { app: 'DEFSUNETCG'; format: 2; created_at: string; area: device.Space; change_count: number; changes_sha256: string; figures: Record<string, unknown>; photos: { id: string; item_id: string; sha256: string; width: number; height: number; file: string; type?: string; name?: string }[]; changes: device.Change[]; pictures?: { key: string; sha256: string; type: string; width: number; height: number; file: string }[]; links?: device.Link[] }
export type Opened = { data: File1; book: Book; photos: device.Photo[]; pictures: device.Picture[]; missing: number }
const stamp = () => { const d = new Date(), p = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}` }
/** Every file that belongs to a record: card photos and receipts. */
const files = (b: Book) => [...b.all('photos'), ...b.all('receipts')].filter(p => !p.deleted_at)
async function describe(list: device.Change[], pics: device.Photo[]): Promise<File1> {
  const b = replay(list, new Book()), used = new Set(files(b).map(p => p.id))
  return { app: 'DEFSUNETCG', format: 2, created_at: new Date().toISOString(), area: 'real', change_count: list.length, changes_sha256: await device.sha256(JSON.stringify(list)), figures: b.figures(), photos: pics.filter(p => used.has(p.id)).map(({ id, item_id, sha256, width, height, type, name }) => ({ id, item_id, sha256, width, height, file: `photos/${sha256}.${type === 'application/pdf' ? 'pdf' : 'jpg'}`, ...(type ? { type, name } : {}) })), changes: list }
}
const cell = (v: unknown) => { let s = v == null ? '' : String(v); if (typeof v === 'string' && /^[=+\-@\t]/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }
export const csv = (head: string[], rows: unknown[][]) => '﻿' + [head, ...rows].map(r => r.map(cell).join(',')).join('\r\n'), money = (c: number | null | undefined) => c == null ? '' : (c / 100).toFixed(2)
const printing = (b: Book, id: string) => { const c = b.get('cards', b.get('card_versions', b.get('card_copies', id)?.card_version_id)?.card_id); return [c?.variant ?? '', c?.print_code === 'none' ? '' : c?.print_code ?? '', c?.card_type ?? ''] }
const gameName = (b: Book, id: string) => { const v = b.get('card_versions', b.get('card_copies', id)?.card_version_id); return GAME[gameOf(v ? b.get('cards', v.card_id) : b.get('sealed_products', b.get('sealed_units', id)?.sealed_product_id))] }
function sheets(b: Book) {
  const name = (id: string) => { const copy = b.get('card_copies', id), v = copy && b.get('card_versions', copy.card_version_id), c = v ? b.get('cards', v.card_id) : b.get('sealed_products', b.get('sealed_units', id)?.sealed_product_id), s = b.get('card_sets', c?.set_id); return [c?.name, s?.name, c?.collector_number, (v ?? c)?.language_code, copy?.grading_company_code ? `${copy.grading_company_code} ${copy.grade}` : copy?.condition_code] }
  return { invoices_of_another_program: csv(['Issued or received', 'Number', 'Date', 'Name', 'NIF', 'Amount without VAT EUR', 'VAT EUR', 'Total EUR', 'Belongs to', 'Notes'], b.all('outside_invoices').filter(x => !x.deleted_at).map(x => [x.way, x.number, x.date, x.name, x.nif, money(x.base_cents), money(x.vat_cents), money(x.total_cents), x.ref, x.note])), customers_and_suppliers: csv(CONTACT_COLS, contactRows(b, 'all')), bulk_and_pcg_stock: csv(['Module', 'Product', 'Units', 'Units at arrival', 'Status', 'Acquired', 'Cost EUR', 'Original currency', 'Original price each', 'Exchange rate'], b.all('counted_units').filter(u => !u.merged).map(u => { const i = b.get('inventory_items', u.item_id)!, p = b.get('sealed_products', u.product_id)!; return [p.counted === 'pcg' ? 'PCG Graded Stock' : 'Bulk Cards', p.name, u.units, u.units_in, i.status, i.acquired_on, i.cost_is_known ? money(i.total_cost_cents) : 'unknown', u.origin_currency, money(u.origin_unit_minor), u.origin_rate] })),
    inventory: csv(['Inventory ID', 'Game', 'Name', 'Expansion', 'Number', 'Language', 'Condition', 'Status', 'Acquired', 'Total cost EUR', 'Last value EUR', 'Notes', 'Version', 'Printing', 'Card type'], b.all('inventory_items').filter(i => i.item_kind !== 'counted').map(i => [i.id, gameName(b, i.id), ...name(i.id), i.status, i.acquired_on, i.cost_is_known ? money(i.total_cost_cents) : 'unknown', money(b.value(i.id)?.eur_cents), i.notes, ...printing(b, i.id)])),
    transactions: csv(['Date', 'Type', 'Direction', 'Item', 'Expansion', 'Number', 'Amount EUR', 'Item cost EUR', 'Person', 'Notes'], b.all('transaction_lines').map(l => { const t = b.get('transactions', l.transaction_id)!, n = name(l.item_id); return [t.occurred_on, t.kind, l.direction, n[0], n[1], n[2], money(l.amount_cents), money(l.item_cost_cents), t.counterparty, t.notes] })),
    purchases: csv(['Number', 'Date', 'Seller', 'Source', 'Payment', 'Items', 'Subtotal EUR', 'Discount EUR', 'Shipping EUR', 'Expenses EUR', 'Corrections EUR', 'Total EUR', 'Reversed'], purchases(b).map(p => [p.no, p.date, p.person, p.source, PAYMENT[p.payment], p.count, money(p.subtotal), money(p.discount), money(p.shipping), money(p.expenses), money(p.corrected), money(p.total), p.reversed ? 'yes' : ''])),
    sales: csv(['Number', 'Date', 'Buyer', 'Order', 'Place', 'Items', 'Discounts EUR', 'Gross revenue EUR', 'Shipping charged EUR', 'Shipping paid EUR', 'Platform fees EUR', 'Other expenses EUR', 'Net revenue EUR', 'Acquisition cost EUR', 'Net profit EUR', 'ROI %', 'Reversed'], sales(b).map(s => [s.no, s.date, s.buyer, s.ref, s.source, s.names.join(', '), money(s.discount), money(s.gross), money(s.charged), money(s.shipping), money(s.fees), money(s.other), money(s.net), s.known ? money(s.cost) : 'unknown', money(s.profit), s.roi ?? '', s.reversed ? 'yes' : ''])),
    imports: csv(['Date', 'File or text', 'Into', 'Created', 'Updated', 'Skipped', 'Saved as drafts', 'Not ready', 'Status'], b.all('imports').map(i => [i.at.slice(0, 10), i.name, i.destination, i.created, i.updated, i.skipped, i.drafts, i.failed ?? '', i.status])),
    listings: csv(['Marketplace', 'Status', 'Card', 'Title', 'Asking price EUR', 'Published', 'Link'], listings(b).map(l => [MARKETS[l.marketplace].name, l.status, itemsOf(l).map(x => name(x)[0]).join(' + '), l.title, money(l.price_cents), l.published_at?.slice(0, 10), l.url])),
    graded_cards: csv(['Name', 'Expansion', 'Number', 'Language', 'Company', 'Grade', 'Certificate', 'Grading date', 'Status', 'Original purchase EUR', 'Grading fee EUR', 'Shipping EUR', 'Insurance EUR', 'Additional EUR', 'Total grading EUR', 'Total investment EUR', 'Last value EUR', 'Personal valuation EUR', 'Notes'], b.all('card_copies').filter(c => c.grading_company_code && b.get('inventory_items', c.item_id)?.status !== 'voided').map(c => { const i = b.get('inventory_items', c.item_id)!, v = investment(b, { id: i.id, cost: i.total_cost_cents, costKnown: i.cost_is_known } as Item); return [...name(c.item_id).slice(0, 4), c.grading_company_code === 'Other' ? c.grading_company_name : c.grading_company_code, c.grade, c.certificate_number, c.graded_on, i.status, v.known ? money(v.original) : 'unknown', money(v.parts.fee + v.parts.extra), money(v.parts.shipping), money(v.parts.insurance), money(v.parts.other), money(v.grading), v.known ? money(v.total) : 'unknown', money(b.value(i.id)?.eur_cents), money(i.personal_value_cents), i.notes] })),
    grading_submissions: csv(['Submission', 'Company', 'Date', 'Service', 'Status', 'Tracking', 'Card', 'Expected grade', 'Final grade', 'Certificate', 'Declared EUR', 'Fee EUR', 'Individual EUR', 'Shipping EUR', 'Insurance EUR', 'Additional EUR', 'Notes'], submissions(b).flatMap(s => b.entries(s.id).map(e => [s.name, companyOf(s), s.submitted_on, s.service_level, STAGE[s.status], s.tracking_number, name(e.item_id)[0], e.expected_grade, e.final_grade, e.certificate_number, money(e.declared_cents), money(e.fee_cents), money(e.extra_cents), money(e.shipping_cents), money(e.insurance_cents), money(e.other_cents), e.notes]))),
    expenses: csv(['Date', 'Type', 'Description', 'Amount EUR', 'Card'], b.all('additional_expenses').map(e => [e.incurred_on, e.category_code, e.description, money(e.amount_cents), e.item_id ? name(e.item_id)[0] : ''])) }
}
const HOW = `DEFSUNETCG backup

To restore: open DEFSUNETCG, go to More > Backups > Restore, and choose this ZIP file. Do not unzip or edit it first.

backup.json    your complete records
photos/        your own photos, receipts, invoices and signed documents
card-images/   the official picture of each card
spreadsheets/  readable copies for a spreadsheet app. They are not used when restoring.
`
/** Tells the screen how far a long step is. */
type Step = (done: number, of: number) => void
export async function makeBackup(kind: 'zip' | 'json', step: Step = () => {}): Promise<{ name: string; data: Blob; items: number; photos: number; pictures: number }> {
  if (currentSpace() !== 'real') throw new Error('TEST_DATA')
  const list = [...allChanges()], pics = await device.photos('real'), d = await describe(list, pics), b = replay(list, new Book()), items = b.all('inventory_items').length
  if (kind === 'json') return { name: `defsunetcg-backup-${stamp()}.json`, data: new Blob([JSON.stringify({ ...d, photos: [] })], { type: 'application/json' }), items, photos: 0, pictures: 0 }
  const real = new Set(b.all('inventory_items').map(i => i.id)), ties = (await device.links('real')).filter(l => real.has(l.item_id)), wanted = new Set(ties.map(l => l.key)), art = (await device.pictures()).filter(p => wanted.has(p.key)), there = new Set(art.map(p => p.key))
  d.links = ties.filter(l => there.has(l.key)); d.pictures = art.map(({ key, sha256, type, width, height }) => ({ key, sha256, type, width, height, file: `card-images/${sha256}.${type.split('/')[1] ?? 'webp'}` }))
  const parts = new Map<string, Part['data']>([['backup.json', JSON.stringify(d)], ['HOW TO RESTORE.txt', HOW], ...Object.entries(sheets(b)).map(([k, v]) => [`spreadsheets/${k}.csv`, v] as [string, string])])
  const by = new Map(pics.map(p => [p.id, p])); for (const p of d.photos) if (!parts.has(p.file)) parts.set(p.file, by.get(p.id)!.blob)
  for (const [n, p] of d.pictures.entries()) if (!parts.has(p.file)) parts.set(p.file, art[n].blob)
  return { name: `defsunetcg-backup-${stamp()}.zip`, data: await zip([...parts].map(([name, data]) => ({ name, data })), n => step(n, parts.size)), items, photos: d.photos.length, pictures: d.pictures.length }
}
/** When the app itself cannot open: hands over the records exactly as they are stored. A normal backup when that still works. */
export async function rescue(): Promise<{ records: number; lost: number; whole: boolean } | null> {
  const { list, lost } = await device.salvage('real'); if (!list.length) return lost ? { records: 0, lost, whole: false } : null
  let body: object, whole = !lost; try { if (lost) throw 0; body = { ...await describe(list, []), photos: [] } } catch { whole = false; body = { app: 'DEFSUNETCG', rescue: 1, created_at: new Date().toISOString(), change_count: list.length, lost, changes_sha256: await device.sha256(JSON.stringify(list)), changes: list } }
  const r = await saveFile(`defsunetcg-${whole ? 'backup' : 'rescue'}-${stamp()}.json`, new Blob([JSON.stringify(body)], { type: 'application/json' })); if (r !== 'saved') throw new Error('NOT_SAVED'); return { records: list.length, lost, whole }
}
/** Reads a finished backup again and compares everything in it: the records, their figures and every photo and document. */
export async function verifyBackup(file: Blob, step: Step = () => {}): Promise<{ ok: boolean; files: number }> {
  try {
    const zipped = (await file.slice(0, 2).text()) === 'PK', z = zipped ? await unzip(file) : null, d: File1 = JSON.parse(z ? new TextDecoder().decode((await z.get('backup.json'))!) : await file.text()); if (d.changes.length !== d.change_count || await device.sha256(JSON.stringify(d.changes)) !== d.changes_sha256) return { ok: false, files: 0 }
    const b = replay(d.changes, new Book()); if (JSON.stringify(Object.entries(b.figures())) !== JSON.stringify(Object.entries(d.figures))) return { ok: false, files: 0 }; if (!z) return { ok: true, files: 0 }
    const all = [...d.photos, ...d.pictures ?? []]; for await (const [p, sha, n] of ahead(all, async p => { const f = await z.get(p.file); return f ? device.sha256(f) : '' })) { if (sha !== p.sha256) return { ok: false, files: 0 }; step(n + 1, all.length) }
    return { ok: files(b).length === d.photos.length, files: d.photos.length }
  } catch { return { ok: false, files: 0 } }
}
/** Checks a file completely before anything changes. */
export async function readBackup(file: Blob, step: Step = () => {}): Promise<Opened> {
  const head = new Uint8Array(await file.slice(0, 2).arrayBuffer()), zipped = head[0] === 0x50 && head[1] === 0x4b; let z: Unzipped | null = null, text: string
  try { if (zipped) { z = await unzip(file); text = new TextDecoder().decode((await z.get('backup.json'))!) } else text = await file.text() } catch { throw new Error('NOT_A_BACKUP') }
  let d: File1; try { d = JSON.parse(text) } catch { throw new Error('NOT_A_BACKUP') }
  if (d?.app !== 'DEFSUNETCG' || !Array.isArray(d.changes)) throw new Error('NOT_A_BACKUP')
  if (d.format !== 2) throw new Error('NEWER_BACKUP')
  if (d.changes.length !== d.change_count || await device.sha256(JSON.stringify(d.changes)) !== d.changes_sha256) throw new Error('DAMAGED_BACKUP')
  let book: Book; try { book = replay(d.changes, new Book()) } catch { throw new Error('DAMAGED_BACKUP') }
  if (JSON.stringify(Object.entries(book.figures())) !== JSON.stringify(Object.entries(d.figures))) throw new Error('DAMAGED_BACKUP')
  const photos: device.Photo[] = [], total = z ? d.photos.length + (d.pictures?.length ?? 0) : 0; let seen = 0; const load = async (name: string) => { try { const f = await z?.get(name); if (f) { step(++seen, total); return f } } catch { /* below */ } throw new Error('DAMAGED_BACKUP') }
  for await (const [, made] of ahead(d.photos, async p => { const raw = await load(p.file); if (await device.sha256(raw) !== p.sha256) throw new Error('DAMAGED_BACKUP'); const pdf = p.type === 'application/pdf', blob = new Blob([raw], { type: p.type ?? 'image/jpeg' }), thumb = pdf ? (await device.makeReceipt(blob)).thumb : await device.makeThumb(blob); return { thumb, id: p.id, item_id: p.item_id, sha256: p.sha256, width: p.width, height: p.height, blob, ...(p.type ? { type: p.type, name: p.name } : {}) } })) photos.push(made)
  const pictures: device.Picture[] = []; if (z) for (const p of d.pictures ?? []) { const raw = await load(p.file); if (await device.sha256(raw) !== p.sha256) throw new Error('DAMAGED_BACKUP'); const blob = new Blob([raw], { type: p.type }); pictures.push({ ...(await device.makePicture(p.key, blob)), sha256: p.sha256, blob }) }
  return { data: d, book, photos, pictures, missing: files(book).length - photos.length }
}
/** Replaces the collection on this phone. Until the next restore, the old one can be brought back. */
export async function restore(o: Opened) {
  const keep = await device.photos('real'), have = new Set(o.photos.map(p => p.id)), want = new Set(files(o.book).map(p => p.id)), extra = keep.filter(p => want.has(p.id) && !have.has(p.id))   // a JSON backup reuses photos still on this phone
  await device.replace('real', o.data.changes, [...o.photos, ...extra], { undo_at: Date.now(), copy_run: crypto.randomUUID(), changes_at_backup: undefined, last_backup: undefined }, o.data.links ? { pictures: o.pictures, links: o.data.links } : undefined); await reloadSpace()
}
export async function undoRestore() { const [c, p] = [await device.changes('previous'), await device.photos('previous')], l = await device.links('previous'); await device.replace('real', c, p, { undo_at: undefined, copy_run: crypto.randomUUID() }, { pictures: [], links: l }); await reloadSpace() }

/** Reads every saved image back from this phone and compares it with its fingerprint. */
export async function checkImages() {
  const b = replay(allChanges(), new Book()), pics = new Map((await device.photos('real')).map(p => [p.id, p])), art = new Map((await device.pictures()).map(p => [p.key, p])), ties = new Map((await device.links('real')).map(l => [l.item_id, l.key]))
  const good = async (p?: { blob: Blob; sha256: string }) => { try { return !!p && await device.sha256(await p.blob.arrayBuffer()) === p.sha256 } catch { return false } }
  let photos = 0, badPhotos = 0, cards = 0, withPicture = 0, bad = 0; const fine = new Map<string, boolean>(); for (const r of files(b)) { photos++; if (!await good(pics.get(r.id))) badPhotos++ }
  for (const i of b.all('inventory_items')) if (i.item_kind === 'card' && i.status !== 'voided') { cards++; const k = ties.get(i.id); if (!k) continue; if (!fine.has(k)) fine.set(k, await good(art.get(k))); fine.get(k) ? withPicture++ : bad++ }
  return { photos, badPhotos, cards, withPicture, bad }
}

/** Hands a file to the phone. Returns what happened, so the screen never claims more than it knows. */
export async function saveFile(name: string, data: Blob | string): Promise<'saved' | 'declined' | 'browser' | 'unavailable'> {
  const c = (window as any).claude
  if (c?.use) {
    const d = await Promise.race([c.use('downloads'), new Promise(r => setTimeout(() => r(null), 15000))]).catch(() => null) as any
    if (!d) return 'unavailable'
    try { await d.save({ filename: name, data }); return 'saved' } catch (e) { const code = (e as any)?.code; return code === 'declined' ? 'declined' : code === 'host_unavailable' ? 'browser' : 'unavailable' }
  }
  if (window.parent !== window) return 'unavailable'
  const a = document.createElement('a'); a.href = URL.createObjectURL(data instanceof Blob ? data : new Blob([data])); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); return 'saved'
}
