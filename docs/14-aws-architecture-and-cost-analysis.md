# AWS Service Selection, Architecture & Cost Optimization Analysis

> **Current target: ODR-008 lean baseline (2026-12-04).** One EC2 host, a single-AZ RDS
> database and no NAT gateway, with a target under US$60/month. Nothing has been
> provisioned, and provisioning still needs owner approval (ODR-007). The sections
> below §0 are the earlier Phase 1 analysis. Fargate, ALB, NAT, Multi-AZ and a
> separate staging account are now the **growth path**, not the baseline.

## 0A. Verified cost model (AWS Price List API, 2026-12-06)

- **Source:** `aws pricing get-products`, queried 2026-12-06 from account `2681····1408`, for Sydney On-Demand prices.
- **Basis:** 730 hours a month. Prices exclude tax (GST may apply to an Australian billing address).
- **Not free:** this account is not on the AWS FREE plan (it returns no free-plan state), so **no free-tier credit is assumed**. The exceptions are AWS's always-free allowances that are noted in the table.
- **Supersedes** the indicative figures in §0 below.

### 0A.1 Unit prices used

| Item | Unit price (USD) |
|---|---|
| EC2 t4g.small, Linux | 0.0212 / h |
| EC2 t4g.medium, Linux | 0.0424 / h |
| EBS gp3 | 0.096 / GB-month (3,000 IOPS and 125 MB/s included) |
| EBS snapshots | 0.055 / GB-month |
| Public IPv4 (Elastic IP, in use or idle) | 0.005 / h |
| RDS db.t4g.micro PostgreSQL Single-AZ | 0.025 / h |
| RDS gp3 storage | 0.138 / GB-month |
| RDS backup above the free allocation | 0.095 / GB-month (free up to the provisioned storage size) |
| KMS customer-managed key | 1.00 / key-month |
| Secrets Manager secret | 0.40 / secret-month |
| S3 Standard | 0.025 / GB-month (first 50 TB) |
| GuardDuty Malware Protection for S3 | 0.000242 / object; data scanned free for the first 1 GB, then 0.102 / GB |
| CloudWatch Logs | ingest 0.67 / GB (Standard); storage 0.033 / GB-month |
| Route 53 hosted zone | 0.50 / month (first 25) |
| SES outbound | 0.0001 / recipient (0.10 per 1,000) |

### 0A.2 Monthly recurring estimate (synthetic acceptance and early production)

| Line | Assumption | USD/month |
|---|---|---|
| EC2 t4g.small | 730 h, standard credits (no surplus charges) | 15.48 |
| EBS gp3 root | 30 GB | 2.88 |
| EBS snapshots | weekly ×4 retained, about 10 GB incremental | 0.55 |
| Public IPv4 | 1 Elastic IP | 3.65 |
| RDS db.t4g.micro | 730 h, Single-AZ | 18.25 |
| RDS storage | 20 GB gp3 | 2.76 |
| RDS backups and 7-day PITR | within the free allocation (≤ 20 GB) | 0.00 |
| KMS | data key + Terraform-state key | 2.00 |
| Secrets Manager | RDS master secret (break-glass) | 0.40 |
| S3 | documents (≤ 5 GB), CloudTrail logs, state, requests | 0.30 |
| GuardDuty Malware Protection | about 2,000 objects and 4 GB scanned | 0.80 |
| CloudWatch Logs | about 2 GB ingested, 30-day retention | 1.40 |
| CloudWatch metrics and alarms | 2 custom metrics, 8 alarms; budgeted as if not covered by the always-free allowance | 1.40 |
| CloudTrail | first management-events trail (no event charge); S3 storage above | 0.00 |
| SES | about 1,000 emails | 0.10 |
| Route 53 | 1 zone plus queries | 0.60 |
| CloudFront flat-rate **Free** plan | **eligibility not yet verified** | 0.00 |
| Data transfer | origin → CloudFront is free; GHCR pulls are inbound | 0.00 |
| GHCR (GitHub) | private package storage and transfer; **check the GitHub billing page**, not part of the AWS bill | not on the AWS bill |
| **Total** | | **≈ 50.57** |

### 0A.3 Scenarios

