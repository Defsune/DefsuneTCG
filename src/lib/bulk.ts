// Bulk Listing Creator, Lot Builder and changes to many listings at once. Everything here only prepares your own records:
// stock, costs and sales are never touched, and no marketplace is contacted.
import { cell } from './draft'
import { newId } from './store'
import { fieldOp } from './catalogue'
import type { Book } from './book'
import type { Item } from '../screens/parts'
import { go } from '../ui'
import { MARKETS, activeFor, advert, feeOf, itemsOf, money, personal, photosOf, publicCard, suggest, suggestLot, suggestPrice, suggestTags, type Language, type Listing, type Market, type Status } from './listings'
type Op = { operation_type: string; payload: any }

// ---------------------------------------------------------------- what stands in the way of advertising a copy
export type Hold = 'reserved' | 'listed' | 'lot' | 'twin'
export const HOLD: Record<Hold, (n: number, m: string) => string> = {
  reserved: n => `${n === 1 ? 'One card is' : `${n} cards are`} reserved for someone`,
  listed: (n, m) => `${n === 1 ? 'One card has' : `${n} cards have`} a listing on ${m} already`,
  lot: n => `${n === 1 ? 'One card is' : `${n} cards are`} in another active lot`,
  twin: (n, m) => `${n === 1 ? 'One card is an identical copy' : `${n} cards are identical copies`}. ${m} wants one advert for equal items`
}
export type Check = { gone: string; hold: Hold[]; link?: string }
/** One answer for every chosen copy. together: they go into one lot. */
export function check(b: Book, items: (Item | undefined)[], m: Market, together = false): Map<string, Check> {
  const out = new Map<string, Check>(), seen = new Set<string>(), key = items.filter(i => !!i).map(i => i.id).sort().join()
  for (const i of items) if (i) {
    const gone = !i.held ? 'No longer in your stock' : i.archived ? 'Archived' : b.grading(i.id) ? 'Away for grading' : '', hold: Hold[] = [], live = activeFor(b, i.id), lot = live.find(l => l.item_ids && itemsOf(l).slice().sort().join() !== key), same = live.find(l => l.marketplace === m && l !== lot)
    if (i.status === 'reserved') hold.push('reserved'); if (lot) hold.push('lot'); if (same) hold.push('listed')
    if (!together && MARKETS[m].single) { if (seen.has(i.same)) hold.push('twin'); seen.add(i.same) }
    out.set(i.id, { gone, hold, link: (lot ?? same)?.id })
  }
  if (!together && MARKETS[m].single) {   // identical copies that are advertised there already, outside this selection
    const now = new Set<string>(); for (const l of b.all('listings') as Listing[]) if (!l.deleted_at && l.status !== 'ended' && l.marketplace === m && !l.item_ids) now.add(sameOf(b, l.item_id))
    for (const i of items) if (i && now.has(i.same)) { const c = out.get(i.id)!; if (!c.hold.includes('listed') && !c.hold.includes('twin')) c.hold.push('twin') }
  }
  return out
}
const sameOf = (b: Book, id: string) => { const c = b.get('card_copies', id), s = b.get('sealed_units', id); return c ? [c.card_version_id, c.grading_company_code ? `${c.grading_company_code === 'Other' ? c.grading_company_name || 'Other' : c.grading_company_code} ${c.grade}` : c.condition_code ?? ''].join() : [s?.sealed_product_id, 'Sealed'].join() }
export const passes = (c: Check | undefined, allow: Hold[]) => !!c && !c.gone && c.hold.every(h => allow.includes(h))

