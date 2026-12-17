// npm run build        → dist/        (the app, ready for Cloudflare)
// npm run preview      → preview.html (design preview with sample data, no login)
import * as esbuild from 'esbuild'; import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'
const site = process.argv.includes('--site'), preview = site || process.argv.includes('--preview'), pkg = JSON.parse(fs.readFileSync('package.json', 'utf8')), out = preview ? '.preview' : 'dist'
const FONT = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Outfit:wght@500;600;700&display=swap'
fs.rmSync(out, { recursive: true, force: true })
const logo = preview ? 'data:image/png;base64,' + fs.readFileSync('public/icons/logo.png').toString('base64') : '/icons/logo.png'
// the real app is built without the invented test data
const noTest = { name: 'no-test-data', setup(b) { b.onResolve({ filter: /\/demo$/ }, () => ({ path: 'demo', namespace: 'none' })); b.onLoad({ filter: /.*/, namespace: 'none' }, () => ({ contents: 'export const demoBook = () => { throw new Error("test data is not part of the app") }' })) } }
const r = await esbuild.build({ plugins: preview ? [] : [noTest], entryPoints: { app: 'src/main.tsx', styles: 'src/styles.css' }, outdir: out + '/assets', bundle: true, splitting: !preview, format: 'esm', target: 'es2022', minify: true, jsx: 'automatic', metafile: true, entryNames: '[name]-[hash]', chunkNames: 'part-[hash]', legalComments: 'none',
  loader: { '.sql': 'text' }, define: { __PREVIEW__: String(preview), __SITE__: String(site), __LOGO__: JSON.stringify(logo), __VERSION__: JSON.stringify(pkg.version), __CARDS__: JSON.stringify(crypto.createHash('sha256').update(fs.readFileSync('tools/data/cards.json')).digest('hex').slice(0, 12)), __MARKET__: JSON.stringify(crypto.createHash('sha256').update(fs.readFileSync('tools/data/market.json')).digest('hex').slice(0, 12)), __GAMES__: JSON.stringify(crypto.createHash('sha256').update(fs.readFileSync('tools/data/games.json')).digest('hex').slice(0, 12)), 'process.env.NODE_ENV': '"production"' } })
