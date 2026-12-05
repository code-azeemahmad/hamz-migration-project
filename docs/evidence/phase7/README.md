# Phase 7 evidence pack: testing and hardening (2026-12-05)

Written for the project owner, to support the Phase 7 exit decision. The engineering work that can be done locally at no cost is complete, and the evidence for it is here. **Phase 7 is not closed.** Closing it needs three things this pack cannot supply:

1. the legal and privacy review (HM-018, BLOCKED on LBV-09–14);
2. the AWS recovery and load drills, which need ODR-007 approval;
3. the owner's signature on `risk-acceptance-signoff.md`.

Scope agreed with the owner on 2026-12-05: local work only and no spend; no CAPTCHA; PROPOSED load targets.

## Release gates (docs/12 §4)

| Gate | Status | Evidence | Exclusions |
|---|---|---|---|
| E2E | **Pass (local)** | Playwright 24/24 on an isolated stack (`hamz_test`, API :8001, Next :3101), including 3 new CSP and header specs. Now in CI (`e2e-browser` job). | CI job checked with actionlint only; it has not run on GitHub yet (not pushed) |
| Permission matrix | **Pass** | `backend/tests/test_phase7_permission_matrix.py` (117 tests): every route has a declared policy; every route is tested with each of 8 actors; object-level isolation. Found SEC-30 and SEC-31; both fixed. | SEC-33 / R-07 (operations and document-manager scope) is an open owner decision |
| Security tests | **Pass** | CSRF/Origin coverage (15), rate limiting and bot protection (10), upload abuse (25), session hardening (3), BFF CSRF and body-limit coverage (Vitest 47) | No DAST or pen test (R-02) |
| Security scans | **Pass after fixes** | `security-scans.md`: Gitleaks, Semgrep, Trivy fs and images, pip-audit, npm audit, actionlint | 47 Debian CVEs without a fix (R-14); unpinned Actions (R-11) |
| Performance baseline | **Pass (local), targets PROPOSED** | `load-baseline-local.md`: 50 users for 10 min, 42,398 requests, 0 errors, read p95 19 ms, write p95 50 ms | Laptop, not AWS (R-04); rate limits off during the run |
| Backup restore test | **Pass (local)** | `restore-drill-local.md`: 12/12 checks, recovery in about 7 s. First run failed (`restore-drill-local-run1-FAIL.md`) and found SEC-35, which is fixed | RDS point-in-time restore and S3 version restore not exercised (R-03) |
| Migration rehearsal / rollback | **Pass (local)** | `rollback-drill-local.md`: previous release (`9f828f3`) and new release images; forward migration; app rollback onto the new schema; downgrade and re-upgrade on a copy. Plus `test_latest_migration_rolls_back_one_step_and_reapplies` | Deploy workflow, ECR and SSM not exercised (R-03) |
| Smoke tests | **Pass (local)** | Drill smoke covers read, auth, message write and upload on every phase | — |
| Owner acceptance | **Open** | `risk-acceptance-signoff.md` (unsigned) | — |

## Test totals at the end of Phase 7 engineering

| Suite | Result | Command |
|---|---|---|
| Backend | 315 passed (was 143 at the start of Phase 7) | `cd backend && MIGRATION_DATABASE_URL=…/hamz_test DATABASE_URL=…/hamz_test .venv/bin/pytest -q` |
| Backend lint and types | ruff, ruff format, mypy (105 files) clean | `ruff check . && mypy app` |
| Frontend unit | Vitest 198 passed (15 files) | `npm test` |
| Frontend types and lint | tsc and ESLint clean | `npm run typecheck && npm run lint` |
| Browser E2E | Playwright 24 passed | `E2E_BROWSER_LIB_DIR=… npm run test:e2e` |
| Load | k6 thresholds pass | `loadtest/run-local.sh` |
| Drills | Both PASS | `deploy/drills/*.py` |

Environment for all runs: WSL2 Linux on x86_64; Docker `postgres:16-alpine`; Python 3.12; Node 26; synthetic data only.

## Files

- `security-scans.md`: scan results and triage
- `load-baseline-local.md` and `load-baseline-local-summary.json`: k6 soak
- `restore-drill-local.md` and `restore-drill-local-run1-FAIL.md`: backup and restore drill
- `rollback-drill-local.md`: deployment rollback drill
- `risk-register.md`: fixed issues and residual risks R-01 to R-17
- `risk-acceptance-signoff.md`: owner sign-off form (unsigned)
- `privacy-review-input.md`: facts for the legal and migration-agent reviewers (HM-018)

## Conflicts reported, not silently resolved (AGENTS.md)

- The gap register and the WP14A readiness review listed ADR-013 as PROPOSED, although it was approved in ODR-006. Both now carry a note.
- The AWS plan's WP-AWS-09 assumes a staging environment, but ODR-008 removed staging. This pack follows the lean plan (WP-AWS-04L/06L): AWS drills run on the pre-launch production stack with synthetic data.
- docs/12 lists "webhook replay" and "invalid signature" tests. There is no inbound webhook surface: ADR-004 chose internal booking, and live Google OAuth is barred. These tests are N/A until a provider is approved (R-16, SEC-19).
- docs/06 §8.2 limits operations staff and document managers to assigned or authorised applicants, but the implementation gives them all applicants (R-07). The implementation was left unchanged pending an owner decision.
