// Grading: what each card costs to grade, how shared costs are divided, and the totals for the dashboard. Everything is worked out from the saved records.
import { PARTS, share, type Book, type Row } from './book'
import type { Item } from '../screens/parts'
import { cents } from './sale'
export type Part = typeof PARTS[number]
export type Costs = Record<Part, number>
export const STAGE: Record<string, string> = { preparing: 'Preparing', sent: 'Sent', received: 'Received by Grading Company', grading: 'Grading in Progress', completed: 'Completed', shipped_back: 'Shipped Back', returned: 'Returned' }
export const STONE: Record<string, string> = { preparing: 't-mist', sent: 't-cyan', received: 't-cyan', grading: 't-violet', completed: 't-violet', shipped_back: 't-warning', returned: 't-gain' }
export type Split = 'equal' | 'declared' | 'fees' | 'manual'
export const SPLIT: Record<Split, string> = { equal: 'Equally between all cards', declared: 'By declared value', fees: 'By grading fee', manual: 'By hand, per card' }
export const none = (): Costs => ({ fee: 0, extra: 0, shipping: 0, insurance: 0, other: 0 }), totalOf = (c: Costs) => PARTS.reduce((a, p) => a + c[p], 0)
/** Confirmed grading costs of one card. An older "Grading" expense counts as a fee. */
export function gradingOf(b: Book, item: string): Costs { const c = none(); for (const e of b.by('additional_expenses', 'item_id', item)) if (e.category_code === 'grading') c[(e.grading_part ?? 'fee') as Part] += e.amount_cents; return c }
/** Expenses added to a card that have nothing to do with grading. */
const elsewhere = (b: Book, item: string) => b.by('additional_expenses', 'item_id', item).filter(e => e.category_code !== 'grading').reduce((a, e) => a + e.amount_cents, 0)
/** Original purchase + grading + anything else = the cost used for every sale. */
export function investment(b: Book, i: Item) { const parts = gradingOf(b, i.id), grading = totalOf(parts), more = elsewhere(b, i.id); return { parts, grading, more, original: i.cost - grading - more, total: i.cost, known: i.costKnown } }
export const companyOf = (r: Row) => r.company_code === 'Other' ? r.company_name || 'Other' : r.company_code
export const submissions = (b: Book) => b.all('grading_submissions').filter(s => !s.deleted_at).map((s, n) => [s, n] as const).sort((x, y) => x[0].submitted_on < y[0].submitted_on ? 1 : x[0].submitted_on > y[0].submitted_on ? -1 : y[1] - x[1]).map(x => x[0])
export const entryCosts = (e: Row): Costs => ({ fee: e.fee_cents, extra: e.extra_cents, shipping: e.shipping_cents, insurance: e.insurance_cents, other: e.other_cents })
/** What a submission really added to one card. */
export function bookedOf(b: Book, submission: string, item: string): Costs { const c = none(); for (const x of b.by('additional_expenses', 'item_id', item)) if (x.submission_id === submission) c[x.grading_part as Part] += x.amount_cents; return c }
/** The whole bill of a submission. */
export const billOf = (b: Book, s: Row) => b.entries(s.id).reduce((a, e) => a + e.fee_cents + e.extra_cents, 0) + s.ship_to_cents + s.ship_back_cents + s.insurance_cents + s.other_cents
/** What a submission added as a general expense, because the card was already sold when its costs changed. */
export const lateOf = (b: Book, s: string) => b.by('additional_expenses', 'submission_id', s).filter(e => !e.item_id).reduce((a, e) => a + e.amount_cents, 0)
export const lastEntry = (b: Book, item: string) => b.by('grading_entries', 'item_id', item).filter(e => !e.removed_at && b.get('grading_submissions', e.submission_id)?.status === 'returned').at(-1)

