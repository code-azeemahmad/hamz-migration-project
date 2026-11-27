# Security Requirements

## 1. Security objective
Protect identity documents, immigration information, contact details, financial evidence and confidential client communications. Security must be enforced in the backend, infrastructure and operational processes.

## 2. Edge and network
- HTTPS/TLS throughout.
- CloudFront, AWS WAF and Shield Standard as proposed.
- Managed WAF rules plus tailored rate-based rules.
- Private application and database subnets.
- RDS and Redis not publicly accessible.
- S3 Block Public Access enabled.
- No public SSH; use Systems Manager.
- Least-privilege security groups and IAM.
- Consider VPC Flow Logs and CloudWatch monitoring.

## 3. Authentication and session security
- Argon2id password hashing.
- Short-lived access/session credentials.
- Secure refresh-token lifecycle and revocation.
- HttpOnly, Secure cookies and suitable SameSite policy.
- CSRF protection for cookie-authenticated state-changing requests.
- Email verification and single-use password reset tokens.
- MFA for administrators.
- Generic authentication failure responses and account-enumeration resistance.
- Login anomaly and attempt tracking.
- Do not store authentication tokens in localStorage.

## 4. Authorisation
- Server-side RBAC and resource-level ownership/assignment checks.
- Deny by default.
- Prevent IDOR/BOLA and mass assignment.
- Separate staff-only and applicant-visible data.
- Audit sensitive access and permission changes.
- Test horizontal and vertical privilege escalation.

## 5. Input and application security
| Threat | Required controls |
|---|---|
| SQL injection | Parameterised SQL/SQLAlchemy |
| XSS | Contextual output escaping, sanitisation where needed, CSP |
| CSRF | CSRF tokens and cookie policy |
| Command injection | Avoid shell execution; validate arguments |
| SSRF | Strict outbound destination controls |
| Path traversal | Server-generated object keys and safe path handling |
| Request smuggling | Consistent proxy/HTTP configuration |
| Mass assignment | Explicit Pydantic input schemas |
| Unsafe deserialisation | Strict validation |
| Malicious uploads | Content/signature checks, limits and malware scanning |

Use CSP, HSTS, X-Content-Type-Options, Referrer-Policy and appropriate frame restrictions.

## 6. Rate limiting
Illustrative initial values from the source brief (tune through testing and abuse monitoring):
- Login: 5 failed attempts / 15 minutes / account
- Password reset: 3 requests / hour / account
- Registration: 5 / hour / IP
- Contact: 5 / 10 minutes / IP
- Assessment: 10 / hour / IP
- Upload initialisation: 10 / hour / user
- Public availability: 30 / minute / IP

Use Redis for distributed limits when multiple app instances run. Combine IP and account/user dimensions; do not rely solely on IP. Add backoff and progressive CAPTCHA/challenge controls.

## 7. Encryption and secrets
- RDS encryption using KMS.
- S3 SSE-KMS where selected and configured.
- Encrypted backups/snapshots.
- TLS for browser, database and integrations.
- Secrets Manager for database passwords, signing keys, provider credentials and webhook secrets.
- IAM roles for workloads and GitHub OIDC for deployments.
- Never commit `.env`, embed secrets in images, expose secrets through `NEXT_PUBLIC_*`, or log secret values.

## 8. Document protection
- Private bucket and Block Public Access.
- Short-lived presigned URLs issued only after backend authorisation.
- File size limits and extension/MIME/signature validation.
- Malware scanning/quarantine before availability.
- Random object keys; no personal data in keys.
- Restricted IAM policies, versioning and lifecycle controls.
- Never log or email presigned URLs.

## 9. Audit and logging
Audit login/logout/failure, permission changes, applicant access, document view/download/upload/deletion, appointment changes, case status changes, internal-note access and administrative configuration. Logs should be append-only from the application perspective, access-restricted and protected from tampering.

Never send passport content, applicant names, tokens, document URLs or unnecessary personal information to logs/telemetry.

## 10. Webhooks and async jobs
Verify signatures, enforce idempotency, persist event identifiers, retry transient failures and use dead-letter handling. Prevent replay and duplicate side effects.

## 11. Security verification
Use OWASP ASVS as a verification reference and OWASP Top 10 as an awareness baseline. Perform dependency, secret, container and static analysis scans. Conduct independent security testing before production.

## 12. No absolute guarantees
No architecture can guarantee perfect security. Reduce attack surface, apply least privilege, patch dependencies, monitor, test, rotate credentials and rehearse incident response.
