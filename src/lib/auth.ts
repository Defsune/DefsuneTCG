// Talks to Supabase Auth over HTTPS. Only the public (publishable) key is ever present in the app.
import { getMeta, setMeta } from './idb'
export type Config = { url: string; key: string }
export type Session = { access_token: string; refresh_token: string; expires_at: number; user: { id: string; email: string } }
export type Factor = { id: string; status: 'verified' | 'unverified'; factor_type: string; friendly_name?: string }
export class AppError extends Error { constructor(public code: string, message: string) { super(message) } }
export const OFFLINE = 'offline', LOGIN = 'login_needed'

export const claims = (s: Session) => JSON.parse(atob(s.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))) as { aal: string; sub: string }
export const isComplete = (s?: Session | null) => !!s && claims(s).aal === 'aal2'

/** A secret key must never be pasted into the app. */
export function checkConfig(url: string, key: string): Config {
  const u = url.trim().replace(/\/+$/, ''), k = key.trim()
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(u) && !/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(u)) throw new AppError('bad_url', 'Use the address that ends in .supabase.co')
  let role = ''
  try { role = JSON.parse(atob(k.split('.')[1] ?? '')).role } catch { /* not an old-style key */ }
  if (k.startsWith('sb_secret_') || role === 'service_role') throw new AppError('secret_key', 'That is a secret key. Use the publishable key instead, and keep the secret key out of the app.')
  if (!k.startsWith('sb_publishable_') && role !== 'anon') throw new AppError('bad_key', 'Use the publishable key from your project’s API settings.')
  return { url: u, key: k }
}
export async function loadConfig(): Promise<Config | null> {
  const saved = await getMeta<Config>('config')
  if (saved) return saved
  try {
    const c = await (await fetch('./config.json', { cache: 'no-store' })).json()
    if (c.url && c.key) { const ok = checkConfig(c.url, c.key); await setMeta('config', ok); return ok }
  } catch { /* offline, or not filled in */ }
  return null
}

export async function call(path: string, o: { method?: string; body?: unknown; token?: string; headers?: Record<string, string> } = {}): Promise<{ status: number; body: any }> {
  const c = await getMeta<Config>('config')
  if (!c) throw new AppError('no_config', 'Connect your Supabase project first')
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 20000)
  try {
    const r = await fetch(c.url + path, {
      method: o.method ?? (o.body === undefined ? 'GET' : 'POST'), signal: stop.signal, cache: 'no-store',
      headers: { apikey: c.key, 'content-type': 'application/json', ...(o.token ? { authorization: `Bearer ${o.token}` } : {}), ...o.headers },
      body: o.body === undefined ? undefined : JSON.stringify(o.body)
    })
    const text = await r.text()
    return { status: r.status, body: text ? JSON.parse(text) : null }
  } catch { throw new AppError(OFFLINE, 'No connection') } finally { clearTimeout(timer) }
}
const fail = (b: any, fallback: string) => {
  const code = b?.error_code ?? b?.code ?? 'failed'
  const text: Record<string, string> = {
    invalid_credentials: 'The email or password is not correct.', mfa_verification_failed: 'That code is not correct. Wait for the next one and try again.',
    over_request_rate_limit: 'Too many attempts. Wait a few minutes, then try again.'
  }
  return new AppError(code, text[code] ?? fallback)
}
const keep = async (b: any): Promise<Session> => {
  const s: Session = { access_token: b.access_token, refresh_token: b.refresh_token, expires_at: b.expires_at ?? Math.floor(Date.now() / 1000) + b.expires_in, user: { id: b.user.id, email: b.user.email } }
  await setMeta('session', s); await setMeta('login_needed', undefined); return s
}
export const getSession = () => getMeta<Session>('session')

export async function signIn(email: string, password: string) {
  const r = await call('/auth/v1/token?grant_type=password', { body: { email, password } })
  if (r.status !== 200) throw fail(r.body, 'Login did not work. Try again.')
  return keep(r.body)
}
/** Returns a valid token, renewing it when needed. Only one tab renews at a time. */
export async function token(): Promise<string> {
  return navigator.locks.request('defsunetcg-auth', async () => {
    const s = await getSession()
    if (!s) throw new AppError(LOGIN, 'Log in to sync')
    if (s.expires_at - 60 > Date.now() / 1000) return s.access_token
    const r = await call('/auth/v1/token?grant_type=refresh_token', { body: { refresh_token: s.refresh_token } })
    if (r.status === 200) return (await keep(r.body)).access_token
    if (r.status >= 500 || r.status === 429) throw new AppError(OFFLINE, 'The server is busy')
    await setMeta('login_needed', true)
    throw new AppError(LOGIN, 'Log in to sync')
  })
}
export async function factors(): Promise<Factor[]> {
  const r = await call('/auth/v1/user', { token: await token() })
  if (r.status !== 200) throw fail(r.body, 'Could not load your login settings.')
  return (r.body.factors ?? []).filter((f: Factor) => f.factor_type === 'totp')
}
export async function enroll(name: string): Promise<{ id: string; qr: string; secret: string }> {
  const t = await token()
  for (const f of await factors()) if (f.status === 'unverified') await call(`/auth/v1/factors/${f.id}`, { method: 'DELETE', token: t })
  const r = await call('/auth/v1/factors', { token: t, body: { factor_type: 'totp', friendly_name: name } })
  if (r.status !== 200) throw fail(r.body, 'Could not start the authenticator setup.')
  const q: string = r.body.totp.qr_code
  return { id: r.body.id, secret: r.body.totp.secret, qr: q.startsWith('data:') ? q : 'data:image/svg+xml;utf-8,' + encodeURIComponent(q) }
}
export async function verify(factorId: string, code: string) {
  const t = await token()
  const c = await call(`/auth/v1/factors/${factorId}/challenge`, { method: 'POST', token: t, body: {} })
  if (c.status !== 200) throw fail(c.body, 'Could not check the code.')
  const r = await call(`/auth/v1/factors/${factorId}/verify`, { token: t, body: { challenge_id: c.body.id, code: code.replace(/\s/g, '') } })
  if (r.status !== 200) throw fail(r.body, 'That code is not correct.')
  return keep(r.body)
}
export async function isOwner(): Promise<boolean> {
  const r = await call('/rest/v1/app_owner?select=user_id', { token: await token() })
  if (r.status !== 200) throw fail(r.body, 'Could not check your access.')
  return r.body.length === 1
}
export async function endSession(everywhere: boolean) {
  const t = await token()
  const r = await call(`/auth/v1/logout?scope=${everywhere ? 'global' : 'local'}`, { method: 'POST', token: t, body: {} })
  if (r.status >= 400 && r.status !== 401) throw fail(r.body, 'Could not sign out. Try again.')
}
