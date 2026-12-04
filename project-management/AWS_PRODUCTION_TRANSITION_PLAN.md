# AWS Production Transition Plan (WP14A Deliverables 4, 5, 6 & 8)

**Date:** 2026-12-04
**Status:** `PROPOSED — PLANNING ONLY`. No AWS resources were provisioned, no AWS credentials were used for this plan, and no Git changes were committed. Implementation must not begin until the owner approves the **architecture, budget, region, account structure and implementation scope** (see `GOVERNANCE_DECISION_PROPOSAL_ODR-006.md`).
**Inputs:** WP14A review, `PRODUCTION_SECURITY_GAP_REGISTER.md`, `AWS_DISCOVERY_REPORT_2026-12-04.md` (read-only discovery performed earlier the same day), `docs/02, 03, 07, 10, 11, 14`, ODR-001…005.

---

## Part A: Proposed AWS Production Architecture

### A.1 Design principles
1. Keep the approved application architecture: **Next.js BFF + FastAPI modular monolith + PostgreSQL** (ADR-001/002/011). No microservices.
2. **AWS managed services for infrastructure**, open-source for the application, **Google** for calendar/meetings, **no Microsoft** (ODR-004).
3. All regional resources in **`ap-southeast-2` (Sydney)**. The account's AWS-managed SCPs already block regional resources elsewhere; only global-edge services (CloudFront, WAF for CloudFront, ACM for CloudFront, Route 53, IAM) operate via `us-east-1`.
4. Private by default: only CloudFront is public; the ALB accepts traffic only from CloudFront; FastAPI is reachable only by the BFF; RDS/S3 are private.
5. Everything as code (Terraform), immutable images, least-privilege per-task IAM roles, no long-lived AWS keys.

### A.2 Target topology

```mermaid
flowchart TB
    User["Applicants / Staff (browser)"]
    G["Google Calendar & Meet APIs"]

    subgraph Edge["Global edge (us-east-1 control plane)"]
        R53["Route 53 / DNS"]
        CF["CloudFront + response-headers policy (CSP/HSTS)"]
        WAF["AWS WAF (managed + rate-based rules)"]
    end

    subgraph VPC["VPC — ap-southeast-2 (2 AZs)"]
        subgraph Pub["Public subnets"]
            ALB["Application Load Balancer (ACM TLS, CloudFront-only ingress)"]
            NAT["NAT Gateway (1 staging / 1–2 prod)"]
        end
        subgraph App["Private app subnets — ECS Fargate (ARM64)"]
            WEB["web: Next.js BFF/SSR service"]
            API["api: FastAPI service (internal only, Service Connect)"]
            WRK["worker: outbox/reminder worker service"]
            AV["clamav: clamd internal service (Option A)"]
            MIG["migrate: one-off Alembic ECS task"]
        end
        subgraph Data["Private data subnets"]
            RDS[("RDS PostgreSQL 16 — KMS, force_ssl, PITR (Multi-AZ prod)")]
        end
        S3EP["S3 Gateway Endpoint"]
    end

    S3[("S3 document vault — SSE-KMS, versioning, BPA")]
    KMS["KMS CMKs"]
    SM["Secrets Manager"]
    SES["Amazon SES (ap-southeast-2)"]
    CW["CloudWatch Logs/Metrics/Alarms"]
    CT["CloudTrail"]
    ECR["ECR (scan on push)"]

    User --> R53 --> CF --> WAF --> ALB --> WEB
    WEB -->|Service Connect| API
    API --> RDS
    WRK --> RDS
    API --> S3EP --> S3
    API --> AV
    WRK --> SES
    API --> NAT --> G
    WRK --> NAT
    AV --> NAT
    API -.-> KMS
    API -.-> SM
    WEB -.-> CW
    API -.-> CW
    WRK -.-> CW
```

### A.3 Service selection: required / optional / deferred