// ---------------------------------------------------------------- many drafts at once
export type Basis = 'suggested' | 'market' | 'valuation'
export type Made = { id: string; title: string; description: string; hashtags: string; price: string; photo_ids: string; own?: boolean }
export type Bulk = { ids: string[]; market: Market; language: Language; basis: Basis; change: string; allow: Hold[]; step: 'cards' | 'market' | 'review' | 'done'; drafts: Record<string, Made>; made: string; task: '' | 'write' | 'save'; saved: string[]; problems: Record<string, string> }
export const bulk = cell<Bulk>(() => ({ ids: [], market: 'vinted', language: 'en', basis: 'suggested', change: '', allow: [], step: 'cards', drafts: {}, made: '', task: '', saved: [], problems: {} }), 'bulk-listings', s => s.ids.length > 0 || s.saved.length > 0)
export const MOST = 500
/** Starts with these cards. Drafts that were written but not saved stay if their card is still chosen. */
export const chooseBulk = (ids: string[]) => bulk.set(s => { const l = ids.slice(0, MOST); return { ...s, ids: l, allow: [], step: 'cards', task: '', saved: [], problems: {}, drafts: Object.fromEntries(Object.entries(s.drafts).filter(([k]) => l.includes(k))) } })
export const startBulk = (ids: string[]) => { chooseBulk(ids); go('bulk') }
/** -10 takes ten percent off, 5 adds five. Empty is no change. */
export const change = (t: string) => { const x = t.trim().replace(',', '.').replace('%', '').replace('−', '-'); return !x ? 0 : /^[+-]?\d{1,3}(\.\d{1,2})?$/.test(x) && +x > -100 ? +x : null }
export const moved = (cents: number, percent: number) => Math.max(1, Math.round(cents * Math.round((100 + percent) * 100) / 10000))
export function startPrice(b: Book, items: Item[], m: Market, basis: Basis): number | null {
  const sum = (f: (i: Item) => number | null) => items.every(i => f(i) != null) ? items.reduce((a, i) => a + f(i)!, 0) : null
  const worth = basis === 'market' ? sum(i => i.value) : sum(i => personal(i) ?? i.value); return worth == null || !worth ? null : basis === 'suggested' ? suggestPrice(worth, feeOf(b, m)) : worth
}
/** Uses the same texts, hashtags and prices as a single listing. */
export function make(b: Book, i: Item, s: Pick<Bulk, 'market' | 'language' | 'basis' | 'change'>): Made {
  const pics = photosOf(b, i.id), card = publicCard(i, b), p = startPrice(b, [i], s.market, s.basis)
  return { id: newId(), ...suggest(card, s.market, s.language, pics.length > 0), hashtags: suggestTags([card], s.market), price: money(p == null ? null : moved(p, change(s.change) ?? 0)), photo_ids: pics.slice(0, MARKETS[s.market].photos).join(',') }
}
export const madeWith = (s: Bulk) => [s.market, s.language, s.basis, s.change.trim()].join('|')
export const createOp = (item: string, m: Made, s: Pick<Bulk, 'market' | 'language' | 'allow'>, cents: number | null): Op => { const at = new Date().toISOString(); return { operation_type: 'record.create', payload: { table: 'listings', values: { id: m.id, item_id: item, marketplace: s.market, status: 'draft', language: s.language, title: m.title.trim(), description: m.description.trim(), hashtags: m.hashtags.trim(), price_cents: cents, photo_ids: m.photo_ids, url: null, published_at: null, created_at: at, updated_at: at, deleted_at: null, ...(s.allow.includes('listed') || s.allow.includes('lot') ? { another: true } : {}), ...(s.allow.includes('lot') ? {} : { strict: true }) } } } }
/** Lets the screen draw between two parts of a long task. */
export const breathe = () => new Promise<void>(r => setTimeout(r, 0))

// ---------------------------------------------------------------- one lot
export type Lot = { ids: string[]; market: Market; language: Language; title: string | null; description: string | null; hashtags: string | null; price: string | null; discount: string; shipping: string; cost: string; off: string[]; on: string[]; allow: Hold[] }
export const lotDraft = cell<Lot>(() => ({ ids: [], market: 'wallapop', language: 'en', title: null, description: null, hashtags: null, price: null, discount: '', shipping: '', cost: '', off: [], on: [], allow: [] }), 'lot-builder', s => s.ids.length > 0)
export const startLot = (ids: string[], more: Partial<Lot> = {}) => { lotDraft.set({ ...lotDraft.get(), ids, allow: [], off: [], on: [], title: null, description: null, hashtags: null, price: null, ...more }); go('lot-builder') }

