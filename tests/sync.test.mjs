import { chromium } from 'playwright'; import { spawn, execSync } from 'node:child_process'; import fs from 'node:fs'; import * as esbuild from 'esbuild'
const PORT = 8787, base = `http://localhost:${PORT}`
execSync('bash tests/fresh-db.sh app', { stdio: 'inherit' }); fs.rmSync('/tmp/sync', { recursive: true, force: true }); fs.mkdirSync('/tmp/sync/dist', { recursive: true })
await esbuild.build({ stdin: { contents: `import * as a from './src/lib/auth';import * as s from './src/lib/sync';import * as i from './src/lib/idb';window.T={...a,...s,...i}`, resolveDir: '.', loader: 'ts' }, bundle: true, outfile: '/tmp/sync/dist/t.js', format: 'iife' })
fs.writeFileSync('/tmp/sync/dist/index.html', '<!doctype html><script src="/t.js"></script>')
const srv = spawn('node', ['tests/server.mjs'], { env: { ...process.env, DB: 'app', PORT, DIST: '/tmp/sync/dist' }, stdio: ['ignore', 'pipe', 'inherit'] }); await new Promise(r => srv.stdout.once('data', r))
const ctl = b => fetch(base + '/__control', { method: 'POST', body: JSON.stringify(b) }).then(r => r.json()), sql = async q => { const r = await (await fetch(base + '/__sql', { method: 'POST', body: q })).json(); if (r.error) throw new Error(r.error); return r.out }
let n = 0; const ok = (c, t) => { if (!c) { console.log('FAIL  ' + t); process.exit(1) } n++; console.log('pass  ' + t) }
const open = async name => { const c = await chromium.launchPersistentContext('/tmp/sync/' + name, { headless: true }); const p = c.pages()[0] ?? await c.newPage(); await p.goto(base); return { c, p } }
const login = async p => { const f = await p.evaluate(async b => { await T.setMeta('config', { url: b, key: 'sb_publishable_test' }); await T.signIn('owner@example.com', 'correct-horse'); const v = (await T.factors()).find(x => x.status === 'verified'); return v?.id ?? (await T.enroll('Phone')).id }, base); const { code } = await (await fetch(base + '/__code')).json(); await p.evaluate(([f, c]) => T.verify(f, c), [f, code]) }
const buy = (p, id, cents, n = 1) => p.evaluate(async ([id, cents, n, v]) => { const items = Array.from({ length: n }, (_, i) => ({ item_id: n === 1 ? id : id.slice(0, -1) + i, line_id: crypto.randomUUID(), item_kind: 'card', card_version_id: v, condition_code: 'NM', amount_minor: cents })); await T.record('transaction.record', { id: crypto.randomUUID(), kind: 'purchase', occurred_on: '2026-12-01', items_in: items }, { label: 'Purchase', touches: items.map(i => i.item_id) }) }, [id, cents, n, V])
const sell = (p, id, cents) => p.evaluate(([id, cents]) => T.record('transaction.record', { id: crypto.randomUUID(), kind: 'sale', occurred_on: '2026-12-10', items_out: [{ item_id: id, line_id: crypto.randomUUID(), amount_minor: cents }] }, { label: 'Sale', touches: [id] }), [id, cents])
const edit = (p, id, b, c) => p.evaluate(([id, b, c]) => T.record('record.edit', { table: 'inventory_items', key: id, base: b, changes: c }, { label: 'Edit', touches: [id] }), [id, b, c])
const q = p => p.evaluate(() => T.queue()), sync = p => p.evaluate(async () => { await navigator.locks.request('defsunetcg-sync', () => {}); await T.sync(true); await navigator.locks.request('defsunetcg-sync', () => {}) }), stat = p => p.evaluate(() => T.status())
const V = await sql("select md5('v1')::uuid"), id = k => `00000000-0000-4000-8000-0000000000${k}`
let A = await open('phone'), B = await open('computer'); await login(A.p); await login(B.p)

