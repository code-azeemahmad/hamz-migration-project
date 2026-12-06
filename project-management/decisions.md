# Architecture Decision Register

Status values: `PROPOSED`, `OPEN`, `APPROVED IN PRINCIPLE`, `APPROVED`, `REJECTED`, `SUPERSEDED`, `DEFERRED`.

---

## Owner Decision Record Summary (`ODR-001` — 2026-11-28)
- **Scope:** Phase 1 technical planning and documentation alignment only. **Not** authorization for AWS provisioning, deployment, or Phase 2+ implementation.
- **Architectural Requirement:** **Strict Australian Data Residency** (`ap-southeast-2` Sydney primary hosting; minimize overseas processing; assess all subprocessors before adoption).
- **Phase 1 Exit Gate:** **REMAINS BLOCKED** pending legal/business verifications (`LBV-01`–`LBV-14` / `HM-003` / `HM-005`) and `ADR-012` retention basis.

| ADR | Decision | Status |
|---|---|---|
| `ADR-003` | Option A — EC2 + Docker Compose | `APPROVED IN PRINCIPLE` (`ODR-001`) |
| `ADR-004` | Option A — Custom FastAPI Scheduling Engine + Direct Google Calendar Day-1 2-Way Sync (Microsoft excluded) | `APPROVED` (`ODR-002` / `ODR-004`, 2026-11-28) |
| `ADR-005` | Option A — Focused applicant portal MVP | `APPROVED IN PRINCIPLE` (`ODR-001`) |
| `ADR-006` | Option A — Defer appointment payments | `APPROVED IN PRINCIPLE` (`ODR-001`) |
| `ADR-007` | Option A — Amazon SES (`ap-southeast-2`), email only | `APPROVED IN PRINCIPLE` (`ODR-001`) |
| `ADR-008` | Option A — Sequential implementation phases (1 → 8) | `APPROVED IN PRINCIPLE` (`ODR-001`) |
| `ADR-015` | AWS CloudFront + AWS WAF (Cloudflare not approved) | `APPROVED IN PRINCIPLE` (`ODR-001`) |
| `ADR-016` | Option A — Remove document upload from public booking | `APPROVED IN PRINCIPLE` (`ODR-001` CRITICAL SECURITY) |

---

## Owner Decision Record (`ODR-002` — 2026-11-28)
- **Approval Date:** 28 November 2026
- **Approval Authority:** Project owner
- **Scope:** Authoritative scheduling architecture and operational policy approval (`ADR-004`). **Does NOT authorize backend implementation, database migrations, OAuth app creation, AWS provisioning, or Phase 2+ execution.** Phase 1 Exit Gate remains **`BLOCKED`**.
- **Recorded Decisions:**
  1. **Mandatory Day-1 Two-Way Calendar Sync:** Two-way Google Calendar and Microsoft Outlook / Microsoft 365 synchronization is mandatory from Day 1 (superseding earlier `.ics`-only assumptions).
  2. **`ADR-004` — Option A Approved:** **Custom FastAPI Scheduling Engine with direct Google Calendar API and Microsoft Graph API integrations** (subject to documented implementation, security, privacy, reliability, and operational requirements; self-hosted Cal.com rejected).
  3. **Calendar Synchronization Failure Policy (Option A — Fail Closed):** If calendar synchronization is unavailable, stale, or cannot be verified, stop accepting new public bookings for the affected consultant while keeping existing confirmed HAMZ appointments intact, alerting administrators, recording the failure, and resuming public booking only after connectivity and freshness are restored and verified.
  4. **External Calendar Event Deletion Policy (Option A — Preserve and Automatically Recreate):** HAMZ PostgreSQL remains authoritative for confirmed appointments. Manual deletion of an externally synchronized event must be detected, the external event automatically recreated, consultant and administrator notified, the HAMZ appointment kept `CONFIRMED`, and detection/recreation/result/notification recorded in `audit_logs` (distinguishing manual external deletion from legitimate HAMZ-initiated cancellation).
  5. **Video Meeting Links Policy (Option C — Support Both Automatic and Manual Meeting Links):** Support automatic Google Meet and Microsoft Teams link generation where provider OAuth permissions and configuration permit, plus manual meeting URLs as an alternative and fallback editable by authorized consultants/administrators, stored securely in HAMZ, included in relevant applicant notifications, and audited.