// ---------------------------------------------------------------- groups you can use again
export type Group = { id: string; name: string; item_ids: string; created_at: string; updated_at: string; deleted_at: string | null }
export const groups = (b: Book) => (b.all('card_groups') as Group[]).filter(g => !g.deleted_at).sort((x, y) => x.name.localeCompare(y.name))
export const groupOp = (b: Book, name: string, ids: string[], old?: Group): Op => { const at = new Date().toISOString(); return old ? fieldOp(b, 'card_groups', old.id, { item_ids: ids.join(','), updated_at: at }) : { operation_type: 'record.create', payload: { table: 'card_groups', values: { id: newId(), name, item_ids: ids.join(','), created_at: at, updated_at: at, deleted_at: null } } } }

// ---------------------------------------------------------------- changing many listings
export const marked = cell<string[]>(() => [], undefined)
export type Change = { do: 'price'; how: 'percent' | 'same' | Basis; text: string } | { do: 'status'; to: Status } | { do: 'market'; to: Market } | { do: 'text'; all: boolean } | { do: 'delete' }
export type Plan = { changes: { l: Listing; was: string; now: string; ops: Op[]; id: string }[]; skipped: { l: Listing; why: string }[] }
/** Works out every change first, so it can be shown before anything is saved. dirty: listings with changes of yours that are not saved yet. */
export function plan(b: Book, list: Listing[], map: Map<string, Item>, c: Change, dirty: Set<string>): Plan {
  const out: Plan = { changes: [], skipped: [] }, at = new Date().toISOString(), E = (n: number | null) => n == null ? 'No price' : '€' + money(n), taken = new Set<string>()
  for (const l of list) {
    const ids = itemsOf(l), items = ids.map(x => map.get(x)).filter(x => !!x), here = items.length === ids.length && items.every(i => i.held), skip = (why: string) => { out.skipped.push({ l, why }) }, add = (was: string, now: string, ops: Op[], id = l.id) => { out.changes.push({ l, was, now, ops, id }) }, edit = (x: Partial<Listing>) => fieldOp(b, 'listings', l.id, { ...x, updated_at: at })
    if (dirty.has(l.id)) { skip('It has changes of yours that are not saved yet.'); continue }
    const free = (m: Market) => ids.every(x => !taken.has(m + x) && !activeFor(b, x, m).some(o => o.id !== l.id))
    if (c.do === 'price') {
      if (l.status === 'ended') { skip('It has ended.'); continue }
      const p = c.how === 'percent' ? l.price_cents == null ? null : moved(l.price_cents, change(c.text) ?? 0) : c.how === 'same' ? Math.round(+c.text.replace(',', '.') * 100) : here ? startPrice(b, items, l.marketplace, c.how) : null
      p == null ? skip(c.how === 'percent' ? 'It has no price yet.' : 'The card has no price to start from.') : p === l.price_cents ? skip('The price stays the same.') : add(E(l.price_cents), E(p), [edit({ price_cents: p })])
    } else if (c.do === 'status') {
      const N = { draft: 'Draft', published: 'Published', ended: 'Ended' }
      if (l.status === c.to) skip(`Already ${N[c.to].toLowerCase()}.`)
      else if (c.to !== 'ended' && !here) skip('A card is no longer in your stock.')
      else if (l.status === 'ended' && c.to === 'published') skip('Use it as a draft first.')
      else if (l.status === 'ended' && !free(l.marketplace)) skip('The card has another listing there.')
      else { if (l.status === 'ended') ids.forEach(x => taken.add(l.marketplace + x)); add(N[l.status], N[c.to], [edit(c.to === 'published' ? { status: 'published', published_at: at } : c.to === 'draft' ? { status: 'draft', published_at: null, ...(l.status === 'ended' ? { url: null } : {}) } : { status: 'ended' })]) }
    } else if (c.do === 'market') {
      const m = MARKETS[c.to]
      if (l.marketplace === c.to) skip(`Already for ${m.name}.`); else if (l.status !== 'draft') skip('Only drafts can move. Nothing changes on the marketplace itself.')
      else if (!here) skip('A card is no longer in your stock.'); else if (l.item_ids && !m.lots) skip(`${m.name} sells card by card.`); else if (m.most && ids.length > m.most) skip(`${m.name} takes up to ${m.most} items in one advert.`)
      else if (!free(c.to)) skip(`The card has a listing on ${m.name} already.`)
      else { ids.forEach(x => taken.add(c.to + x)); const id = newId(), pics = l.photo_ids.split(',').filter(Boolean).slice(0, m.photos); add(MARKETS[l.marketplace].name, m.name, [{ operation_type: 'record.create', payload: { table: 'listings', values: { ...l, id, marketplace: c.to, ...texts(b, l, items, c.to, pics.length > 0), photo_ids: pics.join(','), url: null, created_at: at, updated_at: at } } }, edit({ deleted_at: at })], id) }
    } else if (c.do === 'text') {
      if (l.status === 'ended') skip('It has ended.'); else if (items.length < ids.length) skip('A card is no longer in your records.')
      else { const t = texts(b, l, items, l.marketplace, !!l.photo_ids), x = c.all ? t : { description: t.description }; Object.entries(x).every(([k, v]) => (l as any)[k] === v) ? skip('The text stays the same.') : add(c.all ? l.title : l.description, c.all ? t.title : t.description, [edit(x)]) }
    } else l.status === 'published' ? skip('It is published. End it first.') : add(l.status === 'draft' ? 'Draft' : 'Ended', 'Deleted', [edit({ deleted_at: at })])
  }
  return out
}
const texts = (b: Book, l: Listing, items: Item[], m: Market, photos: boolean) => { const cards = items.map(i => publicCard(i, b)); return { ...(l.item_ids ? suggestLot(cards, m, l.language, photos, l.shipping_note ?? '') : suggest(cards[0], m, l.language, photos)), hashtags: suggestTags(cards, m) } }

