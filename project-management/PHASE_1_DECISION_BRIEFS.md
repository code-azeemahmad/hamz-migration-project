# HAMZ Migration — Phase 1 Exit Gate: Decision Briefs & Owner-Review Checklist

**Date:** 2026-11-28  
**Phase:** Phase 1 — Discovery and Architecture (Exit Gate Review Package)  
**Blocked Tasks Covered:** `HM-002`, `HM-003`, `HM-005`  
**Rule:** Do **not** begin Phase 2 (AWS/staging infrastructure) or Phase 3 (public website implementation) until the decisions and verifications below are approved by the business owner / legal counsel.

---

## 1. Purpose of This Document

All technical discovery artifacts for Phase 1 (`PROJECT_ANALYSIS.md`, architecture/network diagrams, AWS cost-efficiency baseline, 33-table PostgreSQL ERD/schema, granular RBAC rules, and draft data-flow register) are ready. Moving to Phase 2 without resolving the 8 open ADRs, business/legal verifications, and data-residency boundaries would risk rework, compliance exposure under Australian Privacy Principles (APPs) and the OMARA Code, or unnecessary AWS spend.

---

## 2. Architecture Decision Briefs (`HM-002`)

### ADR-003 — Initial Compute Platform (`OPEN`)
**Context:** Determines how Next.js, FastAPI, Nginx, background workers, and Redis run in staging and production (`docs/02`, `docs/03`, `docs/14`).

| Dimension | Option A: Single EC2 + Docker Compose *(Recommended)* | Option B: AWS ECS + Fargate | Option C: Managed PaaS / EKS |
|---|---|---|---|
| **Advantages** | Lowest fixed monthly cost; simplest mental model; runs Redis locally inside private Docker network (saving ElastiCache cost); matches `docs/03` & `docs/11` baseline | No host OS patching; zero-downtime rolling deploys; native task-level auto-scaling & IAM task roles | EKS is extreme overkill; external PaaS breaks `ap-southeast-2` VPC isolation |
| **Disadvantages** | Single instance is not HA (`docs/02` §11); OS/Docker patching required; brief downtime during single-node restarts | Higher base cost (separate Fargate vCPU/RAM per service + mandatory ElastiCache or external Redis if multi-task + NAT/VPC endpoints) | High operational complexity or residency loss |
| **Security Implications** | Private subnet, no public IP, SSM Session Manager (no SSH), IMDSv2, non-root containers | Strong task isolation & per-task IAM roles; requires ALB + private VPC subnets | Complex RBAC/cluster security surface |
| **Ops Complexity** | Low–Medium (SSM + Compose updates via GitHub Actions) | Medium (ECS task defs, service discovery, CloudWatch container insights) | High |
| **Est. Cost Drivers** (`ap-southeast-2` assumptions) | 1× `t4g.small`/`t4g.medium` (~US\$12–\$27/mo on-demand, lower if staging stopped nights/weekends) + EBS | ~US\$40–\$90+/mo for 4 separate Fargate tasks (Next.js, FastAPI, Worker, Nginx) + ElastiCache (~US\$15+/mo) | US\$73+/mo EKS control plane alone before nodes |

**Recommendation:** **Option A (EC2 + Docker Compose)** for Phase 2 staging and initial launch, while keeping FastAPI/Next.js stateless and containers decoupled so migrating to ECS Fargate later requires zero application rewrites.

---

### ADR-004 — Appointment Scheduling Provider (`OPEN`)
**Context:** Determines availability, slot locking, rescheduling, meeting links, and Australian data residency (`docs/08`, `docs/10`).

| Dimension | Option A: Self-Hosted Cal.com (in `ap-southeast-2` VPC) *(Recommended if residency strict)* | Option B: Cal.com Cloud (Managed SaaS) | Option C: Calendly (Managed SaaS) | Option D: Custom Booking Engine in FastAPI |
|---|---|---|---|---|
| **Advantages** | Full Australian data residency inside Sydney VPC; customizable UI/webhooks; no per-seat SaaS fees | Fast setup; maintained upgrades; rich webhook/API support | Familiar UX; zero hosting ops | 100% control in PostgreSQL; zero third-party subprocessor |
| **Disadvantages** | Extra container/DB schema/maintenance burden; Google/M365 calendar OAuth setup required | US/EU-hosted SaaS (APP 8 cross-border disclosure); recurring subscription cost | Limited API flexibility on lower tiers; US SaaS hosting (APP 8); harder white-labeling | High engineering effort (calendar sync, ICS, recurrence, buffers, conflict detection) |
| **Security & Residency** | PII stays in `ap-southeast-2`; still requires webhook signature verification | Applicant names/emails/booking times leave Australia; requires DPA & privacy notice | Applicant PII leaves Australia; requires DPA & privacy notice | Minimal external surface; all PII stays in RDS `ap-southeast-2` |
| **Ops Complexity** | Medium (extra service to patch/backup) | Low | Low | High (maintenance of calendar sync edge cases) |
| **Est. Cost Drivers** | Marginal compute/RAM on EC2 (may bump `t4g.small` → `t4g.medium`) | Cal.com SaaS per-seat fee | Calendly per-seat fee (API/webhooks often require paid tiers) | Higher dev hours in Phase 6 |