console.log('\nPending changes cannot disappear')
await A.c.setOffline(true); await buy(A.p, id('a1'), 5000); await sell(A.p, id('a1'), 8000); await edit(A.p, id('a1'), { notes: null }, { notes: 'sold offline' }).catch(() => {})
ok((await q(A.p)).length === 3 && (await stat(A.p)).state === 'offline', 'purchase, sale and edit saved offline; status says Offline')
execSync("pkill -9 -f '[u]ser-data-dir=/tmp/sync/phone' || true"); await new Promise(r => setTimeout(r, 800))
A = await open('phone'); await sync(A.p)
ok((await q(A.p)).length === 0 && (await sql('select count(*) from transactions')) === '2', 'nothing lost after a force close: both transactions reach the cloud')
ok((await sql(`select realised_profit_cents from item_profit where item_id='${id('a1')}'`)) === '3000', 'sale profit is correct: 80 - 50 = 30 euros')
await ctl({ fault: { mode: 'fail', status: 503, count: 2 } }); await buy(A.p, id('b1'), 1000); await new Promise(r => setTimeout(r, 400))
let e = (await q(A.p))[0]; ok(e?.state === 'waiting' && e.attempts >= 1 && e.next_attempt_at > Date.now() && e.last_error === 'server_busy', 'server error: change stays queued with attempt count, reason and next retry time')
await ctl({ fault: null }); await sync(A.p); ok((await q(A.p)).length === 0, 'it is sent on the next retry')
await ctl({ fault: { mode: 'fail', status: 402, count: 99 } }); await buy(A.p, id('b2'), 1000); await new Promise(r => setTimeout(r, 400)); let s = await stat(A.p)
ok(s.state === 'error' && s.reason === 'free_limit' && s.waiting === 1, 'free limit reached: change stays on the device and the cause is shown'); await ctl({ fault: null }); await sync(A.p)
await A.p.evaluate(() => T.tx(['meta'], 'readwrite', async s => { const x = await T.req(s('meta').get('session')); s('meta').put({ ...x, expires_at: 1, refresh_token: 'gone' }, 'session') })); await buy(A.p, id('b3'), 1000); await new Promise(r => setTimeout(r, 400)); s = await stat(A.p)
ok(s.reason === 'login_needed' && s.waiting === 1, 'login expired: queue kept, login requested'); await login(A.p); await sync(A.p); ok((await q(A.p)).length === 0, 'the queue continues after logging in again')
const before = (await q(A.p)).length; const r = await A.p.evaluate(async () => { const put = IDBObjectStore.prototype.add; IDBObjectStore.prototype.add = function () { throw new DOMException('full', 'QuotaExceededError') }; try { await T.record('expense.record', {}, { label: 'x' }); return 'saved' } catch (e) { return e.name } finally { IDBObjectStore.prototype.add = put } })
ok(r === 'QuotaExceededError' && (await q(A.p)).length === before, 'device storage full: saving fails openly, never a false success')

console.log('\nRetries cannot create duplicates')
let t0 = +(await sql('select count(*) from transactions')); await ctl({ fault: { mode: 'lose_reply', count: 9 } }); await buy(A.p, id('c1'), 1000); await new Promise(r => setTimeout(r, 600))
ok((await q(A.p)).length === 1 && +(await sql('select count(*) from transactions')) === t0 + 1, 'cloud saved it but the reply was lost: the device still keeps it'); await ctl({ fault: null }); await sync(A.p)
ok((await q(A.p)).length === 0 && +(await sql('select count(*) from transactions')) === t0 + 1, 'retry is recognised: still one purchase')
await ctl({ fault: { mode: 'lose_reply', count: 9 } }); await buy(A.p, id('c2'), 1000); await new Promise(r => setTimeout(r, 500)); execSync("pkill -9 -f '[u]ser-data-dir=/tmp/sync/phone' || true"); await new Promise(r => setTimeout(r, 800)); await ctl({ fault: null }); A = await open('phone'); await sync(A.p)
ok((await q(A.p)).length === 0 && +(await sql('select count(*) from transactions')) === t0 + 2, 'same, with the app killed in between: still one purchase')
const A2 = await A.c.newPage(); await A2.goto(base); await ctl({ fault: null }); await A.c.setOffline(true); for (let i = 0; i < 20; i++) await buy(A.p, crypto.randomUUID(), 100); await A.c.setOffline(false); t0 = +(await sql('select count(*) from transactions')); await Promise.all([sync(A.p), sync(A2), sync(A.p), sync(A2)]); await sync(A.p)
ok((await q(A.p)).length === 0 && +(await sql('select count(*) from transactions')) === t0 + 20 && (await sql("with l as (select * from sync_operations order by first_received_at desc limit 20) select max(receive_count) || ',' || bool_and(ok) from (select receive_count, device_sequence > coalesce(lag(device_sequence) over (order by first_received_at), 0) ok from l) z")) === '1,true', '20 queued purchases with two tabs open: each sent exactly once, in order'); await A2.close()
const file = await (async () => { await A.c.setOffline(true); await buy(A.p, id('e1'), 4200); return A.p.evaluate(async () => (await T.exportQueue()).text()) })()
ok(await B.p.evaluate(f => T.importQueue(f), file) === 1, 'unsynced changes exported as a file and opened on the computer'); await sync(B.p); await A.c.setOffline(false); t0 = +(await sql('select count(*) from transactions')); await sync(A.p)
ok((await q(A.p)).length === 0 && +(await sql('select count(*) from transactions')) === t0 && (await sql(`select count(*) from inventory_items where id='${id('e1')}'`)) === '1', 'phone then syncs the same change: no duplicate')

