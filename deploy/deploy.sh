#!/usr/bin/env bash
# Deploy one release, pinned by image digest, on the production host (ODR-008, GHCR).
#
# Invoked through SSM Run Command by .github/workflows/deploy.yml (no SSH). The workflow
# unpacks deploy/ plus a generated release.env into /opt/hamz/deploy first. Runs as root.
#
#   /opt/hamz/deploy/deploy.sh <release.env>                    # deploy
#   /opt/hamz/deploy/deploy.sh <release.env> --skip-migrations  # used by rollback.sh
#
# release.env holds exactly these lines (validated below, never sourced):
#   HAMZ_RELEASE_SHA=<40-hex git commit>
#   HAMZ_IMAGE_WEB=ghcr.io/<owner>/hamz-web@sha256:<64-hex>      (likewise API, WORKER, CADDY)
#
# Steps: validate release -> refresh env files -> pre-checks -> GHCR login (temporary,
# token from SSM SecureString) -> pull by digest -> DB check -> migrate (hamz_migration
# role) -> restart -> health checks -> smoke tests -> record last-known-good.
# Migrations are never downgraded here. See docs/13-production-runbook.md (rollback).
set -euo pipefail
umask 077
cd "$(dirname "$0")"

RELEASE_FILE="${1:?usage: deploy.sh <release.env> [--skip-migrations] [--action deploy|rollback]}"
shift
SKIP_MIGRATIONS=0
ACTION=deploy
while [ $# -gt 0 ]; do
  case "$1" in
    --skip-migrations) SKIP_MIGRATIONS=1 ;;
    --action) ACTION="${2:?}"; shift ;;
    *) echo "unknown argument: $1" >&2; exit 2 ;;
  esac
  shift
done

REGION="${AWS_REGION:-ap-southeast-2}"
STATE_DIR="${HAMZ_STATE_DIR:-/opt/hamz/state}"
ENV_DIR="${HAMZ_ENV_DIR:-/etc/hamz}"
COMPOSE=(docker compose -f docker-compose.prod.yml)
install -d -m 700 "$STATE_DIR"

log_event() { # result, detail: one JSON line per deploy/rollback attempt
  python3 -c 'import json,sys,datetime
print(json.dumps({"at": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"),
  "action": sys.argv[1], "release": sys.argv[2], "result": sys.argv[3], "detail": sys.argv[4]}))' \
    "$ACTION" "${HAMZ_RELEASE_SHA:-unknown}" "$1" "$2" >>"$STATE_DIR/deployments.log"
}

fail() {
  echo "DEPLOY FAILED: $*" >&2
  log_event failed "$*"
  "${COMPOSE[@]}" ps >&2 || true
  echo "Recovery: /opt/hamz/deploy/rollback.sh restores the last known good release." >&2
  exit 1
}

# --- 1. Validate the release file (strict format; it is data, never executed) ---
release_vars="$(python3 - "$RELEASE_FILE" <<'PY'
import re, shlex, sys
patterns = {
    "HAMZ_RELEASE_SHA": r"[0-9a-f]{40}",
    "HAMZ_IMAGE_WEB": r"ghcr\.io/[a-z0-9-]+/hamz-web@sha256:[0-9a-f]{64}",
    "HAMZ_IMAGE_API": r"ghcr\.io/[a-z0-9-]+/hamz-api@sha256:[0-9a-f]{64}",
    "HAMZ_IMAGE_WORKER": r"ghcr\.io/[a-z0-9-]+/hamz-worker@sha256:[0-9a-f]{64}",
    "HAMZ_IMAGE_CADDY": r"ghcr\.io/[a-z0-9-]+/hamz-caddy@sha256:[0-9a-f]{64}",
}
seen = {}
for line in open(sys.argv[1], encoding="ascii"):
    line = line.strip()
    if not line or line.startswith("#"):
        continue
    key, sep, value = line.partition("=")
    if not sep or key not in patterns or key in seen or not re.fullmatch(patterns[key], value):
        sys.exit(f"invalid release line for key {key!r}")
    seen[key] = value
missing = set(patterns) - set(seen)
if missing:
    sys.exit(f"release file missing: {sorted(missing)}")
for key, value in seen.items():
    print(f"export {key}={shlex.quote(value)}")
PY
)" || { echo "invalid release file" >&2; exit 2; }
eval "$release_vars"
echo "release ${HAMZ_RELEASE_SHA} (${ACTION})"

# --- 2. Runtime configuration from Parameter Store ---
./fetch-params.sh || fail "could not fetch parameters"
# WP14C NEW-01 defence in depth: the app's production checks only run when
# ENVIRONMENT=production. Refuse to start without it.
grep -qx 'ENVIRONMENT=production' "$ENV_DIR/api.env" || fail "api.env lacks ENVIRONMENT=production"

