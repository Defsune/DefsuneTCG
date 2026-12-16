// Listings: what to write in an advert for one exact physical copy. Nothing here can publish, sell or change the inventory.
// Public text is built only from the fields in PublicCard. Cost, profit, notes, seller and place are not in it, so they cannot leak.
import type { Book, Row } from './book'
import type { Item } from '../screens/parts'
export type Market = 'vinted' | 'wallapop' | 'cardmarket'
export type Status = 'draft' | 'published' | 'ended'
export type Language = 'en' | 'es'
export type Listing = { id: string; item_id: string; item_ids?: string | null; marketplace: Market; status: Status; language: Language; title: string; description: string; hashtags?: string | null; price_cents: number | null; photo_ids: string; shipping_note?: string | null; shipping_cost_cents?: number | null; url: string | null; published_at: string | null; created_at: string; updated_at: string; deleted_at: string | null }
export const itemsOf = (l: Pick<Listing, 'item_id' | 'item_ids'>) => l.item_ids ? l.item_ids.split(',') : [l.item_id]
/** official: read on a page of the marketplace itself. reported: several other sites say so. */
type Source = 'official' | 'reported'
export type Place = {
  name: string; hosts: RegExp; open: (search: string, game?: string) => string; where: string
  /** What the form asks for. free: your own title and text. catalogue: you choose the card and its details. */
  form: 'free' | 'catalogue'; lots: boolean; /** most items in one advert, when the marketplace says so */ most?: number; /** identical copies may not have adverts of their own */ single: boolean; title?: [number, number]; text?: [number, number]; photos: number; limits: string
  /** Where its own hashtags belong, or nothing when it has none. */
  tags: string; category: string; tips: string[]
  fee: { percent: number; cap: number | null; from: Source; text: string }
  integration: { open: boolean; text: string; link: string }
}
/** The day on which the rules and fees below were looked up. */
export const CHECKED = '2026-12-16'
/** To add a marketplace, add its name to Market and one entry here. Every screen reads from this list. */
export const MARKETS: Record<Market, Place> = {
  vinted: { name: 'Vinted', hosts: /(^|\.)vinted\.(es|com|fr|it|de|pt|be|nl|lu|at|pl|cz|lt|ie|co\.uk|se|dk|fi|gr|hr|hu|ro|sk|si|lv|ee|com\.au)$/, open: () => 'https://www.vinted.es/items/new', where: 'Opens the page for a new item.',
    form: 'free', lots: true, most: 5, single: true, title: [5, 100], text: [5, 2000], photos: 20, limits: '20 photos come from its help pages. The lengths of title and description come from its documentation for businesses.', tags: 'Put them at the end of the description. Vinted does not allow hashtags of unrelated brands.', category: 'Look for trading cards in hobbies and collectables. Choose “No brand” if the game is not offered.',
    tips: ['First photo: the whole card. No collages and no pictures from the internet.', 'Show and describe every flaw.', 'Two identical cards may not have two adverts. Put them in one.', 'A set has up to 5 items. Its first photo shows all of them in one picture, and its cards may not have adverts of their own.'],
    fee: { percent: 0, cap: null, from: 'official', text: 'Vinted says that selling is free. The buyer pays for protection and shipping.' },
    integration: { open: false, text: 'Its interface, Vinted Pro Integrations, is only for approved Pro businesses.', link: 'https://www.vinted.co.uk/pro/integrations' } },
  wallapop: { name: 'Wallapop', hosts: /(^|\.)wallapop\.com$/, open: () => 'https://es.wallapop.com/', where: 'Opens Wallapop. Start a new item there.',
    form: 'free', lots: true, single: true, text: [1, 650], photos: 10, limits: 'Wallapop does not publish these limits. 650 characters and 10 photos are what other sites report.', tags: 'Use them if the form has a field for them. Its documentation calls that field outdated, so otherwise put them at the end of the description.', category: 'Look for collecting, then trading cards. Wallapop suggests a category from the title.',
    tips: ['The first photo is the one shown in searches.', 'Choose the state of the item: new, as good as new, good, fair.', 'With shipping on, you only give the weight.', 'The same product may not have two adverts. Wallapop counts that as spam and removes the newest one.', 'Each category has a limit of free adverts at the same time.'],
    fee: { percent: 0, cap: null, from: 'reported', text: 'Wallapop says that the buyer pays the shipping. Other sites say that selling is free, but no page of Wallapop with its fees was found.' },
    integration: { open: false, text: 'It has an official interface, Wallapop Connect, for professional sellers and partners. Wallapop has to give you an identifier and a secret. A secret cannot be kept safe in this app, because it has no server.', link: 'https://developers.wallapop.com/' } },
  cardmarket: { name: 'Cardmarket', hosts: /(^|\.)cardmarket\.com$/, open: (s, game) => 'https://www.cardmarket.com/en/' + (({ 'One Piece': 'OnePiece', Riftbound: 'Riftbound' } as Record<string, string>)[game ?? ''] ?? 'Pokemon') + '/Products/Search?searchString=' + encodeURIComponent(s), where: 'Opens a search for this card. Choose it there and sell it from its page.',
    form: 'catalogue', lots: false, single: false, photos: 1, limits: 'One picture for each card is what its users report.', tags: '', category: 'None. Every card has its own page in the catalogue.',
    tips: ['Language, condition and edition are choices, not text.', 'Use the condition guide of Cardmarket: Near Mint is stricter than many sellers think.', 'An altered card needs a picture.', 'For many cards of one expansion, Cardmarket has its own bulk listing page. It needs an activated seller account.'],
    fee: { percent: 5, cap: 10000, from: 'reported', text: 'Several sites report 5% of the price of each card, at most €100, for private sellers. The page of Cardmarket could not be read. Some orders also carry a small fee for its Trustee Service.' },
    integration: { open: false, text: 'Cardmarket is not accepting new applications for its interface.', link: 'https://help.cardmarket.com/en/cardmarket-api' } }
}
/** Room for an authorised way to publish. None is connected: each needs an approval by the marketplace. The manual way always stays. */
export type Advert = { market: Market; title: string; description: string; hashtags: string[]; price_cents: number; photos: Blob[] }
export type Connector = { ready: () => boolean; publish: (a: Advert) => Promise<{ url: string }> }
export const CONNECTORS: Partial<Record<Market, Connector>> = {}

