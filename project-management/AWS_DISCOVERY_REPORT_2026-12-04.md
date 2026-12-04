# AWS Connectivity & Infrastructure Discovery Report

**Date:** 2026-12-04
**Type:** Strictly read-only discovery. No AWS resources were created, modified or deleted. No paid API calls were made (Cost Explorer deliberately not queried). No Git commits.
**Method:** AWS MCP Server (`run_script` → read-only `Describe*/List*/Get*` calls, `iam:SimulatePrincipalPolicy`) + AWS documentation for the new AWS experience.
**Status of everything below:** Findings and *proposals* only. Nothing here is approved. Provisioning requires explicit owner approval.

---

## 1. Connectivity & identity

| Item | Finding |
|---|---|
| AWS MCP Server | **Connected and working** (STS, EC2, IAM, S3, RDS, etc. all responded) |
| Account | `8575····8315` (masked), a **project** in the new AWS experience |
| Principal | Assumed role `AccountFullAccessRole` (federated `aws login` session; effective policy `AdministratorAccess`, bounded by AWS-managed SCPs) |
| Root credentials | **Not used.** IAM summary: 0 IAM users, `AccountAccessKeysPresent = 0` |
| Organization | Member of an AWS-managed organization (management account is separate and not accessible from this project) |
| Account plan | **FREE** plan, status ACTIVE, ~US$120 credits remaining, plan expiry **2027-05-27** |
| Existing budget | One budget, `hamz`, limit **US$50** |

## 2. Region

| Item | Finding |
|---|---|
| Selected Region | **`ap-southeast-2` (Sydney)** (from `~/.aws/config`; matches `ADR-009` / `ODR-001`) |
| Enforcement | Verified by policy simulation: regional create actions (EC2, RDS, S3, KMS, Secrets Manager, ECR, SES, CloudTrail…) are **allowed in `ap-southeast-2` and explicitly denied in `us-east-1`/`us-west-2`**. Global services (IAM, CloudFront, WAF, ACM, Route 53, Budgets, CloudWatch Logs) remain usable from `us-east-1`. |
| Owner action | Confirm in **AWS Settings → View all projects → Overview → Additional Info → Region**. |

**Implication:** the SCP region lock already gives a strong technical control for the `ODR-001` Australian-residency requirement (no cross-Region replication or multi-Region KMS is possible).

## 3. Existing resources (`ap-southeast-2` + global/`us-east-1`)

The account is effectively **empty** (greenfield).

| Area | Found |
|---|---|
| VPC | Default VPC only (`172.31.0.0/16`, 3 default subnets, 1 default security group). No NAT gateways, EIPs or VPC endpoints |
| Compute | 0 EC2 instances, 0 EBS volumes, 0 ECS clusters, 0 Lambda functions, 0 load balancers |
| Data | 0 RDS instances/clusters, 0 S3 buckets, 0 Backup vaults |
| Security | 0 customer-managed KMS keys, 0 Secrets Manager secrets, 0 SSM parameters, **no CloudTrail trail** (only the default 90-day event history), AWS Config not recording |
| Edge/DNS | 0 CloudFront distributions, 0 WAF web ACLs, 0 Route 53 hosted zones, 0 ACM certificates |
| Email | 0 SES identities. SES account is in the **sandbox** (`ProductionAccess = false`, 200 emails/24h, 1/s) |
| CI/CD | 0 ECR repositories, 0 GitHub OIDC providers, 0 CloudFormation stacks, 0 pipelines |
| IAM | AWS-managed roles only (`AccountFullAccessRole`, `AWSManaged*`, service-linked roles). No workload roles or instance profiles |
| Logs/alarms | 0 log groups (`ap-southeast-2`, `us-east-1`), 0 CloudWatch alarms |

**Insecure account defaults to fix before any workload goes in (proposed):**
- **EBS encryption by default: OFF**
- **S3 account-level Block Public Access: not configured**
- **No CloudTrail trail** persisting management events beyond 90 days

## 4. Service availability & permissions

### 4.1 Core target services (docs/14): all available on the current FREE plan in `ap-southeast-2`
EC2, VPC (incl. NAT gateways, S3 gateway endpoint), Elastic Load Balancing, RDS PostgreSQL, S3, KMS, Secrets Manager, Systems Manager (Session Manager, Run Command, Parameter Store), ECR, ECS, CloudWatch/Logs, CloudTrail, AWS Config, AWS Backup, SES, SQS/SNS, ElastiCache, CloudFront, AWS WAF, ACM, Route 53 (hosted zones), Budgets, CloudFormation, IAM. Simulated as **allowed** for the current role.