| Service | Classification | Purpose & justification |
|---|---|---|
| **Amazon VPC** (2 AZs, public/app/data subnets) | **Required** | Network isolation (docs/03). ALB and RDS Multi-AZ both need ≥2 AZs. CIDR plan **not yet approved** (docs/03 §9). |
| **NAT Gateway** | **Required** (count is a decision) | Outbound for Google APIs, ClamAV signature updates, SES API, ECR (unless interface endpoints). 1 in staging; 1 vs 2 in prod (availability vs ~2× cost). |
| **S3 Gateway VPC Endpoint** | **Required** | $0; keeps document traffic off NAT. |
| **Amazon ECS on AWS Fargate** (ARM64/Graviton) | **Required** (proposed, **supersedes ADR-003 Option A EC2 + Compose**, owner decision) | No host OS patching or SSH; per-service task IAM roles; native ALB integration, rolling deploys with circuit-breaker rollback; one-off migration tasks; scales per service. Trade-off: higher unit compute cost than one EC2 instance and four or more always-on tasks. EC2 + Compose stays a valid lower-cost fallback. |
| **ECS Service Connect** | **Required** | Private BFF → FastAPI discovery without an internal ALB; FastAPI never publicly routable. |
| **Amazon ECR** | **Required** | Private images tagged by commit SHA; scan on push; lifecycle policy. |
| **Application Load Balancer** | **Required** | TLS termination (ACM), health checks, origin for CloudFront; security group restricted to the CloudFront managed prefix list plus a secret origin header. |
| **Amazon CloudFront** | **Required** | HTTPS edge, response-headers policy (CSP/HSTS), WAF attachment, static asset caching. Dynamic/authenticated paths are not cached. Edge processing outside Australia is an APP 8 disclosure item (LBV-12). |
| **AWS WAF** (CloudFront scope) | **Required** | AWS managed rule groups (core, known bad inputs, IP reputation), rate-based rules for `/api/auth/*` and public forms. AWS Shield is **not available** on this account type (see discovery report); WAF is the primary L7 control. |
| **AWS Certificate Manager** | **Required** | Certificates for CloudFront (`us-east-1`) and ALB (`ap-southeast-2`). |
| **Route 53** | **Required if DNS is hosted in AWS** | Hosted zone and alias records. Domain registration via Route 53 Domains is unavailable on the FREE plan; registrar choice is an owner decision. |
| **Amazon RDS for PostgreSQL 16** | **Required** | Existing schema, `btree_gist` exclusion constraints, advisory locks and `SKIP LOCKED` outbox all depend on PostgreSQL (supported on RDS; confirm the extension version in the WP-AWS-03 spike). Staging Single-AZ; prod Multi-AZ subject to ADR-013. |
| **Amazon S3** | **Required** | Private document vault (quarantine/clean/rejected prefixes), SSE-KMS + Bucket Keys, versioning, BPA, TLS-only policy. Separate bucket for logs and Terraform state. |
| **AWS KMS** (customer-managed keys) | **Required** | Per environment: `data` CMK (RDS, S3, Secrets, logs) and `app-field` CMK (envelope encryption of MFA secrets, meeting URLs, Google refresh tokens, job payload secrets). |
| **AWS Secrets Manager** | **Required** | DB credentials (app user, migration user), signing material, Google OAuth client secret. Injected as ECS task secrets. |
| **Amazon SES** (`ap-southeast-2`) | **Required** | Transactional email (ADR-007). Domain identity + DKIM + custom MAIL FROM; configuration set; bounce/complaint handling; **production-access request** (account is in sandbox). |
| **Amazon CloudWatch** | **Required** | Logs (retention set per group), metrics, alarms (5xx, latency, DLQ count, RDS CPU/storage/connections, NAT bytes), dashboards. |
| **AWS CloudTrail** | **Required** | Management-event trail to an encrypted S3 bucket (currently no trail exists). Data events for the document bucket are a cost/forensics decision. |
| **IAM** (task roles, execution roles, GitHub OIDC deploy role, permissions boundaries) | **Required** | Least privilege; no IAM users or access keys. GitHub OIDC provider creation must be verified on this account type (conflicting evidence in discovery). |
| **Terraform** (S3 remote state with native lock file) | **Required (IaC)** | `docs/03` and `docs/11` already standardise on Terraform. CDK is viable but would contradict existing docs without an ADR. |
| **Amazon SQS** | **Deferred** (justified below) | — |
| SSM Parameter Store (Standard) | Optional | $0 non-secret configuration. |
| EventBridge Scheduler → ECS RunTask | Optional | Retention purge, calendar resync, orphan reconciliation as scheduled tasks (the worker loop can do these initially). |
| ECS Exec | Optional (break-glass) | Audited shell access without SSH; off by default in prod. |
| AWS Backup | Optional | Only if a unified backup vault/policy is required beyond RDS PITR + S3 versioning. |
| VPC interface endpoints (ECR, Logs, Secrets Manager, KMS, STS) | Optional | Reduce NAT data and improve the security posture; each endpoint × AZ has an hourly cost, so compare with NAT data processing. |
| Container Insights | Optional | Per-task metrics; adds CloudWatch cost. |
| AWS Config | Optional | Configuration history/compliance; cost per configuration item. |
| GuardDuty (incl. Malware Protection for S3), Security Hub, Macie, IAM Access Analyzer | **Optional, strongly recommended before real PII** | **Require activating advanced AWS features** on this account type (owner decision). |
| ElastiCache (Redis/Valkey) | Deferred | Sessions, outbox and rate limits can live in PostgreSQL at this scale; revisit if rate limiting or caching load requires it. |
| Nginx reverse proxy (ADR-010) | Proposed **withdraw** | ALB + CloudFront + Next.js routing remove the need. |
| Aurora, DynamoDB, Lambda/API Gateway, Cognito, Amplify | Rejected (unchanged from docs/14) | Conflict with ADR-001/011 or unnecessary. |
| Cross-Region DR, multi-Region KMS, Shield Advanced | Not available | Blocked by account SCPs/plan; record risk acceptance in ADR-013. |

