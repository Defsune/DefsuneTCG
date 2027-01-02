// The financial rules on this device. They mirror the database functions exactly (tests/parity.test.mjs compares both),
// so a sale made offline shows the same figures the cloud will confirm later. Everything is whole cents.
export type Row = Record<string, any>
export type Op = { operation_type: string; payload: any; operation_id?: string; created_at?: string }
const KEYS: Record<string, string> = { purchases: 'transaction_id', sales: 'transaction_id', trades: 'transaction_id', card_copies: 'item_id', sealed_units: 'item_id', item_exits: 'item_id', counted_units: 'item_id', transaction_corrections: 'correction_transaction_id', settings: 'key', rarities: 'code' }
export const keyOf = (table: string) => KEYS[table] ?? 'id'
export const HELD = ['in_stock', 'at_grading', 'reserved']
/** The separate grading costs of a card. Each one is stored as its own expense record. */
export const PARTS = ['fee', 'extra', 'shipping', 'insurance', 'other'] as const
export const PART: Record<string, string> = { fee: 'Grading fee', extra: 'Individual grading expense', shipping: 'Grading shipping', insurance: 'Grading insurance', other: 'Shared grading expense' }
export const STAGES = ['preparing', 'sent', 'received', 'grading', 'completed', 'shipped_back', 'returned']
const DIGITS: Record<string, number> = { EUR: 2, USD: 2, GBP: 2, JPY: 0 }
const stop = (code: string): never => { throw new Error(code) }
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0)