# --- 3. Pre-deployment checks ---
free_kb=$(df --output=avail / | tail -1)
[ "$free_kb" -gt 2097152 ] || fail "less than 2 GiB free on /"
systemctl is-active --quiet docker || fail "docker is not running"

# --- 4. Pull exact images from private GHCR with a throw-away credential ---
DOCKER_CONFIG="$(mktemp -d /run/hamz-docker.XXXXXX)"
export DOCKER_CONFIG
trap 'rm -rf "$DOCKER_CONFIG"' EXIT
ghcr_user=$(aws ssm get-parameter --region "$REGION" --name /hamz/prod/ghcr/USERNAME \
  --query Parameter.Value --output text) || fail "GHCR username parameter missing"
aws ssm get-parameter --region "$REGION" --name /hamz/prod/ghcr/READ_TOKEN --with-decryption \
  --query Parameter.Value --output text |
  docker login ghcr.io --username "$ghcr_user" --password-stdin >/dev/null || fail "GHCR login failed"
"${COMPOSE[@]}" --profile migrate pull --quiet || fail "image pull failed"
docker logout ghcr.io >/dev/null 2>&1 || true
rm -rf "$DOCKER_CONFIG"

# --- 5. Database connectivity (migration role) and migrations ---
"${COMPOSE[@]}" --profile migrate run --rm migrate alembic current >/dev/null ||
  [ "$SKIP_MIGRATIONS" = 1 ] || fail "database not reachable with the migration role"
if [ "$SKIP_MIGRATIONS" = 0 ]; then
  ./migrate.sh || fail "migration failed (no automatic downgrade; see runbook)"
fi

# --- 6. Restart application containers ---
"${COMPOSE[@]}" up -d --remove-orphans || fail "compose up failed"

# --- 7. Health: api + web healthy, worker and caddy running and not restarting ---
healthy=0
for _ in $(seq 1 36); do
  if "${COMPOSE[@]}" ps --format json api web worker caddy | python3 -c '
import json, sys
rows = {r["Service"]: r for r in (json.loads(l) for l in sys.stdin if l.strip())}
ok = all(rows.get(s, {}).get("Health") == "healthy" for s in ("api", "web"))
ok = ok and all(rows.get(s, {}).get("State") == "running" for s in ("worker", "caddy"))
sys.exit(0 if ok else 1)'; then
    healthy=1
    break
  fi
  sleep 5
done
[ "$healthy" = 1 ] || fail "containers did not become healthy"

restarts_before=$(docker inspect -f '{{.RestartCount}}' "$("${COMPOSE[@]}" ps -q worker)")
sleep 20
restarts_after=$(docker inspect -f '{{.RestartCount}}' "$("${COMPOSE[@]}" ps -q worker)")
[ "$restarts_before" = "$restarts_after" ] || fail "worker is restarting"

# API readiness (database reachable with the app role).
"${COMPOSE[@]}" exec -T api python -c \
  "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/v1/ready', timeout=5)" ||
  fail "API readiness check failed"

# --- 8. Smoke tests through Caddy (HTTPS origin) ---
origin_host=$(sed -n 's/^ORIGIN_HOST=//p' "$ENV_DIR/caddy.env")
hdr=$(mktemp)
trap 'rm -rf "$DOCKER_CONFIG" "$hdr"' EXIT
printf 'X-Origin-Verify: %s\n' "$(sed -n 's/^ORIGIN_VERIFY_SECRET=//p' "$ENV_DIR/caddy.env")" >"$hdr"
smoke_ok=0
for _ in $(seq 1 60); do # first boot: allow ~5 min for the ACME DNS-01 certificate
  code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 \
    --resolve "$origin_host:443:127.0.0.1" -H @"$hdr" "https://$origin_host/" || true)
  if [[ "$code" =~ ^(200|30[1278])$ ]]; then smoke_ok=1; break; fi
  sleep 5
done
[ "$smoke_ok" = 1 ] || fail "HTTPS smoke test through Caddy failed (last status $code)"
direct=$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 \
  --resolve "$origin_host:443:127.0.0.1" "https://$origin_host/" || true)
[ "$direct" = 403 ] || fail "origin accepted a request without X-Origin-Verify (status $direct)"

# --- 9. Record last known good ---
# A deploy rotates current -> previous. A rollback does not rotate, so a second
# rollback cannot bring back the release that was just rolled back.
if [ "$ACTION" = deploy ] && [ -f "$STATE_DIR/current.env" ] &&
  ! cmp -s "$STATE_DIR/current.env" "$RELEASE_FILE"; then
  cp -p "$STATE_DIR/current.env" "$STATE_DIR/previous.env"
fi
install -m 600 "$RELEASE_FILE" "$STATE_DIR/current.env"
log_event succeeded "healthy; smoke tests passed"
docker image prune -f >/dev/null
echo "DEPLOY OK: ${HAMZ_RELEASE_SHA} (${ACTION})"
