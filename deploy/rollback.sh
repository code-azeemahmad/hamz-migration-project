#!/usr/bin/env bash
# Restore a known good release on the production host (ODR-008). Runs as root via SSM
# Run Command (.github/workflows/deploy.yml, action=rollback) or Session Manager.
#
#   rollback.sh last-good   # after a FAILED deploy: back to the release recorded as
#                           # current (the last one that passed health and smoke tests)
#   rollback.sh previous    # undo a SUCCESSFUL deploy: back to the release before it
#
# Images are restored by digest. Database migrations are NOT downgraded: releases must
# keep the expand/contract rule (N-1 code runs on the N schema; rehearsed by
# deploy/drills/rollback_drill.py). If a migration was destructive, restore the database
# with RDS point-in-time recovery instead (docs/13-production-runbook.md) - that is an
# owner-approved incident action, never automatic.
set -euo pipefail
cd "$(dirname "$0")"
STATE_DIR="${HAMZ_STATE_DIR:-/opt/hamz/state}"
case "${1:-}" in
  last-good) target="$STATE_DIR/current.env" ;;
  previous) target="$STATE_DIR/previous.env" ;;
  *) echo "usage: rollback.sh last-good|previous" >&2; exit 2 ;;
esac
[ -f "$target" ] || { echo "no recorded release at $target" >&2; exit 1; }
work="$(mktemp)"
trap 'rm -f "$work"' EXIT
cp "$target" "$work"
exec ./deploy.sh "$work" --skip-migrations --action rollback
