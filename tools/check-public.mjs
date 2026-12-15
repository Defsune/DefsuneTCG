// Run before anything goes to the public repository: node tools/check-public.mjs <folder>
// Stops if it finds a backup, a photo, a spreadsheet of records, a key or an e-mail address.
import fs from 'node:fs'; import path from 'node:path'
const root = process.argv[2], bad = [], ok = new Set(['public/icons', 'docs/icons'])
for (const f of fs.readdirSync(root, { recursive: true }).map(String)) {
  const full = path.join(root, f); if (f.startsWith('.git' + path.sep) || !fs.statSync(full).isFile()) continue
  if (/\.(zip|csv|xlsx?|db|sqlite|env|heic|jpe?g|webp)$/i.test(f) || /backup-\d{4}/.test(f)) bad.push(f + ': type not allowed')
  if (/\.png$/i.test(f) && !ok.has(path.dirname(f).replaceAll('\\', '/'))) bad.push(f + ': unexpected image')
  const t = fs.readFileSync(full, 'latin1')
  if (/"app":"DEFSUNETCG","format":\d/.test(t)) bad.push(f + ': contains a backup')
  if (/sb_secret_[\w-]{8}|eyJhbGciOi[\w-]+\.|gh[pous]_\w{20}|-----BEGIN [A-Z ]*PRIVATE/.test(t)) bad.push(f + ': contains a key')
  for (const m of t.match(/[\w.+-]+@[\w-]+\.(?:com|es|net|org|io)\b/g) ?? []) if (!/@example\.com$/.test(m)) bad.push(f + ': e-mail ' + m)
}
if (bad.length) { console.log(bad.join('\n')); process.exit(1) } console.log('Safe to publish: only code and public assets.')