### A.4 Is Amazon SQS justified?
**Recommendation: defer SQS; keep the PostgreSQL transactional outbox as the durable queue.**
- The outbox already commits the job **atomically with the business change** (booking, cancellation, token issuance) and provides retries, backoff, dead-lettering, and `SKIP LOCKED` multi-worker concurrency.
- Adding SQS creates a dual-write problem (DB commit + SQS send). Solving that needs an outbox relay anyway, which adds a component with no reliability gain at current volume.
- **Revisit triggers:** sustained job throughput that makes polling load on RDS noticeable; fan-out to independent consumers; an S3-event-driven scanning pipeline (`S3 → EventBridge/SQS → scanner`); or a need for a managed DLQ with redrive tooling. Record as ADR-021.

### A.5 Application changes required (summary; detailed in WP-AWS-01)
- `S3StorageProvider`, `AmazonSESEmailProvider` (real), `KmsEnvelopeEncryptor`, settings for `public_base_url`, secrets from environment injection, JSON structured logs with correlation IDs, `/health` and `/ready` for API and worker, Dockerfiles for frontend (standalone output), worker and ClamAV, `.dockerignore`, migration entrypoint, role bootstrap SQL, disabling `/api/docs` and the sweep endpoint in production.
- Consolidate `app/calendar` and `app/integrations` provider abstractions before live Google work.

### A.6 Environments & account structure (from discovery)
The AWS account is a **project** in AWS's new account experience. AWS Organizations, Control Tower and IAM Identity Center are not available without activating advanced features, so separate **projects** isolate the environments.

| Environment | Project | Plan | Data |
|---|---|---|---|
| Sandbox | current project | FREE (≈US$120 credits, expires 2027-05-27) | Synthetic only |
| Staging | new `hamz-staging` | Paid | Synthetic only |
| Production | new `hamz-production` | Paid (+ advanced features recommended) | Real data only after Phase 1/Phase 7 gates |

Lower-cost alternative: use the current project as staging (after upgrading it to Paid) and create only `hamz-production`.

---

## Part B: AWS Monthly Cost Estimate

> **All figures are indicative order-of-magnitude ranges in USD for `ap-southeast-2`, not quotes.** They come from typical public on-demand pricing patterns and **have not been verified** against the AWS Price List API or Pricing Calculator for this plan (the assignment prohibits using AWS credentials). Sydney prices are generally higher than `us-east-1`. Every line must be verified in the **AWS Pricing Calculator** before the owner approves a budget. Taxes (e.g., GST) are excluded.

### B.1 Sizing assumptions

| Dimension | Staging | Small initial production | Growing production |
|---|---|---|---|
| Traffic | Internal testers | ≤ ~5k visits/month; tens of active applicants | ~25–50k visits/month; hundreds of active applicants |
| `web` (Next.js) tasks | 1 × 0.5 vCPU / 1 GB | 2 × 0.5 vCPU / 1 GB | 2–4 × 1 vCPU / 2 GB (auto-scaling) |
| `api` (FastAPI) tasks | 1 × 0.5 vCPU / 1 GB | 2 × 0.5 vCPU / 1 GB | 2–4 × 1 vCPU / 2 GB |
| `worker` tasks | 1 × 0.25 vCPU / 0.5 GB | 1 × 0.25 vCPU / 0.5 GB | 2 × 0.5 vCPU / 1 GB |
| `clamav` (Option A) | 1 × 0.5 vCPU / 3 GB | 1 × 0.5 vCPU / 3 GB | 2 × 1 vCPU / 4 GB |
| Schedule | Business hours only (option) | 24/7 | 24/7 |
| RDS | `db.t4g.micro`, Single-AZ, 20 GB gp3, 7-day PITR | `db.t4g.small`, **Multi-AZ**, 50 GB gp3, 14–35-day PITR | `db.t4g.medium`–`db.m7g.large`, Multi-AZ, 100–200 GB |
| NAT | 1 | 1 (2 if ADR-013 requires) | 2 |
| S3 documents | < 5 GB synthetic | ~50–100 GB incl. versions | ~0.5–1 TB |
| Email | < 1k/month | ~2–10k/month | ~20–50k/month |
| Logs ingested | ~2–5 GB/month | ~5–20 GB/month | ~30–100 GB/month |

