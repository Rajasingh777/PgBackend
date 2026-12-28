#!/usr/bin/env bash
set -euo pipefail

DB_NAME="${DB_NAME:-staysphere}"
DB_USER="${DB_USER:-staysphere}"
DB_PASS="${DB_PASS:-staysphere_dev_password}"
PG_BIN="${PG_BIN:-$HOME/Applications/Postgres.app/Contents/Versions/16/bin}"

if ! command -v psql >/dev/null 2>&1; then
  export PATH="$PG_BIN:$PATH"
fi

echo "Ensuring PostgreSQL role '$DB_USER' and database '$DB_NAME'..."
psql -d postgres -v ON_ERROR_STOP=1 <<SQL
DO \$\$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '$DB_USER') THEN
    CREATE ROLE $DB_USER LOGIN PASSWORD '$DB_PASS';
  END IF;
END \$\$;
SQL

if ! psql -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname = '$DB_NAME'" | grep -q 1; then
  createdb -O "$DB_USER" "$DB_NAME"
fi

echo "Applying rules/001_schema.sql..."
psql -d "$DB_NAME" -v ON_ERROR_STOP=1 -f rules/001_schema.sql

echo "Applying rules/002_rules.sql..."
psql -d "$DB_NAME" -v ON_ERROR_STOP=1 -f rules/002_rules.sql

echo "Granting staysphere_app, staysphere_auth, staysphere_platform roles to $DB_USER..."
psql -d "$DB_NAME" -v ON_ERROR_STOP=1 <<SQL
GRANT staysphere_app, staysphere_auth, staysphere_platform TO $DB_USER;
ALTER ROLE $DB_USER NOINHERIT;
SQL

echo "Database setup complete!"
