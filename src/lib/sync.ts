// Offline queue and synchronisation.
// Rule: an entry leaves the queue only when the cloud has confirmed that exact operation.
import { req, tx, getMeta, setMeta } from './idb'
import { AppError, call, getSession, LOGIN, OFFLINE, token } from './auth'

export type Entry = {
  sequence: number; operation_id: string; operation_type: string; payload: any; label: string; touches: string[]
  created_at: string; state: 'waiting' | 'sending' | 'needs_review'; attempts: number; next_attempt_at: number
  last_error?: string; review?: { kind: 'rejected' | 'conflict'; code: string; detail?: string }
}
export type Status = { state: 'synced' | 'offline' | 'pending' | 'error'; waiting: number; review: number; reason?: string; last?: number }
const DELAYS = [5, 15, 60, 300, 900]
const listeners = new Set<() => void>()
export const onChange = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f) } }
const changed = () => listeners.forEach(f => f())
let reason: string | undefined, running = false, again = false, checked = false   // checked: the cloud has answered since the app opened

export async function deviceId() {
  return tx(['meta'], 'readwrite', async s => {
    let id = await req(s('meta').get('device_id')) as string | undefined
    if (!id) { id = crypto.randomUUID(); s('meta').put(id, 'device_id') }
    return id
  })
}
/** Saves a change on this device. Resolves only once both the queue entry and any local records are on disk. */
export async function record(operation_type: string, payload: any, o: { label: string; touches?: string[]; files?: { sha256: string; blob: Blob }[] }) {
  const entry = await tx(['meta', 'queue', 'files'], 'readwrite', async s => {
    const sequence = ((await req(s('meta').get('last_sequence')) as number | undefined) ?? 0) + 1
    const e: Entry = {
      sequence, operation_id: crypto.randomUUID(), operation_type, payload, label: o.label, touches: o.touches ?? [],
      created_at: new Date().toISOString(), state: 'waiting', attempts: 0, next_attempt_at: 0
    }
    s('meta').put(sequence, 'last_sequence'); s('queue').add(e)
    for (const f of o.files ?? []) s('files').put({ ...f, state: 'waiting' })
    return e
  })
  changed(); void sync()
  return entry
}
export const queue = () => tx(['queue'], 'readonly', s => req(s('queue').getAll()) as Promise<Entry[]>)
export const records = (table: string) => tx(['records'], 'readonly', async s =>
  (await req(s('records').getAll(IDBKeyRange.bound([table], [table, []]))) as { value: any }[]).map(r => r.value))

