// What a buyer may see: the cards and their selling prices. Cost, profit and notes stay private unless you choose to add them for yourself.
import { useState } from 'react'
import { saveFile } from '../lib/vault'
import { currentSpace, isTest, useBook } from '../lib/store'
import { photos, type Photo } from '../lib/device'
import { photoRank } from '../lib/store'
import { local, usePictures } from '../lib/pictures'
import { LOGO, Note, copy, eur } from '../ui'
import type { Item } from './parts'
export type Lot = { items: { item: Item; price: number | null; off?: number }[]; discount: number; shipping?: number; inside?: { cost: number | null; profit: number | null; market?: number } }
const about = (i: Item) => [i.set, i.number, i.condition, i.language, !['', 'Normal', 'Holo'].includes(i.finish) && i.finish].filter(Boolean).join(', '), total = (l: Lot) => l.items.reduce((a, x) => a + (x.price ?? 0) - (x.off ?? 0), 0) - l.discount + (l.shipping ?? 0)
export function lotText(l: Lot, withInside = false) {
  return ['DEFSUNETCG', `${l.items.length} ${l.items.length === 1 ? 'item' : 'items'}`, '', ...l.items.map(({ item, price, off }) => `• ${item.name} (${about(item)})${price == null ? '' : `: ${eur(price - (off ?? 0))}${off ? ` (was ${eur(price)})` : ''}`}`), '', ...(l.discount ? [`Discount: ${eur(-l.discount)}`] : []), ...(l.shipping ? [`Shipping: ${eur(l.shipping)}`] : []), `Total: ${eur(total(l))}`, ...(withInside && l.inside ? ['', `My cost: ${l.inside.cost == null ? 'unknown' : eur(l.inside.cost)}`, `My profit: ${eur(l.inside.profit, true)}`] : [])].join('\n')
}
const load = (src: string) => new Promise<HTMLImageElement | null>(ok => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src })
/** Draws the same summary as one picture, with the card images that are on this phone. */
async function lotImage(l: Lot, own: Map<string, Blob>): Promise<Blob> {
  const W = 1080, R = 190, list = l.items.slice(0, 40), foot = 130 + (l.discount ? 56 : 0) + (l.shipping ? 56 : 0) + (l.items.length > 40 ? 50 : 0), H = 190 + list.length * R + foot, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d')!, font = (w: number, s: number) => { g.font = `${w} ${s}px Outfit, Inter, sans-serif` }, fit = (t: string, w: number) => { if (g.measureText(t).width <= w) return t; while (t && g.measureText(t + '…').width > w) t = t.slice(0, -1); return t + '…' }
  g.fillStyle = '#050B19'; g.fillRect(0, 0, W, H); const logo = await load(LOGO); if (logo) g.drawImage(logo, 48, 36, 112, 112); font(700, 46); g.fillStyle = '#EAF6FF'; g.fillText('DEFSUNE', 184, 108); const w = g.measureText('DEFSUNE').width; g.fillStyle = '#5BC8E0'; g.fillText('TCG', 184 + w, 108); font(500, 30); g.fillStyle = '#9DB9D4'; g.textAlign = 'right'; g.fillText(`${l.items.length} ${l.items.length === 1 ? 'item' : 'items'}`, W - 48, 106); g.textAlign = 'left'
  for (const [n, { item, price, off }] of list.entries()) {
    const y = 180 + n * R; g.fillStyle = '#0A1729'; g.beginPath(); g.roundRect(36, y, W - 72, R - 16, 20); g.fill(); const mine = own.get(item.id), u = mine ? URL.createObjectURL(mine) : local(item)?.url, pic = u ? await load(u) : null
    if (pic) { const h = R - 40, pw = Math.min(h * .78, h * pic.width / pic.height); g.save(); g.beginPath(); g.roundRect(56, y + 12, pw, h, 8); g.clip(); g.drawImage(pic, 56, y + 12, pw, h); g.restore() } else { g.fillStyle = '#14365A'; g.beginPath(); g.roundRect(56, y + 12, 110, R - 40, 8); g.fill(); font(600, 32); g.fillStyle = '#5BC8E0'; g.textAlign = 'center'; g.fillText(fit(item.number.split('/')[0] || '—', 96), 111, y + 98); g.textAlign = 'left' } if (mine && u) URL.revokeObjectURL(u)
    font(700, 38); g.textAlign = 'right'; g.fillStyle = '#5BC8E0'; const p = price == null ? '' : eur(price - (off ?? 0)), pw = g.measureText(p).width; g.fillText(p, W - 64, y + 80); if (off) { font(500, 26); g.fillStyle = '#7C93AD'; g.fillText(`was ${eur(price)}`, W - 64, y + 120) } g.textAlign = 'left'
    const room = W - 200 - 64 - Math.max(pw, 170) - 24; font(600, 36); g.fillStyle = '#EAF6FF'; g.fillText(fit(item.name, room), 200, y + 66); font(500, 27); g.fillStyle = '#9DB9D4'; g.fillText(fit([item.set, item.number].filter(Boolean).join(' · '), room), 200, y + 106); g.fillText(fit([item.condition, item.language, !['', 'Normal', 'Holo'].includes(item.finish) && item.finish].filter(Boolean).join(' · '), room), 200, y + 142)
  }
  let y = 180 + list.length * R + 30; const row = (n: string, v: string) => { font(500, 32); g.fillStyle = '#9DB9D4'; g.fillText(n, 56, y); g.textAlign = 'right'; g.fillText(v, W - 64, y); g.textAlign = 'left'; y += 56 }; if (l.items.length > 40) { font(500, 28); g.fillStyle = '#9DB9D4'; g.fillText(`And ${l.items.length - 40} more`, 56, y); y += 50 } if (l.discount) row('Discount', eur(-l.discount)); if (l.shipping) row('Shipping', eur(l.shipping))
  font(700, 50); g.fillStyle = '#EAF6FF'; g.fillText('Total', 56, y + 34); g.textAlign = 'right'; g.fillStyle = '#5BC8E0'; g.fillText(eur(total(l)), W - 64, y + 34)
  return new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('NO_IMAGE')), 'image/png'))
}
/** Copy, share as text, or make a picture. */
export function ShareLot({ lot, disabled, choice }: { lot: Lot; disabled?: boolean; choice?: boolean }) {
  usePictures(); const { book } = useBook(), [inside, setInside] = useState(false), [msg, setMsg] = useState<{ tone: 'gain' | 'cyan' | 'loss'; t: string; x?: string } | null>(null), [manual, setManual] = useState(''), [busy, setBusy] = useState(false), shares = 'share' in navigator, text = () => (isTest() ? 'TEST DATA, NOT A REAL OFFER\n\n' : '') + lotText(lot, inside)
  const doCopy = async () => { const m = text(); if (await copy(m)) { setManual(''); setMsg({ tone: 'gain', t: 'Copied.', x: inside ? 'It includes your cost and profit.' : 'Your cost and profit are not in it.' }) } else { setManual(m); setMsg({ tone: 'cyan', t: 'Select the text below to copy it.' }) } }
  const doShare = async () => { try { await navigator.share({ text: text() }) } catch (e) { if ((e as Error).name !== 'AbortError') await doCopy() } }
  const picture = async () => { setBusy(true); setMsg(null); try {
    const all = new Map((await photos(currentSpace()).catch(() => [] as Photo[])).map(p => [p.id, p.blob] as const)), own = new Map<string, Blob>(); for (const { item } of lot.items) { const r = book.by('photos', 'item_id', item.id).filter(x => !x.deleted_at && photoRank(x) < 2).sort((a, b) => photoRank(a) - photoRank(b))[0], b = r && all.get(r.id); if (b) own.set(item.id, b) }
    const b = await lotImage(lot, own), f = new File([b], 'defsunetcg-cards.png', { type: 'image/png' }); if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); setBusy(false); return } catch (e) { if ((e as Error).name === 'AbortError') { setBusy(false); return } } }
    const r = await saveFile('defsunetcg-cards.png', b); setMsg(r === 'saved' ? { tone: 'gain', t: 'Picture saved.', x: 'It is in your Downloads. It shows only the cards and their selling prices.' } : { tone: 'loss', t: 'Picture not saved.', x: 'Use Copy instead.' })
  } catch { setMsg({ tone: 'loss', t: 'The picture could not be made.', x: 'Use Copy instead.' }) } setBusy(false) }
  return <>{msg && <Note tone={msg.tone} title={msg.t}>{msg.x}</Note>}{manual && <textarea className="input" rows={8} readOnly value={manual} onFocus={e => e.target.select()} aria-label="Text to copy" />}{choice && <label className="check"><input type="checkbox" checked={inside} onChange={e => { setInside(e.target.checked); setMsg(null); setManual('') }} /><span>Include my cost and profit<span className="small slate block">Leave this off when you send it to a buyer. It is never in the picture.</span></span></label>}
    <details className="small"><summary>See what the buyer gets</summary><pre className="offer">{text()}</pre></details><div className="row"><button type="button" className="btn" disabled={disabled} onClick={() => void doCopy()}>Copy</button>{shares && <button type="button" className="btn" disabled={disabled} onClick={() => void doShare()}>Share</button>}<button type="button" className="btn" disabled={disabled || busy} onClick={() => void picture()}>{busy ? 'Making…' : 'As a picture'}</button></div></>
}