**Recommendation:** **Evaluate Option A (Self-Hosted Cal.com in `ap-southeast-2`) vs Option B (Cal.com Cloud)** first. Choose **Option A** if legal/compliance prefers zero third-party scheduling storage outside Australia, or **Option B** if APP 8 disclosure is acceptable and faster time-to-launch is prioritized. Avoid Option D unless scheduling needs are ultra-simple (fixed weekly windows without external calendar sync).

---

### ADR-005 — Applicant Portal Launch Scope (`OPEN`)
**Context:** Whether the initial release ships all 4 surfaces (Public + Auth + Applicant Portal + Consultant Dashboard) or sequences the Applicant Portal (`docs/01` §7 & §13).

| Dimension | Option A: Full Initial Portal + Consultant Dashboard *(Recommended)* | Option B: Consultant Dashboard + Basic Secure Upload Link Only | Option C: Consultant Dashboard Only (Defer Applicant Portal) |
|---|---|---|---|
| **Advantages** | Matches PRD §13 & `reference_ui/`; enables authenticated private S3 uploads (`docs/09`), client-visible status, appointments, and secure messages | Faster MVP; reduces portal UI pages | Fastest initial delivery |
| **Disadvantages** | Larger Phase 4/5 scope | Weak self-service experience | Forces documents/updates over email (insecure for passports/PII!) |
| **Security Implications** | Strongest security: removes PII/documents from email attachments into authenticated S3 + RBAC portal | Acceptable if tokenized uploads expire quickly and authenticate user | **High Risk:** Encourages staff/clients to email sensitive passports/financial PDFs |
| **Ops & Cost** | No extra AWS services; development time only | Slightly less frontend UI work | Lower initial UI cost, higher operational friction |

**Recommendation:** **Option A (Include Applicant Portal in initial release)**, keeping Phase 5 portal scope focused on the documented MVP capabilities (profile, assessment view, appointments, document requests/uploads, client-visible case status, simple messages/notifications).

---

### ADR-006 — Appointment Payments (`OPEN`)
**Context:** Whether consultation bookings require online payment in the initial release (`docs/01` §6).

| Dimension | Option A: Defer Payments to Post-MVP *(Recommended)* | Option B: Payment Required Before Booking Confirmation |
|---|---|---|
| **Advantages** | Faster launch; avoids PCI-DSS scope, Stripe/payment reconciliation webhooks, refund workflows, and GST invoicing edge cases in Release 1 | Reduces no-shows for paid consultations |
| **Disadvantages** | Paid consultations (if any) must be invoiced manually outside the platform initially | Significant Phase 6 engineering, refund/dispute logic, and compliance scope |
| **Security Implications** | Zero payment/cardholder surface in Release 1 | Requires strict webhook idempotency, PCI SAQ-A (hosted checkout), and financial audit logs |
| **Est. Cost Drivers** | \$0 payment gateway fees | Stripe ~1.75%–2.9% + \$0.30/txn + dev/testing time |

**Recommendation:** **Option A (Defer payments)** for Release 1 unless your business model strictly requires upfront paid bookings before a calendar slot is held.

---

### ADR-007 — Email, SMS & WhatsApp Notifications (`OPEN`, includes `UIC-03` conflict)
**Context:** `docs/01` §11 requires queued email notifications/reminders. `reference_ui/schedule.jpeg` also mentions `"Confirmation sent via Email & WhatsApp"`.

