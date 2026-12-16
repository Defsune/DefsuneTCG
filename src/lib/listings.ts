// Listings: what to write in an advert for one exact physical copy. Nothing here can publish, sell or change the inventory.
// Public text is built only from the fields in PublicCard. Cost, profit, notes, seller and place are not in it, so they cannot leak.
import type { Book, Row } from './book'
import type { Item } from '../screens/parts'
export type Market = 'vinted' | 'wallapop' | 'cardmarket'
export type Status = 'draft' | 'published' | 'ended'
export type Language = 'en' | 'es'
export type Listing = { id: string; item_id: string; marketplace: Market; status: Status; language: Language; title: string; description: string; price_cents: number | null; photo_ids: string; url: string | null; published_at: string | null; created_at: string; updated_at: string; deleted_at: string | null }
export const MARKETS: Record<Market, { name: string; hosts: RegExp; open: (search: string, game?: string) => string; where: string }> = {
  vinted: { name: 'Vinted', hosts: /(^|\.)vinted\.(es|com|fr|it|de|pt|be|nl|lu|at|pl|cz|lt|ie|co\.uk|se|dk|fi|gr|hr|hu|ro|sk|si|lv|ee|com\.au)$/, open: () => 'https://www.vinted.es/items/new', where: 'Opens the page for a new item.' },
  wallapop: { name: 'Wallapop', hosts: /(^|\.)wallapop\.com$/, open: () => 'https://es.wallapop.com/', where: 'Opens Wallapop. Start a new item there.' },
  cardmarket: { name: 'Cardmarket', hosts: /(^|\.)cardmarket\.com$/, open: (s, game) => 'https://www.cardmarket.com/en/' + (({ 'One Piece': 'OnePiece', Riftbound: 'Riftbound' } as Record<string, string>)[game ?? ''] ?? 'Pokemon') + '/Products/Search?searchString=' + encodeURIComponent(s), where: 'Opens a search for this card. Choose it there and sell it from its page.' }
}
export const STATUS: Record<Status, string> = { draft: 'Draft', published: 'Published', ended: 'Ended' }
export const live = (l: Row) => !l.deleted_at
export const listings = (b: Book) => (b.all('listings') as Listing[]).filter(live).sort((x, y) => x.updated_at < y.updated_at ? 1 : -1)
/** Drafts and published adverts for this copy. An ended one no longer counts. */
export const activeFor = (b: Book, item: string, m?: Market) => (b.by('listings', 'item_id', item) as Listing[]).filter(l => live(l) && l.status !== 'ended' && (!m || l.marketplace === m))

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
  return { title: [sealed ? '' : w.card, c.name, c.version, c.number, c.set !== c.name && c.set, !sealed && c.condition, c.language && say(c.language)].filter(Boolean).join(' '),
    description: [`${sealed ? w.sealed : w.card}: ${c.name}`, '', row(w.set, c.set), row(w.number, c.number), sealed && row(w.type, c.type), row(w.rarity, c.rarity), row(w.version, c.version), row(w.language, c.language && say(c.language)), c.graded ? row(w.grade, `${c.condition}${c.certificate ? ` (${w.cert} ${c.certificate})` : ''}`) : !sealed && row(w.condition, c.condition), !sealed && row(w.finish, c.finish !== 'Normal' && c.finish), row(w.edition, c.edition), ...(photos ? ['', w.photos] : [])].filter(x => x !== false).join('\n') }
}
/** The same facts as separate choices, for forms that ask for them one by one. */
export const facts = (c: PublicCard): [string, string][] => ([['Game', c.game], ['Name', c.name], ['Expansion', c.set], ['Number', c.number], ['Rarity', c.rarity], ['Version', c.version], ['Language', c.language], [c.graded ? 'Grade' : 'Condition', c.kind === 'sealed' ? '' : c.condition], ['Certificate', c.certificate], ['Finish', c.kind === 'sealed' ? '' : c.finish], ['Edition', c.edition], ['Product', c.kind === 'sealed' ? c.type : '']] as [string, string][]).filter(x => x[1])
export function checkUrl(text: string, m: Market): { url: string } | { problem: string } { let u: URL; try { u = new URL(text.trim()) } catch { return { problem: 'This is not a complete link. Copy it from the published advert, starting with https://' } } if (u.protocol !== 'https:') return { problem: 'The link must start with https://' }; if (!MARKETS[m].hosts.test(u.hostname)) return { problem: `This link is not from ${MARKETS[m].name}.` }; return { url: u.href } }
