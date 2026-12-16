// The collection as a portfolio, and the price history of each card. It reads the prices that Market Research already keeps and never makes one up.
// A purchase cost or a finished sale is never touched. Different kinds of price are never joined in one line.
import { HELD, type Book, type Row } from './book'
import { kept1 } from './accounts'
import { GAME, gameOf } from './labels'
import { weak } from './reconcile'
import { SOURCES, ago, estimate, euros, evidence, money, pricesOf, productUrl, subjectOf, targets, trackOf, verified, type Evidence, type Source } from './research'
import { today } from './store'
const sum = (l: number[]) => l.reduce((a, b) => a + b, 0)
export const keyOf = (version: string, track: string, label?: string | null) => `${version}|${track}${label ? `|${label}` : ''}`
export const readKey = (key: string): [version: string, track: string, label: string | null] => { const [v, t, l] = key.split('|'); return [v, t, l ?? null] }
/** A BGS 10 is a Pristine or a Black Label, and the two never share a price. */
export const labelOf = (track: string, label?: string | null) => track === 'BGS 10' ? label || 'Pristine' : null

// ---------------------------------------------------------------- one observation, with where it comes from and how far it can be trusted
export type Observation = { id: string; source: string; on: string; at: string; kind: string; what: string; amount: string; currency: string; cents: number | null; rate: string; url: string | null; trust: 'High' | 'Medium' | 'Low'; why: string; note: string }
const sourceName = (s: string) => SOURCES[s as Source]?.name ?? s
function trustOf(e: Evidence): [Observation['trust'], string] { const old = e.on < ago(180); if (e.kind === 'sale') return verified(e) ? [old ? 'Medium' : 'High', old ? 'A verified sale, but more than six months old' : 'A completed sale with its own link'] : ['Low', 'A sale without a link, so it cannot be checked again']; if (e.kind === 'asking') return ['Low', 'What a seller wants. Nobody paid it yet']; if (e.kind === 'estimate') return ['Medium', 'A value calculated by the site, not a sale']; return ['Medium', 'A published reference, not a sale'] }
export const KIND_NAME: Record<string, string> = { sale: 'Completed sale', asking: 'Asking price', estimate: 'Estimated market value', guide: 'Price guide' }
/** Everything known about the price of one exact card and grade, newest first. */
export function observations(b: Book, key: string): Observation[] {
  const [version, track, label] = readKey(key), out: Observation[] = []
  const game = subjectOf(b, version)?.game ?? 'pokemon'; if (track === 'raw') for (const p of pricesOf(b, version)) { const url = p.url ?? (p.product_id ? productUrl(game, p.product_id) : null), add = (f: string, kind: string, what: string, trust: Observation['trust'], why: string) => { if (p[f] != null) out.push({ id: p.id + f, source: 'Cardmarket', on: p.updated_at.slice(0, 10), at: p.created_at, kind, what, amount: money(p[f], 'EUR'), currency: 'EUR', cents: p[f], rate: '', url, trust, why, note: p.via + (p.foil ? ', foil version' : '') }) }; add('trend', 'guide', 'Price trend', 'Medium', 'All languages and conditions of the card together'); add('low', 'asking', 'Lowest listing', 'Low', 'The cheapest copy on sale, in any condition or language') }
  for (const e of evidence(b, version, track)) if (track !== 'BGS 10' || (e.label ?? null) === label) { const [trust, why] = trustOf(e); out.push({ id: e.id, source: sourceName(e.source), on: e.on, at: e.created_at, kind: e.kind, what: KIND_NAME[e.kind], amount: money(e.amount_minor, e.currency_code), currency: e.currency_code, cents: euros(e), rate: e.currency_code === 'EUR' ? '' : e.eur_per_unit == null ? 'No exchange rate' : `${e.eur_per_unit} €, ${e.rate_note ?? ''}`.replace(/, $/, ''), url: e.url, trust, why, note: e.note ?? '' }) }
  return out.sort((x, y) => x.on < y.on ? 1 : x.on > y.on ? -1 : x.at < y.at ? 1 : -1)
}

