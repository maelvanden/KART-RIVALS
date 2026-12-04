#!/usr/bin/env bash
# Tests SQL (pgTAP) : rejoue toutes les migrations sur une base Postgres vide, puis lance supabase/tests/*.test.sql.
#
#   scripts/db-test/run.sh            # base « kart_rivals_test » du serveur local (variables PG* respectées)
#
# Prérequis : Postgres 15+ avec PostGIS, pg_cron (chargé via shared_preload_libraries, cron.database_name = la base de
# test) et pgTAP. Voir .github/workflows/check-db.yml pour l'installation sur Ubuntu.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
DB="${TEST_DB:-kart_rivals_test}"
PSQL=(psql -X -q -v ON_ERROR_STOP=1 --no-psqlrc)

"${PSQL[@]}" -d postgres -c "drop database if exists $DB with (force)" -c "create database $DB"
"${PSQL[@]}" -d "$DB" -f "$ROOT/scripts/db-test/supabase-stubs.sql" >/dev/null 2>&1

LOG="$(mktemp)"
trap 'rm -f "$LOG"' EXIT
echo "Migrations…"
for f in "$ROOT"/supabase/migrations/*.sql; do
  # pg_net n'existe pas hors de Supabase : le schéma net est imité par supabase-stubs.sql.
  if ! sed -E 's/^\s*create extension if not exists pg_net.*$/-- pg_net : imité/I' "$f" \
      | "${PSQL[@]}" -d "$DB" -f - >/dev/null 2>"$LOG"; then
    echo "Échec de la migration $(basename "$f") :" >&2
    cat "$LOG" >&2
    exit 1
  fi
done
"${PSQL[@]}" -d "$DB" -c "create extension if not exists pgtap with schema extensions" >/dev/null
"${PSQL[@]}" -d "$DB" -f "$ROOT/scripts/db-test/test-helpers.sql" >/dev/null

echo "Tests…"
failed=0
for t in "$ROOT"/supabase/tests/*.test.sql; do
  out="$("${PSQL[@]}" -d "$DB" -At -f "$t" 2>&1)" || true
  if grep -qE '^not ok|ERROR|Looks like' <<<"$out"; then
    failed=1
    echo "✗ $(basename "$t")"
    grep -E '^not ok|^#|ERROR' <<<"$out" | sed 's/^/    /'
  else
    echo "✓ $(basename "$t") ($(grep -c '^ok' <<<"$out") vérifications)"
  fi
done
exit $failed