| Dimension | Option A: Amazon SES (`ap-southeast-2`) Email Only *(Recommended)* | Option B: Google Workspace / Postmark Email | Option C: Email + WhatsApp Business API |
|---|---|---|---|
| **Advantages** | Keeps transactional email dispatch in Sydney (`ap-southeast-2`); ultra-low cost; native IAM integration; bounce/complaint webhooks | High deliverability / familiar Workspace domain | Matches `schedule.jpeg` footer text; popular with overseas applicants |
| **Disadvantages** | SES sandbox exit approval required before prod; requires SPF/DKIM/DMARC DNS setup | Workspace has strict daily sending limits for app mail; US/Global processing | Adds Meta Business verification, template approvals, per-conversation fees, and APP 8 Meta cross-border disclosure |
| **Security & Residency** | Regional `ap-southeast-2` endpoint; never include presigned URLs or sensitive PII in emails (`docs/07`) | Third-party subprocessor outside Australia | Phone numbers & notification metadata pass through Meta servers outside Australia |
| **Est. Cost Drivers** | ~US\$0.10 per 1,000 emails (negligible at consultancy scale) | Postmark ~US\$15+/mo | Meta WhatsApp conversation fees + BSP fees + dev effort |

**Recommendation:** **Option A (Amazon SES in `ap-southeast-2`, Email-only)** for Release 1. Defer WhatsApp until business need justifies Meta verification, cost, and APP 8 disclosure.

---

### ADR-008 — Initial Implementation Scope & Phasing (`OPEN`)
**Context:** Whether to deliver all 8 roadmap phases sequentially to full Release 1 scope, or launch the Public Website early while building the private portal (`decisions.md` ADR-008).

| Dimension | Option A: Sequential Full Release 1 (Phases 1 → 8) *(Recommended)* | Option B: Two-Stage Launch (Public Site + Enquiries First, Portal Later) |
|---|---|---|
| **Advantages** | Single cohesive security/launch review; no temporary public-only workarounds for booking/documents | Earlier SEO & lead capture presence |
| **Disadvantages** | Longer time before public site goes live | Still needs RDS/ALB/WAF/SES deployed early; risk of interim enquiries piling up without the admin dashboard |
| **Security & Ops** | Full RBAC, audit logs, and admin dashboard ready at launch | Requires at least minimal admin/enquiry triage or secure email forwarding in the interim |
| **Cost Drivers** | Same AWS baseline once staging/prod spin up | Starts staging/prod AWS billing earlier |

**Recommendation:** **Option A (Follow Phases 1 → 8 sequentially)**. If an urgent marketing launch is needed earlier, treat it as an explicit scope exception after Phase 2 infrastructure is hardened.

---

### ADR-015 — Edge WAF Provider (`OPEN` — `UIC-01` Conflict)
**Context:** `reference_ui/command center.jpeg` displays `"Cloudflare WAF Active"`, whereas `docs/02`, `docs/03`, and `docs/07` specify **Amazon CloudFront + AWS WAF + Shield Standard**.

| Dimension | Option A: Amazon CloudFront + AWS WAF *(Recommended)* | Option B: Cloudflare (DNS + Proxy + WAF) + ALB |
|---|---|---|
| **Advantages** | Single-vendor AWS IaC (Terraform); unified CloudWatch/IAM/CloudTrail; matches `docs/03` & `docs/07` | Generous free/Pro tier rate limiting & DDoS UX; easy DNS management |
| **Disadvantages** | AWS WAF WebACL + rules have fixed monthly fees even at low traffic | Splits edge security outside AWS; Cloudflare terminates TLS at global PoPs (requires Authenticated Origin Pulls / IP allowlist on ALB so attackers cannot bypass WAF) |
| **Security Implications** | Native ALB/CloudFront origin lock + AWS Managed Rules | Must lock ALB security group strictly to Cloudflare IPs + mTLS/custom header verification |
| **Est. Cost Drivers** | AWS WAF: ~US\$5/mo per WebACL + US\$1/rule + request fees (~US\$10–\$20/mo baseline) | Cloudflare Free (\$0, limited WAF rules) or Pro (~US\$20–\$25/mo) |

**Recommendation:** **Option A (AWS CloudFront + AWS WAF)** for single-vendor Terraform/IAM consistency, OR confirm **Option B (Cloudflare Pro)** if you already use Cloudflare and accept updating `docs/03`, `docs/07`, and `docs/10`.

---

### ADR-016 — Public Booking Step 3 Document Upload (`OPEN` — **CRITICAL SECURITY CONFLICT** `UIC-02`)
**Context:** `reference_ui/schedule.jpeg` shows a 4-step public booking flow where **Step 3 is `"Secure Document Upload"`**. However, `docs/01` §5, `docs/06`, and `docs/09` strictly forbid unauthenticated public uploads to the private S3 document vault.