---

## Owner Decision Record (`ODR-003` — 2026-11-28)
- **Approval Date:** 28 November 2026
- **Approval Authority:** Project owner
- **Scope:** WP7 product/technical defaults (`LBV-07`, `LBV-08`, `LBV-12` OAuth ownership, `ADR-012` configurable technical retention default). **Does NOT fabricate or substitute for missing ABN/ACN (`LBV-01`), MARA verification (`LBV-03`), or legal/privacy counsel documents (`LBV-09`–`LBV-11`, `LBV-13`, `LBV-14`).**
- **Recorded Decisions:**
  1. **`LBV-07` (Consultation Defaults):** `Initial Visa Consultation` (30 min) and `Comprehensive Migration Strategy Consultation` (60 min), non-paid in Release 1 (`ADR-006`), `0 min` pre-buffer / `15 min` post-buffer, and `24-hour` applicant reschedule/cancel cutoff.
  2. **`LBV-08` (Visa Terminology):** Standardize Subclass 482 naming to **`Skills in Demand (Subclass 482)`** with `"general information only — not migration/legal advice"` disclaimers.
  3. **`LBV-12` (OAuth Ownership Baseline):** Register Google Cloud OAuth App and Microsoft Entra ID App under HAMZ-owned accounts, paired with APP 8 cross-border disclosures (`LBV-09`, `LBV-11`, `LBV-14` still required before launch).
  4. **`ADR-012` (Technical Retention Default Only):** Configure 7-year retention after last action (`retention_until` + `legal_hold = true`) with **automated deletion disabled** until legal/OMARA counsel confirms the statutory/Code basis (`ADR-012` remains `OPEN` pending legal sign-off).

---

## Owner Decision Record (`ODR-004` — 2026-11-28: Google-Only & Open-Source Local Engineering Exception)
- **Approval Date:** 28 November 2026
- **Approval Authority:** Project owner
- **Scope:** Authorizes **WP8 Local-Only Engineering Exception (Option B, `$0` AWS budget)** and revises active provider scope. **Does NOT mark Phase 1 complete, does NOT authorize AWS provisioning, production deployment, public launch, live Google OAuth credentials, or real PII.**
- **Recorded Decisions:**
  1. **Google-Only External Calendar & Meeting Platform:** **Google Calendar** is the sole approved external calendar integration direction, and **Google Meet** (alongside manual URL fallback) is the planned online-meeting integration.
  2. **Microsoft Exclusion (Superseding `ODR-002` / `ODR-003` Microsoft Scope):** Microsoft Outlook, Microsoft Graph, Microsoft Entra ID, Microsoft Teams, Azure services, and Microsoft-specific adapters/libraries are **excluded** from the active HAMZ architecture and dependency manifests. *(Historical `ODR-002` and `ODR-003` records are preserved above for auditability.)*
  3. **Open-Source Technology Direction:** Application infrastructure and development tooling use open-source software (Next.js/TypeScript/Tailwind, Python/FastAPI/Pydantic/SQLAlchemy/Alembic, PostgreSQL, Docker Compose, pytest, Ruff, mypy, GitHub Actions, Gitleaks, Trivy, Semgrep).
  4. **Local-Only Boundary:** WP8 implements provider interfaces and mocked Google integration tests only—no live Google OAuth setup or real Google account connections.

---

