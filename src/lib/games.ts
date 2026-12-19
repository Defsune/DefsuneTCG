// The built-in One Piece and Riftbound lists. They are kept apart from the Pokémon list, because each game numbers its cards its own way:
// One Piece gives every printing of a card the same number, so the number alone never says which artwork it is.
// Like the Pokémon list it is stored on the phone after the first opening. Without it, cards can still be typed by hand.
import { useEffect, useState } from 'react'
import * as device from './device'
import { cardsNow, findCards, plain, type Found } from './cards'
import { findListed } from './listed'
export type Game = 'one_piece' | 'riftbound'
type Raw = { v: string; r: string[]; t: string[]; s: { g: Game; l: 'en' | 'ja'; n: string; c: string; o: number; k: [string, string, number, number, (string | number)?][] }[] }
let list: Found[] = [], byNumber = new Map<string, Found[]>(), byPrint = new Map<string, Found>(), state: 'loading' | 'ready' | 'missing' = 'loading', started = false, date = ''
const ls = new Set<() => void>(), squash = (s: string) => plain(s).replace(/&|\band\b/g, '').replace(/[^\p{L}\d]/gu, ''), nameKey = (s: string) => squash(s.replace(/\([^)]*\)?/g, ' '))
const bare = (id: string) => id.split('/')[0], base = (id: string) => id.replace(/_[pr]\d+$/i, '')
/** 023A, 23a and 023a are the same number; R01 and R1 too. */
const rift = (id: string) => bare(id).toLowerCase().replace(/^([a-z]*)0+(?=\d)/, '$1')
function version(g: Game, id: string, set: { n: string; c: string }, rarity: string, flag: unknown): string {
  if (g === 'riftbound') { const f = Number(flag) || 0; return f & 2 ? 'Signature' : f & 1 ? 'Alternate art' : f & 4 ? 'Overnumbered' : '' }
  const tail = /_([pr])\d+$/.exec(id)?.[1]; if (rarity === 'Special card') return 'SP'; if (rarity === 'Treasure rare') return 'Treasure rare'; if (tail === 'r') return 'Reprint'; if (!tail) return ''
  return !set.c ? 'Promo version' : set.c.split('-').includes(id.split('-')[0]) ? 'Alternate art' : 'Alternate print'
}
function use(raw: Raw) {
  const out: Found[] = []; byNumber = new Map(); byPrint = new Map()
  for (const s of raw.s) for (const [id, name, r, t, more] of s.k) {
    const op = s.g === 'one_piece', print = op ? id : `${s.c}-${bare(id)}`, number = op ? base(id) : id, shown = s.l === 'ja' && typeof more === 'string' && more ? more : name, variant = version(s.g, id, s, raw.r[r], more)
    const c: Found = { game: s.g, print, variant, type: raw.t[t], key: `${s.g}-${s.l}-${s.c || s.n}-${id}`, name: shown, original: s.l === 'ja' ? name : '', set: s.n, code: s.c, total: s.o, number, rarity: raw.r[r], finish: '', language: s.l, year: '', image: '', api: '', text: plain(`${shown} ${s.l === 'ja' ? name : ''} ${s.n} ${s.c} ${print} ${variant}`) }
    out.push(c); const k = [s.g, s.l, op ? number : rift(id)].join('|'), l = byNumber.get(k); l ? l.push(c) : byNumber.set(k, [c]); const p = [s.g, s.l, print.toLowerCase()].join('|'); if (!byPrint.has(p)) byPrint.set(p, c)
  }
  list = out; date = raw.v; state = 'ready'; ls.forEach(f => f())
}
async function start() {
  if (started) return; started = true; let kept: { v: string; text: string } | undefined
  try { kept = await device.getMeta('card_list_games') } catch { /* no storage: load it every time */ }
  if (kept?.v === __GAMES__) try { return use(JSON.parse(kept.text)) } catch { kept = undefined }
  try { const r = await fetch('games.json'); if (!r.ok) throw 0; const text = await r.text(); use(JSON.parse(text)); await device.setMeta('card_list_games', { v: __GAMES__, text }).catch(() => {}) }
  catch { if (kept) try { return use(JSON.parse(kept.text)) } catch { /* below */ } if (state !== 'ready') { state = 'missing'; started = false; ls.forEach(f => f()) } }
}
export function useGames() { const [, r] = useState(0); useEffect(() => { const f = () => r(n => n + 1); ls.add(f); void start(); return () => { ls.delete(f) } }, []); return { state, date, count: (g: Game) => list.reduce((n, c) => n + (c.game === g ? 1 : 0), 0) } }
export const preloadGames = () => void start()
export const gamesReady = async () => { void start(); for (let i = 0; i < 80 && state === 'loading'; i++) await new Promise(r => setTimeout(r, 100)) }
export const gamesNow = () => list
export const isGame = (g?: string): g is Game => g === 'one_piece' || g === 'riftbound'
export const findGame = (q: string, g: Game, max = 40) => findCards(q, max, list.filter(c => c.game === g))
/** Set names and codes that can be recognised inside a line of text. Starter decks are left out: many are named after a character. */
export const setWords = (): [string, string, Game][] => [...new Map(list.filter(c => c.language === 'en' && c.code && !c.code.startsWith('ST')).map(c => [c.set, c])).values()].flatMap(c => [[c.set, c.set, c.game!], ...c.code.split('-').map(x => [x, c.set, c.game!])] as [string, string, Game][])
const facts = new Map<string, { of: unknown; sets: string[]; rarities: string[] }>()
/** The sets and rarities of one game, for the suggestions while typing. */
export function wordsOf(g: string) { let f = facts.get(g); if (f?.of !== list) { const l = list.filter(c => c.game === g && c.language === 'en'); facts.set(g, f = { of: list, sets: [...new Set(l.map(c => c.set))], rarities: [...new Set(l.map(c => c.rarity))] }) } return f }