| Dimension | Option A: Remove Upload from Public Booking; Move to Authenticated Portal *(Strongly Recommended)* | Option B: Allow Pre-Auth Upload via Scoped Single-Use Onboarding Token |
|---|---|---|
| **Advantages** | Eliminates unauthenticated S3 upload abuse, spam/malware flooding, and IDOR/session-hijack risks on public visitors; strictly aligns with `docs/01`, `docs/06`, `docs/09` | Preserves the exact 4-step visual stepper in `schedule.jpeg` |
| **Disadvantages** | Updates `schedule.jpeg` Step 3 label to `"Your Details / Assessment"` or `"Confirm Booking"` | High security complexity (rate limiting, orphan S3 object cleanup, token leakage, linking anonymous uploads to later user accounts) |
| **Security Implications** | **Best Practice:** Only verified/authenticated users with an ownership-checked `applicant_id` can request S3 presigned upload URLs | **High Risk:** Exposes S3 upload endpoint & ClamAV worker queue to unauthenticated internet actors |

**Recommendation:** **Option A (Mandatory Security Best Practice)**. Never allow unauthenticated public file uploads into the private immigration vault. After confirming a booking, send the applicant an account-activation/portal link where they authenticate and upload documents securely under full RBAC and audit logging.

---

## 3. Business & Legal Information Requiring Owner Verification (`HM-003` & `ADR-012`)

Per project rules, **none** of the supplied details below may be treated as verified for public release until confirmed by you / qualified legal & migration counsel:

1. **Business & Agent Identity (`docs/00` §7 & `reference_ui/`):**
   - Business Name: `HAMZ Migration`
   - Consultant Name & Title: `Hamza Khan` — Registered Migration Agent
   - MARN: `2619642` (verify active OMARA registration and exact advertising wording)
   - Melbourne Office Address: `Level 26, 360 Collins Street, Melbourne VIC 3000, Australia`
   - Phone: `+61 404 440 440` | Email: `hello@hamzmigration.com`
   - Office Hours: `Monday–Wednesday, 10 AM–4 PM` (confirm if appointments operate outside walk-in office hours, e.g., evening PKT/AEST slots shown in `schedule.jpeg`)
2. **Consultation Types & Durations (`docs/01` §6):**
   - Confirm exact menu, durations, and availability rules (suggested: Initial 30m, Detailed 60m, Student 30m, ART 45–60m, Follow-up 20m).
3. **Migration Law & Public Website Content (`docs/10` §7):**
   - **Action Required:** `reference_ui/home.jpeg` labels Subclass 482 as `"Temporary Skill Shortage Visa"`. Australia replaced Subclass 482 TSS with the **Skills in Demand** visa in December 2024. Have the MARA agent review all visa pathway names (`189`, `190`, `482`, `500`, Study in Australia, ART & Appeals) and disclaimers.
