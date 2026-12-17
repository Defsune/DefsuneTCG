// Turns what you type about an item into records. Until a card catalogue is connected, your own entries are the catalogue:
// the same card typed twice is recognised and stored once.
import type { Book, Op, Row } from './book'
import type { Photo } from './device'
import { gameOf } from './labels'
import { newId } from './store'
export type Entry = { game: string; key: string; kind: 'card' | 'sealed'; name: string; set: string; setCode: string; setTotal: number; number: string; language: string; finish: string; edition: string; rarity: string; graded: boolean; condition: string; company: string; grade: string; cert: string; sealedType: string; price: string; market: string; qty: string; notes: string; place: string; print?: string; variant?: string; type?: string }
export const blankEntry = (kind: 'card' | 'sealed' = 'card'): Entry => ({ game: 'pokemon', key: newId(), kind, name: '', set: '', setCode: '', setTotal: 0, number: '', language: 'en', edition: 'unlimited', finish: kind === 'card' ? 'holo' : 'normal', rarity: '', graded: false, condition: 'NM', company: 'PSA', grade: '10', cert: '', sealedType: 'booster_box', price: '', market: '', qty: '1', notes: '', place: '' })
export const COMPANIES = ['PSA', 'BGS', 'CGC', 'ACE', 'PCA', 'GG', 'SGC', 'AP', 'PCG', 'Other'], GRADES = ['10', '9.5', '9', '8.5', '8', '7.5', '7', '6.5', '6', '5.5', '5', '4.5', '4', '3.5', '3', '2.5', '2', '1.5', '1']
export const RARITIES = ['Common', 'Uncommon', 'Rare', 'Rare holo', 'Double rare', 'Ultra rare', 'Illustration rare', 'Special illustration rare', 'Hyper rare', 'Secret rare', 'Shiny rare', 'Amazing rare', 'Promo']
export const SETS = ['151', 'Prismatic Evolutions', 'Surging Sparks', 'Stellar Crown', 'Shrouded Fable', 'Twilight Masquerade', 'Temporal Forces', 'Paldean Fates', 'Paradox Rift', 'Obsidian Flames', 'Paldea Evolved', 'Scarlet & Violet', 'Journey Together', 'Destined Rivals', 'Crown Zenith', 'Silver Tempest', 'Lost Origin', 'Pokémon GO', 'Astral Radiance', 'Brilliant Stars', 'Fusion Strike', 'Celebrations', 'Evolving Skies', 'Chilling Reign', 'Battle Styles', 'Shining Fates', 'Vivid Voltage', "Champion's Path", 'Darkness Ablaze', 'Rebel Clash', 'Sword & Shield', 'Cosmic Eclipse', 'Hidden Fates', 'Unified Minds', 'Unbroken Bonds', 'Team Up', 'Lost Thunder', 'Evolutions', 'Base Set', 'Jungle', 'Fossil', 'Team Rocket', 'Gym Heroes', 'Gym Challenge', 'Neo Genesis', 'Neo Discovery', 'Neo Revelation', 'Neo Destiny']
/** Typing another name, number, set or game means it is no longer the printing that was chosen from the list. */
export const typed = (now: Entry, c: Partial<Entry>): Partial<Entry> => { if ('print' in c) return c; const k = ['name', 'number', 'set', 'game'] as const; return (now.print || now.variant || now.type) && (k.some(x => x in c && c[x] !== now[x]) || ('language' in c && (c.language === 'ja') !== (now.language === 'ja'))) ? { ...c, print: '', variant: '', type: '' } : c }
const low = (s: unknown) => String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' '), code = (s: string) => low(s).replace(/ /g, '_') || null
const mark = (game: string) => game === 'pokemon' ? {} : { game_code: game }
/** Collects the records still missing, looking first at what exists and then at what this same form is adding. */
export class Maker {
  ops: Op[] = []; private fresh: [string, Row][] = []
  constructor(private book: Book) {}
  /** Records with the same key, the ones in the book first. Without it, thousands of new cards would each be compared with all the others. */
  private seen = new Map<string, Map<string, Row[]>>()
  private near(table: string, key: (r: Row) => string, k: string) { let m = this.seen.get(table); if (!m) { m = new Map(); for (const r of [...this.book.all(table).filter(r => !r.deleted_at), ...this.fresh.filter(([t]) => t === table).map(([, r]) => r)]) { const x = key(r), l = m.get(x); l ? l.push(r) : m.set(x, [r]) } this.seen.set(table, m) } let l = m.get(k); if (!l) m.set(k, l = []); return l }
  private one(table: string, key: (r: Row) => string, k: string, same: (r: Row) => boolean, values: () => Row): string { const l = this.near(table, key, k), f = l.find(same); if (f) return f.id; const r = { id: newId(), ...values() }; l.push(r); this.fresh.push([table, r]); this.ops.push({ operation_type: 'record.create', payload: { table, values: r } }); return r.id as string }
  set(name: string, code = '', total = 0, game = 'pokemon') { return name.trim() ? this.one('card_sets', r => low(r.name), low(name), r => low(r.name) === low(name) && gameOf(r) === game, () => ({ ...mark(game), set_code: code || null, name: name.trim(), region: 'international', total_card_count: total || null })) : null }
  place(name: string) { return name.trim() ? this.one('locations', r => low(r.name), low(name), r => low(r.name) === low(name), () => ({ name: name.trim(), kind: 'other' })) : null }
  card(e: Entry) {
    const set_id = this.set(e.set, e.setCode, e.setTotal, e.game), card_id = this.one('cards', r => low(r.name) + '|' + low(r.collector_number), low(e.name) + '|' + low(e.number), r => gameOf(r) === e.game && low(r.name) === low(e.name) && (r.set_id ?? null) === set_id && low(r.collector_number) === low(e.number) && (r.print_code ?? '') === (e.print ?? '') && (!code(e.rarity) || r.rarity_code === code(e.rarity)), () => ({ ...mark(e.game), set_id, collector_number: e.number.trim(), name: e.name.trim(), rarity_code: code(e.rarity), category: e.game === 'pokemon' ? { Trainer: 'trainer', Energy: 'energy' }[e.type ?? ''] ?? 'pokemon' : 'other', ...(e.print ? { print_code: e.print } : {}), ...(e.variant ? { variant: e.variant } : {}), ...(e.type ? { card_type: e.type } : {}) }))
    return this.one('card_versions', r => r.card_id, card_id, r => r.card_id === card_id && (r.language_code ?? '') === e.language && (r.finish_code ?? '') === e.finish && (e.edition ? (r.edition_code ?? 'unlimited') === e.edition : r.edition_code === null), () => ({ card_id, language_code: e.language || null, finish_code: e.finish || null, edition_code: e.edition || null }))
  }
  sealed(e: Entry) { const set_id = this.set(e.set, '', 0, e.game); return this.one('sealed_products', r => low(r.name), low(e.name), r => gameOf(r) === e.game && low(r.name) === low(e.name) && (r.set_id ?? null) === set_id && r.type_code === e.sealedType && (r.language_code ?? '') === e.language, () => ({ ...mark(e.game), set_id, type_code: e.sealedType, name: e.name.trim(), language_code: e.language || null })) }
  /** One physical item. */
  item(e: Entry) {
    const base = { item_id: newId(), line_id: newId(), item_kind: e.kind, notes: e.notes.trim() || null, location_id: this.place(e.place) }
    return e.kind === 'card' ? { ...base, card_version_id: this.card(e), ...state(e) } : { ...base, sealed_product_id: this.sealed(e) }
  }
}
export const state = (e: Entry) => e.graded ? { condition_code: null, grading_company_code: e.company, grade: +e.grade, certificate_number: e.cert.trim() || null } : { condition_code: e.condition || null, grading_company_code: null, grade: null, certificate_number: null }
export const valueOp = (item_id: string, cents: number): Op => ({ operation_type: 'record.create', payload: { table: 'item_valuations', values: { id: newId(), item_id, source_code: 'own', currency_code: 'EUR', amount_minor: cents, eur_per_unit: 1, valued_at: new Date().toISOString() } } })
/** An existing item as form values, to edit it or to add another copy. */
export function entryOf(b: Book, id: string): Entry {
  const i = b.get('inventory_items', id)!, card = i.item_kind === 'card', k = card ? b.get('card_copies', id)! : b.get('sealed_units', id)!, v = card ? b.get('card_versions', k.card_version_id) : undefined, c = card ? b.get('cards', v?.card_id) : b.get('sealed_products', k.sealed_product_id), s = b.get('card_sets', c?.set_id)
  return { ...blankEntry(i.item_kind), game: gameOf(c), name: c?.name ?? '', set: s?.name ?? '', setCode: s?.set_code ?? '', setTotal: s?.total_card_count ?? 0, number: c?.collector_number ?? '', print: c?.print_code ?? '', variant: c?.variant ?? '', type: c?.card_type ?? '', language: (v ?? c)?.language_code ?? '', finish: v?.finish_code ?? '', edition: v?.edition_code ?? 'unlimited', rarity: c?.rarity_code ? c.rarity_code[0].toUpperCase() + c.rarity_code.slice(1).replace(/_/g, ' ') : '', graded: !!k.grading_company_code, condition: k.condition_code ?? (k.grading_company_code ? 'NM' : ''), company: k.grading_company_code ?? 'PSA', grade: String(k.grade ?? '10'), cert: k.certificate_number ?? '', sealedType: c?.type_code ?? 'other', notes: i.notes ?? '', place: b.get('locations', i.location_id)?.name ?? '' }
}
/** Saves edits to one physical item. Cost, date and history are never touched here. */
export function editOps(b: Book, id: string, e: Entry, shared?: Maker): Op[] {
  const m = shared ?? new Maker(b), i = b.get('inventory_items', id)!, out: Op[] = [], edit = (table: string, next: Row) => { const r = b.get(table, id)!, ch = Object.fromEntries(Object.entries(next).filter(([k, v]) => (r[k] ?? null) !== (v ?? null))); if (Object.keys(ch).length) out.push({ operation_type: 'record.edit', payload: { table, key: id, base: Object.fromEntries(Object.keys(ch).map(k => [k, r[k] ?? null])), changes: ch } }) }
  if (i.item_kind === 'card') edit('card_copies', { card_version_id: m.card(e), ...state(e) }); else edit('sealed_units', { sealed_product_id: m.sealed(e) })
  edit('inventory_items', { notes: e.notes.trim() || null, location_id: m.place(e.place) }); return shared ? out : [...m.ops, ...out]
}
export function entryProblem(e: Entry, priced: boolean): string | null {
  if (!e.name.trim()) return 'Enter the name.'
  if (priced && !/^[1-9]\d{0,2}$/.test(e.qty.trim())) return 'Enter how many copies, from 1 to 999.'
  return null
}
export const photoOp = (p: Photo, role: string): Op => ({ operation_type: 'record.create', payload: { table: 'photos', values: { id: p.id, item_id: p.item_id, role, storage_path: `${p.id}.jpg`, thumbnail_path: `${p.id}-small.jpg`, sha256: p.sha256, mime_type: 'image/jpeg', width: p.width, height: p.height, size_bytes: p.blob.size, is_primary: role === 'front', version: 1, deleted_at: null } } })
/** Changes one or more fields of a record, remembering what was there before. */
export const fieldOp = (b: Book, table: string, key: string, changes: Row): Op => ({ operation_type: 'record.edit', payload: { table, key, base: Object.fromEntries(Object.keys(changes).map(k => [k, b.get(table, key)?.[k] ?? null])), changes } })
