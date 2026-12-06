# Governance decision proposal: ODR-011 (AWS transition directive, 2026-12-06)

**Status:** `SUPERSEDED` by the recorded `ODR-011` in `decisions.md` (2026-12-06). Kept for history.

This file records what the owner's 2026-12-06 AWS transition directive asks for and what still needs an explicit decision. Nothing here changes `decisions.md`. Once the owner decides, the approved wording should be appended to `decisions.md` as `ODR-011`, keeping all historical records verbatim.

## A. What the directive already decides (to ratify)

| # | Item | Effect |
|---|---|---|
| A1 | **GitHub Container Registry (private) replaces Amazon ECR** for production images | ECR repositories, ECR IAM rights and ECR scan-on-push are removed from Terraform. Images are published by `release.yml` (`GITHUB_TOKEN`) and pulled by the host with a read-only token from SSM SecureString. Amends `ODR-008`. |
| A2 | Three pipelines: PR validation, build and publish, OIDC deploy through SSM Run Command | Implemented on branch `feat/aws-ghcr-cicd`: `ci.yml`, `release.yml`, `deploy.yml`. |
| A3 | Terraform split into modules, remote S3 state with native locking, two public subnets in two AZs | Implemented offline: `infra/terraform/{bootstrap,envs/prod,modules}`. |
| A4 | The owner's FullAccess role is not a runtime identity | Separate least-privilege roles: EC2 host, GitHub deploy, GuardDuty, DLM. |
| A5 | Synthetic data only for the first deployment; launch stays disabled until the final gate | Unchanged from `ODR-006`/`ODR-008`. |

## B. Decisions still required (in order)

| # | Decision | Why it is needed | Options / recommendation |
|---|---|---|---|
| B1 | **Which AWS account** | Verified 2026-12-06: `hamz-prod` = `2681····1408`, the **organisation management account**. SCPs (region lock, security controls, spend limit) do not apply to a management account, and AWS advises against running workloads there. There is no dedicated HAMZ member account (`AWS_DISCOVERY_REPORT_2026-12-06.md`). | **Recommended:** create a member account `hamz-prod` in this organisation (no cost for the account itself) and deploy there under the root SCPs. Alternative: deploy in the management account with IAM-only controls (not recommended). |
| B2 | **Accept or remediate the WP14C review** | The independent review (`WP14C_INDEPENDENT_REVIEW.md`) returned **NOT READY**: SEC-05 FAIL and NEW-01 High. | Recommendation: authorise a small remediation package **WP14D** (`ENVIRONMENT` fail-closed, `MultiFernet` with versioned keys and startup validation, KMS-ARN validation), then a re-review. The alternative is a written risk acceptance (not recommended for a system that will hold passports). |
| B3 | **Account plan / GuardDuty** | `2681····1408` is not on the FREE plan, and GuardDuty APIs respond. A new member account must be checked for its plan and GuardDuty availability once created. | Re-verify in the chosen account before `terraform plan`. |
| B4 | **Provisioning go-ahead (ODR-007)** | Covers the budget value (US$60), `terraform apply` of bootstrap and prod, and the cost model check against the Price List API. | Approve after reviewing the itemised plan and the verified cost model (`docs/14` §0A: ≈ US$50.57/month baseline; CloudFront Pro or t4g.medium would exceed US$60). |
| B5 | **Domain and DNS** | Route 53 hosted zone, ACM, SES DKIM. | Name the domain and authorise the move or a delegated subdomain. |
| B6 | **GitHub settings** | `production` environment with required reviewers, deploy variables, branch protection, package visibility check. | Owner to configure, or authorise Claude to configure via `gh`. |
| B7 | **Git pushes** | Local `main` is 15 commits ahead of `origin/main`. CI/CD can only build pushed commits. | Authorise pushing them, and a PR for `feat/aws-ghcr-cicd`. |
| B8 | **GHCR pull identity** | A classic `read:packages` token on the owner's personal account works but is tied to a person. | Recommendation: a dedicated GitHub machine user with read access to the packages. |

## C. Unchanged blockers (not decided here)

- `ADR-012` retention legal basis: **OPEN**.
- `LBV-08`–`LBV-14`: **DEFERRED** (APP 5 collection notice, APP 8 cross-border, MARA/legal content).
- The seven-year retention remains a provisional technical setting, not a legal claim.
- Real applicant data, live OAuth with client data and the public launch stay **blocked** until those approvals are recorded.

## D. Owner decisions given in the working session (2026-12-06)

Recorded as given by the owner. To be confirmed in `decisions.md` as part of ODR-011.

| Item | Owner decision |
|---|---|
| B1 | **Create a dedicated `hamz-prod` member account** and deploy there, not in the management account. In the new AWS experience this is a **project created by the owner in AWS Settings**. |
| B2 | **Authorise WP14D:** fix SEC-41 (fail-closed `ENVIRONMENT`) and SEC-05 (versioned keys, rotation, startup validation), run the full tests on `hamz_test`, then a fresh independent re-review. |
| B7 | **Authorise Git:** commit the branch work, push the 15 existing `main` commits, push the branch and open a PR. The merge stays with the owner. |

Still open: B3–B6 and B8. Legal items (section C) are unchanged.