| Scenario | Change | USD/month | Within US$60? |
|---|---|---|---|
| Baseline (above) | n/a | ≈ 50.57 | Yes, about US$9.43 headroom |
| CloudFront Free plan **not eligible**, Pro plan needed | +15.00 | ≈ 65.57 | **No: owner approval required** |
| t4g.medium instead of t4g.small | +15.48 | ≈ 66.05 | **No: owner approval required** (not proposed; memory evidence shows t4g.small suffices) |
| Both of the above | +30.48 | ≈ 81.05 | **No** |
| Log spike: 10 GB ingested | +5.36 | ≈ 55.93 | Yes |
| RDS storage autoscaled to the 50 GB cap | +4.14 | ≈ 54.71 | Yes |
| Upload spike: 10,000 objects and 10 GB scanned | +2.55 | ≈ 53.12 | Yes |
| All three spikes at once | +12.05 | ≈ 62.62 | **No:** the forecast budget alert fires |

- **Initial provisioning (one-off):** no upfront charges. Resources bill from creation, and the first month is prorated. ACM certificates are free.
- **AWS Budgets only send alerts; they are not a spending cap.**
- **Spend-limit SCPs exist in this organisation but do not apply to it.** The policies named `BudgetsSpendLimitDeny*` are SCPs, and SCPs never restrict the management account.

## 0. ODR-008 lean baseline (Sydney, `ap-southeast-2`)

| Component | Choice | USD/month |
|---|---|---|
| Compute | EC2 `t4g.small` (2 GB, arm64, AL2023), standard CPU credits, Docker Compose: `caddy`, `web`, `api`, `worker` | 15.48 |
| Host disk | 30 GB gp3, KMS-encrypted; weekly DLM snapshots (keep 4) | 2.88 + snapshots |
| Public IPv4 | Elastic IP on the host (replaces NAT for egress) | 3.65 |
| Database | RDS PostgreSQL 16 `db.t4g.micro`, single-AZ, 20 GB gp3, 7-day PITR, deletion protection | 18.25 + 2.76 |
| Documents | S3 with SSE-KMS and bucket key, versioning, Block Public Access; S3 gateway endpoint (free) | ~0.50 |
| Malware scan | GuardDuty Malware Protection for S3 on `quarantine/` (asynchronous tag verdict) | < 1 (est.) |
| Keys/secrets | 1 KMS CMK; SSM Parameter Store SecureString (standard tier, free); RDS master secret in Secrets Manager (break-glass) | 1.00 + 0.40 |
| Edge | CloudFront flat-rate **Free** plan (CDN + WAF + DDoS); Caddy terminates origin TLS | 0 (Pro: 15) |
| Email | SES (Sydney), configuration set, DKIM | < 1 |
| Ops | CloudWatch Logs 30-day retention, alarms, CloudTrail (first trail), Budgets alerts at US$60, Route 53 zone, ECR (keep 5 images) | ~4–6 |
| **Total** | | **≈ 48–55** (≈ 63–70 if CloudFront Pro is needed) |

Prices for EC2, EBS, RDS, public IPv4, S3 and KMS were checked against the AWS Price
List API on 2026-12-04. Lines marked as estimates must be checked again before go-live.
Full detail and risks are in
`project-management/AWS_PRODUCTION_TRANSITION_PLAN.md` (Parts L1–L4).

**What we accept with this design:**
- An AZ or host failure means downtime until the host is restored or recovered. EC2 auto-recovery covers hardware faults, and RDS PITR keeps us within ADR-013 (RPO 1 h, RTO 4 h).
- There is no staging environment. The first production build runs a synthetic-data acceptance test and is wiped before any real data.
- 2 GB of RAM limits growth. The first step up is `t4g.medium` (+US$15.5).

**Growth path (unchanged design, deferred):** ALB plus ECS Fargate, Multi-AZ RDS, NAT or VPC endpoints for private compute, and a separate staging account.

**Infrastructure as code:** `infra/terraform/` describes the topology. It has been validated offline only, never planned or applied.

---


**Status:** Phase 1 Baseline (`PROPOSED` — no AWS resources provisioned)  
**Target Region (`ADR-009`):** `ap-southeast-2` (Sydney, Australia)  
**Compliance Context:** Australian Privacy Principles (APPs) and sensitive immigration/identity document handling (`docs/10-data-residency-compliance.md`).