/** One exact printing. */
export const printOf = (g: string | undefined, print: string | undefined, language?: string) => isGame(g) && print ? byPrint.get([g, language === 'ja' || language === 'Japanese' ? 'ja' : 'en', print.toLowerCase()].join('|')) : undefined
/** The picture of a printing, as the image host files it. Japanese printings are numbered differently, so only the normal one can use the English picture. */
export function fileOf(c: Found | undefined): string {
  if (!c?.print) return ''; if (c.game === 'one_piece') return c.language === 'ja' && /_[pr]\d+$/i.test(c.print) ? '' : `g/onepiece/${c.print}`
  return 'g/riftbound/' + c.print.replace(/\*$/, '-STAR').replace(/^(\w+)-(\w*\d+)([a-z])$/, (_, s: string, n: string, a: string) => `${s}-${n}${s === 'OGN' ? a : a.toUpperCase()}`)
}
export const urlOf = (file: string) => { const [, g, id] = file.split('/'); return `https://static.dotgg.gg/${g}/${g === 'onepiece' ? 'card' : 'cards'}/${encodeURIComponent(id)}.webp` }

export type Asked = { game?: string; name: string; number: string; set?: string; language?: string; rarity?: string; print?: string }
/** sure: everything agrees and nothing else could be meant. options: what it may be, for you to choose. clash: the card that really has that number. */
export type Answer = { sure?: Found; options: Found[]; clash?: Found }
/** Which sets a name or code can mean. Nothing when the text is not known. */
function setsOf(g: Game, text = ''): string[] | null {
  const t = plain(text), k = squash(text); if (!k) return null; const all = [...new Map(list.filter(c => c.game === g).map(c => [c.set + '|' + c.code, c])).values()], code = /\b(op|st|eb|prb|ogn|ogs|sfd|unl|ven|rad)[- ]?(\d{2})?\b/.exec(t)
  if (g === 'one_piece' && /promo/.test(t)) return ['Promotion Card']; if (code) { const w = (code[1] + (code[2] ?? '')).toUpperCase(), l = all.filter(c => c.code.split('-').includes(w)); if (l.length) return l.map(c => c.set) }
  const same = all.filter(c => squash(c.set) === k); if (same.length) return same.map(c => c.set); const inside = all.filter(c => squash(c.set).length > 5 && k.includes(squash(c.set))).sort((a, b) => b.set.length - a.set.length); return inside.length ? [inside[0].set] : null
}
const HINT: [RegExp, string][] = [[/^(alternate art|alternative art|alt\.? ?art|parallel|aa)$/, 'Alternate art'], [/^(sp|sp card|special( card| rare)?)$/, 'SP'], [/^(tr|treasure rare)$/, 'Treasure rare'], [/^reprint$/, 'Reprint'], [/^(signature|signed)$/, 'Signature'], [/^overnumbered$/, 'Overnumbered']]
/** Compares a card with the list of its own game. "full" means the source always names special versions, so a plain name is the normal one. */
export function matchCard(a: Asked, full = false): Answer {
  const g = a.game || 'pokemon'; if (a.print === 'none') return { options: [] }; if (g === 'pokemon') return pokemon(a); if (!isGame(g) || state !== 'ready') return { options: [] }
  const l = a.language === 'ja' || a.language === 'Japanese' ? 'ja' : 'en', known = printOf(g, a.print, l); if (known) return { sure: known, options: printsOf(g, known.number, l, known.code) }
  const n = nameKey(a.name), words = [...a.name.matchAll(/\(([^)]*)\)/g)].map(m => plain(m[1])).filter(w => w && w !== plain(a.number) && !/^(jp|en|japanese|english)$/.test(w)), agrees = (c: Found) => nameKey(c.name) === n || (!!c.original && squash(c.original) === squash(a.name)) || (g === 'riftbound' && nameKey(c.name.split(',')[0]) === n), near = (c: Found) => { const k = nameKey(c.name); return n.length > 2 && (k.includes(n) || n.includes(k)) }
  const hints = words.map(w => HINT.find(([r]) => r.test(w))?.[1] ?? '?'); if (/^(sp|special)\b/i.test(a.rarity ?? '') && !hints.includes('SP')) hints.push('SP'); if (/^(tr$|treasure)/i.test(a.rarity ?? '') && !hints.includes('Treasure rare')) hints.push('Treasure rare')
  if (!a.number.trim()) { const all = n.length > 2 ? list.filter(c => c.game === g && c.language === l && (agrees(c) || (g === 'riftbound' && nameKey(c.name.split(',')[0]) === n))) : []; return { options: all.length <= 24 ? all : [] } }
  const text = a.number.trim().replace(/\s+/g, ''), where = setsOf(g, a.set); let pool: Found[], strict = false
  if (g === 'one_piece') { const m = /^(OP|ST|EB|PRB)-?(\d{2})-?(\d{3})(_[pr]\d+)?$/i.exec(text) ?? /^(P)-?()(\d{3})(_[pr]\d+)?$/i.exec(text); if (!m) return { options: [] }; const id = `${m[1]}${m[2]}-${m[3]}`.toUpperCase(); pool = printsOf(g, id, l); if (m[4]) { strict = true; pool = pool.filter(c => c.print!.toLowerCase() === (id + m[4]).toLowerCase()) } }
  else {
    const m = /^(?:(OGN|OGS|SFD|UNL|VEN|RAD)-?)?((?:R|T|SP)?\d{1,3})([a-z*])?(?:[/-](\d{1,3}))?$/i.exec(text); if (!m) return { options: [] }; const s = (m[3] ?? '').toLowerCase(), want = (x: string) => byNumber.get([g, l, rift(m[2] + x)].join('|')) ?? []
    pool = [...want(s), ...(s ? [] : [...want('a'), ...want('*')])]; if (m[1]) pool = pool.filter(c => c.code === m[1].toUpperCase()); else if (m[4]) pool = pool.filter(c => +c.number.split('/')[1] === +m[4]); if (s) strict = true
    else if (!hints.includes('Alternate art')) pool = pool.filter(c => c.variant !== 'Alternate art')   // the letter is printed on the card, so without it the normal one is meant
    if (full && !hints.length) pool = pool.filter(c => c.variant !== 'Signature')
  }
  const named = pool.filter(agrees), seen = named.length ? named : pool.filter(near); if (n && pool.length && !seen.length) return { options: [], clash: pool[0] }
  const inSet = where ? seen.filter(c => where.includes(c.set)) : seen, from = inSet.length ? inSet : seen, off = !!where && !inSet.length, odd = hints.includes('?') || /manga/i.test(a.name)
  let left = from; if (!strict) { const h = hints.filter(x => x !== '?'); if (h.length) left = from.filter(c => h.includes(c.variant!)); else if (full && !odd) { const b = from.filter(c => !c.variant || c.variant === 'Overnumbered'), r = from.filter(c => c.variant === 'Reprint'); left = b.length ? b : r } }
  const prints = [...new Map(left.map(c => [c.print, c])).values()], set1 = g === 'riftbound' ? new Set(seen.map(c => c.set)).size === 1 || !!where : true
  return { sure: named.length && prints.length === 1 && !odd && !off && set1 ? prints[0] : undefined, options: seen }
}
/** Every printing of one number. */
export function printsOf(g: Game, number: string, l: 'en' | 'ja' = 'en', code = ''): Found[] { if (g === 'one_piece') return byNumber.get([g, l, base(number.toUpperCase().trim()).replace(/_[PR]\d+$/, '')].join('|')) ?? []; const n = rift(number).replace(/[a-z*]$/, ''); return ['', 'a', '*'].flatMap(s => byNumber.get([g, l, n + s].join('|')) ?? []).filter(c => !code || c.code === code) }
const digits = (t: string) => plain(t.split('/')[0]).replace(/[\s#]/g, '').replace(/^([a-z]*)0+(?=\d)/, '$1')
/** The whole Pokémon list by number and with its names prepared once, so long imports do not read it again for every row. */
let keyed: { of: unknown; all: { c: Found; k: string }[]; at: Map<string, { c: Found; k: string }[]> } | undefined
function pokemonList() { const l = cardsNow(); if (keyed?.of !== l) { const all = l.map(c => ({ c, k: nameKey(c.name) })), at = new Map<string, typeof all>(); for (const x of all) { const n = digits(x.c.number), y = at.get(n); y ? y.push(x) : at.set(n, [x]) } keyed = { of: l, all, at } } return keyed }
function pokemon(a: Asked): Answer {
  const { card } = findListed({ name: a.name, number: a.number, set: a.set, language: a.language ?? '' }); if (card) return { sure: card, options: [card] }; const tail = !a.number && /^(.*\D)\s+#?(\d{1,3})$/.exec(a.name.trim()); if (tail) return { options: pokemon({ ...a, name: tail[1], number: tail[2] }).options }; const n = nameKey(a.name.replace(/\bpok[eé]mon\b/ig, '')); if (n.length < 3) return { options: [] }
  const k = digits(a.number), ja = a.language === 'ja', hits = (f: (x: string) => boolean) => (k ? pokemonList().at.get(k) ?? [] : pokemonList().all).filter(x => (!a.language || (x.c.language === 'ja') === ja) && f(x.k)).map(x => x.c), same = hits(x => x === n); if (!k && same.length > 60) return { options: [] }
  const near = same.length ? same : k ? hits(x => x.length > 2 && (x.includes(n) || n.includes(x))) : [], total = a.number.split('/')[1]; return { options: near.sort((x, y) => Number(y.number.split('/')[1] === total) - Number(x.number.split('/')[1] === total) || y.year.localeCompare(x.year)).slice(0, 24) }
}