### 4.2 Unavailable or restricted (affects the target design)

| Capability | Status | Impact on HAMZ |
|---|---|---|
| **AWS Shield** | Not supported in new AWS experience | `docs/03` & `docs/14` assume "Shield Standard". **Must be confirmed with AWS** before relying on it; WAF rate-based rules become the primary L7 control |
| **GuardDuty, Security Hub, Macie** | SCP-denied (requires *Activate advanced AWS features*) | No managed threat detection / posture management / S3 PII discovery for a system holding passports |
| **IAM Access Analyzer** | Only policy validation available | No external-access analyzer findings |
| **AWS Organizations / Control Tower / IAM Identity Center** | Not supported (advanced features required) | Multi-account must be done as separate **projects** in AWS Settings, not via Organizations |
| **Route 53 Domains (registration)** | "Free Tier accounts are not supported" | Domain must be registered elsewhere or after a Paid-plan upgrade |
| **IAM groups, account alias, login profiles** | SCP-denied | Human access is managed through AWS Settings team members, which is acceptable |
| **S3 `GLACIER` / `DEEP_ARCHIVE` storage classes** | Denied on FREE plan | `docs/14` lifecycle tiering must use Glacier Instant Retrieval / Intelligent-Tiering, or upgrade |
| **Spot, Reserved Instances, Savings Plans** | Denied on FREE plan | Cost optimisation via commitments unavailable until upgrade |
| **Lambda@Edge, StackSets, cross-Region replication, multi-Region KMS** | Not permitted | Consistent with design; no impact |

### 4.3 Permission item needing verification
- **`iam:CreateOpenIDConnectProvider`** (GitHub Actions OIDC, required by `docs/11`): the live policy simulator returns **allowed**, but the *published* FREE-plan SCP contains `Deny iam:*Provider*`. **Conflicting evidence**: verify (e.g., by AWS Support or a deliberate approved attempt) before committing the CI/CD design. Fallback if denied: Paid-plan upgrade or activating advanced features. Long-lived access keys are **not** an acceptable fallback (`docs/03` §8, `docs/11` §7).

### 4.4 Missing IAM roles/policies (to create at provisioning time, not now)
1. EC2 instance role + instance profile: SSM core, ECR pull, scoped S3 (bucket/prefix), Secrets Manager read (specific ARNs), KMS decrypt (specific key), SES `SendEmail` (verified identity), CloudWatch Logs write.
2. GitHub Actions OIDC deploy role: ECR push (specific repos), `ssm:SendCommand` (tagged instances only), trust restricted to repo + protected branch/environment.
3. Terraform execution role (or use project-owner session with reviewed plans).
4. Service-linked/service roles as needed (RDS monitoring, Backup).
5. Permissions boundary for all workload roles (allowed by SCP).

## 5. Current HAMZ implementation vs. proposed AWS architecture

| Area | Target (docs/03, 11, 14) | Current repository | Gap |
|---|---|---|---|
| Compute | EC2 + Docker Compose (Next.js, FastAPI, Nginx, worker, Redis) | `docker-compose.yml` has only `postgres` + `backend`; only `backend/Dockerfile` exists | No frontend/Nginx/worker/Redis containers or prod Compose file |
| Database | RDS PostgreSQL, KMS, TLS | Local Postgres container; Alembic migrations exist | Ready to point at RDS; needs TLS config + Secrets Manager wiring |
| Documents | Private S3, SSE-KMS, presigned URLs, gateway endpoint | `StorageProvider` abstraction, **only `LocalFilesystemStorageProvider`** | No S3 provider; no `boto3` dependency |
| Malware scan | ClamAV in worker | `ClamAVScannerProvider` (fail-closed) + local heuristic scanner | Needs ClamAV container/sizing (t4g.medium per docs/14) |
| Email | SES `ap-southeast-2` | `AmazonSESEmailProvider` **stub that fails closed** (`AWS_SES_NOT_AUTHORIZED`) | Real SES client, identity/DKIM, bounce/complaint handling, sandbox exit |
| Secrets | Secrets Manager / SSM | Env/config based | No AWS secret loading |
| CI/CD | GitHub OIDC → ECR → SSM deploy | `ci.yml` = lint/type/test/Gitleaks/Semgrep/Trivy; **no AWS steps** (intentional `$0`) | ECR push, OIDC, staging deploy, approval gate |
| IaC | Terraform | **No IaC in repository** | Terraform modules + remote state (S3 backend) |
| Edge | Route 53 → CloudFront + WAF → ALB (ACM) | None | Domain, DNS, certificates, WAF rules |
| Observability | CloudWatch logs/alarms, CloudTrail, Budgets | None in AWS | Log shipping, retention, alarms |

