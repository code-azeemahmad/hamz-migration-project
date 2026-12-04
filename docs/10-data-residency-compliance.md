# Data Residency, Privacy and Professional Compliance

## 1. Scope
This document records technical considerations from the supplied architecture brief. It is not legal advice, a compliance certification or a substitute for review by qualified Australian privacy and migration professionals.

## 2. Data sensitivity
The platform may process identity documents, immigration histories, family records, education/employment evidence, financial documents, contact details and confidential client communications. Apply data minimisation, purpose limitation and least privilege.

## 3. AWS location proposal
The source brief proposes Sydney (`ap-southeast-2`) for EC2, RDS, S3, Redis, KMS, CloudWatch and backups. Verify actual service availability, configuration and all data flows.

Australian hosting alone does not prove full data sovereignty. Review:
- Third-party scheduling
- Email and SMS
- CAPTCHA/bot services
- Video meeting tools
- Analytics and error monitoring
- Support access and subprocessors
- Logs, backups and disaster recovery
- Cross-region replication and remote administration

### 3a. ODR-008 lean AWS data flows (not provisioned)
- **In Sydney (`ap-southeast-2`):**
  - EC2 host (Docker), RDS PostgreSQL with backups and PITR, S3 documents with versions, KMS, SSM parameters, CloudWatch Logs, CloudTrail;
  - **SES**;
  - **GuardDuty Malware Protection for S3.** The scan is performed by AWS in the bucket's Region, and the plan protects only `quarantine/`.
- **CloudFront** is a global edge service. Applicant requests and responses pass through edge locations, which may be outside Australia, and the edge caches only content-hashed static assets (`/_next/static/*`). All dynamic pages, API calls, uploads and downloads use a no-cache policy. TLS covers viewer to edge and edge to origin. This transit flow must be listed in the subprocessor/APP 8 review (LBV items) before real data.
- **The ACM viewer certificate and CloudFront metrics are in `us-east-1`.** These are public certificate and metrics data, not applicant data.
- **No cross-region replication and no cross-region backup copies.** Disaster recovery is within Sydney (ADR-013).
- **Never placed in logs:** application logs carry no document content, message bodies or secrets (`docs/12`). RDS statement logging is disabled in the parameter group.

## 4. Australian Privacy Principles
The source brief identifies APPs as relevant where applicable:
- APP 1 — open and transparent management
- APP 3 — collection limitation
- APP 5 — notification of collection
- APP 6 — use/disclosure limitation
- APP 8 — cross-border disclosure
- APP 11 — security
- APP 12 — access
- APP 13 — correction

Applicability and implementation must be confirmed by professional review.

## 5. Migration-agent obligations
The source brief calls out confidentiality, secure client records, correspondence history, file notes, restricted document access, consent evidence, retention, client export, transfer and complaint/service history. Verify current applicable OMARA Code and legislation with qualified counsel/agent.

## 6. Retention
The source brief suggests designing for a seven-year record-retention capability after last action, subject to applicable Code requirements and professional advice. Treat this as a requirement to validate, not a blanket deletion/retention rule. Implement configurable retention, legal holds, access controls and auditable disposal only after policy approval.

## 7. Public claims and identity
The source brief supplies MARN `2619642` and recommends visibility in relevant advertising/footer. Verify registration and exact advertising obligations before publication. Do not claim guaranteed visa approval, guaranteed permanent residency, unsupported success rates or government affiliation. Professionally review all migration content and disclaimers.

## 8. Required business/legal review before launch
- Privacy policy
- Terms and conditions
- Collection notices
- Client and marketing consent
- Data retention/deletion
- Cross-border provider arrangements
- Breach response
- Client recordkeeping and transfer
- Complaints and service history
- Public advertising, MARN and professional claims

## 9. Compliance evidence
Maintain an approved data inventory, processing purposes, processor/subprocessor register, data-location map, access review evidence, retention schedule, incident plan and documented approvals.

