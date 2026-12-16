export PGHOST=/tmp/pg PGPORT=5544 PGUSER=postgres; D=$1; dropdb --if-exists --force $D 2>/dev/null; createdb $D
for f in tests/db/00_local_supabase_stub.sql supabase/migrations/0001_initial.sql supabase/migrations/0002_storage_usage.sql;  do psql -d $D -v ON_ERROR_STOP=1 -q -1 -f $f || exit 1; done
[ "$2" = empty ] || psql -d $D -q -v ON_ERROR_STOP=1 <<'S'
insert into auth.users values ('00000000-0000-0000-0000-000000000001','owner@example.com'),('00000000-0000-0000-0000-000000000002','other@example.com');
insert into public.app_owner (user_id) values ('00000000-0000-0000-0000-000000000001');
insert into public.card_sets (id,set_code,name,region) values (md5('set')::uuid,'MEW','151','international');
insert into public.cards (id,set_id,collector_number,name,category) values (md5('c1')::uuid,md5('set')::uuid,'199','Charizard ex','pokemon');
insert into public.card_versions (id,card_id,language_code,finish_code) values (md5('v1')::uuid,md5('c1')::uuid,'en','holo');
S
[ "$3" = old ] || psql -d $D -q -v ON_ERROR_STOP=1 -f supabase/migrations/0003_selling.sql || exit 1
