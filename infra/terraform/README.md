# HAMZ Migration lean production infrastructure (ODR-008)

**Status: written and validated offline only. NOT planned, NOT applied.** Provisioning
needs separate owner approval (ODR-007), an AWS account on a Paid plan, and a domain/DNS
decision. See `project-management/AWS_PRODUCTION_TRANSITION_PLAN.md` Parts L1–L4.

One root module, one environment (production, `ap-southeast-2`):

| File | Contents |
|---|---|
| `network.tf` | VPC, 1 public + 2 private subnets, IGW, S3 gateway endpoint, **no NAT**; app SG (443 from CloudFront prefix list only, no SSH); DB SG |
| `compute.tf` | EC2 `t4g.small` (AL2023 arm64, IMDSv2, standard credits, encrypted gp3), Elastic IP, least-privilege instance role, ECR repos |
| `database.tf` | RDS PostgreSQL 16 `db.t4g.micro` **single-AZ**, encrypted, 7-day PITR, deletion protection, TLS forced |
| `storage.tf` | KMS key, document bucket (SSE-KMS, versioning, BPA, TLS-only, key-pinned), GuardDuty Malware Protection plan on `quarantine/` |
| `edge.tf` | Route 53 zone, origin record, ACM (us-east-1), CloudFront (no-cache dynamic, cached `/_next/static/*`, origin-verify header) |
| `email.tf` | SES v2 domain identity (DKIM), configuration set, DMARC `p=none` |
| `ops.tf` | Budget US$60 (50/80/100% + forecast), CloudWatch log group (30 d), CloudTrail, DLM weekly snapshots, alarms + auto-recovery, SSM patching |
| `deploy_role.tf` | GitHub OIDC provider and deploy role (ECR push, SSM SendCommand to the host) |

Console-only steps: subscribe the distribution to the CloudFront flat-rate **Free** plan
(fallback Pro, US$15/month) and configure its WAF rate-based rules (`SEC-08`); request
SES production access.

Offline checks (no AWS credentials needed):

```bash
terraform init -backend=false
terraform fmt -check -recursive
terraform validate
```
