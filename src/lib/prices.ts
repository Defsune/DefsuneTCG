// Refreshing prices while the app is open. It asks the price source that Market Research already uses, asks each card at most once a day by itself,
// stores only what is new, and says what happened. Nothing runs while the app is closed, and a saved price is never called current.
import type { Book, Op } from './book'
import * as device from './device'
import { actAll, currentSpace, newId, onSpace } from './store'
import { SOURCES, ago, applyOps, cardmarket, evidence, fileOf, lastCheck, loadMarket, pricesOf, subjectOf, type Got, type Source } from './research'
import { followed, newer, priceNow, rawVersions, readKey, type Observation } from './portfolio'
export type Often = 'off' | 'day' | 'week'
export type Settings = { often: Often; use: boolean; notify: boolean; move: number; v: number }
export const DEFAULT: Settings = { often: 'day', use: false, notify: false, move: 15, v: 2 }
/** What happened the last time a card was asked for, and the last time it worked. */
export type Seen = { at: string; ok: boolean; why: string; okAt?: string; failed?: boolean }
export type Last = { at: string; by: 'app' | 'you'; asked: number; got: number; changed: number; failed: number; skipped: number; stopped: boolean; note: string }
export type State = { ready: boolean; settings: Settings; seen: Record<string, Seen>; runs: Last[]; queued: boolean; pause: { until: string; why: string } | null; busy: { now: number; of: number } | null }
const START: State = { ready: false, settings: DEFAULT, seen: {}, runs: [], queued: false, pause: null, busy: null }
let state = START, halt = false; const ls = new Set<() => void>(), tell = (c: Partial<State>) => { state = { ...state, ...c }; ls.forEach(f => f()) }, k = (n: string) => `prices-${n}-${currentSpace()}`, put = (n: string, v: unknown) => device.setMeta(k(n), v).catch(() => {})
export const priceState = () => state
export const onPrices = (f: () => void) => { ls.add(f); return () => { ls.delete(f) } }
export async function loadPriceState() {
  const [settings, seen, last, runs, queued, pause] = await Promise.all(['settings', 'seen', 'last', 'runs', 'queued', 'pause'].map(n => device.getMeta<any>(k(n)))).catch(() => []) as any[]
  // the first version had no daily refresh of its own. It is on from now on, and can be switched off
  const s: Settings = { ...DEFAULT, ...settings, ...(settings && !settings.v ? { often: settings.often === 'week' ? 'week' : 'day', v: 2 } : {}) }
  tell({ ready: true, settings: s, seen: seen ?? {}, runs: runs ?? (last?.at ? [{ by: 'you', skipped: 0, note: '', ...last }] : []), queued: !!queued, pause: pause ?? null })
}
onSpace(() => { halt = true; tell(START); void loadPriceState() })
export async function saveSettings(c: Partial<Settings>) { const settings = { ...state.settings, ...c }; tell({ settings }); await put('settings', settings) }
const queue = async (queued: boolean) => { tell({ queued }); await put('queued', queued || undefined) }
export const stopUpdate = () => { halt = true }
/** The last refresh that really brought prices. */
export const lastGood = () => state.runs.find(r => r.got > 0)

// ---------------------------------------------------------------- when a card may be asked for
const HOUR = 36e5
/** By itself: once in this time. Asked by you: not again within the hour, because the source has new figures only once a day. */
export const EVERY: Record<Often, number> = { off: Infinity, day: 24 * HOUR, week: 168 * HOUR }, REST = HOUR
/** The last time this card was really asked for, also from Market Research. */
const askedAt = (b: Book, v: string) => Math.max(Date.parse(state.seen[v]?.at ?? '') || 0, Date.parse(pricesOf(b, v)[0]?.created_at ?? '') || 0)
const failedLast = (v: string) => !!state.seen[v]?.failed
const pausedUntil = () => state.pause && Date.parse(state.pause.until) > Date.now() ? state.pause : null
export const due = (b: Book, every = EVERY[state.settings.often]): string[] => every === Infinity ? [] : rawVersions(b).filter(v => Date.now() - askedAt(b, v) >= (failedLast(v) ? Math.min(every, REST) : every))
export const dueNow = (b: Book) => !pausedUntil() && due(b).length > 0
/** When the next refresh by itself is due. Empty when it is switched off or there is nothing to ask for. */
export function nextAt(b: Book): string { const every = EVERY[state.settings.often], l = rawVersions(b); if (every === Infinity || !l.length) return ''; const t = Math.min(...l.map(v => askedAt(b, v) + (failedLast(v) ? Math.min(every, REST) : every))); return new Date(Math.max(t, Date.now(), Date.parse(pausedUntil()?.until ?? '') || 0)).toISOString() }

