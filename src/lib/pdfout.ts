// Writes plain PDF files on the phone, without any service. Text uses the standard Helvetica fonts, which every reader has.
const W = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584]
const B = [278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584]
const CP: Record<string, number> = { '€': 128, '‚': 130, '„': 132, '…': 133, '†': 134, 'Š': 138, 'Œ': 140, 'Ž': 142, '‘': 145, '’': 146, '“': 147, '”': 148, '•': 149, '–': 150, '—': 151, '™': 153, 'š': 154, 'œ': 156, 'ž': 158, 'Ÿ': 159, '−': 45, ' ': 32 }
const WIDE: Record<string, number> = { '€': 556, '…': 1000, '•': 350, '–': 556, '—': 1000, '™': 1000, 'º': 365, 'ª': 370, '·': 278, '¿': 611, '¡': 333, '’': 222, '‘': 222, '“': 333, '”': 333, 'Œ': 1000, 'œ': 944, 'ß': 611, 'æ': 889, 'Æ': 1000, 'ø': 611, 'Ø': 778, '×': 584 }
/** Letters a standard PDF font does not have, such as Japanese ones, are shown as a question mark. The spreadsheets keep them. */
const known = (t: string) => [...t.normalize('NFC')].map(c => CP[c] != null || (c >= ' ' && c <= '~') || (c >= '¡' && c <= 'ÿ') ? c : c.normalize('NFD')[0] <= '~' && c.normalize('NFD')[0] > ' ' ? c.normalize('NFD')[0] : '?').join('')
export const width = (t: string, size: number, bold = false) => [...known(t)].reduce((a, c) => { const n = c.charCodeAt(0); if (n >= 32 && n < 127) return a + (bold ? B : W)[n - 32]; if (WIDE[c]) return a + WIDE[c]; const d = c.normalize('NFD').charCodeAt(0); return a + (d >= 32 && d < 127 ? (bold ? B : W)[d - 32] : 556) }, 0) * size / 1000
export function wrap(t: string, size: number, max: number, bold = false): string[] {
  const out: string[] = []; for (const para of t.split('\n')) { let line = ''; for (let w of para.split(/\s+/)) { while (width(w, size, bold) > max && w.length > 1) { let n = w.length - 1; while (n > 1 && width((line ? line + ' ' : '') + w.slice(0, n), size, bold) > max) n--; if (line) { out.push(line); line = ''; continue } out.push(w.slice(0, n)); w = w.slice(n) } const next = line ? line + ' ' + w : w; if (width(next, size, bold) > max && line) { out.push(line); line = w } else line = next } out.push(line) } return out
}
type Opt = { size?: number; bold?: boolean; align?: 'left' | 'right' | 'center'; color?: string }
const rgb = (h: string) => [1, 3, 5].map(i => (parseInt(h.slice(i, i + 2), 16) / 255).toFixed(3)).join(' '), n2 = (n: number) => (Math.round(n * 100) / 100).toString()
export class Pdf {
  pages: string[][] = []; readonly w: number; readonly h: number
  constructor(landscape = false, private title = '', private author = '') { [this.w, this.h] = landscape ? [841.89, 595.28] : [595.28, 841.89]; this.page() }
  page() { this.pages.push([]) }
  private put(s: string, page?: number) { this.pages[page ?? this.pages.length - 1].push(s) }
  private str(t: string) { return '(' + [...known(t)].map(c => { const n = CP[c] ?? c.charCodeAt(0); return c === '(' || c === ')' || c === '\\' ? '\\' + c : n > 126 ? '\\' + n.toString(8).padStart(3, '0') : c }).join('') + ')' }
  /** y counts from the top of the page. */
  text(x: number, y: number, t: string, o: Opt = {}, page?: number) { const s = o.size ?? 9, w = o.align && o.align !== 'left' ? width(t, s, o.bold) : 0; this.put(`BT ${rgb(o.color ?? '#111827')} rg /${o.bold ? 'F2' : 'F1'} ${s} Tf ${n2(o.align === 'right' ? x - w : o.align === 'center' ? x - w / 2 : x)} ${n2(this.h - y)} Td ${this.str(t)} Tj ET`, page) }
  line(x1: number, y1: number, x2: number, y2: number, color = '#CBD5E1', thick = .6) { this.put(`${rgb(color)} RG ${thick} w ${n2(x1)} ${n2(this.h - y1)} m ${n2(x2)} ${n2(this.h - y2)} l S`) }
  box(x: number, y: number, w: number, h: number, fill: string) { this.put(`${rgb(fill)} rg ${n2(x)} ${n2(this.h - y - h)} ${n2(w)} ${n2(h)} re f`) }
  blob(): Blob {
    const objs: string[] = [], add = (s: string) => objs.push(s), n = this.pages.length, first = 5; add('<< /Type /Catalog /Pages 2 0 R /Lang (es-ES) >>'); add(`<< /Type /Pages /Kids [${this.pages.map((_, i) => `${first + i * 2} 0 R`).join(' ')}] /Count ${n} >>`); for (const f of ['Helvetica', 'Helvetica-Bold']) add(`<< /Type /Font /Subtype /Type1 /BaseFont /${f} /Encoding /WinAnsiEncoding >>`)
    for (const [i, p] of this.pages.entries()) { const c = p.join('\n'); add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${this.w} ${this.h}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${first + i * 2 + 1} 0 R >>`); add(`<< /Length ${c.length} >>\nstream\n${c}\nendstream`) }
    add(`<< /Title ${this.str(this.title)} /Author ${this.str(this.author)} /Creator (DEFSUNETCG) >>`)
    let s = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n'; const at: number[] = []; objs.forEach((o, i) => { at.push(s.length); s += `${i + 1} 0 obj\n${o}\nendobj\n` }); const x = s.length; s += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map(a => String(a).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info ${objs.length} 0 R >>\nstartxref\n${x}\n%%EOF\n`
    const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i) & 255; return new Blob([u], { type: 'application/pdf' })
  }
}