---

## 1. Guiding Principles

1. Select only AWS services that solve an actual documented requirement in `docs/01`–`docs/13`.
2. Preserve the modular-monolith architecture (`ADR-001`) — avoid premature microservices, orchestration sprawl, or redundant services.
3. Keep all regional data, compute, storage, and backups inside `ap-southeast-2` (with global CloudFront/ACM edge certificates managed in `us-east-1` per AWS architecture constraints).
4. Treat cost estimates below as **order-of-magnitude cost-driver frameworks with explicit assumptions**, not guaranteed quotes. Exact monthly bills must be verified via AWS Pricing Calculator once `ADR-003`–`ADR-008` sizing is finalized.

---

## 2. Candidate AWS Service Evaluation Matrix

| Candidate Service | Decision | Requirement Satisfied / Justification | Lower-Cost Alternative Considered |
|---|---|---|---|
| **Amazon S3** | **SELECT** | Private document vault (`docs/09`), quarantine/clean prefixes, versioning, SSE-KMS encryption, lifecycle archiving | Local EBS/Docker volumes (rejected: `docs/02` §11 prohibits container volumes; poor durability & backup isolation) |
| **Amazon RDS (PostgreSQL)** | **SELECT** | Authoritative transactional relational database with automated backups, PITR, KMS encryption (`docs/04`, `docs/02`) | PostgreSQL in Docker on EC2 (rejected: `docs/02` §11 prohibits containerized prod DB; high RPO/RTO risk) |
| **Amazon EC2 + Docker Compose** | **SELECT (Proposed `ADR-003`)** | Hosts Next.js, FastAPI, Nginx, background worker/scheduler, and Redis in one predictable instance | ECS Fargate (viable alternative if container ops/auto-scaling outweighs Compose simplicity; `ADR-003` OPEN) |
| **AWS IAM & Secrets Manager** | **SELECT** | Least-privilege EC2/workload roles, GitHub Actions OIDC (`docs/11`), encrypted secret storage & rotation for DB/webhook/API secrets (`docs/07`) | SSM Parameter Store SecureString (lower cost for non-rotating config; recommended hybrid: Secrets Manager for DB/API secrets + SSM Parameter Store Standard for non-secret/low-churn config) |
| **AWS KMS** | **SELECT** | Customer-managed key(s) for RDS, S3, EBS, and Secrets Manager encryption-at-rest (`docs/07`) | AWS-managed keys (`aws/s3`, `aws/rds`) save US\$1/key/month, but CMK gives explicit key-policy & audit control for sensitive PII |
| **Amazon CloudWatch & CloudTrail** | **SELECT** | Host/app/RDS logs, metric alarms, authentication/webhook alerts (`docs/13`), and AWS API audit trail | Indefinite log retention (avoided: enforce 30–90 day app log retention; export/archive security audit logs separately) |
| **AWS Systems Manager (SSM)** | **SELECT** | Session Manager for zero-SSH private EC2 administration and CI/CD deployment trigger (`docs/03`, `docs/11`) | Bastion EC2 host + public SSH (rejected: higher attack surface and extra EC2 cost) |
| **Amazon ECR** | **SELECT** | Private immutable container image registry tagged by commit SHA (`docs/11`) | Public registry (rejected) or GitHub Container Registry (ECR integrates natively via IAM/VPC) |
| **Application Load Balancer (ALB) + ACM** | **SELECT** | Public HTTPS ingress to private EC2 subnets (`docs/03`), ACM TLS termination (`ADR-010`) | Direct public IP on EC2 (rejected: `docs/03` §3 prohibits public EC2 IPs and direct public app exposure) |
| **Amazon CloudFront + AWS WAF** | **SELECT (`ADR-015` Approved in Principle)** | Edge caching, HTTPS, DDoS protection (Shield Standard), managed + rate-based WAF rules (`docs/03`, `docs/07`) | Cloudflare WAF shown in `reference_ui/command center.jpeg` is **not approved** per `ODR-001` |
| **Amazon Route 53** | **SELECT** | Authoritative DNS for apex/subdomains and health checks (`docs/03`) | External DNS not needed with CloudFront + AWS WAF |
| **AWS Backup** | **SELECT (Targeted)** | Centralized backup policy & verification for RDS/EBS if beyond native RDS automated snapshots (`docs/13`) | Native RDS automated snapshots + S3 versioning (sufficient initially; add AWS Backup only if cross-service compliance policy needs unified vaulting) |
| **Terraform** | **SELECT (IaC)** | Reproducible staging/prod infrastructure (`docs/03`, `docs/11`) | AWS CloudFormation / CDK (also valid, but `docs/03` & `docs/11` explicitly standardize on Terraform) |
| **Amazon SES (`ap-southeast-2`)** | **SELECT (`ADR-007` Approved in Principle)** | Low-cost transactional email in `ap-southeast-2` supporting strict Australian data residency (`ODR-001`) | External global email providers or WhatsApp excluded in Release 1 unless separately approved |
| **Amazon SQS** | **DEFER / OPTIONAL** | Durable dead-letter and background job queue if worker volume outgrows Redis-backed Celery/RQ | Redis inside Docker Compose (already required for rate limiting/cache; avoids extra service initially) |
| **Amazon ElastiCache (Redis)** | **DEFER** | Managed Redis for multi-node/ECS horizontal scaling | Containerized Redis on private Docker network (`docs/02` §7: Redis holds temporary state only; saves ~US\$15–\$50+/mo initially) |
| **Amazon ECS / AWS Fargate** | **EVALUATE (`ADR-003`)** | Managed container orchestration without patching EC2 OS | EC2 + Docker Compose (simpler & cheaper for single-instance initial release) |
| **AWS Amplify** | **REJECT** | Managed frontend hosting | Next.js BFF needs tight private VPC/same-origin integration with FastAPI & internal Nginx (`ADR-011`) |
| **AWS Lambda / API Gateway** | **REJECT (Core App)** | Serverless compute / API proxy | Conflicts with `ADR-001` FastAPI modular monolith; cold starts and connection pooling overhead with RDS |
| **Amazon Aurora** | **REJECT (Initial)** | High-scale distributed relational DB | Standard RDS PostgreSQL is substantially cheaper for consultancy traffic volumes |
| **Amazon DynamoDB** | **REJECT** | NoSQL key-value store | Data model is heavily relational (`docs/04`: users, applicants, cases, documents, appointments, audit logs) |
| **Amazon Cognito** | **REJECT** | Managed IdP | `docs/05` & `docs/07` specify FastAPI + Argon2id + custom RBAC/ownership + Next.js BFF HttpOnly session lifecycle |