type Good = Extract<Got, { ok: true }>
const FIGURES = ['low', 'trend', 'avg', 'avg1', 'avg7', 'avg30'] as const
const equal = (p: any, g: Good) => !!p && FIGURES.every(f => (p[f] ?? null) === (g.figures[f] ?? null)) && (p.product_id ?? null) === (g.product || null)
/** The source writes a new time on its figures several times a day, also when nothing moved. Only another day or another figure is a new observation. */
const same = (p: any, g: Good) => equal(p, g) && String(p.updated_at).slice(0, 10) === g.updated.slice(0, 10)
const row = (version: string, g: Extract<Got, { ok: true }>) => [version, g.product || null, g.figures.low, g.figures.trend, g.figures.avg, g.figures.avg1, g.figures.avg7, g.figures.avg30, g.foil ? 1 : 0, g.updated, g.via, g.note || null]
const many = (n: number, one: string) => `${n} ${n === 1 ? one : one + 's'}`
/** One refresh. By itself it asks only for cards that are due. Offline it waits, and starts when the app is open and online again. */
export async function updatePrices(get: () => Book, o: { only?: string[]; auto?: boolean } = {}): Promise<string> {
  if (state.busy) return ''; const { only, auto } = o; if (!navigator.onLine) { if (!only && !auto) await queue(true); return auto ? '' : 'You are offline. Nothing was refreshed. It starts by itself when you are back online with the app open.' }
  const wait = pausedUntil(); if (wait) return auto ? '' : `${wait.why} The next try is possible at ${new Date(wait.until).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}. Your last prices stay as they are.`
  const b = get(), all = only ?? rawVersions(b), list = auto ? due(b) : all.filter(v => failedLast(v) || Date.now() - askedAt(b, v) >= REST), skipped = all.length - list.length
  if (!all.length) { await queue(false); return auto ? '' : 'There are no ungraded cards to look up.' } if (!list.length) { await queue(false); return auto ? '' : `Nothing was asked for: ${all.length === 1 ? 'this price was' : 'all prices were'} checked less than an hour ago, and Cardmarket figures change once a day.` }
  const space = currentSpace(); halt = false; tell({ busy: { now: 0, of: list.length } }); await loadMarket(); const seen = { ...state.seen }; let i = 0, n = 0, got = 0, changed = 0, failed = 0, row3 = 0, error = '', pause: State['pause'] = null; const rows: any[] = []
  const keep = async () => { if (!rows.length || currentSpace() !== space) return; const part = rows.splice(0), e = await actAll([{ operation_type: 'prices.record', payload: { id: newId(), at: new Date().toISOString(), rows: part } }], `Cardmarket prices: ${many(part.length, 'card')}`); if (e) error = e }
  const work = async () => { while (i < list.length && !halt && !pause) { const v = list[i++], s = subjectOf(b, v); if (!s) continue; const g = await cardmarket(b, s); if (currentSpace() !== space) return; const at = new Date().toISOString(), was = seen[v]; n++
    seen[v] = { at, ok: g.ok, why: g.ok ? '' : g.why, okAt: g.ok ? at : was?.okAt, ...(!g.ok && g.state === 'failed' ? { failed: true } : {}) }
    if (g.ok) { got++; row3 = 0; const old = pricesOf(b, v)[0]; if (!same(old, g)) rows.push(row(v, g)); if (!equal(old, g)) changed++ } else if (g.state === 'failed') { failed++; row3++; if (g.wait) pause = { until: new Date(Date.now() + Math.max(g.wait * 1000, HOUR)).toISOString(), why: 'The price source asked the app to wait.' }; else if (row3 >= 6) pause = { until: new Date(Date.now() + (auto ? HOUR : 5 * 6e4)).toISOString(), why: 'The price source does not answer.' } }
    tell({ busy: { now: n, of: list.length } }) } }
  await Promise.all([work(), work(), work()]); if (currentSpace() !== space) { tell({ busy: null }); return '' } await keep(); if (error) { tell({ busy: null }); return 'The prices could not be saved. Try again.' }
  if (state.settings.use) await useTrends(get())
  const run: Last = { at: new Date().toISOString(), by: auto ? 'app' : 'you', asked: n, got, changed, failed, skipped, stopped: halt, note: (pause as State['pause'])?.why ?? '' }, runs = [run, ...state.runs].slice(0, 20); tell({ busy: null, seen, runs, pause }); await Promise.all([put('seen', seen), put('runs', runs), put('pause', pause ?? undefined)]); await queue(false)
  if (failed && !got) return 'The price source could not be reached. Your last prices stay as they were, with their age.'; return `${got} of ${list.length} ${list.length === 1 ? 'card has' : 'cards have'} a Cardmarket price, ${changed} changed.${skipped ? ` ${skipped} ${skipped === 1 ? 'was' : 'were'} checked less than an hour ago and not asked again.` : ''}${halt ? ' You stopped it before the end.' : ''}${failed ? ` ${failed} could not be reached.` : ''}`
}
/** Copies the trend to the Market Price of ungraded Mint and Near Mint cards, when you allowed it. A value you typed yourself is never replaced. */
export async function useTrends(b: Book): Promise<number> { const l = newer(b).filter(x => !x.mine && ['MT', 'NM'].includes(b.get('card_copies', x.item)?.condition_code)); if (!l.length) return 0; const ops: Op[] = l.flatMap(x => applyOps([x.item], x.cents, 'cardmarket', `Cardmarket price trend of ${x.on}`)); const e = await actAll(ops, `Market Price from Cardmarket: ${many(l.length, 'card')}`); return e ? 0 : l.length }

