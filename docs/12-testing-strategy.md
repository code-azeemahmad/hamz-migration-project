# Testing and Quality Strategy

## 1. Test layers
| Type | Coverage |
|---|---|
| Unit | Domain services, validation, state transitions |
| Integration | FastAPI, PostgreSQL, S3 adapter, Redis, worker |
| API | Schemas, status codes, auth and error contracts |
| E2E | Enquiry, assessment, booking, portal and admin workflows. Implemented with Playwright in `frontend/e2e/` (WP16): isolated stack on `hamz_test`, API `:8001`, Next.js `:3101`; `npm run test:e2e`. Covers booking hand-off, messaging, portal and staff navigation, phone layouts, and structural accessibility checks on every public page and workspace section (`e2e/accessibility.spec.ts`, HM-033). |
| Security | Authentication, authorisation, IDOR, upload and webhook. Phase 7 suites: `test_phase7_permission_matrix.py` (route coverage, role × route, object isolation), `test_phase7_csrf_coverage.py`, `test_phase7_rate_limiting.py`, `test_phase7_upload_abuse.py`, `test_phase7_session_hardening.py`; BFF `tests/bff-csrf-coverage.test.ts`; Playwright `e2e/security-headers.spec.ts` (CSP). Webhook tests are N/A: no inbound webhook surface exists (ADR-004, ODR-006). |
| Concurrency | Simultaneous booking and idempotent event handling |
| Performance | Concurrent users, API latency and background queues. k6 harness in `loadtest/` (`run-local.sh`, 50 VUs, PROPOSED thresholds); baseline in `docs/evidence/phase7/load-baseline-local.md`. |
| Recovery | Database and document restoration. `deploy/drills/backup_restore_drill.py` and `deploy/drills/rollback_drill.py` (local, `*_drill_test` databases only); `test_latest_migration_rolls_back_one_step_and_reapplies`. |
| SEO/accessibility | Metadata, crawlability, keyboard and semantic checks |

## 2. Mandatory negative security tests
- Applicant A cannot read Applicant B's profile/case.
- Applicant A cannot download Applicant B's document by changing an ID.
- Staff without permission cannot access admin settings.
- Expired/revoked sessions cannot access protected resources.
- Applicant cannot assign themselves a privileged role.
- Internal notes never appear in applicant APIs.
- Public users cannot access private API documentation or diagnostics.
- Upload cannot overwrite arbitrary S3 keys.
- Invalid, oversized or malicious files are rejected/quarantined.
- Webhook replay does not create duplicate appointments.
- Webhook with invalid signature is rejected.
- Concurrent booking attempts cannot double-book a slot.
- Presigned URLs expire and are not leaked into logs.

## 3. Business workflow tests
- Public contact submission creates enquiry and acknowledgement.
- Assessment follows conditional paths and records consent.
- Enquiry converts to applicant without data loss.
- Applicant sees only approved status and their own appointments.
- Booking is confirmed only after provider reconciliation.
- Reschedule/cancel history is retained.
- Document request and upload status update correctly.
- Notifications retry without undoing committed business operations.

## 4. Quality gates
Before merge: lint, type check, unit tests, relevant integration tests, secret/dependency scans. Before release: E2E, permission matrix, security tests, performance baseline, backup restore test, migration rehearsal, smoke tests and owner acceptance.

### 4a. Disposable test database (`WP14B`, `DEF-WP14A-07`)
Backend suites run destructive operations (including `alembic downgrade base`). They must only ever target a disposable database whose name ends in `_test`:
- `backend/tests/conftest.py` defaults `DATABASE_URL` to the local `hamz_test` database and aborts the run if `DATABASE_URL` or `MIGRATION_DATABASE_URL` names any other database (override only with an explicit `HAMZ_ALLOW_NON_TEST_DATABASE=1`).
- Create or reset the local test database with `backend/scripts/create_local_test_db.sh [--reset]`, then run with `MIGRATION_DATABASE_URL`/`DATABASE_URL` pointing at `hamz_test`, `alembic upgrade head`, and `pytest`.
- CI provisions its PostgreSQL service as `hamz_test`.

### 4b. Frontend test tiers
- **`npm test`** (CI, the default) runs self-contained Vitest suites: components, the BFF client and route handlers with mocked fetch. It needs no backend.
- **`npm run test:integration`** is opt-in. It runs the five BFF integration suites (`tests/bff-{auth,cases,documents,appointments}-integration.test.ts` and `tests/bff-notifications.test.ts`) through `scripts/run-integration.mjs`, which migrates **`hamz_test`** (or another `*_test` database named by `HAMZ_INTEGRATION_DB`), starts its own backend on `127.0.0.1:8002` against it, and runs the suites with `DATABASE_URL`, `MIGRATION_DATABASE_URL` and `INTERNAL_API_BASE_URL` pointing at that stack, so the suites' Python seed scripts and the BFF calls both use the test database. `vitest.config.ts` refuses `HAMZ_BFF_INTEGRATION=1` unless `DATABASE_URL` names a `*_test` database and `INTERNAL_API_BASE_URL` is set. The suites never touch `hamz_local` or the developer backend on `:8000` (before 2026-12-04 they did, which filled `hamz_local` with test consultants and open times). CI does not run them: it has no backend venv or server.
- **`npm run test:e2e`** (Playwright) starts its own isolated backend (`hamz_test`, `:8001`) and production web build (`:3101`). It covers the live browser → BFF → API flows. Since Phase 7 it also runs in CI (`e2e-browser` job). The E2E backend disables rate limits and the minimum form-fill time, because scripted browsers are fast and repeated runs share one IP.

### 4c. Phase 7 release-gate evidence (2026-12-05)
The evidence index for every gate in §4 is `docs/evidence/phase7/README.md`. Backend suites leave rate limits off by default (`conftest.py` fixture on the cached settings) and the rate-limit suite switches them on. The permission matrix must be updated with every new route: add the route to `POLICY` with the actors allowed past authorisation.

## 5. Evidence
Record command, environment, commit, result and known exclusions. Do not claim a test passed if it was not run. A green test suite is not proof of legal compliance or absence of vulnerabilities.