// ---------------------------------------------------------------- taking the texts elsewhere
export const asText = (b: Book, list: Listing[], map: Map<string, Item>) => list.map(l => { const i = map.get(l.item_id); return i ? `${MARKETS[l.marketplace].name}\n${advert(l, l.price_cents == null ? '' : '€' + money(l.price_cents), publicCard(i, b))}${l.url ? '\n\n' + l.url : ''}` : '' }).filter(Boolean).join('\n\n----------------------------------------\n\n')
/** A text that starts like a formula is quoted, so no spreadsheet app runs it. Never has cost, profit or notes. */
const field = (v: unknown) => { let t = v == null ? '' : String(v); if (/^[=+\-@\t]/.test(t)) t = "'" + t; return /[",\n;]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t }
export function asSheet(b: Book, list: Listing[], map: Map<string, Item>): string {
  const rows = list.map(l => { const c = itemsOf(l).map(x => map.get(x)).filter(x => !!x).map(i => publicCard(i, b)), all = (f: (x: typeof c[0]) => string) => [...new Set(c.map(f).filter(Boolean))].join(' / '); return [MARKETS[l.marketplace].name, l.status, c.length, all(x => x.game), all(x => x.name), all(x => x.set), all(x => x.number), all(x => x.language), all(x => x.condition), l.title, l.description, l.hashtags, money(l.price_cents), l.url] })
  return '﻿' + [['Marketplace', 'Status', 'Cards', 'Game', 'Name', 'Expansion', 'Number', 'Language', 'Condition', 'Title', 'Description or comments', 'Hashtags', 'Price EUR', 'Link'], ...rows].map(r => r.map(field).join(',')).join('\r\n')
}

// ---------------------------------------------------------------- publishing one after another
export const queue = cell<{ ids: string[]; total: number }>(() => ({ ids: [], total: 0 }), 'publish-queue', q => q.ids.length > 0)
/** Cards of one expansion follow each other, which helps on Cardmarket. */
export const startQueue = (list: Listing[], map: Map<string, Item>) => { const name = (l: Listing) => { const i = map.get(l.item_id); return [l.marketplace, i?.gameName, i?.set, i?.number].join('|') }, l = list.filter(x => x.status === 'draft').sort((x, y) => name(x).localeCompare(name(y), 'en', { numeric: true })); if (!l.length) return; queue.set({ ids: l.map(x => x.id), total: l.length }); go('listing-' + l[0].id) }
/** The next draft in the row that is not published yet, starting after this one. */
export const nextIn = (b: Book, ids: string[], after: string) => { const n = ids.indexOf(after), l = [...ids.slice(n + 1), ...ids.slice(0, Math.max(0, n))]; return l.find(x => { const r = b.get('listings', x); return r && !r.deleted_at && r.status === 'draft' }) }
export const published = (b: Book, ids: string[]) => ids.filter(x => b.get('listings', x)?.status === 'published').length
