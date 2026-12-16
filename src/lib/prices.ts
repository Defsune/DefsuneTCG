// Updating prices while the app is open. It asks the price source that Market Research already uses, stores only what is new, and says what happened.
// Nothing runs while the app is closed, and offline nothing is called updated.
import type { Book, Op } from './book'
import * as device from './device'
import { actAll, currentSpace, newId, onSpace } from './store'
import { applyOps, cardmarket, loadMarket, pricesOf, subjectOf, type Got } from './research'
import { newer, rawVersions } from './portfolio'
export type Often = 'off' | 'day' | 'week'
export type Settings = { often: Often; use: boolean; notify: boolean; move: number }
export const DEFAULT: Settings = { often: 'off', use: false, notify: false, move: 15 }
export type Seen = { at: string; ok: boolean; why: string }
export type Last = { at: string; asked: number; got: number; changed: number; failed: number; waiting: boolean; stopped: boolean }
export type State = { ready: boolean; settings: Settings; seen: Record<string, Seen>; last: Last | null; queued: boolean; busy: { now: number; of: number } | null }
let state: State = { ready: false, settings: DEFAULT, seen: {}, last: null, queued: false, busy: null }, halt = false; const ls = new Set<() => void>(), tell = (c: Partial<State>) => { state = { ...state, ...c }; ls.forEach(f => f()) }, k = (n: string) => `prices-${n}-${currentSpace()}`
export const priceState = () => state
export const onPrices = (f: () => void) => { ls.add(f); return () => { ls.delete(f) } }
export async function loadPriceState() { const [settings, seen, last, queued] = await Promise.all([device.getMeta<Settings>(k('settings')), device.getMeta<State['seen']>(k('seen')), device.getMeta<Last>(k('last')), device.getMeta<boolean>(k('queued'))]).catch(() => []) as any[]; tell({ ready: true, settings: { ...DEFAULT, ...settings }, seen: seen ?? {}, last: last ?? null, queued: !!queued }) }
onSpace(() => { halt = true; tell({ ready: false, settings: DEFAULT, seen: {}, last: null, queued: false, busy: null }); void loadPriceState() })
export async function saveSettings(c: Partial<Settings>) { const settings = { ...state.settings, ...c }; tell({ settings }); await device.setMeta(k('settings'), settings).catch(() => {}) }
const queue = async (queued: boolean) => { tell({ queued }); await device.setMeta(k('queued'), queued || undefined).catch(() => {}) }
export const stopUpdate = () => { halt = true }
const same = (p: any, g: Extract<Got, { ok: true }>) => p && p.updated_at === g.updated && p.trend === g.figures.trend && p.low === g.figures.low && (p.product_id ?? null) === (g.product || null)
const row = (version: string, g: Extract<Got, { ok: true }>) => [version, g.product || null, g.figures.low, g.figures.trend, g.figures.avg, g.figures.avg1, g.figures.avg7, g.figures.avg30, g.foil ? 1 : 0, g.updated, g.via, g.note || null]
/** Cards whose price is older than the chosen rhythm, and always the ones that never had one. */
export const dueNow = () => { const { often } = state.settings, at = state.last?.at; return often !== 'off' && (!at || Date.now() - Date.parse(at) > (often === 'day' ? 20 : 6.5 * 24) * 36e5) }
/** One update of everything that is followed. Asked for offline, it waits and starts when the app is open and online again. */
export async function updatePrices(get: () => Book, only?: string[]): Promise<string> {
  if (state.busy) return ''; if (!navigator.onLine) { if (!only) await queue(true); return 'You are offline. Nothing was updated. It starts by itself when you are back online with the app open.' }
  const space = currentSpace(); halt = false; tell({ busy: { now: 0, of: 0 } }); await loadMarket(); const b = get(), list = only ?? rawVersions(b), seen = { ...state.seen }; tell({ busy: { now: 0, of: list.length } }); let i = 0, got = 0, changed = 0, failed = 0, error = ''; const rows: any[] = []
  const keep = async () => { if (!rows.length || currentSpace() !== space) return; const part = rows.splice(0); const e = await actAll([{ operation_type: 'prices.record', payload: { id: newId(), at: new Date().toISOString(), rows: part } }], `Cardmarket prices: ${part.length} ${part.length === 1 ? 'card' : 'cards'}`); if (e) error = e; else changed += part.length }
  const work = async () => { while (i < list.length && !halt) { const v = list[i++], s = subjectOf(b, v); if (!s) continue; const g = await cardmarket(b, s); if (halt || currentSpace() !== space) return; seen[v] = { at: new Date().toISOString(), ok: g.ok, why: g.ok ? '' : g.why }; if (g.ok) { got++; if (!same(pricesOf(b, v)[0], g)) rows.push(row(v, g)) } else if (g.state === 'failed') failed++; tell({ busy: { now: i, of: list.length } }) } }
  await Promise.all([work(), work(), work()]); if (currentSpace() !== space) { tell({ busy: null }); return '' } await keep(); if (error) { tell({ busy: null }); return 'The prices could not be saved. Try again.' }
  if (state.settings.use) await useTrends(get())
  const last: Last | null = only ? state.last : { at: failed && !got && list.length ? state.last?.at ?? '' : new Date().toISOString(), asked: i, got, changed, failed, waiting: false, stopped: halt }; tell({ busy: null, seen, last: last?.at ? last : state.last }); await Promise.all([device.setMeta(k('seen'), seen), last?.at ? device.setMeta(k('last'), last) : null]).catch(() => {}); await queue(false)
  if (!list.length) return 'There are no ungraded cards to look up.'; if (failed && !got) return 'The price source could not be reached. Your last prices stay as they were.'; return `${got} of ${list.length} ${list.length === 1 ? 'card has' : 'cards have'} a Cardmarket price, ${changed} changed.${halt ? ' You stopped it before the end.' : ''}${failed ? ` ${failed} could not be reached.` : ''}`
}
/** Copies the trend to the Market Price of ungraded Mint and Near Mint cards, when you allowed it. A value you typed yourself is never replaced. */
export async function useTrends(b: Book): Promise<number> { const l = newer(b).filter(x => !x.mine && ['MT', 'NM'].includes(b.get('card_copies', x.item)?.condition_code)); if (!l.length) return 0; const ops: Op[] = l.flatMap(x => applyOps([x.item], x.cents, 'cardmarket', `Cardmarket price trend of ${x.on}`)); const e = await actAll(ops, `Market Price from Cardmarket: ${l.length} ${l.length === 1 ? 'card' : 'cards'}`); return e ? 0 : l.length }
