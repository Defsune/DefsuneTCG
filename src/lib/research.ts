// Market research. Everything here is kept next to the inventory and never changes it: no purchase cost, grading cost or sale is touched.
// Prices arrive in three ways: Cardmarket figures for Pokémon through TCGdex, a price file that you download from Cardmarket yourself,
// and results that you look up and write down. eBay, ALT, Komp and Card Ladder do not allow automatic collection, so the app only opens them.
import { HELD, type Book, type Op, type Row } from './book'
import * as device from './device'
import { findListed } from './listed'
import { listed, plain, type Found } from './cards'
import { isGame, printOf } from './games'
import { GAME, FINISH, LANGUAGE, gameOf } from './labels'
import { VERSION, special, CAN_DOWNLOAD } from './pictures'
import { newId, today } from './store'
import { readDate } from './smart'

// ---------------------------------------------------------------- sources
export type Source = 'cardmarket' | 'ebay' | 'alt' | 'komp' | 'card_ladder'
export const SOURCES: Record<Source, { name: string; hosts: RegExp; note: string }> = {
  cardmarket: { name: 'Cardmarket', hosts: /(^|\.)cardmarket\.com$/, note: 'European marketplace, prices in euros. Its guide covers all languages and conditions of a card together.' },
  ebay: { name: 'eBay', hosts: /(^|\.)ebay\.(com|es|de|fr|it|co\.uk|ie|nl|be|at|ch|pl|ca|com\.au)$/, note: 'Sold listings are real sales. A best offer that was accepted can show a higher price than was paid.' },
  alt: { name: 'ALT', hosts: /(^|\.)alt\.xyz$/, note: 'Marketplace for graded cards. It shows its own sales and sales from other sites, and an estimate called Alt Value.' },
  komp: { name: 'Komp', hosts: /(^|\.)komptcg\.com$/, note: 'Collects sales of graded cards from eBay, ALT and auction houses, and shows its own estimate, Komp Value.' },
  card_ladder: { name: 'Card Ladder', hosts: /(^|\.)cardladder\.com$/, note: 'Collects sales from eBay and auction houses.' }
}
export const GRADED: Source[] = ['alt', 'komp', 'card_ladder', 'ebay']
export const needed = (track: string): Source[] => track === 'raw' ? ['cardmarket'] : GRADED
export type Kind = 'sale' | 'estimate' | 'guide' | 'asking'
export const KINDS: Record<Kind, [string, string]> = { sale: ['Completed sale', 'A card that was really sold'], asking: ['Asking price', 'What a seller wants, not a sale'], estimate: ['Market estimate', 'A value calculated by the site'], guide: ['Price guide reference', 'A published list price or average'] }
export const CURRENCIES = ['EUR', 'USD', 'GBP', 'JPY', 'CHF', 'CAD', 'AUD', 'PLN', 'SEK', 'DKK']
const ZERO = new Set(['JPY'])
export const money = (minor: number, currency: string) => new Intl.NumberFormat('en-IE', { style: 'currency', currency }).format(minor / (ZERO.has(currency) ? 1 : 100))
export const minorOf = (cents: number, currency: string) => ZERO.has(currency) ? Math.round(cents / 100) : cents
export const eurOf = (minor: number, currency: string, rate: number | null) => currency === 'EUR' ? minor : rate == null ? null : Math.round(minor * (ZERO.has(currency) ? 100 : 1) * rate)

// ---------------------------------------------------------------- what is researched
/** One exact card: the same printing, language, finish and edition. Copies of it share one report, so nothing is researched twice. */
export type Subject = { id: string; game: string; gameName: string; name: string; set: string; code: string; number: string; print: string; variant: string; rarity: string; language: string; languageCode: string; finish: string; finishCode: string; edition: string; items: string[] }
export function subjectOf(b: Book, version: string): Subject | undefined {
  const v = b.get('card_versions', version), c = v && b.get('cards', v.card_id); if (!v || !c) return undefined; const s = b.get('card_sets', c.set_id), g = gameOf(c)
  return { id: version, game: g, gameName: GAME[g] ?? 'Other game', name: c.name, set: s?.name ?? '', code: s?.set_code ?? '', number: c.collector_number ?? '', print: c.print_code ?? '', variant: c.variant ?? '', rarity: c.rarity_code ?? '', language: LANGUAGE[v.language_code] ?? '', languageCode: v.language_code ?? '', finish: FINISH[v.finish_code] ?? '', finishCode: v.finish_code ?? '', edition: v.edition_code ?? '', items: b.by('card_copies', 'card_version_id', version).map(x => x.item_id ?? x.id).filter(id => { const i = b.get('inventory_items', id); return i && i.status !== 'voided' }) }
}
export const trackOf = (b: Book, item: string) => { const c = b.get('card_copies', item); return !c?.grading_company_code ? 'raw' : `${c.grading_company_code === 'Other' ? c.grading_company_name || 'Other' : c.grading_company_code} ${c.grade}` }
export const trackName = (t: string) => t === 'raw' ? 'Ungraded' : t
export type Target = { key: string; version: string; track: string; items: string[] }
/** Every card you hold, once for each exact card and grade. */
export function targets(b: Book): Target[] {
  const m = new Map<string, Target>(); for (const i of b.all('inventory_items')) { if (i.item_kind !== 'card' || !HELD.includes(i.status) || i.archived_at) continue; const v = b.get('card_copies', i.id)?.card_version_id; if (!v) continue; const t = trackOf(b, i.id), key = `${v}|${t}`, x = m.get(key); x ? x.items.push(i.id) : m.set(key, { key, version: v, track: t, items: [i.id] }) } return [...m.values()]
}

