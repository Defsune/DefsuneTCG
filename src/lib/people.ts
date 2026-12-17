// Customers and suppliers: one contact, two roles. Every figure is read from the sales, purchases and other records; nothing is stored twice.
import type { Book, Op, Row } from './book'
import { cash, docsOf, finOf, finOp, invoices, kept1, kindOf, partyReal, refOf, type Party } from './accounts'
import { fieldOp } from './catalogue'
import { LANGUAGE } from './labels'
import { methodEn } from './payments'
import { purchases } from './purchases'
import { sales } from './sales'
export type Role = 'customer' | 'supplier'
/** Marks, accents, spaces and capitals do not make another person. */
export const norm = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
const digits = (t: string) => { const d = t.replace(/\D/g, ''); return d.length < 7 ? '' : d.slice(-9) }, nif = (t: string) => t.toUpperCase().replace(/[^A-Z0-9]/g, '')
export const rolesOf = (p: Party) => (p.roles ?? '').split(',').filter(Boolean) as Role[]
export type Stuff = 'cards' | 'graded' | 'sealed' | 'bulk' | 'pcg'
export const STUFF: Record<Stuff, string> = { cards: 'Cards', graded: 'Graded cards', sealed: 'Sealed products', bulk: 'Bulk Cards', pcg: 'PCG Graded Stock' }
export type Entry = { id: string; kind: 'sale' | 'purchase' | 'trade' | 'expense' | 'income'; no: string; date: string; title: string; names: string[]; cents: number; goods: number; costs: number; charged: number; shipping: number; method: string; due: number; invoices: { id: string; no: string }[]; docs: number; signed: boolean; place: string; order: string; reversed: boolean; stuff: Stuff[]; sent: string; open: string }
export type Person = { party: Party; customer: boolean; supplier: boolean; sales: number; spent: number; lastSale: string; owes: number; buys: number; bought: number; lastBuy: string; owed: number; other: number; list: Entry[] }
const stuffOf = (b: Book, item: string): Stuff => { const i = b.get('inventory_items', item)!; if (i.item_kind === 'counted') return b.get('sealed_products', b.get('counted_units', item)?.product_id)?.counted === 'pcg' ? 'pcg' : 'bulk'; return i.item_kind === 'card' ? b.get('card_copies', item)?.grading_company_code ? 'graded' : 'cards' : 'sealed' }, all = (b: Book, items: string[]) => [...new Set(items.map(i => stuffOf(b, i)))]
/** Everyone who is saved, with everything recorded with them. Worked out once for each state of the records. */
export const people = kept1((b: Book): Map<string, Person> => {
  const m = new Map<string, Person>(); for (const p of b.all('parties') as Party[]) if (!p.deleted_at) m.set(p.id, { party: p, customer: rolesOf(p).includes('customer'), supplier: rolesOf(p).includes('supplier'), sales: 0, spent: 0, lastSale: '', owes: 0, buys: 0, bought: 0, lastBuy: '', owed: 0, other: 0, list: [] })
  const due = new Map(cash(b).due.map(d => [d.id, d])), who = (id: string) => m.get(finOf(b, id).party_id ?? ''), base = (id: string) => { const d = b.by('receipts', 'transaction_id', id).length || b.by('acquisition_docs', 'transaction_id', id).length ? docsOf(b, id) : [], x = due.get(id); return { id, due: x?.cents ?? 0, docs: d.length + b.by('acquisition_docs', 'transaction_id', id).filter(a => !a.voided_at).length, signed: d.some(x => kindOf(x) === 'signed'), open: 'tx-' + id, sent: ((o?: Row) => o?.ship ? [{ todo: 'To send', sent: 'Sent', delivered: 'Delivered' }[o.ship as 'todo'], o.carrier, o.tracking].filter(Boolean).join(' ') : '')(b.get('orders', id)) } }
  const bills = new Map<string, { id: string; no: string }[]>(); for (const i of invoices(b)) bills.set(i.record_id, [...(bills.get(i.record_id) ?? []), { id: i.id, no: i.number }])
  const owe = (p: Person, id: string) => { const d = due.get(id); if (d) d.way === 'in' ? p.owes += d.cents : p.owed += d.cents }
  for (const s of sales(b)) { const p = who(s.id); if (!p) continue; const cents = s.gross + s.charged; p.customer = true; p.list.push({ ...base(s.id), kind: 'sale', no: s.no, date: s.date, title: s.title, names: s.names, cents, goods: s.gross, costs: 0, charged: s.charged, shipping: s.shipping, method: s.paid, invoices: bills.get(s.id) ?? [], place: s.source, order: s.ref, reversed: s.reversed, stuff: all(b, s.items) }); if (s.reversed) continue; p.sales++; p.spent += cents; if (s.date > p.lastSale) p.lastSale = s.date; owe(p, s.id) }
  for (const x of purchases(b)) { const p = who(x.id); if (!p) continue; p.supplier = true; const names = x.items.map(i => b.get('counted_units', i) ? x.title : itemName(b, i)); p.list.push({ ...base(x.id), kind: 'purchase', no: x.no, date: x.date, title: x.title, names, cents: x.total, goods: x.subtotal - x.discount + x.corrected, costs: x.shipping + x.expenses, charged: 0, shipping: x.shipping, method: methodEn(finOf(b, x.id).method ?? x.payment), invoices: [], place: x.source, order: b.get('purchases', x.id)?.order_reference ?? '', reversed: x.reversed, stuff: all(b, x.items) }); if (x.reversed) continue; p.buys++; p.bought += x.total; if (x.date > p.lastBuy) p.lastBuy = x.date; owe(p, x.id) }
  const extra = { names: [] as string[], goods: 0, costs: 0, charged: 0, shipping: 0, place: '', order: '', stuff: [] as Stuff[] }
  for (const t of b.all('trades')) { const id = t.transaction_id as string, p = who(id); if (!p) continue; const x = b.get('transactions', id)!, l = b.by('transaction_lines', 'transaction_id', id); p.customer = p.supplier = true; p.list.push({ ...extra, ...base(id), kind: 'trade', no: refOf(b, id), date: x.occurred_on, title: `Trade: ${l.map(y => itemName(b, y.item_id)).slice(0, 3).join(', ')}${l.length > 3 ? ` and ${l.length - 3} more` : ''}`, names: l.map(y => itemName(b, y.item_id)), cents: t.received_value_cents, method: 'Trade', invoices: [], reversed: !!b.reversalOf(id), stuff: all(b, l.map(y => y.item_id)) }); if (!b.reversalOf(id)) owe(p, id) }
  for (const e of b.all('additional_expenses')) { const p = !e.corrects_expense_id && who(e.id); if (!p) continue; const gone = b.by('additional_expenses', 'corrects_expense_id', e.id).length > 0; p.supplier = true; p.list.push({ ...extra, ...base(e.id), docs: docsOf(b, e.id).length, kind: 'expense', no: refOf(b, e.id), date: e.incurred_on, title: e.description || 'Expense', cents: e.amount_cents, method: methodEn(finOf(b, e.id).method), invoices: [], reversed: gone }); if (!gone) { p.other += e.amount_cents; owe(p, e.id) } }
  for (const i of b.all('other_income')) { const p = who(i.id); if (!p) continue; p.customer = true; p.list.push({ ...extra, ...base(i.id), kind: 'income', no: refOf(b, i.id), date: i.received_on, title: i.description || 'Other income', cents: i.amount_cents, method: methodEn(finOf(b, i.id).method), invoices: bills.get(i.id) ?? [], reversed: !!i.cancelled_on, open: 'income-' + i.id }); if (!i.cancelled_on) owe(p, i.id) }
  for (const p of m.values()) p.list = p.list.map((x, n) => [x, n] as const).sort((x, y) => x[0].date < y[0].date ? 1 : x[0].date > y[0].date ? -1 : x[1] - y[1]).map(x => x[0]); return m
})
const itemName = (b: Book, id: string): string => (b.get('cards', b.get('card_versions', b.get('card_copies', id)?.card_version_id)?.card_id) ?? b.get('sealed_products', b.get('sealed_units', id)?.sealed_product_id))?.name ?? 'Item'

