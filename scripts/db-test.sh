#!/usr/bin/env bash
set -euo pipefail

TEST_DB="staysphere_test"
PG_BIN="${PG_BIN:-$HOME/Applications/Postgres.app/Contents/Versions/16/bin}"

if ! command -v psql >/dev/null 2>&1; then
  export PATH="$PG_BIN:$PATH"
fi

dropdb --if-exists "$TEST_DB"
createdb "$TEST_DB"
psql -d "$TEST_DB" -v ON_ERROR_STOP=1 -f rules/001_schema.sql
psql -d "$TEST_DB" -v ON_ERROR_STOP=1 -f rules/002_rules.sql
psql -d "$TEST_DB" -v ON_ERROR_STOP=1 -f rules/003_tests.sql
dropdb --if-exists "$TEST_DB"
echo "All SQL tests passed!"
