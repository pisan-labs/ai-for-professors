#!/usr/bin/env bash
# Applies the migrations twice to a scratch database and runs tests/db/gallery.sql, progress.sql and admin.sql.
# Needs a local PostgreSQL you can throw away; nothing real is touched.
#   PGHOST=/path/to/socket PGPORT=54329 PGUSER=postgres tests/db/run.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
db="afp_gallery_test_$$"
psql -q -d postgres -c "create database $db" >/dev/null
trap 'psql -q -d postgres -c "drop database if exists $db" >/dev/null' EXIT
run() { psql -q -v ON_ERROR_STOP=1 -d "$db" "$@"; }
run -f tests/db/stubs.sql
for m in supabase/migrations/*.sql; do run -f "$m"; done
for m in supabase/migrations/*.sql; do run -f "$m"; done
run -f tests/db/gallery.sql 2>&1 | sed -n 's/^psql:.*NOTICE:  //p; s/^NOTICE:  //p; /ERROR/p'
run -f tests/db/progress.sql 2>&1 | sed -n 's/^psql:.*NOTICE:  //p; s/^NOTICE:  //p; /ERROR/p'
run -f tests/db/admin.sql 2>&1 | sed -n 's/^psql:.*NOTICE:  //p; s/^NOTICE:  //p; /ERROR/p'
echo "database checks passed"
