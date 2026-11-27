# HAMZ Migration — Project Analysis & Phase 1 Baseline Report

**Date:** 2026-11-28  
**Phase:** Phase 1 — Discovery and Architecture  
**Task Reference:** `HM-001` (Repository Audit & Current-State Baseline)  
**Baseline Status:** Verified against local workspace at commit `ab9416d`  
> **Post-Baseline Update (`ODR-001`, 2026-11-28):** Owner technical decisions for `ADR-003`, `005`, `006`, `007`, `008`, `015`, `016` and strict Australian data residency have since been recorded in principle in [decisions.md](decisions.md), `.gitignore` exclusions have been fixed, `README.md` has been merged for review, and remaining blockers (`ADR-004`, `HM-003`, `HM-005`) are tracked in [LEGAL_AND_BUSINESS_VERIFICATION_CHECKLIST.md](LEGAL_AND_BUSINESS_VERIFICATION_CHECKLIST.md). Phase 1 Exit Gate remains **BLOCKED**.

---

## 1. Executive Summary

HAMZ Migration is currently at the **documentation and design-brief stage**. No application source code, database schemas/migrations, Docker configurations, Infrastructure-as-Code (Terraform/CDK), automated tests, or CI/CD pipelines exist in the repository yet.

The repository contains a comprehensive 14-document engineering blueprint under `docs/`, project tracking templates under `project-management/`, AI agent governance rules under `.agents/`, and four visual mockups under `reference_ui/`. Several material discrepancies exist between `reference_ui/` mockups and `docs/` specifications (most notably WAF vendor, public-flow document upload, WhatsApp notifications, and Subclass 482 naming), alongside six explicitly open architectural decisions (`ADR-003` through `ADR-008`) and unresolved compliance/business approvals (`HM-002`, `HM-003`, `HM-005`).

Per `project-management/roadmap.md`, **Phase 1 (Discovery and Architecture)** must establish the complete architectural, data-model, RBAC, compliance-register, and UI-alignment baseline before Phase 2 (Infrastructure and Security) begins.

---

## 2. Complete Repository Inventory

