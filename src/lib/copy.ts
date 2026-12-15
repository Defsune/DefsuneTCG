// Optional safety copy of the records (not photos) in the private storage of this Claude page. Off until it is switched on.
// It is a copy for recovery, not synchronization: other devices never receive changes from it by themselves.
import * as device from './device'
import { allChanges, currentSpace, isTest, useBook } from './store'
import { useEffect, useState } from 'react'
export type CopyState = { on: boolean; state: 'off' | 'waiting' | 'copying' | 'done' | 'unavailable' | 'full'; at?: number; count?: number }
let s: CopyState = { on: false, state: 'off' }, timer = 0, busy = false
const ls = new Set<() => void>(), set = (c: Partial<CopyState>) => { s = { ...s, ...c }; ls.forEach(f => f()) }
const store = async () => { const c = (window as any).claude; if (!c?.use) return null; return await Promise.race([c.use('db'), new Promise(r => setTimeout(() => r(null), 15000))]).catch(() => null) as any }
const PART = 120_000
function parts(list: device.Change[]) { const out: device.Change[][] = [[]]; let size = 0; for (const c of list) { const n = new TextEncoder().encode(JSON.stringify(c)).length; if (size + n > PART && out[out.length - 1].length) { out.push([]); size = 0 } out[out.length - 1].push(c); size += n } return out }
async function run() {
  if (busy || !s.on || currentSpace() !== 'real') return
  busy = true; set({ state: 'copying' })
  try {
    const db = await store(); if (!db) { set({ state: navigator.onLine ? 'unavailable' : 'waiting' }); return }
    let id = await device.getMeta<string>('device'), gen = await device.getMeta<string>('copy_run'); if (!id) { id = crypto.randomUUID(); await device.setMeta('device', id) } if (!gen) { gen = crypto.randomUUID(); await device.setMeta('copy_run', gen) }
    const list = [...allChanges()], p = parts(list), sentKey = 'copy_parts', sent = (await device.getMeta<{ gen: string; sizes: number[] }>(sentKey)) ?? { gen, sizes: [] }, sizes = sent.gen === gen ? sent.sizes : []
    for (let i = 0; i < p.length; i++) if (sizes[i] !== p[i].length) await db.doc(`copies/${id}/${gen}/p${String(i).padStart(4, '0')}`).set({ changes: JSON.stringify(p[i]) })
    const head = await db.doc(`copies/${id}`).get(), old = head.exists ? head.data() : null
    await db.doc(`copies/${id}`).set({ run: gen, parts: p.length, count: list.length, sha256: await device.sha256(JSON.stringify(list)), at: Date.now() })
    await device.setMeta(sentKey, { gen, sizes: p.map(x => x.length) })
    if (old && old.run !== gen) for (let i = 0; i < old.parts; i++) await db.doc(`copies/${id}/${old.run}/p${String(i).padStart(4, '0')}`).delete().catch(() => {})
    await device.setMeta('copy_at', Date.now()); set({ state: 'done', at: Date.now(), count: list.length })
  } catch (e) { const c = (e as any)?.code; set({ state: c === 'quota_exceeded' ? 'full' : 'waiting' }); if (c !== 'quota_exceeded') { clearTimeout(timer); timer = window.setTimeout(run, 60000) } }
  finally { busy = false; if (s.on && s.state === 'done' && s.count !== allChanges().length) later() }
}
const later = () => { if (!s.on || isTest() || (s.state === 'done' && s.count === allChanges().length)) return; if (s.state !== 'copying') set({ state: 'waiting' }); clearTimeout(timer); timer = window.setTimeout(run, 2500) }
export async function startCopy() { const on = !!(await device.getMeta('copy_on').catch(() => false)); set({ on, state: on ? 'waiting' : 'off', at: await device.getMeta<number>('copy_at').catch(() => undefined) }); if (on) later(); addEventListener('online', later) }
export async function switchCopy(on: boolean) { await device.setMeta('copy_on', on || undefined); set({ on, state: on ? 'waiting' : 'off' }); if (on) void run() }
export async function copies(): Promise<{ id: string; at: number; count: number; here: boolean }[] | null> { const db = await store(); if (!db) return null; const me = await device.getMeta('device'); const q = await db.collection('copies').get(); return q.docs.map((d: any) => ({ id: d.id, at: d.data().at, count: d.data().count, here: d.id === me })).sort((a: any, b: any) => b.at - a.at) }
/** Reads a safety copy back as a normal backup file, so it passes the same checks. */
export async function openCopy(id: string): Promise<Blob> {
  const db = await store(); if (!db) throw new Error('COPY_UNAVAILABLE')
  const h = (await db.doc(`copies/${id}`).get()).data(); if (!h) throw new Error('COPY_UNAVAILABLE'); let list: device.Change[] = []
  for (let i = 0; i < h.parts; i++) { const d = (await db.doc(`copies/${id}/${h.run}/p${String(i).padStart(4, '0')}`).get()).data(); if (!d) throw new Error('DAMAGED_BACKUP'); list.push(...JSON.parse(d.changes)) }
  list = list.slice(0, h.count); if (await device.sha256(JSON.stringify(list)) !== h.sha256) throw new Error('DAMAGED_BACKUP')
  const { Book } = await import('./book'), { replay } = await import('./store')
  return new Blob([JSON.stringify({ app: 'DEFSUNETCG', format: 2, created_at: new Date(h.at).toISOString(), area: 'real', change_count: list.length, changes_sha256: h.sha256, figures: replay(list, new Book()).figures(), photos: [], changes: list })])
}
export function useCopy() { const { version } = useBook(), [, r] = useState(0); useEffect(() => { const f = () => r(n => n + 1); ls.add(f); return () => { ls.delete(f) } }, []); useEffect(() => { if (!isTest()) later() }, [version]); return s }
