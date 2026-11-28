# Changelog

All notable documentation and project changes should be recorded here.

## 2026-11-28 (Owner Approval — ADR-004, HM-004, Merged README)
- Recorded owner approval of `ADR-004` (**Custom FastAPI Scheduling Module**, Admin-configured availability + Amazon SES `ap-southeast-2` `.ics` invites) in `decisions.md`, `docs/08-appointment-workflow.md`, `docs/10-data-residency-compliance.md`, and `docs/16-adr-004-scheduling-comparison.md`.
- Marked `HM-004` (33-table ERD/schema in `docs/04a-erd-and-schema-spec.md`) as `DONE` in `tasks.md`; updated `README.md` with approved `ADR-004` and `HM-004` status (retaining `README copy.md` intact).
- Kept `ADR-012` `OPEN`, `LBV-01`–`LBV-14` `PENDING`, and **Phase 1 Exit Gate `BLOCKED`**.

## 2026-11-28 (Phase 1 Closure Readiness Review & Tracking Reconciliation)
- Conducted full Phase 1 Closure Readiness Review across all governance, architecture, compliance, and frontend evidence; confirmed **Phase 1 Exit Gate remains `BLOCKED`**.
- Reconciled `project-management/tasks.md` and `project-management/progress.md` to align `HM-001` (`DONE`), `HM-004` (`IN_REVIEW`), `HM-002`/`HM-003`/`HM-005` (`BLOCKED`), and `HM-008`/`HM-009` (`IN_PROGRESS` under explicit local UI prototype exception; Portal/Admin prototypes explicitly marked non-production).
- Recorded Milestone 2 verification evidence (`vitest` 10/10, `next build` 19 static routes, local commit `4292777`, `origin/main` `0abe967`) and documented `PROJECT_ANALYSIS.md` checklist lag without altering frozen files.

## 2026-11-28 (Authorized Local Frontend Milestone 2 — HM-008 / HM-009 UI Prototypes)
- Implemented interactive 5-step Smart Assessment UI (`/smart-assessment`), client-side validated Contact & Enquiry UI (`/contact`), provider-independent dual-timezone Consultation Booking UI (`/book-consultation`), Applicant Portal prototype (`/portal`, `/portal/dashboard`), and Admin Command Center prototype (`/admin`, `/admin/dashboard`) using fictional data only.
- Removed actual MARN number (`2619642`) and unverified personal name from public-facing UI, replacing them with explicit `[Pending Verification]` placeholders; labeled `/privacy`, `/terms`, and `/disclaimer` as `UNVERIFIED LEGAL DRAFT`.
- Enforced `ADR-016` (zero public file inputs), `ADR-004` (`OPEN`), `ADR-007` (email-only, no WhatsApp), and `ADR-015` (`AWS CloudFront + WAF` planned in Admin prototype).
- Added Milestone 2 interactive and security tests (`tests/milestone2-flows.test.tsx`); verified `typecheck`, `lint`, `vitest` (10/10 passing), and `next build`.

## 2026-11-28 (Authorized Local Frontend Development — HM-008)
- Scaffolded `frontend/` (`Next.js 16.4.6`, `React 19.3.1`, `TypeScript 5.9.3`, `Tailwind CSS 4.3.5`, `Vitest 5.1.2`, `@fontsource/playfair-display`, `@fontsource/inter`, `lucide-react`).
- Implemented design tokens (`styles/tokens.css`, `styles/globals.css`), `SiteHeader`, `SiteFooter`, reference-matched homepage (`HeroSection`, `VisaPathwaysSection`, `TrustCredentialsSection`, `CoreServicesSection`, `HowItWorksSection`, `ConsultantProfileSection`, `AssessmentCtaSection`, `OfficeContactSection`), reusable UI primitives, and honest placeholder subroutes.
- Enforced `ADR-016` (zero public file inputs), kept `ADR-004` `OPEN`, kept `LBV-01`–`LBV-14` as explicit placeholders, and introduced zero AWS dependencies.
- Verified `npm run typecheck`, `npm run lint`, `npm test` (5/5 passing), and `npm run build` (15 static routes).

## 2026-11-28 (ODR-001 Reconciliation & Exit Gate Prep)
- Authored `docs/16-adr-004-scheduling-comparison.md` evaluating self-hosted Cal.com in `ap-southeast-2` vs a custom FastAPI scheduling module across residency, calendar sync, security, ops, concurrency, and AWS cost drivers (`ADR-004` preserved `OPEN`).
- Added `ODR-001` post-baseline status note to `project-management/PROJECT_ANALYSIS.md`.
- Recorded Owner Decision Record `ODR-001` in `project-management/decisions.md` (`ADR-003`, `005`, `006`, `007`, `008`, `015`, `016` approved in principle; `ADR-004` preserved `OPEN`; strict Australian data residency requirement added).
- Reconciled `docs/02-system-architecture.md`, `docs/04a-erd-and-schema-spec.md`, `docs/08-appointment-workflow.md`, `docs/10-data-residency-compliance.md`, `docs/14-aws-architecture-and-cost-analysis.md`, and `docs/15-design-system-and-ui-conflicts.md` with `ODR-001`.
- Merged `README copy.md` into `README.md` for review (preserving `README copy.md` until verified).
- Created `project-management/LEGAL_AND_BUSINESS_VERIFICATION_CHECKLIST.md` (`LBV-01`..`LBV-14`).
- Updated `project-management/tasks.md` and `project-management/progress.md`; kept Phase 1 Exit Gate blocked.

## 2026-11-28
- Updated `.gitignore` to remove blanket `*.md`, `**/*.md`, and image exclusions so documentation, ADRs, project-management records, and `reference_ui/` mockups can be version-controlled (while retaining secret/env/build/Terraform-state exclusions).
- Created `project-management/PHASE_1_DECISION_BRIEFS.md` with structured decision briefs (`ADR-003`–`ADR-008`, `ADR-015`, `ADR-016`), legal/business verification checklist, Australian data-residency/subprocessor matrix, and owner sign-off checklist.
- Recorded `help_level = HIGH` in `AGENTS.md` and `GEMINI.md`.
- Completed repository baseline audit (`HM-001`) and Phase 1 checklist in `project-management/PROJECT_ANALYSIS.md`.
- Added system, document-upload, and VPC topology Mermaid diagrams to `docs/02-system-architecture.md` and `docs/03-network-architecture.md`.
- Added AWS service selection, justification, and cost-optimization specification in `docs/14-aws-architecture-and-cost-analysis.md`.
- Defined 33-table reviewed ERD and migration-ready PostgreSQL schema specification (`HM-004`) in `docs/04a-erd-and-schema-spec.md` and linked from `docs/04-database-design.md`.
- Expanded `docs/06-rbac-permission-matrix.md` with granular permission codes and resource-ownership policies.
- Added draft data-flow and subprocessor register (`HM-005` prep) in `docs/10-data-residency-compliance.md`.
- Documented Reference UI design tokens and UI-vs-docs conflicts in `docs/15-design-system-and-ui-conflicts.md`.
- Updated `project-management/tasks.md`, `project-management/decisions.md` (`ADR-015`..`ADR-017`), and `project-management/progress.md`.

## 2026-11-26
- Created initial HAMZ Migration documentation baseline from the supplied system architecture and technical design.
- Added product requirements, system/network architecture, database/API design, RBAC, security, appointment and document workflows, compliance, CI/CD, testing and operations specifications.
- Added eight-phase roadmap, implementation work breakdown, task register, progress baseline and architecture decision register.
- Marked implementation status as unknown because no source repository was supplied.
