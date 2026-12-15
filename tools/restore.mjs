// Rebuilds everything from a DEFSUNETCG ZIP in a NEW, EMPTY Supabase project. Run it on your own computer.
//   node tools/restore.mjs backup.zip
// It reads three values from the environment, never from the command line:
//   DATABASE_URL (project connection string), SUPABASE_URL, SUPABASE_SECRET_KEY, and OWNER_EMAIL (the account you created in the new project)
import fs from 'node:fs'; import crypto from 'node:crypto'; import { spawnSync } from 'node:child_process'; import JSZip from 'jszip'
const { DATABASE_URL, SUPABASE_URL, SUPABASE_SECRET_KEY, OWNER_EMAIL } = process.env
const stop = m => { console.error('STOPPED: ' + m); process.exit(1) }, sha = d => crypto.createHash('sha256').update(d).digest('hex')
if (!DATABASE_URL || !SUPABASE_URL || !SUPABASE_SECRET_KEY || !OWNER_EMAIL) stop('a required setting is missing')
const sql = (text, one = true) => { const r = spawnSync('psql', [DATABASE_URL, '-qtAX', '-v', 'ON_ERROR_STOP=1', ...(one ? ['-1'] : [])], { input: text, encoding: 'utf8', maxBuffer: 1e9 }); if (r.status) stop(r.stderr.slice(0, 800)); return r.stdout.trim() }
const q = s => "'" + s.replace(/'/g, "''") + "'"
const zip = await JSZip.loadAsync(fs.readFileSync(process.argv[2])), m = JSON.parse(await zip.file('manifest.json').async('string'))
if (m.app !== 'DEFSUNETCG' || m.format !== 1) stop('this is not a DEFSUNETCG backup')
const data = {}
for (const [t, i] of Object.entries(m.tables)) { const f = zip.file(`data/${t}.ndjson`); if (!f) stop(`table ${t} is missing`); data[t] = await f.async('string'); if (sha(data[t]) !== i.sha256) stop(`table ${t} is damaged`) }
for (const [p, s] of Object.entries(m.photos)) { const f = zip.file('photos/' + p); if (!f || sha(await f.async('nodebuffer')) !== s) stop(`photo ${p} is missing or damaged`) }
console.log(`Checked ${Object.keys(data).length} tables and ${Object.keys(m.photos).length} photo files`)
if (sql("select count(*) from pg_tables where schemaname='public'") !== '0') stop('the target project is not empty. Nothing was changed.')
const owner = sql(`select id from auth.users where email=${q(OWNER_EMAIL)}`); if (!owner) stop('create your account in the new project first')
const names = Object.keys(data), schema = (await Promise.all(Object.keys(zip.files).filter(f => /^schema\/.*\.sql$/.test(f)).sort().map(f => zip.file(f).async('string')))).join('\n')
// schema, data and checks are one transaction: it all works, or nothing is changed
let s = schema + '\nset constraints all deferred;\n' + names.map(t => `alter table public.${t} disable trigger user;`).join('\n') + `\ntruncate ${names.map(t => 'public.' + t).join(',')};\n`
// the new project has a new login account, so the owner row points to it
for (const t of names) if (data[t]) { if (t === 'app_owner') { const o = JSON.parse(data[t]); s += `insert into public.app_owner (user_id, restore_number, created_at) values (${q(owner)}, ${o.restore_number + 1}, ${q(o.created_at)});\n`; continue }
  const tag = '$b' + crypto.randomBytes(8).toString('hex') + '$'
  s += `do $do$ declare c text; begin select string_agg(quote_ident(attname), ',') into c from pg_attribute where attrelid='public.${t}'::regclass and attnum>0 and not attisdropped and attgenerated='';
 execute format('insert into public.${t} (%s) overriding system value select %s from jsonb_populate_recordset(null::public.${t}, $1)', c, c) using ${tag}[${data[t].split('\n').join(',')}]${tag}::jsonb; end $do$;\n` }
s += `select setval(pg_get_serial_sequence('public.price_points','sync_order'), greatest((select max(sync_order) from public.price_points), 1));
set constraints all immediate;\n` + names.map(t => `alter table public.${t} enable trigger user;`).join('\n') + '\n'
for (const t of names) s += `do $$ begin if (select count(*) from public.${t}) <> ${m.tables[t].rows} then raise exception 'row count differs: ${t}'; end if; end $$;\n`
for (const [k, v] of Object.entries(m.financial_summary)) if (k !== 'unrealised_profit_percent') s += `do $$ begin if (select ${k} from public.financial_summary)::text is distinct from ${v === null ? 'null' : q(String(v))} and (select ${k} from public.financial_summary)::numeric is distinct from ${v ?? 'null'} then raise exception 'total differs: ${k}'; end if; end $$;\n`
sql(s); console.log(`Restored ${Object.values(m.tables).reduce((a, b) => a + b.rows, 0)} records. Counts and financial totals match`)
for (const p of Object.keys(m.photos)) { const r = await fetch(`${SUPABASE_URL}/storage/v1/object/item-photos/${p}`, { method: 'POST', headers: { apikey: SUPABASE_SECRET_KEY, authorization: `Bearer ${SUPABASE_SECRET_KEY}`, 'content-type': p.endsWith('.webp') ? 'image/webp' : 'application/octet-stream' }, body: await zip.file('photos/' + p).async('nodebuffer') }); if (!r.ok && r.status !== 409) stop(`photo ${p} was not uploaded. Run the upload again`) }
console.log(`Uploaded ${Object.keys(m.photos).length} photo files. Restore complete`)