// ---------------------------------------------------------------- who a typed name is
export const BLANK_PARTY: Omit<Party, 'id'> = { kind: 'person', name: '', nif: '', address: '', postcode: '', city: '', country: 'España', email: '', phone: '', notes: '', language: '', roles: '', deleted_at: null }
const names = kept1((b: Book) => { const m = new Map<string, Party[]>(); for (const p of b.all('parties') as Party[]) if (!p.deleted_at) { const k = norm(p.name); m.set(k, [...(m.get(k) ?? []), p]) } return m })
export const sameName = (b: Book, name: string) => norm(name) ? names(b).get(norm(name)) ?? [] : []
export type Typed = { name: string; party: string; skip?: boolean }
/** The contact a typed name stands for. With the same name twice nobody is chosen: that is for the person to say. */
export const whoIs = (b: Book, t: Typed): Party | undefined => { if (t.party) { const p = b.get('parties', partyReal(b, t.party)) as Party | undefined; if (p && !p.deleted_at) return p } const l = t.skip ? [] : sameName(b, t.name); return l.length === 1 ? l[0] : undefined }
/** The changes that link a record being saved to its contact. A new name becomes a new contact with nothing but the name. */
export function personOps(b: Book, t: Typed, role: Role, keep: boolean, id: string): { id: string; ops: Op[] } {
  const p = whoIs(b, t); if (p) return { id: p.id, ops: [] }; const name = t.name.trim(), twins = sameName(b, name); if (!name || !keep || (twins.length && !t.skip)) return { id: '', ops: [] }
  return { id, ops: [{ operation_type: 'record.create', payload: { table: 'parties', values: { id, ...BLANK_PARTY, country: '', name, roles: role, not_same: twins.map(x => x.id).join(',') } } }] }
}
export const suggest = (b: Book, q: string, role: Role): Party[] => { const n = norm(q); if (!n) return []; const m = people(b); return [...m.values()].filter(p => norm(p.party.name).includes(n)).sort((x, y) => Number(y[role]) - Number(x[role]) || (y.sales + y.buys) - (x.sales + x.buys)).slice(0, 4).map(p => p.party) }

