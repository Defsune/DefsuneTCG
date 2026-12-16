// How a sale was paid, one record for each payment. A sale can have several: part in cash, part by transfer, part in cards.
// A payment never changes the sale: revenue, profit and VAT are the same whatever the buyer paid with.
import type { Book } from './book'
const sum = (l: number[]) => l.reduce((a, b) => a + b, 0)
/** [English, Spanish]. The first eight are offered for a sale. */
export const METHODS: Record<string, [string, string]> = { cash: ['Cash', 'Efectivo'], trade: ['Trade', 'Permuta (cartas)'], transfer: ['Bank Transfer', 'Transferencia bancaria'], bizum: ['Bizum', 'Bizum'], card: ['Card Payment', 'Tarjeta'], paypal: ['PayPal', 'PayPal'], marketplace: ['Marketplace Payment', 'Cobro a través de la plataforma'], other: ['Other', 'Otro'], balance: ['Marketplace balance', 'Saldo de la plataforma'] }
export const SALE_METHODS = Object.keys(METHODS).filter(k => k !== 'balance')
const said = (n: 0 | 1) => (m?: string | null) => (m ?? '').split('+').filter(Boolean).map(k => METHODS[k]?.[n] ?? k).join(' + ')
/** "cash+transfer" → "Cash + Bank Transfer" */
export const methodEn = said(0), methodEs = said(1)
export type Payment = { id: string; transaction_id: string; way: 'in' | 'out'; method: string; cents: number; paid_on: string | null; status: 'received' | 'pending'; note: string | null; trade_id: string | null; created_at: string; voided_at: string | null; void_reason: string | null }
export const payOp = (v: Omit<Payment, 'voided_at' | 'void_reason' | 'created_at'>) => ({ operation_type: 'record.create', payload: { table: 'payments', values: { ...v, created_at: new Date().toISOString(), voided_at: null, void_reason: null } } })
export const everyPayment = (b: Book, id: string) => b.by('payments', 'transaction_id', id) as Payment[]
export const paymentsOf = (b: Book, id: string) => everyPayment(b, id).filter(p => !p.voided_at)
/** Other side of a trade: the sale of the cards you gave, or the purchase of the cards you received. */
export const otherSide = (b: Book, id: string) => paymentsOf(b, id).find(p => p.trade_id)?.trade_id ?? null
/** The way money normally moves, and how much, as the record stands now. */
export function dueOf(b: Book, id: string): { way: 'in' | 'out'; cents: number } {
  const fix = sum(b.by('transaction_corrections', 'original_transaction_id', id).filter(c => c.correction_type === 'amount').map(c => c.difference_cents)), s = b.get('sales', id), p = b.get('purchases', id), t = b.get('trades', id)
  if (s) return { way: 'in', cents: s.items_cents + s.shipping_charged_cents + fix }; if (p) return { way: 'out', cents: p.items_cents + p.shipping_cents + p.fees_cents + fix }
  if (t) return { way: t.cash_received_cents ? 'in' : 'out', cents: t.cash_received_cents + t.cash_paid_cents }; return { way: 'in', cents: 0 }
}
export type PayState = { pay: 'paid' | 'partial' | 'pending'; got: number; left: number; on: string | null; method: string; rows: Payment[] }
/** What the payments of a record say together. Undefined: none were recorded. */
export function payState(b: Book, id: string): PayState | undefined {
  const rows = paymentsOf(b, id); if (!rows.length) return; const due = dueOf(b, id), in1 = rows.filter(p => p.status === 'received' && !(p.trade_id && !b.reversalOf(id) && b.reversalOf(p.trade_id))), got = sum(in1.map(p => p.way === due.way ? p.cents : -p.cents)), left = due.cents - got
  return { pay: left <= 0 ? 'paid' : got > 0 ? 'partial' : 'pending', got, left, on: in1.reduce((a, p) => (p.paid_on ?? '') > a ? p.paid_on! : a, '') || null, method: [...new Set(rows.map(p => p.method))].join('+'), rows }
}
/** Spain: a business cannot take or pay cash in an operation of €1,000 or more, also when it is paid in parts. Looked up on 16 December 2026. */
export const CASH_LIMIT = 100000
