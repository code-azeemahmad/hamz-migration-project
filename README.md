# HAMZ Migration (`hamz-migration-project`)

Secure, modular, API-driven digital platform blueprint for **HAMZ Migration** — combining a conversion-oriented public website with an authenticated applicant portal, consultant/admin workspace, and private document management.

> **Current Project Status (2026-11-28): Phase 1 — Discovery & Architecture (Exit Gate BLOCKED)**
> - **Implemented Code:** **None yet** (0% frontend, backend, database migrations, Docker Compose, Terraform, or CI/CD workflows exist in the repository).
> - **Governance Gate:** Technical decisions (`ODR-001`) are approved in principle where listed in [decisions.md](project-management/decisions.md), `ADR-004` (Option A — Custom FastAPI Scheduling Engine with direct Google Calendar Day-1 two-way sync; Microsoft excluded per `ODR-004`) is **approved** via `ODR-002` / `ODR-004` (2026-11-28), and `HM-004` (database schema/design baseline) is **approved** (2026-11-28), while legal/business verifications (`LBV-01`–`LBV-06`, `LBV-09`–`LBV-14` / `HM-003` / `HM-005`) remain **`PENDING`** and `ADR-012` remains **`OPEN`**. Phase 1 Exit Gate remains **`BLOCKED`**.
> - **Authorization Boundary:** **WP8 Local-Only Engineering Exception (`ODR-004`)** authorizes local backend/PostgreSQL/CI engineering (`$0` AWS budget, synthetic data only). AWS provisioning, production deployments, public launch, live Google OAuth, and real PII remain **not authorized**.

---

## 1. Product Overview & Four Surfaces

1. **Public Website:** Service information, trust/MARN presentation, SEO, contact enquiries, Smart Assessment intake, and consultation booking initiation (zero direct access to private records or S3 uploads).
2. **Applicant Portal (MVP):** Ownership-scoped access to profile, assessment view, appointments, authenticated document requests/uploads, client-visible case status, messages, and notifications.
3. **Consultant / Admin Dashboard:** Role- and assignment-scoped operational workspace for enquiries, applicants, cases, internal notes (strictly separated from applicant messages), tasks, document review/vault, appointments, users, and audit logs.
4. **Backend Platform:** Authentication, RBAC + ownership checks, business services, persistence, integrations, background workers, and auditability.

---

## 2. Target Architecture Baseline (`ODR-001` Aligned)

- **Architecture Style:** Modular monolith (`ADR-001`, `PROPOSED`) — Next.js App Router + TypeScript + Tailwind CSS + shadcn/ui presentation/BFF (`ADR-002`, `ADR-011`) separated from Python FastAPI + Pydantic + SQLAlchemy 2.x + Alembic business API.
- **Data & Storage:** PostgreSQL on Amazon RDS (authoritative structured store); private Amazon S3 with Block Public Access, SSE-KMS, quarantine/scan workflow, and short-lived presigned URLs; containerized Redis for temporary cache, rate limiting, and worker coordination.
- **Approved-in-Principle Decisions (`ODR-001`):**
  - **Compute (`ADR-003`):** EC2 + Docker Compose initially (stateless containers; no AWS resources provisioned yet).
  - **Edge Protection (`ADR-015`):** Amazon CloudFront + AWS WAF (Cloudflare not approved).
  - **Public Uploads (`ADR-016`):** Unauthenticated public document uploads are **prohibited**; document uploads occur only inside the authenticated Applicant Portal.
  - **Applicant Portal (`ADR-005`) & Payments (`ADR-006`):** Focused applicant portal MVP included; payments deferred from Release 1.
  - **Notifications (`ADR-007`):** Amazon SES (`ap-southeast-2`) email-only initially; WhatsApp excluded unless separately approved.
  - **Residency (`ADR-009` / `ODR-001`):** **Strict Australian Data Residency** architectural requirement (`ap-southeast-2` Sydney for compute, RDS, S3, KMS, and backups; minimize and legally assess all cross-border subprocessors).
  - **Phasing (`ADR-008`):** Sequential roadmap Phases 1 → 8.