// ---------------------------------------------------------------- how fresh a price is
export type Status = 'Current' | 'Cached' | 'Outdated' | 'Unavailable'
export const MEANING: Record<Status, string> = { Current: 'Retrieved from the source in the last 24 hours. Not a live price', Cached: 'The last valid price, saved on this phone', Outdated: 'More than a week old, or sales older than a month', Unavailable: 'No price could be retrieved' }
/** `at` is the last time the source really gave this price. `failed` says that a later try did not work. */
export type Fresh = { status: Status; at: string; failed: boolean; why: string }
export const ageText = (iso: string, now = Date.now()) => { const m = Math.max(0, Math.round((now - Date.parse(iso)) / 6e4)); return m < 2 ? 'just now' : m < 60 ? `${m} minutes ago` : m < 1440 ? `${Math.floor(m / 60)} ${Math.floor(m / 60) === 1 ? 'hour' : 'hours'} ago` : `${Math.floor(m / 1440)} ${Math.floor(m / 1440) === 1 ? 'day' : 'days'} ago` }
export function freshness(b: Book, key: string, online = navigator.onLine, seen = state.seen, now = Date.now()): Fresh {
  const [v, track, label] = readKey(key); if (track === 'raw') {
    const all = pricesOf(b, v), p = all.find(x => x.trend != null), s = seen[v]; if (!p) return { status: 'Unavailable', at: '', failed: !!s?.failed, why: s?.why || 'Not retrieved yet' }
    const at = all[0] === p && s?.okAt && s.okAt > p.created_at ? s.okAt : p.created_at as string, failed = !!s && !s.ok && s.at > at, hours = (now - Date.parse(at)) / HOUR, source = (now - Date.parse(p.updated_at)) / HOUR
    return { status: hours > 168 || source > 168 ? 'Outdated' : hours <= 24 && source <= 48 && online && !failed ? 'Current' : 'Cached', at, failed, why: failed ? s!.why : '' }
  }
  const n = priceNow(b, key); if (n.cents == null) return { status: 'Unavailable', at: '', failed: false, why: 'No automatic source, and fewer than three verified sales written down' }
  const at = evidence(b, v, track).filter(e => e.kind === 'sale' && (e.label ?? null) === label).reduce((a, e) => e.created_at > a ? e.created_at : a, ''); return { status: n.on < ago(30) ? 'Outdated' : 'Cached', at, failed: false, why: 'From sales you wrote down. Nothing refreshes them by itself' }
}
/** A result you wrote down is a saved note, never a current price. */
export const statusOfResult = (o: Observation, f: Fresh): Status => o.source === 'Cardmarket' && o.kind !== 'sale' && o.at && o.rate === '' && /trend|listing/i.test(o.what) ? f.status : o.on < ago(30) ? 'Outdated' : 'Cached'
export function counts(b: Book, online = navigator.onLine): Record<Status, number> { const out: Record<Status, number> = { Current: 0, Cached: 0, Outdated: 0, Unavailable: 0 }; for (const key of followed(b)) out[freshness(b, key, online).status]++; return out }