### Documentation conflicts found (reported, not resolved)
1. **Shield Standard:** `docs/03` §4 and `docs/14` §2 assume AWS Shield; the new AWS experience lists Shield as not supported.
2. **Redis placement:** `docs/03` §2 places Redis in *private database subnets*; `docs/03` §5/§10 and `docs/14` §2 place it *inside the EC2 Docker Compose stack*.
3. **Environment isolation:** `docs/14` §4 offers "separate VPC (or separate account if multi-account approved)"; AWS Organizations is not available here, so "multi-account" means multiple **projects**.
4. **S3 lifecycle:** `docs/14` §3.3 lists Glacier tiers; `GLACIER`/`DEEP_ARCHIVE` are denied on the FREE plan.

## 6. Infrastructure prerequisites (before any provisioning)

**Governance (blocking):**
- Phase 1 Exit Gate is **BLOCKED** (`HM-003`/`HM-005`, `LBV-01`–`LBV-14`). Real PII and live OAuth are **not authorised** (`ODR-005`).
- Decide `ADR-009` (Region, still PROPOSED), `ADR-013` (RPO/RTO), `ADR-017` (cost baseline), `ADR-010`/`ADR-011`.
- Network plan: CIDRs, AZ count, NAT strategy, SG matrix (`docs/03` §9; must not be invented).

**Account / billing:**
- **Upgrade the production project to the Paid plan.** The FREE plan (US$120 credits, expiring 2027-05-27) cannot sustain production: a single NAT gateway alone is ~US$43/month in Sydney.
- Set budgets and alerts per environment; confirm whether a spend limit is configured (a spend limit pauses the project when exceeded, which is an availability risk for production).
- Decide whether to **activate advanced AWS features** to obtain GuardDuty / Security Hub / Macie before real applicant documents are stored.

**External:**
- Domain registration / DNS authority; SES domain identity + DKIM + SES production-access request; Google OAuth verification (`LBV`).

**Engineering:**
- Terraform repository layout + S3 remote state; S3 storage provider; real SES provider; secrets loading; production Compose (Nginx, Next.js, worker, Redis, ClamAV); CI ECR/OIDC/deploy stages.

## 7. Recommended account & environment structure (proposal)

AWS Organizations is not available in this experience, so use **one AWS project per environment**, all in `ap-southeast-2`:

| Project | Purpose | Plan | Data |
|---|---|---|---|
| `hamz-sandbox` (current project) | Experiments, IaC dry-runs, learning | FREE (credits) | Synthetic only |
| `hamz-staging` | Pre-production; mirrors prod at smaller size; auto-stop nights/weekends | Paid (low budget) | Synthetic only, never production copies |
| `hamz-production` | Live system | Paid; advanced features recommended for GuardDuty/Security Hub/Macie | Real applicant data, only after Phase 1 Exit Gate |

Alternative (lower cost, weaker isolation): reuse the current project for staging and create only `hamz-production`. Single-project/VPC separation is **not recommended**, because a shared account means shared IAM blast radius for passport data.

**Per-project baseline (first change set, after approval):**
1. S3 account-level Block Public Access ON.
2. EBS encryption by default ON (customer-managed KMS key).
3. CloudTrail trail (management events) → private, encrypted S3 bucket with retention.
4. Budgets at 50/80/100% + cost anomaly monitor.
5. Remove reliance on the default VPC; build the Terraform-managed VPC per approved network plan.
6. Tagging standard: `Project=hamz`, `Environment`, `Owner`, `DataClass`.
7. Team members managed in AWS Settings (no IAM users); workload access via roles + permissions boundaries only.

## 8. Decisions requested from the owner

1. Approve the environment structure (3 projects vs. 2 projects).
2. Approve upgrading the production (and staging) project to the Paid plan, and set budget/spend-limit values.
3. Decide on activating advanced AWS features (GuardDuty, Security Hub, Macie, Access Analyzer).
4. Resolve the documentation conflicts in §5 (Shield, Redis placement, lifecycle tiers).
5. Authorise the baseline security change set (§7) as the first provisioning step, once a Terraform plan is reviewed.

**No provisioning will occur until these approvals are given explicitly.**
