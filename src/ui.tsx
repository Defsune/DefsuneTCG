import { useEffect, useState, type ReactNode } from 'react'
import { clean } from './nav'
export const PREVIEW: boolean = __PREVIEW__
export const LOGO: string = __LOGO__
export const Icon = ({ d, size = 20 }: { d: string; size?: number }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
export const GO = 'M9 6l6 6-6 6'
const EUR = new Intl.NumberFormat('en-IE', { style: 'currency', currency: 'EUR' }), WHOLE = new Intl.NumberFormat('en-IE', { maximumFractionDigits: 0 }), WHEN = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
export const eur = (cents: number | null | undefined, sign = false) => cents == null ? '—' : (sign && cents > 0 ? '+' : '') + EUR.format(cents / 100 + 0).replace('-', '−')
export const short = (cents: number) => (cents < 0 ? '−' : '') + '€' + (Math.abs(cents) >= 1e6 ? (Math.abs(cents) / 1e5).toFixed(Math.abs(cents) % 1e5 ? 1 : 0) + 'k' : WHOLE.format(Math.abs(cents) / 100))
export const perc = (p: number | null | undefined, sign = true) => p == null ? '—' : (sign && p > 0 ? '+' : '') + p.toFixed(1).replace('-', '−') + '%'
export const tone = (v: number | null | undefined) => v == null || v === 0 ? '' : v > 0 ? 'gain' : 'loss'
export const when = (t?: number) => t ? WHEN.format(t) : 'not yet'
const date = (o: Intl.DateTimeFormatOptions) => { const f = new Intl.DateTimeFormat('en-GB', { ...o, timeZone: 'UTC' }); return (d: string) => f.format(new Date(d.slice(0, 10) + 'T00:00:00Z')) }
export const day = date({ day: 'numeric', month: 'short', year: 'numeric' }), monthName = date({ month: 'long', year: 'numeric' }), monthShort = date({ month: 'short' })
export const to = (id: string) => (PREVIEW ? '#view-' : '#/') + id
export const go = (id: string) => { location.hash = to(id) }
export function useRoute() { const get = () => clean(location.hash.replace(/^#(\/|view-)?/, '')); const [r, set] = useState(get); useEffect(() => { const f = () => { set(get()); scrollTo(0, 0) }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, []); return r }
export function Head({ eyebrow, title, back, children }: { eyebrow?: string; title: string; back?: [string, string]; children?: ReactNode }) { useEffect(() => { document.title = `${title} · DEFSUNETCG` }, [title]); return <div className="row between" style={{ alignItems: 'flex-end' }}><div className="stack tight">{back ? <a className="back" href={to(back[0])}><Icon d="M15 6l-6 6 6 6" size={18} />{back[1]}</a> : eyebrow && <span className="eyebrow">{eyebrow}</span>}<h1>{title}</h1></div>{children}</div> }
export function Note({ tone, title, children }: { tone: 'loss' | 'gain' | 'warning' | 'cyan'; title: string; children?: ReactNode }) { return <div className={`note t-${tone}`} role={tone === 'loss' ? 'alert' : 'status'}><strong>{title}</strong> {children}</div> }
export const Brand = () => <a className="brand" href={to('home')} aria-label="DEFSUNETCG home"><img src={LOGO} alt="" /><span>DEFSUNE<b>TCG</b></span></a>
export function save(blob: Blob, name: string) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 30000) }
export async function copy(text: string) { try { await navigator.clipboard.writeText(text); return true } catch { const t = document.createElement('textarea'); t.value = text; t.style.cssText = 'position:fixed;opacity:0'; document.body.append(t); t.select(); let ok = false; try { ok = document.execCommand('copy') } catch { /* shown to the person instead */ } t.remove(); return ok } }
export const Figure = ({ name, value, c = '', hint }: { name: string; value: ReactNode; c?: string; hint?: ReactNode }) => <div><div className="small muted">{name}</div><div className={'figure ' + c}>{value}</div>{hint && <div className="small slate">{hint}</div>}</div>
export const Seg = <T extends string>({ label, options, value, set }: { label: string; options: readonly (readonly [T, string])[]; value: T; set: (v: T) => void }) => <div className="seg" role="group" aria-label={label}>{options.map(([v, n]) => <button key={v} type="button" aria-pressed={v === value} onClick={() => set(v)}>{n}</button>)}</div>
/** A form without the browser's own submit, which the page service blocks. Its main button and the Enter key both send it. */
export function Form({ send, className, children }: { send: () => void; className?: string; children?: ReactNode }) {
  return <div role="form" className={className} onClick={e => { const b = (e.target as HTMLElement).closest('button'); if (b && b.type === 'submit' && !b.disabled) send() }} onKeyDown={e => { const t = e.target as HTMLElement; if (e.key === 'Enter' && t.tagName === 'INPUT' && !(e as any).nativeEvent.isComposing) { e.preventDefault(); send() } }}>{children}</div>
}