// ---------------------------------------------------------------- price
export type Fee = { percent: number; cap: number | null; own: boolean }
/** Your own fee if you wrote one, otherwise the one that is known. */
export const feeOf = (b: Book, m: Market): Fee => { const r = b.get('marketplace_fees', m); return r && !r.deleted_at ? { percent: r.percent, cap: r.cap_cents ?? null, own: true } : { percent: MARKETS[m].fee.percent, cap: MARKETS[m].fee.cap, own: false } }
/** Rounded up to the next cent, so the estimate is never too rosy. */
export const feeFor = (price: number, f: Fee) => { const v = Math.ceil(+(price * f.percent / 100).toFixed(4)); return f.cap == null ? v : Math.min(v, f.cap) }
/** What to ask so that the reference value is left after the fee. Rounded up: to 50 cents under €50, to whole euros above. */
export function suggestPrice(reference: number, f: Fee): number { let p = f.percent >= 100 ? reference : Math.ceil(reference / (1 - f.percent / 100)); if (f.cap != null) p = Math.min(p, reference + f.cap); const step = p < 5000 ? 50 : 100; return Math.ceil(p / step) * step }
/** What does not fit the form of the marketplace. */
export function problems(m: Market, e: { title: string; description: string; hashtags: string }, photos: number, items = 1): string[] {
  const p = MARKETS[m], out: string[] = [], full = [e.description.trim(), e.hashtags.trim()].filter(Boolean).join('\n\n').length
  if (p.form === 'free') { if (p.title && e.title.trim().length > p.title[1]) out.push(`The title has ${e.title.trim().length} characters. ${p.name} takes ${p.title[1]}.`); if (p.title && e.title.trim().length < p.title[0]) out.push(`The title needs at least ${p.title[0]} characters.`); if (!p.title && !e.title.trim()) out.push('The title is empty.'); if (p.text && full > p.text[1]) out.push(`Description and hashtags have ${full} characters. ${p.name} ${m === 'wallapop' ? 'probably ' : ''}takes ${p.text[1]}.`); if (e.description.trim().length < (p.text?.[0] ?? 0)) out.push('The description is empty or too short.') }
  if (p.most && items > p.most) out.push(`${p.name} takes up to ${p.most} items in one advert. This lot has ${items}.`)
  if (photos > p.photos) out.push(`${photos} photos are included. ${p.name} ${m === 'vinted' ? '' : 'probably '}takes ${p.photos}.`); if (!photos && p.form === 'free') out.push(`No photo is included. ${p.name} needs at least one of your own.`); return out
}
export const STATUS: Record<Status, string> = { draft: 'Draft', published: 'Published', ended: 'Ended' }
export const live = (l: Row) => !l.deleted_at
export const listings = (b: Book) => (b.all('listings') as Listing[]).filter(live).sort((x, y) => x.updated_at < y.updated_at ? 1 : -1)
/** Drafts and published adverts for this copy. An ended one no longer counts. */
export const activeFor = (b: Book, item: string, m?: Market) => (b.listingsOf(item) as Listing[]).filter(l => l.status !== 'ended' && (!m || l.marketplace === m))

