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

/** The lens you chose last, on phones with several. */
const lens = { get: () => { try { return localStorage.getItem('lens') ?? '' } catch { return '' } }, set: (id: string) => { try { localStorage.setItem('lens', id) } catch { /* only a convenience */ } } }
/** The live camera. It stops when the app is not in front, so it never uses the battery behind another app, and starts again when you come back. */
export function Live({ shot, fail, native }: { shot: (f: Blob) => void; fail: (why: string) => void; native?: () => void }) {
  const video = useRef<HTMLVideoElement>(null), track = useRef<MediaStreamTrack | null>(null), [ready, setReady] = useState(false), [awake, setAwake] = useState(!document.hidden), [id, setId] = useState(lens.get), [all, setAll] = useState<string[]>([]), [can, setCan] = useState({ light: false, point: false }), [light, setLight] = useState(false), [at, setAt] = useState<[number, number] | null>(null)
  useEffect(() => { const f = () => setAwake(!document.hidden); document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f) }, [])
  useEffect(() => {
    setReady(false); setLight(false); if (!awake) return; let s: MediaStream | null = null, off = false
    void (async () => { try {
      const size = { width: { ideal: 2560 }, height: { ideal: 1920 } }, open = (v: MediaTrackConstraints) => navigator.mediaDevices.getUserMedia({ video: { ...v, ...size }, audio: false })
      s = await (id ? open({ deviceId: { exact: id } }).catch(e => { if ((e as Error).name === 'NotAllowedError') throw e; lens.set(''); return open({ facingMode: { ideal: 'environment' } }) }) : open({ facingMode: { ideal: 'environment' } }))
      if (off) return s.getTracks().forEach(t => t.stop())
      const t = track.current = s.getVideoTracks()[0], c = (t.getCapabilities?.() ?? {}) as any; video.current!.srcObject = s; await video.current!.play(); if (off) return
      if (c.focusMode?.includes('continuous')) await t.applyConstraints({ advanced: [{ focusMode: 'continuous' } as any] }).catch(() => {})
      const l = (await navigator.mediaDevices.enumerateDevices().catch(() => [])).filter(d => d.kind === 'videoinput' && d.deviceId && !/front|user/i.test(d.label)).map(d => d.deviceId); if (off) return
      setAll(l); setCan({ light: !!c.torch, point: !!c.focusMode?.includes('single-shot') || !!c.pointsOfInterest }); setReady(true)
    } catch (e) { if (off) return; const n = (e as Error).name; fail(n === 'NotAllowedError' ? 'Camera access was not allowed. Allow it for this site in Chrome, or use Upload image.' : n === 'NotFoundError' ? 'No camera was found. Use Upload image.' : 'The camera could not start. Close other camera apps, or use Upload image.') } })()
    return () => { off = true; track.current = null; s?.getTracks().forEach(t => t.stop()) }
  }, [awake, id])
  // the whole frame stays in sight, also after turning the phone
  useEffect(() => { const f = () => requestAnimationFrame(() => video.current?.parentElement?.scrollIntoView({ block: innerHeight < 500 ? 'start' : 'center' })); if (ready) f(); addEventListener('resize', f); return () => removeEventListener('resize', f) }, [ready])
  useEffect(() => { if (!at) return; const t = setTimeout(() => { setAt(null); void track.current?.applyConstraints({ advanced: [{ focusMode: 'continuous' } as any] }).catch(() => {}) }, 2500); return () => clearTimeout(t) }, [at])
  // exactly the part of the picture that the preview shows, whichever way the phone is held
  const snap = () => { const v = video.current!, b = v.getBoundingClientRect(), W = v.videoWidth, H = v.videoHeight; if (!W || !H) return; setReady(false); const k = Math.max(b.width / W, b.height / H), w = Math.min(W, Math.round(b.width / k)), h = Math.min(H, Math.round(b.height / k)), c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d')!.drawImage(v, (W - w) / 2, (H - h) / 2, w, h, 0, 0, w, h); c.toBlob(x => x ? shot(x) : setReady(true), 'image/jpeg', .95) }
  const focus = (e: { clientX: number; clientY: number }) => { if (!can.point || !ready) return; const b = video.current!.getBoundingClientRect(), x = (e.clientX - b.left) / b.width, y = (e.clientY - b.top) / b.height; setAt([x, y]); void track.current?.applyConstraints({ advanced: [{ pointsOfInterest: [{ x, y }], focusMode: 'single-shot' } as any] }).catch(() => {}) }
  const next = () => { const now = track.current?.getSettings().deviceId ?? id, n = all[(all.indexOf(now) + 1) % all.length]; lens.set(n); setId(n) }, turn = () => { const on = !light; void track.current?.applyConstraints({ advanced: [{ torch: on } as any] }).then(() => setLight(on)).catch(() => setCan(c => ({ ...c, light: false }))) }
  return <div className="stack camera"><div className="live"><video ref={video} playsInline muted aria-label="Camera preview" onClick={focus} /><span className="frame" aria-hidden="true" />{at && <span className="point" aria-hidden="true" style={{ left: at[0] * 100 + '%', top: at[1] * 100 + '%' }} />}
      <div className="cambar"><span>{all.length > 1 && <button type="button" className="btn" disabled={!ready} onClick={next}>Lens</button>}</span><button type="button" className="shutter" aria-label="Capture" disabled={!ready} onClick={snap} /><span>{can.light && <button type="button" className="btn" disabled={!ready} aria-pressed={light} onClick={turn}>Light</button>}</span></div></div>
    <p className="small muted center">Hold the phone flat above the card and fill the frame. Tilt it a little if the card shines.{can.point && ' Tap the card to focus.'}{all.length > 1 && ' If it stays blurred, try another lens.'}</p>
    {native && <button type="button" className="btn quiet" onClick={native}>Use the phone’s camera app instead</button>}</div>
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
  const read = async (file: Blob, from: Shot['from']) => { setLive(false); setBusy(true); setError(''); try { done({ photo: await makePhoto(file, ''), file, from }) } catch (e) { setError((e as Error).message === 'PHOTO_HEIF' ? 'This photo is in HEIF format, which Chrome cannot open. Take it here instead, or turn off HEIF in the settings of your Camera app.' : 'This photo could not be read. Try another one. If it was taken at 200 MP, a smaller setting may help.') } setBusy(false) }
  const app = () => { const i = cam.current; if (i) { watchCamera(i, () => setError(HELP)); i.click() } }
  const on = (from: Shot['from']) => (e: { target: HTMLInputElement }) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void read(f, from) }
  return { busy, error, live, camera: () => { setError(''); if (!noLive && liveCamera()) return setLive(true); app() }, library: () => { setError(''); lib.current?.click() }, stop: () => setLive(false),
    view: live && <Live native={() => { setLive(false); app() }} shot={f => void read(f, 'camera')} fail={w => { noLive = true; setLive(false); setError(w + ' Tap Take photo again to try your phone’s own camera app.') }} />, inputs: <><input ref={cam} type="file" accept="image/*" capture="environment" hidden aria-label="Camera" onChange={on('camera')} /><input ref={lib} type="file" accept="image/*" hidden aria-label="Gallery" onChange={on('library')} /></> }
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
