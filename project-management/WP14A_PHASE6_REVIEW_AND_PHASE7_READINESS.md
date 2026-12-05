# WP14A — Phase 6 Completion Review & Phase 7 Readiness Assessment

**Date:** 2026-12-04
**Status:** `SUBMITTED FOR OWNER REVIEW`. Assessment only; no code, infrastructure, Git or governance records were changed.
**Reviewer:** AI engineering agent (Claude Code), evidence-based review of repository state.
**Companion documents:** `PRODUCTION_SECURITY_GAP_REGISTER.md`, `AWS_PRODUCTION_TRANSITION_PLAN.md`, `GOVERNANCE_DECISION_PROPOSAL_ODR-006.md`, `AWS_DISCOVERY_REPORT_2026-12-04.md`.

---

## 1. Repository baseline (evidence)

| Item | Observed value |
|---|---|
| Branch | `main` |
| HEAD | `ee29f68` — *feat: implement notifications, email communications, and background worker jobs* |
| `origin/main` (local tracking ref, not re-fetched) | `ee29f68`, so HEAD matches the last known remote state; no unpushed commits |
| Uncommitted tracked changes | 10 files (+322 / −36): WP13C remediation (`templates.py`, `notification_service.py`, `communications/__init__.py`, `test_wp13_notifications.py`), docs (`02`, `08`), PM records (`changelog`, `progress`, `tasks`), and `frontend/next-env.d.ts` |
| Untracked | `project-management/AWS_DISCOVERY_REPORT_2026-12-04.md` (from the prior discovery task) plus the four WP14A deliverables |
| Agent rules read | `CLAUDE.md`, `AGENTS.md` (incl. AWS Agent Toolkit block), `docs/02, 03, 07(part), 08(part), 10, 11, 14`, `decisions.md` (ODR-001…005, ADR-001…018), `tasks.md`, `roadmap.md`, `LEGAL_AND_BUSINESS_VERIFICATION_CHECKLIST.md`, `changelog.md` |

### 1.1 WP13C uncommitted changes: review
| Change | Assessment |
|---|---|
| `validate_email_url()` + use in all 7 templates (DEF-WP13-03) | Correct: allow-lists `http/https`, requires host, rejects control chars, escapes before `href`. **Residual:** `http` is still allowed; production should require `https` (see SEC-02). |
| Reminder annulment when rescheduled to ≤24h (DEF-WP13-04) | Correct and tested. |
| Docs for at-least-once delivery / stale `SENDING` (DEF-WP13-01/02) | Accurate description of current behaviour. |
| `frontend/next-env.d.ts` (`.next/types` → `.next/dev/types`) | **Generated artefact from `next dev`; should not be committed.** Recommend reverting this one file before the WP13C commit (owner action; not done by me). |

**Recommendation:** after owner review, commit WP13C as its own commit (excluding `next-env.d.ts`) **before** any WP14B work, so WP14A findings are traceable to a fixed baseline.

### 1.2 Verification re-run (performed 2026-12-04, non-destructive)
| Gate | Result |
|---|---|
| `ruff check .` (backend) | **PASS**, all checks passed |
| `ruff format --check .` | **PASS**, 115 files formatted |
| `mypy app` | **PASS**, 0 issues in 94 source files |
| `pytest -q` (without `DATABASE_URL`/`MIGRATION_DATABASE_URL` env) | **43 passed, 29 skipped, 0 failed** |
| Frontend `tsc --noEmit` | **PASS** |
| Frontend `eslint .` | **PASS** |
| Frontend `vitest run` | **PASS**, 67/67 tests, 8 files |
| `next build` | **Not run.** It rewrites `next-env.d.ts` (would alter uncommitted work) |
| Full DB suite (recorded as 72/72) | **Not reproduced.** `test_db_migrations.py` runs `alembic downgrade base` against the configured database, which would wipe the shared local dev DB. **Recommendation:** add an isolated, disposable test database (e.g., a `hamz_test` DB or testcontainers) so the full suite can be run safely by any reviewer. |

---

## 2. Phase 6 Completion Review (Appointment engine)

Roadmap Phase 6 scope: provider selection/integration, categories & availability, booking confirmation, reschedule/cancel, time-zone conversion, meeting integration, reminders and webhook processing.
**Exit gate:** *concurrency, webhook replay and timezone tests.*

