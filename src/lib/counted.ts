// Stock kept by quantity: Bulk Cards and PCG Graded Stock. A batch is one record with a number of units, not one record for each card.
// A sale is an ordinary sale, entered once: the books, VAT, invoices, the cash box and the accountant reports read the same record.
import { HELD, type Book, type Op, type Row } from './book'
import { countedKind, finOf, kept1, unitsOf } from './accounts'
import { cashEvents, type CashEvent } from './cashbox'
import { saleOf, type Sale } from './sales'
export type Module = 'bulk' | 'pcg'
export const MODULES: Record<Module, { name: string; one: string; units: (n: number) => string; route: string }> = { bulk: { name: 'Bulk Cards', one: 'category', units: n => `${n.toLocaleString('en-IE')} ${n === 1 ? 'card' : 'cards'}`, route: 'stock-bulk' }, pcg: { name: 'PCG Graded Stock', one: 'product', units: n => `${n.toLocaleString('en-IE')} ${n === 1 ? 'slab' : 'slabs'}`, route: 'stock-pcg' } }
export type Product = { id: string; name: string; counted: Module; game_code: string | null; created_at: string; archived_at: string | null }
export const products = (b: Book, m: Module) => (b.all('sealed_products') as Product[]).filter(p => p.counted === m && !p.archived_at)
export const productOp = (id: string, m: Module, name: string, game: string): Op => ({ operation_type: 'record.create', payload: { table: 'sealed_products', values: { id, set_id: null, name, type_code: 'counted', language_code: null, game_code: game || 'other', counted: m, created_at: new Date().toISOString(), archived_at: null } } })
const sum = (l: number[]) => l.reduce((a, x) => a + x, 0)

