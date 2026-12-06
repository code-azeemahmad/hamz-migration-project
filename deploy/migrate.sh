#!/usr/bin/env bash
# Apply Alembic migrations with the migration role (SEC-16), before the app restarts.
# Usage: called by deploy.sh (HAMZ_IMAGE_* exported from the release file).
# Take or confirm a recent RDS snapshot first for any destructive migration
# (docs/13-production-runbook.md).
set -euo pipefail
cd "$(dirname "$0")"
: "${HAMZ_IMAGE_API:?}"
docker compose -f docker-compose.prod.yml --profile migrate run --rm migrate