// ---------------------------------------------------------------- where to look
const bare = (s: string) => s.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim()
/** The words to search for: name, number, version, language and, for a slab, the company and grade. */
export const words = (s: Subject, track: string) => [bare(s.name), s.game === 'one_piece' ? s.number : s.number.split('/')[0], s.variant || /\(([^)]*)\)/.exec(s.name)?.[1], s.set, !['', 'en'].includes(s.languageCode) && s.language, s.edition === 'first_edition' && '1st Edition', track !== 'raw' && track].filter(Boolean).join(' ')
const SHOP: Record<string, string> = { pokemon: 'Pokemon', one_piece: 'OnePiece', riftbound: 'Riftbound' }
/** English first, then Spanish, then cards without a language, then all others. */
export const languageRank = (code: string) => ({ en: 0, es: 1, '': 2 } as Record<string, number>)[code] ?? 3
const CM_LANGUAGE: Record<string, string> = { en: '1', fr: '2', de: '3', es: '4', it: '5', ja: '7', pt: '8', ko: '10' }
/** Cardmarket's own language filter: the language of the card, or English and Spanish when it is not known. */
const inLanguage = (code: string) => code ? CM_LANGUAGE[code] ? '&language=' + CM_LANGUAGE[code] : '' : '&language=1,4'
export const productUrl = (game: string, id: number) => `https://www.cardmarket.com/en/${SHOP[game] ?? 'Pokemon'}/Products?idProduct=${id}`
/** The page to open. "exact" means it is the page of this very product, otherwise it is a search and the words are copied for you. */
export function openAt(b: Book, s: Subject, track: string, source: Source): { url: string; exact: boolean; copy: boolean } {
  const q = encodeURIComponent
  if (source === 'cardmarket') { const l = linkOf(b, s), p = l?.product_id ?? productFor(s)?.id; if (l?.url) return { url: l.url, exact: true, copy: false }; if (p) return { url: productUrl(s.game, p) + inLanguage(s.languageCode), exact: true, copy: false }; return { url: `https://www.cardmarket.com/en/${SHOP[s.game] ?? 'Pokemon'}/Products/Search?searchString=${q([bare(s.name), s.number.split('/')[0]].filter(Boolean).join(' '))}`, exact: false, copy: false } }
  if (source === 'ebay') return { url: `https://www.ebay.com/sch/i.html?_nkw=${q(words({ ...s, set: s.game === 'one_piece' ? '' : s.set }, track))}&_sacat=183454&LH_Sold=1&LH_Complete=1&_sop=13`, exact: false, copy: false }
  return { url: { alt: 'https://alt.xyz/', komp: 'https://app.komptcg.com/', card_ladder: 'https://cardladder.com/' }[source], exact: false, copy: true }
}
/** A link only counts as evidence for a source when it leads to that source. */
export function checkLink(text: string, source: Source): { url: string } | { problem: string } { let u: URL; try { u = new URL(text.trim()) } catch { return { problem: 'This is not a complete link. Copy it from the page, starting with https://' } } if (u.protocol !== 'https:') return { problem: 'The link must start with https://' }; if (!SOURCES[source].hosts.test(u.hostname)) return { problem: `This link is not from ${SOURCES[source].name}.` }; return { url: u.href } }

