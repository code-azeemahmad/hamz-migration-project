# Phase 7 security scans (2026-12-05)

Written for the owner and the security reviewer. The scans were run locally with the CI rule sets, plus image and dependency audits that CI does not run. Findings are triaged below. Raw reports were kept in the session scratchpad and are not committed.

| Scan | Command (Docker unless noted) | Result after fixes |
|---|---|---|
| Gitleaks, git history (all 34 commits on the branch at scan time) | `zricethezav/gitleaks git /repo --redact` | **No leaks.** 6 findings reviewed: 4 readable fake keys in new tests (now generated at runtime) and the documented local-only Fernet key that production settings reject. All 6 are recorded by fingerprint in `.gitleaksignore`. |
| Gitleaks, working tree | `gitleaks dir /repo` | Only the same `config.py` local key outside git-ignored dependency and build folders. |
| Semgrep `p/python`, `p/typescript`, `p/owasp-top-ten` (CI set) | `semgrep scan --metrics=off ...` | 16 findings, triaged below. No code-level vulnerability. |
| Trivy filesystem (vuln, misconfig, secret; HIGH/CRITICAL) | `trivy fs` | 0 vulnerable dependencies, 0 secrets. 7 misconfigurations, triaged below (Terraform and the Caddy image). |
| pip-audit (63 resolved backend packages) | `uvx pip-audit -r <uv pip freeze>` | Before: cryptography 45.0.7 (8 advisories, fixed by 46–50) and pytest 8.4.2. **After upgrade: no known vulnerabilities.** |
| npm audit | `npm audit` / `--omit=dev` | Production tree: 0. Dev tree: cross-spawn (critical, Windows-only) and minimatch (low), both fixed with `npm audit fix` (lock file only). **Now 0.** |
| Trivy image `hamz-api` | `trivy image --severity HIGH,CRITICAL` | Before: 8 fixable (openssl, zstd, setuptools in pip's vendored SBOM). **After: 0 fixable, 0 critical**, 47 HIGH in Debian packages with no upstream fix yet (util-linux family, sqlite, acl, ncurses). |
| Trivy image `hamz-web` | same | Before: 19 HIGH in npm's bundled `tar`. **After: 0 HIGH/CRITICAL** (npm/npx/corepack removed from the runtime). |
| actionlint (workflows) | `rhysd/actionlint` | Clean (includes shellcheck), including the new E2E job. |

## Triage of remaining findings

| Finding | Tool | Decision |
|---|---|---|
| 13 GitHub Actions referenced by mutable tag, including `aquasecurity/trivy-action@master` | Semgrep | **Open, Medium (SEC-38).** Pin to commit SHAs and let Dependabot update them. A supply-chain risk for CI and the deploy role. |
| `os.chmod(path, 0o700)` flagged as insecure permissions (2) | Semgrep | False positive: `0o700` is the restrictive mode the code intends. |
| RDS instance has no CloudWatch log export | Semgrep, Terraform | Accepted for now. Statement logging is off on purpose (privacy, docs/10). Recommendation: export only the `postgresql` error/connection log when provisioning. Owner cost decision. |
| CloudFront without WAF in Terraform | Trivy | By design (ODR-008): the WAF comes with the CloudFront flat-rate plan and is set up in the console (HM-031 layer 1, after provisioning). |
| Security group allows unrestricted egress | Trivy (CRITICAL rule) | Accepted design (ODR-008): no NAT and no VPC endpoints. The host needs HTTPS to SES, S3, SSM, ECR and ACME. Tightening it is a cost decision (VPC endpoints). |
| CloudTrail, S3 log bucket and SNS without a customer-managed key | Trivy | Low. AWS-managed encryption is in place. A customer-managed key adds cost; revisit with SEC-05. |
| Caddy image runs as root | Trivy | **Open, Low (SEC-39).** Compose drops all capabilities except `NET_BIND_SERVICE`, with a read-only root filesystem and `no-new-privileges`. Recommend running as non-root with `setcap` on the binary. |
| 47 unfixed Debian HIGH CVEs in `python:3.12-slim` | Trivy | Accepted until Debian ships fixes. The image is rebuilt monthly and on alerts (docs/13 §0.4); `apt-get upgrade` now runs at build time. |
| Semgrep could not parse `frontend/components/admin/admin-operations.tsx` | Semgrep | Parser limitation, not a finding. That file got no SAST coverage. |

## Not run

- **DAST (OWASP ZAP or similar) and an external penetration test.** There is no deployed environment. Recommended against the pre-launch AWS stack with synthetic data (owner to choose a vendor; AWS plan WP-AWS-09).
- The GitHub-hosted run of the new CI E2E job. It is validated with actionlint only until the branch is pushed (push needs owner approval, ODR-009).
