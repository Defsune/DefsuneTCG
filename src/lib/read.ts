// Opens the files people keep lists in and turns them into blocks: tables and lines of text. It all happens on the phone, and nothing is sent anywhere.
import JSZip from 'jszip'
import { cents } from './sale'
/** A cell keeps what the file really said: text, a number, or a date. */
export type Cell = string | number | { date: string }
export type Block = { where: string; title?: string; grid?: Cell[][]; lines?: string[]; first?: number; own?: boolean }
export type Opened = { format: string; blocks: Block[]; notes: string[] }
export const MAX = 15e6
const xml = (t: string) => new DOMParser().parseFromString(t, 'application/xml'), all = (n: Document | Element, tag: string) => [...n.getElementsByTagNameNS('*', tag)], kids = (n: Element, tag: string) => [...n.children].filter(c => c.localName === tag)
const iso = (serial: number, from1904: boolean) => { const d = new Date(Math.round((serial + (from1904 ? 1462 : 0) - 25569) * 864e5)); return isNaN(+d) ? '' : d.toISOString().slice(0, 10) }
export const fromSerial = (n: number) => iso(n, false)
const column = (ref: string) => [...ref.replace(/\d+$/, '')].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1

async function excel(z: JSZip): Promise<Opened> {
  const get = async (p: string) => { const f = z.file(p.replace(/^\//, '')); return f ? xml(await f.async('string')) : null }, book = await get('xl/workbook.xml'); if (!book) throw new Error('NOT_READABLE')
  const rels = new Map(all((await get('xl/_rels/workbook.xml.rels'))!, 'Relationship').map(r => [r.getAttribute('Id')!, r.getAttribute('Target')!])), notes: string[] = [], blocks: Block[] = [], old = all(book, 'workbookPr')[0]?.getAttribute('date1904'), from1904 = old === '1' || old === 'true'
  const text = (n: Element) => all(n, 't').filter(t => (t.parentNode as Element).localName !== 'rPh').map(t => t.textContent).join(''), shared = await get('xl/sharedStrings.xml'), strings = shared ? all(shared, 'si').map(text) : []
  const styles = await get('xl/styles.xml'), formats = new Map((styles ? all(styles, 'numFmt') : []).map(f => [+f.getAttribute('numFmtId')!, f.getAttribute('formatCode') ?? ''])), xfs = styles ? all(all(styles, 'cellXfs')[0] ?? styles, 'xf').map(x => +(x.getAttribute('numFmtId') ?? 0)) : []
  const isDate = (s: number) => { const id = xfs[s] ?? 0; return (id >= 14 && id <= 22) || /[dmy]/i.test((formats.get(id) ?? '').replace(/\[[^\]]*\]|"[^"]*"|\\./g, '').replace(/general/i, '')) }
  for (const s of all(book, 'sheet')) {
    const name = s.getAttribute('name') ?? 'Sheet', id = s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') ?? s.getAttribute('r:id') ?? '', target = rels.get(id) ?? '', doc = await get(target.startsWith('/') ? target : 'xl/' + target); if (!doc) continue
    if (/hidden/i.test(s.getAttribute('state') ?? '')) notes.push(`The sheet “${name}” is hidden in Excel. It was read too.`)
    const grid: Cell[][] = []
    for (const r of all(doc, 'row')) { const at = +(r.getAttribute('r') ?? grid.length + 1) - 1, row: Cell[] = []; for (const c of kids(r, 'c')) { const k = column(c.getAttribute('r') ?? '') , t = c.getAttribute('t'), v = kids(c, 'v')[0]?.textContent ?? ''; if (k < 0) continue
        row[k] = t === 's' ? strings[+v] ?? '' : t === 'inlineStr' ? text(c) : t === 'b' ? (v === '1' ? 'yes' : 'no') : t === 'str' || t === 'e' || t === 'd' ? v : v === '' ? '' : isDate(+(c.getAttribute('s') ?? 0)) ? { date: iso(+v, from1904) } : +v } grid[at] = row }
    for (let i = 0; i < grid.length; i++) { grid[i] ??= []; for (let k = 0; k < grid[i].length; k++) grid[i][k] ??= '' }
    for (const m of all(doc, 'mergeCell')) { const [a, b] = (m.getAttribute('ref') ?? '').split(':'); if (!b) continue; const k = column(a), k2 = column(b), r1 = +a.replace(/\D/g, '') - 1, r2 = +b.replace(/\D/g, '') - 1; if (k === k2) for (let r = r1 + 1; r <= r2 && grid[r]; r++) { while (grid[r].length <= k) grid[r].push(''); grid[r][k] = grid[r1]?.[k] ?? '' } }
    if (grid.some(r => r.some(c => c !== ''))) blocks.push({ where: name, title: /^(sheet|hoja|tabelle|feuil|foglio)\s*\d*$/i.test(name) ? '' : name, grid, own: true })
  }
  return { format: 'Excel', blocks, notes }
}
async function word(z: JSZip): Promise<Opened> {
  const f = z.file('word/document.xml'); if (!f) throw new Error('NOT_READABLE'); const body = all(xml(await f.async('string')), 'body')[0], blocks: Block[] = []; let lines: string[] = [], n = 0, from = 1, line = 0
  const text = (p: Element) => all(p, '*').map(e => e.localName === 't' ? e.textContent : e.localName === 'tab' && (e.parentNode as Element).localName === 'r' ? '\t' : e.localName === 'br' || e.localName === 'cr' ? '\n' : e.localName === 'noBreakHyphen' ? '-' : '').join(''), flush = () => { if (lines.some(l => l.trim())) blocks.push({ where: 'Text', lines, first: from }); lines = []; from = line + 1 }
  const walk = (parent: Element) => { for (const e of parent.children) {
    if (e.localName === 'p') for (const l of text(e).split('\n')) { lines.push(l); line++ }
    else if (e.localName === 'sdt') { const c = kids(e, 'sdtContent')[0]; if (c) walk(c) }
    else if (e.localName === 'tbl') { flush(); const grid: Cell[][] = []; for (const r of kids(e, 'tr')) { const row: Cell[] = []; for (const c of kids(r, 'tc')) { const pr = kids(c, 'tcPr')[0], span = +(pr && all(pr, 'gridSpan')[0]?.getAttributeNS(W, 'val') || 1), merge = pr && all(pr, 'vMerge')[0], at = row.length; row.push(merge && merge.getAttributeNS(W, 'val') !== 'restart' ? grid[grid.length - 1]?.[at] ?? '' : kids(c, 'p').map(text).join(' ').trim()); for (let i = 1; i < span; i++) row.push('') } grid.push(row) } blocks.push({ where: `Table ${++n}`, grid }) } } }
  walk(body); flush(); return { format: 'Word', blocks, notes: [] }
}
const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'

/** Reads text separated by commas, semicolons, tabs or bars, with quotes. */
export function separated(t: string, by: string): string[][] {
  const out: string[][] = []; let row: string[] = [], cell = '', quoted = false
  for (let i = 0; i < t.length; i++) { const c = t[i]; if (quoted) { if (c === '"') { if (t[i + 1] === '"') { cell += '"'; i++ } else quoted = false } else cell += c } else if (c === '"' && !cell.trim()) { quoted = true; cell = '' } else if (c === by) { row.push(cell); cell = '' } else if (c === '\n') { row.push(cell); out.push(row); row = []; cell = '' } else if (c !== '\r') cell += c }
  if (cell || row.length) { row.push(cell); out.push(row) } return out.map(r => r.map(c => c.trim()))
}
/** The separator that gives the most even rows, or nothing when it is plain text. */
export function separatorOf(t: string): string { const lines = t.split(/\r?\n/).filter(l => l.trim()).slice(0, 40); let best = '', score = 0; for (const s of ['\t', ';', '|', ',']) { const n = lines.map(l => separated(l, s)[0]?.length ?? 1), many = n.filter(x => x > 1).length, common = Math.max(0, ...[...new Set(n)].filter(x => x > 1).map(x => n.filter(y => y === x).length)); if (many >= Math.max(2, lines.length * .6) && common > score) { best = s; score = common } } return best }
function decode(b: ArrayBuffer) { const u = new Uint8Array(b); if (u[0] === 0xff && u[1] === 0xfe) return new TextDecoder('utf-16le').decode(b); if (u[0] === 0xfe && u[1] === 0xff) return new TextDecoder('utf-16be').decode(b); try { return new TextDecoder('utf-8', { fatal: true }).decode(b).replace(/^﻿/, '') } catch { return new TextDecoder('windows-1252').decode(b) } }

/** A packing slip of Beckett's Online Submission Center. It is a form, so only the order and its cards are read. Name, address and payment stay out. */
function beckett(rows: string[][]): Opened | null {
  const text = rows.map(r => r.join(' ')).join('\n'); if (!/beckett/i.test(text) || !/packing slip/i.test(text)) return null; const cells = rows.flat(), after = (label: RegExp) => cells.map(c => label.exec(c)).find(m => m)?.[1]?.trim() ?? '', amount = (t: string) => cents(/€\s*([\d.,]+)/.exec(t)?.[1] ?? ''), T = (v: number) => (v / 100).toFixed(2)
  const items: { text: string; declared: string }[] = []; let cur: { text: string; declared: string } | null = null, next = 1
  for (const r of rows) { const l = r.join(' ').trim(), m = /^(\d{1,3})\.\s+(.+)$/.exec(l), d = /declared value:\s*(.+)$/i.exec(l); if (m && +m[1] === next) { cur = { text: m[2], declared: '' }; items.push(cur); next++ } else if (cur && d) { const v = amount(d[1]); cur.declared = v == null ? d[1] : T(v); cur = null } else if (cur && l && !/beckett|^\d+ of \d+/i.test(l)) cur.text += ' ' + l }
  if (!items.length) return null; const notes = ['This is a Beckett packing slip. Your name, address and payment details were not read into the records.'], paid = amount(after(/^paid total:\s*(.+)$/i)), back = amount(after(/^return method:\s*(.+)$/i)), count = +after(/^total items:\s*(\d+)/i), worth = amount(after(/^declared value:\s*(.+)$/i)), ref = /#(\d{5,})/.exec(text)?.[1] ?? '', when = /(\d{1,2})\.(\d{1,2})\.(\d{2,4})/.exec(after(/^submission date:\s*(.+)$/i)), sum = items.reduce((a, i) => a + (cents(i.declared) ?? 0), 0)
  if (count && count !== items.length) notes.push(`The slip says ${count} items, but ${items.length} were found. Compare them.`); if (worth != null && Math.abs(worth - sum) >= 100) notes.push(`The slip says a declared value of ${T(worth)}, but the cards add up to ${T(sum)}.`); else if (count === items.length) notes.push(`All ${count} items were found, and their declared values add up to the ${T(worth ?? sum)} on the slip.`)
  if (paid != null) notes.push(`The slip gives one paid total of ${T(paid)}${back ? `, with ${T(back)} of return shipping` : ''}, and no fee per card. The rest, ${T(paid - (back ?? 0))}, is in Additional fees and is shared between the cards. Add what you paid to send the parcel as outbound shipping.`)
  const list = items.map(({ text: told, declared }) => { const text = told.replace(/â€[”\u201d]/g, '—').replace(/â€™/g, '’'); const note = [/#?\{?\(([^()]*(?:\([^()]*\))?[^()]*)\)\}?\s*$/.exec(text)?.[1]], body = text.replace(/#?\{?\([^()]*(?:\([^()]*\))?[^()]*\)\}?\s*$/, '').trim(), m = /^(?:\(([^)]*)\)\s*(?:\d{4}\s+)?)?(?:(\d{4}(?:-\d{2,4})?)\s+)?(?:(pok[eé]mon|one piece|riftbound)\s+)?(?:tcg\s+)?(.*?)\s*#(\S+)\s+(.+)$/i.exec(body); if (!m) return [text, '', '', '', '', declared, '', text]
    let [, g1, year, g2, set, number, name] = m, finish = ''; const tail = (from: string, r: RegExp) => { const x = r.exec(from); if (!x) return from; const w = x[1].toLowerCase(); if (/reverse/.test(w)) finish = 'Reverse Holo'; else if (/cosmos/.test(w)) finish ||= 'Cosmos Holo'; else if (/holo|foil/.test(w)) finish ||= 'Holo'; if (/cracked|stamp|shiny/.test(w)) note.unshift(x[1].replace(/\bholo( r)?\b/ig, '').trim()); return from.slice(0, x.index).trim() }
    set = tail(set, /\s+(reverse foil|cosmos holo(?: r)?|holo(?: r)?|foil|stamped|shiny)$/i); name = name.replace(/\s+(UR|SR|R|P)$/, ''); name = tail(name, /\s+((?:cracked ice |cosmos )?holo(?: r)?)$/i); name = tail(name, /\s+(stamp(?: \[[^\]]*\])?)$/i); const jp = /\bjapanese\b/i.test(set) ? 'Japanese' : ''
    return [name, set.replace(/\bjapanese\b/i, '').trim(), number, jp, finish, declared, g2 ?? g1 ?? '', [note.filter(Boolean).join(', '), year].filter(Boolean).join(', ')] })
  return { format: 'Beckett packing slip', notes, blocks: [{ where: 'Item', grid: [...([['Company', 'BGS'], ['Submission reference', ref], ['Submission date', when ? { date: `${+when[3] < 100 ? 2000 + +when[3] : when[3]}-${when[2].padStart(2, '0')}-${when[1].padStart(2, '0')}` } : ''], ['Service level', after(/^service level:\s*(.+)$/i)], ['Return shipping', back ?? ''], ['Additional fees', paid == null ? '' : paid - (back ?? 0)], ['Submission total', paid ?? '']] as Cell[][]).filter(r => r[1] !== '').map(([a, b]) => [a, typeof b === 'number' ? T(b) : b]), [], ['Name', 'Set', 'Card number', 'Language', 'Variant', 'Declared value', 'Game', 'Notes'], ...list] }] }
}
/** Text of a PDF, put back into columns by its position on the page. A scanned page has no text and cannot be read. */
async function pdf(b: ArrayBuffer, isHeader: (cells: string[]) => boolean): Promise<Opened> {
  let lib: any; try { lib = await import(/* @vite-ignore */ new URL('pdf.js', document.baseURI).href) } catch { throw new Error('PDF_READER') }
  let doc: any; try { doc = await lib.open(new Uint8Array(b)) } catch (e) { throw new Error((e as Error).name === 'PasswordException' ? 'PDF_LOCKED' : 'NOT_READABLE') }
  const blocks: Block[] = [], notes: string[] = [], raw: string[][] = []; let empty = 0, head: { x: number; x2: number }[] | null = null, width = 0, under = 0
  for (let p = 1; p <= doc.numPages; p++) {
    const items = (await (await doc.getPage(p)).getTextContent()).items.filter((i: any) => i.str?.trim()).map((i: any) => ({ s: i.str as string, x: i.transform[4] as number, y: i.transform[5] as number, w: i.width as number, h: Math.abs(i.transform[3]) || 10 })) as { s: string; x: number; y: number; w: number; h: number }[]
    if (!items.length) { empty++; continue } items.sort((a, b) => b.y - a.y || a.x - b.x); const rows: typeof items[] = []; for (const i of items) { const r = rows[rows.length - 1]; r && Math.abs(r[0].y - i.y) < Math.max(3, i.h * .5) ? r.push(i) : rows.push([i]) }
    let lines: string[] = [], grid: Cell[][] | null = null; const flush = () => { if (lines.length) blocks.push({ where: `Page ${p}`, lines }); if (grid?.length) blocks.push({ where: `Page ${p}`, grid }); lines = []; grid = null }
    for (const r of rows) {
      r.sort((a, b) => a.x - b.x); const cells: { s: string; x: number; x2: number }[] = []; for (const i of r) { const c = cells[cells.length - 1], gap = c ? i.x - c.x2 : 0; if (c && gap < Math.max(6, i.h * .9)) { c.s += (gap > i.h * .12 && !/\s$/.test(c.s) ? ' ' : '') + i.s; c.x2 = i.x + i.w } else cells.push({ s: i.s, x: i.x, x2: i.x + i.w }) }
      raw.push(cells.map(c => c.s.trim())); if (cells.length > 1 && isHeader(cells.map(c => c.s.trim()))) { flush(); head = cells; width = cells.length; grid = [cells.map(c => c.s.trim())]; under = r[0].y; continue }
      const near = under - r[0].y, columnOf = (c: { x: number; x2: number }) => { let k = 0, d = 1e9; head!.forEach((h, i) => { const e = Math.min(Math.abs(h.x - c.x), Math.abs(h.x2 - c.x2), Math.abs((h.x + h.x2 - c.x - c.x2) / 2)); if (e < d) { d = e; k = i } }); return k }
      // text that did not fit in its cell goes on in the line below
      if (head && grid && grid.length > 1 && cells.length < Math.max(2, width / 2) && near > 0 && near < r[0].h * 1.7) { const last = grid[grid.length - 1] as string[]; for (const c of cells) { const k = columnOf(c); last[k] = last[k] + (/[-/]$/.test(last[k]) || !last[k] ? '' : ' ') + c.s.trim() } under = r[0].y; continue }
      under = r[0].y; if (head && cells.length > 1) { if (!grid) { if (lines.length) flush(); grid = [(blocks.findLast(b => b.grid && b.grid[0].length === width)?.grid?.[0] ?? []) as Cell[]] } const row: string[] = Array(width).fill(''); for (const c of cells) { const k = columnOf(c); row[k] = (row[k] ? row[k] + ' ' : '') + c.s.trim() } grid.push(row) }
      else { if (grid) { flush(); head = null } lines.push(cells.map(c => c.s.trim()).join('\t')) }
    }
    flush()
  }
  if (empty === doc.numPages) throw new Error('PDF_SCANNED'); if (empty) notes.push(`${empty} ${empty === 1 ? 'page has' : 'pages have'} no readable text, for example because ${empty === 1 ? 'it is' : 'they are'} scanned. Nothing was read from ${empty === 1 ? 'it' : 'them'}.`)
  const slip = beckett(raw); if (slip) return slip
  notes.push('A PDF stores positions, not columns. Compare the records with the original.'); return { format: 'PDF', blocks, notes }
}
/** Lists inside a JSON file. Each list of records becomes a table, and a field inside a field gets a name like card.set. */
export function fromJson(text: string): Opened {
  let d: any; try { d = JSON.parse(text) } catch { throw new Error('NOT_READABLE') } if (d?.app === 'DEFSUNETCG' && Array.isArray(d.changes)) throw new Error('IS_BACKUP')
  const blocks: Block[] = [], rec = (x: any) => x && typeof x === 'object' && !Array.isArray(x), flat = (x: any, at = ''): Record<string, Cell> => Object.assign({}, ...Object.entries(x).map(([k, v]) => rec(v) ? flat(v, `${at}${k} `) : { [at + k]: v == null ? '' : typeof v === 'number' ? v : typeof v === 'boolean' ? (v ? 'yes' : 'no') : Array.isArray(v) ? v.map(y => rec(y) ? JSON.stringify(y) : String(y)).join(', ') : String(v) }))
  const walk = (x: any, name: string, deep: number) => { if (Array.isArray(x)) { const l = x.filter(rec); if (!l.length) return; const rows = l.map(y => flat(y)), head = [...new Set(rows.flatMap(r => Object.keys(r)))]; blocks.push({ where: name || 'Records', title: name, own: true, grid: [head, ...rows.map(r => head.map(h => r[h] ?? ''))] }) } else if (rec(x) && deep < 4) for (const [k, v] of Object.entries(x)) walk(v, k, deep + 1) }
  walk(d, '', 0); if (!blocks.length && rec(d)) { const r = flat(d); blocks.push({ where: 'Record', grid: [Object.keys(r), Object.values(r)] }) } if (!blocks.length) throw new Error('NOTHING'); return { format: 'JSON', blocks, notes: [] }
}
export const fromText = (t: string, format = 'Text', where = 'Line'): Opened => { const by = separatorOf(t); return { format, notes: [], blocks: [{ where, lines: t.split(/\r?\n/), first: 1, ...(by ? { grid: separated(t, by) } : {}) }] } }
export async function readFile(f: File, isHeader: (cells: string[]) => boolean): Promise<Opened & { hash: string }> {
  if (f.size > MAX) throw new Error('TOO_LARGE'); if (!f.size) throw new Error('EMPTY'); const b = await f.arrayBuffer(), u = new Uint8Array(b.slice(0, 8)), hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].map(x => x.toString(16).padStart(2, '0')).join('')
  if (u[0] === 0x50 && u[1] === 0x4b) { let z: JSZip; try { z = await JSZip.loadAsync(b) } catch { throw new Error('NOT_READABLE') } if (z.file('xl/workbook.xml')) return { ...await excel(z), hash }; if (z.file('word/document.xml')) return { ...await word(z), hash }; throw new Error(z.file('backup.json') ? 'IS_BACKUP' : 'NOT_SUPPORTED') }
  if (u[0] === 0x25 && u[1] === 0x50) return { ...await pdf(b, isHeader), hash }; if (u[0] === 0xd0 && u[1] === 0xcf) throw new Error('OLD_OFFICE'); if (/\.(xlsx|docx|pdf)$/i.test(f.name)) throw new Error('NOT_READABLE'); if (new Uint8Array(b.slice(0, 4000)).includes(0) && u[0] < 0xfe) throw new Error('NOT_SUPPORTED')
  const t = decode(b); if (/\.json$/i.test(f.name) || /^\s*(\[\s*\{|\{\s*")/.test(t)) return { ...fromJson(t), hash }
  const csv = /\.(csv|tsv)$/i.test(f.name); return { ...fromText(t, csv ? 'CSV' : 'Text', csv ? 'Row' : 'Line'), hash }
}
