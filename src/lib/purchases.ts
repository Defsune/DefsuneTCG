// Purchases as the screens need them: numbers, filters and spending figures. Everything is worked out from the saved records.
import { share, type Book, type Row } from './book'
import { either, cents, type Either } from './sale'
import { SEALED } from './labels'
export const PAYMENT: Record<string, string> = { cash: 'Cash', card: 'Card', bizum: 'Bizum', paypal: 'PayPal', transfer: 'Bank transfer', balance: 'Marketplace balance', other: 'Other' }
export const SOURCES: Record<string, string> = { private: 'Private seller', marketplace: 'Online marketplace', shop: 'Local store', event: 'Event or card show', other: 'Other' }
export type Kind = 'single' | 'multiple' | 'sealed' | 'collection'
export const KINDS: Record<Kind, string> = { single: 'Single card', multiple: 'Several items', sealed: 'Sealed products', collection: 'Complete collection' }
export type Split = 'price' | 'equal' | 'manual'
/** A readable number for every purchase, in the order they were recorded. It never changes, because records are never deleted. */
let last: { book: Book; n: number; m: Map<string, string> } | null = null
export function purchaseNumber(b: Book, id: string) {
  const n = b.table('purchases').size; if (!last || last.book !== b || last.n !== n) { const m = new Map<string, string>(), years: Record<string, number> = {}; for (const p of b.all('purchases')) { const y = b.get('transactions', p.transaction_id)!.occurred_on.slice(0, 4); years[y] = (years[y] ?? 0) + 1; m.set(p.transaction_id, `P-${y}-${String(years[y]).padStart(4, '0')}`) } last = { book: b, n, m } }
  return last.m.get(id) ?? ''
}
export type Purchase = { id: string; no: string; date: string; title: string; items: string[]; count: number; person: string; source: string; sourceKind: string; payment: string; kind: Kind; subtotal: number; discount: number; shipping: number; expenses: number; corrected: number; total: number; reversed: boolean; receipts: number; parts: { type: string; set: string; cents: number; n: number }[]; text: string }
const typeOf = (b: Book, item: Row) => { if (item.item_kind === 'counted') return b.get('sealed_products', b.get('sealed_units', item.id)?.sealed_product_id)?.counted === 'pcg' ? 'PCG graded stock' : 'Bulk cards'; if (item.item_kind === 'sealed') return SEALED[b.get('sealed_products', b.get('sealed_units', item.id)?.sealed_product_id)?.type_code] ?? 'Other sealed'; return b.get('card_copies', item.id)?.grading_company_code ? 'Graded cards' : 'Raw cards' }
export function purchases(b: Book): Purchase[] {
  const out: Purchase[] = []
  for (const p of b.all('purchases')) {
    const id = p.transaction_id as string, t = b.get('transactions', id)!, lines = b.by('transaction_lines', 'transaction_id', id).slice().sort((x, y) => x.line_number - y.line_number), ch = b.get('channels', t.channel_id), names: string[] = [], parts = new Map<string, { type: string; set: string; cents: number; n: number }>(); let corrected = 0
    for (const l of lines) {
      const i = b.get('inventory_items', l.item_id)!, card = b.get('cards', b.get('card_versions', b.get('card_copies', i.id)?.card_version_id)?.card_id), box = b.get('sealed_products', b.get('sealed_units', i.id)?.sealed_product_id), set = b.get('card_sets', (card ?? box)?.set_id)?.name ?? '', fix = b.correctionsOfLine(l.id), type = typeOf(b, i), k = type + '|' + set, g = parts.get(k) ?? { type, set, cents: 0, n: 0 }
      names.push(((card ?? box)?.name ?? 'Item') + (box?.counted ? ` × ${b.get('counted_units', i.id)!.units_in}` : '')); corrected += fix; g.cents += l.item_cost_cents + fix; g.n++; parts.set(k, g)
    }
    const all = [...parts.values()], sealed = all.every(x => !/(cards|stock)$/.test(x.type)), discount = p.discount_cents ?? 0, total = p.items_cents + p.shipping_cents + p.fees_cents + corrected, no = purchaseNumber(b, id)
    out.push({ id, no, date: t.occurred_on, title: names[0] + (names.length < 2 ? '' : names.every(x => x === names[0]) ? ` × ${names.length}` : ` and ${names.length - 1} more`), items: lines.map(l => l.item_id), count: lines.length, person: t.counterparty ?? '', source: ch?.name ?? '', sourceKind: ch?.kind ?? '', payment: p.payment_method ?? '', kind: p.purchase_type === 'collection' ? 'collection' : sealed ? 'sealed' : lines.length === 1 ? 'single' : 'multiple', subtotal: p.items_cents + discount, discount, shipping: p.shipping_cents, expenses: p.fees_cents, corrected, total, reversed: !!b.reversalOf(id), receipts: b.by('receipts', 'transaction_id', id).filter(r => !r.deleted_at && !r.removed_at).length, parts: all,
      text: [no, ...names, ...all.map(x => x.set), t.counterparty, ch?.name, t.notes, p.order_reference, PAYMENT[p.payment_method]].join(' ').toLowerCase() })
  }
  return out.map((p, n) => [p, n] as const).sort((x, y) => x[0].date < y[0].date ? 1 : x[0].date > y[0].date ? -1 : y[1] - x[1]).map(x => x[0])
}
/** Reversed purchases never count. A correction counts in the month of its purchase. */
export function spending(list: Purchase[]) {
  const live = list.filter(p => !p.reversed), add = (m: Map<string, [number, number]>, k: string, v: number, n = 1) => { const o = m.get(k) ?? [0, 0]; m.set(k, [o[0] + v, o[1] + n]) }, rank = (m: Map<string, [number, number]>) => [...m].map(([name, [v, n]]) => ({ name, cents: v, n })).sort((a, b) => b.cents - a.cents)
  const months = new Map<string, [number, number]>(), sellers = new Map<string, [number, number]>(), sources = new Map<string, [number, number]>(), types = new Map<string, [number, number]>()
  for (const p of live) { add(months, p.date.slice(0, 7), p.total); add(sellers, p.person || p.source || 'Not recorded', p.total); add(sources, SOURCES[p.sourceKind] ?? 'Not recorded', p.total); for (const x of p.parts) add(types, x.type, x.cents, x.n) }
  const total = live.reduce((a, p) => a + p.total, 0); return { count: live.length, total, extra: live.reduce((a, p) => a + p.shipping + p.expenses, 0), saved: live.reduce((a, p) => a + p.discount, 0), average: live.length ? Math.round(total / live.length) : 0, months, sellers: rank(sellers), sources: rank(sources), types: rank(types) }
}

