// Accounting, worked out from the records that already exist. Nothing is copied: a sale, a purchase or an expense is entered once.
// Kept apart on purpose: commercial profit, VAT, cash and the market value of the collection.
import { share, HELD, percent, type Book, type Row } from './book'
import { fieldOp } from './catalogue'
import { CATEGORY, gameOf, GAME } from './labels'
import { purchaseNumber } from './purchases'
import { saleNumber } from './sales'
import { CASH_LIMIT, METHODS, dueOf, payState, paymentsOf } from './payments'
export type Op = { operation_type: string; payload: any }
export type Period = { from: string; to: string }
const sum = (l: number[]) => l.reduce((a, b) => a + b, 0), inside = (d: string, p: Period) => d >= p.from && d <= p.to

/** Worked out once for each state of the records. */
export function kept1<T>(f: (b: Book) => T) { let last: { b: Book; n: number; v: T } | undefined; return (b: Book): T => { if (last?.b !== b || last.n !== b.stamp) last = { b, n: b.stamp, v: f(b) }; return last.v } }
// ---------------------------------------------------------------- your business and its tax settings
export type Profile = { id: 'me'; name: string; trade_name: string; nif: string; address: string; postcode: string; city: string; province: string; country: string; email: string; phone: string; vat_rate: number; regime: 'unset' | 'general' | 'rebu' | 'mixed' | 'recargo'; rebu: boolean; rebu_wording: 'used' | 'collect'; confirmed_by: string; confirmed_on: string; series_f: string; series_s: string; series_r: string; series_d: string; first_f: number; first_s: number; first_r: number; first_d: number; accountant: string }
export const BLANK: Profile = { id: 'me', name: '', trade_name: '', nif: '', address: '', postcode: '', city: '', province: '', country: 'España', email: '', phone: '', vat_rate: 21, regime: 'unset', rebu: false, rebu_wording: 'used', confirmed_by: '', confirmed_on: '', series_f: 'F', series_s: 'FS', series_r: 'FR', series_d: 'DC', first_f: 1, first_s: 1, first_r: 1, first_d: 1, accountant: '' }
export const profileOf = (b: Book): Profile => ({ ...BLANK, ...(b.get('business_profile', 'me') as Profile | undefined) })
export const saveRow = (b: Book, table: string, id: string, v: Row): Op => b.get(table, id) ? fieldOp(b, table, id, v) : { operation_type: 'record.create', payload: { table, values: { id, ...v } } }
export const profileGaps = (p: Profile) => [!p.name && 'your full name', !p.nif && 'your NIF', !(p.address && p.postcode && p.city) && 'your address'].filter(x => !!x) as string[]
/** The check letter of a DNI, NIE or CIF. Foreign numbers cannot be checked, so this only ever warns. */
export function nifOk(t: string): boolean {
  const x = t.toUpperCase().replace(/[\s.-]/g, ''), d = /^([XYZ]?)(\d{7,8})([A-Z])$/.exec(x); if (d && d[1].length + d[2].length === 8) return 'TRWAGMYFPDXBNJZSQVHLCKE'[Number((({ X: '0', Y: '1', Z: '2' } as Record<string, string>)[d[1]] ?? '') + d[2]) % 23] === d[3]
  const c = /^([ABCDEFGHJNPQRSUVW])(\d{7})([0-9A-J])$/.exec(x); if (!c) return false; let s = 0; for (let i = 0; i < 7; i++) { let v = +c[2][i]; if (i % 2 === 0) { v *= 2; if (v > 9) v -= 9 } s += v } const k = (10 - s % 10) % 10; return c[3] === String(k) || c[3] === 'JABCDEFGHI'[k]
}

// ---------------------------------------------------------------- people and companies
export type Party = { id: string; kind: 'person' | 'company'; name: string; nif: string; address: string; postcode: string; city: string; country: string; email: string; phone: string; notes: string; deleted_at: string | null }
export const parties = (b: Book) => (b.all('parties') as Party[]).filter(p => !p.deleted_at).sort((x, y) => x.name.localeCompare(y.name))
export const addressOf = (p: { address: string; postcode: string; city: string; country?: string }) => [p.address, [p.postcode, p.city].filter(Boolean).join(' '), p.country && p.country !== 'España' ? p.country : ''].filter(Boolean).join(', ')

// ---------------------------------------------------------------- what is added to a record for the books
export type PayStatus = '' | 'paid' | 'pending' | 'partial'
export type Fin = { id: string; party_id: string | null; pay: PayStatus; paid_cents: number | null; paid_on: string | null; method: string | null; doc_no: string | null; tax: string; vat_cents: number | null; rate: number | null; deductible: '' | 'yes' | 'no'; lines: string | null; approx: string | null; note: string | null; rebu_by: string | null; rebu_on: string | null; reviewed_by: string | null; reviewed_on: string | null }
const NOTHING: Fin = { id: '', party_id: null, pay: '', paid_cents: null, paid_on: null, method: null, doc_no: null, tax: '', vat_cents: null, rate: null, deductible: '', lines: null, approx: null, note: null, rebu_by: null, rebu_on: null, reviewed_by: null, reviewed_on: null }
/** With payments of its own, a record takes its payment status and method from them. */
export const finOf = (b: Book, id: string): Fin => { const f = { ...NOTHING, id, ...(b.get('finance', id) as Fin | undefined) }, s = payState(b, id); return s ? { ...f, pay: s.pay, paid_cents: s.pay === 'partial' ? s.got : null, paid_on: s.on, method: s.method } : f }
export const finOp = (b: Book, id: string, v: Partial<Fin>) => saveRow(b, 'finance', id, v as Row)
export const partyOf = (b: Book, id: string) => { const p = finOf(b, id).party_id; return p ? b.get('parties', p) as Party | undefined : undefined }
/** [English, Spanish]. Empty means nobody has decided yet, and it is always shown as such. */
export const SALE_TAX: Record<string, [string, string]> = { '': ['Not decided', 'Sin determinar'], general: ['General VAT', 'Régimen general'], rebu: ['REBU, margin scheme', 'Régimen especial de bienes usados (REBU)'], recargo: ['Recargo de equivalencia', 'Recargo de equivalencia'], export: ['Export or EU business', 'Exportación o entrega intracomunitaria exenta'], exempt: ['Not subject or exempt', 'No sujeta o exenta'] }
export const BUY_TAX: Record<string, [string, string]> = { '': ['Not decided', 'Sin determinar'], private: ['Private person, no VAT', 'Adquisición a particular, sin IVA'], vat: ['Company, invoice with VAT', 'Empresa, factura con IVA'], rebu: ['Reseller, REBU invoice', 'Revendedor, factura REBU'], novat: ['Company, invoice without VAT', 'Empresa, factura sin IVA'], eu: ['Company in the EU', 'Adquisición intracomunitaria'], import: ['Import from outside the EU', 'Importación'] }
export const COST_TAX: Record<string, [string, string]> = { '': ['Not decided', 'Sin determinar'], vat: ['Invoice with VAT', 'Factura con IVA'], novat: ['Without VAT', 'Sin IVA'], reverse: ['Reverse charge (EU or abroad)', 'Inversión del sujeto pasivo'], import: ['Import', 'Importación'] }
export const PAY: Record<PayStatus, [string, string]> = { '': ['Not recorded', 'No consta'], paid: ['Paid', 'Pagado'], pending: ['Pending', 'Pendiente'], partial: ['Partly paid', 'Pagado parcialmente'] }

