# Database checks on a local PostgreSQL

Runs every migration on a local PostgreSQL 16 with small stand-ins for Supabase's `auth` and `storage` schemas, then
checks the functions as different people. Each check file ends with `rollback`, so nothing stays.

```sh
initdb -D /tmp/pg/data -U postgres -A trust && pg_ctl -D /tmp/pg/data -o '-p 5433 -k /tmp/pg' start
createdb -h /tmp/pg -p 5433 -U postgres sec
psql -h /tmp/pg -p 5433 -U postgres -d sec -f tests/db/00_supabase_stubs.sql
# migrations in the order they went live: Release 7 part 1 (20261212234305…) went in after 20261213030000
for f in $(ls supabase/migrations/*.sql | grep -v "2026121223\|202612190") supabase/migrations/2026121223*.sql supabase/migrations/202612190*.sql; do
  psql -h /tmp/pg -p 5433 -U postgres -d sec -v ON_ERROR_STOP=1 -f "$f"; done
psql -h /tmp/pg -p 5433 -U postgres -d sec -f tests/db/release7_part2_a.sql
psql -h /tmp/pg -p 5433 -U postgres -d sec -f tests/db/release7_part2_b.sql
```
Lines starting `NOTICE: ok` are refusals that should happen; `FAIL` means something was allowed that should not be.