## Owner Decision Record (`ODR-005` — 2026-11-28: Local-First, Cloud-Portable Infrastructure & WP11 Authorization)
- **Approval Date:** 28 November 2026
- **Approval Authority:** Project owner
- **Decision Status:** APPROVED
- **Related Work Package:** WP11 — Document Management
- **Scope:** Authorizes a **local-first, open-source development strategy** for HAMZ Migration and explicitly authorizes **WP11 (Local Private Document Management)**. Defines infrastructure provider abstraction requirements to preserve a clear, non-disruptive future migration path to AWS. **Does NOT authorize AWS provisioning, cloud infrastructure spend, production deployment, public launch, live OAuth, or real applicant PII. Phase 1 Exit Gate remains `BLOCKED`.**
- **Recorded Decisions:**
  1. **Local-First Development Strategy:** The application core business logic and workflows are built, validated, and operated locally first using open-source infrastructure (local Docker PostgreSQL 16, private filesystem document storage, local ClamAV/signature malware scanning, Next.js BFF, and FastAPI).
  2. **Infrastructure Provider Abstraction & Cloud Portability:** Infrastructure integrations must use clearly defined provider interfaces and replaceable adapters to prevent vendor lock-in. Core business services depend strictly on abstract provider protocols:
     - **Document/Object Storage:** `StorageProvider` interface with `LocalFileStorageProvider` (authorized now) and future `S3StorageProvider` (Amazon S3 in `ap-southeast-2`).
     - **Malware Scanning:** `ScannerProvider` interface with `ClamAVScannerProvider` / local signature scanner (authorized now) and future AWS GuardDuty / Inspector adapters.
     - **Email Delivery:** `EmailProvider` interface with `MockEmailOutbox` (authorized now) and future `AmazonSESEmailProvider`.
     - **Encryption & Key Management:** `KeyManagementProvider` with `LocalFernetProvider` (authorized now) and future `KmsProvider` (AWS KMS in `ap-southeast-2`).
     - **Background Processing:** `JobQueueProvider` with transactional outbox / local worker (authorized now) and future Celery / Amazon SQS.
     - **Cache & Rate Limiting:** `CacheProvider` with in-memory / local Redis (authorized now) and future Amazon ElastiCache.
     - **Monitoring & Logging:** `MetricsProvider` with structured JSON logging (authorized now) and future Amazon CloudWatch.
  3. **WP11 Local Private Document Management Authorization:** Authorizes the implementation of WP11 using local private filesystem storage, PostgreSQL document metadata and versioning (`documents`, `document_versions`, `document_scan_results`, `document_access_logs`), FastAPI document management APIs, local quarantine/validation/malware scanning, authenticated upload/download endpoints, RBAC/ownership controls, append-only access auditing, and automated test suites using synthetic documents only.
  4. **Document Storage Security Requirements:** Documents must be stored outside public web directories, must never be directly accessible via public URLs or static web servers, and must enforce server-authorized, authenticated access.
  5. **AWS Migration Authorization Boundary:** AWS account configuration, S3 bucket creation, RDS, ECS, KMS, SES, Secrets Manager, cloud networking, and paid cloud services remain **NOT AUTHORIZED**. Each activity requires separate explicit authorization, migration planning, and data integrity verification.
  6. **Governance Continuity:** Phase 1 Exit Gate remains **`BLOCKED`**, live OAuth and real PII remain **`NOT AUTHORIZED`**, automated document/applicant deletion remains **`NOT AUTHORIZED`** pending legal review, and `ADR-012` (7-year retention) remains **`OPEN`**.

---

## Owner Decision Record (`ODR-006` — 2026-12-04: Phase 1 Exit Gate Owner Sign-Off with Deferred Legal Items)
- **Approval Date:** 4 December 2026
- **Approval Authority:** Project owner
- **Decision Status:** APPROVED (owner sign-off **with conditions**)
- **Scope:** Closes Phase 1 for engineering purposes so the web application can be completed. Records owner-supplied business identity (`LBV-01`–`LBV-06`), ratifies the `HM-002` technical ADRs, approves the README merge review, and **defers** the legal/professional items `LBV-08`–`LBV-14` and `ADR-012` as placeholders.
- **Recorded Decisions:**
  1. **Business identity (owner-confirmed, `HM-003`):** trading name `HAMZ Migration`, tagline "Australian Migration & Study Services" (`LBV-01`; legal entity name and ABN/ACN still to be supplied); consultant Hamza Asghar, title "Migration Practitioner", owner-supplied portrait for website use (`LBV-02`); MARN `2619642` as displayed on the existing website (`LBV-03`; owner assertion, independent OMARA register check recommended); office Level 26, 360 Collins St, Melbourne VIC 3000 (`LBV-04`); phone/WhatsApp +61 404 440 440, hello@hamzmigration.com, domain hamzmigration.com (`LBV-05`); office hours Mon–Wed 10am–4pm Melbourne time, closed Thu–Sun (`LBV-06`).
  2. **Technical ADRs (`HM-002`):** `ADR-001`, `ADR-002`, `ADR-011` ratified as built; `ADR-009` Sydney `ap-southeast-2` confirmed; `ADR-013` RPO 1 hour / RTO 4 hours approved; `ADR-010` Nginx dropped; `ADR-017` cost baseline accepted (figures subject to AWS Pricing Calculator verification before any spend). README merge review approved.
  3. **Deferred legal items:** `LBV-08`–`LBV-14` and `ADR-012` are recorded as `DEFERRED — PLACEHOLDER`. Owner-supplied first drafts are stored, unapproved, in `PHASE_1_LEGAL_COMPLIANCE_DRAFTS.md`. Owner sign-off does **not** approve them; each still requires a registered migration agent or lawyer.
  4. **Phase 1 Exit Gate:** `SIGNED OFF BY OWNER WITH CONDITIONS`. Engineering may proceed through Phases 2–7.