// ---------------------------------------------------------------- categories
/** [English, Spanish], in the order of the reports. */
export const CATS: Record<string, [string, string]> = { card_purchases: ['Card purchases', 'Compras de cartas'], grading_psa: ['PSA grading', 'Grading PSA'], grading_bgs: ['BGS grading', 'Grading BGS'], grading_cgc: ['CGC grading', 'Grading CGC'], grading_other: ['Other grading services', 'Otros servicios de grading'], grading_shipping: ['Grading shipping', 'Envíos de grading'], grading_insurance: ['Grading insurance', 'Seguros de grading'], shipping: ['Customer shipping', 'Envíos a clientes'], packaging: ['Packaging materials', 'Material de embalaje'], marketplace_fee: ['Marketplace commissions', 'Comisiones de plataformas'], payment_fee: ['Payment processing fees', 'Comisiones de medios de pago'], equipment: ['Equipment', 'Equipamiento'], software: ['Software and subscriptions', 'Software y suscripciones'], advertising: ['Advertising', 'Publicidad'], professional: ['Professional services', 'Servicios profesionales'], supplies: ['Supplies', 'Suministros y consumibles'], event: ['Event or table fee', 'Ferias y eventos'], travel: ['Travel', 'Desplazamientos'], insurance: ['Insurance', 'Seguros'], other: ['Other business expenses', 'Otros gastos de la actividad'] }
/** What the expense form offers. Cards are bought on the purchase form, and fees of a sale belong to that sale. */
export const PICK_CATS = Object.keys(CATS).filter(k => k !== 'card_purchases')
export const isGrading = (c: string) => c.startsWith('grading')
const gradingCat = (b: Book, e: Row) => { const part = e.grading_part; if (part === 'shipping') return 'grading_shipping'; if (part === 'insurance') return 'grading_insurance'; const c = e.submission_id ? b.get('grading_submissions', e.submission_id)?.company_code : e.item_id ? b.get('card_copies', e.item_id)?.grading_company_code : ''; return c === 'PSA' ? 'grading_psa' : c === 'BGS' ? 'grading_bgs' : c === 'CGC' ? 'grading_cgc' : 'grading_other' }

// ---------------------------------------------------------------- items
export const itemGame = (b: Book, id: string) => { const v = b.get('card_versions', b.get('card_copies', id)?.card_version_id); return GAME[gameOf(v ? b.get('cards', v.card_id) : b.get('sealed_products', b.get('sealed_units', id)?.sealed_product_id))] ?? 'Other game' }
export type Thing = { id: string; name: string; set: string; number: string; language: string; condition: string; graded: boolean; cert: string; game: string; card: boolean }
export function thing(b: Book, id: string): Thing { const c = b.get('card_copies', id), v = c && b.get('card_versions', c.card_version_id), x = v ? b.get('cards', v.card_id) : b.get('sealed_products', b.get('sealed_units', id)?.sealed_product_id); return { id, name: x?.name ?? 'Artículo', set: b.get('card_sets', x?.set_id)?.name ?? '', number: x?.collector_number ?? '', language: (v ?? x)?.language_code ?? '', condition: c?.grading_company_code ? `${c.grading_company_code === 'Other' ? c.grading_company_name || 'Otra' : c.grading_company_code} ${c.grade}` : c?.condition_code ?? '', graded: !!c?.grading_company_code, cert: c?.certificate_number ?? '', game: itemGame(b, id), card: !!c } }
const LANG: Record<string, string> = { en: 'inglés', es: 'español', ja: 'japonés', fr: 'francés', de: 'alemán', it: 'italiano', pt: 'portugués', ko: 'coreano', 'zh-hans': 'chino simplificado', 'zh-hant': 'chino tradicional' }
const COND: Record<string, string> = { MT: 'Mint', NM: 'Near Mint', EX: 'Excellent', GD: 'Good', LP: 'Light Played', PL: 'Played', PO: 'Poor' }
export const thingEs = (t: Thing) => [`${t.card ? 'Carta' : 'Producto precintado'} ${t.game === 'Other game' ? '' : t.game}`.trim() + `: ${t.name}`, t.number && `n.º ${t.number}`, t.set, LANG[t.language], t.graded ? `graduada ${t.condition}${t.cert ? `, certificado ${t.cert}` : ''}` : t.condition && `estado ${COND[t.condition] ?? t.condition}`].filter(Boolean).join(', ')

// ---------------------------------------------------------------- documents
export type DocKind = 'invoice' | 'receipt' | 'signed' | 'payment' | 'identity' | 'other'
export const DOCS: Record<DocKind, [string, string]> = { invoice: ['Invoice', 'Factura'], receipt: ['Receipt', 'Justificante'], signed: ['Signed acquisition document', 'Documento_de_compra_firmado'], payment: ['Proof of payment', 'Justificante_de_pago'], identity: ['Other evidence of the seller', 'Documentacion_del_vendedor'], other: ['Other document', 'Otro_documento'] }
export const docsOf = (b: Book, id: string) => b.by('receipts', 'transaction_id', id).filter(r => !r.deleted_at && !r.removed_at)
export const kindOf = (r: Row): DocKind => r.doc_kind ?? 'receipt'

