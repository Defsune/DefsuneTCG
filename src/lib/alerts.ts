// Price alerts. An alert speaks once when its condition becomes true, and again only after it stopped being true in between.
// It looks at the prices the app really has. It cannot look while the app is closed.
import type { Book, Op } from './book'
import { changeOver, history, keyOf, labelOf, priceNow, readKey, series, type Point } from './portfolio'
import { euros, evidence, subjectOf, trackName, verified } from './research'
import { newId } from './store'
export type Type = 'above' | 'below' | 'up' | 'down' | 'move' | 'sale'
export const TYPES: Record<Type, [string, string]> = { above: ['Price above a target', 'Reaches this price or more'], below: ['Price below a target', 'Reaches this price or less'], up: ['Percentage increase', 'Rises by this much'], down: ['Percentage decrease', 'Falls by this much'], move: ['Significant movement', 'Moves this much in either direction'], sale: ['New verified sale', 'A completed sale with a link is added'] }
export type Alert = { id: string; card_version_id: string; track: string; label: string | null; type: Type; cents: number | null; percent: number | null; days: number | null; base_cents: number | null; notify: boolean; active: boolean; armed_at: string; created_at: string; deleted_at: string | null }
export type Event = { id: string; alert_id: string; at: string; cents: number; text: string; seen_at: string | null }
export const alertKey = (a: Alert) => keyOf(a.card_version_id, a.track, a.label)
export const alerts = (b: Book): Alert[] => (b.all('price_alerts') as Alert[]).filter(a => !a.deleted_at).sort((x, y) => x.created_at < y.created_at ? 1 : -1)
export const events = (b: Book): Event[] => (b.all('alert_events') as Event[]).slice().sort((x, y) => x.at < y.at ? 1 : -1)
export const unseen = (b: Book) => events(b).filter(e => !e.seen_at).length
const eur = (c: number) => new Intl.NumberFormat('en-IE', { style: 'currency', currency: 'EUR' }).format(c / 100), span = (d: number) => `in ${d} days`
export function alertText(a: Pick<Alert, 'type' | 'cents' | 'percent' | 'days'>): string { const p = `${a.percent}%`, w = a.days ? span(a.days) : 'since you set the alert'; return a.type === 'above' ? `${eur(a.cents!)} or more` : a.type === 'below' ? `${eur(a.cents!)} or less` : a.type === 'up' ? `Up ${p} ${w}` : a.type === 'down' ? `Down ${p} ${w}` : a.type === 'move' ? `Moves ${p} ${w}` : a.cents ? `New verified sale at ${eur(a.cents)} or less` : 'Any new verified sale' }
export type Draft = { key: string; type: Type; cents: number | null; percent: number | null; days: number | null; notify: boolean }
export function alertOp(b: Book, d: Draft): Op { const [v, t, l] = readKey(d.key), at = new Date().toISOString(), target = d.type === 'above' || d.type === 'below' || d.type === 'sale', pct = ['up', 'down', 'move'].includes(d.type); return { operation_type: 'record.create', payload: { table: 'price_alerts', values: { id: newId(), card_version_id: v, track: t, label: labelOf(t, l), type: d.type, cents: target ? d.cents : null, percent: pct ? d.percent : null, days: pct ? d.days : null, base_cents: pct && !d.days ? priceNow(b, d.key).cents : null, notify: d.notify, active: true, armed_at: at, created_at: at, deleted_at: null } } } }
export function alertProblem(b: Book, d: Draft): string { if ((d.type === 'above' || d.type === 'below') && !d.cents) return 'Write the price.'; if (['up', 'down', 'move'].includes(d.type) && !(d.percent && d.percent > 0 && d.percent <= (d.type === 'down' ? 100 : 1000))) return 'Write the percentage, such as 15.'; if (['up', 'down', 'move'].includes(d.type) && !d.days && priceNow(b, d.key).cents == null) return 'There is no price yet to count from. Choose a period instead.'; const same = alerts(b).some(a => a.active && alertKey(a) === d.key && a.type === d.type && a.cents === (d.cents ?? null) && a.percent === (d.percent ?? null) && a.days === (d.days ?? null)); return same ? 'You already have this alert.' : '' }

