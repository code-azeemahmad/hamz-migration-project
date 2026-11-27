# Project Task Register

Status values: `BACKLOG`, `READY`, `IN_PROGRESS`, `BLOCKED`, `IN_REVIEW`, `DONE`, `DEFERRED`.
Priority values: `P0` release blocker, `P1` high, `P2` normal, `P3` later.

| ID | Priority | Work item | Phase | Status | Acceptance evidence |
|---|---|---|---|---|---|
| HM-001 | P0 | Inspect existing repository and record current-state architecture | 1 | DONE | Repository audit & baseline recorded in `project-management/PROJECT_ANALYSIS.md` (commit `ab9416d`) |
| HM-002 | P0 | Confirm six open architecture decisions (plus UI/WAF conflicts `ADR-015`, `ADR-016`) | 1 | BLOCKED | `ODR-001` approved `ADR-003/005/006/007/008/015/016` in principle; `ADR-004` remains `OPEN` with comparison brief in `docs/16-adr-004-scheduling-comparison.md` |
| HM-003 | P0 | Approve requirements and public business content | 1 | BLOCKED | Legal & business verification checklist in `project-management/LEGAL_AND_BUSINESS_VERIFICATION_CHECKLIST.md`; awaiting owner/legal sign-off |
| HM-004 | P1 | Define ERD and migration-ready schema | 1 | IN_REVIEW | 33-table ERD, enums, column specs, indexes, constraints & migration plan in `docs/04a-erd-and-schema-spec.md`; reconciled with `ODR-001` |
| HM-005 | P1 | Complete data-location and processor assessment | 1 | BLOCKED | Strict AU residency requirement recorded (`ODR-001`) in `docs/10` §10 & `decisions.md`; legal/subprocessor review outstanding |
| HM-006 | P0 | Provision secure staging foundation | 2 | BACKLOG | Infrastructure review |
| HM-007 | P0 | Configure CI, image build and secret scanning | 2 | BACKLOG | Passing pipeline |
| HM-008 | P1 | Build public website and responsive design system | 3 (Local UI Authorized) | IN_PROGRESS | Milestone 1 & 2 local Next.js frontend: design tokens, header/footer, homepage, MARN placeholder masking, draft legal pages, and Applicant/Admin visual prototypes (`typecheck`, `lint`, `vitest`, `next build` verified); awaits `HM-003` content & backend |
| HM-009 | P0 | Implement enquiry and smart assessment workflows | 3 (Local UI Authorized) | IN_PROGRESS | Milestone 2 interactive Smart Assessment 5-step wizard, Contact Enquiry client-side validation UI, and provider-independent Consultation Booking UI preview (mock data only; no persistence or backend API yet) |
| HM-010 | P0 | Implement authentication and session security | 4 | BACKLOG | Auth security tests |
| HM-011 | P0 | Implement RBAC and resource-level authorisation | 4 | BACKLOG | Permission matrix tests |
| HM-012 | P0 | Implement audit logging | 4 | BACKLOG | Audit event verification |
| HM-013 | P1 | Implement applicant, case and task management | 5 | BACKLOG | Workflow tests |
| HM-014 | P0 | Implement private S3 document lifecycle and scanning | 5 | BACKLOG | Upload/download security tests |
| HM-015 | P1 | Select and integrate scheduling provider | 6 | BLOCKED | Provider decision and integration tests |
| HM-016 | P1 | Implement timezone-safe booking and webhook reconciliation | 6 | BACKLOG | Concurrency/replay tests |
| HM-017 | P1 | Implement queued notifications and reminders | 6 | BACKLOG | Retry/delivery tests |
| HM-018 | P0 | Complete security, privacy and professional review | 7 | BLOCKED | Review findings resolved/accepted |
| HM-019 | P0 | Perform backup restore and rollback exercises | 7 | BACKLOG | Drill evidence |
| HM-020 | P0 | Complete production launch checklist | 8 | BACKLOG | Owner go-live approval |

Update status, owner, dates, dependencies and evidence as work proceeds. Do not mark tasks DONE without evidence.