// ---------------------------------------------------------------- references
const numbers = (rows: Row[], date: string, prefix: string) => { const y: Record<string, number> = {}, m = new Map<string, string>(); for (const r of rows) { const k = r[date].slice(0, 4); y[k] = (y[k] ?? 0) + 1; m.set(r.id, `${prefix}-${k}-${String(y[k]).padStart(4, '0')}`) } return m }
let kept: { b: Book; n: string; m: Map<string, string> } | null = null
/** A readable number that never changes, because records are never deleted. */
export function refOf(b: Book, id: string): string {
  if (b.get('purchases', id)) return purchaseNumber(b, id); if (b.get('sales', id)) return saleNumber(b, id)
  const n = [b.table('additional_expenses').size, b.table('other_income').size, b.table('transactions').size].join(); if (kept?.b !== b || kept.n !== n) { const t = b.all('transactions'), of = (k: string, p: string) => numbers(t.filter(x => x.kind === k), 'occurred_on', p); kept = { b, n, m: new Map([...numbers(b.all('additional_expenses'), 'incurred_on', 'G'), ...numbers(b.all('other_income'), 'received_on', 'I'), ...of('trade', 'T'), ...of('initial_stock', 'E'), ...of('correction', 'C'), ...of('opening', 'A'), ...of('write_off', 'B')]) } }
  return kept.m.get(id) ?? ''
}

// ---------------------------------------------------------------- VAT of one sold line
/** Whole cents. Prices include VAT. Under REBU only a positive margin is taxed, sale by sale, and grading or shipping do not raise the purchase price. */
export function vatOf(tax: string, rate: number, sell: number, buy: number) {
  if (tax === 'general') { const base = Math.round(sell * 100 / (100 + rate)); return { base, vat: sell - base, margin: 0 } }
  if (tax === 'rebu') { const margin = sell - buy, m = Math.max(0, margin), base = Math.round(m * 100 / (100 + rate)); return { base, vat: m - base, margin } }
  return { base: tax === 'export' || tax === 'exempt' ? sell : 0, vat: 0, margin: 0 }
}
export const lineTax = (b: Book, sale: string): Record<string, string> => { const t = finOf(b, sale).lines; return t ? JSON.parse(t) : {} }
/** What was paid to the seller for this copy, on that day: the price alone, with linked price corrections, without shipping or grading. */
export function paidToSeller(b: Book, item: string, day = '9999'): number { const i = b.get('inventory_items', item)!, l = b.by('transaction_lines', 'transaction_id', i.acquisition_transaction_id).find(x => x.item_id === item && x.direction === 'in'); return i.acquisition_price_cents + (l ? sum(b.by('transaction_corrections', 'corrected_line_id', l.id).filter(c => b.get('transactions', c.correction_transaction_id)!.occurred_on <= day).map(c => c.difference_cents)) : 0) }
/** Why a copy cannot simply be sold under REBU. Empty: the records are complete. It is never a legal decision. */
export function rebuGaps(b: Book, item: string): string[] {
  if (finOf(b, item).rebu_by) return []; const i = b.get('inventory_items', item)!, t = b.get('transactions', i.acquisition_transaction_id)!, f = finOf(b, t.id), out: string[] = []
  if (t.kind !== 'purchase') return [t.kind === 'initial_stock' ? 'It was already yours before the books began' : t.kind === 'trade' ? 'It came from a trade' : 'It came out of a sealed product']; if (!i.cost_is_known) out.push('Its cost is unknown')
  if (f.tax === 'private') { if (!partyOf(b, t.id)?.nif) out.push('The seller has no NIF or ID'); if (!docsOf(b, t.id).some(d => kindOf(d) === 'signed')) out.push('The signed acquisition document is missing') } else if (f.tax !== 'rebu') out.push(f.tax ? 'It was not bought from a private person or under REBU' : 'The purchase has no tax treatment yet'); return out
}