- **Binding conditions (remain in force until `LBV-08`–`LBV-14` are professionally approved):**
  - No real applicant personal information or documents may be collected or stored; synthetic data only.
  - No public launch / production go-live (`HM-020`, Phase 8) and no public publication of the draft Privacy Policy, Terms or collection notices as final.
  - No live Google OAuth with real client data (`LBV-12`).
  - Automated deletion remains disabled (`ADR-012`).
  - AWS provisioning still requires separate approval (see `GOVERNANCE_DECISION_PROPOSAL_ODR-006.md`, renumbered `ODR-007`, `PROPOSED`).
- **Supersedes:** the "Phase 1 Exit Gate REMAINS BLOCKED" statements in `ODR-001` and `ODR-005` item 6, **for engineering progression only**. Their legal conditions are carried forward above. Historical records preserved verbatim.

---

## Owner Decision Record (`ODR-011` — 2026-12-06: AWS Production Deployment, GHCR, Domain, Launch With Legal Placeholders)
- **Decision Date:** 6 December 2026
- **Approval Authority:** Project owner (instructions given in the working session; quoted where wording matters)
- **Decision Status:** items 1–7 APPROVED by the owner. Item 8 is the owner's instruction; the legal items it names stay **OPEN/DEFERRED**, not approved.
- **Recorded Decisions:**
  1. **AWS account:** "deploy the project in aws account that I provided you". Production runs in account `2681····1408`, which is the organisation **management account**, so organisation SCPs do not apply there. Controls are IAM-only. An earlier choice of a dedicated member account (`GOVERNANCE_DECISION_PROPOSAL_ODR-011.md` §D) is superseded.
  2. **Security review accepted:** "I accept the review". WP14E (`WP14E_INDEPENDENT_REREVIEW.md`) is accepted. SEC-41, SEC-04 and SEC-05 are resolved.
  3. **Spend approved:** "I approve the spend". Resolves `ODR-007` provisioning: US$60/month budget; Terraform bootstrap and prod applied. The cost model is `docs/14` §0A (≈ US$50.57/month).
  4. **GHCR replaces ECR** (amends `ODR-008`). Packages are **private**. Each deploy hands the host its own short-lived `GITHUB_TOKEN`; there is no long-lived registry token (resolves B8).
  5. **Domain:** hamzmigration.com was named, but its registrar account (Hostinger) is not available to the owner. "for now use this domain azeemahmad.me and use sub domain as hamz.azeemahmad.me". `hamz.azeemahmad.me` is a Route 53 zone, delegated from Namecheap by NS records.
  6. **Git identity:** `code-azeemahmad` with the owner's email. The same email receives AWS budget and alarm notifications.
  7. **Automation:** Claude may merge pull requests (local permission rule). Production deploys still need the owner's approval in the GitHub `production` environment.
  8. **Launch with legal placeholders:** "leave them as place holders and start production launch". The site is public at https://hamz.azeemahmad.me. `ADR-012` (retention legal basis) stays **OPEN** and `LBV-08`–`LBV-14` stay **DEFERRED**. The legal pages are drafts. Owner-accepted risk: collecting personal information before the final APP 5 collection notice and APP 8 cross-border review.
- **Does not approve:** final legal wording, retention periods as legal fact, marketing claims, automated deletion, or live Google Calendar OAuth.

---