// ---------------------------------------------------------------- Cardmarket products
type Ids = Record<string, Record<string, number | [number, Record<string, number>]>>
let market: { v: string; en: Ids; ja: Ids } | null = null, asked: Promise<void> | null = null; const ls = new Set<() => void>()
export const onMarket = (f: () => void) => { ls.add(f); return () => { ls.delete(f) } }
/** Which Cardmarket product belongs to which Pokémon card. Loaded once and then kept on the phone. */
export const loadMarket = () => asked ??= (async () => {
  let kept: { v: string; text: string } | undefined; try { kept = await device.getMeta('card_list_market') } catch { /* load it */ }
  try { if (kept?.v === __MARKET__) market = JSON.parse(kept.text); else { const r = await fetch('market.json'); if (!r.ok) throw 0; const text = await r.text(); market = JSON.parse(text); await device.setMeta('card_list_market', { v: __MARKET__, text }).catch(() => {}) } } catch { asked = null; if (kept) try { market = JSON.parse(kept.text) } catch { /* none */ } }
  await loadFiles(); ls.forEach(f => f())
})()
export const cardFor = (s: Subject): Found | undefined => s.print === 'none' ? undefined : s.game === 'pokemon' ? listed({ set: s.set, number: s.number, language: s.languageCode || 'en' }) ?? (s.languageCode === 'ja' ? undefined : findListed({ name: s.name, number: s.number, set: s.set, language: 'en' }).card) : isGame(s.game) ? printOf(s.game, s.print, s.languageCode) : undefined
/** The product of this exact version, and whether its price stands in the second group of columns (reverse holo). */
export function productFor(s: Subject): { id: number; foil: boolean; note: string } | undefined {
  if (s.game !== 'pokemon' || !market) return undefined; const f = cardFor(s); if (!f || !f.api) return undefined; const cut = f.api.lastIndexOf('-'), x = market[f.language][f.api.slice(0, cut)]?.[f.api.slice(cut + 1)]; if (!x) return undefined
  const [id, more] = Array.isArray(x) ? x : [x, {} as Record<string, number>], v = special({ kind: 'card', name: s.name, set: s.set, number: s.number, language: s.language, finish: s.finishCode }), old = ['first_edition', 'shadowless', 'shadowless_first_edition'].includes(s.edition) ? 'Cardmarket does not price this edition separately.' : ''
  if (!v) return { id, foil: false, note: old }; if (more[v]) return { id: more[v], foil: false, note: old }; return v === 'reverse_holo' ? { id, foil: true, note: old } : undefined
}
/** The product page or number that you confirmed for a card. It is remembered for every later research. */
export const linkOf = (b: Book, s: Subject) => { const c = b.get('card_versions', s.id)?.card_id; return c ? b.by('market_links', 'card_id', c).filter(l => !l.deleted_at && l.finish_code === (s.finishCode || null)).sort((x, y) => x.created_at < y.created_at ? 1 : -1)[0] : undefined }
export const linkOp = (b: Book, s: Subject, v: { product_id?: number; url?: string; product_name?: string }): Op => ({ operation_type: 'record.create', payload: { table: 'market_links', values: { id: newId(), card_id: b.get('card_versions', s.id)!.card_id, finish_code: s.finishCode || null, source: 'cardmarket', product_id: v.product_id ?? null, product_name: v.product_name ?? null, url: v.url ?? null, created_at: new Date().toISOString(), deleted_at: null } } })

