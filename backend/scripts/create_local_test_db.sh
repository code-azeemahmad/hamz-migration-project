#!/usr/bin/env bash
# Create (or reset) the disposable local test database `hamz_test` inside the local
# Docker PostgreSQL container, mirroring docker/postgres/init-roles.sql for hamz_local.
#
# Local development only. Never point this at staging/production.
#
# Usage:  backend/scripts/create_local_test_db.sh [--reset]
# Then:   cd backend
#         export MIGRATION_DATABASE_URL=postgresql+psycopg://hamz_migration:hamz_migration_local_only@localhost:5432/hamz_test
#         export DATABASE_URL=postgresql+psycopg://hamz_app:hamz_app_local_only@localhost:5432/hamz_test
#         alembic upgrade head && pytest
set -euo pipefail

CONTAINER="${HAMZ_PG_CONTAINER:-hamz-local-postgres}"
PG_USER="${POSTGRES_USER:-hamz_migration}"
TEST_DB="hamz_test"

if [[ "${TEST_DB}" != *_test ]]; then
  echo "Refusing: test database name must end in _test" >&2
  exit 1
fi

psql_admin() {
  docker exec -i "${CONTAINER}" psql -v ON_ERROR_STOP=1 -U "${PG_USER}" -d postgres "$@"
}

if [[ "${1:-}" == "--reset" ]]; then
  psql_admin -c "DROP DATABASE IF EXISTS ${TEST_DB} WITH (FORCE);"
fi

if ! psql_admin -tAc "SELECT 1 FROM pg_database WHERE datname = '${TEST_DB}'" | grep -q 1; then
  psql_admin -c "CREATE DATABASE ${TEST_DB} OWNER ${PG_USER};"
fi

docker exec -i "${CONTAINER}" psql -v ON_ERROR_STOP=1 -U "${PG_USER}" -d "${TEST_DB}" <<SQL
DO \$\$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'hamz_app') THEN
        CREATE ROLE hamz_app LOGIN PASSWORD 'hamz_app_local_only';
    END IF;
END
\$\$;
GRANT CONNECT ON DATABASE ${TEST_DB} TO hamz_app;
GRANT USAGE ON SCHEMA public TO hamz_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO hamz_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO hamz_app;
SQL

echo "Disposable test database '${TEST_DB}' is ready in container '${CONTAINER}'."