### B.2 Estimated monthly cost (USD, indicative)

| Cost line | Staging | Small production | Growing production | Variable? |
|---|---|---|---|---|
| ECS Fargate (ARM64) | 60–100 (24/7) / 20–40 (scheduled) | 110–180 | 300–600 | Yes (task count × hours) |
| Application Load Balancer | 20–30 | 25–40 | 40–80 | Yes (LCUs) |
| NAT Gateway (hourly + per-GB processing) | 45–60 | 45–60 (1) / 90–120 (2) | 100–160 | **Yes (per GB)** |
| Public IPv4 addresses (ALB, NAT) | 10–20 | 10–20 | 15–30 | Per IP-hour |
| RDS PostgreSQL + storage + backup | 20–35 | 70–120 (Multi-AZ) | 150–400 | Partly |
| S3 (storage + requests + versions) | < 2 | 3–10 | 20–50 | Yes |
| KMS (CMKs + requests) | 2–5 | 3–8 | 5–15 | Requests |
| Secrets Manager | 2–5 | 3–6 | 5–10 | Per secret + API calls |
| CloudFront | 0–5 | 5–20 | 20–80 | **Yes (egress/requests)** |
| AWS WAF (web ACL + rules + requests) | 10–20 | 15–30 | 30–70 | Requests |
| Route 53 (zone + queries) | 1–2 | 1–3 | 2–5 | Queries |
| SES | < 1 | 1–5 | 3–10 | Per message |
| CloudWatch (logs, metrics, alarms) | 5–15 | 15–40 | 40–120 | **Yes (log GB)** |
| CloudTrail (trail + S3 storage) | 0–3 | 0–5 | 2–10 | Data events if enabled |
| ECR | 1–3 | 2–5 | 3–8 | Storage |
| **Subtotal: core** | **≈ 180–310 (24/7)**; **≈ 120–220 (scheduled)** | **≈ 330–560** | **≈ 750–1,650** | |
| Optional: GuardDuty (+ S3 Malware Protection), Security Hub, Macie (advanced features) | 0–20 | 20–80 | 50–200 | Per event/GB scanned |
| Optional: VPC interface endpoints (5 × 2 AZ) | 0 (not used) | 70–90 | 70–90 | Per endpoint-hour |
| Optional: ElastiCache | 0 | 0 | 30–80 | Node-hours |
| Optional: AWS Config, Container Insights | 0–10 | 10–30 | 20–60 | Per item/metric |

**Reference alternative:** the original ADR-003 baseline (single EC2 `t4g.medium` + Docker Compose, no ALB-per-service scaling) would reduce the compute line to roughly a third or half of the Fargate figure. Its costs are host patching, an SSH/SSM operational burden, and no per-service isolation.

### B.3 Free-tier and credit assumptions
- The current project is on the **FREE plan with about US$120 in credits expiring 2027-05-27**. The credits could absorb a short sandbox or staging trial (weeks, not months, at the staging rates above). **The FREE plan is not suitable for production.**
- No estimate assumes free-tier usage allowances. Whether specific always-free allowances (e.g., CloudFront, CloudWatch, SES) apply to this account type must be verified in AWS Settings / the Billing console.
- CloudTrail's first management-event trail copy is typically free; S3 storage for it is not.

