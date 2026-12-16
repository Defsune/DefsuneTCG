// Small SVG charts in the app's own colours. Each has a hover or tap readout and the same numbers as a table.
import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { eur, short } from '../ui'
export type Series = { name: string; color: string; values: number[] }
function ticks(lo: number, hi: number) { const span = (hi - lo) || 1, raw = span / 3, mag = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map(x => x * mag).find(x => x >= raw)!, a = Math.floor(lo / step) * step, out: number[] = []; for (let v = a; v < hi + step * .999; v += step) out.push(Math.round(v)); return out }
export function Chart({ title, labels, full = labels, series, kind, height = 200, head = 'Month', children }: { head?: string } & { title: string; labels: string[]; full?: string[]; series: Series[]; kind: 'line' | 'bar' | 'signed'; height?: number; children?: ReactNode }) {
  const box = useRef<HTMLDivElement>(null), [w, setW] = useState(600), [at, setAt] = useState<number | null>(null)
  useEffect(() => { const o = new ResizeObserver(([e]) => setW(Math.max(220, e.contentRect.width))); o.observe(box.current!); return () => o.disconnect() }, [])
  const all = series.flatMap(s => s.values), n = labels.length, t = ticks(Math.min(0, ...all), Math.max(1, ...all)), lo = t[0], hi = t[t.length - 1], L = 46, R = 8, T = 8, B = 24, W = w - L - R, H = height - T - B, y = (v: number) => T + H * (1 - (v - lo) / (hi - lo)), slot = W / n, x = (i: number) => kind === 'line' ? L + (n > 1 ? i * W / (n - 1) : W / 2) : L + slot * (i + .5)
  const every = Math.ceil(n / Math.max(2, Math.floor(W / 44))), bw = Math.min(22, Math.max(3, (slot * .68 - 2 * (series.length - 1)) / series.length))
  const bar = (cx: number, v: number) => { const a = y(0), b = y(v), h = Math.abs(a - b), r = Math.min(4, h, bw / 2), x0 = cx - bw / 2, x1 = cx + bw / 2, d = v >= 0 ? 1 : -1; return h < .5 ? '' : `M${x0} ${a}V${b + d * r}Q${x0} ${b} ${x0 + r} ${b}H${x1 - r}Q${x1} ${b} ${x1} ${b + d * r}V${a}Z` }
  const move = (e: PointerEvent) => { const px = e.clientX - e.currentTarget.getBoundingClientRect().left - L; setAt(Math.min(n - 1, Math.max(0, kind === 'line' ? Math.round(px / (W / Math.max(1, n - 1))) : Math.floor(px / slot)))) }
  const last = at ?? n - 1
  return <figure className="chart"><div className="row between readout"><figcaption><h2>{title}</h2></figcaption>{children}</div>
    <div className="row small legend" aria-live="off"><span className="muted">{full[last]}</span>{series.map(s => <span key={s.name} className="row key"><i style={{ background: kind === 'signed' ? (s.values[last] < 0 ? 'var(--loss)' : s.color) : s.color }} />{s.name} <strong className="num">{eur(s.values[last], kind === 'signed')}</strong></span>)}</div>
    <div ref={box}><svg width={w} height={height} role="img" aria-label={`${title}. ${series.map(s => `${s.name}: ${full[0]} ${eur(s.values[0])}, ${full[n - 1]} ${eur(s.values[n - 1])}`).join('. ')}`} onPointerMove={move} onPointerDown={move} onPointerLeave={() => setAt(null)} style={{ display: 'block', touchAction: 'pan-y' }}>
      {t.map(v => <g key={v}><path d={`M${L} ${y(v)}H${w - R}`} stroke={v === 0 ? 'var(--line-accent)' : 'var(--line)'} /><text x={L - 8} y={y(v) + 4} textAnchor="end">{short(v)}</text></g>)}
      {labels.map((l, i) => (n - 1 - i) % every === 0 && <text key={i} x={x(i)} y={height - 6} textAnchor={kind === 'line' && i === n - 1 ? 'end' : kind === 'line' && i === 0 ? 'start' : 'middle'}>{l}</text>)}
      {at != null && (kind === 'line' ? <path d={`M${x(at)} ${T}V${T + H}`} stroke="var(--line-accent)" /> : <rect x={L + slot * at} y={T} width={slot} height={H} fill="var(--active)" />)}
      {kind === 'line' ? series.map((s, k) => { const d = s.values.map((v, i) => `${i ? 'L' : 'M'}${x(i)} ${y(v)}`).join(''); return <g key={s.name}>{k === 0 && <path d={`${d}V${y(0)}H${x(0)}Z`} fill={s.color} fillOpacity=".09" />}<path d={d} fill="none" stroke={s.color} strokeWidth="2" strokeLinejoin="round" strokeDasharray={k ? '5 5' : undefined} /><circle cx={x(last)} cy={y(s.values[last])} r="4.5" fill={s.color} stroke="var(--panel)" strokeWidth="2" /></g> })
        : series.map((s, k) => s.values.map((v, i) => <path key={k + '-' + i} d={bar(x(i) + (k - (series.length - 1) / 2) * (bw + 2), v)} fill={kind === 'signed' && v < 0 ? 'var(--loss)' : s.color} />))}</svg></div>
    <details className="small"><summary>Show as a table</summary><div className="scroll"><table><thead><tr><th>{head}</th>{series.map(s => <th key={s.name}>{s.name}</th>)}</tr></thead><tbody>{full.map((l, i) => <tr key={l}><td>{l}</td>{series.map(s => <td key={s.name}>{eur(s.values[i])}</td>)}</tr>)}</tbody></table></div></details></figure>
}
/** Ranked amounts. One colour, because length already carries the value. */
export function Bars({ rows, empty }: { rows: [name: string, cents: number, detail?: string][]; empty: string }) {
  const top = Math.max(1, ...rows.map(r => Math.abs(r[1]))); if (!rows.length) return <p className="muted">{empty}</p>
  return <div className="stack" style={{ gap: 14 }}>{rows.map(([n, v, d]) => <div key={n}><div className="row between" style={{ flexWrap: 'nowrap' }}><span>{n}{d && <span className="small slate"> {d}</span>}</span><strong className="num">{eur(v)}</strong></div><div className="bar" style={{ marginTop: 6 }}><div style={{ width: Math.max(1, 100 * Math.abs(v) / top) + '%', background: v < 0 ? 'var(--loss)' : 'var(--chart-1)' }} /></div></div>)}</div>
}
