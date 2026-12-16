// Finds a card from somebody else's list in the built-in card list. Every app and grading company writes sets and names its own way:
// "EX Deoxys", "SV: 151", "Diamond and Pearl Black Star Promos". Name, number and set must all agree, or there is no match.
import { cardsNow, plain, type Found } from './cards'
const squash = (s: string) => plain(s).replace(/[★☆]/g, 'star').replace(/&|\band\b/g, '').replace(/[^\p{L}\d]/gu, ''), nameKey = (s: string) => squash(s.replace(/\([^)]*\)?/g, ' ').replace(/\bpok[eé]mon\b/ig, '').replace(/[δ]/g, ''))
const numKey = (n: string) => plain(n.split('/')[0]).replace(/[\s#-]/g, '').replace(/^([a-z]*)0+(?=\d)/, '$1'), setOf = (c: Found) => c.api.slice(0, c.api.lastIndexOf('-'))
/** Names other lists use, and the sets they mean. */
const ALSO: [RegExp, string, string?][] = [[/(sword.*shield|^swsh).*promos?$/, 'swshp', 'swsh'], [/(sun.*moon|^sm).*promos?$/, 'smp', 'sm'], [/(scarlet.*violet|^svp?).*promos?$/, 'svp'], [/(mega evolution|^mep).*promos?$/, 'mep'], [/(diamond.*pearl|^dp).*(star )?promos?$/, 'dpp', 'dp'], [/(black.*white|^bw).*promos?$/, 'bwp', 'bw'], [/(heartgold|^hgss|^hs).*promos?$/, 'hgssp', 'hgss'], [/^xy.*promos?$/, 'xyp', 'xy'], [/^nintendo.*promos?$/, 'np'], [/^wizards.*promos?$/, 'basep'],
  [/generations.*radiant/, 'g1'], [/legendary treasures.*radiant/, 'bw11'], [/(heartgold|^hgss).*(trainer kit|half deck).*/, 'tk-hs-g,tk-hs-r'], [/trainer kit.*latia|trainer kit 1/, 'tk-ex-latia,tk-ex-latio'], [/trainer kit 2/, 'tk-ex-m,tk-ex-p'], [/hidden fates.*shiny/, 'sma'], [/celebrations.*classic/, 'cel25cc'], [/30th.*classic/, '30th-c'], [/pokemon futsal/, 'fut2020'], [/^expedition/, 'ecard1'], [/platinum.*arceus/, 'pl4'], [/unseen forces/, 'ex10,exu'],
  [/^scarlet . violet base/, 'sv01'], [/^sword . shield base/, 'swsh1'], [/^sun . moon base/, 'sm1'], [/^xy base/, 'xy1'], [/^black . white base/, 'bw1'], [/^diamond . pearl base/, 'dp1'],
  [/^mask of change/, 'SV6'], [/^battle partners/, 'SV9'], [/^shiny treasure/, 'SV4a'], [/^vstar universe/, 'S12a'], [/^super electric breaker/, 'SV8'], [/^terastal fest/, 'SV8a'], [/^vmax climax/, 'S8b'], [/^hot air arena/, 'SV9a'], [/^mega dream/, 'M2a'], [/^mega symphonia/, 'M1S'], [/^mega brave/, 'M1L'], [/scarlet.*violet promos?.*jp/, 'SV-P,SVP'], [/sword.*shield promos?.*jp/, 'S-P'], [/sun.*moon promos?.*jp/, 'SM-P']]
const POP = /(?:pop|organized play) series (\d)/
let index: { of: unknown; by: Map<string, Found[]>; sets: { key: string; id: string; name: string }[] } | null = null
function ready() { const list = cardsNow(); if (index?.of !== list) { const by = new Map<string, Found[]>(), seen = new Map<string, { key: string; id: string; name: string }>(); for (const c of list) { const k = numKey(c.number), l = by.get(k), id = setOf(c); l ? l.push(c) : by.set(k, [c]); if (!seen.has(id)) seen.set(id, { key: squash(c.set), id, name: c.set }) } index = { of: list, by, sets: [...seen.values()] } } return index }
/** The sets a name can mean, with the place where it was found: what comes last in the text is the most exact. */
type Told = { id: string; at: number; prefix?: string }[]
let toldOf: unknown = null, told = new Map<string, Told>()
/** Worked out once for each set name, until the list changes. */
function setsFor(text: string): Told { const list = cardsNow(); if (toldOf !== list) { toldOf = list; told = new Map() } let t = told.get(text); if (!t) told.set(text, t = readSets(text)); return t }
function readSets(text: string): Told {
  const t = plain(text).replace(/:/g, ' ').replace(/\s+/g, ' ').trim(), k = squash(text.replace(/\((jp|cn|kr)\)/ig, '')), pop = POP.exec(t), { sets } = ready(); if (!t) return []; if (pop) return [{ id: 'pop' + pop[1], at: 99 }]
  const same = sets.filter(s => s.key === k || s.key === k.replace(/^(ex|sv|sm|xy|bw|dp)(?=.{3})/, '')); const jp = /\bjp\b|\(jp\)/.test(t), also = ALSO.filter(([r, id]) => r.test(t) && (!jp || /^[A-Z]/.test(id) || !/promos/.test(t))).flatMap(([, ids, prefix]) => ids.split(',').map(id => ({ id, at: 98, prefix })))
  if (same.length) return [...same.map(s => ({ id: s.id, at: 99 })), ...also]; const inside = sets.filter(s => s.key.length > 1 && k.includes(s.key) && /[a-z]{3}|^\d{3}$/.test(s.key)).map(s => ({ id: s.id, at: Math.min(90, k.lastIndexOf(s.key) + s.key.length) }))
  return also.length && /base|jp|^[A-Z]/.test(also[0].id + t) ? also : [...also, ...inside]
}
/** The one card that agrees on name, number and set. Without a set, only when a single set has that name and number. */
export function findListed(c: { name: string; number: string; set?: string; language?: string }): { card?: Found; other?: Found; ja?: boolean; renumbered?: boolean; maybe?: Found } {
  if (c.set && /miscellaneous|^promos?$/i.test(c.set)) c = { ...c, set: /\(([^)]*)\)/.exec(c.name)?.[1] ?? c.set }
  const { by } = ready(), k = numKey(c.number), total = c.number.split('/')[1], n = nameKey(c.name), ja = c.language === 'ja', agrees = (x: Found) => { const a = nameKey(x.name), b = squash(x.original); return a === n || (!!b && b === squash(c.name)) }; if (!n || !k) return {}
  const close = (x: Found) => { const a = nameKey(x.name); return agrees(x) || (n.length > 3 && a.length > 3 && (a.startsWith(n) || n.startsWith(a) || a.endsWith(n))) }, fits = (x: Found) => (x.language === 'ja') === ja || !c.language
  if (c.set && /alternate art/i.test(c.set)) { const l = (by.get(k) ?? []).filter(x => x.language === 'en' && /\d[ab]$/.test(k) && agrees(x)), main = l.filter(x => setOf(x) !== 'xya'); return ja ? {} : { card: (main.length ? main : l).length === 1 ? (main[0] ?? l[0]) : undefined } }
  if (c.set) {
    // Anniversary reprints keep the old number on the card, but the list numbers them from 1. There the name decides, if it exists once.
    if (!ja && /(celebrations|30th).*classic/i.test(c.set)) { const id = /30th/i.test(c.set) ? '30th-c' : 'cel25cc', l = cardsNow().filter(x => setOf(x) === id && agrees(x)); if (l.length === 1) return { card: l[0], renumbered: numKey(l[0].number) !== k } }
    // Gallery cards are printed with the name of the main set, but the list keeps them in a set of their own.
    const told = setsFor(c.set), part = /^(gg|tg|sv)\d/.exec(k)?.[1], ids = part ? [...told, ...told.map(s => ({ ...s, id: s.id === 'sm115' ? 'sma' : s.id + part }))] : told; if (ids.length) { const pool = ids.flatMap(s => [...(by.get(k) ?? []), ...(s.prefix && /^\d/.test(k) ? by.get(s.prefix + k) ?? [] : [])].filter(x => setOf(x) === s.id).map(x => ({ x, at: s.at }))), hit = (ok: (x: Found) => boolean) => { const l = pool.filter(p => ok(p.x) && fits(p.x)).sort((a, b) => b.at - a.at); return l.length && (l.length === 1 || l[0].at > l[1].at || setOf(l[0].x) === setOf(l[1].x)) ? l[0].x : undefined }; const card = hit(agrees) ?? hit(close); if (card) return { card }; const top = pool.sort((a, b) => b.at - a.at)[0]; const same = (by.get(k) ?? []).filter(x => x.language === 'en' && agrees(x)); const jp = ids.every(s => /^[A-Z]/.test(s.id)); return { ja: jp, maybe: same.length === 1 ? same[0] : undefined, other: !jp && ids.some(s => s.at === 99) ? top?.x : undefined } }
    const own = (by.get(k) ?? []).filter(x => /^[a-z]+\d/.test(k) && agrees(x) && fits(x)); return own.length === 1 && k.length > 3 ? { card: own[0] } : {}
  }
  const l = (by.get(k) ?? []).filter(x => agrees(x) && (x.language === 'ja') === ja && (!total || numKey(x.number.split('/')[1] ?? '') === numKey(total) || x.total === +total)); return new Set(l.map(setOf)).size === 1 ? { card: l[0] } : {}
}