// ---------------------------------------------------------------- the cost form
export type CardCost = { id: string; item_id: string; fee: string; declared: string; extra: string; shipping: string; insurance: string; other: string }
export type Form = { ship_to: string; ship_back: string; insurance: string; other: string; split: Split; cards: CardCost[] }
export type Rowed = Costs & { item_id: string | null; id: string; billed_fee?: number; billed_extra?: number }
const c0 = (t: string) => cents(t) ?? 0, bad = (t: string) => !!t.trim() && cents(t) == null
const SHARED = ['shipping', 'insurance', 'other'] as const
export const pools = (f: Form) => ({ shipping: c0(f.ship_to) + c0(f.ship_back), insurance: c0(f.insurance), other: c0(f.other) })
/** Divides the shared costs. Cards in "locked" were sold: they keep their amounts and the rest is divided between the others. */
export function divide(f: Form, locked: Map<string, Costs> = new Map()): { rows: Rowed[]; left: Record<typeof SHARED[number], number>; equalAnyway: boolean } {
  const pool = pools(f), rows: Rowed[] = f.cards.map(c => ({ id: c.id, item_id: c.item_id, ...(locked.get(c.item_id) ?? { ...none(), fee: c0(c.fee), extra: c0(c.extra) }) })), free = rows.filter(r => !locked.has(r.item_id!)), late: Rowed = { id: 'late', item_id: null, ...none() }, left = { shipping: 0, insurance: 0, other: 0 }
  const weight = free.map(r => { const c = f.cards.find(c => c.id === r.id)!; return f.split === 'declared' ? c0(c.declared) : f.split === 'fees' ? c0(c.fee) : 1 })
  for (const k of SHARED) {
    const rest = pool[k] - rows.filter(r => locked.has(r.item_id!)).reduce((a, r) => a + r[k], 0)
    if (!free.length || rest < 0) { late[k] = rest; continue }
    if (f.split === 'manual') { for (const r of free) r[k] = c0(f.cards.find(c => c.id === r.id)![k]); left[k] = rest - free.reduce((a, r) => a + r[k], 0) } else share(rest, weight).forEach((v, n) => { free[n][k] = v })
  }
  // a fee that changed after the card was sold cannot be added to that card any more
  for (const c of f.cards) if (locked.has(c.item_id)) { const r = rows.find(r => r.id === c.id)!; r.billed_fee = c0(c.fee); r.billed_extra = c0(c.extra); late.fee += c0(c.fee) - locked.get(c.item_id)!.fee; late.extra += c0(c.extra) - locked.get(c.item_id)!.extra }
  return { rows: totalOf(late) || SHARED.some(k => late[k]) ? [...rows, late] : rows, left, equalAnyway: ['declared', 'fees'].includes(f.split) && !weight.some(Boolean) && free.length > 1 }
}
export function formProblem(f: Form, d: ReturnType<typeof divide>): string {
  if ([f.ship_to, f.ship_back, f.insurance, f.other, ...f.cards.flatMap(c => [c.fee, c.declared, c.extra, ...(f.split === 'manual' ? [c.shipping, c.insurance, c.other] : [])])].some(bad)) return 'Write the amounts like 12.50.'
  const k = SHARED.find(k => d.left[k]); return k ? `The ${k === 'other' ? 'additional fees' : k} you shared by hand must add up to the total. ${d.left[k] > 0 ? `${(d.left[k] / 100).toFixed(2)} € is not shared yet.` : `It is ${(-d.left[k] / 100).toFixed(2)} € too much.`}` : ''
}

// ---------------------------------------------------------------- dashboard
export function stats(b: Book, list: Item[]) {
  let submitted = 0, away = 0, expected = 0, open = 0; for (const s of submissions(b)) { const n = b.entries(s.id).length; if (s.status !== 'preparing') submitted += n; if (!['preparing', 'returned'].includes(s.status)) away += n; if (s.status !== 'returned') { open++; expected += billOf(b, s) } }
  let spent = 0, shipping = 0; for (const e of b.all('additional_expenses')) if (e.category_code === 'grading') { spent += e.amount_cents; if (e.grading_part === 'shipping') shipping += e.amount_cents }
  const graded = list.filter(i => i.graded), held = graded.filter(i => i.held), sold = graded.filter(i => i.status === 'sold' && i.gain != null), priced = held.filter(i => i.value != null), add = (l: Item[], f: (i: Item) => number) => l.reduce((a, i) => a + f(i), 0)
  return { submitted, away, open, expected, spent, shipping, cards: held.length, invested: add(held.filter(i => i.costKnown), i => i.cost), unknown: held.filter(i => !i.costKnown).length, value: add(priced, i => i.value!), unpriced: held.length - priced.length, unrealised: add(held.filter(i => i.gain != null), i => i.gain!), realised: add(sold, i => i.gain!), soldCount: graded.filter(i => i.status === 'sold').length, any: graded.length > 0 || submissions(b).length > 0 || spent !== 0 }
}