### B.4 Unexpected-charge risks
1. **NAT data processing** (per GB) for image pulls, Google API traffic, ClamAV signature downloads and logs. Mitigate with the S3 gateway endpoint, small images and an ECR pull-through strategy.
2. **Public IPv4 charges** for every public IP (ALB nodes, NAT EIP).
3. **CloudWatch Logs ingestion** from verbose/debug logging; set log levels and retention.
4. **Cross-AZ data transfer** between tasks, ALB and Multi-AZ RDS.
5. **RDS Multi-AZ** roughly doubles instance cost; backup storage beyond the provisioned size; snapshot sprawl.
6. **KMS request charges** if S3 Bucket Keys are not enabled.
7. **WAF request charges** under bot traffic; Bot Control is a separate paid add-on.
8. **Idle staging** running 24/7; schedule scale-to-zero.
9. **GuardDuty S3 malware scanning** billed per GB scanned.
10. **Interface endpoints** billed per AZ-hour even when idle.
11. **ECR storage** without lifecycle rules.
12. **Spend limit pauses the project** (new-experience feature). This is an availability risk for production if a limit is set too low.
13. **Load-testing** traffic through CloudFront/WAF/NAT in Phase 7.

### B.5 Pricing items requiring verification (before budget approval)
Fargate ARM vCPU-hour and GB-hour in Sydney; ALB hour and LCU; NAT hour and GB; public IPv4 hour; RDS `db.t4g.*` Single/Multi-AZ hour, gp3 GB-month, backup GB-month; S3 Standard GB-month and request tiers; KMS key-month and requests; Secrets Manager secret-month; CloudFront AU/global egress tiers; WAF ACL, rule and request pricing; SES per 1,000 emails; CloudWatch Logs ingest/storage; GuardDuty and Malware Protection; VPC interface endpoint hour and GB.

### B.6 Proposed budget guardrails (owner to set values)
AWS Budgets per project with alerts at 50/80/100% plus Cost Anomaly Detection. Proposed starting thresholds: staging US$250/month, production US$600/month (adjust after calculator verification). The existing US$50 `hamz` budget is suitable only for the sandbox.

---

## Part C: AWS Migration Work-Package Roadmap

### C.1 Mapping to the eight-phase roadmap

| Roadmap phase | Status | AWS transition work packages |
|---|---|---|
| 1. Discovery & architecture | **Exit gate BLOCKED** (HM-002, HM-003, HM-005) | WP14A (this), governance decisions (ODR-006) |
| 2. Infrastructure & security | Not executed (local exception) | WP-AWS-01 … WP-AWS-06 |
| 3. Public website | Local UI prototypes; content blocked (HM-003) | Content/UI work outside this plan; deployed via WP-AWS-04 |
| 4. Auth & permissions | Done locally | Re-verified in WP-AWS-07/09 |
| 5. Applicant & documents | Done locally (S3 pending) | WP-AWS-01 (S3 adapter), WP-AWS-03 |
| 6. Appointment engine | Conditionally complete (exception proposed) | WP-AWS-08 (live Google + webhooks) |
| 7. Testing & hardening | Not ready | WP-AWS-09 |
| 8. Production launch | Not started | WP-AWS-10, WP-AWS-11 |

**Outstanding Phase 1 governance blockers:**

| Blocker | Blocks |
|---|---|
| ADR-009 Region (PROPOSED) | WP-AWS-02+ |
| ADR-013 RPO/RTO (PROPOSED) | WP-AWS-03 sizing and Multi-AZ/NAT decisions |
| ADR-017 cost baseline (PROPOSED) | Budget approval |
| ADR-010 reverse proxy / ADR-011 auth browser pattern (PROPOSED) | WP-AWS-04 |
| ADR-001/002 (PROPOSED, de facto implemented) | Ratification only |
| ADR-012 retention (OPEN) / LBV-13 | Retention, Object Lock, deletion |
| LBV-01…LBV-08 (HM-003) | Public launch (WP-AWS-11); LBV-05 domain/email blocks the SES identity (WP-AWS-05); LBV-07 consultation catalogue blocks production configuration |
| LBV-09…LBV-14 (HM-005) | Real applicant PII and live Google OAuth (WP-AWS-08, -10, -11) |

### C.2 Work packages

Every WP ends with an independent acceptance audit (the pattern used for WP11B/WP12B/WP13B) and updates to `tasks.md`, `progress.md`, `changelog.md` and affected docs.

---

#### WP14B: Pre-cloud security remediation (local, $0)
- **Scope:**
  - SEC-01: token-free or encrypted job payloads, plus purge.
  - SEC-02: `public_base_url`, https-only and route parity.
  - SEC-03: redirect allow-list.
  - DEF-WP14A-02: broken login link.
  - SEC-06: Next.js middleware/proxy gate.
  - SEC-20: disable docs outside local.
  - SEC-22: `.dockerignore`.
  - DEF-WP14A-07: isolated test DB.
