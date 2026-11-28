# Project Task Register

Status values: `BACKLOG`, `READY`, `IN_PROGRESS`, `BLOCKED`, `IN_REVIEW`, `DONE`, `DEFERRED`.
Priority values: `P0` release blocker, `P1` high, `P2` normal, `P3` later.

| ID | Priority | Work item | Phase | Status | Acceptance evidence |
|---|---|---|---|---|---|
| HM-001 | P0 | Inspect existing repository and record current-state architecture | 1 | DONE | Repository audit & baseline recorded in `project-management/PROJECT_ANALYSIS.md` (at `ab9416d`; see `progress.md` for post-`ODR-001` & frontend updates) |
| HM-002 | P0 | Confirm six open architecture decisions (plus UI/WAF conflicts `ADR-015`, `ADR-016`) | 1 | BLOCKED | `ODR-001` recorded `ADR-003/005/006/007/008/015/016` as `APPROVED IN PRINCIPLE`; `ODR-002` (2026-11-28) approved `ADR-004` Option A (Custom FastAPI + Direct Google/Microsoft Day-1 2-way sync + 3 policies) and reconciled `b4a8042`. `ADR-012` remains `OPEN`; `PROPOSED` baseline ADRs await Phase 1 Exit Gate ratification |
| HM-003 | P0 | Approve requirements and public business content | 1 | BLOCKED | `LBV-01`–`LBV-08` in `LEGAL_AND_BUSINESS_VERIFICATION_CHECKLIST.md` remain `PENDING` owner/MARA sign-off |
| HM-004 | P1 | Define ERD and migration-ready schema | 1 | DONE | **Owner Approved (2026-11-28)** as Phase 1 design baseline in `docs/04a` (9 WP1 conditions + 14 `ODR-002` sync/concurrency/security requirements, §1 ERD, §4 indexes, §5 Alembic plan with `btree_gist` & `migration_owner`/`app_user` split, echo-loop `last_synced_hash`; zero Alembic migrations created or executed yet). |
| HM-005 | P1 | Complete data-location and processor assessment | 1 | BLOCKED | Strict AU residency architectural constraint recorded (`ODR-001`) in `docs/10` §10 & `decisions.md`; `ODR-002` cross-border Google/Microsoft disclosure updated in `docs/10`; `LBV-09`–`LBV-14` legal/subprocessor approvals `PENDING` |
| HM-006 | P0 | Provision secure staging foundation | 2 | BACKLOG | Infrastructure review |
| HM-007 | P0 | Configure CI, image build and secret scanning | 2 (Local Exception) | IN_PROGRESS | `.github/workflows/ci.yml` created (Ruff, mypy, pytest + Postgres, Next.js CI, Gitleaks, Semgrep, Trivy; AWS-free, `$0` budget); GitHub Actions remote execution pending push |
| HM-008 | P1 | Build public website and responsive design system | 3 (Local UI Exception Authorized) | IN_PROGRESS | Local Next.js UI prototypes complete (`typecheck`, `lint`, `vitest` 10/10, `next build` 19 routes); NOT production-complete until `HM-003` content, backend integration, and full acceptance criteria pass. Portal/Admin prototypes are visual mockups only, not secured apps. |
| HM-009 | P0 | Implement enquiry and smart assessment workflows | 3 (Local UI Exception Authorized) | IN_PROGRESS | Smart Assessment, Contact Enquiry & Booking Preview UI prototypes implemented with mock data & client-side validation only; NO backend persistence, API integration, or production processing yet |
| HM-010 | P0 | Implement authentication and session security | 4 | BACKLOG | Auth security tests |
| HM-011 | P0 | Implement RBAC and resource-level authorisation | 4 | BACKLOG | Permission matrix tests |
| HM-012 | P0 | Implement audit logging | 4 | BACKLOG | Audit event verification |
| HM-013 | P1 | Implement applicant, case and task management | 5 | BACKLOG | Workflow tests |
| HM-014 | P0 | Implement private S3 document lifecycle and scanning | 5 | BACKLOG | Upload/download security tests |
| HM-015 | P1 | Select and integrate scheduling provider | 6 (Local Mocked Only) | BLOCKED | `ADR-004` Option A approved via `ODR-002`/`ODR-004` (Google Calendar only; Microsoft excluded); local mocked `CalendarProvider`/`MeetingProvider` & `HM-004` schema implemented in `backend/`. Live Google OAuth & production Phase 6 remain blocked on Phase 1 Exit Gate & prior phases |
| HM-016 | P1 | Implement timezone-safe booking and webhook reconciliation | 6 | BACKLOG | Concurrency/replay tests |
| HM-017 | P1 | Implement queued notifications and reminders | 6 | BACKLOG | Retry/delivery tests |
| HM-018 | P0 | Complete security, privacy and professional review | 7 | BLOCKED | Review findings resolved/accepted |
| HM-019 | P0 | Perform backup restore and rollback exercises | 7 | BACKLOG | Drill evidence |
| HM-020 | P0 | Complete production launch checklist | 8 | BACKLOG | Owner go-live approval |

Update status, owner, dates, dependencies and evidence as work proceeds. Do not mark tasks DONE without evidence.