/** Is the condition true at one point of the price line? For a percentage, the line up to that point is used. */
function holds(a: Alert, p: Point, line: Point[]): { yes: boolean; text: string } {
  if (a.type === 'above') return { yes: p.cents >= a.cents!, text: `${eur(p.cents)}, your target was ${eur(a.cents!)} or more` }; if (a.type === 'below') return { yes: p.cents <= a.cents!, text: `${eur(p.cents)}, your target was ${eur(a.cents!)} or less` }
  const c = a.days ? changeOver(line.filter(x => x.on <= p.on), a.days, { on: p.on, cents: p.cents }, p.on) : a.base_cents ? { pct: 100 * (p.cents - a.base_cents) / a.base_cents, from: a.base_cents } : null; if (!c) return { yes: false, text: '' }
  const yes = a.type === 'up' ? c.pct >= a.percent! : a.type === 'down' ? -c.pct >= a.percent! : Math.abs(c.pct) >= a.percent!; return { yes, text: `${c.pct >= 0 ? 'Up' : 'Down'} ${Math.abs(c.pct).toFixed(1)}% ${a.days ? span(a.days) : 'since you set the alert'}, from ${eur(c.from)} to ${eur(p.cents)}` }
}
export type Check = { now: boolean; price: number | null; fired: { id: string; cents: number; text: string }[]; waits: string }
/** Goes through every price the app learned since the alert was set. A price that changes nothing never fires twice. */
export function check(b: Book, a: Alert): Check {
  const key = alertKey(a); if (a.type === 'sale') { const l = evidence(b, a.card_version_id, a.track).filter(e => verified(e) && (a.track !== 'BGS 10' || (e.label ?? null) === a.label) && e.created_at > a.armed_at && (!a.cents || (euros(e) ?? Infinity) <= a.cents)); return { now: false, price: null, waits: '', fired: l.filter(e => euros(e) != null).map(e => ({ id: `${a.id}:${e.id}`, cents: euros(e)!, text: `Sold for ${eur(euros(e)!)} on ${e.on}` })) } }
  const line = series(b, key), past = history(b, key), fired: Check['fired'] = []; let was = false; for (const p of line) { const r = holds(a, p, past.filter(x => x.on <= p.on)); if (p.at <= a.armed_at) { was = r.yes; continue } if (r.yes && !was) fired.push({ id: `${a.id}:${p.id}`, cents: p.cents, text: r.text }); was = r.yes }
  const last = line.at(-1); return { now: was, price: last?.cents ?? null, fired, waits: !last ? a.track === 'raw' ? 'Waits for a first price' : 'Waits for three verified sales' : a.days && !changeOver(past, a.days) ? `Waits for a price from ${a.days} days ago` : '' }
}
/** New events that are not stored yet. Each has a fixed name, so checking again never repeats one. */
export function pending(b: Book, at = new Date().toISOString()): { event: Event; alert: Alert; title: string }[] { const out: ReturnType<typeof pending> = []; for (const a of alerts(b)) if (a.active) for (const f of check(b, a).fired) if (!b.get('alert_events', f.id)) { const s = subjectOf(b, a.card_version_id); out.push({ alert: a, title: `${s?.name ?? 'Card'}${a.track === 'raw' ? '' : `, ${trackName(a.track)}`}`, event: { id: f.id, alert_id: a.id, at, cents: f.cents, text: f.text, seen_at: null } }) } return out }
export const eventOps = (l: Event[]): Op[] => l.map(values => ({ operation_type: 'record.create', payload: { table: 'alert_events', values } }))