// ---------------------------------------------------------------- sales, with corrections and reversals on their own day
export type SaleLine = { item: string; price: number; discount: number; sell: number; buy: number; tax: string; rate: number; base: number; vat: number; margin: number; cost: number; known: boolean; costs: number; profit: number }
export type SaleEvent = { id: string; sale: string; ref: string; date: string; kind: 'sale' | 'correction' | 'reversal'; lines: SaleLine[]; discount: number; gross: number; charged: number; fees: number; pay: number; shipping: number; other: number; net: number; cost: number; known: boolean; profit: number; place: string; reason: string }
export const saleEvents = kept1((b: Book): SaleEvent[] => {
  const out: SaleEvent[] = [], std = profileOf(b).vat_rate
  for (const s of b.all('sales')) {
    const id = s.transaction_id as string, t = b.get('transactions', id)!, f = finOf(b, id), tax = lineTax(b, id), rate = f.rate ?? std, rows = b.by('transaction_lines', 'transaction_id', id).slice().sort((x, y) => x.line_number - y.line_number), amt = rows.map(l => l.amount_cents as number), part = share(s.shipping_charged_cents, amt), place = b.get('channels', t.channel_id)?.name ?? '', pay = sum(b.by('transaction_expenses', 'transaction_id', id).filter(x => x.category_code === 'payment_fee').map(x => x.amount_cents)), other = (s.other_expenses_cents ?? 0) - pay, fees = s.fees_cents - (s.other_expenses_cents ?? 0), ref = saleNumber(b, id)
    const costOf = (tx: string, item: string) => sum(b.by('ledger_entries', 'transaction_id', tx).filter(l => l.item_id === item && l.account === 'cost_of_sales').map(l => l.amount_cents)), line = (l: Row, price: number, sell: number, cost: number, costs: number, day: string): SaleLine => { const buy = paidToSeller(b, l.item_id, day), x = tax[l.item_id] ?? f.tax, v = vatOf(x, rate, sell, buy), known = b.get('inventory_items', l.item_id)!.cost_is_known !== false; return { item: l.item_id, price, discount: l.discount_cents ?? 0, sell, buy, tax: x, rate, ...v, cost, known, costs, profit: sell - costs - cost } }
    const first = rows.map((l, n) => line(l, amt[n], amt[n] + part[n], costOf(id, l.item_id), l.allocated_costs_cents ?? 0, t.occurred_on)), known = first.every(l => l.known), gross = sum(amt), net = gross + s.shipping_charged_cents - s.shipping_paid_cents - s.fees_cents, cost = sum(first.map(l => l.cost))
    out.push({ id, sale: id, ref, date: t.occurred_on, kind: 'sale', lines: first, discount: sum(first.map(l => l.discount)), gross, charged: s.shipping_charged_cents, fees, pay, shipping: s.shipping_paid_cents, other, net, cost, known, profit: net - cost, place, reason: '' })
    const now = first.map(l => ({ ...l }))
    for (const c of b.by('transaction_corrections', 'original_transaction_id', id)) {
      const day = b.get('transactions', c.correction_transaction_id)!.occurred_on, base = { id: c.correction_transaction_id, sale: id, ref: refOf(b, c.correction_transaction_id), date: day, place, reason: c.reason as string }
      if (c.correction_type === 'amount') { const n = rows.findIndex(l => l.id === c.corrected_line_id), was = now[n], next = line(rows[n], was.price + c.difference_cents, was.sell + c.difference_cents, was.cost, was.costs, t.occurred_on), d = c.difference_cents; now[n] = next; out.push({ ...base, kind: 'correction', lines: [{ ...next, price: d, discount: 0, sell: d, buy: 0, base: next.base - was.base, vat: next.vat - was.vat, margin: next.margin - was.margin, cost: 0, costs: 0, profit: d }], discount: 0, gross: d, charged: 0, fees: 0, pay: 0, shipping: 0, other: 0, net: d, cost: 0, known, profit: d }) }
      else { const l = now.map(x => ({ ...x, price: -x.price, discount: -x.discount, sell: -x.sell, buy: -x.buy, base: -x.base, vat: -x.vat, margin: -x.margin, cost: costOf(c.correction_transaction_id, x.item), costs: -x.costs })), g = sum(l.map(x => x.price)), n = g - s.shipping_charged_cents + s.shipping_paid_cents + s.fees_cents, k = sum(l.map(x => x.cost)); out.push({ ...base, kind: 'reversal', lines: l.map(x => ({ ...x, profit: x.sell - x.costs - x.cost })), discount: sum(l.map(x => x.discount)), gross: g, charged: -s.shipping_charged_cents, fees: -fees, pay: -pay, shipping: -s.shipping_paid_cents, other: -other, net: n, cost: k, known, profit: n - k }) }
    }
  }
  return out.sort((x, y) => x.date < y.date ? -1 : x.date > y.date ? 1 : 0)
})

// ---------------------------------------------------------------- purchases
export type BuyEvent = { id: string; buy: string; ref: string; date: string; kind: 'purchase' | 'correction' | 'reversal'; items: { item: string; price: number; cost: number }[]; goods: number; extra: number; total: number; tax: string; vat: number; place: string; reason: string }
export const buyEvents = kept1((b: Book): BuyEvent[] => {
  const out: BuyEvent[] = []
  for (const p of b.all('purchases')) {
    const id = p.transaction_id as string, t = b.get('transactions', id)!, f = finOf(b, id), rows = b.by('transaction_lines', 'transaction_id', id).slice().sort((x, y) => x.line_number - y.line_number), extra = p.shipping_cents + p.fees_cents, place = b.get('channels', t.channel_id)?.name ?? '', items = rows.map(l => ({ item: l.item_id as string, price: l.amount_cents as number, cost: l.item_cost_cents as number }))
    out.push({ id, buy: id, ref: purchaseNumber(b, id), date: t.occurred_on, kind: 'purchase', items, goods: p.items_cents, extra, total: p.items_cents + extra, tax: f.tax, vat: f.vat_cents ?? 0, place, reason: '' }); let fixed = 0
    for (const c of b.by('transaction_corrections', 'original_transaction_id', id)) { const day = b.get('transactions', c.correction_transaction_id)!.occurred_on, base = { id: c.correction_transaction_id as string, buy: id, ref: refOf(b, c.correction_transaction_id), date: day, tax: f.tax, place, reason: c.reason as string }; if (c.correction_type === 'amount') { const d = c.difference_cents as number, l = rows.find(x => x.id === c.corrected_line_id)!; fixed += d; out.push({ ...base, kind: 'correction', items: [{ item: l.item_id, price: d, cost: d }], goods: d, extra: 0, total: d, vat: 0 }) } else out.push({ ...base, kind: 'reversal', items: items.map(x => ({ item: x.item, price: -x.price, cost: -x.cost })), goods: -(p.items_cents + fixed), extra: -extra, total: -(p.items_cents + fixed + extra), vat: -(f.vat_cents ?? 0) }) }
  }
  return out.sort((x, y) => x.date < y.date ? -1 : x.date > y.date ? 1 : 0)
})

// ---------------------------------------------------------------- expenses, one line for each, also those inside a sale
export type Cost = { id: string; ref: string; date: string; cat: string; what: string; cents: number; supplier: string; from: 'expense' | 'sale'; open: string; item: string | null; capital: boolean; tax: string; vat: number; deductible: '' | 'yes' | 'no'; docs: number; place: string; part: string | null; submission: string | null }
export const costEvents = kept1((b: Book): Cost[] => {
  const out: Cost[] = []
  for (const e of b.all('additional_expenses')) { const o = e.corrects_expense_id ?? e.id, src = b.get('additional_expenses', o)!, f = finOf(b, o), back = !!e.corrects_expense_id && !!src, cat = e.grading_part || e.category_code === 'grading' ? gradingCat(b, e) : CATS[e.category_code] ? e.category_code : 'other'; out.push({ id: e.id, ref: refOf(b, e.id), date: e.incurred_on, cat, what: e.description || CATEGORY[e.category_code] || '', cents: e.amount_cents, supplier: partyOf(b, o)?.name ?? (e.submission_id ? b.get('grading_submissions', e.submission_id)?.company_name || b.get('grading_submissions', e.submission_id)?.company_code : '') ?? '', from: 'expense', open: e.id, item: e.item_id, capital: e.treatment === 'item_cost', tax: f.tax, vat: back ? -(f.vat_cents ?? 0) : f.vat_cents ?? 0, deductible: f.deductible, docs: docsOf(b, o).length, place: '', part: e.grading_part ?? null, submission: e.submission_id ?? null }) }
  const add = (s: SaleEvent, cat: string, cents: number, what: string, n: string) => { if (cents) out.push({ id: s.id + n, ref: s.ref, date: s.date, cat, what, cents, supplier: cat === 'marketplace_fee' ? s.place : '', from: 'sale', open: s.sale, item: null, capital: false, tax: '', vat: 0, deductible: '', docs: docsOf(b, s.sale).length, place: s.place, part: null, submission: null }) }
  for (const s of saleEvents(b)) { const no = saleNumber(b, s.sale), sign = s.kind === 'reversal' ? -1 : 1; if (s.kind === 'correction') continue; add(s, 'marketplace_fee', s.fees, `Commission, sale ${no}`, '-f'); add(s, 'shipping', s.shipping, `Shipping, sale ${no}`, '-s'); for (const [n, x] of b.by('transaction_expenses', 'transaction_id', s.sale).entries()) add(s, CATS[x.category_code] && x.category_code !== 'grading' ? x.category_code : 'other', sign * x.amount_cents, `${CATEGORY[x.category_code] ?? 'Expense'}, sale ${no}`, '-x' + n) }
  return out.sort((x, y) => x.date < y.date ? -1 : x.date > y.date ? 1 : 0)
})