## Owner Decision Record (`ODR-010` — 2026-12-05: Phase 7 Scope, Bot Protection Without CAPTCHA, Proposed Load Targets)
- **Decision Date:** 5 December 2026
- **Approval Authority:** Project owner (answers recorded in the session that started Phase 7)
- **Decision Status:** items 1–2 APPROVED; item 3 **PROPOSED** (awaiting owner sign-off in `docs/evidence/phase7/risk-acceptance-signoff.md`).
- **Recorded Decisions:**
  1. **Phase 7 scope now: local, $0 work only.** Permission matrix, CSRF coverage, rate limiting, CSP, upload/session checks, load-test harness with a local baseline, local restore and rollback drills, scans, evidence pack and sign-off templates. AWS drills, AWS load run and external pen test wait for ODR-007; HM-018 stays BLOCKED on LBV-09–14.
  2. **Bot protection without a third-party CAPTCHA** (resolves the HM-031 CAPTCHA question for now): Postgres-backed per-IP/per-email/per-user rate limits, a honeypot field and a minimum form-fill time. No data goes to a CAPTCHA provider, so no new APP 8 flow. A CAPTCHA can be added later if abuse is observed (it would need the LBV review and a CSP change).
  3. **Load-test targets (PROPOSED):** 50 concurrent users for a 10-minute soak; reads p95 < 500 ms; writes p95 < 1 s; error rate < 1 %. Encoded in `loadtest/thresholds.js`. The local baseline meets them (`docs/evidence/phase7/load-baseline-local.md`); the binding check is the AWS run.
- **Does not approve:** AWS provisioning or spend, public launch, real applicant data, or acceptance of any residual risk in `docs/evidence/phase7/risk-register.md`.

---

## Owner Decision Record (`ODR-009` — 2026-12-04: UI/UX Redesign — Brand Palette, Draft Pages, Preview Marks)
- **Approval Date:** 4 December 2026
- **Approval Authority:** Project owner (design brief and answers recorded in the session)
- **Decision Status:** APPROVED for local implementation. Does not approve public launch, legal wording or marketing claims.
- **Recorded Decisions:**
  1. **Brand palette changes from navy to forest green**: Forest `#173D32`, Deep Green `#102C25`, Warm Ivory `#F8F7F2`, White, Muted Gold `#B99A62`, Soft Sage `#E7EDE7`, Slate `#66736C`, Text `#202B26`, Border `#E7E7E1`. This supersedes the navy reading of the reference mockups in `docs/15` §1. Spec: `docs/15` §4.
  2. **WCAG 2.2 AA** is the accessibility target for every surface.
  3. **Placeholder pages** (about, services, study in Australia, ART and appeals, privacy, terms, disclaimer) get factual draft copy, each marked "Draft — awaiting review". No invented claims, statistics or testimonials. Legal pages stay drafts until `LBV` review.
  4. **Preview marks:** remove internal codes (ADR/ODR/HM/LBV), prototype links and "(Preview)" from visitor pages; **keep `robots: noindex`** and one small "not yet launched" note.
  5. **Delivery:** design canvas first, then code in phases, each tested and committed on its own branch; no push without asking. Tracked as `HM-033`.
- **Addendum (5 December 2026, owner, `HM-034`):** the booking time picker starts in the visitor's own clock: Pakistan time for devices set to Pakistan, Melbourne time for Australian devices and everyone else. This replaces "always start in Melbourne time". Both clocks are always shown. The comfortable-hours thresholds behind the warnings and the "suit both" filter (8 am–9 pm on both clocks) are a technical default, adjustable without a new decision.

---