// ---------------------------------------------------------------- names in old records that are not contacts yet
export type Loose = { key: string; name: string; sales: number; buys: number; trades: number; ids: string[]; last: string; like: Party[] }
export const loose = kept1((b: Book): Loose[] => { const m = new Map<string, Loose>(); for (const t of b.all('transactions')) { if (!['sale', 'purchase', 'trade'].includes(t.kind) || !t.counterparty || finOf(b, t.id).party_id) continue; const key = norm(t.counterparty); if (!key) continue; const x: Loose = m.get(key) ?? { key, name: t.counterparty.trim(), sales: 0, buys: 0, trades: 0, ids: [], last: '', like: sameName(b, t.counterparty) }; t.kind === 'sale' ? x.sales++ : t.kind === 'purchase' ? x.buys++ : x.trades++; x.ids.push(t.id); if (t.occurred_on > x.last) x.last = t.occurred_on; m.set(key, x) } return [...m.values()].sort((x, y) => y.ids.length - x.ids.length || x.name.localeCompare(y.name)) })
export const linkOps = (b: Book, x: Loose, party: string): Op[] => x.ids.map(id => finOp(b, id, { party_id: party }))
export const saveLoose = (b: Book, x: Loose, id: string): Op[] => [{ operation_type: 'record.create', payload: { table: 'parties', values: { id, ...BLANK_PARTY, country: '', name: x.name, roles: [(x.sales || x.trades) && 'customer', (x.buys || x.trades) && 'supplier'].filter(Boolean).join(','), not_same: x.like.map(p => p.id).join(',') } } }, ...linkOps(b, x, id)]

