// Small IndexedDB layer. Every write resolves only after the browser reports the data is on disk.
const NAME = 'defsunetcg', VERSION = 1
export type Store = 'meta' | 'records' | 'queue' | 'receipts' | 'files'
let opening: Promise<IDBDatabase> | null = null

export function openDb(): Promise<IDBDatabase> {
  return (opening ??= new Promise((ok, fail) => {
    const r = indexedDB.open(NAME, VERSION)
    r.onupgradeneeded = () => {
      const db = r.result
      db.createObjectStore('meta')                                                 // session, device id, last change number
      db.createObjectStore('records', { keyPath: ['table', 'key'] })               // copy of cloud records
      const q = db.createObjectStore('queue', { keyPath: 'sequence' })             // changes not yet confirmed
      q.createIndex('operation_id', 'operation_id', { unique: true })
      db.createObjectStore('receipts', { keyPath: 'operation_id' })                // what the cloud confirmed
      db.createObjectStore('files', { keyPath: 'sha256' })                         // photographs waiting to upload
    }
    r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); opening = null }; ok(r.result) }
    r.onerror = () => { opening = null; fail(r.error) }
  }))
}

/** Runs one all-or-nothing transaction. Rejects if anything fails, so the screen never shows a false success. */
export async function tx<T>(stores: Store[], mode: IDBTransactionMode, work: (get: (s: Store) => IDBObjectStore) => Promise<T> | T): Promise<T> {
  const db = await openDb()
  const t = db.transaction(stores, mode, { durability: 'strict' })
  const done = new Promise<void>((ok, fail) => {
    t.oncomplete = () => ok()
    t.onabort = () => fail(t.error ?? new Error('NOT_SAVED'))
  })
  done.catch(() => {})
  let value: T
  try { value = await work(s => t.objectStore(s)) } catch (e) { try { t.abort() } catch { /* already ended */ } throw e }
  await done
  return value
}
export const req = <T>(r: IDBRequest<T>) => new Promise<T>((ok, fail) => { r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error) })
export const getMeta = <T>(k: string) => tx(['meta'], 'readonly', s => req(s('meta').get(k)) as Promise<T | undefined>)
export const setMeta = (k: string, v: unknown) => tx(['meta'], 'readwrite', s => { v === undefined ? s('meta').delete(k) : s('meta').put(v, k) })