## Owner Decision Record (`ODR-008` — 2026-12-04: Lean AWS Production Baseline Under US$60/Month)
- **Approval Date:** 4 December 2026
- **Approval Authority:** Project owner
- **Decision Status:** APPROVED (architecture and cost direction). **Does NOT authorise AWS provisioning or spend**: account Paid-plan upgrade, budget value, domain/DNS move and the go-ahead to build remain owner decisions under `ODR-007` (`PROPOSED`).
- **Recorded Decisions:**
  1. **Supabase rejected.** Hosting stays on AWS in `ap-southeast-2` (Sydney), consistent with `ODR-001` strict Australian data residency.
  2. **Lean single-environment topology, target ≤ US$60/month** (verified Sydney prices ≈ US$48–55/month; see `AWS_PRODUCTION_TRANSITION_PLAN.md` Part B):
     - one EC2 `t4g.small` host running Docker Compose (`caddy`, `web`, `api`, `worker`) in a public subnet with its own public IPv4 for outbound traffic: **no NAT gateway, no ALB, no Fargate**;
     - RDS PostgreSQL 16 `db.t4g.micro`, **single-AZ**, 7-day automated backups with point-in-time restore;
     - S3 document vault (SSE-KMS, Block Public Access, versioning), one KMS key, SSM Parameter Store SecureString for secrets, SES, CloudWatch Logs (30-day retention), CloudTrail, AWS Budgets.
  3. **Malware scanning:** Amazon GuardDuty Malware Protection for S3 on the upload quarantine prefix (replaces the ClamAV container; the 2 GB host cannot run it).
  4. **No AWS staging environment.** Testing stays local (unit, integration, Playwright E2E, prod-like local compose). First production build is accepted with synthetic data, then wiped before any real data.
  5. **Edge:** CloudFront flat-rate **Free** plan (CDN, WAF, DDoS protection) in front of the host; fallback to the Pro plan (US$15/month) if the account is not eligible.
- **ADR changes:**
  - `ADR-003` (EC2 + Docker Compose) moves from APPROVED IN PRINCIPLE to the chosen platform.
  - `ADR-010` **amended**: with no ALB, **Caddy** is the single reverse proxy and origin-TLS terminator on the host (Nginx stays dropped).
  - `ADR-013` (RPO 1 h / RTO 4 h) is met by RDS point-in-time restore and scripted host rebuild; single-AZ downtime risk accepted.
  - `ADR-017` cost baseline **superseded** by this lean baseline. The WP14A Fargate/ALB/NAT/Multi-AZ design is kept as the documented growth path.
- **Trade-offs accepted:** single point of failure (host and AZ); no staging; 2 GB RAM ceiling (upgrade path `t4g.medium`, ≈ +US$15.5/month); host patching via SSM Patch Manager.

---

## ADR-001 — Modular monolith
**Status:** APPROVED (`ODR-006`, 2026-12-04; ratified as built — previously PROPOSED)  
**Recommendation:** One FastAPI application, one PostgreSQL database, modular business domains and independent background workers.  
**Reason:** Appropriate initial complexity; avoid premature microservices.  
**Revisit when:** scale/team boundaries justify independent services.

## ADR-002 — Frontend/backend separation
**Status:** APPROVED (`ODR-006`, 2026-12-04; ratified as built — previously PROPOSED)  
**Decision:** Next.js for presentation; FastAPI for business API.  
**Reason:** Clear presentation/business boundary.

## ADR-003 — Initial compute platform
**Status:** APPROVED IN PRINCIPLE (`ODR-001`)  
**Decision:** Option A — EC2 + Docker Compose initially.  
**Conditions:** Keep application containers stateless where practical and avoid unnecessary infrastructure costs. **No EC2 instances or other AWS resources may be provisioned yet.**

## ADR-004 — Appointment provider
**Status:** APPROVED (`ODR-002` & `ODR-004` — 28 November 2026, Project owner)  
**Decision:** **Option A — Custom FastAPI Scheduling Engine with direct Google Calendar API integration** (mandatory Day-1 two-way Google Calendar synchronization; Microsoft Outlook/Graph/Teams excluded per `ODR-004`).  
**Conditions & Architecture Requirements:**
1. FastAPI owns all HAMZ scheduling logic; PostgreSQL (`ap-southeast-2` in prod; local Docker PostgreSQL in WP8) remains the authoritative source of truth for HAMZ appointments.
2. Integrate directly with **Google Calendar API** for Day-1 two-way sync: read external busy periods, create/update/cancel HAMZ-initiated external events, detect and reconcile external changes/deletions, and support idempotent rescheduling.
3. Support multiple connected Google calendars per consultant as conflict-checking sources, with one designated primary write calendar per consultant.
4. Enforce **Fail-Closed** sync-failure policy, **Preserve and Automatically Recreate** external-deletion policy, and **Automatic (Google Meet) + Manual Video Meeting Links** policy (`ODR-002` / `ODR-004`).
5. Implement durable background jobs (`background_jobs` transactional outbox), retries (jittered exponential backoff), `410 Gone` (`fullSyncRequired`) full-resync recovery, `events.watch` channel renewal, PKCE + `state` OAuth, KMS-encrypted refresh tokens in prod, minimal non-sensitive calendar payloads (zero visa/passport/case PII in external titles/descriptions), and full audit logging (`audit_logs`) without exposing credentials or tokens.
6. Complete Google Sensitive Scope Verification, Google Cloud quota/account review, and APP 5 / APP 8 subprocessor disclosures (`LBV-11`, `LBV-12`, `LBV-14`) before production launch.