export type Stock = { units: number; cost: number; unknown: number; each: number | null; added: number; sold: number; lost: number; revenue: number; profit: number; sales: number }
export type CountedSale = Sale & { product: string; units: number }
export type Change = { id: string; on: string; units: number; what: 'bought' | 'owned' | 'out'; note: string; cost: number | null; product: string; undone: boolean; origin: Row }
type All = { stock: Map<string, Stock>; sales: CountedSale[]; changes: Change[] }
/** The module a sale belongs to. Empty for the sale of individual cards. */
export const moduleOf = (b: Book, tx: string): Module | '' => { const l = b.by('transaction_lines', 'transaction_id', tx)[0]; return l ? countedKind(b, l.item_id) : '' }
/** Everything the two modules show, worked out once for each state of the records. */
export const counted = kept1((b: Book): All => {
  const stock = new Map<string, Stock>(), zero = (): Stock => ({ units: 0, cost: 0, unknown: 0, each: null, added: 0, sold: 0, lost: 0, revenue: 0, profit: 0, sales: 0 }), of = (p: string) => stock.get(p) ?? (stock.set(p, zero()), stock.get(p)!), list: CountedSale[] = [], changes: Change[] = []
  const txs = new Map<string, Row[]>(); for (const u of b.all('counted_units')) { const i = b.get('inventory_items', u.item_id)!, s = of(u.product_id); if (!u.part_of && HELD.includes(i.status)) { s.units += u.units; i.cost_is_known ? s.cost += i.total_cost_cents : s.unknown += u.units } for (const l of b.by('transaction_lines', 'item_id', u.item_id)) txs.set(l.transaction_id, [...(txs.get(l.transaction_id) ?? []), u]) }
  for (const [id, l] of txs) {
    const t = b.get('transactions', id)!, product = l[0].product_id as string, s = of(product), n = sum(l.map(u => u.units_in as number)), undone = !!b.reversalOf(id)
    if (t.kind === 'sale') { const v = saleOf(b, id); list.push({ ...v, product, units: n }); if (!undone) { s.sold += n; s.sales++; s.revenue += v.gross; s.profit += v.profit ?? 0 } continue }
    if (!undone) t.kind === 'write_off' ? s.lost += n : s.added += n
    changes.push({ id, on: t.occurred_on, units: t.kind === 'write_off' ? -n : n, what: t.kind === 'write_off' ? 'out' : t.kind === 'purchase' ? 'bought' : 'owned', note: t.notes ?? '', cost: b.get('inventory_items', l[0].item_id)!.cost_is_known ? sum(b.by('transaction_lines', 'transaction_id', id).map(x => x.item_cost_cents)) : null, product, undone, origin: l[0] })
  }
  for (const s of stock.values()) s.each = s.units > s.unknown ? s.cost / (s.units - s.unknown) : null
  const late = <T extends { x: string; n: number }>(p: T, q: T) => p.x < q.x ? 1 : p.x > q.x ? -1 : q.n - p.n
  return { stock, sales: list.map((v, n) => ({ v, x: v.date, n })).sort(late).map(x => x.v), changes: changes.map((v, n) => ({ v, x: v.on, n })).sort(late).map(x => x.v) }
})
export const stockOf = (b: Book, product: string): Stock => counted(b).stock.get(product) ?? { units: 0, cost: 0, unknown: 0, each: null, added: 0, sold: 0, lost: 0, revenue: 0, profit: 0, sales: 0 }
export const salesIn = (b: Book, m: Module) => { const ids = new Set((b.all('sealed_products') as Product[]).filter(p => p.counted === m).map(p => p.id)); return counted(b).sales.filter(s => ids.has(s.product)) }
/** What the next units would cost: the oldest batch first, like the sale itself. Null while a part of it is unknown. */
export function costOf(b: Book, product: string, units: number, on: string): number | null {
  let left = units, cost = 0; const l = b.by('counted_units', 'product_id', product).filter(u => !u.part_of && u.units > 0).map(u => ({ u, i: b.get('inventory_items', u.item_id)! })).filter(x => x.i.status === 'in_stock' && x.i.acquired_on <= on).sort((x, y) => x.i.acquired_on < y.i.acquired_on ? -1 : x.i.acquired_on > y.i.acquired_on ? 1 : 0)
  for (const { u, i } of l) { const n = Math.min(left, u.units); if (n && !i.cost_is_known) return null; cost += i.total_cost_cents * n / u.units; left -= n; if (!left) break } return left ? null : Math.round(cost)
}
/** The tax treatment you chose for the last sale of this product, only as a suggestion. REBU is never suggested: it is a decision for each sale. */
export const lastTax = (b: Book, product: string) => { const t = finOf(b, counted(b).sales.find(s => s.product === product && !s.reversed)?.id ?? '').tax; return t === 'rebu' ? '' : t }
export type Arrival = { id: string; item: string; line: string; product: string; units: number; cents: number | null; on: string; own: boolean; person: string; shipping: number; shipId: string; other: number; otherId: string; note: string; currency: string; unitMinor: number | null; rate: number | null; rateNote: string }
export const arriveOp = (a: Arrival): Op => ({ operation_type: 'transaction.record', payload: { id: a.id, kind: a.own ? 'initial_stock' : 'purchase', occurred_on: a.on, counterparty: a.person || null, notes: a.note || null, currency_code: 'EUR', eur_per_unit: 1, ...(a.own ? {} : { shipping: a.shipping ? [{ id: a.shipId, paid_by: 'me', amount_minor: a.shipping }] : [], expenses: a.other ? [{ id: a.otherId, category_code: 'other', description: 'Customs and other costs', amount_minor: a.other }] : [] }), items_in: [{ item_id: a.item, line_id: a.line, item_kind: 'counted', sealed_product_id: a.product, units: a.units, amount_minor: a.cents ?? 0, cost_is_known: a.cents != null, ...(a.currency !== 'EUR' ? { origin_currency: a.currency, origin_unit_minor: a.unitMinor, origin_rate: a.rate, rate_note: a.rateNote || null } : {}) }] } })

// ---------------------------------------------------------------- private: cash from these two modules, only as totals
export type CashDay = { on: string; module: Module; cents: number; n: number }
/** Cash from counted sales, one total for each day and module. It is read from the sales, never stored again. */
export function cashDays(b: Book, events: CashEvent[] = cashEvents(b)): CashDay[] {
  const m = new Map<string, CashDay>(); for (const e of events) { if (e.kind !== 'sale' && e.kind !== 'refund') continue; const k = moduleOf(b, e.id); if (!k) continue; const x = m.get(e.date + k) ?? { on: e.date, module: k, cents: 0, n: 0 }; x.cents += e.cents; if (e.kind === 'sale') x.n++; m.set(e.date + k, x) }
  return [...m.values()].sort((x, y) => x.on < y.on ? 1 : x.on > y.on ? -1 : x.module < y.module ? -1 : 1)
}
export { unitsOf }