- **Dependencies:** owner authorises the WP13C commit first.
- **Security implications:** closes three High findings; no new attack surface.
- **Deliverables:** code, regression tests, updated docs/07 and docs/02.
- **Acceptance criteria:**
  - No raw token is found in `background_jobs` (automated test).
  - Links resolve to existing routes.
  - Open-redirect tests pass.
  - The full backend suite runs against a disposable DB.
- **Testing:** pytest (full, isolated DB), vitest, tsc, ESLint, `next build`.
- **AWS cost:** $0.
- **Owner decisions:** none beyond the WP13C commit authorisation.

#### WP-AWS-01: Cloud-ready application adapters (local, $0)
- **Scope:**
  - `S3StorageProvider` (tested against moto/MinIO).
  - Real `AmazonSESEmailProvider` (botocore Stubber tests; no live sends).
  - `KmsEnvelopeEncryptor` (local fake KMS in tests).
  - Secrets via environment injection.
  - JSON logging with redaction.
  - Health/readiness endpoints for API and worker.
  - Production Dockerfiles (web, api, worker, clamav), multi-stage and digest-pinned.
  - Migration entrypoint and DB role bootstrap (SEC-16).
  - Provider-abstraction consolidation.
  - Production settings validators (no scanner fallback, docs off, https only).
- **Dependencies:** WP14B.
- **Security implications:** introduces the KMS/S3/SES code paths; must fail closed when misconfigured.
- **Deliverables:** adapters, tests, container images built locally, updated docs/02 and docs/09.
- **Acceptance criteria:**
  - All providers are selectable by configuration.
  - Local mode is unchanged.
  - Contract tests are shared between local and AWS adapters.
  - Images run as non-root with a read-only root filesystem.
- **Testing:** unit and contract tests, Trivy image scan, `docker compose` prod-like stack.
- **AWS cost:** $0.
- **Owner decisions:** malware option A vs B (affects the adapter); IaC tool confirmation.

#### WP-AWS-02: AWS account & governance foundation
- **Scope:**
  - Create or upgrade the projects per the approved structure (owner performs this in AWS Settings).
  - Budgets and anomaly alerts.
  - Account baseline: S3 account-level BPA, EBS default encryption, CloudTrail trail, tagging standard.
  - Terraform remote-state bucket bootstrap.
  - Verify the GitHub OIDC provider is permitted; create a deploy role with a permissions boundary.
  - Decide on advanced features.
- **Dependencies:** owner approval of ODR-006 decisions D-01…D-05; ADR-009 approved.
- **Security implications:** establishes the audit trail and guardrails before any workload.
- **Deliverables:** Terraform `bootstrap` and `baseline` modules, account runbook section in docs/13.
- **Acceptance criteria:**
  - Discovery re-run shows BPA on, EBS encryption on, trail active and budgets set.
  - No IAM users or access keys exist.
  - The OIDC role can assume only from the protected branch/environment.
- **Testing:** `terraform plan` reviewed by the owner; read-only verification script; policy simulation.
- **AWS cost:** ≈ US$1–10/month per project.
- **Owner decisions:** project structure; Paid-plan upgrade; budget values; advanced features; spend-limit policy.

#### WP-AWS-03: Staging network & data tier
- **Scope:**
  - VPC (2 AZs), subnets, route tables, NAT (1), S3 gateway endpoint, security-group matrix.
  - RDS PostgreSQL 16 (Single-AZ, KMS, `force_ssl`, PITR, parameter group).
  - S3 vault and logs buckets (SSE-KMS, versioning, BPA, TLS-only, lifecycle).
  - KMS CMKs (data and app-field).
  - Secrets Manager entries.
  - DB role bootstrap.
- **Dependencies:** WP-AWS-02; approved CIDR and security-group plan (docs/03 §9); ADR-013.
- **Security implications:** the data plane for (synthetic) applicant data; no public endpoints.
- **Deliverables:** Terraform `network` and `data` modules; network diagram update in docs/03.
- **Acceptance criteria:**
  - RDS is not publicly accessible.
  - S3 rejects non-TLS and unencrypted requests.
  - Privilege assertion tests pass.
  - `btree_gist` is available.
  - All resources are in `ap-southeast-2`.
- **Testing:** `terraform plan`/`apply` with approval; connectivity tests from a one-off task; Alembic upgrade/downgrade on a disposable staging DB.
- **AWS cost:** ≈ US$80–130/month.
- **Owner decisions:** CIDR plan; RDS size and retention; NAT strategy.