**Decision History & `b4a8042` Reconciliation Note:** An earlier repository commit (`b4a8042`) contained an agent-generated `ADR-004 APPROVED` status describing an Admin-only availability + Amazon SES `.ics`-only module with zero external sync. Work Packages 1–4 restored `ADR-004` to `OPEN`, established mandatory Day-1 two-way Google/Microsoft sync, and completed technical verification of Option A vs Self-Hosted Cal.com. This `ODR-002` entry (`2026-11-28`) records the true owner approval and is **not** attributed to commit `b4a8042`. See [16-adr-004-scheduling-comparison.md](../docs/16-adr-004-scheduling-comparison.md).

## ADR-005 — Applicant portal scope
**Status:** APPROVED IN PRINCIPLE (`ODR-001`)  
**Decision:** Option A — Focused applicant portal MVP in initial release.  
**Conditions:** Document uploads must follow the authenticated document-management architecture (`docs/09`).

## ADR-006 — Appointment payments
**Status:** APPROVED IN PRINCIPLE (`ODR-001`)  
**Decision:** Option A — Defer appointment payments from the initial release unless the owner explicitly changes this decision.

## ADR-007 — Email and notifications
**Status:** APPROVED IN PRINCIPLE (`ODR-001`)  
**Decision:** Option A — Amazon SES (`ap-southeast-2`), email-only notifications initially.  
**Conditions:** WhatsApp is excluded from the initial release unless separately approved. Never include sensitive personal information or presigned document URLs in notification emails.

## ADR-008 — Initial implementation scope
**Status:** APPROVED IN PRINCIPLE (`ODR-001`)  
**Decision:** Option A — Sequential roadmap Phases 1 → 8. Do not skip approval gates or begin later phases prematurely.

## ADR-009 — AWS region & Australian data residency
**Status:** APPROVED (`ODR-006`, 2026-12-04: Sydney `ap-southeast-2` confirmed — previously PROPOSED under `ODR-001` Strict Residency Requirement)  
**Requirement:** Prioritize AWS resources in `ap-southeast-2` (Sydney); keep primary data, RDS, S3, KMS, and backups in Australia where supported; minimize international transfers and document/review all subprocessors before adoption.  
**Note:** Architectural requirement, not a completed legal compliance determination (`HM-005`).

## ADR-010 — Reverse proxy
**Status:** APPROVED — **amended by `ODR-008` (2026-12-04): Caddy is the single reverse proxy and origin-TLS terminator on the EC2 host** (no ALB in the lean baseline; CloudFront in front). Nginx remains dropped. History: `ODR-006` dropped Nginx in favour of ALB/CloudFront + Next.js routing; originally PROPOSED with the recommendation below  
**Recommendation:** Nginx only initially; TLS at ALB/ACM.  
**Reason:** Avoid overlapping Nginx/Caddy responsibilities.

## ADR-011 — Authentication browser pattern
**Status:** APPROVED (`ODR-006`, 2026-12-04; ratified as built in WP9.x — previously PROPOSED)  
**Recommendation:** same-origin Next.js BFF with secure HttpOnly cookies and backend session/token controls.  
**Confirm:** detailed session, CSRF and refresh-token design in security review.

## ADR-012 — Retention policy
**Status:** OPEN — `DEFERRED — PLACEHOLDER` (`ODR-006`; draft rules in `PHASE_1_LEGAL_COMPLIANCE_DRAFTS.md` §5, not approved; automated deletion stays disabled)  
**Source note:** design for seven-year record-retention capability after last action was suggested, subject to applicable requirements and professional advice.  
**Action:** obtain legal/professional confirmation before encoding retention rules (`LEGAL_AND_BUSINESS_VERIFICATION_CHECKLIST.md`).

