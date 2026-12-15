import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import * as auth from '../lib/auth'
import { setMeta } from '../lib/idb'
import { LOGO, Note } from '../ui'
const Entry = ({ title, children, text }: { title: string; text?: string; children: ReactNode }) => <main className="entry"><div><img className="logo" src={LOGO} alt="DEFSUNETCG" /><div className="stack tight center"><h1 style={{ fontSize: 30 }}>{title}</h1>{text && <p className="muted">{text}</p>}</div>{children}</div></main>
function useTask() {
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  const run = async (f: () => Promise<void>) => { setBusy(true); setError(''); try { await f() } catch (e) { setError(e instanceof auth.AppError ? (e.code === auth.OFFLINE ? 'No connection. The first login on a device needs internet.' : e.message) : 'Something went wrong. Try again.') } finally { setBusy(false) } }
  return { busy, run, alert: error && <Note tone="loss" title="Not done.">{error}</Note> }
}
export function Connect({ done }: { done: () => void }) {
  const [url, setUrl] = useState(''), [key, setKey] = useState(''), t = useTask()
  const go = (e: FormEvent) => { e.preventDefault(); void t.run(async () => { await setMeta('config', auth.checkConfig(url, key)); done() }) }
  return <Entry title="Connect your project" text="Link this device to your own Supabase project. You do this once on each device."><form onSubmit={go}>
    <label className="field">Project URL<input type="url" required autoCapitalize="none" autoCorrect="off" value={url} onChange={e => setUrl(e.target.value)} placeholder="https://your-project.supabase.co" /></label>
    <label className="field">Publishable key<input required autoCapitalize="none" autoCorrect="off" autoComplete="off" spellCheck={false} value={key} onChange={e => setKey(e.target.value)} placeholder="sb_publishable_…" /><span className="hint">Find both in Supabase under Project Settings, API Keys. Never paste a secret key here.</span></label>
    {t.alert}<button className="btn primary" disabled={t.busy}>Connect</button></form></Entry>
}
export function Login({ done, notice, reconnect }: { done: () => void; notice?: string; reconnect?: () => void }) {
  const [email, setEmail] = useState(''), [password, setPassword] = useState(''), [show, setShow] = useState(false), t = useTask()
  const go = (e: FormEvent) => { e.preventDefault(); void t.run(async () => { await auth.signIn(email.trim(), password); setPassword(''); done() }) }
  return <Entry title="Log in" text="Private access for the owner."><form onSubmit={go}>{notice && <Note tone="warning" title="Log in again.">{notice}</Note>}
    <label className="field">Email<input type="email" required autoComplete="username" autoCapitalize="none" value={email} onChange={e => setEmail(e.target.value)} /></label>
    <label className="field">Password<input type={show ? 'text' : 'password'} required autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} /></label>
    <label className="row small muted" style={{ minHeight: 32 }}><input type="checkbox" checked={show} onChange={e => setShow(e.target.checked)} style={{ width: 20, height: 20, accentColor: 'var(--cyan)' }} />Show password</label>
    {t.alert}<button className="btn primary" disabled={t.busy}>{t.busy ? 'Checking…' : 'Continue'}</button>{reconnect && <button type="button" className="btn quiet" onClick={reconnect}>Use a different project</button>}</form></Entry>
}
export function SecondStep({ done, cancel }: { done: () => void; cancel: () => void }) {
  const [factor, setFactor] = useState<string>(), [setup, setSetup] = useState<{ qr: string; secret: string }>(), [code, setCode] = useState(''), t = useTask()
  const begin = () => t.run(async () => {
    const ready = (await auth.factors()).find(f => f.status === 'verified')
    if (ready) return setFactor(ready.id)
    const e = await auth.enroll('Authenticator app'); setSetup(e); setFactor(e.id)
  })
  useEffect(() => { void begin() }, [])
  const go = (e: FormEvent) => { e.preventDefault(); void t.run(async () => { await auth.verify(factor!, code); if (!(await auth.isOwner())) throw new auth.AppError('not_owner', 'This account is not the owner of this app.'); done() }).then(() => setCode('')) }
  return <Entry title={setup ? 'Set up the second step' : 'Enter your code'} text={setup ? 'Scan this with an authenticator app, then enter the 6‑digit code it shows.' : 'Open your authenticator app and enter the 6‑digit code.'}><form onSubmit={go}>
    {setup && <><img className="qr" src={setup.qr} alt="QR code for your authenticator app" /><p className="small muted center">Can’t scan it? Enter this key by hand:<br /><span className="secret">{setup.secret}</span></p></>}
    <label className="field code">6-digit code<input required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} value={code} onChange={e => setCode(e.target.value)} /></label>
    {t.alert}<button className="btn primary" disabled={t.busy || !factor}>{t.busy ? 'Checking…' : 'Confirm'}</button>{!factor && !t.busy && <button type="button" className="btn" onClick={() => void begin()}>Try again</button>}<button type="button" className="btn quiet" onClick={cancel}>Use a different account</button></form></Entry>
}