/** Everything the screens need, read in one step. Includes changes already confirmed but not yet received back, so a saved sale never flickers away. */
export const snapshot = () => tx(['records', 'queue', 'receipts', 'meta'], 'readonly', async s => {
  const [rec, q, done, since] = await Promise.all([req(s('records').getAll()), req(s('queue').getAll()), req(s('receipts').getAll()), req(s('meta').get('last_receive'))]) as [{ table: string; key: string; value: any }[], Entry[], any[], number | undefined]
  const recent = done.filter(r => r.payload && r.confirmed_at >= (since ?? 0)).sort((a, b) => a.confirmed_at - b.confirmed_at)
  return { records: rec, waiting: [...recent, ...q.filter(e => e.state !== 'needs_review')] as { operation_type: string; payload: any }[] }
})
/** Names, sets and numbers for the items you own. Only those rows are fetched, never the whole catalogue. */
async function catalogue() {
  const have = async (t: string) => new Set((await records(t)).map(r => r.id)), want = (rows: any[], col: string, got: Set<string>) => [...new Set(rows.map(r => r[col]).filter(x => x && !got.has(x)))] as string[]
  for (const [from, col, table] of [['card_copies', 'card_version_id', 'card_versions'], ['card_versions', 'card_id', 'cards'], ['sealed_units', 'sealed_product_id', 'sealed_products'], ['cards', 'set_id', 'card_sets'], ['sealed_products', 'set_id', 'card_sets']]) {
    const ids = want(await records(from), col, await have(table))
    for (let i = 0; i < ids.length; i += 100) {
      const r = await call(`/rest/v1/${table}?select=*&id=in.(${ids.slice(i, i + 100).join(',')})`, { token: await token() })
      if (r.status !== 200) throw new AppError(r.status === 401 ? LOGIN : 'server_busy', 'Could not receive card details')
      await tx(['records'], 'readwrite', s => { for (const v of r.body) s('records').put({ table, key: v.id, value: v }) })
    }
  }
}
const patch = (sequence: number, change: Partial<Entry>) => tx(['queue'], 'readwrite', async s => {
  const e = await req(s('queue').get(sequence)) as Entry | undefined
  if (e) s('queue').put({ ...e, ...change })
})
async function send(e: Entry, device: string): Promise<'next' | 'stop'> {
  await patch(e.sequence, { state: 'sending', attempts: e.attempts + 1 })
  const later = async (why: string) => {
    const wait = DELAYS[Math.min(e.attempts, DELAYS.length - 1)]
    await patch(e.sequence, { state: 'waiting', last_error: why, next_attempt_at: Date.now() + wait * 1000 }); reason = why; return 'stop' as const
  }
  let r
  try {
    r = await call('/rest/v1/rpc/apply_operation', {
      token: await token(),
      body: { operation_id: e.operation_id, device_id: device, device_sequence: e.sequence, operation_type: e.operation_type, payload: e.payload, created_on_device_at: e.created_at }
    })
  } catch (x) { return later(x instanceof AppError && x.code === LOGIN ? LOGIN : OFFLINE) }
  if (r.status === 401) return later(LOGIN)
  if (r.status === 402) return later('free_limit')
  if (r.status === 403 || r.body?.code === '42501') return later('not_authorised')
  if (r.status === 429 || r.status >= 500) return later('server_busy')
  if (r.status !== 200) {                                                           // refused: keep it and show why
    await patch(e.sequence, { state: 'needs_review', review: { kind: 'rejected', code: r.body?.message ?? `HTTP_${r.status}` } }); return 'next'
  }
  if (r.body?.status === 'applied') {
    await tx(['queue', 'receipts'], 'readwrite', s => {                             // receipt in, entry out: one step
      s('receipts').put({ operation_id: e.operation_id, label: e.label, confirmed_at: Date.now(), operation_type: e.operation_type, payload: e.payload }); s('queue').delete(e.sequence)
    }); return 'next'
  }
  if (r.body?.status === 'conflict' || r.body?.status === 'rejected') {
    await patch(e.sequence, { state: 'needs_review', review: { kind: r.body.status, code: r.body.error_code ?? 'CONFLICT' } }); return 'next'
  }
  return later('unexpected_reply')
}
async function receive() {
  for (;;) {
    const from = (await getMeta<number>('last_change')) ?? 0
    const r = await call(`/rest/v1/change_log?select=sequence,table_name,record_key,action,new_values&sequence=gt.${from}&order=sequence.asc&limit=500`, { token: await token() })
    if (r.status !== 200) throw new AppError(r.status === 401 ? LOGIN : r.status === 402 ? 'free_limit' : 'server_busy', 'Could not receive changes')
    if (!r.body.length) return
    await tx(['records', 'meta'], 'readwrite', s => {
      for (const c of r.body) c.action === 'delete' ? s('records').delete([c.table_name, c.record_key]) : s('records').put({ table: c.table_name, key: c.record_key, value: c.new_values })
      s('meta').put(r.body.at(-1).sequence, 'last_change')
    })
  }
}
/** Sends everything waiting, oldest first, then receives. One tab at a time. */
export async function sync(force = false): Promise<void> {
  if (!(await getSession())) return
  await navigator.locks.request('defsunetcg-sync', { ifAvailable: true }, async lock => {
    if (!lock) { if (running) again = true; else setTimeout(() => void sync(), 1500); return }   // busy here, or in another tab
    running = true; again = false; reason = undefined; changed()
    try {
      const device = await deviceId()
      for (const e of await queue()) if (e.state === 'sending') await patch(e.sequence, { state: 'waiting' })   // app closed while sending
      const blocked = new Set<string>()
      for (;;) {
        const all = await queue()
        all.filter(e => e.state === 'needs_review').forEach(e => e.touches.forEach(t => blocked.add(t)))
        const e = all.find(x => x.state === 'waiting' && !x.touches.some(t => blocked.has(t)))
        if (!e) break
        if (!force && e.next_attempt_at > Date.now()) { reason = e.last_error; break }
        if (await send(e, device) === 'stop') break
        changed()
      }
      if (!reason) { const at = Date.now(); await receive(); await setMeta('last_receive', at); await catalogue(); await setMeta('last_sync', Date.now()) }
    } catch (x) { reason = x instanceof AppError ? x.code : 'unexpected' } finally { running = false; checked = true; changed() }
  })
  if (again && !running) { again = false; if (!reason) await sync() }
}
export async function status(): Promise<Status> {
  const all = await queue(), review = all.filter(e => e.state === 'needs_review').length, waiting = all.length - review
  const last = await getMeta<number>('last_sync')
  const base = { waiting, review, last, reason }
  if (review) return { ...base, state: 'error' }
  if (reason && reason !== OFFLINE) return { ...base, state: 'error' }
  if (!navigator.onLine || reason === OFFLINE) return { ...base, state: 'offline' }
  if (waiting || running || !checked) return { ...base, state: 'pending' }
  return { ...base, state: 'synced' }
}
/** A rejected change goes only when you decide. Its contents are kept in the receipts for reference. */
export async function dismiss(sequence: number) {
  await tx(['queue', 'receipts'], 'readwrite', async s => {
    const e = await req(s('queue').get(sequence)) as Entry | undefined
    if (!e || e.state !== 'needs_review') return
    s('receipts').put({ operation_id: e.operation_id, label: e.label, dismissed_at: Date.now(), entry: e }); s('queue').delete(sequence)
  }); changed()
}
export async function exportQueue() {
  return new Blob([JSON.stringify({ app: 'DEFSUNETCG', exported_at: new Date().toISOString(), device_id: await deviceId(), unsynced_changes: await queue() }, null, 2)], { type: 'application/json' })
}
/** Puts an exported file back. Operation IDs stay the same, so importing twice cannot create duplicates. */
export async function importQueue(text: string): Promise<number> {
  const f = JSON.parse(text)
  if (f?.app !== 'DEFSUNETCG' || !Array.isArray(f.unsynced_changes)) throw new AppError('bad_file', 'This is not a DEFSUNETCG file of unsynced changes.')
  const n = await tx(['meta', 'queue', 'receipts'], 'readwrite', async s => {
    let seq = ((await req(s('meta').get('last_sequence')) as number | undefined) ?? 0), added = 0
    for (const e of f.unsynced_changes as Entry[]) {
      if (await req(s('queue').index('operation_id').get(e.operation_id)) || await req(s('receipts').get(e.operation_id))) continue
      s('queue').add({ ...e, sequence: ++seq, state: e.state === 'needs_review' ? 'needs_review' : 'waiting', next_attempt_at: 0 }); added++
    }
    s('meta').put(seq, 'last_sequence'); return added
  })
  changed(); void sync(true); return n
}
export function startSync() {
  const go = () => { void sync(true) }
  addEventListener('online', go); addEventListener('offline', () => { reason = OFFLINE; changed() })
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void sync() })
  setInterval(() => { if (!document.hidden) void sync() }, 60000)
  go()
}
