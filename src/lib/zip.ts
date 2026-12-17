// Writes and reads ZIP files piece by piece, so a collection with many photos never has to fit in the phone's memory.
// The result is an ordinary ZIP that any other app can open. Also: an optional password for the whole file.
const TABLE = new Uint32Array(256).map((_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ n >>> 1 : n >>> 1; return n })
export function crc32(d: Uint8Array) { let c = 0xFFFFFFFF; for (let i = 0; i < d.length; i++) c = TABLE[(c ^ d[i]) & 255] ^ c >>> 8; return (c ^ 0xFFFFFFFF) >>> 0 }
const through = (b: Blob, s: GenericTransformStream) => new Response(b.stream().pipeThrough(s as any)).blob()
const bytes = (n: number, put: (v: DataView) => void) => { const d = new Uint8Array(n); put(new DataView(d.buffer)); return d }
/** Loads a few files ahead, and hands them over in order. Never more than eight are in memory. */
export async function* ahead<T, R>(list: T[], load: (x: T) => Promise<R>): AsyncGenerator<[T, R, number]> { const wait: Promise<R>[] = []; let n = 0; for (const [i, x] of list.entries()) { while (n < list.length && n < i + 8) { const p = load(list[n++]); p.catch(() => {}); wait.push(p) } yield [x, await wait.shift()!, i] } }
export type Part = { name: string; data: Blob | string }
export async function zip(parts: Part[], step: (n: number) => void = () => {}): Promise<Blob> {
  const out: BlobPart[] = [], index: BlobPart[] = [], now = new Date(), time = now.getHours() << 11 | now.getMinutes() << 5 | now.getSeconds() >> 1, date = now.getFullYear() - 1980 << 9 | now.getMonth() + 1 << 5 | now.getDate(); let at = 0, size = 0
  const blobOf = (p: Part) => p.data instanceof Blob ? p.data : new Blob([p.data])
  for await (const [p, [raw, buffer], n] of ahead(parts, async p => { const b = blobOf(p); return [b, await b.arrayBuffer()] as const })) {
    const text = typeof p.data === 'string', all = new Uint8Array(buffer), crc = crc32(all), small = text && 'CompressionStream' in globalThis ? await through(raw, new CompressionStream('deflate-raw' as CompressionFormat)).catch(() => null) : null, body = small ?? raw, name = new TextEncoder().encode(p.name)
    const about = (v: DataView, o: number) => { v.setUint16(o, 20, true); v.setUint16(o + 2, 0x800, true); v.setUint16(o + 4, small ? 8 : 0, true); v.setUint16(o + 6, time, true); v.setUint16(o + 8, date, true); v.setUint32(o + 10, crc, true); v.setUint32(o + 14, body.size, true); v.setUint32(o + 18, all.length, true); v.setUint16(o + 22, name.length, true) }, from = at
    out.push(bytes(30, v => { v.setUint32(0, 0x04034b50, true); about(v, 4) }), name, body); at += 30 + name.length + body.size
    index.push(bytes(46, v => { v.setUint32(0, 0x02014b50, true); v.setUint16(4, 20, true); about(v, 6); v.setUint32(42, from, true) }), name); size += 46 + name.length; if (at + size > 4e9 || n > 65000) throw new Error('BACKUP_TOO_LARGE'); step(n + 1)
  }
  return new Blob([...out, ...index, bytes(22, v => { v.setUint32(0, 0x06054b50, true); v.setUint16(8, parts.length, true); v.setUint16(10, parts.length, true); v.setUint32(12, size, true); v.setUint32(16, at, true) })], { type: 'application/zip' })
}
export type Unzipped = { names: () => string[]; sizeOf: (name: string) => number; has: (name: string) => boolean; get: (name: string) => Promise<ArrayBuffer | undefined> }
/** Opens a ZIP without reading it all. Throws if it is cut off or is not a ZIP. */
export async function unzip(file: Blob): Promise<Unzipped> {
  const tail = new DataView(await file.slice(Math.max(0, file.size - 65557)).arrayBuffer()); let e = tail.byteLength - 22; while (e >= 0 && tail.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) throw new Error('NOT_A_ZIP')
  const size = tail.getUint32(e + 12, true), at = tail.getUint32(e + 16, true), v = new DataView(await file.slice(at, at + size).arrayBuffer()), all = new Map<string, { method: number; packed: number; full: number; crc: number; at: number }>()
  for (let o = 0; o + 46 <= v.byteLength && v.getUint32(o, true) === 0x02014b50;) { const n = v.getUint16(o + 28, true); all.set(new TextDecoder().decode(new Uint8Array(v.buffer, o + 46, n)), { method: v.getUint16(o + 10, true), crc: v.getUint32(o + 16, true), packed: v.getUint32(o + 20, true), full: v.getUint32(o + 24, true), at: v.getUint32(o + 42, true) }); o += 46 + n + v.getUint16(o + 30, true) + v.getUint16(o + 32, true) }
  if (all.size !== tail.getUint16(e + 10, true)) throw new Error('NOT_A_ZIP')
  return { names: () => [...all.keys()], sizeOf: n => all.get(n)?.full ?? 0, has: n => all.has(n), get: async n => {
    const x = all.get(n); if (!x) return undefined; const size = new TextEncoder().encode(n).length, buffer = await file.slice(x.at, x.at + 30 + size + 512 + x.packed).arrayBuffer(), h = new DataView(buffer); if (h.byteLength < 30 || h.getUint32(0, true) !== 0x04034b50) throw new Error('NOT_A_ZIP')
    const skip = 30 + h.getUint16(26, true) + h.getUint16(28, true), raw = skip + x.packed <= buffer.byteLength ? buffer.slice(skip, skip + x.packed) : await file.slice(x.at + skip, x.at + skip + x.packed).arrayBuffer(); if (raw.byteLength !== x.packed) throw new Error('NOT_A_ZIP'); if (x.method === 0) return raw
    if ('DecompressionStream' in globalThis) try { return await (await through(new Blob([raw]), new DecompressionStream('deflate-raw' as CompressionFormat))).arrayBuffer() } catch { throw new Error('NOT_A_ZIP') }
    const { default: JSZip } = await import('jszip'); return (await JSZip.loadAsync(await file.arrayBuffer())).file(n)!.async('arraybuffer')   // an older browser
  } }
}