// ---------------------------------------------------------------- Cardmarket figures
/** What Cardmarket publishes about one product. Amounts in cents; null means that it publishes none. */
export type Figures = { low: number | null; trend: number | null; avg: number | null; avg1: number | null; avg7: number | null; avg30: number | null }
export const FIGURES: [keyof Figures, string, string][] = [['low', 'Lowest listing', 'The cheapest copy on sale now. An asking price, in any condition or language'], ['trend', 'Price trend', 'Cardmarket’s own trend. How it is calculated is not published'], ['avg', 'Average selling price', 'Average of completed sales, as Cardmarket reports it'], ['avg1', 'Average of sales, 1 day', 'Completed sales'], ['avg7', 'Average of sales, 7 days', 'Completed sales'], ['avg30', 'Average of sales, 30 days', 'Completed sales']]
const read = (p: any, tail: string): Figures => { const n = (k: string) => { const v = Number(p?.[k + tail]); return Number.isFinite(v) && v > 0 ? Math.round(v * 100) : null }; return { low: n('low'), trend: n('trend'), avg: n('avg'), avg1: n('avg1'), avg7: n('avg7'), avg30: n('avg30') } }
const some = (f: Figures) => Object.values(f).some(v => v != null)
export type Got = { ok: true; figures: Figures; product: number; updated: string; via: string; foil: boolean; note: string } | { ok: false; why: string; state: 'nothing' | 'failed' | 'manual'; /** Seconds the source asked to wait. */ wait?: number }
type File = { at: string; name: string; rows: Record<string, number[]> }
type Products = { at: string; name: string; rows: [number, string, number][] }
let guides: Record<string, File | undefined> = {}, lists: Record<string, Products | undefined> = {}
const COLS = ['low', 'trend', 'avg', 'avg1', 'avg7', 'avg30']
async function loadFiles() { for (const g of Object.keys(SHOP)) { guides[g] = await device.getMeta<File>('cm_guide_' + g).catch(() => undefined); lists[g] = await device.getMeta<Products>('cm_products_' + g).catch(() => undefined) } }
export const fileOf = (g: string) => ({ guide: guides[g], products: lists[g] })
/** Reads one of the two files that Cardmarket offers for download: the price guide or the product list. Nothing is sent anywhere. */
export async function readMarketFile(text: string, name: string, game: string): Promise<{ what: 'guide' | 'products'; count: number; at: string }> {
  let d: any; try { d = JSON.parse(text) } catch { throw new Error('This is not a Cardmarket file. Choose the JSON download of the price guide or the product list.') }
  const told = /_(\d+)\.json$/i.exec(name)?.[1], right = { pokemon: '6', one_piece: '18', riftbound: '22' }[game]; if (told && Object.values({ a: '6', b: '18', c: '22' }).includes(told) && told !== right) throw new Error(`The name of this file belongs to another game, not ${GAME[game]}.`)
  const at = String(d.createdAt ?? ''); if (!/^\d{4}-\d{2}-\d{2}/.test(at)) throw new Error('This file does not say when it was made, so its prices cannot be dated.')
  if (Array.isArray(d.priceGuides)) { const rows: File['rows'] = {}; for (const p of d.priceGuides) if (Number.isInteger(p?.idProduct)) { const tail = 'trend-foil' in p ? '-foil' : '-holo', all = [...COLS.map(k => read(p, '')[k as keyof Figures] ?? 0), ...COLS.map(k => read(p, tail)[k as keyof Figures] ?? 0)]; if (all.some(Boolean)) rows[p.idProduct] = all } const n = Object.keys(rows).length; if (!n) throw new Error('No prices were found in this file.'); guides[game] = { at, name, rows }; await device.setMeta('cm_guide_' + game, guides[game]); ls.forEach(f => f()); return { what: 'guide', count: n, at } }
  if (Array.isArray(d.products)) { const rows = d.products.filter((p: any) => Number.isInteger(p?.idProduct) && p.name).map((p: any) => [p.idProduct, String(p.name), Number(p.idExpansion) || 0] as [number, string, number]); if (!rows.length) throw new Error('No products were found in this file.'); lists[game] = { at, name, rows }; await device.setMeta('cm_products_' + game, lists[game]); ls.forEach(f => f()); return { what: 'products', count: rows.length, at } }
  throw new Error('This is not a Cardmarket price guide or product list.')
}
/** Products in your file that can be this card. They are only offered: several artworks often share one name, so you decide. */
export function productsLike(s: Subject): { id: number; name: string; low: number | null; trend: number | null }[] {
  const l = lists[s.game]?.rows; if (!l) return []; const key = (t: string) => plain(t).replace(/[^\p{L}\d]/gu, ''), n = key(bare(s.name)), num = key(s.number.split('/')[0]); if (n.length < 2) return []
  const named = l.filter(([, name]) => { const k = key(name.replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')); return k === n || (n.length > 4 && (k.startsWith(n) || n.startsWith(k) && k.length > 4)) }), same = named.filter(([, name]) => num && key(name).includes(num)), hits = same.length ? same : named
  return hits.slice(0, 40).map(([id, name]) => { const r = guides[s.game]?.rows[id]; return { id, name, low: r?.[0] || null, trend: r?.[1] || null } })
}
const fromRow = (r: number[], foil: boolean): Figures => { const x = r.slice(foil ? 6 : 0, foil ? 12 : 6); return Object.fromEntries(COLS.map((k, i) => [k, x[i] || null])) as Figures }
/** Cardmarket figures for one ungraded card: your own file when it is newer than a week, otherwise TCGdex. Never a similar product. */
export async function cardmarket(b: Book, s: Subject): Promise<Got> {
  const l = linkOf(b, s), known = l?.product_id ? { id: l.product_id as number, foil: s.game !== 'pokemon' && s.finishCode === 'holo', note: '' } : productFor(s), g = guides[s.game]
  if (known && g && (s.game !== 'pokemon' || Date.now() - Date.parse(g.at) < 7 * 864e5)) { const r = g.rows[known.id]; if (r) { const plainOne = fromRow(r, known.foil), other = fromRow(r, !known.foil), swap = !some(plainOne) && s.game !== 'pokemon' && !s.finishCode && some(other), figures = swap ? other : plainOne; if (some(figures)) return { ok: true, figures, product: known.id, updated: g.at, via: 'Your Cardmarket file', foil: swap ? !known.foil : known.foil, note: [known.note, s.game !== 'pokemon' && !s.finishCode && some(plainOne) && some(other) && 'The price of the non-foil version. Choose the finish of your card to see the foil one.', swap && 'Only a foil version has prices.'].filter(Boolean).join(' ') } } if (s.game !== 'pokemon') return { ok: false, state: 'nothing', why: 'Your Cardmarket file has no price for this product.' } }
  if (s.game !== 'pokemon') return { ok: false, state: 'manual', why: g ? 'Choose which Cardmarket product it is.' : isGame(s.game) ? 'No automatic source for this game. Look it up on Cardmarket, or load a Cardmarket price file.' : 'No source is known for this game. Look it up yourself.' }
  const f = cardFor(s); if (!f) return { ok: false, state: 'manual', why: 'This card is not matched with the card list, so no price can be taken for certain.' }; if (!CAN_DOWNLOAD) return { ok: false, state: 'failed', why: 'This view cannot go online.' }; if (!navigator.onLine) return { ok: false, state: 'failed', why: 'You are offline.' }
  if (market && !known) return { ok: false, state: 'manual', why: special({ kind: 'card', name: s.name, set: s.set, number: s.number, language: s.language, finish: s.finishCode }) ? `The price source has no separate product for ${s.finish}.` : 'The price source does not know the Cardmarket product of this card.' }
  let d: any; try { const r = await fetch(`https://api.tcgdex.net/v2/${f.language}/cards/${encodeURIComponent(f.api)}`, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(20000) }); if (r.status === 404) return { ok: false, state: 'nothing', why: 'The price source does not have this card.' }; if (r.status === 429) return { ok: false, state: 'failed', why: 'The price source asked the app to wait.', wait: Number(r.headers.get('retry-after')) || 3600 }; if (!r.ok) return { ok: false, state: 'failed', why: 'The price source did not answer. Try again later.' }; d = await r.json() } catch { return { ok: false, state: 'failed', why: 'The price source could not be reached. Try again later.' } }
  return fromTcgdex(d, s, known)
}
/** Takes the price of the exact version out of a TCGdex answer. The product number must agree, or there is no price. */
export function fromTcgdex(d: any, s: Subject, known?: { id: number; foil: boolean; note: string }): Got {
  const v = special({ kind: 'card', name: s.name, set: s.set, number: s.number, language: s.language, finish: s.finishCode }), all: any[] = Array.isArray(d?.variants_detailed) ? d.variants_detailed : [], own = v ? all.find(VERSION[v] ?? (() => false)) : undefined, id = (x: any) => Number(x?.thirdParty?.cardmarket) || 0
  const pools = [own?.pricing?.cardmarket, ...all.map(x => x?.pricing?.cardmarket), d?.pricing?.cardmarket].filter(Boolean), want = known?.id || (v ? id(own) : 0), p = want ? pools.find(x => Number(x.idProduct) === want) ?? all.find(x => id(x) === want)?.pricing?.cardmarket : v ? undefined : d?.pricing?.cardmarket
  if (!p) return { ok: false, state: 'nothing', why: 'The price source has no price for this exact version.' }; if (p.unit && p.unit !== 'EUR') return { ok: false, state: 'nothing', why: 'The price source answered in another currency.' }
  const foil = known?.foil ?? false, figures = read(p, foil ? '-holo' : ''); if (!some(figures)) return { ok: false, state: 'nothing', why: 'Cardmarket publishes no price for it at the moment.' }; if (!/^\d{4}-/.test(String(p.updated ?? ''))) return { ok: false, state: 'nothing', why: 'The price has no date, so it is not used.' }
  return { ok: true, figures, product: Number(p.idProduct) || want, updated: String(p.updated), via: 'Cardmarket, through TCGdex', foil, note: known?.note ?? '' }
}
export const pricesOp = (s: Subject, g: Extract<Got, { ok: true }>, run = ''): Op => ({ operation_type: 'record.create', payload: { table: 'research_prices', values: { id: newId(), card_version_id: s.id, source: 'cardmarket', product_id: g.product || null, currency_code: 'EUR', low: g.figures.low, trend: g.figures.trend, avg: g.figures.avg, avg1: g.figures.avg1, avg7: g.figures.avg7, avg30: g.figures.avg30, foil: g.foil, updated_at: g.updated, via: g.via, note: g.note || null, url: g.product ? productUrl(s.game, g.product) : null, run_id: run || null, created_at: new Date().toISOString() } } })
export const pricesOf = (b: Book, version: string) => b.by('research_prices', 'card_version_id', version).slice().sort((x, y) => x.created_at < y.created_at ? 1 : -1)

// ---------------------------------------------------------------- results you write down
export type Evidence = { id: string; card_version_id: string; track: string; label: string | null; source: Source; kind: Kind; amount_minor: number; currency_code: string; eur_per_unit: number | null; rate_note: string | null; on: string; url: string | null; title: string | null; condition: string | null; language: string | null; note: string | null; created_at: string; deleted_at: string | null }
export const evidence = (b: Book, version: string, track?: string) => (b.by('research_evidence', 'card_version_id', version) as Evidence[]).filter(e => !e.deleted_at && (!track || e.track === track)).sort((x, y) => x.on < y.on ? 1 : x.on > y.on ? -1 : x.created_at < y.created_at ? 1 : -1)
export const euros = (e: Evidence) => eurOf(e.amount_minor, e.currency_code, e.eur_per_unit)
/** Only a sale with its own link can be checked again, so only that one is called verified. */
export const verified = (e: Evidence) => e.kind === 'sale' && !!e.url && e.on <= today()
export const daysFor = (track: string) => track.startsWith('BGS ') ? 30 : 60
export const ago = (days: number, from = today()) => new Date(Date.parse(from + 'T12:00:00Z') - days * 864e5).toISOString().slice(0, 10)
export const recent = (e: Evidence, day = today()) => e.on >= ago(daysFor(e.track), day) && e.on <= day
/** ALT, Komp and Card Ladder also list eBay sales. The same amount on the same day, or the same link, is one sale and counts once. */
export function distinct(l: Evidence[]): { sale: Evidence; also: Evidence[] }[] { const out: { sale: Evidence; also: Evidence[] }[] = []; for (const e of l) { const same = out.find(o => (e.url && o.sale.url === e.url) || (o.sale.source !== e.source && !o.also.some(a => a.source === e.source) && o.sale.currency_code === e.currency_code && o.sale.amount_minor === e.amount_minor && Math.abs(Date.parse(o.sale.on) - Date.parse(e.on)) <= 864e5)); same ? same.also.push(e) : out.push({ sale: e, also: [] }) } return out }
export const ENOUGH = 3
export type Estimate = { cents: number; low: number; high: number; sales: Evidence[]; text: string } | { cents: null; text: string }
/** The middle one of the recent verified sales of exactly this card and grade. With fewer than three there is no estimate. */
export function estimate(l: Evidence[], track: string, label: string | null = null, day = today()): Estimate {
  const days = daysFor(track), sales = l.filter(e => e.track === track && e.kind === 'sale'), fit = sales.filter(e => verified(e) && recent(e, day) && euros(e) != null && (e.label ?? null) === label), one = distinct(fit), n = one.length, period = days === 30 ? 'the last 30 days' : 'the last two months'
  if (n < ENOUGH) return { cents: null, text: `No estimate: it needs at least ${ENOUGH} verified sales of this exact card${track === 'raw' ? ', ungraded,' : ` in ${track}`} from ${period}, and there ${n === 1 ? 'is 1' : `are ${n || 'none'}`}.` }
  const v = one.map(o => euros(o.sale)!).sort((a, b) => a - b), mid = n % 2 ? v[(n - 1) / 2] : Math.round((v[n / 2 - 1] + v[n / 2]) / 2), twice = fit.length - n, left = sales.length - fit.length
  return { cents: mid, low: v[0], high: v[n - 1], sales: one.map(o => o.sale), text: `The median, or middle price, of ${n} verified sales from ${period}${track === 'raw' ? '' : `, all ${track}${label ? ` ${label}` : ''}`}. Prices in other currencies were converted with the rate of the day of each sale.${twice ? ` ${twice} ${twice === 1 ? 'entry was' : 'entries were'} the same sale shown by another site, so ${twice === 1 ? 'it is' : 'they are'} not counted twice.` : ''}${left ? ` ${left} other ${left === 1 ? 'sale was' : 'sales were'} left out, for being older, without a link or a euro amount, or of another label.` : ''}` }
}
/** Tries to read a result copied from a page. It only fills the form: you check every field before it is saved. */
export function readResult(text: string): { amount?: string; currency?: string; on?: string; url?: string; track?: string; title?: string } {
  const out: ReturnType<typeof readResult> = {}, url = /https:\/\/\S+/.exec(text)?.[0]; if (url) out.url = url.replace(/[),.]+$/, ''); const t = text.replace(/https:\/\/\S+/g, ' ')
  const SIGN: Record<string, string> = { '€': 'EUR', EUR: 'EUR', '$': 'USD', 'US $': 'USD', US$: 'USD', USD: 'USD', '£': 'GBP', GBP: 'GBP', JPY: 'JPY' }, m = /(US ?\$|\$|€|£|EUR|USD|GBP|JPY)\s?(\d[\d.,]*)|(\d[\d.,]*)\s?(€|EUR|USD|GBP|JPY)/.exec(t); if (m) { let n = (m[2] ?? m[3]).replace(/[.,]$/, ''); const last = Math.max(n.lastIndexOf('.'), n.lastIndexOf(',')), dec = last >= 0 && n.length - last - 1 <= 2; n = dec ? n.slice(0, last).replace(/[.,]/g, '') + '.' + n.slice(last + 1) : n.replace(/[.,]/g, ''); out.amount = n; out.currency = SIGN[(m[1] ?? m[4]).replace('US$', 'US $')] ?? SIGN[m[1] ?? m[4]] }
  const d = /\b(\d{4}-\d{2}-\d{2})\b/.exec(t)?.[1] ?? [/\b(\d{1,2}(?:st|nd|rd|th)? (?:de )?[A-Za-zé]{3,10}\.?,? (?:de )?\d{4})\b/, /\b([A-Za-z]{3,9}\.? \d{1,2},? \d{4})\b/].map(r => r.exec(t)?.[1]).map(x => x ? readDate(x) : '').find(Boolean); if (d) out.on = d
  const g = /\b(PSA|BGS|CGC|SGC|ACE|TAG)\s*(?:GEM\s*(?:MT|MINT)|PRISTINE|MINT|BLACK LABEL)?\s*(10|[1-9](?:\.5)?)\b/i.exec(t); if (g) out.track = `${g[1].toUpperCase()} ${g[2]}`; const line = t.split('\n').map(x => x.trim()).filter(x => x.length > 12 && !/^(sold|vendido)\b/i.test(x)).sort((a, b) => b.length - a.length)[0]; if (line) out.title = line.slice(0, 160); return out
}
/** The European Central Bank rate of a day, through frankfurter.dev. At weekends it is the last working day before. */
export async function rateFor(currency: string, on: string): Promise<{ rate: number; note: string } | null> {
  if (currency === 'EUR') return { rate: 1, note: '' }; const k = 'rate_' + currency + '_' + on, kept = await device.getMeta<{ rate: number; note: string }>(k).catch(() => undefined); if (kept) return kept; if (!CAN_DOWNLOAD || !navigator.onLine) return null
  try { const r = await fetch(`https://api.frankfurter.dev/v1/${on}?base=${currency}&symbols=EUR`, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(15000) }); if (!r.ok) return null; const d = await r.json(), rate = Number(d?.rates?.EUR); if (!(rate > 0) || d.base !== currency) return null; const v = { rate, note: `European Central Bank rate of ${d.date}` }; if (on < today()) await device.setMeta(k, v).catch(() => {}); return v } catch { return null }
}