// ---------------------------------------------------------------- other income
export type Income = { id: string; received_on: string; description: string; amount_cents: number; created_at: string; cancelled_on: string | null; cancel_reason: string | null }
export type IncomeEvent = { id: string; income: string; ref: string; date: string; what: string; cents: number; tax: string; rate: number; base: number; vat: number; kind: 'income' | 'reversal' }
export const incomeEvents = kept1((b: Book): IncomeEvent[] => (b.all('other_income') as Income[]).flatMap(i => { const f = finOf(b, i.id), rate = f.rate ?? profileOf(b).vat_rate, v = vatOf(f.tax, rate, i.amount_cents, 0), one = { id: i.id, income: i.id, ref: refOf(b, i.id), date: i.received_on, what: i.description, cents: i.amount_cents, tax: f.tax, rate, base: v.base, vat: v.vat, kind: 'income' as const }; return [one, ...(i.cancelled_on ? [{ ...one, date: i.cancelled_on, cents: -one.cents, base: -one.base, vat: -one.vat, what: `${one.what}. ${i.cancel_reason ?? ''}`, kind: 'reversal' as const }] : [])] }))

// ---------------------------------------------------------------- money that really moved, and money still to come or to pay
export type Due = { id: string; ref: string; date: string; who: string; cents: number; way: 'in' | 'out' }
export const cash = kept1((b: Book) => {
  const moves: { date: string; cents: number; kind: string; id: string }[] = [], due: Due[] = [], groups = new Map<string, { date: string; cents: number; kind: string }[]>(), put = (id: string, date: string, cents: number, kind: string) => { const l = groups.get(id); const x = { date, cents, kind }; l ? l.push(x) : groups.set(id, [x]) }; let unsure = 0
  for (const l of b.all('ledger_entries')) if (l.account === 'cash') { const id: string = l.transaction_id ? b.get('transaction_corrections', l.transaction_id)?.original_transaction_id ?? l.transaction_id : b.get('additional_expenses', l.expense_id)?.corrects_expense_id ?? l.expense_id; put(id, l.posted_on, l.amount_cents, l.origin_kind) }
  for (const i of incomeEvents(b)) put(i.income, i.date, i.cents, 'income')
  for (const [id, l] of groups) {
    const rows = paymentsOf(b, id)
    if (rows.length) {   // each payment on its own day. Cards are not money, and fees or shipping are paid out of the sale
      const s = b.get('sales', id), kind = l[0].kind, day = b.get('transactions', id)!.occurred_on as string, extra = s ? s.shipping_paid_cents + s.fees_cents : b.get('trades', id)?.extra_costs_cents ?? 0, back = b.reversalOf(id), on = back && b.get('transactions', back.correction_transaction_id)!.occurred_on as string
      const put = (date: string, cents: number) => { if (cents) moves.push({ date, cents, kind, id }); if (cents && on) moves.push({ date: on, cents: -cents, kind, id }) }
      for (const x of rows) if (x.status === 'received' && x.method !== 'trade') put(x.paid_on!, x.way === 'in' ? x.cents : -x.cents); put(day, -extra)
      const left = back ? 0 : payState(b, id)!.left, way = dueOf(b, id).way; if (left) due.push({ id, ref: refOf(b, id), date: day, who: partyOf(b, id)?.name ?? b.get('transactions', id)?.counterparty ?? b.get('channels', b.get('transactions', id)?.channel_id)?.name ?? '', cents: Math.abs(left), way: left > 0 ? way : way === 'in' ? 'out' : 'in' }); continue
    }
    const f = finOf(b, id), all = sum(l.map(x => x.cents)); if (!f.pay && all) unsure++; if (f.pay === 'pending' || f.pay === 'partial') { const got = f.pay === 'partial' ? Math.sign(l[0].cents) * Math.min(Math.abs(f.paid_cents ?? 0), Math.abs(all)) : 0; if (got) moves.push({ date: f.paid_on ?? l[0].date, cents: got, kind: l[0].kind, id }); if (all - got) due.push({ id, ref: refOf(b, id), date: l[0].date, who: partyOf(b, id)?.name ?? b.get('transactions', id)?.counterparty ?? b.get('channels', b.get('transactions', id)?.channel_id)?.name ?? '', cents: Math.abs(all - got), way: all - got > 0 ? 'in' : 'out' }) } else l.forEach((x, n) => moves.push({ ...x, id, date: n === 0 && f.paid_on ? f.paid_on : x.date })) }
  return { moves, due: due.sort((x, y) => x.date < y.date ? -1 : 1), unsure }
})

