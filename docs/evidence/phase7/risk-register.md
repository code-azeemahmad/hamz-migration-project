# Phase 7 risk register (2026-12-05)

Written for the owner, who must accept or reject each residual risk before the Phase 7 exit gate (roadmap: "signed risk acceptance"). Sign-off form: `risk-acceptance-signoff.md`. Full technical detail: `project-management/PRODUCTION_SECURITY_GAP_REGISTER.md`.

Likelihood and impact are rated for the **lean production design** (ODR-008) once it holds real applicant data. Today nothing is deployed and only synthetic data exists.

## A. Found and fixed during Phase 7 (for information)

| ID | Issue | Severity | Fix and evidence |
|---|---|---|---|
| SEC-30 | Consultants could list, create and change tasks on cases not assigned to them | High | Scope checks in `CaseService`; permission matrix (`test_phase7_permission_matrix.py`) |
| SEC-31 | Consultant availability rules and blackouts were never saved (flush without commit) | Medium | Commit on create and delete; another consultant's id returns 404; regression test |
| SEC-32 | MFA codes could be guessed with no limit after a password was known | High | Failed attempts limited to 5 per 15 minutes per user (HM-031); test |
| SEC-08 | No rate limits outside login; no bot protection on public forms | Medium | Postgres-backed limits, honeypot and minimum fill time (HM-031); `test_phase7_rate_limiting.py` |
| SEC-07 | No Content-Security-Policy | Medium | Nonce-based CSP and stricter headers (HM-036); Playwright checks zero CSP violations |
| SEC-34 | Documents with non-ASCII names could not be downloaded (500); right-to-left override and control characters were stored in names | Medium | Name sanitising and RFC 6266 headers; `test_phase7_upload_abuse.py` |
| SEC-35 | Restoring a `pg_dump` into a database prepared with default privileges re-granted UPDATE/DELETE on append-only tables | Medium | Restore into a bare database; the drill now checks the grants (`restore-drill-local.md`) |
| SEC-37 | Vulnerable `cryptography` 45 and image packages (OpenSSL, zstd, npm `tar`) | High | Upgraded; images patched and slimmed (`security-scans.md`) |
| SEC-40 | Production settings accepted loopback or plain-HTTP CORS origins; the BFF trusted `localhost:3000` in production builds | Low | Validator and BFF change; tests |
| — | Sweep endpoints ran worker jobs inside API requests in every environment | Low (SEC-11) | Hidden outside local/test and refused in deployed settings |
| — | The assigned consultant could not open an applicant's documents that had no case (over-restrictive) | Functional | Applicant-level assignment honoured, as in docs/06 §8.2 |

## B. Residual risks needing an owner decision or acceptance

| ID | Risk | L | I | Proposed treatment | Owner |
|---|---|---|---|---|---|
| R-01 | **Legal and privacy review not done** (LBV-09–14, ADR-012 retention, APP 5/8 notices, cross-border flows: CloudFront, Google). HM-018 BLOCKED. | — | High | **Do not accept.** Must be completed by counsel or a registered migration agent before real data. Input pack: `privacy-review-input.md`. | Owner + counsel |
| R-02 | **No external penetration test or DAST.** Testing so far is automated and was done by the engineering team. | Medium | High | Commission a test against the pre-launch AWS stack with synthetic data (vendor to choose), or accept with a reason. | Owner |
| R-03 | **AWS recovery not yet proven**: RDS point-in-time restore, S3 version restore, host rebuild and the deploy rollback have only been rehearsed locally. | Low | High | Run the docs/13 §0.2 drills once WP-AWS-02L/03L are approved; required before go-live. | Owner (ODR-007) |
| R-04 | **Load capacity on the real host unknown.** Local baseline passed: 50 users, p95 19/50 ms, 0 errors. | Medium | Medium | Repeat on AWS through CloudFront. Approve or adjust the PROPOSED targets. | Owner |
| R-05 | Single AZ, single host, no staging environment (ODR-008) | Medium | Medium | Already accepted in ODR-008; reconfirm at sign-off. | Owner |
| R-06 | No cross-Region disaster recovery (blocked by the account's SCPs) | Low | High | Accept, or revisit if a DR Region is allowed. | Owner |
| R-07 | **Operations staff and document managers can read every applicant** (docs/06 §8.2 says "assigned/authorised" only; there is no assignment model for these roles) | Medium | Medium | Decide: (a) accept, because a small team needs full access, and update docs/06; or (b) build role assignment (new work item). | Owner |
| R-08 | Session policy: 24 h absolute lifetime and no idle timeout; no `__Host-` cookie prefix; `SameSite=Lax` | Low | Medium | Decide the staff idle timeout (proposed: 30 min) and whether to adopt `__Host-` (needs Secure; production only). | Owner |
| R-09 | Applicant MFA optional; no enrolment screen (HM-030) | Medium | Medium | Decide whether applicant MFA is required at launch. | Owner |
| R-10 | Document encryption at rest is S3 SSE-KMS only; the application-level key has no rotation (SEC-04/05) | Low | High | Accept SSE-KMS for launch; plan the KMS envelope encryptor (SEC-05). | Owner |
| R-11 | GitHub Actions use mutable tags, including `trivy-action@master` (SEC-38) | Low | High | Pin to SHAs before the deploy workflow gets AWS credentials. Engineering task; no decision needed. | Engineering |
| R-12 | IP addresses in `login_attempts` and `audit_logs` are plain SHA-256, which is reversible for IPv4 (SEC-36) | Medium | Low | Switch to a keyed HMAC, as the new rate-limit table already does. Engineering task; existing synthetic rows unaffected. | Engineering |
| R-13 | Caddy container runs as root, with capabilities dropped (SEC-39) | Low | Medium | Run as non-root with `setcap`. Engineering task. | Engineering |
| R-14 | 47 Debian HIGH CVEs with no fix yet in the API base image | Low | Medium | Accept; monthly rebuilds (docs/13 §0.4). | Owner |
| R-15 | Rate limits are per IP and per account only; a distributed attack is limited only by the WAF, which is not yet configured | Medium | Medium | Configure the CloudFront WAF rate-based rules at provisioning (HM-031 layer 1). | Owner/engineering |
| R-16 | No inbound webhook surface exists, so there are no replay tests (SEC-19). A future Google push channel would need them. | Low | Medium | Accept for now; build with signature checks and replay tests if push sync is adopted. | Owner |
| R-17 | Audit logs can be changed by the migration owner role; no tamper-evident export (SEC-12) | Low | Medium | Ship audit events to CloudWatch Logs at provisioning. | Owner/engineering |

L = likelihood, I = impact.
