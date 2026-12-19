// Official card pictures. Each one is downloaded once from TCGdex, saved on this phone and linked to its cards.
// From then on only the saved copy is shown. Never a guess: expansion, number and name must all agree, or there is no picture.
// Reverse and pattern versions that are sold as their own product have their own photo. TCGdex says which product that is, and the photo
// comes from TCGplayer. Cards without a picture at TCGdex use the TCGplayer photo of the same print, named in their TCGdex entry or in products.ts.
// One Piece and Riftbound pictures come from static.dotgg.gg, filed by the exact printing. They are only used for a printing you confirmed, or when only one can be meant.
// Where a version has no photo of its own, the standard picture is shown and labelled as such.
// Downloading works at the app's own web address. The Claude page blocks it, but still shows pictures that came in a backup.
import { useEffect, useState } from 'react'
import * as device from './device'
import { FINISH } from './labels'
import { findListed } from './listed'
import { productOf } from './products'
import { fileOf, gamesNow, isGame, matchCard, printOf, urlOf, useGames } from './games'
import { cardsNow, listed, pathOf, plain, useCards, type Found } from './cards'
export const CAN_DOWNLOAD = __SITE__
const HOST = 'https://assets.tcgdex.net/', CODE: Record<string, string> = { English: 'en', Spanish: 'es', French: 'fr', German: 'de', Italian: 'it', Portuguese: 'pt', Japanese: 'ja' }
export type Card = { game?: string; id?: string; kind: string; name: string; set: string; number: string; language: string; finish?: string; print?: string }
type Local = { key: string; url: string; small: string; size: number }
let have = new Map<string, Local>(), links = new Map<string, device.Link>(), space: device.Space = 'real', version = 0
const none = new Set<string>(), coming = new Map<string, Promise<string>>(), ls = new Set<() => void>(), tell = () => { version++; ls.forEach(f => f()) }
export let full = false
const add = (p: device.Picture) => { have.get(p.key) ?? have.set(p.key, { key: p.key, url: URL.createObjectURL(p.blob), small: URL.createObjectURL(p.thumb), size: p.blob.size + p.thumb.size }) }
/** Remembers for a week that no picture exists, so the same question is not asked every time the app opens. */
const missed = (key: string) => { none.add(key); void device.getMeta<Record<string, number>>('no_picture').then(m => device.setMeta('no_picture', { ...m, ...Object.fromEntries([...none].map(k => [k, m?.[k] && Date.now() - m[k] < 7 * 864e5 ? m[k] : Date.now()])) })).catch(() => {}) }
/** Called whenever a collection is opened. */
export async function readPictures(s: device.Space) { space = s; for (const [k, t] of Object.entries(await device.getMeta<Record<string, number>>('no_picture') ?? {})) if (Date.now() - t < 7 * 864e5) none.add(k); const [p, l] = [await device.pictures(), await device.links(s)], now = new Set(p.map(x => x.key)); for (const [k, v] of have) if (!now.has(k)) { URL.revokeObjectURL(v.url); URL.revokeObjectURL(v.small); have.delete(k) } p.forEach(add); links = new Map(l.map(x => [x.item_id, x])); tell() }
const tries = new Map<string, number>(), asData = (b: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = () => no(r.error); r.readAsDataURL(b) })
/** A saved picture did not open. Its file is read again and checked; only one that is really broken is dropped and downloaded again. */
export async function repair(key: string) {
  const n = (tries.get(key) ?? 0) + 1; tries.set(key, n); if (n > 2) return
  try {
    const p = await device.picture(key); if (!p) throw new Error('GONE')
    const big = await p.blob.arrayBuffer(), small = await p.thumb.arrayBuffer(); if (await device.sha256(big) !== p.sha256) throw new Error('BROKEN')
    const a = new Blob([big], { type: p.type }), b = new Blob([small], { type: p.thumb.type }), direct = n > 1; have.set(key, { key, size: a.size + b.size, url: direct ? await asData(a) : URL.createObjectURL(a), small: direct ? await asData(b) : URL.createObjectURL(b) })
  } catch { await device.dropPicture(key).catch(() => {}); have.delete(key); dispatchEvent(new Event('pictures-missing')) }
  tell()
}
export const VERSION: Record<string, (v: any) => boolean> = { reverse_holo: v => v.type === 'reverse' && !v.foil && !v.stamp, reverse_stamped: v => v.stamp?.includes('set-logo') && !v.stamp.includes('staff'), cosmos_holo: v => foil(v) === 'cosmos' && !v.stamp, poke_ball: v => foil(v) === 'pokeball', master_ball: v => foil(v) === 'masterball', friend_ball: v => foil(v) === 'friendball', love_ball: v => foil(v) === 'loveball', quick_ball: v => foil(v) === 'quickball', dusk_ball: v => foil(v) === 'duskball', energy_symbol: v => foil(v) === 'energy', team_rocket: v => foil(v) === 'teamrocket' }
const foil = (v: any) => String(v.foil ?? '').replace(/[^a-z]/g, ''), NAMES = new Map(Object.entries(FINISH).map(([k, n]) => [n, k]))
/** The special version of a card, or nothing for a normal or holo one. */
export const special = (i: Card) => { const f = NAMES.get(i.finish ?? '') ?? i.finish ?? ''; return f in VERSION ? f : '' }
const who = (i: Card) => [i.name, i.set, i.number, i.language, ...(special(i) ? [special(i)] : []), ...(i.print ? ['#' + i.print] : [])].join('|')
/** Which pictures are right for a card: its own language first, then the English print of the same card. Worked out once per different card, until a list changes. */
export function candidates(i: Card): string[] {
  const c = cardsNow(), g = gamesNow(); if (knownFor[0] !== c || knownFor[1] !== g) { knownFor = [c, g]; known = new Map() }
  const k = [i.game, i.kind, i.name, i.set, i.number, i.language, i.finish, i.print].join('|'); let l = known.get(k); if (!l) known.set(k, l = find(i)); return l
}
let knownFor: unknown[] = [], known = new Map<string, string[]>()
function find(i: Card): string[] {
  const told = CODE[i.language] ?? (Object.values(CODE).includes(i.language) ? i.language : ''), open = !told && (!i.language || i.language === '—'); if (i.kind !== 'card' || i.print === 'none') return []
  if (isGame(i.game)) {
    if (i.print) { const file = fileOf(printOf(i.game, i.print, i.language)); return file ? [file] : [] }
    const m = matchCard({ ...i, language: told }), file = fileOf(m.sure), t = m.sure || m.options.length || told === 'ja' ? undefined : productOf(i); return file ? [file] : t ? [`t/${t}`] : []   // several printings and none chosen: no picture
  }
  if (told === 'en' || open) { const id = productOf(i); if (id) return [`t/${id}`] } if ((i.game ?? 'pokemon') !== 'pokemon' || !(told || open)) return []
  const code = told || 'en', exact = told ? listed({ ...i, language: code }) : undefined, f = exact ?? (!i.name || !i.number ? undefined : code !== 'ja' ? findListed({ ...i, language: told }).card : findListed({ ...i, language: 'ja' }).card ?? findListed({ name: i.name, number: i.number, language: 'ja' }).card); if (!f || (!told && f.language !== 'en')) return []
  const a = plain(i.name), b = plain(f.name); if (!a || !(a === b || a === plain(f.original) || a.includes(b) || b.includes(a))) return []
  const v = special(i), plainOnes = (code === 'en' || code === 'ja' ? [pathOf(f, code)] : [pathOf(f, code), pathOf(f, 'en')]).filter(Boolean); if (f.language === 'en') plainOnes.push(`p/en/${f.api}`)
  return v ? [`v/${f.language}/${f.api}/${v}`, ...plainOnes] : plainOnes
}
export type Shown = Local & { english: boolean; standard: boolean }
export function local(i: Card): Shown | undefined { const l = i.id ? links.get(i.id) : undefined, key = l && l.who === who(i) ? l.key : candidates(i).find(k => have.has(k)), p = key ? have.get(key) : undefined; return p && { ...p, english: /^((v|p)\/)?en\/|^[tg]\//.test(p.key) && i.language !== 'English' && i.language !== 'en' && !!CODE[i.language], standard: !!special(i) && !p.key.startsWith('v/') } }
/** Finds the photo of one version. It only counts when that version is a product of its own, different from the plain card. */
async function versionPhoto(key: string): Promise<string | 'none' | 'later'> {
  const [kind, language, id, version] = key.split('/'), photo = (p: unknown) => `https://tcgplayer-cdn.tcgplayer.com/product/${p}_in_1000x1000.jpg`; let d: any; if (kind === 't') return photo(language)
  try { const r = await fetch(`https://api.tcgdex.net/v2/${language}/cards/${encodeURIComponent(id)}`, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(20000) }); if (r.status === 404) return 'none'; if (!r.ok) return 'later'; d = await r.json() } catch { return 'later' }
  const all: any[] = Array.isArray(d?.variants_detailed) ? d.variants_detailed : [], product = (v: any) => Number(v?.thirdParty?.tcgplayer) || 0, mine = all.filter(VERSION[version] ?? (() => false)).map(product).find(Boolean), others = new Set(all.filter(v => !VERSION[version]?.(v)).map(product))
  if (kind === 'p') { const p = product(all.find(v => !v.stamp && v.type !== 'reverse' && product(v)) ?? all.find(product)) || product(d); return p ? photo(p) : 'none' }
  return mine && others.size && !others.has(mine) ? photo(mine) : 'none'
}
/** The picture server answers a missing file in a way that browsers report as a failed connection. So after a failure the card's own entry is asked if a picture exists. */
async function absent(key: string): Promise<boolean> {
  const [language, , set, number] = key.split('/'); if (!navigator.onLine || /^(GG|TG|SV)\d/.test(number) && set.startsWith('swsh')) return false
  try { const r = await fetch(`https://api.tcgdex.net/v2/${language}/cards/${encodeURIComponent(`${set}-${number}`)}`, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(20000) }); return r.status === 404 || (r.ok && !(await r.json()).image) } catch { return false }
}
async function download(key: string): Promise<'saved' | 'none' | 'later'> {
  const version = /^[vptg]\//.test(key), from = key.startsWith('g/') ? urlOf(key) : version ? await versionPhoto(key) : `${HOST}${encodeURI(key)}/high.webp`; if (from === 'later') return 'later'; if (from === 'none') { missed(key); return 'none' }
  let r: Response; try { r = await fetch(from, { mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(30000) }) } catch { if (!version && await absent(key)) { missed(key); return 'none' } return 'later' }
  if (r.status === 404 || (version && r.status === 403)) { missed(key); return 'none' } if (!r.ok) return 'later'
  try { const p = await device.makePicture(key, await r.blob()); await device.savePicture(p); add(p); full = false; return 'saved' } catch (e) { if ((e as Error).name === 'QuotaExceededError') full = true; return 'later' }
}
/** Makes sure the picture of a card is on this phone. Nothing is downloaded if it is already here. */
export function ensure(i: Card): Promise<string> {
  const c = candidates(i), first = c.find(k => !none.has(k)), here = first && have.has(first) ? first : ''; if (here) return Promise.resolve(here)
  if (!CAN_DOWNLOAD || !c.length || !navigator.onLine) return Promise.resolve('')
  const id = c.join(); if (!coming.has(id)) coming.set(id, (async () => { for (const k of c) { if (none.has(k)) continue; if (have.has(k)) return k; const r = await download(k); if (r === 'saved') return k; if (r === 'later') return '' } return '' })().finally(() => { coming.delete(id); tell() })); tell(); return coming.get(id)!
}
let running = false, again: Card[] | null = null
/** Goes through the collection: downloads what is missing and links every picture to its card. */
export async function keepPictures(cards: Card[]) {
  if (running) { again = cards; return } running = true; const at = space
  try {
    const todo = cards.filter(i => { const l = links.get(i.id!); return i.kind === 'card' && !(l && l.who === who(i) && have.has(l.key)) }); let n = 0, made: device.Link[] = []
    const flush = async () => { const l = made; made = []; if (l.length && at === space) { await device.saveLinks(at, l); l.forEach(x => links.set(x.item_id, x)); tell() } }
    const worker = async () => { while (n < todo.length && at === space && !full) { const i = todo[n++], key = await ensure(i); if (key) { made.push({ item_id: i.id!, key, who: who(i) }); if (made.length >= 10) await flush() } else if (links.has(i.id!) && links.get(i.id!)!.who !== who(i) && candidates(i).length) { links.delete(i.id!); await device.dropLink(at, i.id!) } } }
    await Promise.all([worker(), worker(), worker()]); await flush(); if (!todo.length) await device.prunePictures()
  } catch (e) { if ((e as Error).name === 'QuotaExceededError') full = true }
  running = false; tell(); if (again) { const x = again; again = null; void keepPictures(x) }
}
export const status = (cards: Card[]) => { const c = cards.filter(i => i.kind === 'card'), here = c.filter(i => local(i)).length; return { cards: c.length, here, without: c.filter(i => !local(i) && candidates(i).every(k => none.has(k))).length } }
/** Redraws when a picture arrives. */
export function usePictures() { useCards(); useGames(); const [, set] = useState(0); useEffect(() => { const f = () => set(version); ls.add(f); return () => { ls.delete(f) } }, []); return version }
export type Seen = { p?: Shown; looking?: boolean; state: 'here' | 'coming' | 'offline' | 'none' | 'blocked' | 'later' }
export function usePicture(i: Card, fetchNow = false): Seen {
  usePictures(); const p = local(i), l = i.id ? links.get(i.id) : undefined, settled = !!p && (!p.standard || (!!l && l.who === who(i))), c = settled ? [] : candidates(i), id = c.join(), gone = !p && c.every(k => none.has(k))
  useEffect(() => { if (fetchNow && id) void ensure(i) }, [fetchNow, id])
  return { p, looking: !settled && coming.has(id), state: p ? 'here' : !c.length || gone ? 'none' : !CAN_DOWNLOAD ? 'blocked' : coming.has(id) ? 'coming' : !navigator.onLine ? 'offline' : 'later' }
}
/** For search results: the saved picture, or a small preview from TCGdex that is not stored until you choose the card. */
export function preview(f: Found) { if (f.game) { const k = fileOf(f), l = have.get(k); return l ? l.small : CAN_DOWNLOAD && k && !none.has(k) ? urlOf(k) : '' } const k = pathOf(f, f.language), l = have.get(k); return l ? l.small : CAN_DOWNLOAD && k && !none.has(k) ? `${HOST}${encodeURI(k)}/low.webp` : '' }
/** Starts the offline copy of the app. A new version is taken the next time it opens. */
export function startSite() { if (CAN_DOWNLOAD && 'serviceWorker' in navigator) { void navigator.serviceWorker.register('sw.js').catch(() => {}); navigator.serviceWorker.addEventListener('message', e => { const v = e.data?.view; if (typeof v === 'string' && v.startsWith('#view-')) location.hash = v }) } }