// ---------------------------------------------------------------- figures of a period
/** Worked out once for each period and state of the records: the reports ask for the same periods many times. */
export function figures(b: Book, p: Period) { const m = periods(b), k = p.from + p.to; let f = m.get(k); if (!f) m.set(k, f = measure(b, p)); return f }
const periods = kept1(() => new Map<string, ReturnType<typeof measure>>())
/** What you hold does not depend on the period. */
const held = kept1((b: Book) => { let stock = 0, stockCost = 0, gain = 0, noValue = 0, noCost = 0; for (const i of b.all('inventory_items')) if (HELD.includes(i.status)) { const v = b.value(i.id)?.eur_cents; if (v == null) noValue++; else stock += v; if (i.cost_is_known) { stockCost += i.total_cost_cents; if (v != null) gain += v - i.total_cost_cents } else noCost++ } return { stock, stockCost, gain, noValue, noCost } })
function measure(b: Book, p: Period) {
  const s = saleEvents(b).filter(x => inside(x.date, p)), buys = buyEvents(b).filter(x => inside(x.date, p)), costs = costEvents(b).filter(x => inside(x.date, p)), inc = incomeEvents(b).filter(x => inside(x.date, p)), c = cash(b), moves = c.moves.filter(x => inside(x.date, p))
  let cogsLater = 0, tradeGain = 0, lost = 0; const unknown = s.flatMap(x => x.lines).filter(l => !l.known)
  for (const l of b.all('ledger_entries')) if (inside(l.posted_on, p)) { if (l.account === 'cost_of_sales' && l.transaction_id && !b.get('sales', l.transaction_id) && b.get('sales', b.get('transaction_corrections', l.transaction_id)?.original_transaction_id ?? '') === undefined && b.get('inventory_items', l.item_id)?.cost_is_known !== false) cogsLater += l.amount_cents; if (l.account === 'trade_gain') tradeGain -= l.amount_cents; if (l.account === 'write_off') lost += l.amount_cents }
  const revenue = sum(s.map(x => x.gross)), charged = sum(s.map(x => x.charged)), other = sum(inc.map(x => x.cents)), byCat = new Map<string, number>(); for (const x of costs) byCat.set(x.cat, (byCat.get(x.cat) ?? 0) + x.cents)
  const cat = (f: (k: string) => boolean) => sum([...byCat].filter(([k]) => f(k)).map(x => x[1])), realised = sum(s.flatMap(x => x.lines).filter(l => l.known).map(l => l.profit)) - cogsLater + tradeGain, soldCost = sum(s.flatMap(x => x.lines).filter(l => l.known).map(l => l.cost)) + cogsLater, general = sum(costs.filter(x => x.from === 'expense' && !x.capital).map(x => x.cents)), spent = sum(buys.map(x => x.total)), opex = sum(costs.map(x => x.cents))
  const { stock, stockCost, gain, noValue, noCost } = held(b)
  return { income: revenue + charged + other, revenue, charged, other, opex, purchases: spent, sales: s.filter(x => x.kind === 'sale').length - s.filter(x => x.kind === 'reversal').length, realised, soldCost, roi: percent(realised, soldCost), general, lost, estimated: realised + other - general - lost, unknownLines: unknown.filter(l => l.sell > 0).length, unknownSales: sum(unknown.map(l => l.sell - l.costs)), fees: byCat.get('marketplace_fee') ?? 0, payFees: byCat.get('payment_fee') ?? 0, shipping: byCat.get('shipping') ?? 0, grading: cat(isGrading), byCat, cashIn: sum(moves.filter(x => x.cents > 0).map(x => x.cents)), cashOut: -sum(moves.filter(x => x.cents < 0).map(x => x.cents)), toReceive: sum(c.due.filter(x => x.way === 'in').map(x => x.cents)), toPay: sum(c.due.filter(x => x.way === 'out').map(x => x.cents)), unsure: c.unsure, stock, stockCost, gain, noValue, noCost, moves, events: s, buys, costs, inc, due: c.due }
}
export type Figures = ReturnType<typeof figures>
/** VAT by treatment. Purchases and expenses only count as deductible when you or your accountant said so. */
export function vat(b: Book, p: Period) {
  const out = new Map<string, { n: number; total: number; base: number; vat: number; margin: number }>(), add = (k: string, x: { total: number; base: number; vat: number; margin: number }) => { const o = out.get(k) ?? { n: 0, total: 0, base: 0, vat: 0, margin: 0 }; out.set(k, { n: o.n + 1, total: o.total + x.total, base: o.base + x.base, vat: o.vat + x.vat, margin: o.margin + x.margin }) }
  for (const s of saleEvents(b)) if (inside(s.date, p)) for (const l of s.lines) add(l.tax, { total: l.sell, base: l.base, vat: l.vat, margin: l.margin }); for (const i of incomeEvents(b)) if (inside(i.date, p)) add(i.tax, { total: i.cents, base: i.base, vat: i.vat, margin: 0 })
  const paid = { yes: 0, no: 0, unsure: 0 }, take = (v: number, d: string) => { if (v) paid[d === 'yes' ? 'yes' : d === 'no' ? 'no' : 'unsure'] += v }; for (const e of costEvents(b)) if (inside(e.date, p)) take(e.vat, e.deductible); for (const e of buyEvents(b)) if (inside(e.date, p)) take(e.vat, finOf(b, e.buy).deductible); return { out, paid, charged: sum([...out.values()].map(x => x.vat)) }
}