### 2.1 Scope-by-scope assessment

| Phase 6 item | Evidence | Status |
|---|---|---|
| Provider selection | ADR-004 Option A approved (ODR-002/004), Google only | **MET** |
| Provider integration | `MockGoogleCalendarAdapter`, `MockGoogleCalendarProvider`, `MockGoogleMeetProvider`; `google_calendar_mode: Literal["mock"]`. No real Google API client, OAuth flow, token storage or scopes exist | **PARTIAL** (mock only; live OAuth not authorised) |
| Categories & availability | `AvailabilityService` (rules, blackouts, buffers, busy blocks, min notice), consultation types API | **MET** (local) |
| Booking confirmation | `AppointmentService.book_appointment`, idempotency key, `btree_gist` exclusion constraint → 409 | **MET** (local) |
| Reschedule / cancel | 24h self-service rule, staff override, reminder lifecycle (WP13C) | **MET** (local) |
| Time-zone conversion | `zoneinfo`, UTC storage, Melbourne/Karachi rendering | **MET** (tests exist) |
| Meeting integration | Mock Meet links, Fernet-encrypted meeting URL, auth-gated decryption | **PARTIAL** (mock; local key only) |
| Reminders | Transactional outbox + 24h reminders + worker | **MET** (local) |
| Webhook processing | `webhook_events` table + `WebhookStatus` enum + unique `(provider, provider_event_id)` exist; **no webhook endpoint, signature/channel-token verification, or processor exists** | **NOT MET** |

### 2.2 Exit gate assessment
| Exit criterion | Status |
|---|---|
| Concurrency tests | **Evidenced** (exclusion-constraint, concurrent booking/version tests recorded in WP12/WP11) |
| Timezone tests | **Evidenced** (WP12 suite) |
| Webhook replay tests | **Not evidenced.** No webhook ingestion code exists to test |

**WP14A Verdict — Phase 6:** **`CONDITIONALLY COMPLETE (LOCAL, MOCKED-PROVIDER SCOPE)`**. The appointment engine is functionally complete and well tested locally, but the Phase 6 exit gate is **not fully met**: (a) webhook processing and replay tests are absent, and (b) Google Calendar/Meet integration is mock-only. Both depend on live Google OAuth, which is not authorised (ODR-005, LBV-12). Recommend recording a **formal Phase 6 exit exception** that carries these two items into a dedicated work package (`WP-AWS-08`, live Google integration in staging).

### 2.3 Applicant end-to-end journey

| Step | Backend | Frontend | Finding |
|---|---|---|---|
| Public enquiry / smart assessment | `POST /public/enquiries` | Public pages (HM-009: UI prototypes with mock data) | Partially wired |
| Register | `POST /auth/register` | `/register` | OK |
| **Verify email** | Token emailed as `http://localhost:3000/auth/verify?token=…` | Route is **`/verify-email`** | **DEFECT: link path mismatch + hard-coded localhost** (DEF-WP14A-01) |
| Login (+ MFA for staff) | OK | `/login` | **DEFECT: open redirect via `?redirect=`** (DEF-WP14A-03) |
| **Password reset** | Link `http://localhost:3000/auth/reset-password?token=…` | Route is **`/reset-password`** | **DEFECT: path mismatch + localhost** (DEF-WP14A-01) |
| Book consultation | Live BFF routes (DEF-WP12-03 fixed) | `consultation-booking-flow.tsx` links to **`/auth/login?redirect=…`**, but the route is `/login` | **DEFECT: broken link** (DEF-WP14A-02) |
| Portal: appointments, documents, notifications | APIs implemented with IDOR guards | `/portal` renders `ApplicantPortalPrototype` (client component, no server-side session gate) | Prototype-grade UI (HM-008) |
| End-to-end automated test | None | None | **GAP: no browser E2E suite** |

### 2.4 Consultant & administrator functionality
- **Backend:** case management, assignment, internal notes (separate from applicant-visible), tasks, document review/download with access logs, appointment overrides, sync status/trigger, audit-log listing, job status/sweep. RBAC and consultant scoping remediated (DEF-WP11-01, DEF-WP12-01/02).
- **Frontend:** `/admin` renders `AdminCommandCenterPrototype` (≈1,000 lines; HM-008 states *"visual mockups only, not secured apps"*). No server-side route guard; protection relies on BFF/FastAPI rejecting data calls.
- **Assessment:** backend is production-shaped; **admin/consultant UI is not production-grade** and needs a scoped build-out plus server-side gating (SEC-06).

