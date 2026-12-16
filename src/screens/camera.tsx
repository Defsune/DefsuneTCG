// Taking and choosing photos. Inside the Claude page the live camera is blocked, so "Take photo" opens Android's own camera app.
// At the app's own address the live preview is used instead. Either way the photo is shown first and only kept when confirmed.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { makePhoto, type Photo } from '../lib/device'
import { imageUrl, listed, useCards } from '../lib/cards'
import { matchCard } from '../lib/games'
import { CAN_DOWNLOAD, repair, usePicture } from '../lib/pictures'
import { useBook } from '../lib/store'
import { Icon, Note } from '../ui'
import { anyItem, type Item } from './parts'

export const CAMERA = 'M4 8h3l2-3h6l2 3h3v11H4zM12 10a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7', PICTURE = 'M4 5h16v14H4zM8 10h.01M4 16l5-4 4 3 3-2 4 3'
/** True only where a live camera picture can really be shown. */
export const liveCamera = () => { const d = document as any, p = d.permissionsPolicy ?? d.featurePolicy; return !!navigator.mediaDevices?.getUserMedia && (p ? p.allowsFeature('camera') : window.parent === window) }
const size = (n: number) => n >= 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' kB'

export function Live({ shot, fail }: { shot: (f: Blob) => void; fail: (why: string) => void }) {
  const video = useRef<HTMLVideoElement>(null), [ready, setReady] = useState(false)
  useEffect(() => { let s: MediaStream | null = null, off = false; void navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 2560 }, height: { ideal: 1920 } }, audio: false }).then(x => { if (off) return x.getTracks().forEach(t => t.stop()); s = x; video.current!.srcObject = x; void video.current!.play().then(() => setReady(true)) }).catch(e => fail((e as Error).name === 'NotAllowedError' ? 'Camera access was not allowed. Allow it for this site in Chrome, or use Upload image.' : (e as Error).name === 'NotFoundError' ? 'No camera was found. Use Upload image.' : 'The camera could not start. Close other camera apps, or use Upload image.')); return () => { off = true; s?.getTracks().forEach(t => t.stop()) } }, [])
  const snap = () => { const v = video.current!, c = document.createElement('canvas'), h = v.videoHeight, w = Math.min(v.videoWidth, Math.round(h * .76)); c.width = w; c.height = h; c.getContext('2d')!.drawImage(v, (v.videoWidth - w) / 2, 0, w, h, 0, 0, w, h); c.toBlob(b => b && shot(b), 'image/jpeg', .95) }
  return <div className="live"><video ref={video} playsInline muted aria-label="Camera preview" /><span className="frame" aria-hidden="true" /><button type="button" className="shutter" aria-label="Capture" disabled={!ready} onClick={snap} /></div>
}
const HELP = 'Your phone’s camera did not open from this page. Take the picture with your normal Camera app, then come back and tap Upload image. To let this button work, open Android Settings, Apps, then the app you are using now (Chrome or Claude), Permissions, and allow Camera.'
let noLive = false
/** Android gives no error when it refuses to open the camera, so this notices that the page was never left. */
function watchCamera(input: HTMLInputElement, failed: () => void) {
  const began = Date.now(); let over = false
  const end = () => { over = true; clearTimeout(t); removeEventListener('blur', end); document.removeEventListener('visibilitychange', end); input.removeEventListener('change', end); input.removeEventListener('cancel', cancel) }
  const cancel = () => { if (over) return; end(); if (Date.now() - began < 1500) failed() }
  const t = setTimeout(() => { if (!over) { end(); failed() } }, 3500)
  addEventListener('blur', end); document.addEventListener('visibilitychange', end); input.addEventListener('change', end); input.addEventListener('cancel', cancel)
}
type Shot = { photo: Photo; file: Blob; from: 'camera' | 'library' }
/** Opens the camera or the gallery, then hands back a compressed photo together with the original. */
export function usePhoto(done: (s: Shot) => void) {
  const cam = useRef<HTMLInputElement>(null), lib = useRef<HTMLInputElement>(null), [live, setLive] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const read = async (file: Blob, from: Shot['from']) => { setLive(false); setBusy(true); setError(''); try { done({ photo: await makePhoto(file, ''), file, from }) } catch { setError('This photo could not be read. Try another one.') } setBusy(false) }
  const on = (from: Shot['from']) => (e: { target: HTMLInputElement }) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void read(f, from) }
  return { busy, error, live, camera: () => { setError(''); if (!noLive && liveCamera()) return setLive(true); const i = cam.current; if (i) { watchCamera(i, () => setError(HELP)); i.click() } }, library: () => { setError(''); lib.current?.click() }, stop: () => setLive(false),
    view: live && <Live shot={f => void read(f, 'camera')} fail={w => { noLive = true; setLive(false); setError(w + ' Tap Take photo again to try your phone’s own camera app.') }} />, inputs: <><input ref={cam} type="file" accept="image/*" capture="environment" hidden aria-label="Camera" onChange={on('camera')} /><input ref={lib} type="file" accept="image/*" hidden aria-label="Gallery" onChange={on('library')} /></> }
}
export const Saved = ({ p }: { p: Photo }) => <p className="small slate">{p.width} × {p.height}, {p.before && p.before > p.blob.size ? `${size(p.before)} made into ${size(p.blob.size)}` : size(p.blob.size)}</p>
export function Shown({ p, alt = 'Your photo' }: { p: Photo; alt?: string }) { const [u, set] = useState(''); useEffect(() => { const x = URL.createObjectURL(p.blob); set(x); return () => URL.revokeObjectURL(x) }, [p]); return u ? <img className="shown" src={u} alt={alt} /> : null }
/** Take photo and Upload image, with a preview to retake or confirm. */
export function PhotoButtons({ take, busy }: { take: (p: Photo) => void; busy?: boolean }) {
  const [s, setS] = useState<Shot | null>(null), box = useRef<HTMLDialogElement>(null), c = usePhoto(setS), open = !!s || !!c.live
  useEffect(() => { if (open) { if (!box.current!.open) box.current!.showModal(); document.body.style.overflow = 'hidden'; return () => { document.body.style.overflow = '' } } }, [open])
  const close = () => { setS(null); c.stop() }
  return <>{c.inputs}<div className="row pair"><button type="button" className="btn" disabled={busy || c.busy} onClick={c.camera}><Icon d={CAMERA} size={18} />Take photo</button><button type="button" className="btn" disabled={busy || c.busy} onClick={c.library}><Icon d={PICTURE} size={18} />Upload image</button></div>{c.busy && <p className="small muted" role="status">Preparing the photo…</p>}{c.error && <Note tone="loss" title="No photo yet.">{c.error}</Note>}
    {open && <dialog ref={box} className="sheet" aria-label="Photo preview" onCancel={e => { e.preventDefault(); close() }}><div className="sheethead"><div className="row between"><h2>{s ? 'Use this photo?' : 'Take photo'}</h2><button type="button" className="btn quiet" onClick={close}>Cancel</button></div></div><div className="sheetbody photo">{s ? <div className="stack center" style={{ gap: 8 }}><Shown p={s.photo} /><Saved p={s.photo} /></div> : c.view}</div>{s && <div className="sheetfoot pairfoot"><button type="button" className="btn" onClick={() => { const f = s.from; setS(null); f === 'camera' ? c.camera() : c.library() }}>{s.from === 'camera' ? 'Retake' : 'Choose another'}</button><button type="button" className="btn primary" onClick={() => { const p = s.photo; close(); take(p) }}>Use photo</button></div>}</dialog>}</>
}
const NO: Record<string, string> = { coming: 'Saving the official image on your phone…', offline: 'The official image will be saved when you are online.', later: 'The official image is not saved yet. The app tries again by itself.', none: 'No official image exists for this card. Add your own photo below.', blocked: 'No photo yet' }
/** The saved official picture of this exact card at full size, or its number when there is none. */
export function Reference({ i, fallback }: { i: Item; fallback: ReactNode }) { const { p, state, looking } = usePicture(i, true); return p ? <><Zoom src={p.url} alt={`Official image of ${i.name}`} failed={() => void repair(p.key)} /><p className="small slate center">{p.english ? 'Official image, English print' : 'Official image'}. Saved on this phone.{looking ? ` Looking for the ${i.finish} image…` : p.standard ? ` It shows the standard version: no separate image was found for ${i.finish}. You can add your own photo below.` : ''}</p></> : <>{fallback}{i.kind === 'card' && <p className="small slate center">{state === 'none' && i.print !== 'none' && !matchCard(i).sure && matchCard(i).options.length > 1 ? 'This card exists in more than one version. Tap Edit and choose yours to get its image.' : NO[state]}</p>}</> }
/** A picture that opens over the whole screen. */
export function Zoom({ src, alt, failed }: { src: string; alt: string; failed?: () => void }) { const box = useRef<HTMLDialogElement>(null), [open, setOpen] = useState(false); useEffect(() => { if (open) box.current!.showModal() }, [open]); return <><button type="button" className="zoom" aria-label={`Enlarge: ${alt}`} onClick={() => setOpen(true)}><img src={src} alt={alt} onError={failed} /></button>{open && <dialog ref={box} className="full" aria-label={alt} onClick={() => setOpen(false)} onCancel={e => { e.preventDefault(); setOpen(false) }}><img src={src} alt={alt} /><button type="button" className="btn">Close</button></dialog>}</> }
export function ReferenceLink({ id }: { id: string }) { useCards(); const { book } = useBook(), i = anyItem(book, id), u = i?.kind === 'card' ? imageUrl(listed(i), ({ Spanish: 'es', French: 'fr', German: 'de', Italian: 'it', Portuguese: 'pt' } as Record<string, string>)[i.language]) : ''; return u && !CAN_DOWNLOAD ? <p className="small muted">No photo to hand? <a href={u} target="_blank" rel="noreferrer">Open the official picture</a>, hold it to download it, then choose Reference and Upload image. Some cards have none.</p> : null }
