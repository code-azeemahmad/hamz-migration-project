# HAMZ Migration lean production infrastructure (ODR-008)

**Status: written and validated offline only. NOT planned against AWS, NOT applied.**

Applying it needs all of the following:

- owner approval (ODR-007, and proposed ODR-011 for GHCR);
- the account decision and its plan (GuardDuty Malware Protection needs a plan that allows it);
- a domain/DNS decision;
- a reviewed `terraform plan`, with every billable resource listed against the US$60/month budget.

See `project-management/AWS_PRODUCTION_TRANSITION_PLAN.md` and `docs/14`.

## Layout

```text
bootstrap/          remote-state bucket (SSE-KMS, versioned, private, TLS-only) - apply once, local state
envs/prod/          the production root: providers, S3 backend (partial config), module wiring
modules/
  network           VPC, 2 public + 2 private subnets in 2 AZs, IGW, S3 gateway endpoint, no NAT,
                    app SG (443 from CloudFront prefix list only, egress 443 + 5432 to DB), DB SG
  iam               EC2 app-host role/profile: scoped S3 prefixes, one KMS key, /hamz/prod/* params,
                    SES identity, its log group, ACME DNS in its zone. No registry rights (GHCR).
  compute           EC2 t4g.small, AL2023 arm64, IMDSv2 only, standard credits, encrypted gp3, EIP
  database          RDS PostgreSQL 16 db.t4g.micro single-AZ, encrypted, 7-day PITR, deletion
                    protection, TLS forced, statement logging off
  storage           KMS key (rotation, prevent_destroy), document bucket (BPA, SSE-KMS key-pinned,
                    versioning, 30-day non-current lifecycle, TLS-only, prevent_destroy)
  malware-protection GuardDuty Malware Protection plan on quarantine/ + its service role
  edge              Route 53 zone, origin record, ACM (us-east-1), CloudFront + origin-verify header
  email             SES v2 domain identity (DKIM), configuration set, DMARC p=none
  monitoring        log group (30 d), CloudTrail, weekly DLM snapshots, SNS alarms, auto-recovery,
                    SSM patching
  budgets           US$60 budget alerts at 50/80/100% actual and 100% forecast (alerts, not a cap)
  deployment        GitHub OIDC provider + deploy role: ssm:SendCommand to the host only
```

App and migration database roles (`hamz_app`, `hamz_migration`) are created by the bootstrap SQL in `docs/13` §0.1, not by Terraform. Their passwords therefore never enter state.

The GHCR pull token is likewise set out of band (`docs/13` §0.7).

## Order of operations (after approval)

```bash
# 1. State bucket (once)
cd bootstrap
terraform init
terraform plan -var aws_account_id=<id> -out bootstrap.tfplan   # review
terraform apply bootstrap.tfplan

# 2. Production
cd ../envs/prod
cp backend.hcl.example backend.hcl              # fill in the account ID
cp terraform.tfvars.example terraform.tfvars    # owner decisions
terraform init -backend-config=backend.hcl
terraform plan -out prod.tfplan
terraform show prod.tfplan                      # review: billable, replace and delete actions
terraform apply prod.tfplan                     # only after explicit owner approval of this plan
```

Never use `-auto-approve` for production.

### Console-only steps

- Subscribe the distribution to the CloudFront flat-rate **Free** plan after checking eligibility. The fallback is Pro (US$15/month) and needs owner approval.
- Configure the plan's WAF rate-based rules (`SEC-08`).
- Request SES production access.

## Offline checks (no AWS credentials needed; also run in CI)

```bash
terraform fmt -check -recursive
for root in bootstrap envs/prod; do
  terraform -chdir=$root init -backend=false
  terraform -chdir=$root validate
done
trivy config --severity HIGH,CRITICAL .
```

## Accepted scanner findings (trivy, 2026-12-06)

| ID | Finding | Why accepted |
| --- | --- | --- |
| AWS-0104 | Egress to `0.0.0.0/0` | Already narrowed to TCP 443 (plus 5432 to the DB security group). GHCR, ACME and AWS API addresses are not fixed, and there is no NAT or interface endpoints (cost). |
| AWS-0011 | CloudFront without WAF in Terraform | WAF comes with the CloudFront flat-rate plan, subscribed in the console. Rate rules are tracked in HM-031 layer 1. |
| AWS-0015, AWS-0132 | CloudTrail logs and trail bucket not on a customer-managed key | They hold management events only (no applicant data) and use SSE-S3. A dedicated CMK adds about US$1/month plus a key policy; revisit at the Phase 8 review. |
| AWS-0136 | SNS alert topics use the AWS-managed key | Alarm notifications contain no applicant data. |