export type Costing = { gross: number[]; off: number[]; net: number[]; extra: number[]; cost: number[]; subtotal: number; discount: number; costs: number; total: number; bulkLeft: number; left: number }
/** Works out the cost of every physical item, in whole cents. The parts always add up exactly to what was paid. */
export function costing(entries: { key: string; qty: number; price: number; market: number }[], o: { bulk?: number | null; bulkBy?: 'market' | 'equal' | 'manual'; parts?: Record<string, string>; discount: Either; costs: number; split: Split; shares: Record<string, string> }): Costing {
  const copies = entries.flatMap(e => Array.from({ length: e.qty }, () => e)), given = entries.map(e => cents(o.parts?.[e.key] ?? '') ?? 0), gross = o.bulk != null && o.bulkBy === 'manual' ? entries.flatMap((e, i) => share(given[i], Array(e.qty).fill(1))) : o.bulk != null ? share(o.bulk, copies.map(e => o.bulkBy === 'market' ? e.market : 1)) : copies.map(e => e.price)
  const subtotal = gross.reduce((a, b) => a + b, 0), discount = either(o.discount, subtotal), off = discount <= subtotal ? share(discount, gross) : gross.map(() => 0), net = gross.map((g, i) => g - off[i])
  const mine = entries.map(e => cents(o.shares[e.key] ?? '') ?? 0), extra = !copies.length ? [] : o.split === 'manual' ? entries.flatMap((e, i) => share(mine[i], Array(e.qty).fill(1))) : share(o.costs, o.split === 'equal' ? copies.map(() => 1) : net)
  return { gross, off, net, extra, cost: net.map((n, i) => n + extra[i]), subtotal, discount, costs: o.costs, total: subtotal - discount + o.costs, bulkLeft: o.bulk != null && o.bulkBy === 'manual' ? o.bulk - given.reduce((a, b) => a + b, 0) : 0, left: o.split === 'manual' ? o.costs - mine.reduce((a, b) => a + b, 0) : 0 }
}