### 2.5 Background worker & notification reliability
| Aspect | Finding |
|---|---|
| Durability | Transactional outbox in PostgreSQL; jobs committed atomically with business events. **Good.** |
| Concurrency | `FOR UPDATE SKIP LOCKED`. **Good.** |
| Retries / DLQ | 3 attempts, 30/60/120 s backoff → `DEAD_LETTER`. **Good.** No alerting on DLQ growth yet. |
| Delivery semantics | At-least-once (documented, DEF-WP13-01). Acceptable; SES duplicates possible on crash. |
| Process model | `run_worker_loop()` polling loop with signal handling; also an admin "sweep" endpoint that runs jobs **inside an API request** (should be restricted/disabled in production; long sweeps tie up API workers). |
| **Security** | **Raw email-verification and password-reset tokens are persisted in plaintext in `background_jobs.payload_json`, duplicated under `template_context` and `context`, and are never purged** (SEC-01, **High**). |
| Configuration | Auth links hard-coded to `http://localhost:3000` (SEC-02). |
| Ops | No heartbeat/health endpoint for the worker; no metrics (queue depth, DLQ count) exported. |

### 2.6 Google Calendar & Google Meet readiness
| Requirement | Status |
|---|---|
| Provider abstraction (`CalendarProvider`, `MeetingProvider`) | Ready (two parallel abstractions exist: `app/calendar/*` and `app/integrations/*`; **consolidate** to one) |
| Real Google API client (`google-api-python-client` / REST) | Not started |
| OAuth 2.0 consent flow for consultant account, offline refresh token | Not started |
| Refresh-token storage encrypted with KMS | Not started (only local Fernet exists) |
| Google OAuth app verification (sensitive Calendar scopes) | Not started (external; weeks of lead time; LBV-12) |
| Push notifications (watch channels) **or** polling sync | Polling-style staleness check exists (15 min SLA); push webhook not implemented |
| Data minimisation in event payloads | Enforced in mock (no PII in summary). Must be re-verified against the real API |
| Cross-border disclosure (APP 8) | **Legal approval pending** (LBV-12, LBV-14) |

**Readiness:** `NOT READY FOR LIVE`. Architecture ready; implementation and legal approvals outstanding.

### 2.7 Acceptance conditions carried forward
| Ref | Condition | Status |
|---|---|---|
| ODR-002 policies (fail-closed sync, external-deletion recreate, auto + manual meeting links) | Implemented against mocks | Re-verify with live Google |
| DEF-WP11-03 | Plaintext at rest in local vault | **Open** (must close before cloud: S3 SSE-KMS) |
| DEF-WP11-06 | No orphan-file reconciliation | Open (accepted, low) |
| DEF-WP13-01 | At-least-once duplicates | Accepted, documented |
| DEF-WP13-02 | Stale `SENDING` recovery if refactored | Documented boundary |
| `min_booking_notice_hours = 2` | "Unratified technical default" | Needs LBV-07 owner ratification |
| HM-008 / HM-009 | Portal/Admin/Public UI are prototypes | Open |

### 2.8 New defects identified by WP14A

| ID | Severity | Title | Location |
|---|---|---|---|
| DEF-WP14A-01 | **High** | Auth emails link to hard-coded `http://localhost:3000/auth/verify` and `/auth/reset-password`; actual routes are `/verify-email` and `/reset-password`; no configurable public base URL; `http` scheme | `backend/app/security/auth_tokens.py:68,122` |
| DEF-WP14A-02 | Medium | Booking flow links to `/auth/login?redirect=…`, but the route is `/login` | `frontend/components/public/consultation-booking-flow.tsx:359` |
| DEF-WP14A-03 | **High** | Open redirect: `redirect` query param passed unvalidated to `router.push` after login | `frontend/components/auth/login-form.tsx:15,29,61` |
| DEF-WP14A-04 | **High** | Raw auth tokens persisted in plaintext in `background_jobs.payload_json` (twice) and never purged; also written into local email files | `backend/app/services/notification_service.py:87-96`, `auth_tokens.py` |
| DEF-WP14A-05 | Medium | No server-side route protection for `/portal/*` and `/admin/*` pages (no `middleware.ts`/`proxy.ts`) | `frontend/app/portal`, `frontend/app/admin` |
| DEF-WP14A-06 | Medium | No webhook ingestion endpoint / replay tests (Phase 6 exit criterion) | n/a |
| DEF-WP14A-07 | Medium | Full DB test suite cannot be run without wiping the shared dev DB (`downgrade base`) | `backend/tests/test_db_migrations.py:32-36` |
| DEF-WP14A-08 | Low | `/api/docs` and `/api/openapi.json` exposed in every environment | `backend/app/main.py:18-19` |
| DEF-WP14A-09 | Low | No `.dockerignore`; build context includes `.venv`, `storage/vault`, `storage/emails` (synthetic documents/tokens) | `backend/` |
| DEF-WP14A-10 | Low | Two parallel calendar/meeting provider abstractions (`app/calendar` and `app/integrations`) | backend |
| DEF-WP14A-11 | Low | Uncommitted `next-env.d.ts` dev-path artefact | `frontend/next-env.d.ts` |