export type PublicCard = { game: string; kind: string; name: string; set: string; number: string; rarity: string; language: string; condition: string; finish: string; edition: string; graded: boolean; certificate: string; type: string; version: string }
export const publicCard = (i: Item, b: Book): PublicCard => ({ game: i.game === 'other' ? '' : i.gameName, kind: i.kind, name: i.name, set: i.set, number: i.number, rarity: i.rarity, language: i.language, condition: i.condition, finish: i.finish, edition: i.edition === 'Unlimited' ? '' : i.edition, graded: i.graded, certificate: i.graded ? b.get('card_copies', i.id)?.certificate_number ?? '' : '', type: i.type, version: i.variant && !i.name.toLowerCase().includes(i.variant.toLowerCase()) ? i.variant : '' })
const ES: Record<string, string> = { English: 'Inglés', Spanish: 'Español', Japanese: 'Japonés', French: 'Francés', German: 'Alemán', Italian: 'Italiano', Portuguese: 'Portugués', Korean: 'Coreano', 'Chinese (Simplified)': 'Chino simplificado', 'Chinese (Traditional)': 'Chino tradicional' }
const WORDS = { en: { card: 'Pokémon card', sealed: 'Pokémon sealed product', set: 'Expansion', number: 'Number', rarity: 'Rarity', language: 'Language', condition: 'Condition', grade: 'Graded', cert: 'certificate', finish: 'Finish', edition: 'Edition', type: 'Product', version: 'Version', photos: 'The photos show the exact item for sale.', see: 'See photos.' }, es: { card: 'Carta Pokémon', sealed: 'Producto sellado Pokémon', set: 'Expansión', number: 'Número', rarity: 'Rareza', language: 'Idioma', condition: 'Estado', grade: 'Gradeada', cert: 'certificado', finish: 'Acabado', edition: 'Edición', type: 'Producto', version: 'Versión', photos: 'Las fotos muestran el artículo exacto que se vende.', see: 'Ver fotos.' } }
export const searchText = (c: PublicCard) => [c.name, c.number.split('/')[0], c.kind === 'sealed' && c.set].filter(Boolean).join(' ')
/** A first version from what the inventory already knows. You can change every word. */
export function suggest(c: PublicCard, m: Market, language: Language, photos: boolean): { title: string; description: string } {
  const named = (t: string) => t.replace(/ ?Pokémon/, c.game ? ' ' + c.game : '').trim(), w = { ...WORDS[language], card: named(WORDS[language].card), sealed: named(WORDS[language].sealed) }, say = (x: string) => language === 'es' ? ES[x] ?? x : x, sealed = c.kind === 'sealed'
  if (m === 'cardmarket') return { title: [c.name, c.number, c.set].filter(Boolean).join(' · '), description: [c.graded && `${c.condition}${c.certificate ? `, ${w.cert} ${c.certificate}` : ''}.`, photos && w.see].filter(Boolean).join(' ') }
  const row = (n: string, v: string | false) => v ? `${n}: ${v}` : false
  const parts = [sealed ? '' : w.card, c.name, c.version, c.number, c.set !== c.name && c.set, !sealed && c.condition, c.language && say(c.language)], max = MARKETS[m].title?.[1] ?? Infinity, text = () => parts.filter(Boolean).join(' ')
  for (const k of [4, 2, 0]) if (text().length > max) parts[k] = ''   // the description still has everything
  return { title: text(),
    description: [`${sealed ? w.sealed : w.card}: ${c.name}`, '', row(w.set, c.set), row(w.number, c.number), sealed && row(w.type, c.type), row(w.rarity, c.rarity), row(w.version, c.version), row(w.language, c.language && say(c.language)), c.graded ? row(w.grade, `${c.condition}${c.certificate ? ` (${w.cert} ${c.certificate})` : ''}`) : !sealed && row(w.condition, c.condition), !sealed && row(w.finish, c.finish !== 'Normal' && c.finish), row(w.edition, c.edition), ...(photos ? ['', w.photos] : [])].filter(x => x !== false).join('\n') }
}
/** One advert for several cards. Every card is named with its own language and condition, so the buyer knows exactly what is in it. */
export function suggestLot(cards: PublicCard[], m: Market, language: Language, photos: boolean, shipping = ''): { title: string; description: string } {
  const es = language === 'es', say = (x: string) => es ? ES[x] ?? x : x, games = [...new Set(cards.map(c => c.game).filter(Boolean))], game = games.length === 1 ? games[0] : '', all = cards.every(c => c.kind === 'card'), noun = es ? all ? 'cartas' : 'artículos' : all ? 'cards' : 'items', head = es ? `Lote ${cards.length} ${noun}${game && ' ' + game}` : `Lot of ${cards.length}${game && ' ' + game} ${noun}`, max = MARKETS[m].title?.[1] ?? 60, names = [...new Set(cards.map(c => c.name))]
  let title = head; for (const [n, x] of names.entries()) { const next = title + (n ? ', ' : ': ') + x; if (next.length > max) break; title = next }
  const line = (c: PublicCard, n: number) => `${n + 1}. ${[[c.name, c.version, c.number].filter(Boolean).join(' '), games.length > 1 && c.game, c.set !== c.name && c.set, c.language && say(c.language), c.graded ? `${c.condition}${c.certificate ? ` (${WORDS[language].cert} ${c.certificate})` : ''}` : c.kind === 'sealed' ? c.type : c.condition].filter(Boolean).join(', ')}`
  return { title, description: [`${head}:`, '', ...cards.map(line), '', es ? 'Se venden juntas. El precio es por todo el lote.' : 'Sold together. The price is for the whole lot.', ...(shipping.trim() ? [`${es ? 'Envío' : 'Shipping'}: ${shipping.trim()}`] : []), ...(photos ? [es ? 'Las fotos muestran los artículos exactos que se venden.' : 'The photos show the exact items for sale.'] : [])].join('\n') }
}
/** Hashtags that describe these cards and nothing else. */
export function suggestTags(cards: PublicCard[], m: Market): string {
  if (!MARKETS[m].tags) return ''; const tag = (t: string) => { const x = t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\([^)]*\)/g, '').replace(/[^\p{L}\d]/gu, '').toLowerCase(); return x.length > 1 && !/^\d+$/.test(x) ? '#' + x : '' }
  const few = cards.length <= 3, l = [...new Set(cards.map(c => c.game))].flatMap(g => g === 'Pokémon' ? ['#pokemon', '#pokemontcg', '#cartaspokemon'] : g === 'One Piece' ? ['#onepiece', '#onepiececardgame', '#optcg'] : g === 'Riftbound' ? ['#riftbound', '#riftboundtcg'] : []); if (few) for (const c of cards) l.push(tag(c.name), tag(c.set)); for (const c of cards) if (c.graded) l.push(tag(c.condition.split(' ')[0])); return [...new Set(l.filter(Boolean))].slice(0, 10).join(' ')
}
/** The same facts as separate choices, for forms that ask for them one by one. */
export const facts = (c: PublicCard): [string, string][] => ([['Game', c.game], ['Name', c.name], ['Expansion', c.set], ['Number', c.number], ['Rarity', c.rarity], ['Version', c.version], ['Language', c.language], [c.graded ? 'Grade' : 'Condition', c.kind === 'sealed' ? '' : c.condition], ['Certificate', c.certificate], ['Finish', c.kind === 'sealed' ? '' : c.finish], ['Edition', c.edition], ['Product', c.kind === 'sealed' ? c.type : '']] as [string, string][]).filter(x => x[1])
export function checkUrl(text: string, m: Market): { url: string } | { problem: string } { let u: URL; try { u = new URL(text.trim()) } catch { return { problem: 'This is not a complete link. Copy it from the published advert, starting with https://' } } if (u.protocol !== 'https:') return { problem: 'The link must start with https://' }; if (!MARKETS[m].hosts.test(u.hostname)) return { problem: `This link is not from ${MARKETS[m].name}.` }; return { url: u.href } }

