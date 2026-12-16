#!/usr/bin/env bash
# Tests the database against a throwaway local Postgres 15+ with Supabase stand-ins.
# Usage: bun run db:test   (needs initdb/pg_ctl/psql on PATH or PG_BIN set)
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; root="$(cd "$here/../.." && pwd)"
PG_BIN="${PG_BIN:-$(dirname "$(command -v pg_ctl 2>/dev/null || ls -d /usr/lib/postgresql/*/bin/pg_ctl | tail -1)")}"
data="$(mktemp -d)"; port="${PG_TEST_PORT:-54329}"
as_pg() { if [ "$(id -u)" = 0 ]; then runuser -u postgres -- "$@"; else "$@"; fi; }
[ "$(id -u)" = 0 ] && chown postgres "$data"
cleanup() { as_pg "$PG_BIN/pg_ctl" -D "$data" stop -m immediate >/dev/null 2>&1 || true; rm -rf "$data"; }
trap cleanup EXIT
as_pg "$PG_BIN/initdb" -D "$data" -U postgres --auth=trust >/dev/null
as_pg "$PG_BIN/pg_ctl" -D "$data" -o "-p $port -k /tmp -c listen_addresses=''" -w start >/dev/null
psql_run() { psql -h /tmp -p "$port" -U postgres -d postgres -v ON_ERROR_STOP=1 -q "$@"; }
psql_run -f "$here/supabase_shim.sql"
for m in "$root"/supabase/migrations/*.sql; do psql_run -f "$m"; done
psql_run -f "$root/supabase/seed.sql"
psql_run -f "$root/supabase/seed.sql"   # seeding twice must be harmless
psql_run -o /dev/null -f "$here/database.test.sql" 2>&1 | sed "s/^psql:[^ ]* NOTICE:  //"
echo "Database tests passed"
