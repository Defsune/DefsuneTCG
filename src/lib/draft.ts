// What you are in the middle of. Kept while you move between screens, so choosing more cards never loses a half-filled sale.
import { useEffect, useState } from 'react'
import { currentSpace, newId, onSpace, today } from './store'
import type { Either } from './sale'
import type { Entry } from './catalogue'
/** With a name, the draft is also kept on this phone, so a half-filled form survives Android closing the page. */
export function cell<T>(start: () => T, name?: string, worth: (v: T) => boolean = () => true) {
  let v: T | undefined; const ls = new Set<() => void>(), key = () => `defsunetcg-draft-${currentSpace()}-${name}`
  const get = () => { if (v === undefined) { if (name) try { const t = localStorage.getItem(key()); if (t) v = { ...start(), ...JSON.parse(t) } } catch { /* start empty */ } v ??= start() } return v }
  const set = (x: T | ((o: T) => T)) => { v = typeof x === 'function' ? (x as (o: T) => T)(get()) : x; if (name) try { worth(v) ? localStorage.setItem(key(), JSON.stringify(v)) : localStorage.removeItem(key()) } catch { /* kept until the page closes */ } ls.forEach(f => f()) }
  onSpace(() => { v = undefined; ls.forEach(f => f()) })
  return { get, set, reset: () => set(start()), use: () => { const [, r] = useState(0); useEffect(() => { const f = () => r(n => n + 1); ls.add(f); return () => { ls.delete(f) } }, []); return [get(), set] as const } } }
export type Cell<T> = ReturnType<typeof cell<T>>
export type Draft = { id: string; ids: string[]; price: Record<string, string>; off: Record<string, Either>; discount: Either; charged: string; shipping: string; fee: Either; expenses: { id: string; category: string; text: string }[]; date: string; channel: string; place: string; buyer: string; ref: string; notes: string; pays: Pay[]; entries: Entry[]; swapId: string; over: string; gotTax: string; party: string; someone?: boolean; send?: boolean }
/** One payment of the sale. An empty amount means what is left. */
export type Pay = { id: string; method: string; text: string; on: string; pending: boolean; note: string }
const blank = (): Draft => ({ id: newId(), ids: [], price: {}, off: {}, discount: { mode: '€', text: '' }, charged: '', shipping: '', fee: { mode: '%', text: '' }, expenses: [], date: today(), channel: '', place: '', buyer: '', ref: '', notes: '', pays: [], entries: [], swapId: newId(), over: '', gotTax: '', party: '' })
export const saleDraft = cell(blank, 'sale', d => d.ids.length > 0), quickDraft = cell(blank, 'quick', d => d.ids.length > 0), blankSale = blank
export const selection = cell<string[]>(() => [])
export const calc = cell(() => ({ ids: [] as string[], percent: 100, discount: { mode: '€', text: '' } as Either }))
export const estimate = cell(() => ({ cost: '', price: '', discount: { mode: '€', text: '' } as Either, charged: '', shipping: '', fee: { mode: '%', text: '5' } as Either, other: '', target: 20 }))
export const noFilters = { gameName: '', type: '', condition: '', language: '', set: '', rarity: '', finish: '', edition: '', place: '', costMin: '', costMax: '', valueMin: '', valueMax: '', from: '', until: '', profit: '' }
export const filters = cell(() => ({ q: '', status: 'available', sort: 'new', group: false, grid: true, ...noFilters }), 'inventory-view')
