// The owner's private cash. It only reads what the records already say about cash, and adds the owner's own movements.
// Nothing here goes to the accountant, and nothing here can change or hide a sale: every cash sale is in the books and the reports.
import type { Book, Op } from './book'
import { cash, finOf, partyOf, refOf, saleEvents, incomeEvents, type Period } from './accounts'
import { methodEn, paymentsOf } from './payments'
const sum = (l: number[]) => l.reduce((a, b) => a + b, 0)
export type Move = { id: string; kind: 'own_in' | 'bank_out' | 'bank_in' | 'withdraw' | 'count'; on: string; cents: number; same_day_cents: number | null; expected_cents: number | null; note: string | null; created_at: string; voided_at: string | null; void_reason: string | null }
/** [name, sign]. Money from a sale or for an expense is never entered here: it belongs to that sale or expense. */
export const MOVES: Record<Exclude<Move['kind'], 'count'>, [string, 1 | -1]> = { withdraw: ['Taken for yourself', -1], bank_in: ['Paid into the bank', -1], own_in: ['Your own money added', 1], bank_out: ['Taken from the bank', 1] }
export type CashEvent = { id: string; date: string; cents: number; kind: 'sale' | 'refund' | 'income' | 'purchase' | 'expense' | 'trade' | 'own'; title: string; ref: string; open: string; note: string; move?: Move }
export const moves = (b: Book) => (b.all('cash_moves') as Move[]).filter(m => !m.voided_at)
/** Every movement of cash, oldest first. */
export function cashEvents(b: Book): CashEvent[] {
  const out: CashEvent[] = [], kindOf = (id: string) => b.get('sales', id) ? 'sale' : b.get('purchases', id) ? 'purchase' : b.get('trades', id) ? 'trade' : b.get('other_income', id) ? 'income' : 'expense', who = (id: string) => partyOf(b, id)?.name ?? b.get('transactions', id)?.counterparty ?? ''
  const put = (id: string, date: string, cents: number, note: string) => { const k = kindOf(id); out.push({ id, date, cents, kind: k === 'sale' && cents < 0 ? 'refund' : k, title: who(id), ref: refOf(b, id), open: (k === 'income' ? 'income-' : 'tx-') + id, note }) }, has = new Set<string>()
  for (const p of b.all('payments')) { if (p.voided_at) continue; has.add(p.transaction_id); if (p.method !== 'cash' || p.status !== 'received') continue; const v = p.way === 'in' ? p.cents : -p.cents, back = b.reversalOf(p.transaction_id); put(p.transaction_id, p.paid_on, v, p.note ?? ''); if (back) put(p.transaction_id, b.get('transactions', back.correction_transaction_id)!.occurred_on, -v, 'Reversed') }
  // records from before, and purchases and expenses: they carry one method for the whole amount
  for (const m of cash(b).moves) if (!has.has(m.id) && (finOf(b, m.id).method ?? b.get('purchases', m.id)?.payment_method) === 'cash') put(m.id, m.date, m.cents, '')
  for (const m of moves(b)) if (m.kind !== 'count') out.push({ id: m.id, date: m.on, cents: m.cents * MOVES[m.kind][1], kind: 'own', title: MOVES[m.kind][0], ref: '', open: '', note: m.note ?? '', move: m })
  return out.map((x, n) => [x, n] as const).sort((x, y) => x[0].date < y[0].date ? -1 : x[0].date > y[0].date ? 1 : x[1] - y[1]).map(x => x[0])
}
/** What you hold now: your last count and what moved since, or everything recorded when you never counted. */
export function balance(b: Book, events = cashEvents(b)): { cents: number; count: Move | undefined } {
  const count = moves(b).filter(m => m.kind === 'count').reduce<Move | undefined>((a, m) => !a || m.on > a.on || (m.on === a.on && m.created_at > a.created_at) ? m : a, undefined); if (!count) return { cents: sum(events.map(e => e.cents)), count }
  return { count, cents: count.cents + sum(events.filter(e => e.date > count.on).map(e => e.cents)) + sum(events.filter(e => e.date === count.on).map(e => e.cents)) - (count.same_day_cents ?? 0) }
}
const row = (v: Omit<Move, 'created_at' | 'voided_at' | 'void_reason'>): Op => ({ operation_type: 'record.create', payload: { table: 'cash_moves', values: { ...v, created_at: new Date().toISOString(), voided_at: null, void_reason: null } } })
export const moveOp = (id: string, kind: Exclude<Move['kind'], 'count'>, on: string, cents: number, note: string) => row({ id, kind, on, cents, same_day_cents: null, expected_cents: null, note: note || null })
export function countOp(b: Book, id: string, on: string, cents: number, note: string) { const e = cashEvents(b); return row({ id, kind: 'count', on, cents, same_day_cents: sum(e.filter(x => x.date === on).map(x => x.cents)), expected_cents: balance(b, e).cents, note: note || null }) }
export const voidMove = (id: string, reason: string): Op => ({ operation_type: 'record.edit', payload: { table: 'cash_moves', key: id, base: { voided_at: null, void_reason: null }, changes: { voided_at: new Date().toISOString(), void_reason: reason } } })
/** What buyers paid in a period, by method, trades included. Amounts still to come are not counted. */
export function byMethod(b: Book, p: Period): { name: string; cents: number }[] {
  const m = new Map<string, number>(), add = (k: string, v: number) => m.set(k, (m.get(k) ?? 0) + v), inside = (d: string) => d >= p.from && d <= p.to, seen = new Set<string>(), old = cash(b).moves
  for (const s of saleEvents(b)) { if (seen.has(s.sale)) continue; seen.add(s.sale); const rows = paymentsOf(b, s.sale), back = b.reversalOf(s.sale), on = back && b.get('transactions', back.correction_transaction_id)!.occurred_on
    if (!rows.length) { for (const x of old) if (x.id === s.sale && inside(x.date)) add(finOf(b, s.sale).method ?? '', x.cents); continue }
    for (const x of rows) if (x.status === 'received') { const v = x.way === 'in' ? x.cents : -x.cents; if (inside(x.paid_on!)) add(x.method, v); if (on && inside(on)) add(x.method, -v) } }
  for (const i of incomeEvents(b)) if (i.kind === 'income' && !seen.has(i.income)) { seen.add(i.income); for (const x of old) if (x.id === i.income && inside(x.date)) add(finOf(b, i.income).method ?? '', x.cents) }
  return [...m].filter(x => x[1]).sort((x, y) => y[1] - x[1]).map(([k, cents]) => ({ name: methodEn(k) || 'Not recorded', cents }))
}