const files = Object.keys(r.metafile.outputs).map(f => f.slice(out.length)), js = files.find(f => /app-.*\.js$/.test(f)), css = files.find(f => /\.css$/.test(f))
const head = `<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1${preview ? '' : ', viewport-fit=cover'}"><title>DEFSUNETCG</title>`
const fonts = `<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="${FONT.replace(/&/g, '&amp;')}">`
// the PDF reader is a file of its own, loaded only when a PDF is opened
const pdf = to => esbuild.buildSync({ entryPoints: ['src/pdf.ts'], outfile: to, bundle: true, format: 'esm', target: 'es2022', minify: true, legalComments: 'eof' })
if (preview) {
  const t = f => fs.readFileSync(out + f, 'utf8')
  if (site) {
    // the same phone app for its own web address: card pictures, live camera and opening without internet
    const code = t(js).replace(/<\/script/g, '<\\/script'), print = crypto.createHash('sha256').update(code).digest('base64')   // only this exact script may run in the page
    const csp = "default-src 'none'; script-src 'self' 'sha256-" + print + "'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: blob: https://assets.tcgdex.net https://static.dotgg.gg; connect-src 'self' https://assets.tcgdex.net https://api.tcgdex.net https://tcgplayer-cdn.tcgplayer.com https://static.dotgg.gg https://api.frankfurter.dev https://fonts.googleapis.com https://fonts.gstatic.com; media-src blob:; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'"
    fs.rmSync('site', { recursive: true, force: true }); fs.cpSync('public', 'site', { recursive: true }); fs.rmSync('site/config.json', { force: true }); fs.copyFileSync('tools/data/cards.json', 'site/cards.json'); fs.copyFileSync('tools/data/games.json', 'site/games.json'); fs.copyFileSync('tools/data/market.json', 'site/market.json'); fs.writeFileSync('site/.nojekyll', ''); pdf('site/pdf.js'); fs.writeFileSync('site/robots.txt', 'User-agent: *\nDisallow: /\n')
    const m = JSON.parse(fs.readFileSync('public/manifest.webmanifest', 'utf8')); m.start_url = m.scope = './'; delete m.id; for (const i of m.icons) { const f = i.src.split('/').pop(); i.src = 'icons/v3-' + f; fs.mkdirSync('site/icons', { recursive: true }); fs.copyFileSync('public/icons/' + f, 'site/icons/v3-' + f) }   // a new name when the icon changes, so phones do not keep the old one
    for (const k of ['shortcuts', 'screenshots']) delete m[k]; fs.writeFileSync('site/manifest.webmanifest', JSON.stringify(m))
    const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content"><title>DEFSUNETCG</title><meta name="robots" content="noindex, nofollow"><meta name="referrer" content="no-referrer"><meta name="theme-color" content="#050B19"><link rel="manifest" href="manifest.webmanifest"><link rel="icon" sizes="192x192" href="icons/v3-icon-192.png"><link rel="apple-touch-icon" href="icons/apple-180.png">${fonts}<style>${t(css)}</style></head><body><div id="root"><p class="boot">DEFSUNETCG is opening. If this stays, check that Chrome is up to date and open the app again. Your records are safe on this phone.</p></div><noscript><p style="padding:24px">DEFSUNETCG needs JavaScript. Allow it for this site in Chrome.</p></noscript><script type="module">${code}</script></body></html>`
    fs.writeFileSync('site/index.html', html); fs.writeFileSync('site/sw.js', fs.readFileSync('src/sw-phone.js', 'utf8').replace('__SW_VERSION__', crypto.createHash('sha256').update(html).digest('hex').slice(0, 12))); fs.rmSync(out, { recursive: true }); console.log('site ready', fs.statSync('site/index.html').size); process.exit()
  }
  fs.writeFileSync('preview.html', `<!DOCTYPE html><html lang="en"><head>${head}<meta name="claude:search" content="DEFSUNETCG, a private Pokémon TCG inventory and collection manager for an Android phone. Add cards, record purchases, sales and trades, take photos, see profit and charts, and save or restore backups. Dark navy and cyan look. Records are saved in the browser of the phone, and invented test data can be tried separately.">${fonts}<style>${t(css)}</style></head><body><div id="root"></div><script type="module">${t(js).replace(/<\/script/g, '<\\/script')}</script></body></html>`)
  fs.mkdirSync('phone', { recursive: true }); pdf('phone/pdf.js'); fs.copyFileSync('preview.html', 'phone/index.html'); fs.copyFileSync('tools/data/cards.json', 'phone/cards.json'); fs.copyFileSync('tools/data/games.json', 'phone/games.json'); fs.copyFileSync('tools/data/market.json', 'phone/market.json')
  fs.rmSync(out, { recursive: true }); console.log('preview.html', fs.statSync('preview.html').size); process.exit()
}
fs.cpSync('public', out, { recursive: true }); fs.copyFileSync('tools/data/cards.json', out + '/cards.json'); fs.copyFileSync('tools/data/games.json', out + '/games.json'); fs.copyFileSync('tools/data/market.json', out + '/market.json')
fs.writeFileSync(out + '/index.html', `<!DOCTYPE html><html lang="en"><head>${head}<meta name="description" content="Private app"><meta name="robots" content="noindex, nofollow"><meta name="theme-color" content="#050B19"><link rel="manifest" href="/manifest.webmanifest"><link rel="icon" href="/icons/favicon.png"><link rel="apple-touch-icon" href="/icons/apple-180.png">${fonts}<link rel="stylesheet" href="${css}"></head><body><div id="root"></div><script type="module" src="${js}"></script></body></html>`)
const keep = ['/', ...files, '/manifest.webmanifest', '/icons/logo.png', '/icons/icon-192.png', '/icons/favicon.png'], h = crypto.createHash('sha256'); for (const f of keep) h.update(fs.readFileSync(out + (f === '/' ? '/index.html' : f)))
fs.writeFileSync(out + '/sw.js', fs.readFileSync('src/sw.js', 'utf8').replace('__SW_VERSION__', h.digest('hex').slice(0, 12)).replace('__SW_FILES__', JSON.stringify(keep)))
fs.writeFileSync(out + '/_headers', `/*
  Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: blob: https://assets.tcgdex.net https://static.dotgg.gg; connect-src 'self' https://*.supabase.co https://fonts.googleapis.com https://fonts.gstatic.com; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Referrer-Policy: no-referrer
  Strict-Transport-Security: max-age=31536000
  Permissions-Policy: camera=(self), microphone=(), geolocation=()
  X-Robots-Tag: noindex, nofollow

/assets/*
  Cache-Control: public, max-age=31536000, immutable
`)
console.log('dist ready:', files.map(f => f.slice(8) + ' ' + Math.round(fs.statSync(out + f).size / 1024) + ' kB').join(', '))