4. **Legal & Compliance Artifacts (`docs/10` §8 & `ADR-012`):**
   - Professionally reviewed **Privacy Policy**, **Terms & Conditions**, **APP 5 Collection Notice**, **Consent wording** (`consent_records`), **Client complaints/transfer policy**, **Data Breach Response Plan**, and **Record Retention Schedule** (confirm whether `ADR-012`'s 7-year-after-last-action rule applies under current OMARA Code).

---

## 4. Australian Data Residency & Third-Party Subprocessor Assessment (`HM-005`)

Hosting primary EC2, RDS PostgreSQL, and S3 in **`ap-southeast-2` (Sydney)** satisfies Australian primary-storage intent, **but does not automatically guarantee full Australian data sovereignty**. Under the **Australian Privacy Principles (APP 8 — Cross-border disclosure)**, disclosing personal/sensitive immigration information to overseas SaaS subprocessors triggers legal notification/accountability obligations.

### Subprocessor Cross-Border Exposure Summary
| Component | Stays in `ap-southeast-2`? | Potential Cross-Border Flow | Mitigation / Decision Needed |
|---|---|---|---|
| **EC2, RDS, S3, KMS, Secrets Manager, ECR** | **Yes** | None if RDS backups, S3 CRR, and AMI copies stay locked to `ap-southeast-2` | Enforce `ap-southeast-2` region lock in Terraform & IAM/SCP checks |
| **Edge CDN / WAF** (`CloudFront` or `Cloudflare`) | **No (Global Edge)** | Client IP, headers, and public HTTP payloads transit edge PoPs | Standard transient edge routing; disclose in Privacy Policy; keep private S3 bytes fetched via presigned URLs directly in `ap-southeast-2` |
| **Scheduling (`ADR-004`)** | Depends on choice | Cal.com Cloud / Calendly store contact & booking PII in US/EU | Choose **Self-Hosted Cal.com in `ap-southeast-2`** to keep PII onshore, OR execute APP 8 review/DPA for SaaS |
| **Email (`ADR-007`)** | **Yes** (if SES Sydney) | Workspace/external SMTP may route globally | Use **Amazon SES (`ap-southeast-2`)**; never send passports or presigned URLs in email bodies |
| **WhatsApp (`UIC-03`)** | **No** | Meta processes phone numbers & message payloads outside Australia | Recommended: **Exclude from Release 1** |
| **Video Meetings** | **No** (Zoom / Google Meet) | Meeting links, attendee emails, call metadata on provider servers | Disclose meeting provider in Privacy Policy & booking confirmation |
| **CAPTCHA / Bot Protection** | **No** (Turnstile / reCAPTCHA) | IP & browser telemetry sent to Cloudflare/Google | Disclose in Privacy Policy; avoid sending form PII to CAPTCHA API |
| **CI/CD (`GitHub Actions`)** | **No** (US/Global runners) | Source code & build logs only | **Never** allow production data, `.env` secrets, or DB snapshots in CI |

---

## 5. Git & Documentation Hygiene Review

- **`.gitignore` Fixed (Routine Repo Hygiene):** The pre-existing untracked `.gitignore` contained `*.md`, `**/*.md` (except `README.md`), and `*.png`/`*.jpg`/`*.jpeg`/`*.svg`/`*.webp`, which excluded `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `.agents/`, `docs/`, `project-management/`, and `reference_ui/` from Git. `.gitignore` has been updated to remove those blanket doc/image exclusions while keeping secrets (`.env*`, `*.pem`, `*.key`), build artifacts (`node_modules/`, `.next/`, `.venv/`), logs, and Terraform state files ignored.
- **Owner Confirmation Needed on Root Files:**
  - `README.md` is currently a 1-line stub (`# hamz-migration-project`) while `README copy.md` contains the 57-line documentation overview. Please confirm if we should replace `README.md` with the contents of `README copy.md` and remove `README copy.md`.
  - Confirm whether we should commit the Phase 1 documentation baseline (`docs/`, `project-management/`, `.agents/`, `reference_ui/`, `.gitignore`) once you finish reviewing this checklist.

---

## 6. Owner-Review & Sign-Off Checklist (Phase 1 Exit Gate)

Mark your decision (`[x]`) or reply with your choices for each item below:

### A. Architecture Decisions (`HM-002`)
- [ ] **ADR-003 (Compute):** Approve **EC2 + Docker Compose** (Option A) / OR choose ECS Fargate (Option B)
- [ ] **ADR-004 (Scheduling):** Choose **Self-Hosted Cal.com** / **Cal.com Cloud** / **Calendly** / **Custom**
- [ ] **ADR-005 (Portal Scope):** Approve **Full Applicant Portal in Release 1** (Option A) / OR alternative
- [ ] **ADR-006 (Payments):** **Defer Payments** for Release 1 (Option A) / OR require upfront payment (Option B)
- [ ] **ADR-007 (Notifications):** Approve **Amazon SES Email-Only** (Option A) / OR specify alternative
- [ ] **ADR-008 (Phasing):** Approve **Sequential Phases 1 → 8** (Option A) / OR two-stage launch
- [ ] **ADR-015 (WAF / `UIC-01`):** Choose **AWS CloudFront + AWS WAF** (Option A) / OR **Cloudflare WAF** (Option B)
- [ ] **ADR-016 (Public Upload / `UIC-02`):** Confirm **Removing document upload from unauthenticated public booking** and placing it inside the authenticated Applicant Portal (Option A)
- [ ] **ADR-017 (AWS Baseline):** Approve minimal cost-optimized `ap-southeast-2` baseline in `docs/14`

### B. Business, Legal & Content Approvals (`HM-003` & `HM-005`)
- [ ] **Business Identity:** Confirm MARN `2619642`, `Hamza Khan`, Collins St address, `+61 404 440 440`, `hello@hamzmigration.com`, and office hours
- [ ] **Consultation Menu:** Confirm consultation types, durations, and online/phone/in-person rules
- [ ] **Visa Copy:** Confirm updated Subclass 482 naming (`Skills in Demand`) and approve public service descriptions
- [ ] **Compliance & Residency (`HM-005` / `ADR-012`):** Approve `docs/10` §10 subprocessor register, retention rule, and legal policies plan
- [ ] **ERD & Schema (`HM-004`):** Approve 33-table PostgreSQL schema in `docs/04a-erd-and-schema-spec.md`
- [ ] **Repo Hygiene:** Approve replacing `README.md` with `README copy.md` and committing the Phase 1 documentation baseline