#### WP-AWS-04: Staging container platform & CI/CD
- **Scope:**
  - ECR repos with lifecycle rules and scan on push.
  - ECS cluster (Fargate ARM64), services `web`, `api`, `worker`, `clamav` (if option A) with Service Connect.
  - ALB restricted to CloudFront.
  - Migration task.
  - GitHub Actions: build → scan → push → migrate → deploy (rolling with circuit-breaker rollback), staging environment protection.
- **Dependencies:** WP-AWS-01, WP-AWS-03; ADR-019 (Fargate) and ADR-010/011 decided.
- **Security implications:**
  - Per-task IAM roles: the API has S3 prefix and KMS access; the worker has SES access; the web task has no AWS data access.
  - Secrets are injected, not baked into images.
- **Deliverables:** Terraform `compute` module, workflows, updated docs/11 and docs/13 (deploy and rollback).
- **Acceptance criteria:**
  - A commit SHA deploys to staging automatically.
  - A failed health check auto-rolls back.
  - FastAPI is not reachable from the internet.
  - Rollback drill evidenced.
- **Testing:** smoke tests, a deliberate bad-deploy rollback test, IAM Access Analyzer policy validation (available) on all policies.
- **AWS cost:** + ≈ US$80–150/month (24/7) or + US$25–50 (scheduled).
- **Owner decisions:** ECS vs EC2 (ADR-019); staging schedule.

#### WP-AWS-05: Edge, DNS & email
- **Scope:**
  - Route 53/DNS, ACM certificates, CloudFront distribution and response-headers policy (CSP, HSTS).
  - WAF (managed and rate-based rules).
  - SES domain identity, DKIM, MAIL FROM, configuration set, bounce/complaint event handling (SNS → app endpoint, or polled).
  - SES production-access request (still synthetic recipients in staging).
- **Dependencies:** WP-AWS-04; LBV-05 (official domain and email); domain registrar decision.
- **Security implications:** public attack surface; header policy; email spoofing protection (SPF/DKIM/DMARC).
- **Deliverables:** Terraform `edge` and `email` modules; DMARC policy proposal.
- **Acceptance criteria:**
  - A securityheaders-style check is clean.
  - WAF blocks test payloads and rate-limits auth.
  - The ALB rejects direct (non-CloudFront) access.
  - SES test email reaches only verified internal addresses.
- **Testing:** header tests, WAF rule tests, DNS/TLS checks.
- **AWS cost:** + ≈ US$15–35/month.
- **Owner decisions:** domain, DMARC policy, CAPTCHA provider (APP 8).

#### WP-AWS-06: Observability & security operations
- **Scope:**
  - Log groups and retention, metric filters, alarms (5xx, latency, DLQ > 0, RDS, NAT bytes, budget), dashboard.
  - Audit-event shipping.
  - Optional GuardDuty, Security Hub and Macie if advanced features are approved.
  - Incident runbook updates (docs/13).
- **Dependencies:** WP-AWS-04.
- **Security implications:** detection capability; must not log PII or tokens.
- **Deliverables:** Terraform `observability` module, runbooks, alert routing (email/SNS).
- **Acceptance criteria:**
  - Synthetic failure triggers the alert.
  - Log sampling shows no PII or tokens.
  - Retention is set on every log group.
- **Testing:** chaos-style checks (kill the worker, fail SES).
- **AWS cost:** + ≈ US$10–60/month.
- **Owner decisions:** alert recipients; advanced-features services.

#### WP-AWS-07: Staging acceptance with synthetic data
- **Scope:** synthetic seed data, full applicant/consultant/admin flows in staging, document upload, scan and download via S3, notifications via SES sandbox, and re-running WP9–WP13 acceptance tests against staging. **No migration of local data:** the local vault, emails and DB contain synthetic data only and are not transferred.
- **Dependencies:** WP-AWS-03…06.
- **Security implications:** confirms the AWS adapters enforce the same controls as local.
- **Deliverables:** staging acceptance report.
- **Acceptance criteria:** all existing acceptance criteria pass in staging; zero real PII.
- **Testing:** API integration tests against staging, manual exploratory testing.
- **AWS cost:** none beyond the running staging environment.
- **Owner decisions:** none.

#### WP-AWS-08: Live Google Calendar & Meet integration (closes Phase 6 exception)
- **Scope:**
  - Real Google adapters and OAuth consent flow for the consultant.
  - KMS-encrypted refresh tokens.
  - Push channel webhook with token verification and replay/idempotency tests, **or** an ADR adopting polling-only.
  - Google OAuth app verification.