// ---------------------------------------------------------------- the main line of a card
/** One point of the main price line. `at` is when the app learned it, `on` the day it belongs to. */
export type Point = { id: string; on: string; at: string; cents: number; n: number }
export const LINE = (track: string) => track === 'raw' ? 'Cardmarket price trend' : 'Middle price of verified sales'
/** Ungraded: the Cardmarket trend. Graded: the middle price of at least three verified sales, worked out again with every sale you add. */
export function series(b: Book, key: string): Point[] {
  const [version, track, label] = readKey(key)
  if (track === 'raw') return pricesOf(b, version).filter(p => p.trend != null).map(p => ({ id: p.id as string, on: p.updated_at.slice(0, 10) as string, at: p.created_at as string, cents: p.trend as number, n: 0 })).sort((x, y) => x.at < y.at ? -1 : x.at > y.at ? 1 : 0)
  const all = evidence(b, version, track).filter(e => e.kind === 'sale').sort((x, y) => x.created_at < y.created_at ? -1 : 1), out: Point[] = []
  all.forEach((e, i) => { const r = estimate(all.slice(0, i + 1), track, label, new Date(e.created_at).toLocaleDateString('sv')); if (r.cents != null) out.push({ id: e.id, on: e.created_at.slice(0, 10), at: e.created_at, cents: r.cents, n: r.sales.length }) }); return out
}
/** The line as it would have stood on past days, for charts and changes: for graded cards from the day of each sale, not the day you wrote it down. */
export function history(b: Book, key: string): Point[] {
  const [version, track, label] = readKey(key); if (track === 'raw') { const m = new Map<string, Point>(); for (const p of series(b, key)) m.set(p.on, p); return [...m.values()].sort((x, y) => x.on < y.on ? -1 : 1) }
  const all = evidence(b, version, track).filter(e => e.kind === 'sale'), out: Point[] = []; for (const on of [...new Set(all.map(e => e.on))].sort()) { const r = estimate(all, track, label, on); if (r.cents != null) out.push({ id: on, on, at: on, cents: r.cents, n: r.sales.length }) } return out
}
export type Now = { cents: number | null; on: string; kind: string; source: string; old: boolean; text: string }
/** The price today. A graded card without enough sales has none, and says why. */
export function priceNow(b: Book, key: string): Now {
  const [version, track, label] = readKey(key); if (track === 'raw') { const p = pricesOf(b, version).find(x => x.trend != null); return p ? { cents: p.trend, on: p.updated_at.slice(0, 10), kind: 'guide', source: 'Cardmarket', old: p.updated_at.slice(0, 10) < ago(30), text: 'Price trend, all languages and conditions together' } : { cents: null, on: '', kind: '', source: '', old: false, text: 'No price retrieved yet.' } }
  const e = estimate(evidence(b, version, track), track, label); return e.cents == null ? { cents: null, on: '', kind: '', source: '', old: false, text: e.text } : { cents: e.cents, on: e.sales.reduce((a, s) => s.on > a ? s.on : a, ''), kind: 'sale', source: [...new Set(e.sales.map(s => sourceName(s.source)))].join(', '), old: false, text: `Middle price of ${e.sales.length} verified sales` }
}
export const SPANS: [string, number][] = [['7 days', 7], ['30 days', 30], ['90 days', 90], ['6 months', 182], ['1 year', 365]]
export type Change = { cents: number; pct: number; from: number; on: string } | null
/** How far back a stored price may lie from the wanted day before it stops being a fair comparison. */
const slack = (days: number) => Math.max(3, Math.round(days * .2))
/** Against the last price stored on or just before that day. Without one there is no change to show, and none is estimated. */
export function changeOver(points: { on: string; cents: number }[], days: number, now = points.at(-1), day = today()): Change { if (!now) return null; const want = ago(days, day), was = points.filter(p => p.on <= want).at(-1); if (!was || was.on < ago(days + slack(days), day) || was.on >= now.on || !was.cents) return null; return { cents: now.cents - was.cents, pct: 100 * (now.cents - was.cents) / was.cents, from: was.cents, on: was.on } }
/** Evenly spaced days for a chart. Between two stored prices the earlier one counts, and nothing is drawn before the first. */
export function sample(points: { on: string; cents: number }[], days: number, n = 24, day = today()): { on: string; cents: number }[] { if (!points.length) return []; const start = points[0].on > ago(days, day) ? points[0].on : ago(days, day), len = Math.round((Date.parse(day) - Date.parse(start)) / 864e5), k = Math.min(n, len); if (k < 1) return [{ on: day, cents: points.at(-1)!.cents }]; return Array.from({ length: k + 1 }, (_, i) => { const on = ago(Math.round(len * (1 - i / k)), day); return { on, cents: (points.filter(p => p.on <= on).at(-1) ?? points[0]).cents } }) }