Full security analysis: see `PRODUCTION_SECURITY_GAP_REGISTER.md`.

---

## 3. Phase 7 Readiness Assessment (Testing & hardening)

Phase 7 scope: unit, integration & E2E testing; permission & security testing; load testing; backup restoration; deployment rollback testing; privacy/compliance review.
**Exit gate:** production readiness evidence and signed risk acceptance.

| Phase 7 activity | Prerequisite | Current readiness |
|---|---|---|
| Unit & integration tests | Test suites + safe isolated test DB | **Partially ready**: strong suites exist; isolate test DB (DEF-WP14A-07) |
| E2E tests | Browser E2E framework (e.g., Playwright), production-grade portal/admin UI | **Not ready**: no E2E harness; UIs are prototypes |
| Permission/IDOR testing | Permission matrix (`docs/06`) | **Ready to start**: backend guards exist; needs systematic matrix-driven test generation |
| Security testing (DAST/pen test) | Deployed staging environment | **Not ready**: no staging (Phase 2 not executed) |
| Load testing | Representative staging infra | **Not ready**: no staging |
| Backup restoration (HM-019) | RDS + S3 + backup policy (ADR-013) | **Not ready**: no infrastructure; ADR-013 PROPOSED |
| Deployment rollback | CI/CD pipeline to staging | **Not ready**: CI has no deploy stage |
| Privacy/compliance review (HM-018) | LBV-09–LBV-14 | **Blocked**: legal items pending |

> **Update 2026-12-05 (Phase 7 local work; historical table above kept as written).** ADR-013 has been APPROVED since ODR-006 (the "PROPOSED" in the backup row is stale). ODR-008 removed staging, so the "staging" prerequisites are replaced by the lean plan (pre-launch production stack with synthetic data). Delivered locally: isolated test DB (WP14B), Playwright E2E (now 24 specs, in CI), permission matrix, CSRF/rate-limit/upload/session suites, CSP, k6 load baseline, local restore and rollback drills, scans. Still open: DAST/pen test, AWS drills and load run, HM-018. Evidence: `docs/evidence/phase7/README.md`.

**WP14A Verdict — Phase 7:** **`NOT READY`** for formal Phase 7 execution. Phase 7 depends on a staging environment that roadmap **Phase 2 (Infrastructure & security) was meant to deliver and which has not been executed** (local-first exception, ODR-005).

**Consequence for sequencing:** the AWS transition is effectively **executing Phase 2 out of order**. This is consistent with the owner's new direction but must be recorded as a roadmap exception (see governance proposal). Local-only Phase 7 *preparation* (security fixes, E2E harness, IDOR matrix, isolated test DB) can and should start immediately at $0.

---

## 4. Recommendations (priority order)

1. **Owner:** review WP13C diff; authorise commit (excluding `next-env.d.ts`).
2. **WP14B (local, $0):** fix DEF-WP14A-01, -03, -04 (High) and -02, -05, -08, -09 before any cloud deployment.
3. Record a **Phase 6 exit exception** for live Google + webhook replay → carry into `WP-AWS-08`.
4. Add an isolated test database and a Playwright E2E harness (Phase 7 prep).
5. Approve the governance proposal (ODR-006) and decide the AWS architecture, budget and account items before any provisioning.

**No implementation has been started. Awaiting owner approval.**
