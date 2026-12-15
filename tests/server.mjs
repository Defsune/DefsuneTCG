// Test only. Imitates the Supabase login, data and storage addresses, backed by a real Postgres with the real security rules.
import http from 'node:http'; import crypto from 'node:crypto'; import { spawn } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path'
const DB = process.env.DB ?? 'app', PORT = +(process.env.PORT ?? 8787), DIST = process.env.DIST, FILES = process.env.FILES ?? '/tmp/photos-' + DB; fs.mkdirSync(FILES, { recursive: true })
const secret = 'test', OWNER = { id: '00000000-0000-0000-0000-000000000001', email: 'owner@example.com', password: 'correct-horse' }, OTHER = { id: '00000000-0000-0000-0000-000000000002', email: 'other@example.com', password: 'correct-horse' }
const st = { factors: {}, refresh: new Map(), fault: null, ttl: 3600, calls: 0, lastCode: '' }
const b64 = x => Buffer.from(x).toString('base64url')
const jwt = (u, aal) => { const b = b64('{"alg":"HS256"}') + '.' + b64(JSON.stringify({ sub: u.id, aal, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + st.ttl })); return b + '.' + crypto.createHmac('sha256', secret).update(b).digest('base64url') }
const read = h => { const t = (h.authorization ?? '').slice(7).split('.'); if (t.length !== 3 || crypto.createHmac('sha256', secret).update(t[0] + '.' + t[1]).digest('base64url') !== t[2]) return null; const c = JSON.parse(Buffer.from(t[1], 'base64url')); return c.exp < Date.now() / 1000 ? null : c }
const session = (u, aal) => { const r = crypto.randomUUID(); st.refresh.set(r, [u, aal]); return { access_token: jwt(u, aal), refresh_token: r, expires_in: st.ttl, expires_at: Math.floor(Date.now() / 1000) + st.ttl, user: { id: u.id, email: u.email, factors: st.factors[u.id] ?? [] } } }
export const totp = (hex, t = Date.now()) => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(Math.floor(t / 30000))); const h = crypto.createHmac('sha1', Buffer.from(hex, 'hex')).update(b).digest(), o = h[19] & 15; return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0') }
const psql = (sql) => new Promise(ok => { const p = spawn('psql', ['-d', DB, '-qtA', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=verbose'], { env: { ...process.env, PGHOST: '/tmp/pg', PGPORT: '5544', PGUSER: 'postgres' } }); let o = '', e = ''; p.stdout.on('data', d => o += d); p.stderr.on('data', d => e += d); p.on('close', c => ok(c ? { error: e } : { out: o.trim() })); p.stdin.end(sql) })
const lit = s => '$q' + 'z$' + s + '$q' + 'z$'
async function asUser(claims, sql) { const r = await psql(`begin; select set_config('request.jwt.claims', ${lit(JSON.stringify(claims ?? {}))}, true) \\g /dev/null\nset local role ${claims ? 'authenticated' : 'anon'};\n${sql};\ncommit;`)
  if (r.error) { const m = r.error.match(/ERROR:\s+(\w{5}): (.*)/); return { status: m?.[1] === '42501' ? 403 : 400, body: { code: m?.[1], message: m?.[2] ?? r.error } } } return { status: 200, body: JSON.parse(r.out || 'null') } }
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.json': 'application/json', '.svg': 'image/svg+xml' }
http.createServer(async (q, s) => {
  const u = new URL(q.url, 'http://x'), p = u.pathname; const chunks = []; for await (const c of q) chunks.push(c); const raw = Buffer.concat(chunks)
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
  const send = (c, b) => { s.writeHead(c, { 'content-type': 'application/json', ...cors }); s.end(b === undefined ? '' : JSON.stringify(b)) }
  if (q.method === 'OPTIONS') return send(204)
  if (p === '/__control') { Object.assign(st, JSON.parse(raw)); return send(200, { calls: st.calls }) }
  if (p === '/__code') { const f = Object.values(st.factors).flat().at(-1); return send(200, { code: totp(f.hex) }) }
  if (p === '/__sql') { const r = await psql(raw.toString()); return send(r.error ? 400 : 200, r) }
  if (p.startsWith('/auth/') || p.startsWith('/rest/') || p.startsWith('/storage/')) {
    st.calls++; const body = raw.length && q.headers['content-type']?.includes('json') ? JSON.parse(raw) : {}
    const f = st.fault; if (f && p.includes(f.path ?? '/rest/') && f.count > 0 && f.mode !== 'lose_reply') { f.count--; if (f.mode === 'cut') return q.socket.destroy(); return send(f.status, { message: 'test fault' }) }
    const c = read(q.headers), user = c && [OWNER, OTHER].find(x => x.id === c.sub)
    if (p === '/auth/v1/token') {
      if (u.searchParams.get('grant_type') === 'password') { const x = [OWNER, OTHER].find(x => x.email === body.email && x.password === body.password); return x ? send(200, session(x, 'aal1')) : send(400, { error_code: 'invalid_credentials' }) }
      const r = st.refresh.get(body.refresh_token); if (!r) return send(400, { error_code: 'refresh_token_not_found' }); st.refresh.delete(body.refresh_token); return send(200, session(...r))
    }
    if (p.startsWith('/auth/')) {
      if (!user) return send(401, { error_code: 'no_authorization' }); const list = st.factors[user.id] ??= []
      if (p === '/auth/v1/user') return send(200, { ...user, password: undefined, factors: list.map(({ hex, ...f }) => f) })
      if (p === '/auth/v1/logout') { for (const [k, v] of st.refresh) if (v[0] === user) st.refresh.delete(k); return send(204) }
      if (p === '/auth/v1/factors') { const x = { id: crypto.randomUUID(), status: 'unverified', factor_type: 'totp', friendly_name: body.friendly_name, hex: crypto.randomBytes(20).toString('hex') }; list.push(x); return send(200, { id: x.id, type: 'totp', totp: { secret: 'JBSWY3DPEHPK3PXP', qr_code: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#fff"/><path d="M1 1h3v3H1zM6 1h3v3H6zM1 6h3v3H1zM6 6h1v1H6zM8 8h1v1H8z"/></svg>' } }) }
      const m = p.match(/factors\/([^/]+)(?:\/(\w+))?/), x = list.find(y => y.id === m?.[1]); if (!x) return send(404, {})
      if (q.method === 'DELETE') { list.splice(list.indexOf(x), 1); return send(200, {}) }
      if (m[2] === 'challenge') return send(200, { id: crypto.randomUUID() })
      const now = Date.now(); if (![0, -30000, 30000].some(d => totp(x.hex, now + d) === body.code)) return send(422, { error_code: 'mfa_verification_failed' }); x.status = 'verified'; return send(200, session(user, 'aal2'))
    }
    if (q.headers.authorization && !c) return send(401, { message: 'JWT expired' })
    if (p.startsWith('/rest/v1/rpc/')) {
      const fn = p.split('/').pop(); const args = Object.entries(body).map(([k, v]) => `${k} => ${k === 'payload' ? lit(JSON.stringify(v)) + '::jsonb' : lit(String(v))}`).join(', ')
      const set = fn === 'export_rows'; const r = await asUser(c, set ? `select coalesce(jsonb_agg(x), '[]') from public.${fn}(${args}) x` : `select public.${fn}(${args})`)
      if (st.fault?.mode === 'lose_reply' && st.fault.count > 0) { st.fault.count--; return q.socket.destroy() }
      return send(r.status, r.body)
    }
    if (p.startsWith('/rest/v1/')) {
      const t = p.split('/').pop(), ids = u.searchParams.get('id')?.match(/^in\.\((.*)\)$/)?.[1].split(',').map(lit).join(','), from = u.searchParams.get('sequence')?.slice(3), lim = Math.min(+(u.searchParams.get('limit') ?? 1000), 1000), off = +(u.searchParams.get('offset') ?? 0), ord = u.searchParams.get('order')?.replace(/\./g, ' ')
      const r = await asUser(c, `select coalesce(jsonb_agg(to_jsonb(x)), '[]') from (select * from public.${t} ${from ? `where sequence > ${+from}` : ids ? `where id in (${ids})` : ''} ${ord ? 'order by ' + ord : ''} limit ${lim} offset ${off}) x`); return send(r.status, r.body)
    }
    const ok = await asUser(c, `select to_jsonb(private.is_owner())`); if (ok.body !== true) return send(403, { message: 'not allowed' })
    const file = path.join(FILES, crypto.createHash('sha1').update(p.replace(/^\/storage\/v1\/object\/(authenticated\/)?/, '')).digest('hex'))
    if (q.method === 'POST') { if (fs.existsSync(file)) return send(409, {}); fs.writeFileSync(file, raw); return send(200, {}) }
    if (!fs.existsSync(file)) return send(404, {}); s.writeHead(200, cors); return s.end(fs.readFileSync(file))
  }
  if (!DIST) return send(404)
  let file = path.join(DIST, p === '/' ? 'index.html' : p); if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) { s.writeHead(404); return s.end() }
  const h = fs.existsSync(path.join(DIST, '_headers')) ? Object.fromEntries(fs.readFileSync(path.join(DIST, '_headers'), 'utf8').split('\n\n')[0].split('\n').slice(1).filter(Boolean).map(l => { const i = l.indexOf(':'); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] })) : {}
  if (h['Content-Security-Policy']) h['Content-Security-Policy'] = h['Content-Security-Policy'].replace('https://*.supabase.co', `https://*.supabase.co http://localhost:${PORT}`)
  s.writeHead(200, { 'content-type': mime[path.extname(file)] ?? 'application/octet-stream', ...h }); s.end(fs.readFileSync(file))
}).listen(PORT, () => console.log('ready', PORT))