// ---------------------------------------------------------------- the portfolio
export type Holding = { key: string; version: string; track: string; name: string; set: string; number: string; language: string; game: string; graded: boolean; items: string[]; value: number; priced: number; cost: number; costValue: number; known: number; gain: number; pct: number | null; month: number | null; monthPct: number | null; on: string }
const valueAt = (b: Book, item: string, day: string) => b.value(item, day)?.eur_cents as number | undefined
export const holdings = kept1((b: Book): Holding[] => targets(b).concat(archived(b)).map(t => {
  const s = subjectOf(b, t.version)!, month = ago(30); let value = 0, priced = 0, cost = 0, known = 0, costValue = 0, gain = 0, was = 0, is = 0, both = 0, on = ''
  for (const id of t.items) { const i = b.get('inventory_items', id)!, v = b.value(id), full = i.cost_is_known && !weak(b, id); if (full) { cost += i.total_cost_cents; known++ } if (v) { value += v.eur_cents; priced++; if (v.valued_at > on) on = v.valued_at; if (full) { gain += v.eur_cents - i.total_cost_cents; costValue += i.total_cost_cents } const w = valueAt(b, id, month); if (w != null) { was += w; is += v.eur_cents; both++ } } }
  return { key: keyOf(t.version, t.track, labelOf(t.track, b.get('card_copies', t.items[0])?.grade_label)), version: t.version, track: t.track, name: s.name, set: s.set, number: s.number, language: s.language, game: s.gameName, graded: t.track !== 'raw', items: t.items, value, priced, cost, costValue, known, gain, pct: costValue ? 100 * gain / costValue : null, month: both ? is - was : null, monthPct: both && was ? 100 * (is - was) / was : null, on: on.slice(0, 10) }
}))
/** Archived cards are still yours and count in your collection value, so they count here too. */
function archived(b: Book): { key: string; version: string; track: string; items: string[] }[] { return b.all('inventory_items').filter(i => i.item_kind === 'card' && HELD.includes(i.status) && i.archived_at).flatMap(i => { const version = b.get('card_copies', i.id)?.card_version_id; return version ? [{ key: '', version, track: trackOf(b, i.id), items: [i.id] }] : [] }) }
export type Group = { name: string; n: number; priced: number; value: number; cost: number; gain: number; pct: number | null; share: number }
export type Portfolio = { value: number; cost: number; gain: number; gainPct: number | null; realised: number; roi: number | null; noValue: number; noCost: number; games: Group[]; kinds: Group[]; cards: Holding[]; shares: { top1: number; top5: number; top10: number }; oldest: string; newest: string }
/** The same totals as Home: they come from the same figures. */
export const portfolio = kept1((b: Book): Portfolio => {
  const f = b.figures(), cards = holdings(b).slice().sort((x, y) => y.value - x.value), box = { n: 0, priced: 0, value: 0, cost: 0, costValue: 0, gain: 0 }, sealed = new Map<string, typeof box>(), all = { ...box }
  for (const i of b.all('inventory_items')) if (i.item_kind === 'sealed' && HELD.includes(i.status)) { const g = GAME[gameOf(b.get('sealed_products', b.get('sealed_units', i.id)?.sealed_product_id))] ?? GAME.other, v = b.value(i.id)?.eur_cents as number | undefined, full = i.cost_is_known && !weak(b, i.id); for (const o of [all, sealed.get(g) ?? sealed.set(g, { ...box }).get(g)!]) { o.n++; if (full) o.cost += i.total_cost_cents; if (v != null) { o.value += v; o.priced++; if (full) { o.gain += v - i.total_cost_cents; o.costValue += i.total_cost_cents } } } }
  const group = (name: string, l: Holding[], s?: typeof box): Group => { const value = sum(l.map(h => h.value)) + (s?.value ?? 0), gain = sum(l.map(h => h.gain)) + (s?.gain ?? 0), base = sum(l.map(h => h.costValue)) + (s?.costValue ?? 0); return { name, n: sum(l.map(h => h.items.length)) + (s?.n ?? 0), priced: sum(l.map(h => h.priced)) + (s?.priced ?? 0), value, cost: sum(l.map(h => h.cost)) + (s?.cost ?? 0), gain, pct: base ? 100 * gain / base : null, share: f.collection_value_cents ? 100 * value / f.collection_value_cents : 0 } }
  const names = [...new Set([...Object.values(GAME).filter(g => g !== GAME.other), ...cards.map(c => c.game), ...sealed.keys()])], top = (n: number) => f.collection_value_cents ? 100 * sum(cards.slice(0, n).map(c => c.value)) / f.collection_value_cents : 0, days = cards.map(c => c.on).filter(Boolean).sort()
  return { value: f.collection_value_cents, cost: f.current_acquisition_cost_cents, gain: f.unrealised_profit_cents, gainPct: f.unrealised_profit_percent, realised: f.realised_profit_cents, roi: f.overall_roi_percent, noValue: f.items_without_value, noCost: f.items_without_known_cost, games: names.map(g => group(g, cards.filter(c => c.game === g), sealed.get(g))).filter(g => g.n), kinds: [group('Ungraded cards', cards.filter(c => !c.graded)), group('Graded cards', cards.filter(c => c.graded)), group('Sealed products', [], all)].filter(g => g.n), cards, shares: { top1: top(1), top5: top(5), top10: top(10) }, oldest: days[0] ?? '', newest: days.at(-1) ?? '' }
})
/** Month by month or year by year: what the cards gained on paper, and what sales really brought. */
export type Step = { name: string; end: string; value: number; cost: number; paper: number; sold: number; total: number; pct: number | null }
export function performance(b: Book, by: 'month' | 'year', n = 12, day = today()): Step[] {
  const first = b.all('transactions').reduce((a, t) => t.occurred_on < a ? t.occurred_on : a, day).slice(0, 7), ends: [string, string][] = [], [y, m] = day.split('-').map(Number); if (by === 'month') for (let i = n; i >= 0; i--) { const k = new Date(Date.UTC(y, m - 1 - i, 1)).toISOString().slice(0, 7); ends.push([k, new Date(Date.UTC(y, m - i, 0)).toISOString().slice(0, 10)]) } else for (let i = n; i >= 0; i--) ends.push([String(y - i), `${y - i}-12-31`])
  const sold = new Map<string, number>(); for (const r of b.monthly()) { const k = by === 'month' ? r.month : r.month.slice(0, 4); sold.set(k, (sold.get(k) ?? 0) + r.realised_profit_cents) }
  const at = ends.map(([name, end]) => ({ name, end: end > day ? day : end, v: b.valueOn(end > day ? day : end) })); return at.slice(1).map((x, i) => { const paper = x.v.gain - at[i].v.gain, s = sold.get(x.name) ?? 0, base = Math.max(at[i].v.cost, x.v.cost); return { name: x.name, end: x.end, value: x.v.value, cost: x.v.cost, paper, sold: s, total: paper + s, pct: base ? 100 * (paper + s) / base : null } }).filter(x => x.name >= first.slice(0, x.name.length))
}
/** Change of the whole collection, only for items you had and that had a price on both days. Buying or selling does not count as a gain. */
export function totalChange(b: Book, days: number, day = today()): (NonNullable<Change> & { n: number }) | null { const want = ago(days, day); let was = 0, is = 0, n = 0; for (const i of b.all('inventory_items')) { if (!HELD.includes(i.status) || i.acquired_on > want) continue; const w = valueAt(b, i.id, want), v = b.value(i.id)?.eur_cents; if (w == null || v == null) continue; was += w; is += v; n++ } return n && was ? { cents: is - was, pct: 100 * (is - was) / was, from: was, on: want, n } : null }

