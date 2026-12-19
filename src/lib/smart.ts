// Understands lists of cards: which column is which, what a line of text says, and which cards belong to the same submission.
// It never fills a gap with a guess. What it cannot place is kept and shown.
import { cents } from './sale'
import { CONDITION, EDITION, FINISH, GAME, LANGUAGE, SEALED } from './labels'
import { COMPANIES, GRADES, SETS } from './catalogue'
import { cardsNow, plain, type Found } from './cards'
import { gamesNow, isGame, setWords, matchCard, type Answer } from './games'
import { findListed } from './listed'
import { STAGE } from './grading'
import { fromSerial, type Block, type Cell, type Opened } from './read'

export type Dest = 'inventory' | 'purchases' | 'grading' | 'graded' | 'sealed'
export const DEST: Record<Dest, string> = { inventory: 'Inventory', purchases: 'Purchases', grading: 'Grading Submissions', graded: 'Graded Cards', sealed: 'Sealed Products' }
type Kind = 'text' | 'money' | 'date' | 'qty' | 'game' | 'language' | 'condition' | 'variant' | 'company' | 'grade' | 'status' | 'sealed'
const F = (name: string, kind: Kind, words: string) => ({ name, kind, words: words.split(',').map(w => w.trim()) })
/** Every piece of information the app can store, with the column names people use for it (English and Spanish). */
export const FIELDS = {
  id: F('Inventory ID', 'text', 'inventory id,item id,card id,id inventario'),
  game: F('Game', 'game', 'game,tcg,tcg game,card game,juego,franchise,brand,category,categoria'),
  name: F('Name', 'text', 'name,card name,card,cards,pokemon,pokemon name,character,title,item,item name,product,product name,nombre,carta,cartas,nombre carta,producto,articulo'),
  set: F('Set', 'text', 'set,set name,expansion,expansion set,series,edicion set,coleccion,expansion name,set nombre'),
  number: F('Card number', 'text', 'number,card number,no,nr,num,n,card no,collector number,collector no,set number,numero,numero carta,n carta,card #,#'),
  language: F('Language', 'language', 'language,lang,idioma,lengua'),
  rarity: F('Rarity', 'text', 'rarity,rareza'),
  condition: F('Condition', 'condition', 'condition,cond,card condition,estado,estado carta,conservacion,state'),
  variant: F('Edition or variant', 'variant', 'variant,variation,edition,finish,version,printing,print,foil,holo,variance,acabado,variante,edicion,tipo carta'),
  qty: F('Quantity', 'qty', 'quantity,qty,copies,count,units,amount of cards,cantidad,cant,copias,uds,unidades'),
  price: F('Purchase price, each', 'money', 'purchase price,price,cost,average cost paid,average cost,avg cost,cost paid,paid,buy price,bought for,price paid,purchase cost,unit price,price each,card cost,original cost,original purchase cost,acquisition cost,cost price,precio,precio compra,precio de compra,coste,costo,pagado,precio unidad'),
  price_total: F('Purchase price, all copies', 'money', 'total price,total paid,line total,total cost,precio total,coste total,importe'),
  market: F('Market value', 'money', 'market value,market price,value,current value,market,worth,valor,valor mercado,valor de mercado,precio mercado'),
  personal: F('Personal valuation', 'money', 'personal valuation,personal value,my valuation,my value,price override,valoracion'),
  date: F('Purchase date', 'date', 'purchase date,date,bought,bought on,acquired,date acquired,acquired on,order date,date added,added,added on,fecha,fecha compra,fecha de compra'),
  seller: F('Seller', 'text', 'seller,bought from,vendor,vendedor,comprado a'),
  source: F('Where you got it', 'text', 'source,shop,store,marketplace,platform,tienda,plataforma,origen'),
  order: F('Order reference', 'text', 'order,order number,order reference,order id,order no,invoice,invoice number,pedido,numero pedido,factura'),
  ship: F('Order shipping', 'money', 'order shipping,purchase shipping,shipping paid,envio pedido'),
  place: F('Kept in', 'text', 'location,kept in,storage,binder,box,portfolio,portfolio name,ubicacion,carpeta,caja'),
  notes: F('Notes', 'text', 'notes,note,comment,comments,remarks,observations,notas,nota,comentarios,observaciones'),
  sealed: F('Product type', 'sealed', 'product type,sealed type,type of product,type,tipo,tipo producto,tipo de producto'),
  company: F('Grading company', 'company', 'grading company,company,grader,graded by,grading,grading service,empresa,compania,certificadora,gradeadora'),
  grade: F('Grade', 'grade', 'grade,final grade,score,grade received,graded,nota,nota final,grado,puntuacion,calificacion'),
  expected: F('Expected grade', 'grade', 'expected grade,estimated grade,predicted grade,grado esperado,nota esperada'),
  cert: F('Certificate number', 'text', 'certificate,certificate number,cert,cert number,cert no,certification number,certification,certificado,numero certificado,n certificado,slab number'),
  graded_on: F('Grading date', 'date', 'grading date,graded on,date graded,fecha gradeo'),
  ref: F('Submission reference', 'text', 'submission,submission reference,submission number,submission id,submission no,submission name,sub,sub number,reference,ref,batch,batch number,batch name,envio numero,referencia,lote,numero envio'),
  sent_on: F('Submission date', 'date', 'submission date,date submitted,submitted,submitted on,sent on,date sent,sent date,fecha envio,fecha de envio,enviado'),
  level: F('Service level', 'text', 'service level,service,level,tier,submission level,grading level,servicio,nivel,nivel servicio'),
  status: F('Submission status', 'status', 'submission status,status,grading status,stage,progress,estado envio,situacion'),
  tracking: F('Tracking number', 'text', 'tracking,tracking number,tracking no,track and trace,tracking id,seguimiento,numero seguimiento,n seguimiento'),
  back: F('Return tracking', 'text', 'return tracking,return tracking number,seguimiento vuelta'),
  returned_on: F('Return date', 'date', 'return date,returned,returned on,date returned,fecha vuelta,fecha devolucion'),
  fee: F('Grading fee', 'money', 'grading fee,fee,grading cost,fee per card,grading price,card fee,individual fee,individual grading fee,cost per card,tarifa,coste gradeo,precio gradeo,tasa'),
  declared: F('Declared value', 'money', 'declared value,declared,insured value,dv,valor declarado'),
  extra: F('Individual expenses', 'money', 'individual expenses,upcharge,card expenses,gastos carta'),
  ship_to: F('Outbound shipping', 'money', 'shipping,outbound shipping,shipping cost,shipping to company,shipping to psa,shipping out,shipping there,postage,submission shipping,shipping expenses,shared shipping,envio,gastos envio,gastos de envio,envio ida'),
  ship_back: F('Return shipping', 'money', 'return shipping,shipping back,return postage,return shipping cost,shipping return,envio vuelta,devolucion'),
  insurance: F('Insurance', 'money', 'insurance,insurance cost,shipping insurance,seguro'),
  other: F('Additional fees', 'money', 'additional fees,other fees,extra fees,handling,handling fee,customs,taxes,vat,additional expenses,other expenses,other costs,submission fee,shared fees,shared submission fees,expenses,gastos,otros gastos,aduanas,iva'),
  total: F('Submission total', 'money', 'submission total,total submission,grand total,total grading cost,total,total submission cost,total envio')
} as const
export type Field = keyof typeof FIELDS
export const FIELD = Object.fromEntries(Object.entries(FIELDS).map(([k, f]) => [k, f.name])) as Record<Field, string>
/** These describe a whole submission, not one card. */
export const SUB: Field[] = ['ref', 'sent_on', 'level', 'status', 'tracking', 'back', 'returned_on', 'ship_to', 'ship_back', 'insurance', 'other', 'total'], SHARED = ['ship_to', 'ship_back', 'insurance', 'other'] as const
const ORDER: Field[] = ['order', 'seller', 'source', 'date', 'ship']
const key = (s: unknown) => plain(String(s ?? '')).replace(/º|ª/g, '').replace(/[_\-–—/().:€$%*]+/g, ' ').replace(/\b(eur|euro|euros)\b/g, ' ').replace(/\s+/g, ' ').trim()
const WORDS = new Map<string, Field[]>(); for (const [f, d] of Object.entries(FIELDS) as [Field, typeof FIELDS[Field]][]) for (const w of [key(d.name), ...d.words.map(key)]) { const l = WORDS.get(w) ?? []; if (w && !l.includes(f)) WORDS.set(w, [...l, f]) }
/** The fields a column name could mean, best first. */
export function meaning(name: unknown): Field[] { const k = key(name); if (!k) return []; const hit = WORDS.get(k) ?? WORDS.get(k.replace(/#/g, '').trim()) ?? WORDS.get(key(String(name).replace(/\([^)]*\)/g, '')) || '-'); if (hit) return hit; let best: Field[] = [], len = 0; if (k.split(' ').length <= 5) for (const [w, f] of WORDS) if (w.length > 4 && w.length > len && (` ${k} `).includes(` ${w} `)) { best = f; len = w.length } return best }

// ---------------------------------------------------------------- values
const back = (m: Record<string, string>, more: Record<string, string>) => new Map([...Object.entries(m).flatMap(([k, n]) => [[key(k), k], [key(n), k]]), ...Object.entries(more).flatMap(([k, l]) => l.split(',').map(w => [key(w), k]))] as [string, string][])
const VALUES = {
  game: back(GAME, { pokemon: 'pokemon tcg,pkmn,ptcg,poke', one_piece: 'one piece card game,one piece tcg,op,opcg,optcg,onepiece', riftbound: 'riftbound tcg,league of legends,lol,rift,riftbound league of legends' }),
  language: back(LANGUAGE, { en: 'eng,ingles,uk,us,usa', es: 'esp,spa,espanol,castellano,sp', ja: 'jp,jap,jpn,japones,japan', fr: 'fra,fre,frances', de: 'ger,deu,aleman', it: 'ita,italiano', pt: 'por,portugues', ko: 'kor,kr,coreano', 'zh-hans': 'chinese simplified,simplified chinese,s chinese,cn,zh', 'zh-hant': 'chinese traditional,traditional chinese,t chinese,tw' }),
  condition: back(CONDITION, { MT: 'm,gem mint,menta', NM: 'nm mt,near mint mint,nearmint,casi menta,casi nueva,casi nuevo,nm m', EX: 'exc,excelente', GD: 'good condition,buena,bueno', LP: 'light play,lightly played,poco jugada', PL: 'played condition,jugada', PO: 'poor condition,mala' }),
  finish: back(FINISH, { normal: 'non holo,nonholo,regular,no holo', holo: 'holofoil,holographic,foil', reverse_holo: 'reverse,rev holo,reverse holofoil,rh', poke_ball: 'poke ball,pokeball,poke ball holo', master_ball: 'master ball,masterball,master ball holo', cosmos_holo: 'cosmos' }),
  edition: back(EDITION, { first_edition: '1st ed,first edition,1ed,1 edition,1st,primera edicion,1a edicion', unlimited: 'unlimited edition', promo: 'promotional,black star promo' }),
  status: back(STAGE, { preparing: 'draft,prepare,preparando,not sent,pending', sent: 'shipped,mailed,in transit,on the way,enviado,enviada,submitted', received: 'arrived,received by psa,received by company,order arrived,recibido,at psa,at grader', grading: 'in grading,grading,being graded,in progress,in process,processing,research id,assembly,qa checks,en proceso,gradeando', completed: 'complete,done,finished,graded,completado,terminado', shipped_back: 'shipped to me,return shipped,on its way back,enviado de vuelta', returned: 'back,delivered,received back,home,devuelto,recibido de vuelta' }),
  sealed: back(SEALED, { booster_box: 'display,booster display,bb', elite_trainer_box: 'etb', booster_pack: 'booster,pack,blister pack single,sobre', booster_bundle: 'bundle', tin: 'lata', blister: '3 pack blister,checklane blister', deck: 'starter deck,theme deck,structure deck,battle deck,baraja' })
}
const RAW = new Set(['ungraded', 'raw', 'none', 'no', 'not graded', 'sin gradear', 'no graded', 'na', 'n a', 'un graded']), MONTHS = 'jan|ene,feb,mar,apr|abr,may,jun,jul,aug|ago,sep,oct,nov,dec|dic'.split(',')
export type Read = { v: string; bad?: string; warn?: string; also?: Partial<Record<string, string>> }
const ymd = (y: number, m: number, d: number) => { const t = new Date(Date.UTC(y, m - 1, d)); return m >= 1 && m <= 12 && t.getUTCDate() === d && y > 1995 && y < 2100 ? t.toISOString().slice(0, 10) : '' }
export function readDate(c: Cell): string {
  if (typeof c === 'object') return c.date; if (typeof c === 'number') return c > 35000 && c < 73000 ? fromSerial(c) : ''; const t = plain(c).replace(/(\d)(st|nd|rd|th)\b/g, '$1').replace(/ de /g, ' '); let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(t); if (m) return ymd(+m[1], +m[2], +m[3])
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/.exec(t); if (m) { const y = +m[3] < 100 ? 2000 + +m[3] : +m[3]; return ymd(y, +m[2], +m[1]) || ymd(y, +m[1], +m[2]) }
  const word = /[a-z]{3,}/.exec(t)?.[0], month = word ? MONTHS.findIndex(x => x.split('|').some(w => word.startsWith(w))) + 1 : 0, n = t.match(/\d+/g)?.map(Number) ?? []; if (!month || !/^[\d a-z,\-/]+$/.test(t) || n.length !== 2) return ''; const [d, y] = n[0] > 31 ? [n[1], n[0]] : n; return ymd(y < 100 ? 2000 + y : y, month, d)
}
const ambiguous = (c: Cell) => typeof c === 'string' && (m => !!m && +m[1] <= 12 && +m[2] <= 12 && m[1] !== m[2])(/^(\d{1,2})[-/.](\d{1,2})[-/.]\d{2,4}$/.exec(c.trim()))
/** Turns one value into what the app stores. A value that makes no sense is kept and marked, never replaced. */
export function readValue(f: string, c: Cell): Read {
  const t = (typeof c === 'object' ? c.date : String(c)).trim().replace(/\s+/g, ' '), k = key(t), kind = (FIELDS as any)[f]?.kind as Kind | undefined ?? (f === 'finish' || f === 'edition' ? 'variant' : 'text'); if (!t || /^[-–—?]+$/.test(t)) return { v: '' }
  if (kind === 'money') {
    if (typeof c === 'number') return c < 0 ? { v: t, bad: 'The amount is below zero.' } : { v: c.toFixed(2) }; if (/[$£¥₩]|\b(usd|gbp|jpy|chf|dollars?|pounds?|yen)\b/i.test(t)) return { v: t, bad: 'This is not in euros. Type the amount in euros.' }
    const n = t.replace(/\b(eur|euros?)\b/ig, '').trim(), v = cents(n); return v == null ? { v: t, bad: 'This is not an amount.' } : { v: (v / 100).toFixed(2), ...(/^\d{1,3}[.,]\d{3}$/.test(n.replace(/[€\s]/g, '')) ? { warn: `“${t}” was read as ${(v / 100).toFixed(2)} euros.` } : {}) }
  }
  if (kind === 'date') { const v = readDate(c); return v ? { v } : { v: t, bad: 'This is not a date the app can read.' } }
  if (kind === 'qty') { const n = /^x?\s*(\d{1,4}(?:[.,]0+)?)\s*(x|uds?|pcs?|copies)?$/i.exec(t)?.[1], v = n ? parseInt(n) : 0; return v >= 1 && v <= 999 ? { v: String(v) } : { v: t, bad: 'Write how many copies, from 1 to 999.' } }
  if (kind === 'grade' && /^(unknown|not known|pending|tbd|to be determined|awaiting|waiting|not yet|desconocid[oa]|pendiente|sin nota|por saber)$/.test(k)) return { v: '' }
  if (kind === 'grade') { if (RAW.has(k)) return { v: '', also: { raw: '1' } }; const m = /(?:^|\s)(10|[1-9](?:[.,]5)?)(?:[.,]0+)?(?:\s|$)/.exec(' ' + t.replace(/\//g, ' ') + ' '), v = m?.[1].replace(',', '.') ?? '', company = COMPANIES.find(x => x !== 'Other' && new RegExp(`\\b${x}\\b`, 'i').test(t)); if (!GRADES.includes(v)) return k === 'yes' || k === 'si' ? { v: '' } : { v: t, bad: 'This is not a grade from 1 to 10.' }; const rest = key(t.replace(m![1], '').replace(company ?? '', '')), label = /black label|pristine|perfect/.test(rest) ? `Label: ${t}` : ''; return { v, also: { ...(company ? { company } : {}), ...(label ? { note: label } : {}) } } }
  if (kind === 'company') { if (RAW.has(k)) return { v: '', also: { raw: '1' } }; const m = COMPANIES.find(x => x !== 'Other' && k.split(' ').includes(x.toLowerCase())) ?? (/beckett/.test(k) ? 'BGS' : ''); if (m) { const g = t.replace(new RegExp(m, 'i'), '').trim(), r: Read = /\d/.test(g) ? readValue('grade', g) : { v: '' }; return { v: m, also: r.v && !r.bad ? { grade: r.v, ...r.also, company: m } : {} } } return k === 'other' ? { v: 'Other' } : { v: 'Other', also: { company_name: t } } }
  if (kind === 'status') { const v = VALUES.status.get(k); return v ? { v } : { v: t, bad: 'This status is not known. Choose one.' } }
  if (kind === 'game') { const v = VALUES.game.get(k); return v ? { v } : { v: 'other', warn: `The game “${t}” is saved as Other game.`, also: { note: `Game: ${t}` } } }
  if (kind === 'language') { const v = VALUES.language.get(k); return v ? { v } : { v: t, bad: 'This language is not known. Choose one.' } }
  if (kind === 'condition') { const v = VALUES.condition.get(k); if (v) return { v }; const c = readValue('company', t); if (c.v && c.v !== 'Other' && c.also?.grade) return { v: '', also: c.also.company ? c.also : { ...c.also, company: c.v } }; return { v: t, bad: `“${t}” is not in the app’s list. Choose the condition.` } }
  if (kind === 'sealed') { const v = VALUES.sealed.get(k); return v ? { v } : { v: '', warn: `The product type “${t}” is not known.`, also: { note: `Type: ${t}` } } }
  if (kind === 'variant') { const a: Record<string, string> = {}; let left = k; for (const x of ['edition', 'finish'] as const) { const whole = VALUES[x].get(left); if (whole) { a[x] = whole; left = ''; break } } if (left) for (const [w, v] of VALUES.edition) if (left.startsWith(w + ' ') && VALUES.finish.has(left.slice(w.length + 1))) { a.edition = v; a.finish = VALUES.finish.get(left.slice(w.length + 1))!; left = ''; break } if (left) for (const part of t.split(/[,/+&]| - /)) { const p = key(part); if (!p) continue; if (VALUES.edition.has(p) && !a.edition) a.edition = VALUES.edition.get(p)!; else if (VALUES.finish.has(p) && !a.finish) a.finish = VALUES.finish.get(p)!; else a.note = [a.note, part.trim()].filter(Boolean).join(', ') } return { v: '', also: { ...a, ...(a.note ? { note: `Variant: ${a.note}` } : {}) }, ...(a.note ? { warn: `“${a.note}” is not a finish the app knows. It is kept in the notes.` } : {}) } }
  if (f === 'number' && typeof c === 'object') return { v: t, bad: 'Excel turned this card number into a date. Type the number again.' }
  return { v: f === 'number' ? t.replace(/^(#|n[ºo°.]\s*)/i, '') : t }
}

// ---------------------------------------------------------------- records
export type Rec = { id: string; from: string; raw: string; table?: string; f: Record<string, string>; bad: Record<string, string>; warn: string[]; filled: string[]; group: string; act: '' | 'new' | 'update' | 'skip'; target: string; sure: boolean; draft?: string }
export type Group = { id: string; kind: 'grading' | 'purchases'; f: Record<string, string>; bad: Record<string, string>; warn: string[]; split: 'equal' | 'declared' | 'fees' | 'manual'; own: Record<string, Partial<Record<string, string>>>; again?: boolean }
export type Table = { id: string; where: string; head: string[]; sample: string[]; map: (Field | '' | 'ignore')[]; guessed: boolean }
export type Session = { id: string; dest: Dest; name: string; format: string; hash: string; at: string; game: string; opened: Opened; tables: Table[]; recs: Rec[]; groups: Group[]; notes: string[]; step: 'review' | 'done' }
const NUMBER = /(?:^|[\s(#])((?:[A-Z]{1,5}\d{0,3}-\d{1,3}(?:_[pr]\d{1,2}|[a-z*])?(?:\/\d{1,3})?)|(?:[A-Z]{0,4}\d{1,4}[a-z*]?\/[A-Z]{0,4}\d{1,4})|(?:(?:SWSH|SVP|SM|XY|BW|TG|GG|SV)\s?\d{1,3})|(?:#\s?\d{1,4}[a-z]?))(?=$|[\s),.])/
const gameOfNumber = (n: string) => /^(OP|ST|EB|PRB)\d{2}-\d{3}/i.test(n) || /^P-\d{3}$/i.test(n) ? 'one_piece' : /^(OGN|OGS|SFD|UNL|VEN|RAD)-(R|T|SP)?\d{1,3}/i.test(n) ? 'riftbound' : ''
const merge = (r: Rec, f: string, x: Read) => {
  const put = (k: string, v: string) => { if (k === 'note') { r.f.notes = [r.f.notes, v].filter(Boolean).join('. '); return } if (!r.f[k]) r.f[k] = v }
  if (x.bad) { r.f[f] = x.v; r.bad[f] = x.bad } else if (x.v) f === 'notes' ? put('note', x.v) : r.f[f] = x.v; if (x.warn) r.warn.push(x.warn); for (const [k, v] of Object.entries(x.also ?? {})) if (v) put(k, v)
}
/** What is kept about the printing that was found or chosen: who decided it, its code and version. */
const PICKED = ['by', 'print', 'version', 'ctype']
const answers = new WeakMap<object, { a: unknown; b: unknown; v: Answer }>()
/** What the card lists say about one record. */
export function matchOf(r: Rec): Answer { const f = r.f; if (f.kind === 'sealed' || !f.name) return { options: [] }; const old = answers.get(f); if (old && old.a === cardsNow() && old.b === gamesNow()) return old.v; const v = matchCard({ game: f.game || (f.by ? 'pokemon' : 'unknown'), name: f.name, number: f.number ?? '', set: f.set, language: f.language, rarity: f.rarity, print: f.by === 'none' ? undefined : f.print }); answers.set(f, { a: cardsNow(), b: gamesNow(), v }); return v }
export type Matched = 'ok' | 'check' | 'none' | 'unknown'
/** ok: one card for certain, or the one you confirmed. check: you have to choose. none: you said it is not in the list. */
export const matched = (r: Rec): Matched => { if (r.f.by === 'none') return 'none'; const m = matchOf(r); return m.sure ? 'ok' : m.options.length ? 'check' : 'unknown' }
export const cardOf = (r: Rec) => r.f.by === 'none' ? undefined : matchOf(r).sure
/** You confirm a printing, or say that the card is none of them. What your list said about the name stays in the notes. */
export function choose(r: Rec, c: Found | null): Rec {
  const f = { ...r.f }, filled = new Set(r.filled); for (const k of PICKED) delete f[k]; if (!c) return { ...r, f: { ...f, by: 'none', print: 'none' } }
  const put = (k: string, v: string, over = true) => { if (v && f[k] !== v && (over || !f[k] || filled.has(k))) { f[k] = v; filled.add(k) } }, short = (s: string) => plain(s.replace(/\([^)]*\)?/g, '')).replace(/[^\p{L}\d]/gu, '')
  if (short(f.name ?? '') !== short(c.name)) { if (f.name) f.notes = [`Your list says: ${f.name}`, f.notes].filter(Boolean).join('. '); put('name', c.name) } put('game', c.game ?? 'pokemon'); put('number', c.number); put('set', c.set); put('rarity', c.rarity, false); if (c.language === 'ja') put('language', 'ja'); else put('language', 'en', f.language === 'ja')
  const bad = { ...r.bad }; for (const k of ['game', 'name', 'set', 'number']) delete bad[k]; return { ...r, bad, filled: [...filled], f: { ...f, code: c.code, setTotal: String(c.total || ''), by: 'you', ...(c.print ? { print: c.print } : {}), ...(c.variant ? { version: c.variant } : {}), ...(c.type ? { ctype: c.type } : {}) } }
}
/** Corrects or fills one field by hand. */
export function setField(r: Rec, f: string, value: string): Rec { const n: Rec = { ...r, f: { ...r.f }, bad: { ...r.bad }, filled: r.filled.filter(x => x !== f) }; delete n.bad[f]; if (!value.trim()) { delete n.f[f]; if (['name', 'number', 'set', 'game'].includes(f)) for (const k of PICKED) delete n.f[k]; return n } const kind = (FIELDS as any)[f]?.kind; if (['money', 'date', 'qty'].includes(kind)) { const x = readValue(f, value); n.f[f] = x.bad ? value : value.trim(); if (x.bad) n.bad[f] = x.bad } else n.f[f] = value; if (n.f[f] !== r.f[f] && (['name', 'number', 'set', 'game'].includes(f) || (f === 'language' && (value === 'ja') !== (r.f.language === 'ja')))) for (const k of PICKED) delete n.f[k]; if (f === 'company' && value) delete n.f.raw; return n }

let sets: { of: unknown; too: unknown; names: Map<string, string> } | null = null
/** The sets of the built-in Pokémon list, by name or code. */
function known() { const list = cardsNow(); if (sets?.of !== list || sets.too !== gamesNow()) { const names = new Map<string, string>(); for (const s of SETS) names.set(plain(s), s); for (const c of list) { names.set(plain(c.set), c.set); if (c.code) names.set(plain(c.code), c.set) } for (const [w, name] of setWords()) if (!names.has(plain(w))) names.set(plain(w), name); sets = { of: list, too: gamesNow(), names } } return sets }
export const num = (n: string) => plain(n.split('/')[0]).replace(/\s|^#/g, '').replace(/^0+(?=\d)/, ''), setName = (t: string) => known().names.get(plain(t))
/** Completes set, number and rarity from the card list, only when exactly one card has that name, number and set. */
function complete(r: Rec, maker: Maker1) {
  const f = r.f; if (!f.name || f.kind === 'sealed') return
  if (isGame(f.game) || (!f.game && f.number)) for (const g of f.game ? [f.game] : ['one_piece', 'riftbound']) {
    const { sure: c, clash } = matchCard({ game: g, name: f.name, number: f.number ?? '', set: f.set, language: f.language, rarity: f.rarity }, maker === 'collectr'); if (clash && f.game) r.warn.push(`In the card list, ${clash.number} is ${clash.name}. Check the name or number.`); if (!c) continue
    const put = (k: string, v: string) => { if (v && !f[k]) { f[k] = v; r.filled.push(k) } }; put('game', g); put('set', c.set); put('rarity', c.rarity); if (!f.number.includes('/') && c.number.includes('/')) { f.number = c.number; r.filled.push('number') } f.code = c.code; f.setTotal = String(c.total || ''); Object.assign(f, { by: 'auto', print: c.print, ...(c.variant ? { version: c.variant } : {}), ...(c.type ? { ctype: c.type } : {}) }); return
  }
  if ((f.game && f.game !== 'pokemon') || !f.number) return
  const { card, other, ja, renumbered, maybe } = findListed({ name: f.name, number: f.number, set: f.set, language: f.language ?? '' })
  if (!card) { if (ja && maker && !f.language) { f.language = 'ja'; r.filled.push('language') } if (other && f.game === 'pokemon' && !f.name.toLowerCase().includes(other.name.toLowerCase().split(' ')[0])) r.warn.push(`In the card list, ${other.number} in ${other.set} is ${other.name}. ${maybe ? `${maybe.name} ${maybe.number} is in ${maybe.set}. Check the set.` : 'Check the name or number.'}`); return }
  const put = (k: string, v: string) => { if (v && f[k] !== v) { f[k] = v; r.filled.push(k) } }; if (!f.game) put('game', 'pokemon'); if (card.language === 'en' || !f.set) put('set', card.set); if (!f.rarity) put('rarity', /promos/i.test(card.set) ? 'Promo' : card.rarity); if (!renumbered && (card.number.includes('/') || !f.number.includes('/'))) put('number', card.number); f.code = card.code; f.setTotal = String(card.total || '')
  if (maker) { const more = [...f.name.matchAll(/\(([^)]*)\)?/g)].map(m => m[1].trim()).filter(Boolean); if (more.length) f.notes = [f.notes, more.join(', ')].filter(Boolean).join('. '); const bare = f.name.replace(/\([^)]*\)?/g, '').replace(/\s+/g, ' ').trim(); if (plain(bare).includes(plain(card.name))) f.name = bare; else { if (plain(bare).replace(/[^a-z\d]/g, '') !== plain(card.name).replace(/[^a-z\d]/g, '')) f.notes = [`Your file says: ${bare}`, f.notes].filter(Boolean).join('. '); f.name = card.name } if (!f.language) put('language', card.language) }
}
/** Lists in a known form, where more can be read for certain. */
type Maker1 = '' | 'collectr' | 'beckett'
/** Collectr repeats the number and the language in the name: "Tyranitar EX (91 Full Art)", "Carmine (JP)", "Nami (OP15-086) (Alternate Art)". */
function tidy(r: Rec) {
  const f = r.f, n = (f.number ?? '').split('/')[0].replace(/^0+(?=\d)/, ''), tail = n.replace(/^.*-0*/, ''), isNum = (t: string) => { const x = t.replace(/^#/, '').replace(/^0+(?=\d)/, '').toLowerCase(); return !!n && (x === n.toLowerCase() || x === tail.toLowerCase()) }
  if (!f.name) return; f.name = f.name.replace(/\(([^)]*)\)/g, (_, t: string) => { const lang = { JP: 'ja', CN: 'zh-hans', KR: 'ko' }[t.trim()]; if (lang) { f.language ??= lang; return '' } const w = t.trim().split(/\s+/); if (isNum(w[0])) w.shift(); return w.length ? `(${w.join(' ')})` : '' }).replace(new RegExp(`\\s+-\\s+${n.replace(/[^\w-]/g, '') || 'zzz'}(?=\\s|$)`), '').replace(/\s+\d+\/\d+$/, x => x.trim() === f.number ? '' : x).replace(/\s+/g, ' ').trim()
  if (/\(jp\)|\bjp$/i.test(f.set ?? '')) f.language ??= 'ja'; if (f.notes) { f.notes = f.notes.replace(/^[;,\s]+/, ''); if (!f.notes) delete f.notes }
  if (!f.number) { const k = key(f.name), m = [...VALUES.sealed].filter(([w]) => w.length > 5 && ` ${k} `.includes(` ${w} `)).sort((a, b) => b[0].length - a[0].length)[0]; if (m) { f.kind = 'sealed'; f.sealed = m[1]; delete f.condition; delete f.finish } }
}
function finish(r: Rec, dest: Dest, game: string, maker: Maker1): Rec {
  const f = r.f; if (maker === 'collectr') tidy(r); else if (f.name && f.number && f.name.endsWith(`(${f.number.split('/')[0]})`)) f.name = f.name.slice(0, f.name.lastIndexOf('(')).trim()
  if (f.name && !f.number) { const m = NUMBER.exec(f.name); if (m) { f.number = m[1].replace(/^#\s?/, ''); f.name = f.name.replace(m[1], '').replace(/[(#]\s*\)?\s*$|\(\s*\)/g, '').replace(/\s+/g, ' ').replace(/[\s,\-–]+$/, '').trim() || f.name } }
  if (f.set && !f.number) { const m = NUMBER.exec(f.set) ; if (m) { f.number = m[1].replace(/^#\s?/, ''); f.set = f.set.replace(m[1], '').replace(/[(#)]/g, '').replace(/[\s,\-–]+$/, '').trim() } }
  if (!f.game && f.number && gameOfNumber(f.number)) { f.game = gameOfNumber(f.number); r.filled.push('game') }
  if (dest === 'sealed') { f.kind = 'sealed'; if (!f.sealed && f.name) { const k = key(f.name), m = [...VALUES.sealed].filter(([w]) => w.length > 2 && ` ${k} `.includes(` ${w} `)).sort((a, b) => b[0].length - a[0].length)[0]; if (m) { f.sealed = m[1]; r.filled.push('sealed') } } }
  complete(r, maker); if (!f.game && game) { f.game = game; r.filled.push('game') } if (f.grade && !f.company && !r.bad.grade) r.warn.push('There is a grade but no grading company.'); if (f.raw && (f.company || f.grade)) delete f.raw; return r
}

// ---------------------------------------------------------------- lines of text
const strip = (l: string) => l.replace(/^\s*(?:[-*•·▪◦–]\s+|\d{1,3}[.)]\s+|\[[ x]?\]\s*)/i, '').trim()
/** What one piece of a line is, or nothing. */
function piece(t: string): Read & { f?: string } {
  const k = key(t), labelled = /^([^:=]{2,30})[:=]\s*(.+)$/.exec(t); if (labelled) { const f = meaning(labelled[1])[0]; if (f) return { f, ...readValue(f, labelled[2]) } }
  if (RAW.has(k)) return { f: 'raw', v: '1' }; for (const f of ['game', 'language', 'condition', 'edition', 'finish'] as const) { const v = VALUES[f].get(k); if (v) return { f, v } }
  const company = COMPANIES.find(c => c !== 'Other' && new RegExp(`^${c}\\b`, 'i').test(t)) ?? (/^beckett\b/i.test(t) ? 'BGS' : ''); if (company && /^\S+(\s+(gem|mint|mt|nm|pristine|black label))*(\s*\d+([.,]5)?)?(\s+(black label|pristine))?$/i.test(t)) { const r = readValue('company', t); return { f: 'company', ...r } }
  let m = /^(?:x\s*(\d{1,3})|(\d{1,3})\s*x|\((\d{1,3})\))$/i.exec(t); if (m) return { f: 'qty', v: m[1] ?? m[2] ?? m[3] }; if (/^(€\s*[\d.,]+|[\d.,]+\s*(€|eur|euros?))$/i.test(t) || /^[$£¥]\s*[\d.,]+$/.test(t)) return { f: 'price', ...readValue('price', t) }
  m = /^(?:cert(?:ificate)?|certificado)\.?\s*(?:number|no\.?|#|nº)?\s*#?\s*([A-Z0-9-]{4,})$/i.exec(t); if (m) return { f: 'cert', v: m[1] }; m = /^(?:bought|paid|cost|price|precio|pagado)\s+(.+)$/i.exec(t); if (m) return { f: 'price', ...readValue('price', m[1]) }; m = /^(?:fee|grading fee|tarifa)\s+(.+)$/i.exec(t); if (m) return { f: 'fee', ...readValue('fee', m[1]) }; m = /^(?:grade|nota)\s+(.+)$/i.exec(t); if (m) return { f: 'grade', ...readValue('grade', m[1]) }
  if (readDate(t)) return { f: 'date', v: readDate(t) }; if (NUMBER.exec(t)?.[1] === t || /^#\s?\d+$/.test(t)) return { f: 'number', v: t.replace(/^#\s?/, '') }; const s = setName(t); if (s) return { f: 'set', v: s }; return { v: '' }
}
const split = (l: string): string[] => { const p = /\t/.test(l) ? l.split(/\t+/) : / [|;] |[|;]/.test(l) ? l.split(/[|;]/) : /\s[-–—]\s/.test(l) ? l.split(/\s+[-–—]\s+/) : l.split(/,\s+/); return p.flatMap((x, i) => i && x.includes(', ') && x.split(/,\s+/).every(y => piece(y).f) ? x.split(/,\s+/) : [x]).map(x => x.trim()).filter(Boolean) }
/** One line of a list, such as "Charizard ex 199/165 - Pokémon - English - PSA". */
function readLine(l: string, dest: Dest): { f: Rec; left: string[] } {
  const r: Rec = { id: '', from: '', raw: l, f: {}, bad: {}, warn: [], filled: [], group: '', act: '', target: '', sure: false }, left: string[] = []; let parts = split(strip(l)), m = /^(\d{1,3})\s*x\s+(.+)$/i.exec(parts[0] ?? ''); if (m) { r.f.qty = m[1]; parts = [m[2], ...parts.slice(1)] } m = /^(.+?)\s+(?:x\s?(\d{1,3})|\((\d{1,3})x?\))$/i.exec(parts[0] ?? ''); if (m && !r.f.qty) { r.f.qty = m[2] ?? m[3]; parts = [m[1], ...parts.slice(1)] }
  parts.forEach((p, i) => { const x = i === 0 && parts.length > 1 && !/[:=]/.test(p) ? { v: '' } as ReturnType<typeof piece> : piece(p), f = x.f === 'date' && dest === 'grading' ? 'sent_on' : x.f === 'date' && dest === 'graded' ? 'graded_on' : x.f
    if (f && !r.f[f]) merge(r, f, x); else if (!r.f.name) r.f.name = p; else if (!r.f.set && i > 0 && parts.length > 2 && i === parts.findIndex((q, j) => j > 0 && !piece(q).f) && /^[A-Z0-9]/.test(p) && p.length < 40) { r.f.set = p; r.warn.push(`“${p}” is not in the card list. It was read as the set.`) } else left.push(p) })
  // a name with its last words still saying something: "Charizard ex 199/165 PSA 10"
  if (r.f.name) { const g = new RegExp(`\\s+(${COMPANIES.filter(c => c !== 'Other').join('|')}|Beckett)\\s*(\\d+(?:[.,]5)?)?$`, 'i').exec(r.f.name); if (g && !r.f.company) { merge(r, 'company', readValue('company', g[0].trim())); r.f.name = r.f.name.slice(0, g.index).trim() } const e = /\s+(€\s*[\d.,]+|[\d.,]+\s*€)$/.exec(r.f.name); if (e && !r.f.price) { merge(r, 'price', readValue('price', e[1])); r.f.name = r.f.name.slice(0, e.index).trim() } const q = /\s+(?:x\s?(\d{1,3})|(\d{1,3})\s?x)$/i.exec(r.f.name); if (q && !r.f.qty) { r.f.qty = q[1] ?? q[2]; r.f.name = r.f.name.slice(0, q.index).trim() } }
  return { f: r, left }
}
type Context = { f: Record<string, string>; bad: Record<string, string>; n: number }
/** A line that describes what follows: "PSA Submission 123 - 12/03/2026", "Shipping: 20", "One Piece:". */
function heading(line: string, ctx: Context, dest: Dest): boolean {
  const l = strip(line).replace(/^#+\s*/, ''), pair = /^([^:=\t]{1,34})[:=\t]\s*(.*)$/.exec(l), fresh = () => { ctx.n++; for (const k of [...SUB, ...ORDER, 'company', 'company_name']) { delete ctx.f[k]; delete ctx.bad[k] } }
  const put = (f: string, x: Read) => { if (!x.v && !x.also) return; if (x.bad) { ctx.f[f] = x.v; ctx.bad[f] = x.bad } else if (x.v) ctx.f[f] = x.v; for (const [k, v] of Object.entries(x.also ?? {})) if (v && k !== 'note') ctx.f[k] = v }
  const lot = /\b(submission|batch|envío|envio|lote|order|pedido)\b/i.exec(l)
  if (pair && pair[2].trim() && !/\s[-–—|]\s/.test(pair[2])) { const opts = meaning(pair[1]), f = pick(opts, [pair[2]], dest); if (f && (SUB.includes(f) || ORDER.includes(f) || ['game', 'company', 'language', 'condition', 'set'].includes(f))) { if ((f === 'ref' && ctx.f.ref) || (f === 'order' && ctx.f.order)) fresh(); const g = f === 'date' && dest === 'grading' ? 'sent_on' : f; put(g, readValue(g, pair[2])); return true } }
  const parts = split(l.replace(/:$/, '')), read = parts.map(piece)
  if (lot && !NUMBER.test(l.replace(/#\s?\S+/, '')) && !read.some(x => x.f === 'price') && parts[0].length < 60 && /^(psa|bgs|cgc|ace|beckett|sgc|pca|grading|submission|batch|order|envío|envio|lote|pedido|\S+)\b/i.test(l) && l.split(' ').length < 14 && !/\b(card|carta)s?\b\s+\d/i.test(l)) {
    const isOrder = /order|pedido/i.test(lot[0]) && dest === 'purchases'; fresh(); const company = COMPANIES.find(c => c !== 'Other' && new RegExp(`\\b${c}\\b`, 'i').test(l)) ?? (/beckett/i.test(l) ? 'BGS' : ''); if (company) ctx.f.company = company
    const ref = parts[0].replace(new RegExp(`\\b(${company || 'zzz'}|beckett|grading|submission|batch|envío|envio|lote|order|pedido|number|no\\.?|nº)\\b`, 'ig'), '').replace(/[#:]/g, '').replace(/\s+/g, ' ').trim(); const ref2 = /^(return|returned|sent)$/i.test(ref) ? '' : ref; if (ref2) ctx.f[isOrder ? 'order' : 'ref'] = ref2; else ctx.f.title = parts[0]
    for (const p of parts.slice(1)) { const x = piece(p), st = VALUES.status.get(key(p)); if (st) ctx.f.status = st; else if (x.f === 'date') ctx.f[isOrder ? 'date' : 'sent_on'] = x.v; else if (x.f && x.f !== 'company') put(x.f, x); else if (!x.f && !ctx.f.level && !isOrder) ctx.f.level = p } return true
  }
  if (/:$/.test(l) || (parts.length === 1 && !NUMBER.test(l))) { if (parts.length && read.every(x => x.f && ['game', 'company', 'language', 'condition'].includes(x.f) && !x.also?.grade)) { if (read.some(x => x.f === 'company')) fresh(); read.forEach(x => put(x.f!, x)); return true } if (/:$/.test(l) && /^(cards?|cartas?|list|items|lista)$/i.test(l.slice(0, -1).trim())) return true }
  return false
}
/** Which of the possible meanings fits the values and the destination. */
export function pick(opts: Field[], values: Cell[], dest: Dest): Field | '' {
  if (opts.length < 2 && !(opts[0] === 'condition' || opts[0] === 'game' || opts[0] === 'date' || opts[0] === 'status' || opts[0] === 'number' || opts[0] === 'sealed' || opts[0] === 'ship_to' || opts[0] === 'grade' || opts[0] === 'company' || opts[0] === 'id')) return opts[0] ?? ''
  if (opts[0] === 'game' && !values.some(x => VALUES.game.has(key(x)))) return ''
  const v = values.filter(x => x !== '').slice(0, 30), share = (f: Field) => v.length ? v.filter(x => { const r = readValue(f, x); return !r.bad && !(f === 'company' && r.v === 'Other') && !(f === 'sealed' && !r.v) }).length / v.length : 0, o = opts[0]
  if (o === 'condition' && v.length && share('condition') < .5 && share('status') >= .5) return 'status'; if (o === 'status' && share('status') < .5 && share('condition') >= .5) return 'condition'; if (o === 'date' && dest === 'grading') return 'sent_on'
  if (o === 'notes' && opts.includes('grade')) return share('grade') >= .9 ? 'grade' : 'notes'   // “Nota” is a note or a grade
  if (o === 'sealed') return share('sealed') >= .5 ? 'sealed' : share('game') >= .5 && v.every(x => VALUES.game.has(key(x))) ? 'game' : dest === 'sealed' ? 'sealed' : share('variant') ? 'variant' : ''; if (o === 'ship_to' && dest === 'purchases') return 'ship'; if (o === 'grade' && v.length && share('grade') < .4 && share('company') >= .5) return 'company'
  if (o === 'company' && v.length && share('company') === 0 && share('grade') >= .5) return 'grade'; return o ?? ''
}
/** A row is a header when at least two cells name known fields and one of them identifies a card, a submission or an amount. */
export function isHeader(row: Cell[]): boolean { const t = row.filter(c => c !== ''), m = t.map(c => typeof c === 'string' && c.length < 40 ? meaning(c)[0] : undefined), hit = m.filter(Boolean); return hit.length >= 2 && hit.length >= t.length * .5 && hit.some(f => ['name', 'number', 'cert', 'id'].includes(f!)) && !t.some(c => typeof c !== 'string') }
/** Columns of a table without a header, judged by what is in them. */
function byContent(rows: Cell[][], width: number, dest: Dest): Field[] {
  const out: Field[] = Array(width).fill(''), used = new Set<string>(), col = (i: number) => rows.map(r => r[i] ?? '').filter(c => c !== ''), take = (f: Field, ok: (c: Cell) => boolean, min = .7) => { for (let i = 0; i < width; i++) { const v = col(i); if (!out[i] && !used.has(f) && v.length && v.filter(ok).length / v.length >= min) { out[i] = f; used.add(f) } } }, k = (m: Map<string, string>) => (c: Cell) => typeof c === 'string' && m.has(key(c))
  take('game', k(VALUES.game)); take('language', k(VALUES.language)); take('company', c => typeof c === 'string' && (RAW.has(key(c)) || COMPANIES.some(x => x !== 'Other' && key(c).split(' ')[0] === x.toLowerCase()))); take('condition', k(VALUES.condition)); take('status', k(VALUES.status)); take(dest === 'grading' ? 'sent_on' : 'date', c => !!readDate(c) && typeof c !== 'number'); take('variant', c => typeof c === 'string' && (VALUES.finish.has(key(c)) || VALUES.edition.has(key(c)))); take('number', c => typeof c === 'string' && NUMBER.exec(c)?.[1] === c); take('price', c => typeof c === 'string' && /€|eur/i.test(c) && !readValue('price', c).bad); take('set', c => typeof c === 'string' && !!setName(c)); take('name', c => typeof c === 'string' && /[a-z]{3}/i.test(c), .6); return out
}
const show = (c: Cell) => typeof c === 'object' ? c.date : String(c)

// ---------------------------------------------------------------- everything together
export function analyse(opened: Opened, dest: Dest, game: string, maps: Record<string, Table['map']> = {}): Pick<Session, 'tables' | 'recs' | 'groups' | 'notes'> {
  const tables: Table[] = [], recs: (Rec & { ctx?: Context })[] = [], notes = [...opened.notes]; let ctx: Context = { f: {}, bad: {}, n: 0 }, dates = false, carried = 0, free = 0, dated = false; const heads = opened.blocks.flatMap(b => b.grid?.slice(0, 3) ?? []).map(r => r.map(key).join('|')), maker: Maker1 = opened.format === 'Beckett packing slip' ? 'beckett' : heads.some(h => /average cost paid/.test(h) && /portfolio name/.test(h)) ? 'collectr' : '', tabled = opened.blocks.some(b => b.grid && !b.lines)
  const keep = () => ({ f: { ...ctx.f }, bad: { ...ctx.bad }, n: ctx.n }), add = (r: Rec) => { recs.push({ ...r, id: `r${recs.length + 1}`, ctx: ctx = ctx }) }
  /** Shipping or a date written below the cards belongs to them too. A new submission, game or language starts fresh. */
  const about = (c: Context) => { if (c.n === ctx.n && ['game', 'language', 'condition', 'company', 'set'].every(k => c.f[k] === ctx.f[k])) { Object.assign(ctx.f, c.f); Object.assign(ctx.bad, c.bad) } else ctx = c }
  const text = (b: Block) => {
    let cur: Rec | null = null; const flush = () => { if (cur) add(cur); cur = null }
    b.lines!.forEach((line, i) => {
      const l = line.trim(); if (!l) { flush(); return } const pair = /^([^:=\t]{1,34})[:=\t]\s*(.+)$/.exec(strip(l)), f = pair && meaning(pair[1])[0], at = `${b.where === 'Text' || /^Page/.test(b.where) ? b.where + ', line' : b.where} ${i + (b.first ?? 1)}`
      if (pair && f === 'name' && !split(l).slice(1).some(p => piece(p).f)) { flush(); cur = { id: '', from: at, raw: l, f: { name: pair[2].trim() }, bad: {}, warn: [], filled: [], group: '', act: '', target: '', sure: false }; return }
      if (cur && pair && f && !split(l).slice(1).length) { const g = pick(meaning(pair[1]), [pair[2]], dest) || f; merge(cur, g, readValue(g, pair[2])); cur.raw += '\n' + l; if (ambiguous(pair[2])) dates = true; return }
      flush(); const c = keep(); if (heading(l, c, dest)) { about(c); notes.push(`“${l.length > 90 ? l.slice(0, 90) + '…' : l}” was read as information about the cards near it.`); return }
      const { f: r, left } = readLine(l, dest); r.from = at; if (/^(PDF|Word)/.test(opened.format) && /^[^:]{2,40}:\s/.test(l) && !Object.keys(r.f).some(k => !['name', 'notes', 'set'].includes(k))) { notes.push(`“${l.length > 90 ? l.slice(0, 90) + '…' : l}” (${at}) was not used. No card information was found in it.`); return } if (tabled && !Object.keys(r.f).some(k => !['name', 'notes', 'set'].includes(k))) { notes.push(`“${l.length > 90 ? l.slice(0, 90) + '…' : l}” (${at}) was not used. It is text next to a table.`); return } if (left.length) { r.f.notes = [r.f.notes, ...left].filter(Boolean).join('. '); r.warn.push(`${left.map(x => `“${x}”`).join(', ')} could not be placed. It is kept in the notes.`) } if (split(l).some(ambiguous)) dates = true; add(r)
    }); flush()
  }
  const table = (b: Block, title: string) => {
    const g = b.grid!; let at = 0, part = 0
    while (at < g.length) {
      let h = -1; for (let i = at; i < g.length; i++) if (isHeader(g[i])) { h = i; break }
      const pre = g.slice(at, h < 0 ? g.length : h), list = (from: number, rows: Cell[][], head: Cell[] | null) => {
        const width = Math.max(...rows.map(r => r.length), head?.length ?? 0), id = `${b.where}#${++part}`, values = (i: number) => rows.map(r => r[i] ?? ''), map: Table['map'] = maps[id] ?? (head ? (() => { const used = new Set<string>(), order = [...Array(width).keys()].map(i => ({ i, opts: meaning(head[i] ?? ''), exact: WORDS.has(key(head[i] ?? '')) || WORDS.has(key(head[i] ?? '').replace(/#/g, '').trim()) })).sort((a, b) => +b.exact - +a.exact || a.i - b.i), out: Field[] = Array(width).fill(''); for (const { i, opts } of order) { let f = pick(opts, values(i), dest); if (f && used.has(f)) f = opts.find(x => !used.has(x)) ?? ''; if (f) { used.add(f); out[i] = f } } return out })() : byContent(rows, width, dest))
        if (maker === 'collectr' && head && !maps[id]) head.forEach((h, i) => { if (key(h) === 'watchlist') map[i] = 'ignore'; if (key(h) === 'date added') dated = true })
        tables.push({ id, where: title || b.where, head: Array.from({ length: width }, (_, i) => show(head?.[i] ?? '') || `Column ${i + 1}`), sample: Array.from({ length: width }, (_, i) => show(values(i).find(x => x !== '') ?? '')), map, guessed: !head }); let last: Record<string, string> = {}
        rows.forEach((row, n) => {
          const full = row.map((c, i) => [c, i] as const).filter(x => x[0] !== ''); if (!full.length) return; const raw = full.map(([c, i]) => `${head ? show(head[i] ?? '') + ': ' : ''}${show(c)}`).join(' | '), alone = full.length <= 2 && full.every(([, i]) => i <= 2), first = full[0][0]
          if (alone && head && typeof first === 'string' && !(map[full[0][1]] === 'name' && full.length === 1 && !/submission|batch|total|lote|env[ií]o/i.test(first))) { const l = full.map(([c]) => show(c)).join(': '), f = full.length === 2 ? pick(meaning(first), [full[1][0]], dest) : ''; if (f && (SUB.includes(f) || ORDER.includes(f))) { const x = readValue(f, full[1][0]); ctx = footer(ctx, f, x); notes.push(`“${l}” (${b.where} row ${from + n + 1}) was read as ${FIELD[f].toLowerCase()}.`); return } const c = keep(); if (full.length === 1 && heading(first, c, dest)) { about(c); notes.push(`“${first}” (${b.where} row ${from + n + 1}) was read as information about the cards below it.`); last = {}; return } }
          const r: Rec = { id: '', from: `${/^(Row|Line)$/.test(b.where) ? 'Row' : b.where + ', row'} ${from + n + 1}`, raw, table: id, f: {}, bad: {}, warn: [], filled: [], group: '', act: '', target: '', sure: false }, over: string[] = []
          for (const [c, i] of full) { const f = map[i]; if (f === 'ignore') continue; if (maker === 'collectr' && (f === 'price' || f === 'market' || f === 'personal') && !+show(c).replace(/,/g, '')) { if (f === 'price') free++; continue } if (!f) { over.push(`${head && show(head[i] ?? '') ? show(head[i]) : `Column ${i + 1}`}: ${show(c)}`); continue } if ((FIELDS[f].kind === 'date') && ambiguous(c)) dates = true; merge(r, f, readValue(f, c)) }
          if (over.length) { r.f.extra_notes = over.join('. ') }
          if (dest === 'grading' && map.includes('ref')) { if (r.f.ref) last = Object.fromEntries((['ref', 'company', 'sent_on'] as const).filter(k => r.f[k]).map(k => [k, r.f[k]])); else if (last.ref && r.f.name) { for (const [k, v] of Object.entries(last)) if (!r.f[k]) r.f[k] = v; carried++ } }
          add(r)
        })
      }
      if (h < 0) { if (part === 0) { const rows = pre.filter(r => r.some(c => c !== '')); if (rows.length) { const most = Math.max(...rows.map(r => r.filter(c => c !== '').length)); if (most < 2) text({ where: b.where, lines: pre.map(r => r.map(show).join(' ').trim()) }); else list(at, pre, null) } } else pre.forEach(r => lead(r, b.where)); break }
      pre.forEach(r => lead(r, b.where)); let end = h + 1; while (end < g.length && !isHeader(g[end])) end++
      // titles just above the next header belong to the next table
const size = (r: Cell[]) => r.filter(c => c !== '').length; let cut = end; if (end < g.length) { let gap = end - 1; while (gap > h && size(g[gap])) gap--; if (gap > h && g.slice(gap + 1, end).every(r => size(r) <= 2)) cut = gap; else while (cut > h + 1 && size(g[cut - 1]) === 1) cut-- }
      list(h + 1, g.slice(h + 1, cut), g[h]); at = cut; ctx = { ...keep(), n: ctx.n + 1 }; if (end < g.length) for (const k of SUB) delete ctx.f[k]
    }
  }
  const lead = (row: Cell[], where: string) => { const c = row.filter(x => x !== ''); if (!c.length) return; const n = keep(); for (let i = 0; i < c.length; i += 2) { const f = typeof c[i] === 'string' && c[i + 1] != null ? pick(meaning(c[i]), [c[i + 1]], dest) : ''; if (f) { const x = readValue(f, c[i + 1]), g = f === 'date' && dest === 'grading' ? 'sent_on' : f; n.f[g] = x.v; if (x.bad) n.bad[g] = x.bad; notes.push(`“${show(c[i])}: ${show(c[i + 1])}” (${where}) was read as ${FIELD[g].toLowerCase()}.`); continue } const l = c.slice(i).map(show).join(' '); notes.push(heading(l, n, dest) ? `“${l}” (${where}) was read as information about the cards below it.` : `“${l}” (${where}) was not used. It is above a table.`); break } ctx = n }
  const footer = (c: Context, f: string, x: Read): Context => { c.f[f] = x.v; if (x.bad) c.bad[f] = x.bad; return c }   // also counts for the cards already read above it
  for (const b of opened.blocks) {
    if (b.own) ctx = { f: {}, bad: {}, n: ctx.n + 1 }; if (b.title) { const c = keep(); if (heading(b.title, c, dest)) ctx = c }
    if (b.grid && (!b.lines || b.grid.some(isHeader) || (opened.format === 'CSV' && !b.grid.slice(0, 5).some(r => r.length < 2)))) table(b, b.where === 'Row' || b.where === 'Line' ? '' : b.where); else if (b.lines) text(b); else if (b.grid) table(b, b.where)
  }
  if (maker === 'collectr') { notes.unshift('This is a Collectr export. Card numbers and languages inside the names were moved to their own fields. English is used for Pokémon cards that match the English card list.'); if (free) notes.push(`${free} cards have a cost of 0 in Collectr, which means no cost was entered. They are imported with an unknown cost, not as free.`); if (dated) notes.push('The date each card was added to Collectr is used as the date you got it.'); notes.push('Collectr does not say the currency of its prices. They were read as euros.') }
  if (dates) notes.push('Dates such as 03/04/2026 were read as day, month, year.'); if (carried) notes.push(`${carried} ${carried === 1 ? 'row has' : 'rows have'} no submission reference. The one above was used.`)
  const groups: Group[] = []; for (const r of recs) { const c = r.ctx!; delete r.ctx; for (const k of ['game', 'language', 'condition', 'company', 'company_name', 'set'] as const) if (c.f[k] && !r.f[k] && !(k.startsWith('company') && (r.f.raw || r.f.company)) && !(k === 'condition' && r.f.grade)) { r.f[k] = c.f[k]; if (c.bad[k]) r.bad[k] = c.bad[k] } if (r.f.extra_notes) { r.f.notes = [r.f.notes, r.f.extra_notes].filter(Boolean).join('. '); delete r.f.extra_notes } finish(r, dest, game, maker); grouped(r, c, dest, groups) }
  for (const g of groups) gather(g, recs.filter(r => r.group === g.id)); const seen = new Map<string, Rec>(); for (const r of recs) if (r.f.cert) { const k = plain(r.f.cert), o = seen.get(k); if (o) r.warn.push(`The same certificate number is on ${o.from}.`); else seen.set(k, r) }
  return { tables, recs, groups, notes: [...new Set(notes)] }
}
/** Finds or makes the submission or order a record belongs to. */
function grouped(r: Rec, c: Context, dest: Dest, groups: Group[]) {
  if (dest !== 'grading' && dest !== 'purchases') return; const f = { ...Object.fromEntries((dest === 'grading' ? [...SUB, 'company', 'company_name', 'title'] : ORDER).filter(k => c.f[k]).map(k => [k, c.f[k]])), ...Object.fromEntries(Object.entries(r.f).filter(([, v]) => v)) }
  const k = dest === 'grading' ? (!f.company && !f.ref ? '' : [f.company, f.company_name, plain(f.ref ?? '') || [f.title, f.sent_on, f.tracking, c.f.company ? c.n : ''].join('/')].join('|')) : f.order ? 'o|' + plain(f.order) : ['d', f.date, plain(f.seller ?? ''), plain(f.source ?? '')].join('|'); if (!k) return
  let g = groups.find(g => g.f.key === k) as (Group & { seen?: boolean }) | undefined; if (!g) groups.push(g = { id: `g${groups.length + 1}`, kind: dest, f: { key: k }, bad: {}, warn: [], split: 'equal', own: {} }); for (const x of dest === 'grading' ? [...SUB, 'company', 'company_name', 'title'] : ORDER) if (c.f[x] && !g.f[x]) { g.f[x] = c.f[x]; if (c.bad[x]) g.bad[x] = c.bad[x] } if (f.company && !g.f.company) g.f.company = f.company; r.group = g.id
}
/** Reads what the rows say about their submission: one value, or an amount repeated, or a share per card. */
function gather(g: Group, recs: Rec[]) {
  const label = g.kind === 'grading' ? 'submission' : 'order', money = g.kind === 'grading' ? [...SHARED, 'total'] : ['ship'], plainOnes = g.kind === 'grading' ? ['ref', 'company', 'company_name', 'sent_on', 'level', 'status', 'tracking', 'back', 'returned_on'] : ['order', 'seller', 'source', 'date']
  for (const k of plainOnes) { const v = [...new Set(recs.map(r => r.f[k]).filter(Boolean))]; if (v.length && !g.f[k]) { g.f[k] = v[0]; const b = recs.find(r => r.f[k] === v[0] && r.bad[k]); if (b) g.bad[k] = b.bad[k] } if (v.length > 1) g.warn.push(`The rows give different values for ${FIELD[k as Field]?.toLowerCase() ?? k}: ${v.slice(0, 4).join(', ')}. The first was used.`) }
  for (const k of money) { const l = recs.filter(r => r.f[k]), v = [...new Set(l.map(r => r.f[k]))], bad = l.find(r => r.bad[k]); if (!l.length) continue; if (g.f[k]) { g.warn.push(`${FIELD[k as Field]} is given for the ${label} and also on its rows. The ${label} amount was used.`); continue } if (bad) { g.f[k] = bad.f[k]; g.bad[k] = bad.bad[k]; continue }
    if (v.length === 1) { g.f[k] = v[0]; if (l.length > 1) g.warn.push(`${FIELD[k as Field]} of ${v[0]} is on ${l.length} rows. It was read as one amount for the whole ${label}, not ${l.length} times.`) }
    else if (k === 'total') { g.f[k] = v[0]; g.warn.push('The rows give different totals. The first was used.') } else { const total = l.reduce((a, r) => a + (cents(r.f[k]) ?? 0), 0); g.f[k] = (total / 100).toFixed(2); if (g.kind === 'grading') { g.split = 'manual'; for (const r of recs) g.own[r.id] = { ...g.own[r.id], [k]: r.f[k] ?? '0.00' } } g.warn.push(`${FIELD[k as Field]} differs per row. The ${l.length} amounts were added up to ${g.f[k]}${g.kind === 'grading' ? ', and each card keeps its own' : ''}.`) } }
  for (const r of recs) for (const k of [...plainOnes, ...money]) if (k !== 'company' && k !== 'company_name') delete r.bad[k]
}
