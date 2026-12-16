// The same browser as always, but it taps no faster than a person can. The app ignores a second tap on the same main button within 350 ms.
import { chromium, devices } from 'playwright'
let last = 0, done = false
const pace = page => { if (done) return; done = true; const P = Object.getPrototypeOf(page.locator('x')), click = P.click; P.click = async function (...a) { const wait = last + 380 - Date.now(); if (wait > 0) await new Promise(r => setTimeout(r, wait)); try { return await click.apply(this, a) } finally { last = Date.now() } } }
for (const k of ['launchPersistentContext']) { const f = chromium[k].bind(chromium); chromium[k] = async (...a) => { const c = await f(...a); if (c.pages()[0]) pace(c.pages()[0]); return c } }
const launch = chromium.launch.bind(chromium); chromium.launch = async (...a) => { const b = await launch(...a), np = b.newPage.bind(b), nc = b.newContext.bind(b); b.newPage = async (...x) => { const p = await np(...x); pace(p); return p }; b.newContext = async (...x) => { const c = await nc(...x), n = c.newPage.bind(c); c.newPage = async () => { const p = await n(); pace(p); return p }; return c }; return b }
export { chromium, devices }