// ---------------------------------------------------------------- password
// AES-256-GCM in pieces of 4 MB. Each piece knows its place and whether it is the last, so nothing can be cut off or swapped unnoticed.
// The key comes from the password with PBKDF2 (600,000 rounds). The password is never stored: without it nobody can open the file.
const MARK = new TextEncoder().encode('DEFSUNETCG-LOCK1\n'), PIECE = 4 * 1024 * 1024, HEAD = MARK.length + 24
const keyFor = async (password: string, salt: Uint8Array<ArrayBuffer>) => crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600_000 }, await crypto.subtle.importKey('raw', new TextEncoder().encode(password.normalize('NFC')), 'PBKDF2', false, ['deriveKey']), { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
const way = (start: Uint8Array, n: number, last: boolean) => { const iv = new Uint8Array(12); iv.set(start); new DataView(iv.buffer).setUint32(8, n); return { name: 'AES-GCM', iv, additionalData: new Uint8Array([last ? 1 : 0]) } }
export const isLocked = async (f: Blob) => { const h = new Uint8Array(await f.slice(0, MARK.length).arrayBuffer()); return h.length === MARK.length && MARK.every((x, i) => x === h[i]) }
export async function lock(f: Blob, password: string): Promise<Blob> {
  const salt = crypto.getRandomValues(new Uint8Array(16)), start = crypto.getRandomValues(new Uint8Array(8)), key = await keyFor(password, salt), out: BlobPart[] = [MARK, salt, start]
  for (let n = 0, at = 0; at < f.size || n === 0; n++, at += PIECE) out.push(new Blob([await crypto.subtle.encrypt(way(start, n, at + PIECE >= f.size), key, await f.slice(at, at + PIECE).arrayBuffer())])); return new Blob(out, { type: 'application/octet-stream' })
}
export async function unlock(f: Blob, password: string): Promise<Blob> {
  const h = new Uint8Array(await f.slice(0, HEAD).arrayBuffer()), salt = h.slice(MARK.length, MARK.length + 16), start = h.slice(MARK.length + 16), key = await keyFor(password, salt), out: BlobPart[] = [], step = PIECE + 16
  for (let n = 0, at = HEAD; at < f.size; n++, at += step) try { out.push(new Blob([await crypto.subtle.decrypt(way(start, n, at + step >= f.size), key, await f.slice(at, at + step).arrayBuffer())])) } catch { throw new Error(n ? 'DAMAGED_BACKUP' : 'WRONG_PASSWORD') }
  if (!out.length) throw new Error('DAMAGED_BACKUP'); return new Blob(out)
}