## 10. Owner architectural requirement & draft subprocessor register (`ODR-001` / `HM-005`)
> **Owner Requirement (`ODR-001`):** **STRICT AUSTRALIAN DATA RESIDENCY** — prioritize AWS resources in `ap-southeast-2` (Sydney), keep primary application data, RDS databases, S3 objects, KMS keys, and backups in Australia where supported, minimize overseas processing, and assess every subprocessor before adoption.  
> **Legal Status:** `BLOCKED ON LEGAL & OWNER APPROVAL` (`HM-005`). Australian hosting alone does not constitute completed APP/legal compliance.

| Data Flow / System | Data Categories | Proposed Primary Location | Cross-Border Risk / Review Needed | Gate / Action Required |
|---|---|---|---|---|
| **Core Application & RDS (`EC2` + `RDS PostgreSQL`)** | Identity, contact, enquiries, assessments, cases, notes, appointments, audit metadata | `ap-southeast-2` (Sydney) | None for primary DB if automated backups/snapshots remain locked to `ap-southeast-2` | Enforce `ap-southeast-2` region lock in Terraform & IAM/SCPs |
| **Private Document Vault (`Amazon S3`)** | Passports, academic/employment/financial evidence | `ap-southeast-2` (Sydney) | None if cross-region replication remains disabled | Enforce S3 Block Public Access + SSE-KMS + no CRR |
| **Edge / CDN / WAF (`CloudFront + AWS WAF` — `ADR-015`)** | HTTP headers, IP addresses, public form payloads | Global CloudFront edge PoPs → `ap-southeast-2` ALB | Transient edge inspection outside Australia (Cloudflare is **not approved** per `ODR-001`) | Document APP 8 edge handling in Privacy Policy; keep private S3 downloads directly in `ap-southeast-2` via presigned URLs |
| **Scheduling & Two-Way Calendar Sync (`ADR-004` / `ODR-004`)** | Minimal operational metadata (booking ref, consultant/applicant display name, UTC start/end, meeting link); **zero** visa/passport/case PII in external events | `ap-southeast-2` (Sydney RDS PostgreSQL authoritative) + **Google Calendar API** (Microsoft excluded per `ODR-004`) | **Cross-border APP 8 transfer applies:** Sydney hosting does **not** guarantee Google Calendar data stays exclusively in Australia. OAuth tokens must be KMS-encrypted at rest in `ap-southeast-2`. | Complete Google Sensitive Scope Verification, APP 5/APP 8 notice & consent (`LBV-11`), and subprocessor register/DPAs (`LBV-12`, `LBV-14`) before launch |
| **Email Notifications (`Amazon SES` — `ADR-007`)** | Notification metadata, recipient email, booking confirmations | `ap-southeast-2` (Sydney) | Minimal if SES regional endpoint is pinned to `ap-southeast-2`; WhatsApp excluded per `ODR-001`; never include sensitive PII or presigned URLs in emails | Configure SES in `ap-southeast-2` only & verify bounce/complaint handling |
| **Video Meeting Provider (`ODR-002` / `ODR-004` Option C)** | Auto Google Meet links (where supported) or manual meeting URLs, call metadata | Provider-dependent (Google Meet / manual fallback; Microsoft Teams excluded) | Cross-border metadata/audio-video processing by Google | Document Google Meet permissions, APP 5/APP 8 Privacy Policy disclosure (`LBV-09`, `LBV-12`) |
| **Anti-Bot / CAPTCHA (`docs/07`)** | IP address, browser telemetry | Provider-dependent (Turnstile / reCAPTCHA / hCaptcha) | Third-party script & telemetry transfer outside Australia | Confirm provider & disclose in Privacy Policy |
| **CI/CD & Source (`GitHub Actions` + `ECR`)** | Application code, container images, **zero** production PII | GitHub (US/Global) → ECR (`ap-southeast-2`) | Ensure production DB dumps/PII never enter CI/logs/test fixtures | Enforce synthetic test data & secret scanning |