// ---------------------------------------------------------------- what is missing
export type Issue = { open: string; ref: string; date: string; en: string; es: string; level: 'document' | 'tax' | 'data' }
export function issues(b: Book, p: Period): Issue[] {
  const out: Issue[] = [], add = (open: string, ref: string, date: string, level: Issue['level'], en: string, es: string) => { out.push({ open, ref, date, level, en, es }) }, prof = profileOf(b)
  for (const x of b.all('purchases')) { const id = x.transaction_id as string, t = b.get('transactions', id)!; if (!inside(t.occurred_on, p) || b.reversalOf(id)) continue; const r = 'tx-' + id, n = purchaseNumber(b, id), f = finOf(b, id), who = partyOf(b, id), d = docsOf(b, id), o = (l: Issue['level'], en: string, es: string) => add(r, n, t.occurred_on, l, en, es)
    if (!f.tax) o('tax', 'No tax treatment', 'Sin tratamiento fiscal'); if (!who) o('data', 'No seller details', 'Sin datos del vendedor'); else if (!who.nif) o('data', 'The seller has no NIF or ID', 'Vendedor sin NIF'); if (!f.pay) o('data', 'No payment status', 'Estado de pago no registrado')
    if (f.tax === 'private') { if (!b.by('acquisition_docs', 'transaction_id', id).some(a => !a.voided_at)) o('document', 'No acquisition document', 'Sin documento de compra'); else if (!d.some(a => kindOf(a) === 'signed')) o('document', 'The signed copy is missing', 'Falta la copia firmada del documento de compra') } else if (!d.some(a => kindOf(a) === 'invoice')) o('document', d.length ? 'No supplier invoice, only other documents' : 'No document attached', d.length ? 'Sin factura del proveedor, solo otros justificantes' : 'Sin justificante') }
  for (const e of b.all('additional_expenses')) { if (!inside(e.incurred_on, p) || e.corrects_expense_id || b.by('additional_expenses', 'corrects_expense_id', e.id).length) continue; const r = 'tx-' + e.id, n = refOf(b, e.id), f = finOf(b, e.id), d = docsOf(b, e.id), o = (l: Issue['level'], en: string, es: string) => add(r, n, e.incurred_on, l, en, es); if (!d.length) o('document', 'No document attached', 'Sin justificante'); else if (f.tax === 'vat' && !d.some(a => kindOf(a) === 'invoice')) o('document', 'VAT without an invoice', 'IVA soportado sin factura'); if (!f.tax) o('tax', 'No tax treatment', 'Sin tratamiento fiscal'); if (!f.deductible) o('tax', 'Not decided if deductible', 'Deducibilidad sin determinar'); if (!partyOf(b, e.id) && !e.submission_id) o('data', 'No supplier', 'Sin proveedor') }
  for (const s of saleEvents(b)) { if (s.kind !== 'sale' || !inside(s.date, p) || b.reversalOf(s.sale)) continue; const r = 'tx-' + s.sale, f = finOf(b, s.sale), o = (l: Issue['level'], en: string, es: string) => add(r, s.ref, s.date, l, en, es); if (s.lines.some(l => !l.tax)) o('tax', 'No tax treatment', 'Sin tratamiento fiscal'); for (const l of s.lines) { if (!l.known) o('data', `Unknown cost: ${thing(b, l.item).name}`, `Coste de adquisición desconocido: ${thing(b, l.item).name}`); if (l.tax === 'rebu') { const g = rebuGaps(b, l.item); if (g.length) o('tax', `REBU without complete records: ${thing(b, l.item).name}`, `REBU con documentación incompleta: ${thing(b, l.item).name}`) } } if (!validInvoice(b, s.sale)) o('document', 'No invoice issued', 'Sin factura emitida'); if (!f.pay) o('data', 'No payment status', 'Estado de cobro no registrado') }
  for (const t of b.all('transactions')) { if (!['sale', 'purchase', 'trade'].includes(t.kind) || !inside(t.occurred_on, p) || b.reversalOf(t.id)) continue; const rows = paymentsOf(b, t.id), s = payState(b, t.id), r = 'tx-' + t.id, n = refOf(b, t.id), by = rows.length ? rows.map(x => x.method) : [finOf(b, t.id).method ?? b.get('purchases', t.id)?.payment_method]
    if (by.includes('cash') && dueOf(b, t.id).cents >= CASH_LIMIT) add(r, n, t.occurred_on, 'tax', 'Cash in an operation of €1,000 or more. Check the legal limit', 'Cobro o pago en efectivo en una operación de 1.000 € o más: revisar la limitación legal'); if (s && s.left < 0) add(r, n, t.occurred_on, 'data', 'The payments add up to more than the amount', 'Los cobros o pagos superan el importe de la operación')
    if (t.kind === 'sale' && by.includes('trade')) add(r, n, t.occurred_on, 'tax', 'Paid with cards: your accountant reviews the value and the tax treatment', 'Cobro en especie (permuta): valoración y tratamiento fiscal pendientes de revisión por el asesor') }
  for (const i of b.all('other_income') as Income[]) if (inside(i.received_on, p) && !i.cancelled_on) { if (!finOf(b, i.id).tax) add('income-' + i.id, refOf(b, i.id), i.received_on, 'tax', 'No tax treatment', 'Sin tratamiento fiscal'); if (!docsOf(b, i.id).length && !validInvoice(b, i.id)) add('income-' + i.id, refOf(b, i.id), i.received_on, 'document', 'No document attached', 'Sin justificante') }
  for (const t of b.all('transactions')) if (t.kind === 'trade' && inside(t.occurred_on, p) && !b.reversalOf(t.id)) add('tx-' + t.id, refOf(b, t.id), t.occurred_on, 'tax', 'Trade: your accountant decides how it is taxed', 'Permuta: pendiente de valoración fiscal por el asesor')
  const open = b.all('inventory_items').filter(i => i.status !== 'voided' && b.get('transactions', i.acquisition_transaction_id)?.kind === 'initial_stock' && inside(i.acquired_on, p) && !finOf(b, i.id).reviewed_by).length; if (open) add('opening-stock', 'E', p.to, 'tax', `${open} cards from before the books, not reviewed`, `${open} artículos de existencias iniciales sin revisar por el asesor`)
  if (profileGaps(prof).length) add('tax-settings', '', p.to, 'data', `Business details: ${profileGaps(prof).join(', ')}`, 'Datos fiscales del titular incompletos'); if (!prof.confirmed_by) add('tax-settings', '', p.to, 'tax', 'Tax settings not confirmed by your accountant', 'Configuración fiscal no confirmada por el asesor'); return out.sort((x, y) => x.date < y.date ? -1 : x.date > y.date ? 1 : 0)
}