// ---------------------------------------------------------------- the same person twice
export type Pair = { a: Party; b: Party; why: string[]; sure: boolean }
const near = (a: string, b: string) => { if (Math.abs(a.length - b.length) > 1 || Math.min(a.length, b.length) < 6) return false; let i = 0; while (i < a.length && a[i] === b[i]) i++; let x = a.length, y = b.length; while (x > i && y > i && a[x - 1] === b[y - 1]) { x--; y-- } return x - i <= 1 && y - i <= 1 }
/** One wrong letter leaves the first or the second half of a name as it was, so only those are compared. */
const halves = (n: string) => { const h = Math.floor(n.length / 2), g = Math.floor((n.length - 1) / 2); return n.length < 6 ? ['n' + n] : [...new Set([h, g])].flatMap(x => ['a' + n.slice(0, x), 'z' + n.slice(-x)]) }
const apart = (p: Party) => (p.not_same ?? '').split(',')
/** Two different NIFs are two people. Otherwise the reasons are shown, and only the person decides. */
export const duplicates = kept1((b: Book): Pair[] => {
  const l = (b.all('parties') as Party[]).filter(p => !p.deleted_at), box = new Map<string, number[]>(), out: Pair[] = [], seen = new Set<number>(), key = l.map(p => ({ n: norm(p.name), t: new Set(norm(p.name).split(' ')), nif: nif(p.nif), mail: p.email.trim().toLowerCase(), tel: digits(p.phone) }))
  key.forEach((k, i) => { for (const x of new Set([k.nif && 'i' + k.nif, k.mail && 'm' + k.mail, k.tel && 't' + k.tel, ...halves(k.n), ...[...k.t].filter(w => w.length > 3).map(w => 'w' + w)])) if (x) box.set(x, [...(box.get(x) ?? []), i]) })
  for (const g of box.values()) for (let x = 0; x < g.length; x++) for (let y = x + 1; y < g.length; y++) {
    const [i, j] = [g[x], g[y]], id = i * l.length + j; if (seen.has(id)) continue; seen.add(id); const p = key[i], q = key[j]; if ((p.nif && q.nif && p.nif !== q.nif) || apart(l[i]).includes(l[j].id) || apart(l[j]).includes(l[i].id)) continue
    const part = p.t.size !== q.t.size && Math.min(p.t.size, q.t.size) > 1 && [...(p.t.size < q.t.size ? p.t : q.t)].every(w => (p.t.size < q.t.size ? q.t : p.t).has(w)), why = [p.nif && p.nif === q.nif && 'Same NIF', p.mail && p.mail === q.mail && 'Same email', p.tel && p.tel === q.tel && 'Same phone', p.n && p.n === q.n ? 'Same name' : p.n && [...p.t].sort().join(' ') === [...q.t].sort().join(' ') ? 'Same name in another order' : near(p.n, q.n) ? 'Almost the same name' : part && 'One name contains the other'].filter(x => !!x) as string[]
    if (why.length) out.push({ a: l[i], b: l[j], why, sure: p.nif !== '' && p.nif === q.nif })
  }
  return out.sort((x, y) => Number(y.sure) - Number(x.sure) || y.why.length - x.why.length || x.a.name.localeCompare(y.a.name))
})
export const apartOp = (b: Book, x: Party, y: Party): Op => fieldOp(b, 'parties', x.id, { not_same: [...apart(x).filter(Boolean), y.id].join(',') })
const FILL = ['nif', 'address', 'postcode', 'city', 'country', 'email', 'phone', 'language'] as const, LABEL: Record<string, string> = { nif: 'NIF', address: 'Address', postcode: 'Postcode', city: 'City', country: 'Country', email: 'Email', phone: 'Phone', language: 'Language' }
export const mergeBar = (x: Party, y: Party) => nif(x.nif) && nif(y.nif) && nif(x.nif) !== nif(y.nif) ? 'They have different NIFs, so they are two different people or companies.' : ''
/** What stays and what is added. An address is taken whole, never mixed from two. */
export function mergePlan(keep: Party, gone: Party): { fill: Row; differ: string[]; notes: string } {
  const fill: Row = {}, differ: string[] = [], home = ['address', 'postcode', 'city'], empty = !keep.address && !keep.postcode && !keep.city; for (const k of FILL) { const a = (keep[k] ?? '').trim(), b = (gone[k] ?? '').trim(); if (!b || norm(a) === norm(b)) continue; if (home.includes(k) ? empty : !a) fill[k] = b; else differ.push(`${LABEL[k]}: ${b}`) }
  if (keep.kind !== gone.kind && gone.nif && !keep.nif) fill.kind = gone.kind; const other = norm(keep.name) !== norm(gone.name) ? `Also known as ${gone.name}` : '', notes = [keep.notes, gone.notes, other, differ.length ? 'Other details: ' + differ.join('; ') : ''].map(x => (x ?? '').trim()).filter((x, i, l) => x && l.indexOf(x) === i).join('\n'); return { fill, differ, notes }
}
/** The records are not rewritten: the old contact points to the one that stays, so a merge can be undone. */
export function mergeOps(b: Book, keep: Party, gone: Party): Op[] { const p = mergePlan(keep, gone), roles = [...new Set([...rolesOf(keep), ...rolesOf(gone)])].join(','); return [fieldOp(b, 'parties', keep.id, { ...p.fill, notes: p.notes, roles }), fieldOp(b, 'parties', gone.id, { merged_into: keep.id, deleted_at: new Date().toISOString() })] }
export const unmergeOp = (b: Book, gone: string): Op => fieldOp(b, 'parties', gone, { merged_into: null, deleted_at: null })
export const mergedInto = (b: Book, id: string) => (b.all('parties') as Party[]).filter(p => p.merged_into === id)
/** Only for a contact without records: the books need the others. */
export const removeOp = (b: Book, id: string): Op => fieldOp(b, 'parties', id, { nif: '', address: '', postcode: '', city: '', email: '', phone: '', notes: '', deleted_at: new Date().toISOString() })
// ---------------------------------------------------------------- your own list, as a table
export const CONTACT_COLS = ['Name', 'Role', 'Type', 'NIF', 'Address', 'Postcode', 'City', 'Country', 'Email', 'Phone', 'Language', 'Sales', 'Sales EUR', 'Last sale', 'Owes you EUR', 'Purchases', 'Purchases EUR', 'Last purchase', 'You owe EUR', 'Private notes']
export const contactRows = (b: Book, role: Role | 'all'): unknown[][] => [...people(b).values()].filter(p => role === 'all' || p[role]).sort((x, y) => x.party.name.localeCompare(y.party.name)).map(({ party: p, ...x }) => [p.name, [x.customer && 'customer', x.supplier && 'supplier'].filter(Boolean).join(' + '), p.kind === 'company' ? 'Business' : 'Private individual', p.nif, p.address, p.postcode, p.city, p.country, p.email, p.phone, LANGUAGE[p.language ?? ''] ?? '', x.sales, eur(x.spent), x.lastSale, eur(x.owes), x.buys, eur(x.bought), x.lastBuy, eur(x.owed), p.notes])
const eur = (c: number) => (c / 100).toFixed(2)
