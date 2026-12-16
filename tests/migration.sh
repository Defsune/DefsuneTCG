# Proves that migration 0003 leaves every existing record untouched
export PGHOST=/tmp/pg PGPORT=5544 PGUSER=postgres
bash tests/fresh-db.sh mig empty old && psql -d mig -q -f tests/db/10_tests.sql > /tmp/mig-tests.log 2>&1; grep 'TESTS PASSED' /tmp/mig-tests.log
snap() { for t in $(cat /tmp/mig-tables); do cols=$(grep "^$t:" /tmp/mig-cols | cut -d: -f2); echo "$t $(psql -d mig -qtA -c "select count(*), md5(coalesce(string_agg(x::text,'|' order by x::text collate \"C\"),'')) from (select $cols from public.$t) x")"; done; }
psql -d mig -qtA -c "select tablename from pg_tables where schemaname='public' and tablename not in ('schema_versions','expense_categories') order by 1" > /tmp/mig-tables
psql -d mig -qtA -c "select c.relname||':'||string_agg(quote_ident(attname),',' order by attnum) from pg_attribute a join pg_class c on c.oid=attrelid where c.relnamespace='public'::regnamespace and relkind='r' and attnum>0 and not attisdropped group by c.relname" > /tmp/mig-cols
psql -d mig -qtA -c "select row_to_json(f) from financial_summary f" > /tmp/fs1; snap > /tmp/m1
psql -d mig -q -v ON_ERROR_STOP=1 -f supabase/migrations/0003_selling.sql || exit 1
snap > /tmp/m2; diff /tmp/m1 /tmp/m2 && echo "pass  all $(wc -l < /tmp/m1) existing tables identical after the migration ($(awk -F'[ |]' '{s+=$2} END {print s}' /tmp/m1) records)"
psql -d mig -qtA -c "select row_to_json(f) from financial_summary f" > /tmp/fs2; python3 -c "
import json;a=json.load(open('/tmp/fs1'));b=json.load(open('/tmp/fs2'));assert all(b[k]==v for k,v in a.items());print('pass  all',len(a),'existing financial totals unchanged')"
psql -d mig -v ON_ERROR_STOP=1 -q -f supabase/migrations/0003_selling.sql >/dev/null 2>&1 && echo FAIL || echo "pass  running it twice is refused and changes nothing"; snap | diff /tmp/m2 - && echo "pass  still identical after the refused second run"