---

## 3. Detailed Justification & Cost Drivers for Selected Baseline

### 3.1 Compute (`ADR-003` — EC2 + Docker Compose vs ECS Fargate)
- **Why needed:** Runs Next.js BFF/SSR, FastAPI backend, Nginx internal proxy, background worker (email, reminders, ClamAV/file validation), and Redis.
- **Cost drivers & assumptions (Sydney `ap-southeast-2`):**
  - Instance size: `t4g.small` (2 vCPU, 2 GiB RAM, Graviton ARM64) or `t4g.medium` (2 vCPU, 4 GiB RAM — recommended if running ClamAV malware scanner in-container alongside Next.js + FastAPI + Redis).
  - EBS gp3 encrypted root/data volume (20–30 GiB).
  - **Optimization:** Use ARM64 (`t4g`) Graviton instances (~20% cheaper than x86 `t3`); stop non-production staging EC2 outside business/testing hours via AWS Instance Scheduler or SSM Automation to cut staging compute costs by ~60–70%.
- **Security & Ops:** Private subnet only, no public IP, IMDSv2 enforced (`HttpTokens = required`), non-root containers, resource limits in Compose, OS/image patching responsibility on team.

### 3.2 Database (Amazon RDS PostgreSQL)
- **Why needed:** Authoritative ACID store for PII, cases, appointments, webhook idempotency, and audit trails.
- **Cost drivers & assumptions:**
  - Instance class: `db.t4g.micro` or `db.t4g.small` (staging: Single-AZ; production: evaluate Single-AZ + automated backups vs Multi-AZ based on `ADR-013` RPO 1h / RTO 4h budget).
  - Storage: `gp3` 20 GiB initial with storage autoscaling cap; 7–35 day backup retention.
