// The sums behind New Sale, Quick Sell and the calculators. One copy, so every screen shows the same answer.
import { percent, share } from './book'
/** "12,50", "1.250,00", "€12.5" → cents. null = empty or not an amount. */
export function cents(text: string): number | null {
  let t = text.replace(/[€\s]/g, ''); if (!t) return null
  if (/^\d{1,3}([.,]\d{3})+([.,]\d{1,2})?$/.test(t) && !/^\d+[.,]\d{1,2}$/.test(t)) { const m = t.match(/[.,]\d{1,2}$/), tail = m && !/[.,]\d{3}$/.test(t) ? m[0] : ''; t = t.slice(0, t.length - tail.length).replace(/[.,]/g, '') + tail }
  t = t.replace(',', '.'); if (!/^\d{1,9}(\.\d{1,2})?$|^\.\d{1,2}$/.test(t)) return null
  const [a, b = ''] = t.split('.'); return +(a || 0) * 100 + +b.padEnd(2, '0')
}
export const pct = (text: string) => { const t = text.trim().replace(',', '.').replace('%', ''); return /^\d{1,3}(\.\d{1,2})?$/.test(t) ? +t : null }
export const part = (amount: number, p: number) => Math.round(amount * Math.round(p * 100) / 10000)
/** An amount typed as € or as % of something */
export type Either = { mode: '€' | '%'; text: string }
export const either = (e: Either, of: number) => e.mode === '€' ? cents(e.text) ?? 0 : part(of, pct(e.text) ?? 0)
export type Line = { item_id: string; price: number | null; cost: number; costKnown: boolean; market: number | null }
export type Costs = { discount: number; charged: number; shipping: number; fee: number; other: number }
export function totals(lines: Line[], c: Costs) {
  const list = lines.map(l => l.price ?? 0), price = list.reduce((a, b) => a + b, 0), discount = Math.min(c.discount, price), off = share(discount, list)
  const items = price - discount, net = items + c.charged - c.fee - c.shipping - c.other, cost = lines.reduce((a, l) => a + l.cost, 0), known = lines.every(l => l.costKnown)
  return { price, discount, off, items, net, cost, known, profit: known ? net - cost : null, roi: known ? percent(net - cost, cost) : null, market: lines.reduce((a, l) => a + (l.market ?? 0), 0), priced: lines.length > 0 && lines.every(l => l.price != null) }
}
/** Lowest price that still reaches a profit target, after a percentage fee. */
export const priceFor = (cost: number, target: number, feePercent: number, c: { charged: number; shipping: number; other: number }) => feePercent >= 100 ? null : Math.max(0, Math.ceil((cost + part(cost, target) + c.shipping + c.other - c.charged) / (1 - feePercent / 100)))