/** Exact rounding, half away from zero, the way the database rounds. */
const divide = (a: bigint, b: bigint) => { if (b < 0n) { a = -a; b = -b } const s = a < 0n ? -1n : 1n; return s * ((2n * a * s + b) / (2n * b)) }
export function toCents(minor: number | null | undefined, currency = 'EUR', rate: number | string = 1) {
  if (minor == null) return null
  const [whole, part = ''] = String(rate).split('.')
  return Number(divide(BigInt(minor) * BigInt(whole + part) * 100n, 10n ** BigInt(DIGITS[currency] + part.length)))
}
export const percent = (part: number, whole: number) => whole ? Number(divide(BigInt(part) * 10000n, BigInt(whole))) / 100 : null
/** Splits an amount by weight without losing a cent. */
export function share(total: number, weights: number[]): number[] {
  const all = sum(weights), w = all ? weights : weights.map(() => 1), s = BigInt(all || weights.length)
  const base = w.map(v => Number(BigInt(total) * BigInt(v) / s)); let left = total - sum(base)
  w.map((v, i) => [v, i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).forEach(([, i]) => { if (left > 0) { base[i]++; left-- } })
  return base
}

export class Book {
  tables = new Map<string, Map<string, Row>>()
  private index = new Map<string, Map<string, Row[]>>()
  private undo: (() => void)[] | null = null
  private entry = 0
  /** Goes up with every change, so worked-out lists can be kept until then. */
  stamp = 0
  table(t: string) { let m = this.tables.get(t); if (!m) this.tables.set(t, m = new Map()); return m }
  all(t: string): Row[] { return [...this.table(t).values()] }
  get(t: string, key: string): Row | undefined { return this.table(t).get(String(key)) }
  /** Rows of a table grouped by one column, kept until that table changes. */
  by(t: string, column: string, value: string): Row[] {
    const k = t + '.' + column; let m = this.index.get(k)
    if (!m) { m = new Map(); for (const r of this.table(t).values()) { const v = String(r[column]); const l = m.get(v); l ? l.push(r) : m.set(v, [r]) } this.index.set(k, m) }
    return m.get(String(value)) ?? []
  }
  put(t: string, row: Row) { this.write(t, String(row[keyOf(t)]), row) }
  private write(t: string, key: string, row: Row | undefined) {
    this.stamp++; const m = this.table(t), before = m.get(key); this.undo?.push(() => { const now = m.get(key); this.stamp++; before ? m.set(key, before) : m.delete(key); this.keep(t, now, before) })
    row ? m.set(key, row) : m.delete(key); this.keep(t, before, row)
  }
  /** Brings each index of a table up to date for one changed record. Lists are replaced, never changed, because someone may be going through them. */
  private keep(t: string, was: Row | undefined, now: Row | undefined) {
    for (const [k, m] of this.index) { if (!k.startsWith(t + '.')) continue; const c = k.slice(t.length + 1); if (c.startsWith('@')) { this.index.delete(k); continue } const a = was && String(was[c]), b = now && String(now[c])
      if (was && now && a !== b) { this.index.delete(k); continue }   // it moves to another list, in the order of the table
      if (was && now) m.set(a!, (m.get(a!) ?? []).map(r => r === was ? now : r)); else if (now) m.set(b!, [...m.get(b!) ?? [], now]); else if (was) m.set(a!, (m.get(a!) ?? []).filter(r => r !== was)) }
  }
  private add(t: string, row: Row) { if (this.get(t, row[keyOf(t)])) stop('DUPLICATE_RECORD'); this.put(t, row) }
  private change(t: string, key: string, values: Row) { const r = this.get(t, key); if (!r) return stop('RECORD_NOT_FOUND'); this.put(t, { ...r, ...values, ...('version' in r ? { version: r.version + 1 } : {}) }) }
  private post(transaction_id: string | null, expense_id: string | null, item_id: string | null, origin_kind: string, account: string, amount_cents: number, posted_on: string) {
    if (amount_cents) this.put('ledger_entries', { id: `local-${++this.entry}`, transaction_id, expense_id, item_id, origin_kind, account, amount_cents, posted_on })
  }

  /** Applies one change completely, or not at all. */
  apply(op: Op): { status: 'applied' | 'rejected'; error_code?: string } {
    this.undo = []
    try {
      const p = op.payload
      switch (op.operation_type) {
        case 'transaction.record': this.transaction(p); break
        case 'transaction.correct': this.correct(p); break
        case 'counted.out': this.countedOut(p); break
        case 'notice.mark': for (const id of p.keys as string[]) { const o = this.get('notice_marks', id) ?? { id, read_at: null, gone_at: null }; this.put('notice_marks', p.how === 'read' ? { ...o, read_at: o.read_at ?? p.at } : p.how === 'unread' ? { ...o, read_at: null } : p.how === 'back' ? { ...o, gone_at: null } : { ...o, read_at: o.read_at ?? p.at, gone_at: p.at }) } break
        case 'expense.record': this.expense(p); break
        case 'lot.save': this.lot(p); break
        case 'prices.record': this.prices(p); break
        case 'cost.record': this.costRecord(p); break
        case 'cost.undo': this.costUndo(p); break
        case 'record.create': this.create(p); break
        case 'record.edit': this.edit(p); break
        case 'grading.save': this.submission(p); break
        case 'grading.status': this.stage(p); break
        case 'grading.return': this.returned(p); break
        case 'grading.costs': this.gradingCosts(p); break
        case 'grading.delete': this.dropSubmission(p); break
        case 'import.undo': this.undoImport(p); break
        default: stop('UNKNOWN_OPERATION')
      }
      return { status: 'applied' }
    } catch (e) { for (const f of this.undo.reverse()) f(); return { status: 'rejected', error_code: (e as Error).message } } finally { this.undo = null }
  }

  private transaction(p: any) {
    const k: string = p.kind, d: string = p.occurred_on, cur = p.currency_code ?? 'EUR', rate = p.eur_per_unit ?? 1
    const ins: any[] = p.items_in ?? [], outs: any[] = p.items_out ?? [], c = (m: any) => toCents(m, cur, rate)!, t = p.id
    if (!['purchase', 'sale', 'trade', 'initial_stock', 'opening', 'write_off'].includes(k)) stop('UNKNOWN_TRANSACTION_KIND')
    if ((['purchase', 'initial_stock'].includes(k) && (!ins.length || outs.length)) || (['sale', 'write_off'].includes(k) && (!outs.length || ins.length)) || (k === 'trade' && (!ins.length || !outs.length)) || (k === 'opening' && outs.length !== 1)) stop('WRONG_ITEMS_FOR_KIND')
    this.add('transactions', { id: t, kind: k, occurred_on: d, channel_id: p.channel_id ?? null, counterparty: p.counterparty ?? null, currency_code: cur, eur_per_unit: rate, notes: p.notes ?? null })
    let shipMe = 0, shipBuyer = 0, fees = 0, other = 0
    for (const x of p.shipping ?? []) { const v = c(x.amount_minor); this.add('shipping_costs', { id: x.id, transaction_id: t, paid_by: x.paid_by, carrier: x.carrier ?? null, tracking_number: x.tracking_number ?? null, original_amount_minor: x.amount_minor, amount_cents: v }); x.paid_by === 'me' ? shipMe += v : shipBuyer += v }
    if (shipBuyer > 0 && k !== 'sale') stop('BUYER_SHIPPING_ONLY_ON_SALES')
    for (const x of p.fees ?? []) { const v = c(x.amount_minor); this.add('platform_fees', { id: x.id, transaction_id: t, fee_type: x.fee_type, rate_percent: x.rate_percent ?? null, original_amount_minor: x.amount_minor, amount_cents: v }); fees += v }
    for (const x of p.expenses ?? []) { const v = c(x.amount_minor); this.add('transaction_expenses', { id: x.id, transaction_id: t, category_code: x.category_code, description: x.description ?? null, original_amount_minor: x.amount_minor, amount_cents: v }); other += v }
    if (['initial_stock', 'opening', 'write_off'].includes(k) && shipMe + fees + other > 0) stop('COSTS_NOT_ALLOWED_FOR_KIND')
    const paid = c(p.cash_paid_minor ?? 0), received = c(p.cash_received_minor ?? 0)
    if (k !== 'trade' && paid + received > 0) stop('CASH_ONLY_ON_TRADES')
    const extra = shipMe + fees + other
    // items leaving
    const out = outs.map(x => c(x.amount_minor ?? 0)), none = out.map(() => 0), sale = k === 'sale'
    const sFees = sale ? share(fees, out) : none, sShip = sale ? share(shipMe, out) : none, sBuyer = sale ? share(shipBuyer, out) : none, sOther = sale ? share(other, out) : none
    let n = 0, totalOut = 0
    outs.forEach((x, i) => {
      n++; const it = this.get('inventory_items', x.item_id) ?? stop('ITEM_NOT_FOUND'), cost = it.total_cost_cents
      if (this.get('item_exits', it.id) || it.status === 'voided') stop('ITEM_ALREADY_LEFT')
      if (this.grading(it.id)) stop('ITEM_AT_GRADING')
      if (d < it.acquired_on) stop('DATE_BEFORE_ACQUISITION')
      if (k === 'opening' && it.item_kind !== 'sealed') stop('ONLY_SEALED_CAN_BE_OPENED')
      if (x.list_price_minor != null && x.list_price_minor - (x.discount_minor ?? 0) !== (x.amount_minor ?? 0)) stop('DISCOUNT_MISMATCH')
      this.add('transaction_lines', { id: x.line_id, transaction_id: t, line_number: n, direction: 'out', item_id: it.id, original_amount_minor: x.amount_minor ?? 0, amount_cents: out[i], allocated_costs_cents: sFees[i] + sShip[i] + sOther[i], item_cost_cents: cost, list_price_cents: toCents(x.list_price_minor, cur, rate), discount_cents: c(x.discount_minor ?? 0), market_value_cents: x.market_value_cents ?? null })
      this.add('item_exits', { item_id: it.id, transaction_line_id: x.line_id })
      this.change('inventory_items', it.id, { status: sale ? 'sold' : k === 'trade' ? 'traded' : k === 'opening' ? 'opened' : 'lost', for_sale: false })
      totalOut += cost; this.post(t, null, it.id, k, 'inventory', -cost, d)
      if (sale) {
        this.post(t, null, it.id, k, 'cost_of_sales', cost, d); this.post(t, null, it.id, k, 'sales_revenue', -out[i], d); this.post(t, null, it.id, k, 'shipping_charged', -sBuyer[i], d)
        this.post(t, null, it.id, k, 'platform_fees', sFees[i], d); this.post(t, null, it.id, k, 'shipping_paid', sShip[i], d); this.post(t, null, it.id, k, 'sale_expenses', sOther[i], d)
      } else if (k === 'write_off') this.post(t, null, it.id, k, 'write_off', cost, d)
    })
    // items arriving
    const amt = ins.map(x => c(x.amount_minor ?? 0)); let gain = 0
    if (ins.length) {
      let costs = amt, extras = amt.map(() => 0)
      if (k === 'purchase' && ins.some(x => x.extra_minor != null)) { extras = ins.map(x => c(x.extra_minor ?? 0)); if (extras.some(v => v < 0) || sum(extras) !== extra) stop('SHARES_DO_NOT_MATCH') }   // shared by hand or equally
      else if (k === 'purchase' || k === 'initial_stock') extras = share(extra, amt)
      else { let pool = totalOut + paid + extra - received; if (pool < 0) { gain = -pool; pool = 0 } costs = share(pool, amt) }
      ins.forEach((x, i) => {
        n++; const total = costs[i] + extras[i]; if (x.list_price_minor != null && x.list_price_minor - (x.discount_minor ?? 0) !== (x.amount_minor ?? 0)) stop('DISCOUNT_MISMATCH')
        this.add('inventory_items', { id: x.item_id, item_kind: x.item_kind, status: 'in_stock', location_id: x.location_id ?? null, acquired_on: d, acquisition_transaction_id: t, acquisition_channel_id: p.channel_id ?? null, acquisition_price_cents: costs[i], acquisition_extra_cents: extras[i], later_cost_cents: 0, total_cost_cents: total, cost_is_known: x.cost_is_known ?? true, for_sale: false, asking_price_cents: null, notes: x.notes ?? null, version: 1 })
        if (x.item_kind === 'card') this.add('card_copies', { item_id: x.item_id, card_version_id: x.card_version_id, condition_code: x.condition_code ?? null, grading_company_code: x.grading_company_code ?? null, grade: x.grade ?? null, grade_label: x.grade_label ?? null, certificate_number: x.certificate_number ?? null, version: 1 })
        else this.add('sealed_units', { item_id: x.item_id, sealed_product_id: x.sealed_product_id, seal_condition: x.seal_condition ?? 'sealed', version: 1 })
        if (x.item_kind === 'counted') { if (!this.get('sealed_products', x.sealed_product_id)?.counted) stop('RECORD_NOT_FOUND'); if (!Number.isInteger(x.units) || x.units < 1) stop('UNITS_NEEDED'); this.add('counted_units', { item_id: x.item_id, product_id: x.sealed_product_id, units: x.units, units_in: x.units, part_of: null, merged: false, origin_currency: x.origin_currency ?? null, origin_unit_minor: x.origin_unit_minor ?? null, origin_rate: x.origin_rate ?? null, rate_note: x.rate_note ?? null }) }
        this.add('transaction_lines', { id: x.line_id, transaction_id: t, line_number: n, direction: 'in', item_id: x.item_id, original_amount_minor: x.amount_minor ?? 0, amount_cents: amt[i], allocated_costs_cents: extras[i], item_cost_cents: total, list_price_cents: toCents(x.list_price_minor, cur, rate), discount_cents: c(x.discount_minor ?? 0), market_value_cents: x.market_value_cents ?? null })
        this.post(t, null, x.item_id, k, 'inventory', total, d)
      })
    } else if (k === 'opening') this.post(t, null, outs[0].item_id, k, 'write_off', totalOut, d)
    const items = sum(amt), sold = sum(out)
    if (k === 'purchase') { this.add('purchases', { transaction_id: t, order_reference: p.order_reference ?? null, items_cents: items, shipping_cents: shipMe, fees_cents: fees + other, other_expenses_cents: other, ...(p.payment_method ? { payment_method: p.payment_method } : {}), ...(p.purchase_type ? { purchase_type: p.purchase_type } : {}), ...(p.cost_split ? { cost_split: p.cost_split } : {}), ...(p.bulk_split ? { bulk_split: p.bulk_split } : {}), ...(ins.some(x => x.discount_minor) ? { discount_cents: sum(ins.map(x => c(x.discount_minor ?? 0))) } : {}) }); this.post(t, null, null, k, 'cash', -(items + extra), d) }
    else if (k === 'initial_stock') this.post(t, null, null, k, 'initial_stock', -items, d)
    else if (sale) { this.add('sales', { transaction_id: t, order_reference: p.order_reference ?? null, items_cents: sold, shipping_charged_cents: shipBuyer, shipping_paid_cents: shipMe, fees_cents: fees + other, other_expenses_cents: other, net_revenue_cents: sold + shipBuyer - extra }); this.post(t, null, null, k, 'cash', sold + shipBuyer - extra, d) }
    else if (k === 'trade') {
      if (paid && received) stop('CASH_BOTH_WAYS')
      this.add('trades', { transaction_id: t, given_value_cents: sold, received_value_cents: items, cash_paid_cents: paid, cash_received_cents: received, extra_costs_cents: extra, immediate_gain_cents: gain })
      this.post(t, null, null, k, 'cash', received - paid - extra, d); this.post(t, null, null, k, 'trade_gain', -gain, d)
    }
  }

  // ------------------------------------------------------------ stock kept by quantity
  /** Units leave the oldest batch first, each with its exact share of what the batch cost. They leave as one ordinary sale or write-off. */
  private countedOut(p: any) {
    const { product_id, units, amount_minor, line_id, ...tx } = p; if (!Number.isInteger(units) || units < 1) stop('UNITS_NEEDED'); if (!['sale', 'write_off'].includes(tx.kind)) stop('WRONG_ITEMS_FOR_KIND'); if (!this.get('sealed_products', product_id)?.counted) stop('RECORD_NOT_FOUND')
    const there = this.by('counted_units', 'product_id', product_id).filter(u => !u.part_of && u.units > 0).map(u => ({ u, i: this.get('inventory_items', u.item_id)! })).filter(x => x.i.status === 'in_stock' && x.i.acquired_on <= tx.occurred_on).sort((x, y) => x.i.acquired_on < y.i.acquired_on ? -1 : x.i.acquired_on > y.i.acquired_on ? 1 : 0)
    if (sum(there.map(x => x.u.units)) < units) stop('NOT_ENOUGH_UNITS'); const take: { from: string; n: number }[] = []; let left = units; for (const x of there) { const n = Math.min(left, x.u.units); if (n) take.push({ from: x.u.item_id, n }); left -= n }
    const price = share(amount_minor ?? 0, take.map(x => x.n)), parts = take.map((x, k) => this.split(x.from, x.n, `${line_id}-${k + 1}`, tx.occurred_on))
    this.transaction({ ...tx, items_out: parts.map((item_id, k) => ({ item_id, line_id: k ? `${line_id}-l${k + 1}` : line_id, amount_minor: price[k] })) })
  }
  private split(from: string, n: number, id: string, d: string): string {
    const it = this.get('inventory_items', from)!, u = this.get('counted_units', from)!, cut = (c: number) => n === u.units ? c : Number(divide(BigInt(c) * BigInt(n), BigInt(u.units))), price = cut(it.acquisition_price_cents), extra = cut(it.acquisition_extra_cents), later = cut(it.later_cost_cents), total = price + extra + later
    this.change('inventory_items', from, { acquisition_price_cents: it.acquisition_price_cents - price, acquisition_extra_cents: it.acquisition_extra_cents - extra, later_cost_cents: it.later_cost_cents - later, total_cost_cents: it.total_cost_cents - total }); this.put('counted_units', { ...u, units: u.units - n })
    this.add('inventory_items', { ...it, id, acquisition_price_cents: price, acquisition_extra_cents: extra, later_cost_cents: later, total_cost_cents: total, version: 1 }); this.add('sealed_units', { ...this.get('sealed_units', from)!, item_id: id, version: 1 }); this.add('counted_units', { ...u, item_id: id, units: n, units_in: n, part_of: from })
    this.post(null, null, from, 'counted', 'inventory', -total, d); this.post(null, null, id, 'counted', 'inventory', total, d); return id
  }
  /** A sale that was undone: its units go back to their batch, with their cost. The old part stays only as history. */
  private merge(id: string, d: string) {
    const u = this.get('counted_units', id)!, it = this.get('inventory_items', id)!, to = this.get('inventory_items', u.part_of)!, b = this.get('counted_units', u.part_of)!, k = ['acquisition_price_cents', 'acquisition_extra_cents', 'later_cost_cents', 'total_cost_cents']
    this.change('inventory_items', to.id, Object.fromEntries(k.map(x => [x, to[x] + it[x]]))); this.put('counted_units', { ...b, units: b.units + u.units }); this.put('counted_units', { ...u, merged: true }); this.change('inventory_items', id, { status: 'voided' })
    this.post(null, null, id, 'counted', 'inventory', -it.total_cost_cents, d); this.post(null, null, to.id, 'counted', 'inventory', it.total_cost_cents, d)
  }
  /** Parts of a batch that really left: sold, lost or damaged. */
  private gone(batch: string) { return this.by('counted_units', 'part_of', batch).some(u => !u.merged) }

  reversalOf(id: string) { return this.by('transaction_corrections', 'original_transaction_id', id).find(c => c.correction_type === 'reversal') }
  correctionsOfLine(id: string) { return sum(this.by('transaction_corrections', 'corrected_line_id', id).map(c => c.difference_cents)) }
  private correct(p: any) {
    const t = p.id, d = p.occurred_on, o = this.get('transactions', p.original_transaction_id) ?? stop('TRANSACTION_NOT_FOUND')
    if (o.kind === 'correction') stop('CANNOT_CORRECT_A_CORRECTION')
    if (this.reversalOf(o.id)) stop('ALREADY_REVERSED')
    if (!p.reason) stop('REASON_NEEDED')
    this.add('transactions', { id: t, kind: 'correction', occurred_on: d, channel_id: o.channel_id, counterparty: o.counterparty, currency_code: 'EUR', eur_per_unit: 1, notes: p.notes ?? null })
    const note = { correction_transaction_id: t, kind: 'correction', original_transaction_id: o.id, reason: p.reason }
    if (p.correction_type === 'amount') {
      const ln = this.get('transaction_lines', p.corrected_line_id), diff: number = p.difference_cents
      if (!ln || ln.transaction_id !== o.id) return stop('LINE_NOT_FOUND')
      if (!diff) stop('NO_DIFFERENCE'); if (o.kind === 'purchase' && this.gone(ln.item_id)) stop('UNITS_ALREADY_LEFT')
      const before = this.correctionsOfLine(ln.id); this.add('transaction_corrections', { ...note, correction_type: 'amount', corrected_line_id: ln.id, difference_cents: diff })
      if (o.kind === 'purchase') {
        const exit = this.get('item_exits', ln.item_id), kind = exit && this.get('transactions', this.get('transaction_lines', exit.transaction_line_id)!.transaction_id)!.kind
        if (kind && kind !== 'sale') stop('REVERSE_LATER_TRANSACTION_FIRST')
        const it = this.get('inventory_items', ln.item_id)!; if (it.total_cost_cents + diff < 0) stop('AMOUNT_BELOW_ZERO')
        this.change('inventory_items', it.id, { later_cost_cents: it.later_cost_cents + diff, total_cost_cents: it.total_cost_cents + diff })
        kind ? this.post(t, null, it.id, 'sale', 'cost_of_sales', diff, d) : this.post(t, null, it.id, 'purchase', 'inventory', diff, d)
        this.post(t, null, null, 'purchase', 'cash', -diff, d)
      } else if (o.kind === 'sale') {
        if (ln.amount_cents + diff + before < 0) stop('AMOUNT_BELOW_ZERO')
        this.post(t, null, ln.item_id, 'sale', 'sales_revenue', -diff, d); this.post(t, null, null, 'sale', 'cash', diff, d)
      } else stop('USE_REVERSAL_FOR_THIS_KIND')
    } else if (p.correction_type === 'reversal') {
      const lines = this.by('transaction_lines', 'transaction_id', o.id), amounts = this.by('transaction_corrections', 'original_transaction_id', o.id).filter(c => c.correction_type === 'amount').map(c => c.correction_transaction_id)
      this.add('transaction_corrections', { ...note, correction_type: 'reversal', corrected_line_id: null, difference_cents: null })
      if (lines.some(l => l.direction === 'in' && this.get('item_exits', l.item_id))) stop('REVERSE_LATER_TRANSACTION_FIRST')
      if (lines.some(l => l.direction === 'in' && this.gone(l.item_id))) stop('UNITS_ALREADY_LEFT')
      if (lines.some(l => l.direction === 'in' && this.grading(l.item_id))) stop('ITEM_AT_GRADING')
      const groups = new Map<string, Row>()
      for (const id of [o.id, ...amounts]) for (const l of this.by('ledger_entries', 'transaction_id', id)) { const k = [l.item_id, l.origin_kind, l.account].join(), g = groups.get(k); g ? g.s += l.amount_cents : groups.set(k, { ...l, s: l.amount_cents }) }
      for (const g of groups.values()) this.post(t, null, g.item_id, g.origin_kind, g.account, -g.s, d)
      const left = (item: string, account: string) => sum(this.by('ledger_entries', 'item_id', item).filter(l => l.account === account).map(l => l.amount_cents))
      for (const ln of lines) {
        const moved = left(ln.item_id, 'cost_of_sales'); this.post(t, null, ln.item_id, o.kind, 'cost_of_sales', -moved, d); this.post(t, null, ln.item_id, o.kind, 'inventory', moved, d)
        if (ln.direction === 'out') { this.write('item_exits', ln.item_id, undefined); this.change('inventory_items', ln.item_id, { status: 'in_stock' }); if (this.get('counted_units', ln.item_id)?.part_of) this.merge(ln.item_id, d) }
        else { if (left(ln.item_id, 'inventory') !== 0) stop('CORRECT_ITEM_EXPENSES_FIRST'); this.change('inventory_items', ln.item_id, { status: 'voided', for_sale: false }) }
      }
    } else stop('UNKNOWN_CORRECTION_TYPE')
  }
  private expense(p: any) {
    let cur = p.currency_code ?? 'EUR', rate = p.eur_per_unit ?? 1, m = p.amount_minor, c = toCents(m, cur, rate)!, tr = p.treatment, item = p.item_id ?? null, cat = p.category_code; const d = p.incurred_on
    if ('corrects_expense_id' in p) {
      const o = this.get('additional_expenses', p.corrects_expense_id) ?? stop('EXPENSE_NOT_FOUND'); if (o.corrects_expense_id) stop('CANNOT_CORRECT_A_CORRECTION'); if (o.grading_part) stop('CHANGE_IN_GRADING')
      if (this.by('additional_expenses', 'corrects_expense_id', o.id).length) stop('ALREADY_REVERSED'); if (!p.reason) stop('REASON_NEEDED')
      cur = o.currency_code; rate = o.eur_per_unit; m = -o.original_amount_minor; c = -o.amount_cents; tr = o.treatment; item = o.item_id; cat = o.category_code
    } else if (!(c > 0)) stop('AMOUNT_NEEDED')
    if ((tr === 'item_cost') !== !!item) stop('ITEM_NEEDED')
    if (item) { const it = this.get('inventory_items', item); if (!it || it.status === 'voided') stop('ITEM_NOT_FOUND'); if (this.get('item_exits', item)) stop('ITEM_ALREADY_LEFT') }
    this.add('additional_expenses', { id: p.id, category_code: cat, description: p.description ?? null, incurred_on: d, treatment: tr, item_id: item, channel_id: p.channel_id ?? null, currency_code: cur, eur_per_unit: rate, original_amount_minor: m, amount_cents: c, corrects_expense_id: p.corrects_expense_id ?? null, correction_reason: p.reason ?? null })
    if (tr === 'item_cost') { const it = this.get('inventory_items', item)!; this.change('inventory_items', item, { later_cost_cents: it.later_cost_cents + c, total_cost_cents: it.total_cost_cents + c }); this.post(null, p.id, item, 'expense', 'inventory', c, d) }
    else this.post(null, p.id, null, 'expense', 'general_expense', c, d)
    this.post(null, p.id, null, 'expense', 'cash', -c, d)
  }
  // ------------------------------------------------------------ market prices
  /** Many Cardmarket figures at once, one row for each card. They are only added: an earlier price, a cost or a sale never changes. */
  private prices(p: any) {
    if (!Array.isArray(p.rows) || !p.at) stop('AMOUNT_NEEDED')
    p.rows.forEach((r: any[], n: number) => { const [card_version_id, product_id, low, trend, avg, avg1, avg7, avg30, foil, updated_at, via, note] = r; if (!this.get('card_versions', card_version_id) || !updated_at) stop('RECORD_NOT_FOUND'); this.add('research_prices', { id: `${p.id}-${n}`, card_version_id, source: 'cardmarket', product_id, currency_code: 'EUR', low, trend, avg, avg1, avg7, avg30, foil: !!foil, updated_at, via, note, url: null, run_id: null, created_at: p.at }) })
  }
  // ------------------------------------------------------------ cost of historical inventory
  /** A card from before the books gets its cost only from a document, reviewed by the accountant. Only while it is still yours, so no finished sale ever changes. */
  private costRecord(p: any) {
    const it = this.get('inventory_items', p.item_id) ?? stop('ITEM_NOT_FOUND'); if (!HELD.includes(it.status)) stop('COST_ONLY_WHILE_OWNED'); if (!p.own && it.cost_is_known) stop('COST_ALREADY_KNOWN'); if (this.get('transactions', it.acquisition_transaction_id)?.kind !== 'initial_stock') stop('COST_ONLY_HISTORICAL')
    if (p.own) { // your own cost basis, without a document. It can replace an earlier one of your own, never a documented one
      if (!Number.isInteger(p.cents) || p.cents < 0) stop('AMOUNT_NEEDED'); const live = this.by('cost_records', 'item_id', it.id).filter(c => !c.undone_on); if (live.some(c => !c.own)) stop('COST_DOCUMENTED'); const was = it.cost_is_known ? it.acquisition_price_cents : null, diff = p.cents - (was ?? 0); if (was === p.cents) stop('NO_DIFFERENCE')
      for (const c of live) this.change('cost_records', c.id, { undone_on: p.on, undo_reason: 'Replaced by a new cost basis' })
      this.add('cost_records', { id: p.id, item_id: it.id, cents: p.cents, recorded_on: p.on, reviewed_by: null, reviewed_on: null, receipt_id: null, note: p.note ?? null, undone_on: null, undo_reason: null, own: true, was_cents: was })
      this.change('inventory_items', it.id, { acquisition_price_cents: p.cents, total_cost_cents: it.total_cost_cents + diff, cost_is_known: true }); if (diff) { this.post(null, null, it.id, 'initial_stock', 'inventory', diff, p.on); this.post(null, null, null, 'initial_stock', 'initial_stock', -diff, p.on) } return
    }
    if (it.cost_is_known) stop('COST_ALREADY_KNOWN')
    if (!Number.isInteger(p.cents) || p.cents < 0) stop('AMOUNT_NEEDED'); if (!p.reviewed_by?.trim() || !p.reviewed_on) stop('REVIEW_NEEDED'); const doc = this.get('receipts', p.receipt_id); if (!doc || doc.deleted_at || doc.removed_at || doc.transaction_id !== it.acquisition_transaction_id) stop('EVIDENCE_NEEDED')
    this.add('cost_records', { id: p.id, item_id: it.id, cents: p.cents, recorded_on: p.on, reviewed_by: p.reviewed_by.trim(), reviewed_on: p.reviewed_on, receipt_id: p.receipt_id, note: p.note ?? null, undone_on: null, undo_reason: null })
    this.change('inventory_items', it.id, { acquisition_price_cents: p.cents, total_cost_cents: it.total_cost_cents + p.cents, cost_is_known: true }); this.post(null, null, it.id, 'initial_stock', 'inventory', p.cents, p.on); this.post(null, null, null, 'initial_stock', 'initial_stock', -p.cents, p.on)
  }
  private costUndo(p: any) {
    const c = this.get('cost_records', p.record_id) ?? stop('RECORD_NOT_FOUND'), it = this.get('inventory_items', c.item_id)!; if (c.undone_on) stop('ALREADY_REVERSED'); if (!p.reason?.trim()) stop('REASON_NEEDED'); if (!HELD.includes(it.status)) stop('COST_ONLY_WHILE_OWNED')
    if (c.own) { const was = c.was_cents ?? null, diff = c.cents - (was ?? 0); this.change('cost_records', c.id, { undone_on: p.on, undo_reason: p.reason.trim() }); this.change('inventory_items', it.id, { acquisition_price_cents: was ?? 0, total_cost_cents: it.total_cost_cents - diff, cost_is_known: was != null }); if (diff) { this.post(null, null, it.id, 'initial_stock', 'inventory', -diff, p.on); this.post(null, null, null, 'initial_stock', 'initial_stock', diff, p.on) } return }
    this.change('cost_records', c.id, { undone_on: p.on, undo_reason: p.reason.trim() }); this.change('inventory_items', it.id, { acquisition_price_cents: it.acquisition_price_cents - c.cents, total_cost_cents: it.total_cost_cents - c.cents, cost_is_known: false }); this.post(null, null, it.id, 'initial_stock', 'inventory', -c.cents, p.on); this.post(null, null, null, 'initial_stock', 'initial_stock', c.cents, p.on)
  }
  // ------------------------------------------------------------ grading
  /** The submission entry a card is in right now, if it has not come back yet. */
  grading(item: string): Row | undefined { return this.by('grading_entries', 'item_id', item).find(e => { if (e.removed_at) return false; const s = this.get('grading_submissions', e.submission_id)!; return !s.deleted_at && s.status !== 'returned' }) }
  entries(submission: string): Row[] { return this.by('grading_entries', 'submission_id', submission).filter(e => !e.removed_at) }
  private open(id: string): Row { const s = this.get('grading_submissions', id); if (!s || s.deleted_at) return stop('SUBMISSION_NOT_FOUND'); if (s.status === 'returned') stop('SUBMISSION_RETURNED'); return s }
  /** Marks a card as away, or gives it back the status it had before. */
  private away(e: Row, on: boolean) { const it = this.get('inventory_items', e.item_id)!; if (on && it.status !== 'at_grading') { this.change('grading_entries', e.id, { prior_status: it.status }); this.change('inventory_items', it.id, { status: 'at_grading', for_sale: false }) } else if (!on && it.status === 'at_grading') this.change('inventory_items', it.id, { status: e.prior_status && e.prior_status !== 'at_grading' ? e.prior_status : 'in_stock' }) }
  private note(submission_id: string, at: string, what: string) { this.put('grading_events', { id: `event-${++this.entry}`, submission_id, at, what }) }
  private submission(p: any) {
    const s = p.submission, old = this.get('grading_submissions', s.id), money = (v: any): number => Number.isInteger(v) && v >= 0 ? v : stop('AMOUNT_BELOW_ZERO'); if (old) this.open(s.id)
    if (!s.name?.trim()) stop('NAME_NEEDED'); if (!p.entries?.length) stop('LOT_IS_EMPTY'); if (new Set(p.entries.map((e: Row) => e.item_id)).size !== p.entries.length) stop('ALREADY_IN_SUBMISSION')
    const head = { name: s.name.trim(), company_code: s.company_code, company_name: s.company_name ?? null, submitted_on: s.submitted_on, service_level: s.service_level ?? null, tracking_number: s.tracking_number ?? null, return_tracking: s.return_tracking ?? null, ship_to_cents: money(s.ship_to_cents), ship_back_cents: money(s.ship_back_cents), insurance_cents: money(s.insurance_cents), other_cents: money(s.other_cents), split: s.split, notes: s.notes ?? null }
    if (old) this.change('grading_submissions', s.id, head); else this.add('grading_submissions', { id: s.id, ...head, status: 'preparing', created_at: p.at, returned_on: null, deleted_at: null })
    const now = this.entries(s.id), keep = new Set(p.entries.map((e: Row) => e.id)); for (const e of now) if (!keep.has(e.id)) { this.away(e, false); this.change('grading_entries', e.id, { removed_at: p.at }) }
    for (const e of p.entries) {
      const was = this.get('grading_entries', e.id), v = { fee_cents: money(e.fee_cents), declared_cents: e.declared_cents == null ? null : money(e.declared_cents), extra_cents: money(e.extra_cents), shipping_cents: money(e.shipping_cents), insurance_cents: money(e.insurance_cents), other_cents: money(e.other_cents), expected_grade: e.expected_grade ?? null, notes: e.notes ?? null }
      if (was) { if (was.item_id !== e.item_id || was.submission_id !== s.id || was.removed_at) stop('RECORD_NOT_FOUND'); this.change('grading_entries', e.id, v); continue }
      const it = this.get('inventory_items', e.item_id), copy = this.get('card_copies', e.item_id); if (!it || !copy) return stop('ITEM_NOT_FOUND'); if (!HELD.includes(it.status)) stop('ITEM_ALREADY_LEFT'); if (this.grading(it.id)) stop('ALREADY_IN_SUBMISSION')
      this.add('grading_entries', { id: e.id, submission_id: s.id, item_id: it.id, ...v, prior_status: it.status, before: copy.grading_company_code ? `${copy.grading_company_code} ${copy.grade}` : copy.condition_code ?? null, outcome: null, final_grade: null, certificate_number: null, removed_at: null })
    }
    this.shared(head, p.entries, (e, k) => e[k + '_cents'])
    if ((old?.status ?? 'preparing') !== 'preparing') for (const e of this.entries(s.id)) this.away(e, true)
    this.note(s.id, p.at, old ? 'Details changed' : `Created with ${p.entries.length} ${p.entries.length === 1 ? 'card' : 'cards'}`)
  }
  /** Every shared cost must be shared completely: not a cent more or less. */
  private shared(s: Row, rows: Row[], get: (r: Row, k: string) => number) { const of = (k: string) => sum(rows.map(r => get(r, k) ?? 0)); if (of('shipping') !== s.ship_to_cents + s.ship_back_cents || of('insurance') !== s.insurance_cents || of('other') !== s.other_cents) stop('SHARES_DO_NOT_MATCH') }
  private stage(p: any) {
    const s = this.open(p.submission_id); if (!STAGES.includes(p.status)) stop('UNKNOWN_STATUS'); if (p.status === 'returned') stop('USE_RETURN'); if (s.status === p.status) return
    this.change('grading_submissions', s.id, { status: p.status }); for (const e of this.entries(s.id)) this.away(e, p.status !== 'preparing'); this.note(s.id, p.at, 'status:' + p.status)
  }
  /** The cards are back: the same inventory cards get their grade, then the real costs are booked. */
  private returned(p: any) {
    const s = this.open(p.submission_id), list = this.entries(s.id); if (p.cards.length !== list.length) stop('CARDS_DO_NOT_MATCH')
    for (const e of list) {
      const c = p.cards.find((x: Row) => x.entry_id === e.id) ?? stop('CARDS_DO_NOT_MATCH')
      if (c.graded) { if (!(c.grade > 0 && c.grade <= 10)) stop('GRADE_NEEDED'); this.change('card_copies', e.item_id, { condition_code: null, grading_company_code: s.company_code, grading_company_name: s.company_name, grade: c.grade, grade_label: null, certificate_number: c.certificate_number ?? null, graded_on: c.graded_on ?? null, graded_saved_at: p.at }) }
      this.change('grading_entries', e.id, { outcome: c.graded ? 'graded' : 'not_graded', final_grade: c.graded ? c.grade : null, certificate_number: c.graded ? c.certificate_number ?? null : null }); this.away(e, false)
    }
    this.change('grading_submissions', s.id, { status: 'returned', returned_on: p.returned_on }); this.note(s.id, p.at, 'status:returned'); this.gradingCosts(p)
  }
  /** Books grading costs, or changes them. A changed amount is never edited: the old record is reversed and a new one is added, so nothing counts twice.
   *  A card that was already sold keeps the cost it was sold with; whatever is left then becomes a general expense. */
  private gradingCosts(p: any) {
    const sid: string | null = p.submission_id ?? null, rows: Row[] = p.rows; let n = 0, changed = false
    const s = sid ? this.get('grading_submissions', sid) ?? stop('SUBMISSION_NOT_FOUND') : null
    if (s) {
      if (s.status !== 'returned') stop('SUBMISSION_NOT_RETURNED'); const list = this.entries(s.id), ids = rows.filter(r => r.item_id).map(r => r.item_id); if (ids.length !== list.length || new Set(ids).size !== ids.length || list.some(e => !ids.includes(e.item_id))) stop('CARDS_DO_NOT_MATCH')
      const t = { ship_to_cents: p.ship_to_cents, ship_back_cents: p.ship_back_cents, insurance_cents: p.insurance_cents, other_cents: p.other_cents }; this.shared(t, rows, (r, k) => r[k]); for (const k of ['fee', 'extra']) if (sum(rows.map(r => r[k])) !== sum(rows.filter(r => r.item_id).map(r => r['billed_' + k] ?? r[k]))) stop('SHARES_DO_NOT_MATCH')
       this.change('grading_submissions', s.id, { ...t, split: p.split })
      for (const e of list) { const r = rows.find(r => r.item_id === e.item_id)!; this.change('grading_entries', e.id, { fee_cents: r.billed_fee ?? r.fee, extra_cents: r.billed_extra ?? r.extra, shipping_cents: r.shipping, insurance_cents: r.insurance, other_cents: r.other }) }
    } else if (rows.length !== 1 || !rows[0].item_id) stop('ITEM_NEEDED')
    for (const r of rows) {
      const item: string | null = r.item_id ?? null, it = item ? this.get('inventory_items', item) ?? stop('ITEM_NOT_FOUND') : null; if (it?.status === 'voided' || (item && !this.get('card_copies', item))) stop('ITEM_NOT_FOUND')
      for (const part of PARTS) {
        const want = r[part] ?? 0; if (!Number.isInteger(want) || (item && want < 0)) stop('AMOUNT_BELOW_ZERO')
        const now = (sid ? this.by('additional_expenses', 'submission_id', sid) : this.by('additional_expenses', 'item_id', item!)).filter(x => x.grading_part === part && (x.submission_id ?? null) === sid && x.item_id === item && !x.corrects_expense_id && !this.by('additional_expenses', 'corrects_expense_id', x.id).length)
        if (sum(now.map(x => x.amount_cents)) === want) continue
        if (item && this.get('item_exits', item)) stop('ITEM_ALREADY_LEFT'); if (now.length) { changed = true; if (!p.reason) stop('REASON_NEEDED') }
        const book = (c: number, of: Row | null) => {
          const id = `${p.id}-${++n}`; this.add('additional_expenses', { id, category_code: 'grading', description: s ? `${PART[part]}, ${s.name}` : PART[part], incurred_on: p.on, treatment: item ? 'item_cost' : 'general', item_id: item, channel_id: null, currency_code: 'EUR', eur_per_unit: 1, original_amount_minor: c, amount_cents: c, corrects_expense_id: of?.id ?? null, correction_reason: of || (!item && p.reason) ? p.reason ?? null : null, grading_part: part, submission_id: sid })
          if (item) { const i = this.get('inventory_items', item)!; this.change('inventory_items', item, { later_cost_cents: i.later_cost_cents + c, total_cost_cents: i.total_cost_cents + c }) }
          this.post(null, id, item, 'expense', item ? 'inventory' : 'general_expense', c, p.on); this.post(null, id, null, 'expense', 'cash', -c, p.on)
        }
        for (const x of now) book(-x.amount_cents, x); if (want) book(want, null)
      }
    }
    if (s) this.note(s.id, p.at, changed || p.reason ? `Costs corrected: ${p.reason}` : 'Costs confirmed')
  }
  // ------------------------------------------------------------ import
  /** Takes back what an import added, one unit at a time. A unit that was sold, graded or changed since is left exactly as it is. */
  private undoImport(p: any) {
    const imp = this.get('imports', p.import_id) ?? stop('IMPORT_NOT_FOUND'), units: Row[] = JSON.parse(imp.units), done = new Set<number>(JSON.parse(imp.undone ?? '[]')), kept: Row[] = []
    for (let i = units.length - 1; i >= 0; i--) { if (done.has(i)) continue; const mark = this.undo!.length; try { this.undoUnit(units[i], { ...p, id: `${p.id}-${i}` }); done.add(i) } catch (e) { while (this.undo!.length > mark) this.undo!.pop()!(); kept.push({ i, why: (e as Error).message }) } }
    this.change('imports', imp.id, { undone: JSON.stringify([...done]), kept: JSON.stringify(kept), undone_at: p.at, status: kept.length ? 'partly_undone' : 'undone' })
  }
  private undoUnit(u: Row, p: any) {
    const zero = { fee: 0, extra: 0, shipping: 0, insurance: 0, other: 0 }, reason = 'Import undone'
    const stock = (id: string) => {
      if (this.reversalOf(id)) return; if (this.by('transaction_corrections', 'original_transaction_id', id).length) stop('HAS_LATER_RECORDS')
      for (const l of this.by('transaction_lines', 'transaction_id', id)) { const it = l.item_id; if (this.by('photos', 'item_id', it).some(x => !x.deleted_at) || this.listingsOf(it).length || this.by('grading_entries', 'item_id', it).some(x => !x.removed_at && !this.get('grading_submissions', x.submission_id)!.deleted_at)) stop('HAS_LATER_RECORDS') }
      if (this.by('receipts', 'transaction_id', id).some(x => !x.deleted_at)) stop('HAS_LATER_RECORDS')
      this.correct({ id: `${p.id}-${id}`, original_transaction_id: id, occurred_on: this.get('transactions', id)!.occurred_on, correction_type: 'reversal', reason })   // same day, so every month is as it was before the import
    }
    if (u.k === 'stock') { for (const [item, total] of Object.entries(u.costs ?? {})) { const own = this.by('additional_expenses', 'item_id', item).filter(x => x.grading_part && !x.submission_id); if (sum(own.map(x => x.amount_cents)) !== total) stop('CHANGED_SINCE'); this.gradingCosts({ id: `${p.id}-c`, at: p.at, on: own[0]?.incurred_on ?? p.on, submission_id: null, reason, rows: [{ item_id: item, ...zero }] }) } stock(u.tx) }
    else if (u.k === 'submission') {
      const s = this.get('grading_submissions', u.id)!; if (s.deleted_at) return; const list = this.entries(u.id); if (s.status !== u.status || list.length !== u.items.length || list.some(e => !u.items.includes(e.item_id))) stop('CHANGED_SINCE')
      if (s.status === 'returned') {
        for (const e of list) { const copy = this.get('card_copies', e.item_id)!; if (this.get('item_exits', e.item_id)) stop('ITEM_ALREADY_LEFT'); if (this.grading(e.item_id)) stop('ITEM_AT_GRADING'); if (e.outcome === 'graded' && (copy.grading_company_code !== s.company_code || copy.grade !== e.final_grade || (copy.certificate_number ?? null) !== (e.certificate_number ?? null))) stop('CHANGED_SINCE') }
        this.gradingCosts({ id: `${p.id}-c`, at: p.at, on: this.by('additional_expenses', 'submission_id', s.id)[0]?.incurred_on ?? p.on, submission_id: s.id, reason, split: s.split, ship_to_cents: 0, ship_back_cents: 0, insurance_cents: 0, other_cents: 0, rows: list.map(e => ({ item_id: e.item_id, ...zero })) })
        for (const [item, before] of Object.entries(u.copies ?? {})) this.change('card_copies', item, before as Row)
        for (const e of list) this.change('grading_entries', e.id, { removed_at: p.at })
        this.change('grading_submissions', s.id, { deleted_at: p.at }); this.note(s.id, p.at, reason)
      } else this.dropSubmission({ submission_id: s.id, at: p.at })
      for (const t of u.txs) stock(t)
    } else if (u.k === 'edit') { const r = this.get(u.table, u.key) ?? stop('RECORD_NOT_FOUND'); for (const [k, v] of Object.entries(u.after)) if ((r[k] ?? null) !== (v ?? null)) stop('CHANGED_SINCE'); this.change(u.table, u.key, u.before) }
    else if (u.k === 'sale') {
      if (this.reversalOf(u.tx)) return; if (this.by('transaction_corrections', 'original_transaction_id', u.tx).length || this.by('receipts', 'transaction_id', u.tx).some(x => !x.deleted_at) || this.by('invoices', 'record_id', u.tx).length) stop('HAS_LATER_RECORDS')
      this.correct({ id: `${p.id}-s`, original_transaction_id: u.tx, occurred_on: this.get('transactions', u.tx)!.occurred_on, correction_type: 'reversal', reason })
    } else if (u.k === 'expense') {
      const e = this.get('additional_expenses', u.id) ?? stop('EXPENSE_NOT_FOUND'); if (this.by('additional_expenses', 'corrects_expense_id', u.id).length) return; if (this.by('receipts', 'transaction_id', u.id).some(x => !x.deleted_at)) stop('HAS_LATER_RECORDS')
      this.expense({ id: `${p.id}-e`, corrects_expense_id: u.id, incurred_on: e.incurred_on, description: e.description, reason })
    } else if (u.k === 'made') {
      const r = this.get(u.table, u.id); if (!r || r.deleted_at || r.archived_at || r.cancelled_on) return
      if (u.table === 'parties' && (this.all('finance').some(f => f.party_id === u.id) || this.all('parties').some(x => x.merged_into === u.id))) stop('CONTACT_IN_USE')
      if (u.table === 'listings' && r.updated_at !== r.created_at) stop('CHANGED_SINCE')
      if (u.table === 'sealed_products') { if (!this.by('counted_units', 'product_id', u.id).some(x => this.get('inventory_items', x.item_id)?.status !== 'voided')) this.change(u.table, u.id, { archived_at: p.at }); return }
      if (u.table === 'other_income') { if (this.by('invoices', 'record_id', u.id).length || this.by('receipts', 'transaction_id', u.id).some(x => !x.deleted_at)) stop('HAS_LATER_RECORDS'); this.change(u.table, u.id, { cancelled_on: r.received_on, cancel_reason: reason }); return }
      this.change(u.table, u.id, { deleted_at: p.at })
    } else if (u.k === 'files') { for (const t of ['photos', 'receipts']) for (const r of this.by(t, 'import_id', p.import_id)) if (!r.deleted_at) this.change(t, r.id, { deleted_at: p.at }) }
    else if (u.k === 'value') { if (this.get('item_valuations', u.id)) this.write('item_valuations', u.id, undefined) }
    else if (u.k === 'draft') { if (this.get('import_drafts', u.id)?.status === 'open') this.change('import_drafts', u.id, { status: 'discarded' }) }
  }
  private dropSubmission(p: any) { const s = this.open(p.submission_id); for (const e of this.entries(s.id)) this.away(e, false); this.change('grading_submissions', s.id, { deleted_at: p.at }); this.note(s.id, p.at, 'Deleted') }
  private lot(p: any) {
    if (!p.items?.length) stop('LOT_IS_EMPTY')
    this.add('card_lots', { id: p.id, name: p.name, percent: p.percent, discount_cents: p.discount_cents ?? 0, notes: p.notes ?? null, priced_at: p.priced_at, version: 1, deleted_at: null })
    for (const x of p.items) { if (!this.get('inventory_items', x.item_id)) stop('ITEM_NOT_FOUND'); this.add('card_lot_items', { id: x.id, lot_id: p.id, item_id: x.item_id, market_value_cents: x.market_value_cents ?? null }) }
  }
  /** Every listing that holds this exact copy, on its own or inside a lot. */
  listingsOf(item: string): Row[] {
    const k = 'listings.@items'; let m = this.index.get(k)   // forgotten with every change of a listing, like the other indexes
    if (!m) { m = new Map(); for (const l of this.table('listings').values()) if (!l.deleted_at) for (const id of l.item_ids ? l.item_ids.split(',') : [l.item_id]) { const x = m.get(id); x ? x.push(l) : m.set(id, [l]) } this.index.set(k, m) }
    return m.get(item) ?? []
  }
  private create(p: any) { const v = { ...p.values }; if (p.table === 'payments') { const t = this.get('transactions', v.transaction_id) ?? stop('TRANSACTION_NOT_FOUND'); if (!['sale', 'purchase', 'trade'].includes(t.kind)) stop('WRONG_ITEMS_FOR_KIND'); if (!Number.isInteger(v.cents) || v.cents <= 0 || !v.method || !['in', 'out'].includes(v.way) || !['received', 'pending'].includes(v.status) || (v.status === 'received' && !v.paid_on)) stop('PAYMENT_INCOMPLETE'); if (v.trade_id && !this.get('transactions', v.trade_id)) stop('TRANSACTION_NOT_FOUND') } if (p.table === 'cash_moves' && (!Number.isInteger(v.cents) || v.cents < 0 || !v.on)) stop('PAYMENT_INCOMPLETE'); if (v.item_id && !this.get('inventory_items', v.item_id)) stop('ITEM_NOT_FOUND'); if (p.table === 'listings') { if (!v.item_id) stop('ITEM_NOT_FOUND'); const ids: string[] = v.item_ids ? v.item_ids.split(',') : [v.item_id], another = v.another, strict = v.strict; delete v.another; delete v.strict; if (ids[0] !== v.item_id || new Set(ids).size !== ids.length) stop('ITEM_NOT_FOUND'); for (const id of ids) { const it = this.get('inventory_items', id) ?? stop('ITEM_NOT_FOUND'); if (!HELD.includes(it.status)) stop('ITEM_ALREADY_LEFT'); if (!another && this.listingsOf(id).some(l => l.status !== 'ended' && l.marketplace === v.marketplace)) stop('LISTING_EXISTS'); if (strict && this.listingsOf(id).some(l => l.status !== 'ended' && l.item_ids && l.item_ids.split(',').sort().join() !== ids.slice().sort().join())) stop('IN_ANOTHER_LOT') } } if (p.table === 'receipts' && !['transactions', 'additional_expenses', 'other_income', 'invoices', 'acquisition_docs'].some(t => this.get(t, v.transaction_id))) stop('TRANSACTION_NOT_FOUND'); if (p.table === 'invoices' || p.table === 'acquisition_docs') this.numbered(p.table, v); if (['item_valuations', 'price_points'].includes(p.table)) v.eur_cents = toCents(v.amount_minor, v.currency_code, v.eur_per_unit); this.add(p.table, v) }
  /** Documents with a number: the numbers of a series follow each other without gaps, and their dates never go back. */
  private numbered(t: string, v: Row) {
    const l = this.all(t).filter(x => x.series === v.series && x.year === v.year), last = l.reduce((a, x) => Math.max(a, x.seq), 0); if (!Number.isInteger(v.seq) || v.seq < 1 || (last && v.seq !== last + 1)) stop('NUMBER_NOT_NEXT')
    if (String(v.issued_on).slice(0, 4) !== String(v.year)) stop('NUMBER_NOT_NEXT'); if (l.some(x => x.issued_on > v.issued_on)) stop('DATE_BEFORE_LAST_INVOICE')
    if (t === 'acquisition_docs' && this.all(t).some(x => x.transaction_id === v.transaction_id && !x.voided_at)) stop('DOCUMENT_EXISTS')
    if (t === 'invoices') {
      const of = this.all('invoices').filter(x => x.record_id === v.record_id), undone = (id: string): boolean => of.some(x => (x.rectifies_id === id || x.replaces_id === id) && !(x.mode === 'cancel' && undone(x.id)))
      if (v.rectifies_id) { const o = this.get('invoices', v.rectifies_id) ?? stop('RECORD_NOT_FOUND'); if (o.mode === 'cancel' || undone(o.id)) stop('INVOICE_ALREADY_CORRECTED'); if (!v.reason) stop('REASON_NEEDED') }
      else if (v.replaces_id) { const o = this.get('invoices', v.replaces_id) ?? stop('RECORD_NOT_FOUND'); if (o.type !== 'simplified' || undone(o.id)) stop('INVOICE_ALREADY_CORRECTED') }
      else if (of.some(x => x.mode !== 'cancel' && !undone(x.id))) stop('INVOICE_EXISTS')
    }
  }
  private edit(p: any) {
    const r = this.get(p.table, p.key) ?? stop('RECORD_NOT_FOUND'), ok: Row = {}
    for (const [k, v] of Object.entries(p.changes)) if (r[k] !== v && (r[k] ?? null) === (p.base?.[k] ?? null)) ok[k] = v
    if (p.table === 'cost_records' && Object.keys(ok).length) stop('INVOICE_IS_FINAL')
    if (p.table === 'alert_events' && Object.keys(ok).some(k => k !== 'seen_at')) stop('PRICE_IS_HISTORY')
    if (['invoices', 'accounting_exports'].includes(p.table) && Object.keys(ok).length) stop('INVOICE_IS_FINAL')
    if (['acquisition_docs', 'signed_contracts'].includes(p.table) && Object.keys(ok).some(k => !['voided_at', 'void_reason'].includes(k))) stop('INVOICE_IS_FINAL')
    if (p.table === 'payments' && Object.keys(ok).some(k => !['voided_at', 'void_reason', 'note'].includes(k) && !(['status', 'paid_on'].includes(k) && r.status === 'pending'))) stop('PAYMENT_IS_FINAL')
    if (p.table === 'payments' && r.voided_at && Object.keys(ok).some(k => k !== 'note')) stop('PAYMENT_IS_FINAL')
    if (p.table === 'cash_moves' && Object.keys(ok).some(k => !['voided_at', 'void_reason', 'note'].includes(k))) stop('PAYMENT_IS_FINAL')
    if (p.table === 'other_income' && Object.keys(ok).some(k => !['cancelled_on', 'cancel_reason'].includes(k))) stop('USE_REVERSAL_FOR_THIS_KIND')
    if (p.table === 'listings' && ('item_id' in ok || 'item_ids' in ok || 'marketplace' in ok)) stop('LISTING_IS_FIXED')
    if (p.table === 'listings' && r.status === 'ended' && ok.status && (r.item_ids ? r.item_ids.split(',') : [r.item_id]).some((x: string) => this.listingsOf(x).some(l => l.id !== r.id && l.status !== 'ended' && l.marketplace === r.marketplace))) stop('LISTING_EXISTS')   // a listing always belongs to the same copy and marketplace
    if (p.table === 'inventory_items' && 'status' in ok && !(HELD.includes(ok.status) && HELD.includes(r.status))) stop('STATUS_NEEDS_A_TRANSACTION')
    if (p.table === 'inventory_items' && 'status' in ok && this.grading(p.key)) stop('ITEM_AT_GRADING')
    if (Object.keys(ok).length) this.change(p.table, p.key, ok)
  }

  // ------------------------------------------------------------ figures
  /** Latest known value of one item, optionally on an earlier day. */
  value(item: string, day?: string): Row | undefined { let best: Row | undefined; for (const v of this.by('item_valuations', 'item_id', item)) if ((!day || v.valued_at.slice(0, 10) <= day) && (!best || v.valued_at >= best.valued_at)) best = v; return best }
  /** Profit on a sold item, after its part of every cost. */
  realised(item: string) { return 0 - sum(this.by('ledger_entries', 'item_id', item).filter(l => ['sales_revenue', 'shipping_charged', 'platform_fees', 'shipping_paid', 'sale_expenses', 'cost_of_sales'].includes(l.account)).map(l => l.amount_cents)) }
  figures() {
    const a: Row = {}, n = (k: string) => a[k] ?? 0; let bought = 0
    for (const l of this.table('ledger_entries').values()) { a[l.account] = n(l.account) + l.amount_cents; if (l.account === 'cash' && l.origin_kind === 'purchase') bought -= l.amount_cents }
    let value = 0, unreal = 0, compared = 0, items = 0, noValue = 0, noCost = 0, counted = 0; const count: Row = { available: 0, sold: 0, traded: 0, sealed: 0 }
    for (const i of this.table('inventory_items').values()) {
      const held = HELD.includes(i.status), card = i.item_kind === 'card'
      if (card && i.status === 'sold') count.sold++; if (card && i.status === 'traded') count.traded++
      if (!held) continue; if (i.item_kind === 'counted') { counted += i.total_cost_cents; continue }   // kept by quantity, apart from the cards
      items++; card ? count.available++ : count.sealed++; const v = this.value(i.id)?.eur_cents
      if (v == null) noValue++; else value += v
      if (!i.cost_is_known) noCost++; else if (v != null) { unreal += v - i.total_cost_cents; compared += i.total_cost_cents }
    }
    const gross = -(n('sales_revenue') + n('shipping_charged')), fees = n('platform_fees') + n('sale_expenses'), ship = n('shipping_paid'), cogs = n('cost_of_sales'), general = n('general_expense'), woff = n('write_off'), net = gross - fees - ship, realised = net - cogs - n('trade_gain'), invested = n('inventory') + cogs + woff
    return { current_acquisition_cost_cents: n('inventory') - counted, lifetime_acquisition_cost_cents: invested, gross_sales_cents: gross, net_sales_revenue_cents: net, cost_of_sales_cents: cogs, realised_profit_cents: realised, realised_profit_percent: percent(net - cogs, cogs),
      collection_value_cents: value, unrealised_profit_cents: unreal, unrealised_profit_percent: percent(unreal, compared), total_expenses_cents: fees + ship + general, general_expenses_cents: general, write_offs_cents: woff, overall_result_cents: realised - general - woff,
      items_held: items, items_without_value: noValue, items_without_known_cost: noCost, overall_roi_percent: percent(realised - general - woff + unreal, invested), total_purchases_cents: bought, cards_available: count.available, cards_sold: count.sold, cards_traded: count.traded, sealed_available: count.sealed }
  }
  /** Money in and out per month (or per any other part of an entry). */
  monthly(part: (l: Row) => string | null = l => l.posted_on.slice(0, 7)) {
    const m = new Map<string, { month: string; sales_cents: number; purchases_cents: number; expenses_cents: number; realised_profit_cents: number }>()
    for (const l of this.table('ledger_entries').values()) {
      const month = part(l); if (month == null) continue; let r = m.get(month); if (!r) m.set(month, r = { month, sales_cents: 0, purchases_cents: 0, expenses_cents: 0, realised_profit_cents: 0 })
      const a = l.account, v = l.amount_cents
      if (a === 'sales_revenue' || a === 'shipping_charged') r.sales_cents -= v
      if (a === 'cash' && l.origin_kind === 'purchase') r.purchases_cents -= v
      if (['platform_fees', 'shipping_paid', 'sale_expenses', 'general_expense'].includes(a)) r.expenses_cents += v
      if (['sales_revenue', 'shipping_charged', 'platform_fees', 'shipping_paid', 'sale_expenses', 'cost_of_sales', 'trade_gain'].includes(a)) r.realised_profit_cents -= v
    }
    return [...m.values()].map(r => ({ ...r, sales_cents: r.sales_cents + 0, realised_profit_cents: r.realised_profit_cents + 0 })).sort((a, b) => a.month < b.month ? -1 : 1)
  }
  /** Collection value at the end of each given day, from the values recorded up to that day. */
  valueOn(day: string) {
    let value = 0, cost = 0, gain = 0
    for (const i of this.table('inventory_items').values()) {
      if (i.status === 'voided' || i.acquired_on > day || i.item_kind === 'counted') continue
      const e = this.get('item_exits', i.id); if (e && this.get('transactions', this.get('transaction_lines', e.transaction_line_id)!.transaction_id)!.occurred_on <= day) continue
      const v = this.value(i.id, day)?.eur_cents; value += v ?? 0; cost += i.total_cost_cents; if (v != null && i.cost_is_known) gain += v - i.total_cost_cents
    }
    return { day, value, cost, gain }
  }
}