// ---------------------------------------------------------------- what is done and what is left
export type Result = 'found' | 'nothing' | 'failed' | 'manual' | 'skipped'
export const checkOp = (version: string, track: string, source: Source, result: Result, note = '', run = ''): Op => ({ operation_type: 'record.create', payload: { table: 'research_checks', values: { id: newId(), card_version_id: version, track, source, result, note: note || null, run_id: run || null, at: new Date().toISOString() } } })
export const lastCheck = (b: Book, version: string, track: string, source: Source, since = '') => b.by('research_checks', 'card_version_id', version).filter(c => c.track === track && c.source === source && c.at >= since).sort((x, y) => x.at < y.at ? 1 : -1)[0]
/** A source is finished once it gave something, had nothing, or you chose to leave it out. Failures and open questions stay pending. */
export const settled = (r?: Row) => !!r && ['found', 'nothing', 'skipped'].includes(r.result)
export type Run = { id: string; name: string; targets: string[]; batch: number; created_at: string; closed_at: string | null }
export const BATCH = 25
export const runs = (b: Book): Run[] => b.all('research_runs').filter(r => !r.deleted_at).map(r => ({ ...r, targets: JSON.parse(r.targets) }) as unknown as Run).sort((x, y) => x.created_at < y.created_at ? 1 : -1)
export const runOp = (id: string, name: string, keys: string[]): Op => ({ operation_type: 'record.create', payload: { table: 'research_runs', values: { id, name, targets: JSON.stringify(keys), batch: BATCH, created_at: new Date().toISOString(), closed_at: null, deleted_at: null } } })
export type Step = { key: string; version: string; track: string; sources: { source: Source; check?: Row; done: boolean }[]; state: 'done' | 'started' | 'pending' }
export function steps(b: Book, r: Run): Step[] { const rank = (key: string) => languageRank(b.get('card_versions', key.slice(0, key.indexOf('|')))?.language_code ?? ''); return r.targets.slice().sort((x, y) => rank(x) - rank(y)).map(key => { const at = key.indexOf('|'), version = key.slice(0, at), track = key.slice(at + 1), sources = needed(track).map(source => { const check = lastCheck(b, version, track, source, r.created_at); return { source, check, done: settled(check) } }), n = sources.filter(s => s.done).length; return { key, version, track, sources, state: n === sources.length ? 'done' : n || sources.some(s => s.check) ? 'started' : 'pending' } }) }
export const lastResearch = (b: Book, version: string) => b.by('research_checks', 'card_version_id', version).reduce((a, c) => c.at > a ? c.at : a, '')