- **Dependencies:** LBV-12 (and LBV-14) approved; owner authorises live OAuth with a test Google account in staging; WP-AWS-07.
- **Security implications:**
  - Third-party data flow (APP 8).
  - Token custody.
  - Minimum scopes.
  - No case or passport PII in events.
- **Deliverables:** adapters, webhook endpoint, tests, updated docs/08 and docs/10.
- **Acceptance criteria:**
  - ODR-002 policies (fail-closed, recreate on external deletion, meeting links) are verified live.
  - Webhook replay tests pass.
  - Tokens never appear in logs or job payloads.
- **Testing:** integration tests against a Google test calendar; replay and forgery tests.
- **AWS cost:** negligible.
- **Owner decisions:** live OAuth authorisation; push vs polling; Google Workspace account ownership.

#### WP-AWS-09: Phase 7 testing & hardening (staging)
- **Scope:**
  - Playwright E2E for all journeys.
  - Permission-matrix negative tests (docs/06).
  - DAST (OWASP ZAP) and dependency/container re-scan.
  - Load test (k6 or Locust).
  - Backup restore drill (HM-019): RDS PITR and S3 version restore.
  - Deployment rollback drill.
  - External penetration test (recommended).
  - Privacy/compliance review (HM-018).
- **Dependencies:** WP-AWS-07 (and WP-AWS-08 for full scope).
- **Security implications:** produces the evidence for signed risk acceptance.
- **Deliverables:** Phase 7 evidence pack; risk register; sign-off template.
- **Acceptance criteria:**
  - No open Critical or High findings.
  - Restore within the ADR-013 RTO.
  - Load targets met.
  - Owner-signed risk acceptance.
- **Testing:** as scoped.
- **AWS cost:** temporary + ≈ US$20–100 during load tests.
- **Owner decisions:** pen-test vendor; load targets; risk acceptance.

#### WP-AWS-10: Production environment build (Phase 8 preparation)
- **Scope:**
  - Production project via the same Terraform modules: Multi-AZ RDS, NAT strategy, WAF tuned, SES production access, prod budgets and alarms.
  - Separate KMS keys, secrets and buckets.
  - Break-glass procedure.
- **Dependencies:** WP-AWS-09 signed off; HM-003, HM-005, ADR-012 resolved; production budget approved.
- **Security implications:** first environment allowed to hold real PII, after the legal gates.
- **Deliverables:** production stack, operational handover docs.
- **Acceptance criteria:**
  - Terraform drift-free.
  - Discovery-style audit is clean.
  - DR runbook tested.
- **Testing:** smoke tests, restore test in production (empty data).
- **AWS cost:** ≈ US$330–560/month (small production), plus optional security services.
- **Owner decisions:** production go-ahead and budget; advanced features.

#### WP-AWS-11: Production launch & hypercare (Phase 8)
- **Scope:** DNS cut-over, WAF activation, monitoring, Search Console and Business Profile, consultant acceptance, go-live, 2–4 weeks hypercare.
- **Dependencies:** WP-AWS-10; LBV-01…LBV-14 approved; owner go-live approval.
- **Security implications:** live sensitive data.
- **Deliverables:** go-live checklist evidence (HM-020).
- **Acceptance criteria:** owner go-live sign-off; no Sev-1 incidents unresolved during hypercare.
- **Testing:** production smoke tests, synthetic monitoring.
- **AWS cost:** production run-rate.
- **Owner decisions:** go-live date and approval.

---

## Part D: Exact recommended next execution step

1. **Owner (now, no cost):**
   - Review the four WP14A deliverables.
   - Record decisions on governance proposal items **D-01 to D-05**: direction / ODR-006, ODR-005 supersession, Phase 6 exception, Phase 2 out-of-order exception, and WP14B authorisation.
   - Authorise a commit of the uncommitted WP13C work (excluding the generated `frontend/next-env.d.ts`).
2. **First engineering step after approval:** execute **WP14B (Pre-cloud security remediation, local, $0)**, starting with SEC-01 (auth tokens in job payloads), SEC-02 (auth link base URL/route parity) and SEC-03 (open redirect). These are prerequisites for any cloud deployment and need no AWS access, spend or legal decisions.
3. In parallel (owner/business): verify the pricing lines in B.5 in the AWS Pricing Calculator, decide the account structure and Paid-plan upgrade (D-06…D-08), and progress LBV-05 (domain/email) and LBV-12 (Google disclosure), which gate WP-AWS-05 and WP-AWS-08.

**No AWS implementation will begin until the owner approves architecture, budget, region, account and implementation scope.**
