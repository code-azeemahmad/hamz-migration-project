#!/usr/bin/env bash
# Phase 7 LOCAL load-test baseline (HM-037). Synthetic data, *_test database only, $0.
#
# Starts a production build of the Next.js BFF (:3102) and FastAPI (:8002) against hamz_test,
# seeds synthetic users with ready sessions, runs k6 in Docker (grafana/k6) and stops
# everything. A laptop is not the AWS host: treat the numbers as a regression baseline,
# not as production capacity evidence (the AWS run stays open, docs/evidence/phase7).
#
#   loadtest/run-local.sh                      # 10-minute soak at 50 VUs
#   DURATION=1m SCALE=0.2 loadtest/run-local.sh  # quick smoke
#   SKIP_BUILD=1 loadtest/run-local.sh         # reuse the last `next build`
#
# Env: WORK_DIR (default: mktemp) holds the throwaway session file, logs and the summary.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WORK_DIR="${WORK_DIR:-$(mktemp -d)}"
TEST_DB="${LOADTEST_DATABASE_NAME:-hamz_test}"
API_PORT=8002
WEB_PORT=3102
DURATION="${DURATION:-10m}"
SCALE="${SCALE:-1}"

if [[ "$TEST_DB" != *_test ]]; then
  echo "Refusing: load tests run only against a *_test database" >&2
  exit 1
fi

export ENVIRONMENT=local
export DATABASE_URL="postgresql+psycopg://hamz_app:hamz_app_local_only@localhost:5432/${TEST_DB}"
export MIGRATION_DATABASE_URL="postgresql+psycopg://hamz_migration:hamz_migration_local_only@localhost:5432/${TEST_DB}"
mkdir -p "$WORK_DIR"
chmod 700 "$WORK_DIR"
SEED="$WORK_DIR/sessions.json"

cleanup() {
  [[ -n "${API_PID:-}" ]] && kill "$API_PID" 2>/dev/null || true
  [[ -n "${WEB_PID:-}" ]] && kill "$WEB_PID" 2>/dev/null || true
  # `npx next start` hands off to a `next-server` process: stop whatever holds the port.
  local pid
  for pid in $(ss -ltnp 2>/dev/null | grep ":${WEB_PORT} " | grep -o 'pid=[0-9]*' | cut -d= -f2); do
    kill "$pid" 2>/dev/null || true
  done
  rm -f "$SEED"
}
trap cleanup EXIT

for port in "$API_PORT" "$WEB_PORT"; do
  if ss -ltn | grep -q ":${port} "; then
    echo "Port ${port} is already in use; stop that process first." >&2
    exit 1
  fi
done

cd "$ROOT/backend"
.venv/bin/alembic upgrade head >/dev/null
.venv/bin/python scripts/seed_loadtest.py --out "$SEED"

# Rate limits are per user/IP and every k6 VU shares one address; they are exercised by
# tests/test_phase7_rate_limiting.py instead. Everything else matches production (1 worker).
RATE_LIMIT_ENABLED=false BOT_MIN_FORM_FILL_SECONDS=0 LOG_LEVEL=WARNING \
ALLOWED_ORIGINS="[\"http://localhost:${WEB_PORT}\"]" PUBLIC_BASE_URL="http://localhost:${WEB_PORT}" \
  .venv/bin/python -m uvicorn app.main:app --host 127.0.0.1 --port "$API_PORT" \
  >"$WORK_DIR/api.log" 2>&1 &
API_PID=$!

cd "$ROOT/frontend"
if [[ "${SKIP_BUILD:-0}" != "1" ]]; then
  cp next-env.d.ts "$WORK_DIR/next-env.d.ts.bak"
  npx next build >"$WORK_DIR/build.log" 2>&1
  cp "$WORK_DIR/next-env.d.ts.bak" next-env.d.ts
fi
INTERNAL_API_BASE_URL="http://127.0.0.1:${API_PORT}" BFF_ALLOWED_ORIGINS="http://localhost:${WEB_PORT}" \
  npx next start --port "$WEB_PORT" >"$WORK_DIR/web.log" 2>&1 &
WEB_PID=$!

for _ in $(seq 1 60); do
  if curl -fsS "http://127.0.0.1:${API_PORT}/api/v1/health" >/dev/null 2>&1 \
    && curl -fs -o /dev/null "http://localhost:${WEB_PORT}/"; then
    break
  fi
  sleep 2
done

docker run --rm --network host --user "$(id -u):$(id -g)" \
  -v "$ROOT/loadtest:/scripts:ro" -v "$WORK_DIR:/seed" \
  -e BASE_URL="http://localhost:${WEB_PORT}" -e DURATION="$DURATION" -e SCALE="$SCALE" \
  -e SEED_FILE=/seed/sessions.json \
  grafana/k6:latest run --summary-export /seed/summary.json /scripts/hamz.js \
  | tee "$WORK_DIR/k6.txt"
status=${PIPESTATUS[0]}

echo "k6 exit status: $status (99 = thresholds failed). Results: $WORK_DIR"
exit "$status"
