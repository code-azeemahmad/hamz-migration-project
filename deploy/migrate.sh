#!/usr/bin/env bash
# Apply Alembic migrations with the migration role (SEC-16), before the app restarts.
# Usage: sudo ECR_REGISTRY=... IMAGE_TAG=... ./deploy/migrate.sh
# Take or confirm a recent RDS snapshot first for any destructive migration
# (docs/13-production-runbook.md).
set -euo pipefail
cd "$(dirname "$0")"
: "${ECR_REGISTRY:?}" "${IMAGE_TAG:?}"
docker compose -f docker-compose.prod.yml --profile migrate run --rm migrate
