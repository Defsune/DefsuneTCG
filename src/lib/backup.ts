// Builds one ZIP that can rebuild everything in an empty Supabase project: schema, every table, photographs, spreadsheets, checksums.
import JSZip from 'jszip'
import { call, token, AppError } from './auth'
import { getMeta } from './idb'
import type { Config } from './auth'
import schema1 from '../../supabase/migrations/0001_initial.sql'
import schema2 from '../../supabase/migrations/0002_storage_usage.sql'
import schema3 from '../../supabase/migrations/0003_selling.sql'

// Every table, in an order where nothing is loaded before what it refers to
export const TABLES = [
  'app_owner', 'languages', 'currencies', 'rarities', 'energy_types', 'finishes', 'editions', 'conditions',
  'grading_companies', 'sealed_product_types', 'expense_categories', 'price_sources', 'card_series', 'card_sets', 'card_set_names',
  'cards', 'card_pokedex_numbers', 'card_energy_types', 'card_versions', 'sealed_products', 'devices', 'sync_operations',
  'sync_counter', 'change_log', 'sync_conflicts', 'locations', 'channels', 'transactions', 'purchases', 'sales', 'trades',
  'inventory_items', 'card_copies', 'sealed_units', 'photos', 'transaction_lines', 'item_exits', 'shipping_costs', 'platform_fees', 'transaction_expenses', 'additional_expenses',
  'transaction_corrections', 'ledger_entries', 'exchange_rates', 'price_update_runs', 'price_points', 'item_valuations', 'price_alerts',
  'price_alert_events', 'collections', 'collection_targets', 'collection_items', 'card_lots', 'card_lot_items', 'settings', 'backup_runs', 'restore_runs', 'schema_versions'
]

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('')
export const sha256 = async (d: string | ArrayBuffer) => hex(await crypto.subtle.digest('SHA-256', typeof d === 'string' ? new TextEncoder().encode(d) : d))
async function rows(view: string, order: string): Promise<any[]> {
  const out: any[] = []
  for (;;) {
    const r = await call(`/rest/v1/${view}?select=*&order=${order.split(',').map(c => c + '.asc').join(',')}&limit=1000&offset=${out.length}`, { token: await token() })
    if (r.status !== 200) throw new AppError('backup_failed', `Could not read ${view}`)
    out.push(...r.body); if (r.body.length < 1000) return out
  }
}
async function exact(table: string): Promise<string[]> {
  const out: string[] = []
  for (;;) {
    const r = await call('/rest/v1/rpc/export_rows', { token: await token(), body: { table_name: table, skip: out.length } })
    if (r.status !== 200) throw new AppError('backup_failed', `Could not read ${table}`)
    out.push(...r.body); if (r.body.length < 1000) return out
  }
}
const csv = (r: any[]) => {
  if (!r.length) return ''
  const cell = (v: any) => { let s = v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v); if (typeof v === 'string' && /^[=+\-@\t]/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }
  const k = Object.keys(r[0]); return '﻿' + [k.join(','), ...r.map(x => k.map(c => cell(x[c])).join(','))].join('\r\n')
}
const mark = async () => JSON.stringify([(await rows('sync_counter', 'singleton'))[0]?.last_sequence, (await call('/rest/v1/rpc/storage_usage', { token: await token(), body: {} })).body.price_records])

export async function createBackup(progress: (text: string) => void = () => {}): Promise<{ blob: Blob; manifest: any }> {
  const config = (await getMeta<Config>('config'))!
  for (let attempt = 0; attempt < 4; attempt++) {
    const before = await mark(), zip = new JSZip(), tables: Record<string, { rows: number; sha256: string }> = {}
    let photos: any[] = []
    for (const t of TABLES) {
      progress(`Reading ${t.replace(/_/g, ' ')}`)
      const r = await exact(t), text = r.join('\n')
      tables[t] = { rows: r.length, sha256: await sha256(text) }; zip.file(`data/${t}.ndjson`, text)
      if (t === 'photos') photos = r.map(x => JSON.parse(x))
    }
    const [summary, inventory, history] = [await rows('financial_summary', 'items_held'), await rows('item_profit', 'item_id'), await rows('transaction_history', 'occurred_on,id')]
    if (await mark() !== before) { progress('Something changed while reading. Starting again'); continue }   // one consistent moment
    zip.file('spreadsheets/financial-summary.csv', csv(summary)); zip.file('spreadsheets/inventory.csv', csv(inventory)); zip.file('spreadsheets/transactions.csv', csv(history))
    for (const t of ['ledger_entries', 'additional_expenses', 'price_points']) zip.file(`spreadsheets/${t.replace(/_/g, '-')}.csv`, csv((await exact(t)).map(x => JSON.parse(x))))
    const files: Record<string, string> = {}
    for (const [i, p] of photos.entries()) for (const [path, sum] of [[p.storage_path, p.sha256], [p.thumbnail_path, null]]) {
      progress(`Saving photo ${i + 1} of ${photos.length}`)
      const r = await fetch(`${config.url}/storage/v1/object/authenticated/item-photos/${path}`, { headers: { apikey: config.key, authorization: `Bearer ${await token()}` } })
      if (!r.ok) throw new AppError('photo_missing', `A photo could not be read: ${path}`)
      const data = await r.arrayBuffer(), actual = await sha256(data)
      if (sum && sum !== actual) throw new AppError('photo_damaged', `A photo does not match its checksum: ${path}`)
      files[path] = actual; zip.file(`photos/${path}`, data, { compression: 'STORE' })
    }
    zip.file('schema/0001_initial.sql', schema1); zip.file('schema/0002_storage_usage.sql', schema2); zip.file('schema/0003_selling.sql', schema3.replace(/^(begin|commit);$/gm, ''))
    const manifest = { app: 'DEFSUNETCG', format: 1, created_at: new Date().toISOString(), schema_version: 3, tables, photos: files, financial_summary: summary[0] }
    zip.file('manifest.json', JSON.stringify(manifest, null, 2))
    progress('Packing the ZIP')
    return { blob: await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' }), manifest }
  }
  throw new AppError('busy', 'Your records kept changing during the backup. Try again in a moment.')
}
