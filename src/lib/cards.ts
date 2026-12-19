// The built-in card list (names, sets, numbers, rarities) from TCGdex, MIT licence. It holds no prices and no pictures.
// It is stored on the phone after the first opening, so searching works without internet.
import { useEffect, useState } from 'react'
import * as device from './device'
export type Found = { key: string; name: string; original: string; set: string; code: string; total: number; number: string; rarity: string; finish: string; language: 'en' | 'ja'; year: string; text: string; image: string; api: string; type?: string; game?: 'one_piece' | 'riftbound'; print?: string; variant?: string }
type Raw = { v: string; r: string[]; s: { i: string; e: string; n: string; c: string; l: 'en' | 'ja'; d: string; o: number; k: [string, string, number, number, string?][] }[] }
let list: Found[] = [], state: 'loading' | 'ready' | 'missing' = 'loading', started = false, date = ''
const ls = new Set<() => void>()
export const plain = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[’'.]/g, '').replace(/\s+/g, ' ').trim()
const english = (species: string, ja: string) => species ? (/^メガ/.test(ja) ? 'Mega ' : '') + species + (/[XY](?=ex$|EX$)/.exec(ja)?.[0].replace(/^/, ' ') ?? '') + (/(ex|EX|GX|VMAX|VSTAR|V)$/.exec(ja)?.[0].replace(/^/, ' ') ?? '') : ja
function use(raw: Raw) {
  const out: Found[] = []
  for (const s of raw.s) for (const [id, name, r, fin, species] of s.k) {
    const own = /^\d+$/.test(id), n = own ? s.o ? `${id}/${String(s.o).padStart(/^0/.test(id) || s.d >= '2020-02' ? 3 : 1, '0')}` : id : id, shown = s.l === 'ja' ? english(species ?? '', name) : name
    out.push({ key: `${s.l}-${s.i}-${id}`, name: shown, original: s.l === 'ja' ? name : '', set: s.n, code: s.c, total: s.o, number: n, rarity: raw.r[r], type: fin & 16 ? 'Trainer' : fin & 32 ? 'Energy' : 'Pokémon', finish: fin & 1 ? 'normal' : fin & 2 ? 'holo' : fin & 4 ? 'reverse_holo' : 'normal', language: s.l, year: s.d.slice(0, 4), image: `${s.e}/${pictureSet(s.i)}/${id}`, api: `${s.i}-${id}`, text: plain(`${shown} ${s.l === 'ja' ? name : ''} ${s.n} ${s.c}` + (/30th/i.test(s.n) ? ' 30th anniversary aniversario' : /^celebrations/i.test(s.n) ? ' 25th anniversary aniversario' : '')) })
  }
  list = out; date = raw.v; state = 'ready'; ls.forEach(f => f())
}
async function start() {
  if (started) return; started = true; let kept: { v: string; text: string } | undefined
  try { kept = await device.getMeta('card_list') } catch { /* no storage: load it every time */ }
  if (kept?.v === __CARDS__) try { return use(JSON.parse(kept.text)) } catch { kept = undefined }
  try { const r = await fetch('cards.json'); if (!r.ok) throw 0; const text = await r.text(); use(JSON.parse(text)); await device.setMeta('card_list', { v: __CARDS__, text }).catch(() => {}) }
  catch { if (kept) try { return use(JSON.parse(kept.text)) } catch { /* below */ } if (state !== 'ready') { state = 'missing'; started = false; ls.forEach(f => f()) } }
}
export function useCards() { const [, r] = useState(0); useEffect(() => { const f = () => r(n => n + 1); ls.add(f); void start(); return () => { ls.delete(f) } }, []); return { state, count: list.length, date } }
export const preloadCards = () => void start()
/** Waits until the list can be used, but never longer than a few seconds. */
export const cardsReady = async () => { void start(); for (let i = 0; i < 80 && state === 'loading'; i++) await new Promise(r => setTimeout(r, 100)) }
/** "charizard 199", "199/165", "umbreon evolving", "mew 151 205": words match the name or set, numbers match the collector number. */
export function findCards(q: string, max = 40, from = list): Found[] {
  const words = plain(q).split(' ').filter(Boolean); if (!words.length || plain(q).length < 2) return []
  const numbers = words.filter(w => /\d/.test(w)), strip = (s: string) => s.toLowerCase().replace(/^0+(?=\d)/, ''), hits: [number, Found][] = []
  const own = (c: Found, w: string) => { const [a, b] = w.split('/'), [x, y = ''] = c.number.split('/'); return [x, ...(c.game ? [x.replace(/^.*-/, ''), `${c.code}-${x}`, c.print!, ...(c.game === 'riftbound' ? [x.replace(/[a-z*]$/, ''), c.print!.replace(/[a-z*]$/, '')] : [])] : [])].some(k => strip(a) === strip(k)) && (!b || strip(b) === strip(y)) }
  for (const c of from) {
    let score = 0, ok = true
    for (const w of words) { const num = /\d/.test(w); if (num && own(c, w)) { score += 6; continue } if (w.includes('/')) { ok = false; break } const at = c.text.indexOf(w); if (at < 0 || (num && numbers.length === 1 && words.length === 1 && !plain(c.set).startsWith(w))) { ok = false; break } score += at === 0 ? 4 : c.text[at - 1] === ' ' ? 2 : num ? -2 : 0 }
    if (ok) hits.push([score + (c.language === 'en' ? 3 : 0) + (plain(c.name) === words.filter(w => !/\d/.test(w)).join(' ') ? 3 : 0), c])
  }
  return hits.sort((a, b) => b[0] - a[0] || Number(!!a[1].variant) - Number(!!b[1].variant) || b[1].year.localeCompare(a[1].year)).slice(0, max).map(x => x[1])
}

/** TCGdex keeps the pictures of Galarian Gallery, Trainer Gallery and Shiny Vault cards under their parent expansion. */
function pictureSet(id: string) { return /^swsh[\d.]+(gg|tg|sv)$/.test(id) ? id.replace(/[a-z]+$/, '') : id }
const short = (n: string) => n.split('/')[0].trim().toLowerCase().replace(/^0+(?=\d)/, '')
let index: Map<string, Found> | null = null, indexed: unknown = null
/** The list entry for a card you own, found again by its set, number and language. */
export const listed = (c: { set: string; number: string; language: string }) => { if (indexed !== list) { indexed = list; index = new Map(); for (const x of list) { const k = [x.language === 'ja', x.set, short(x.number)].join('|'); if (!index.has(k)) index.set(k, x) } } return short(c.number) ? index!.get([c.language === 'ja' || c.language === 'Japanese', c.set, short(c.number)].join('|')) : undefined }
const IMAGES = ['en', 'fr', 'es', 'de', 'it', 'pt', 'ja']
/** Which picture belongs to a card: language, series, expansion and number, as TCGdex files them. */
export const pathOf = (f: Found | undefined, language = 'en') => f && f.image ? `${f.language === 'ja' ? 'ja' : IMAGES.includes(language) && language !== 'ja' ? language : 'en'}/${f.image}` : ''
export const imageUrl = (f: Found | undefined, language = 'en') => { const p = pathOf(f, language); return p && `https://assets.tcgdex.net/${encodeURI(p)}/high.webp` }
export const cardsNow = () => list

export type Reading = { name: string; english: string; number: string; total: string; set: string; code: string; language: string; rarity: string; finish: string; first: boolean; company: string; grade: string; cert: string; unsure: string[] }
export type Match = { card: Found; score: number; why: string[]; strong: boolean }
/** Compares what was read from the photo with the card list. "Strong" needs name, number and set or total to agree, with no equal rival. */
export function matchCards(r: Reading, max = 8): Match[] {
  const strip = (s: string) => s.toLowerCase().replace(/\s/g, '').replace(/^0+(?=\d)/, ''), num = strip(r.number), tot = strip(r.total), name = plain(r.english || r.name), own = plain(r.name), set = plain(r.set), code = plain(r.code), ja = r.language === 'ja', out: Match[] = []
  for (const c of list) {
    const [a, b = ''] = c.number.split('/'), why: string[] = [], n = plain(c.name), o = plain(c.original); let s = 0
    const N = !!num && strip(a) === num, T = !!tot && (strip(b) === tot || c.total === +tot), E = !!name && (n === name || (!!o && o === own)), P = !E && name.length > 2 && (n.includes(name) || name.includes(n) || (o.length > 1 && own.includes(o))), S = !!(set && (plain(c.set) === set)) || !!(code && plain(c.code) === code)
    if (!((N && (E || P || S || T)) || ((E || P) && (S || T)) || (!num && E))) continue
    if (N) { s += 5; why.push('number') } if (E) { s += 5; why.push('name') } else if (P) { s += 2; why.push('similar name') } if (T) { s += 3; why.push('set size') } if (S) { s += 4; why.push('expansion') } if ((c.language === 'ja') === ja) s += 3
    out.push({ card: c, score: s, why, strong: N && E && (S || T) && (c.language === 'ja') === ja && !r.unsure.some(u => ['name', 'number'].includes(u)) })
  }
  out.sort((a, b) => b.score - a.score || b.card.year.localeCompare(a.card.year)); const top = out[0]
  return out.slice(0, max).map((m, i) => ({ ...m, strong: i === 0 && m.strong && !(out[1] && out[1].score >= top.score) }))
}
