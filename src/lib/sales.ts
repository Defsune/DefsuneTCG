// Sales as the screens need them: numbers, filters and totals. Everything is worked out from the saved records.
import { percent, type Book } from './book'
import { methodEn, payState } from './payments'
let last: { book: Book; n: number; m: Map<string, string> } | null = null
/** A readable number for every sale, in the order they were recorded. It never changes, because records are never deleted. */
export function saleNumber(b: Book, id: string) {
  const n = b.table('sales').size; if (!last || last.book !== b || last.n !== n) { const m = new Map<string, string>(), years: Record<string, number> = {}; for (const s of b.all('sales')) { const y = b.get('transactions', s.transaction_id)!.occurred_on.slice(0, 4); years[y] = (years[y] ?? 0) + 1; m.set(s.transaction_id, `S-${y}-${String(years[y]).padStart(4, '0')}`) } last = { book: b, n, m } }
  return last.m.get(id) ?? ''
}
export type Sale = { id: string; no: string; date: string; title: string; items: string[]; names: string[]; sets: string[]; buyer: string; ref: string; source: string; listed: number; discount: number; corrected: number; gross: number; charged: number; shipping: number; fees: number; other: number; net: number; cost: number; known: boolean; profit: number | null; roi: number | null; reversed: boolean; paid: string; text: string }
/** Gross = selling prices after discounts. Net = gross + shipping the buyer paid − shipping, fees and expenses. Profit = net − acquisition cost. */
export function saleOf(b: Book, id: string): Sale {
  const s = b.get('sales', id)!, t = b.get('transactions', id)!, lines = b.by('transaction_lines', 'transaction_id', id).slice().sort((x, y) => x.line_number - y.line_number), names: string[] = [], sets: string[] = [], reversed = !!b.reversalOf(id); let corrected = 0, discount = 0, cost = 0, known = true
  for (const l of lines) {
    const i = b.get('inventory_items', l.item_id)!, card = b.get('cards', b.get('card_versions', b.get('card_copies', i.id)?.card_version_id)?.card_id), box = b.get('sealed_products', b.get('sealed_units', i.id)?.sealed_product_id), set = b.get('card_sets', (card ?? box)?.set_id)?.name
    names.push(((card ?? box)?.name ?? 'Item') + (box?.counted ? ` × ${b.get('counted_units', i.id)!.units_in}` : '')); if (set) sets.push(set); corrected += b.correctionsOfLine(l.id); discount += l.discount_cents ?? 0; if (i.cost_is_known === false) known = false
    // a purchase price corrected after the sale also changes what the sold card cost
    cost += reversed ? l.item_cost_cents : b.by('ledger_entries', 'item_id', l.item_id).filter(x => x.account === 'cost_of_sales').reduce((a, x) => a + x.amount_cents, 0)
  }
  const cu = lines.map(l => b.get('counted_units', l.item_id)), loose = cu[0] ? `${b.get('sealed_products', cu[0].product_id)!.name} × ${cu.reduce((a, u) => a + u!.units_in, 0)}` : ''
  const other = s.other_expenses_cents ?? 0, fees = s.fees_cents - other, gross = s.items_cents + corrected, net = gross + s.shipping_charged_cents - s.shipping_paid_cents - s.fees_cents, profit = known ? net - cost : null, source = b.get('channels', t.channel_id)?.name ?? '', no = saleNumber(b, id)
  return { id, no, date: t.occurred_on, title: loose ? loose : names[0] + (names.length < 2 ? '' : names.every(x => x === names[0]) ? ` × ${names.length}` : ` and ${names.length - 1} more`), items: lines.map(l => l.item_id), names, sets: [...new Set(sets)], buyer: t.counterparty ?? '', ref: s.order_reference ?? '', source, listed: s.items_cents + discount, discount, corrected, gross, charged: s.shipping_charged_cents, shipping: s.shipping_paid_cents, fees, other, net, cost, known, profit, roi: profit == null ? null : percent(profit, cost), reversed, paid: methodEn(payState(b, id)?.method), text: [no, methodEn(payState(b, id)?.method), ...names, ...sets, t.counterparty, s.order_reference, source, t.notes].join(' ').toLowerCase() }
}
export const sales = (b: Book): Sale[] => b.all('sales').map((s, n) => [saleOf(b, s.transaction_id), n] as const).sort((x, y) => x[0].date < y[0].date ? 1 : x[0].date > y[0].date ? -1 : y[1] - x[1]).map(x => x[0])
/** Reversed sales never count. */
export function summary(list: Sale[]) { const live = list.filter(s => !s.reversed), add = (f: (s: Sale) => number) => live.reduce((a, s) => a + f(s), 0), known = live.filter(s => s.known), profit = known.reduce((a, s) => a + s.profit!, 0); return { count: live.length, gross: add(s => s.gross), net: add(s => s.net), costs: add(s => s.shipping + s.fees + s.other), profit, roi: percent(profit, known.reduce((a, s) => a + s.cost, 0)), unknown: live.length - known.length } }