// ---------------------------------------------------------------- photos and prices of your own copy
const SLAB = ['slab_front', 'slab_back', 'certificate', 'detail'], SHOW = ['front', 'back', 'detail', 'certificate']   // receipts and reference pictures never belong in an advert
export const photosOf = (b: Book, item: string) => { const l = b.by('photos', 'item_id', item).filter(p => !p.deleted_at), S = l.some(p => p.role.startsWith('slab_')) ? SLAB : SHOW; return l.filter(p => S.includes(p.role)).sort((x, y) => S.indexOf(x.role) - S.indexOf(y.role)).map(p => p.id as string) }   // once graded, only the slab is shown
/** For a lot: the main photo of every card first, then the others. */
export const photosOfAll = (b: Book, ids: string[]) => { const l = ids.map(i => photosOf(b, i)); return [...l.flatMap(x => x.slice(0, 1)), ...l.flatMap(x => x.slice(1))] }
/** Photos of a whole lot are kept with its first card. They are offered, never included by themselves, because that card may have been in another lot. */
export const lotPhotos = (b: Book, first: string) => b.by('photos', 'item_id', first).filter(p => !p.deleted_at && p.role === 'lot').map(p => p.id as string)
export const personal = (i: Item): number | null => i.raw.personal_value_cents ?? null
export const money = (c: number | null | undefined) => c == null ? '' : (c / 100).toFixed(2)
/** The whole advert as text, ready to paste. Nothing private goes through here. */
export function advert(l: Pick<Listing, 'marketplace' | 'language' | 'title' | 'description' | 'hashtags'>, price: string, card: PublicCard): string {
  const cm = MARKETS[l.marketplace].form === 'catalogue', d = l.description.trim()
  return [cm ? '' : l.title.trim(), cm ? facts(card).map(([k, v]) => `${k}: ${v}`).join('\n') : d, cm ? '' : (l.hashtags ?? '').trim(), price && `${l.language === 'es' && !cm ? 'Precio' : 'Price'}: ${price}`, cm && d ? `Comments: ${d}` : ''].filter(Boolean).join('\n\n')
}