// ---------------------------------------------------------------- the providers, as they really are
export type Provider = { id: string; name: string; access: 'auto' | 'file' | 'hand'; good: string; tried: string; covers: string; rhythm: string; about: string; problem: string }
export const ACCESS: Record<Provider['access'], [string, string]> = { auto: ['Automatic', 't-gain'], file: ['File you load', 't-cyan'], hand: ['By hand', 't-warning'] }
const newest = (l: (string | undefined | null)[]) => l.reduce<string>((a, x) => x && x > a ? x : a, '')
export function providers(b: Book): Provider[] {
  const raw = rawVersions(b).map(v => ({ v, s: subjectOf(b, v)! })), rows = b.all('research_prices'), dex = raw.filter(x => x.s.game === 'pokemon'), okAt = (l: typeof raw) => newest(l.map(x => state.seen[x.v]?.okAt)), run = state.runs[0], withPrice = (l: typeof raw) => l.filter(x => pricesOf(b, x.v).length).length, pause = pausedUntil()
  const out: Provider[] = [{ id: 'cardmarket-pokemon', name: 'Cardmarket, Pokémon', access: 'auto', good: newest([okAt(dex), ...rows.filter(r => /TCGdex/.test(r.via ?? '')).map(r => r.created_at)]), tried: newest(dex.map(x => state.seen[x.v]?.at)), covers: `${withPrice(dex)} of ${many(dex.length, 'card')} with a price`, rhythm: 'The source publishes new figures once a day', about: 'Price guide, read through TCGdex. Free, without an account.', problem: pause?.why ?? (run?.failed && !run.got ? 'The last refresh did not work.' : '') }]
  for (const [g, name] of [['one_piece', 'One Piece'], ['riftbound', 'Riftbound']] as const) { const l = raw.filter(x => x.s.game === g), f = fileOf(g).guide; out.push({ id: 'cardmarket-' + g, name: `Cardmarket, ${name}`, access: 'file', good: f?.at ?? '', tried: '', covers: `${withPrice(l)} of ${many(l.length, 'card')} with a price`, rhythm: 'As often as you load a new file', about: f ? 'Prices come from the file you loaded.' : 'No automatic source. Cardmarket accepts no new applications for its own interface. You can load its price file.', problem: f ? '' : 'No file loaded' }) }
  const checks = b.all('research_checks'), notes = b.all('research_evidence').filter(e => !e.deleted_at); for (const id of ['alt', 'komp', 'card_ladder', 'ebay'] as Source[]) { const mine = notes.filter(e => e.source === id), n = mine.length; out.push({ id, name: SOURCES[id].name, access: 'hand', good: newest(mine.map(e => e.created_at)), tried: newest(checks.filter(c => c.source === id).map(c => c.at)), covers: n ? many(n, 'result') + ' written down' : 'No results yet', rhythm: 'Never by itself', about: id === 'ebay' ? 'Its interface for sold items is only for approved partners.' : 'No open access for apps was found. Open it and write down its sales.', problem: '' }) }
  const fx = notes.filter(e => e.currency_code !== 'EUR' && e.rate_note); out.push({ id: 'ecb', name: 'Exchange rates', access: 'auto', good: newest(fx.map(e => e.created_at)), tried: '', covers: fx.length ? `${many(fx.length, 'result')} converted` : 'Not needed yet', rhythm: 'When you add a result in another currency', about: 'European Central Bank, through frankfurter.dev. Free.', problem: '' }); return out
}
export const lookedUp = (b: Book, v: string, track: string, s: Source) => lastCheck(b, v, track, s)?.at as string | undefined