- **Approved & In-Review Governance Items (`ODR-002` / `HM-004`):**
  - **Scheduling (`ADR-004` — `APPROVED` via `ODR-002` / `ODR-004`, 2026-11-28):** **Option A — Custom FastAPI Scheduling Engine** with direct Google Calendar Day-1 two-way sync (Microsoft excluded per `ODR-004`), fail-closed sync protection, automatic external-deletion recreation, and automatic Google Meet + manual video meeting links. *(Cross-border APP 8 disclosures remain gated on `LBV-11`/`LBV-12`/`LBV-14`.)*
  - **Data Model (`HM-004` — `DONE` / Approved Design Baseline, 2026-11-28):** PostgreSQL schema baseline & Day-1 calendar-sync additions ([04a-erd-and-schema-spec.md](docs/04a-erd-and-schema-spec.md)); zero Alembic migrations created yet; retention rules remain gated on `ADR-012`.

---

## 3. Repository & Documentation Navigation

| Path | Contents |
|---|---|
| [AGENTS.md](AGENTS.md), [CLAUDE.md](CLAUDE.md), [GEMINI.md](GEMINI.md) | Shared AI coding-agent rules, security boundaries, and guidance settings |
| `.agents/rules/` & `.agents/workflows/` | Persistent architecture/security/documentation rules and task workflows |
| [docs/00-project-overview.md](docs/00-project-overview.md) – [docs/16-adr-004-scheduling-comparison.md](docs/16-adr-004-scheduling-comparison.md) | Product requirements, system/network architecture, 33-table ERD/schema (`04a`), API baseline, RBAC matrix, security, appointment/document workflows, compliance, CI/CD, testing, runbook, AWS cost analysis (`14`), UI conflicts (`15`), and `ADR-004` scheduling comparison (`16`) |
| `project-management/` | [roadmap.md](project-management/roadmap.md), [implementation-plan.md](project-management/implementation-plan.md), [tasks.md](project-management/tasks.md), [decisions.md](project-management/decisions.md), [progress.md](project-management/progress.md), [changelog.md](project-management/changelog.md), [PROJECT_ANALYSIS.md](project-management/PROJECT_ANALYSIS.md), [PHASE_1_DECISION_BRIEFS.md](project-management/PHASE_1_DECISION_BRIEFS.md), [LEGAL_AND_BUSINESS_VERIFICATION_CHECKLIST.md](project-management/LEGAL_AND_BUSINESS_VERIFICATION_CHECKLIST.md) |
| `reference_ui/` | Visual design mockups (`home.jpeg`, `app.jpeg`, `schedule.jpeg`, `command center.jpeg` — subject to `ODR-001` security/content reconciliations in `docs/15`) |

> Note: `README copy.md` is retained temporarily alongside this merged `README.md` until owner review of the merge is complete.

---

## 4. Development Guidance & Local Environment

- **Observed Local Tooling:** Node.js `v26.13.1`, npm `11.20.0`, Python `3.12.3`, `uv 0.13.10`, Docker `29.10.1`, AWS CLI `2.42.3`. No local build/test commands exist yet because Phase 2/3 scaffolding has not started.
- **Status Convention:** Every architectural or product item is tracked as **Baseline**, **Proposed**, **Open**, **Deferred**, or **Verified**. Never treat blueprint text as verified implementation or legal approval.
- **Getting Started (Current Phase 1 Workflow):**
  1. Review [docs/00-project-overview.md](docs/00-project-overview.md) and [project-management/PROJECT_ANALYSIS.md](project-management/PROJECT_ANALYSIS.md).
  2. Complete remaining owner/legal sign-offs in [project-management/LEGAL_AND_BUSINESS_VERIFICATION_CHECKLIST.md](project-management/LEGAL_AND_BUSINESS_VERIFICATION_CHECKLIST.md), close `HM-004` conditions, and resolve `ADR-012` in [project-management/decisions.md](project-management/decisions.md).
  3. Proceed to Phase 2 only after the Phase 1 Exit Gate is explicitly approved.

---

## 5. Legal & Compliance Notice

This repository contains an engineering blueprint and governance records, **not** legal advice or compliance certification. All business identity details (including MARN `2619642`, office address, phone, email, hours, consultation terms, and visa copy), Australian Privacy Principles (APPs / APP 5 / APP 8), OMARA obligations, record retention (`ADR-012`), and external subprocessors must be verified by the owner and qualified professionals before publication or operational use.
