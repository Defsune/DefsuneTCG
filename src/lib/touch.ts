// Small things a phone needs everywhere: no accidental second tap on a button that saves, and room for the form while the keyboard is open.
const GAP = 350
export function startTouch() {
  let last: Element | null = null, at = 0
  // Only the main button of a screen. Buttons for plus, minus or next page are often tapped quickly on purpose
  addEventListener('click', e => { const b = (e.target as Element).closest?.('button.primary'); if (!b || !e.isTrusted) return; if (b === last && performance.now() - at < GAP) { e.preventDefault(); e.stopImmediatePropagation(); return } last = b; at = performance.now() }, true)
  // anything done in between makes the next press a deliberate one
  for (const k of ['input', 'change', 'keydown']) addEventListener(k, () => { last = null }, true); addEventListener('pointerdown', e => { if (last && !last.contains(e.target as Node)) last = null }, true)
  const tall = new Map<number, number>(), typing = () => { const a = document.activeElement as HTMLInputElement | null; return !!a && (a.tagName === 'TEXTAREA' || a.tagName === 'INPUT' && !['checkbox', 'radio', 'range', 'file', 'button'].includes(a.type)) ? a : null }
  const look = () => { const h = visualViewport?.height ?? innerHeight, w = innerWidth; tall.set(w, Math.max(tall.get(w) ?? 0, h)); const a = typing(), open = !!a && h < tall.get(w)! * .78, was = 'keyboard' in document.documentElement.dataset; if (open === was) return; if (open) { document.documentElement.dataset.keyboard = ''; requestAnimationFrame(() => a!.scrollIntoView({ block: 'center' })) } else delete document.documentElement.dataset.keyboard }
  look(); (visualViewport ?? window).addEventListener('resize', look); addEventListener('resize', look); addEventListener('focusin', look); addEventListener('focusout', () => setTimeout(look, 60))
}