## ADR-013 — Recovery objectives
**Status:** APPROVED (`ODR-006`, 2026-12-04: RPO 1 hour, RTO 4 hours — previously PROPOSED; single-Region only, validate through restore drills)  
**Source targets:** RPO 1 hour; RTO 4 hours.  
**Action:** validate cost and achievable recovery through drills.

## ADR-014 — AI processing
**Status:** DEFERRED  
**Decision:** Do not include AI document analysis, visa eligibility prediction or automated legal recommendations in the initial release. Reassess only with privacy, accuracy, professional and human-review controls.

## ADR-015 — Edge WAF provider
**Status:** APPROVED IN PRINCIPLE (`ODR-001`)  
**Decision:** AWS CloudFront + AWS WAF (`docs/03`, `docs/07`). Cloudflare (`reference_ui/command center.jpeg`) is **not approved** at this stage.

## ADR-016 — Public booking Step 3 document upload
**Status:** APPROVED IN PRINCIPLE (`ODR-001` — CRITICAL SECURITY DECISION)  
**Decision:** Option A — Unauthenticated public document uploads are **prohibited**. Remove Step 3 upload from the public booking flow (`reference_ui/schedule.jpeg`) and require all document uploads to occur inside the authenticated applicant portal with ownership validation, malware scanning, quarantine, and access controls.

## ADR-017 — AWS cost-efficient infrastructure baseline
**Status:** SUPERSEDED by `ODR-008` (2026-12-04: lean single-host baseline ≤ US$60/month). Previously APPROVED (`ODR-006`, 2026-12-04; figures to be verified in the AWS Pricing Calculator before spend; no provisioning authorised) and before that PROPOSED  
**Recommendation:** Single `ap-southeast-2` VPC with free S3 Gateway VPC Endpoint, Redis inside Docker Compose initially, Secrets Manager + SSM Parameter Store split, CloudWatch log retention caps, and single-AZ NAT optimization in staging (`docs/14-aws-architecture-and-cost-analysis.md`). No AWS provisioning authorized yet.

## ADR-018 — Appointment Scheduling Concurrency, Timezone Handling & Fail-Closed Calendar Sync
**Status:** APPROVED (`ODR-002`, `ODR-004`, `ODR-005` & WP12 engineering)  
**Context:** Booking consultations is a core business workflow requiring absolute protection against double bookings, timezone errors across Australia and Pakistan, and desynchronization with external Google Calendars.  
**Decisions:**
1. **PostgreSQL GiST Concurrency Control:** Concurrency is enforced at the database level using PostgreSQL `btree_gist` `EXCLUDE USING gist` (`ex_appointments_no_buffered_overlap`) on `tstzrange(effective_starts_at, effective_ends_at, '[)')` per consultant for `PENDING` and `CONFIRMED` statuses. Concurrency collisions (`23P01`) are trapped in a nested savepoint and returned as HTTP 409 Conflict (`BOOKING_CONFLICT`).
2. **Timezone Safety via `zoneinfo`:** Standard library `zoneinfo.ZoneInfo` governs all slot calculations and conversions. The system explicitly supports `Australia/Melbourne` (with AEDT/AEST transitions) and `Asia/Karachi` (PKT).
3. **Fail-Closed Calendar Sync Policy:** If a consultant's connected external calendar sync is older than 15 minutes, public booking availability queries for that consultant immediately fail closed and stop accepting new appointments until synchronization is restored and verified.
4. **ODR-002 Option A External Event Deletion Policy:** If an externally synchronized calendar event is manually deleted in Google Calendar while the HAMZ appointment is `CONFIRMED`, HAMZ detects the deletion, keeps the HAMZ appointment confirmed, automatically recreates the external event, increments `recreation_count`, and emits an audit event.
5. **Strict 24-Hour Notice Policy:** Applicants may not self-service cancel or reschedule appointments within 24 hours of start time (`starts_at - now < 24h` raises HTTP 422 `LATE_CANCELLATION_DISALLOWED` / `LATE_RESCHEDULE_DISALLOWED`). Authorized consultants and administrators may override this limitation with a mandatory reason for audit logging.
6. **Encrypted Meeting Credentials:** Meeting join URLs are validated as HTTPS-only and stored encrypted at rest via `LocalFernetEncryptor` (`join_url_ciphertext`) in `meeting_details`. Private meeting links are never exposed to unauthenticated callers.