// ---------------------------------------------------------------- putting a result to use
/** A new Market Price for copies you choose. Earlier prices stay in the history, and nothing else changes. */
export const applyOps = (items: string[], cents: number, source: string, note: string): Op[] => { const at = new Date().toISOString(); return items.map(item_id => ({ operation_type: 'record.create', payload: { table: 'item_valuations', values: { id: newId(), item_id, source_code: source, currency_code: 'EUR', amount_minor: cents, eur_per_unit: 1, valued_at: at, note } } })) }

// ---------------------------------------------------------------- honest source status
export type Status = 'connected' | 'public' | 'manual' | 'none'
export const STATUS: Record<Status, [string, string]> = { connected: ['Connected and tested', 't-gain'], public: ['Public information available', 't-cyan'], manual: ['Manual research required', 't-warning'], none: ['Access unavailable', 't-mist'] }
export type Test = { ok: boolean; at: string; text: string }
export const testOf = () => device.getMeta<Test>('cm_test')
/** Asks for one known card and checks that the answer is the right product, with a price and a date. */
export async function testCardmarket(): Promise<Test> {
  const s: Subject = { id: '', game: 'pokemon', gameName: 'Pokémon', name: 'Charizard ex', set: '151', code: 'MEW', number: '199/165', print: '', variant: '', rarity: '', language: 'English', languageCode: 'en', finish: 'Holo', finishCode: 'holo', edition: 'unlimited', items: [] }; let t: Test, g: Got
  if (!CAN_DOWNLOAD || !navigator.onLine) g = { ok: false, state: 'failed', why: 'You are offline.' }; else try { const r = await fetch('https://api.tcgdex.net/v2/en/cards/sv03.5-199', { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(20000) }); g = r.ok ? fromTcgdex(await r.json(), s, { id: 733794, foil: false, note: '' }) : { ok: false, state: 'failed', why: 'It did not answer.' } } catch { g = { ok: false, state: 'failed', why: 'It could not be reached.' } }
  t = g.ok ? { ok: true, at: new Date().toISOString(), text: `Charizard ex 199/165: trend ${g.figures.trend == null ? 'not given' : money(g.figures.trend, 'EUR')}, prices of ${g.updated.slice(0, 10)}` } : { ok: false, at: new Date().toISOString(), text: g.why }; await device.setMeta('cm_test', t).catch(() => {}); return t
}
export const statusOf = (game: string, source: Source, test?: Test): { status: Status; text: string } => {
  const auto = 'It offers no open access for apps and does not allow automatic collection. The app opens it, and you write down what you find.'
  if (source === 'cardmarket') { const f = guides[game]; if (game === 'pokemon') return test?.ok ? { status: 'connected', text: `Price guide, read through TCGdex. Tested on this phone on ${test.at.slice(0, 10)}. ${test.text}.` } : { status: 'public', text: test ? `The last test failed: ${test.text}` : 'Its price guide is public and can be read through TCGdex. Not tested on this phone yet.' }; if (f) return { status: 'public', text: `Your price file of ${f.at.slice(0, 10)} is loaded.` }; return { status: 'manual', text: 'No automatic source. Look cards up yourself, or load the price guide file if Cardmarket offers it for this game.' } }
  if (source === 'ebay') return { status: 'manual', text: 'Its sold listings are public, but automatic reading is not allowed and its sales interface is only for approved partners. The app opens the right search.' }
  if (source === 'alt') return { status: 'manual', text: auto + (game === 'pokemon' ? '' : ` Not confirmed that it covers ${GAME[game]}.`) }
  if (source === 'komp') return { status: 'manual', text: `No open access for apps was found. The app opens it, and you write down what you find.${game === 'riftbound' ? ' Not confirmed that it covers Riftbound.' : ''}` }
  return { status: 'manual', text: auto + ' Its full sales history needs a paid plan of your own.' + (game === 'pokemon' ? '' : ` Not confirmed that it covers ${GAME[game]}.`) }
}