- **Security & Ops:** Private DB subnet only (`publicly_accessible = false`), KMS encryption, SSL/TLS required (`rds.force_ssl = 1`), Secrets Manager managed master/app credentials.

### 3.3 Object Storage (Amazon S3)
- **Why needed:** Private applicant document vault (`quarantine/` and `clean/` prefixes) with zero public access (`docs/09`).
- **Cost drivers & assumptions:**
  - Storage volume (expected small-to-moderate PDFs/images per applicant), PUT/GET request counts, S3 Glacier Instant Retrieval or Intelligent-Tiering lifecycle rule for closed/archived cases (>90–180 days), noncurrent version expiration rules, and abort incomplete multipart uploads after 7 days.
- **Security & Ops:** S3 Block Public Access enabled at account & bucket level, bucket policy denying non-TLS (`aws:SecureTransport = false`) and unencrypted uploads, SSE-KMS, presigned URLs capped at short TTL (e.g., 60–300 seconds), accessed via free **S3 Gateway VPC Endpoint** so large uploads/downloads/scans never incur NAT Gateway per-GB data processing charges.

### 3.4 Networking & NAT Cost Optimization (Critical Cost Trap)
- **The NAT Gateway Trap:** A managed AWS NAT Gateway in `ap-southeast-2` costs ~US\$0.059/hour (~US\$43/month per AZ, or ~US\$86/month for 2 AZs) *plus* per-GB data processing fees — often exceeding the cost of the EC2 + RDS instances themselves in an early-stage consultancy!
- **Recommended Cost-Efficient Network Pattern:**
  1. **Always deploy S3 Gateway VPC Endpoint (`$0`):** Keeps all EC2/worker ↔ S3 traffic off NAT entirely.
  2. **Staging environment:** Use **1 NAT Gateway in 1 AZ** (or schedule/tear down when idle), or evaluate **VPC Interface Endpoints** (SSM, ECR, Secrets Manager, CloudWatch Logs) vs 1 NAT Gateway (note: 5+ Interface Endpoints cost ~US\$7–8/endpoint/month each, so a single NAT Gateway is often cheaper than many Interface Endpoints when outbound internet is also needed for Google Calendar and email APIs).
  3. **Production environment:** Evaluate 1 NAT Gateway vs 2-AZ NAT Gateways against `ADR-013` availability targets and budget before Phase 2 provisioning.

### 3.5 Observability, Secrets & Security Controls
- **CloudWatch Logs:** Mandatory log retention policies (e.g., 30 days staging, 90 days prod application logs; zero PII/tokens/presigned URLs logged per `docs/07`).
- **Secrets Manager vs SSM Parameter Store:** Store DB password, JWT/session signing keys, webhook secrets, and third-party API keys in **Secrets Manager**; store non-secret environment flags in **SSM Parameter Store Standard** (`$0`).
- **ECR:** Lifecycle policy retaining only the last 10–15 tagged images per repo to prevent unbounded registry storage growth.
- **AWS Budgets:** Mandatory monthly cost budget + anomaly detection with SNS email alerts at 50%, 80%, and 100% of threshold before provisioning any Phase 2 resources.

---

## 4. Environment Isolation & Cost Control Summary

| Control | Staging | Production |
|---|---|---|
| AWS Isolation | Separate VPC / prefix / IAM roles (or separate AWS Project/Account if multi-account approved) | Dedicated VPC, KMS key, Secrets, RDS, S3 bucket |
| Compute Schedule | Can auto-stop nights/weekends via SSM | 24/7 |
| RDS Deployment | Single-AZ `db.t4g.micro` | `db.t4g.small` (Multi-AZ optional per budget/RTO sign-off) |
| NAT Strategy | Single-AZ NAT (or minimal outbound) + S3 Gateway Endpoint | 1 or 2-AZ NAT (explicit Phase 2 decision) + S3 Gateway Endpoint |
| CloudWatch Retention | 14–30 days | 90 days (+ archived audit trail if required) |
| Budgets Alert | Enabled (`$X` threshold) | Enabled (`$Y` threshold + Anomaly Detection) |