// ---------------------------------------------------------------- watchlist
export type Watch = { id: string; card_version_id: string; track: string; label: string | null; target_cents: number | null; note: string | null; created_at: string; deleted_at: string | null }
export const watchKey = (w: Watch) => keyOf(w.card_version_id, w.track, w.label)
export const watched = (b: Book): Watch[] => (b.all('watchlist') as Row[] as Watch[]).filter(w => !w.deleted_at).sort((x, y) => x.created_at < y.created_at ? 1 : -1)
/** Every exact card whose price is followed: the ones you own and the ones you watch. */
export const followed = (b: Book): string[] => [...new Set([...holdings(b).map(h => h.key), ...watched(b).map(watchKey)])]
/** Ungraded cards that Cardmarket can price. */
export const rawVersions = (b: Book): string[] => [...new Set([...followed(b)].map(readKey).filter(([, t]) => t === 'raw').map(([v]) => v))]
/** Cards whose newest Cardmarket trend is not in the inventory yet. */
export function newer(b: Book): { item: string; cents: number; on: string; mine: boolean }[] { const out: ReturnType<typeof newer> = []; for (const h of holdings(b)) if (!h.graded) { const p = pricesOf(b, h.version).find(x => x.trend != null); if (p) for (const id of h.items) { const v = b.value(id); if (v?.eur_cents !== p.trend && (!v || v.valued_at < p.created_at)) out.push({ item: id, cents: p.trend, on: p.updated_at.slice(0, 10), mine: v?.source_code === 'own' }) } } return out }