console.log('\nConflicts are detected and kept for review')
await sync(A.p); await sync(B.p); const item = (p, i) => p.evaluate(async i => (await T.records('inventory_items')).find(x => x.id === i), i)
ok((await item(B.p, id('b1')))?.acquisition_price_cents === 1000, 'a card added on the phone appears on the computer')
await A.c.setOffline(true); await B.c.setOffline(true); await sell(A.p, id('b1'), 3000); await sell(B.p, id('b1'), 3500); await A.c.setOffline(false); await sync(A.p); await B.c.setOffline(false); await sync(B.p); e = (await q(B.p))[0]
ok((await q(A.p)).length === 0 && e?.state === 'needs_review' && e.review.code === 'ITEM_ALREADY_LEFT' && e.payload.items_out[0].amount_minor === 3500, 'same card sold offline on both: first stands, second is kept in full for review'); ok((await stat(B.p)).state === 'error', 'status says Synchronization error')
await buy(B.p, id('f1'), 700); await edit(B.p, id('b1'), { notes: null }, { notes: 'x' }); await new Promise(r => setTimeout(r, 500)); let all = await q(B.p)
ok(all.length === 2 && all[1].state === 'waiting', 'unrelated changes continue; a later change to the disputed card waits'); for (const x of all) if (x.state === 'needs_review') await B.p.evaluate(q => T.dismiss(q), x.sequence); await sync(B.p); ok((await q(B.p)).length === 0, 'after your decision the rest is sent')
await edit(A.p, id('b2'), { notes: null }, { notes: 'phone' }); await sync(A.p); await edit(B.p, id('b2'), { notes: null }, { notes: 'computer' }); await sync(B.p); e = (await q(B.p))[0]
ok(e?.review?.kind === 'conflict' && (await sql("select cloud_value::text||device_value::text from sync_conflicts where resolution is null")) === '"phone""computer"', 'same field edited differently: both versions kept, neither overwritten')
await edit(A.p, id('b3'), { notes: null }, { notes: 'note' }); await sync(A.p); for (const x of await q(B.p)) await B.p.evaluate(q => T.dismiss(q), x.sequence); await edit(B.p, id('b3'), { asking_price_cents: null }, { asking_price_cents: 2500 }); await sync(B.p)
ok((await sql(`select notes||asking_price_cents from inventory_items where id='${id('b3')}'`)) === 'note2500', 'different fields edited: both kept automatically')
await sync(A.p); await sync(B.p); const dump = p => p.evaluate(async () => JSON.stringify((await Promise.all(['inventory_items', 'transactions', 'ledger_entries', 'card_copies'].map(t => T.records(t)))).map(r => r.length)))
const cloud = JSON.stringify((await sql("select (select count(*) from inventory_items)||','||(select count(*) from transactions)||','||(select count(*) from ledger_entries)||','||(select count(*) from card_copies)")).split(',').map(Number)); ok(await dump(A.p) === cloud && await dump(B.p) === cloud, 'phone, computer and cloud hold the same records')
console.log(`\nOFFLINE TESTS PASSED: ${n}`); await A.c.close(); await B.c.close(); srv.kill(); process.exit(0)