// ---------------------------------------------------------------- invoices
export type InvoiceLine = { text: string; qty: number; gross: number; discount: number; tax: string; rate: number; base: number; vat: number }
export type Invoice = { id: string; type: 'ordinary' | 'simplified' | 'rectifying'; mode: '' | 'cancel' | 'replace'; series: string; year: number; seq: number; number: string; issued_on: string; operated_on: string; record_id: string; record_ref: string; seller: string; customer: string; lines: string; total_cents: number; base_cents: number; vat_cents: number; rebu_cents: number; wording: string; method: string | null; pay: PayStatus; rectifies_id: string | null; replaces_id: string | null; reason: string | null; notes: string | null; created_at: string; previous_hash: string; hash: string }
export const invoices = (b: Book) => (b.all('invoices') as Invoice[]).slice().sort((x, y) => x.issued_on < y.issued_on ? 1 : x.issued_on > y.issued_on ? -1 : x.created_at < y.created_at ? 1 : -1)
export const correctedBy = (b: Book, id: string) => (b.all('invoices') as Invoice[]).find(x => x.rectifies_id === id || x.replaces_id === id)
/** The invoice that counts for a record: not cancelled, not replaced. */
export const validInvoice = (b: Book, record: string) => (b.by('invoices', 'record_id', record) as Invoice[]).find(x => x.mode !== 'cancel' && !correctedBy(b, x.id))
export function nextNumber(b: Book, table: 'invoices' | 'acquisition_docs', series: string, year: number, first: number) { const l = b.all(table).filter(x => x.series === series && x.year === year), seq = l.length ? Math.max(...l.map(x => x.seq)) + 1 : Math.max(1, first), last = l.reduce((a, x) => x.issued_on > a ? x.issued_on : a, ''); return { seq, number: `${series}-${year}-${String(seq).padStart(4, '0')}`, last } }
/** The day from which programs that issue invoices must follow VERI*FACTU. Looked up on 16 December 2026. */
export const VERIFACTU = '2028-10-06'
export const REBU_WORDS = { used: 'Régimen especial de los bienes usados', collect: 'Régimen especial de las antigüedades y objetos de colección' }
/** Lines of an invoice from a sale, as it stands now: with price corrections, and shipping as its own line. */
export function linesFor(b: Book, record: string): InvoiceLine[] {
  const done = (l: Omit<InvoiceLine, 'base' | 'vat'>): InvoiceLine => { const v = l.tax === 'general' ? vatOf('general', l.rate, l.gross, 0) : { base: l.gross, vat: 0 }; return { ...l, base: v.base, vat: v.vat } }, i = b.get('other_income', record) as Income | undefined
  if (i) { const f = finOf(b, record); return [done({ text: i.description, qty: 1, gross: i.amount_cents, discount: 0, tax: f.tax, rate: f.rate ?? profileOf(b).vat_rate })] }
  const s = saleEvents(b).filter(x => x.sale === record), first = s.find(x => x.kind === 'sale'); if (!first) return []; const plus = new Map<string, number>(); for (const x of s) if (x.kind === 'correction') for (const l of x.lines) plus.set(l.item, (plus.get(l.item) ?? 0) + l.price)
  const rows = first.lines.map(l => ({ text: thingEs(thing(b, l.item)), qty: 1, gross: l.price + (plus.get(l.item) ?? 0), discount: l.discount, tax: l.tax, rate: l.rate })), ship = new Map<string, { c: number; r: number }>(); for (const l of first.lines) { const part = l.sell - l.price; if (part) ship.set(l.tax, { c: (ship.get(l.tax)?.c ?? 0) + part, r: l.rate }) }
  const same = new Map<string, (typeof rows)[0]>(); for (const r of rows) { const k = [r.text, r.gross, r.discount, r.tax].join('|'), o = same.get(k); o ? (o.qty++, o.gross += r.gross, o.discount += r.discount) : same.set(k, { ...r }) }
  return [...[...same.values()], ...[...ship].map(([tax, x]) => ({ text: 'Gastos de envío', qty: 1, gross: x.c, discount: 0, tax, rate: x.r }))].map(done)
}
export function totalsOf(l: InvoiceLine[]) { const g = new Map<number, number>(); for (const x of l) if (x.tax === 'general') g.set(x.rate, (g.get(x.rate) ?? 0) + x.gross); const groups = [...g].map(([rate, gross]) => { const s = Math.sign(gross) || 1, v = vatOf('general', rate, Math.abs(gross), 0); return { rate, base: s * v.base, vat: s * v.vat } }), rebu = sum(l.filter(x => x.tax === 'rebu').map(x => x.gross)), rest = sum(l.filter(x => !['general', 'rebu'].includes(x.tax)).map(x => x.gross)); return { groups, base: sum(groups.map(x => x.base)) + rest, vat: sum(groups.map(x => x.vat)), rebu, rest, total: sum(l.map(x => x.gross)) } }

// ---------------------------------------------------------------- history of one record
export type Trace = { at: string; label: string; details: string[] }
const NAMES: Record<string, string> = { pay: 'Payment status', paid_cents: 'Amount paid', paid_on: 'Paid on', tax: 'Tax treatment', vat_cents: 'VAT', deductible: 'Deductible', party_id: 'Person or company', doc_no: 'Invoice number', method: 'Payment method', lines: 'Tax of each card', reviewed_by: 'Reviewed by', removed_at: 'Document removed', rate: 'VAT rate', rebu_by: 'REBU confirmed by', accepted_reason: 'Checked', status: 'Payment', voided_at: 'Payment removed', void_reason: 'Reason', approx: 'Approximate date', note: 'Note', regime: 'Regime', rebu: 'REBU', name: 'Name', nif: 'NIF' }
/** Every saved change that touches a record, oldest first. The list of changes is only ever added to. */
export const trace = (log: (Op & { created_at: string; label: string })[], id: string): Trace[] => { const payIds = new Set(log.filter(o => o.payload?.table === 'payments' && o.payload.values?.transaction_id === id).map(o => o.payload.values.id)); return log.filter(o => { const p = o.payload, v = p.values ?? {}; return p.id === id || p.key === id || v.id === id || v.transaction_id === id || (o.operation_type === 'record.edit' && p.table === 'payments' && payIds.has(p.key)) || v.record_id === id || p.original_transaction_id === id || p.corrects_expense_id === id }).map(o => ({ at: o.created_at, label: o.label, details: o.operation_type === 'record.edit' ? Object.entries(o.payload.changes).filter(([k]) => NAMES[k]).map(([k, v]) => `${NAMES[k]}: ${show(k, o.payload.base?.[k])} → ${show(k, v)}`) : o.payload.table === 'payments' ? [`${METHODS[o.payload.values.method]?.[0]}: ${show('x_cents', o.payload.values.cents)}, ${o.payload.values.status}`] : [] })) }
const show = (k: string, v: unknown) => v == null || v === '' ? 'empty' : /_cents$/.test(k) ? `€${(Number(v) / 100).toFixed(2)}` : k === 'party_id' || k === 'lines' ? 'changed' : String(v)
