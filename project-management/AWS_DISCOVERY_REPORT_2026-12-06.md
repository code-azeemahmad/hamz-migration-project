# AWS account discovery: profile `hamz-prod` (2026-12-06)

**Type:** read-only.
- Only `Describe`/`List`/`Get` calls, plus the Price List API.
- No resources created, changed or deleted.
- Cost Explorer not queried.
- No Git commits.

## Identity
| Item | Finding |
|---|---|
| Account | `2681····1408`, the organisation's management account (name withheld in this public repository). **Matches the owner directive.** |
| Principal | `assumed-role/AccountFullAccessRole/<session>`. **Matches the directive.** |
| Sign-in | `aws login` (browser, federated). No access keys used or stored. |
| Region | `ap-southeast-2`, enabled by default |
| Earlier discovery (2026-12-04) | Was a **different** account (`8575····8315`), not part of this organisation |

## Organisation: the key finding
- **This account is the organisation's management account** (`MasterAccountId` = this account, `FeatureSet = ALL`).
- Other accounts in the organisation:

  | Account | Name | Joined |
  |---|---|---|
  | `5550····3930` | Identity Delegated Admin | created |
  | `7588····0731` | Moonshot Mode | created |

- Policies attached at the root: `AdvancedModeRegionRestrictionSecurityControlPolicy`, `ManagedAccountSecurityControlPolicy` and `FullAWSAccess`.
- `BudgetsSpendLimitDeny*` policies also exist, with no attachments found for `DenyNewWorkloads`.
- **SCPs never apply to the management account.** In this account the Sydney-only region lock, the managed security controls and any spend-limit deny **do not take effect**. Every control would rest on IAM alone.

AWS guidance is to keep workloads out of the management account. It holds organisation-wide powers (account creation, SCPs, billing), so a compromise of a workload there reaches every account. **Recommendation:** create a dedicated member account (for example `hamz-prod`) in this organisation and deploy there. The region-restriction SCP then applies, which is a technical control for the ODR-001 Sydney residency rule. This is an owner decision (B1 in `GOVERNANCE_DECISION_PROPOSAL_ODR-011.md`).

## Plan and services
- `freetier get-account-plan-state` returns "Missing data". The account is **not** on the AWS FREE plan, so standard pricing applies and **no free-tier credit is assumed**.
- GuardDuty `ListMalwareProtectionPlans` works (none exist) and no detector is enabled. SCPs do not restrict the management account, so the FREE-plan GuardDuty denial seen on 2026-12-04 does not apply here.
- No GitHub OIDC provider exists yet: `create_github_oidc_provider = true`.
- SES is in the **sandbox** (production access off, 200 emails per 24 h), with no identities.

## Existing resources (greenfield)
- **Compute and network:** the default VPC only (`172.31.0.0/16`); 0 EC2 instances, 0 Elastic IPs, 0 NAT gateways.
- **Data:** 0 S3 buckets, 0 RDS instances, 0 customer KMS aliases.
- **Audit and logging:** 0 CloudTrail trails, 0 CloudWatch log groups.
- **Configuration and edge:** 0 SSM parameters, 0 CloudFront distributions, 0 Route 53 zones.
- **Budgets:** none.
- **IAM roles:** `AccountFullAccessRole` plus AWS-managed roles (Budgets spend limit, IdC management, Settings admin and read-only).

**Insecure account defaults to fix when provisioning (in whichever account is chosen):**
- **EBS encryption by default is OFF.** The Terraform module encrypts its own volume explicitly.
- **There is no account-level S3 Block Public Access.**
- **There is no CloudTrail trail.**

## MCP and toolkit
- `aws configure agent-toolkit --yes --region us-east-1 --profile hamz-prod` ran successfully.
- The MCP server entry and update hooks were "already configured", so **no duplicates** were created. 28 skills are installed.
- `AWS_MCP_PROXY_PROFILES` changed from `default` to `hamz-prod` in `~/.claude.json` and `~/.gemini/settings.json`, with backups. Other MCP servers are unchanged.
- `claude mcp list`: `aws-mcp` **Connected**.

## Cost model
Verified prices and the itemised model are in `docs/14` §0A. The baseline is **≈ US$50.57/month**. CloudFront Pro or t4g.medium would each push it **above US$60**, which needs owner approval.
