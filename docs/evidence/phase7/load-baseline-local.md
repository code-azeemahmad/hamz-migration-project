# Local load-test baseline (HM-037)

**Result: PASS against the PROPOSED targets** (the targets still need owner approval).

Written for the owner and the operations reviewer. The run was local, used synthetic data and cost nothing. A laptop is not the production host (`t4g.small`, 2 vCPU / 2 GB, behind CloudFront). Read these numbers as a **regression baseline and a check that the stack holds 50 concurrent users without errors**, not as evidence of production capacity. The AWS run is still open (see "Still open" below).

## Run

| Field | Value |
|---|---|
| Command | `WORK_DIR=<scratch> SKIP_BUILD=1 DURATION=10m SCALE=1 loadtest/run-local.sh` |
| Run at (UTC) | 2026-12-05, 10-minute soak, finished 01:44 |
| Commit | `0eac91a` (k6 scripts as committed with this file) |
| Stack | Next.js production build (`next start`, :3102) → BFF → FastAPI (uvicorn, **1 worker**, as in production) → PostgreSQL 16 (Docker), database `hamz_test` |
| Load generator | `grafana/k6` v2.4.0 in Docker, same host (12 CPU, 15 GB RAM, WSL2) |
| Data | 60 synthetic applicants with cases, 6 consultants (`backend/scripts/seed_loadtest.py`) |

## Workload (50 virtual users for 10 minutes)

| Scenario | VUs | Each iteration (think time 1–5 s) |
|---|---|---|
| Public browsing | 25 | one SSR page (home, services, about, contact, assessment, booking) and the consultation types |
| Applicant portal | 15 | portal page, `auth/me`, cases, case detail, messages, documents, notifications; 30 % send a message, 10 % upload a PDF |
| Staff workspace | 8 | admin page, case list, case detail, internal notes, enquiries, message threads; 20 % add an internal note |
| Public enquiry | 2 | contact form submission every 5–10 s |

## Results

| Metric | Target (PROPOSED) | Measured | Result |
|---|---|---|---|
| Read p95 | < 500 ms | **19.2 ms** (p99 35.0 ms, max 443 ms) | PASS |
| Write p95 | < 1000 ms | **50.4 ms** (p99 86.3 ms, max 206 ms) | PASS |
| Error rate | < 1 % | **0.00 %** (0 of 42,398 requests) | PASS |
| Checks (2xx on every step) | > 99 % | **100 %** (42,398 of 42,398) | PASS |
| Throughput | — | 70.1 requests/s, 11,566 journeys | — |

All 24 named steps passed, including SSR pages, uploads, messages and internal notes. The raw k6 summary is in `load-baseline-local-summary.json`.

## Exclusions and caveats

- **Rate limits were switched off for the run** (`RATE_LIMIT_ENABLED=false`). All virtual users share one IP address and reuse a few accounts, so the limits would have stopped the test. The limits are covered by `backend/tests/test_phase7_rate_limiting.py`.
- **No password logins.** Sessions are issued directly so the run measures the application rather than argon2id password hashing. Login is deliberately slow and also rate-limited.
- Local disk vault instead of S3. No GuardDuty scan delay, no CloudFront or Caddy, no network latency, and no TLS.
- The load generator and the stack shared one machine. The 2 GB production host has much less headroom than this machine. Measuring memory under load on `t4g.small` is part of the AWS run.

## Still open (needs ODR-007 approval and spend, about US$20–100 per the AWS plan)

- Repeat this run against the provisioned stack, through CloudFront and the WAF (AWS plan line 303), from a client outside AWS.
- Watch host memory, RDS CPU and connections, and the worker queue during the run.
- Owner to approve or adjust the PROPOSED targets (`decisions.md`, Phase 7 entry).