### 2.1 Git & Working-Tree Baseline
- **Branch:** `main` (tracking `origin/main`)
- **Latest Commit:** `ab9416d` — `Initial commit` (tracks only `README.md`)
- **Untracked / Ignored Files at Baseline:** `.gitignore` is untracked (`?? .gitignore`), and because `.gitignore` excludes `*.md`, `**/*.md` (except `README.md` / `CODE_OF_CONDUCT.md`), and `*.jpeg`/`*.png`, all 28 pre-existing blueprint/mockup files (`AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `README copy.md`, `.agents/`, `docs/`, `project-management/`, `reference_ui/`) were present in the local workspace at baseline but **untracked and git-ignored** (`!!` in `git status --short --ignored`).
- **Tracked Files Count at Baseline:** 1 file (`README.md`). Local workspace files count at baseline: 29 files (plus `.gitignore`).

### 2.2 Directory & File Breakdown
| Path | Purpose | Observed State |
|---|---|---|
| `AGENTS.md`, `CLAUDE.md`, `GEMINI.md` | Shared and tool-specific agent rules | Present; includes project rules + AWS Agent Toolkit rules |
| `README.md` | Root README | 1-line stub (`# hamz-migration-project`) |
| `README copy.md` | Documentation overview | 57-line overview of product, stack, and status conventions |
| `.gitignore` | Ignore rules (untracked) | Contains `*.md`, `**/*.md` (except `README.md`), `*.jpeg`/`*.png`, `.env*`, `node_modules/`, etc. |
| `.agents/rules/` | Persistent constraints | `architecture.md`, `documentation.md`, `security.md` |
| `.agents/workflows/` | Process workflows | `implement.md`, `plan.md`, `review.md` |
| `docs/00`–`13` | Target system specifications | 14 markdown specs covering overview, PRD, system/network architecture, DB, API, RBAC, security, appointments, documents, compliance, CI/CD, testing, runbook |
| `project-management/` | Delivery governance | `roadmap.md`, `implementation-plan.md`, `tasks.md`, `decisions.md`, `progress.md`, `changelog.md` |
| `reference_ui/` | Visual UI mockups | `home.jpeg`, `app.jpeg`, `schedule.jpeg`, `command center.jpeg` |
| `frontend/`, `backend/`, `docker/`, `infra/`, `.github/`, `tests/` | Application, infra, and tests | **Do not exist yet** |

### 2.3 Local Tooling & AWS Environment Baseline
| Tool / Resource | Observed State | Notes |
|---|---|---|
| Node.js / npm | `v26.13.1` / `11.20.0` | `pnpm` and `yarn` are not installed |
| Python / pip / uv | `Python 3.12.3` / `pip 24.0` / `uv 0.13.10` | Ready for FastAPI/Alembic/pytest setup |
| Docker | `Docker 29.10.1` (daemon running) | Verified via `docker info` |
| Terraform / CDK | Not installed | Must be installed or run in CI/container in Phase 2 |
| AWS CLI | `aws-cli/2.42.3` | `~/.aws/config` sets `region = ap-southeast-2` and a `login_session` (`arn:aws:sts::857560378315:assumed-role/AccountFullAccessRole/...`) |
| Live AWS Connectivity | Timed out (`STS_EXIT=124` on 5s timeout) | Live account state unverified; no AWS resources inspected or modified |

---

## 3. Existing Implementation Assessment

- **Implemented Functionality:** None (0% application code, 0% IaC, 0% DB migrations, 0% automated tests).
- **Build & Test Commands:** None configured yet (no `package.json`, `pyproject.toml`, `Makefile`, or CI workflow).
- **Deployment Status:** Not deployed (no `.github/workflows/`, no Terraform state, no live AWS verification).
- **Uncommitted User Work Preserved:** Untracked `.gitignore` left untouched. Note that `.gitignore` currently contains `*.md`, `**/*.md`, and `*.jpeg` rules, which causes Git to ignore `docs/`, `project-management/`, `.agents/`, `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `README copy.md`, and `reference_ui/` unless `.gitignore` is updated by the owner.

---

## 4. Documentation Review, Architecture Understanding & Conflicts

### 4.1 Intended System Architecture (Verified from `docs/`)
- **Architecture Style:** Modular monolith (`ADR-001`, PROPOSED) — one Next.js (App Router, TypeScript, Tailwind CSS, shadcn/ui) frontend, one FastAPI (Python, Pydantic, SQLAlchemy 2.x, Alembic) backend, one PostgreSQL database (managed RDS in staging/prod), private S3 bucket for document bytes, Redis for cache/rate-limiting/coordination, and background workers/scheduler.
- **Surfaces & Trust Boundaries:**
  1. **Public Website:** Marketing, visa pathways, Smart Assessment, consultation booking initiation, contact enquiry (`POST /api/v1/public/*`). Zero direct access to private applicant data or S3.
  2. **Authentication & Same-Origin BFF (`ADR-011`, PROPOSED):** Next.js BFF proxies authenticated sessions using `HttpOnly`, `Secure`, `SameSite` cookies + CSRF protection so tokens never enter browser `localStorage` or JS-accessible storage. Argon2id password hashing; mandatory MFA for admin roles.
  3. **Applicant Portal (`/portal/*` → `/api/v1/applicant/*`):** Ownership-scoped access to own profile, assessment history, appointments, approved client-visible case statuses, approved documents (via short-lived presigned URLs), messages, and notifications.
  4. **Consultant/Admin Dashboard (`/admin/*` → `/api/v1/admin/*`):** Role + scope-checked operations for applicants, enquiries (including transactional conversion to applicant), cases, internal notes (strictly separated from applicant-visible messages), tasks, document requests/reviews, appointments, users, reports, and append-only audit logs.
  5. **Webhooks (`/api/v1/webhooks/*`):** Raw-body signature verification, persisted unique provider event IDs, idempotent processing, and dead-letter/retry handling.

### 4.2 Identified Conflicts & Discrepancies
Per project instructions, conflicts are documented below rather than silently resolved:

1. **WAF Provider Conflict (`reference_ui/command center.jpeg` vs. `docs/02`, `docs/03`, `docs/07`):**
   - `reference_ui/command center.jpeg` displays `"Cloudflare WAF Active"`.
   - `docs/02-system-architecture.md`, `docs/03-network-architecture.md`, and `docs/07-security-requirements.md` specify **Amazon CloudFront + AWS WAF + AWS Shield Standard**.
   - *Impact:* Affects edge DNS, TLS certificate placement, WAF Terraform modules, and data-residency subprocessor register. Needs owner confirmation.

2. **Public Booking Document Upload Conflict (`reference_ui/schedule.jpeg` vs. `docs/01`, `docs/06`, `docs/09`):**
   - `reference_ui/schedule.jpeg` shows a 4-step public booking flow: *Step 1 Choose Visa Pathway → Step 2 Date & Time → Step 3 Secure Document Upload → Step 4 Confirm*.
   - `docs/01-product-requirements.md` §5 prohibits requesting sensitive immigration documents through public unauthenticated forms; `docs/06-rbac-permission-matrix.md` restricts Public Visitors to constrained public submissions; `docs/09-document-management.md` §3 requires authenticated user + applicant/case authorization before presigned upload initialization.
   - *Impact:* Security boundary violation if unauthenticated visitors can upload files to the document vault. Needs architectural decision (e.g., defer document upload to post-booking authenticated portal link, or explicitly design an authenticated step before Step 3).

3. **WhatsApp Notifications Conflict (`reference_ui/schedule.jpeg` vs. `docs/01`, `docs/10`, `decisions.md`):**
   - `reference_ui/schedule.jpeg` footer states `"Confirmation sent via Email & WhatsApp"`.
   - `docs/01-product-requirements.md`, `decisions.md` (`ADR-007`), and `docs/10-data-residency-compliance.md` do not include WhatsApp in the initial release scope (email is the baseline; SMS is only mentioned for residency review).
   - *Impact:* Adds Meta/WhatsApp subprocessor, cross-border data exposure, and API integration scope. Needs owner confirmation (`ADR-007`).

4. **Visa Subclass 482 Naming (`reference_ui/home.jpeg` vs. `docs/01`, `docs/10`):**
   - `reference_ui/home.jpeg` labels Subclass 482 as `"Temporary Skill Shortage Visa"`. Australian migration law replaced TSS 482 with the *Skills in Demand* visa in December 2024.
   - *Impact:* Compliance/accuracy risk under OMARA advertising obligations (`docs/10-data-residency-compliance.md` §7). Requires MARA agent content review (`HM-003`).

5. **Timezone Representation (`reference_ui/schedule.jpeg` vs. `docs/08`):**
   - `reference_ui/schedule.jpeg` displays static label `AEST / AEDT - UTC+10/11` alongside `Pakistan Time (PKT - UTC+5)`.
   - `docs/08-appointment-workflow.md` §6 requires IANA identifiers (`Australia/Melbourne`, `Asia/Karachi`) and date-specific DST calculations rather than fixed offsets.
   - *Impact:* UI copy should reflect the computed IANA zone abbreviation for the selected date rather than ambiguous `UTC+10/11`.

6. **Root `README.md` vs `README copy.md` & `.gitignore` Markdown Exclusion:**
   - `README.md` is a 1-line placeholder while `README copy.md` contains the full documentation index.
   - Untracked `.gitignore` contains `*.md` and `**/*.md`, which conflicts with versioning Markdown specs in `docs/` and `project-management/`.

---

## 5. AWS Service Selection, Justification & Cost Optimization

Detailed analysis is documented in [14-aws-architecture-and-cost-analysis.md](file:///home/ubuntu/projects/hamz-migration-project/docs/14-aws-architecture-and-cost-analysis.md). Summary of recommended baseline:

- **Selected Region (`ADR-009`, PROPOSED):** `ap-southeast-2` (Sydney), matching `~/.aws/config` and Australian residency intent. Note: CloudFront and ACM certificates for CloudFront must be managed in `us-east-1` per AWS global service architecture, while all regional data/compute/storage remain in `ap-southeast-2`.
- **Services Selected (Minimum Necessary):**
  - **Networking & Edge:** VPC (2 AZs for RDS subnet group/ALB), S3 Gateway VPC Endpoint (free, avoids NAT data charges for S3), ALB + ACM, CloudFront + AWS WAF (pending Cloudflare conflict resolution), Route 53.
  - **Compute:** Single EC2 instance (`t4g.small` or `t3.small` for staging; `t4g.medium` or `t3.medium` for initial prod) running Docker Compose (Next.js, FastAPI, Worker/Scheduler, Redis, Nginx) — *pending `ADR-003` confirmation (EC2 vs ECS Fargate)*.
  - **Data & Storage:** Amazon RDS PostgreSQL (encrypted with KMS, private subnets, automated backups + PITR), Amazon S3 (private bucket, Block Public Access, SSE-KMS, lifecycle rules, quarantine prefix), Secrets Manager, CloudWatch Logs (bounded retention, e.g., 30–90 days app logs; separate long-term audit archive), Systems Manager (Session Manager instead of bastion/SSH), ECR (image registry with lifecycle cleanup), AWS Budgets.
- **Services Explicitly Avoided / Deferred:**
  - **No NAT Gateway in Staging / Avoid Multi-NAT Waste:** Use S3 Gateway Endpoint (`$0`), SSM VPC Endpoints only if required vs. a single `t4g.nano` NAT or single-AZ NAT Gateway for private subnets where outbound internet (Cal.com/email APIs) is needed — evaluated with cost trade-offs in `docs/14`.
  - **No ElastiCache Redis initially:** Run Redis inside the application Docker Compose network with strict memory limits and no persistence of durable records (`docs/02-system-architecture.md` §7), saving ~US\$15–\$50+/month per environment until horizontal multi-EC2/ECS scaling requires shared ElastiCache.
  - **No EKS / Microservices / DynamoDB / API Gateway / Cognito:** Modular monolith on FastAPI + PostgreSQL avoids operational and per-service overhead.

---

## 6. Security & Risk Assessment

| Risk ID | Area | Description | Severity | Mitigation / Phase 1 Action |
|---|---|---|---|---|
| `RISK-01` | Access Control (IDOR/BOLA) | Applicant or low-privilege staff modifying IDs to access other applicants' cases/documents | **Critical** | Enforce server-side RBAC + resource ownership policy (`docs/06`), add mandatory negative security tests (`docs/12`) |
| `RISK-02` | Public Upload Exposure | Mockup `schedule.jpeg` places document upload in unauthenticated booking step | **High** | Flagged in conflict register; require authenticated session or scoped post-booking onboarding token before S3 presign |
| `RISK-03` | Data Sovereignty Leakage | Third-party providers (Cal.com, Email, WhatsApp, WAF, error tracking) processing PII outside Australia | **High** | Draft data-flow & subprocessor register (`HM-005`) before provider lock-in |
| `RISK-04` | Malware / Malicious Uploads | Unscanned files uploaded via presigned URLs served to consultants/applicants | **High** | Quarantine S3 prefix, magic-byte/size validation, malware scan gate before `AVAILABLE` status (`docs/09`) |
| `RISK-05` | Single-Instance Availability | Single EC2 + Docker Compose is not HA (`docs/02` §11) | **Medium** | Acceptable for Phase 2/initial launch per `ADR-003`; keep stateless containers so migration to ECS/multi-instance is clean |
| `RISK-06` | Legal / MARA Advertising | Unverified MARN/office/visa subclass claims (e.g., TSS 482 naming) published publicly | **High** | Keep all supplied business facts flagged as pending owner sign-off (`HM-003`) |
| `RISK-07` | Repository Hygiene | Untracked `.gitignore` ignores `*.md` and `*.jpeg` | **Low** | Documented; avoid committing secrets/build artifacts and confirm `.gitignore` policy with owner |

---

## 7. Phase 1 Scope, Dependencies & Execution Checklist

### 7.1 Phase 1 Objectives (`roadmap.md` & `tasks.md`)
Phase 1 (**Discovery and Architecture**) requires:
1. Repository audit & baseline architecture record (`HM-001`)
2. Open architecture decisions register & escalation (`HM-002` — 6 open ADRs: `ADR-003`..`ADR-008`)
3. Business requirements, consultation types & public content sign-off package (`HM-003`)
4. Migration-ready PostgreSQL ERD, schemas, constraints, indexes & retention hooks (`HM-004`)
5. Data-location & processor/subprocessor draft assessment (`HM-005`)
6. Architecture diagrams, RBAC specification, AWS cost-efficiency baseline, and Reference UI conflict/design-system review.

**Phase 1 Exit Gate:** Owner-approved requirements, resolved open-decision register, and reviewed architecture baseline. Per `roadmap.md`, Phase 2 infrastructure provisioning must NOT start until Phase 1 exit criteria are evidenced or an explicit exception is recorded.

### 7.2 Phase 1 Execution Checklist
- [x] **P1-01 (`HM-001`):** Inspect full repository, `.agents/`, `docs/`, `project-management/`, `reference_ui/`, git state, local tools, and AWS config.
- [x] **P1-02 (`HM-001`):** Produce baseline report (`project-management/PROJECT_ANALYSIS.md`) with inventory, conflicts, risks, and Phase 1 plan.
- [ ] **P1-03:** Create Phase 1 system, trust-boundary, network, and request-flow Mermaid diagrams (`docs/02-system-architecture.md`, `docs/03-network-architecture.md`).
- [ ] **P1-04:** Document AWS service selection, cost drivers, NAT/compute trade-offs, and budget/security controls (`docs/14-aws-architecture-and-cost-analysis.md`).
- [ ] **P1-05 (`HM-004`):** Define complete ERD, full PostgreSQL table/column specifications, enums, constraints, indexes, retention hooks, and Alembic migration sequence (`docs/04-database-design.md` + SQL DDL validation).
- [ ] **P1-06:** Finalize granular RBAC permission catalog, role-permission matrix, and resource-ownership rules (`docs/06-rbac-permission-matrix.md`).
- [ ] **P1-07 (`HM-005` draft):** Produce draft data-flow & subprocessor register for owner/legal review (`docs/10-data-residency-compliance.md`).
- [ ] **P1-08 (`HM-002` / `HM-003` prep):** Document Reference UI design tokens, route/screen mapping, and unresolved UI-vs-docs conflicts (`docs/15-design-system-and-ui-conflicts.md`), and update `decisions.md`, `tasks.md`, `progress.md`, `changelog.md`.
- [ ] **P1-GATE (Blocked on Owner):** Owner sign-off on `HM-002` (ADRs 003–008 + UI conflicts), `HM-003` (business content/consultation types), and `HM-005` (legal/data-location approval).

---

## 8. Unresolved Questions Requiring Owner Input

1. **ADRs 003–008 (`HM-002`):** Confirm EC2+Compose vs ECS; Cal.com (self-hosted vs cloud) vs Calendly vs custom; applicant portal scope; payments deferral; email/WhatsApp notification channels; initial release phasing.
2. **WAF Provider:** Use AWS CloudFront + AWS WAF (`docs/03`) or Cloudflare WAF (`reference_ui/command center.jpeg`)?
3. **Public Booking Upload Step:** Remove Step 3 document upload from the unauthenticated booking flow (`docs/01`/`09`), or require account creation/authentication before upload?
4. **Business & Legal Content (`HM-003`):** Verify MARN `2619642`, Hamza Khan bio, Melbourne address, phone `+61 404 440 440`, email `hello@hamzmigration.com`, office hours, consultation types/durations, and updated Subclass 482 terminology.
5. **`.gitignore` & `README.md`:** Confirm whether `.gitignore` should stop ignoring `*.md` / `*.jpeg` and whether `README copy.md` should replace `README.md`.
