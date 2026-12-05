# Privacy and professional review: engineering input (HM-018)

Written for the privacy counsel and the registered migration agent reviewing LBV-09–14 and ADR-012. This file states **technical facts only**. It is not legal advice and draws no conclusions about compliance; those belong to the reviewers. Sources: docs/10 (data residency and draft subprocessor register), docs/09 (documents), docs/07 (security) and `PHASE_1_LEGAL_COMPLIANCE_DRAFTS.md` (drafts, not approved).

## 1. What personal information the system holds

| Data | Where | Who can see it (as implemented) |
|---|---|---|
| Contact details, enquiry text and Smart Assessment answers (no identity-document fields, ADR-016) | `enquiries`, `assessments`, `consent_records` | Consultants, operations staff, super admin |
| Applicant profile, case, client-visible status and history | `applicants`, `cases`, `case_events` | The applicant (own records only); assigned consultant; operations staff and document managers (**all applicants**, see R-07); super admin |
| Uploaded documents (passports, visas, evidence) | S3 in Sydney, SSE-KMS (local disk in development) | The applicant (own, client-visible, clean only); assigned consultant; document managers; super admin. Downloads are logged in `document_access_logs`. |
| Messages between applicant and staff | `messages` | The applicant and staff on the case; never in emails or audit metadata |
| Internal notes | `internal_notes` | Assigned consultant and super admin only; never in applicant APIs (tested) |
| Appointments and meeting links | `appointments`, encrypted meeting URL | The applicant, assigned consultant, operations staff, super admin |
| Security records | `audit_logs`, `login_attempts` (hashed IP), `rate_limit_events` (keyed hash, 24 h) | Super admin (audit log) |

## 2. Collection controls added in Phase 7 (APP 3 / APP 5 relevance)

- **No CAPTCHA and no third-party bot service** (owner decision 2026-12-05). Bot protection uses a hidden honeypot field and the time the form was shown. Both stay on our servers and nothing is sent to another organisation.
- **Rate limiting** stores no raw IP addresses or email addresses. It stores an HMAC under a server secret, kept for 24 hours and then deleted automatically.
- **Content-Security-Policy** blocks scripts from any other origin, so no analytics or third-party script can run on applicant pages without a code change.
- API responses are marked `no-store` and are not cached by browsers or intermediaries.

## 3. Where data goes outside the application (APP 8 relevance)

Unchanged by Phase 7; see docs/10 §3a and §10. Summary for the reviewers:

- **Sydney (`ap-southeast-2`):** EC2, RDS with backups, S3 with versions, KMS, SES, GuardDuty malware scanning, CloudWatch Logs and CloudTrail. There are no cross-Region copies.
- **Global:** CloudFront edge locations carry requests and responses in transit and cache only public static assets.
- **Not active:** Google Calendar and Meet (US processing). The links are mock until a Google Workspace decision is made; live OAuth with real data is barred by ODR-006.
- **Engineering only:** GitHub holds code, never applicant data.

## 4. Retention and deletion (ADR-012, open)

- Automated deletion is disabled in code (`automated_deletion_enabled: Literal[False]`).
- Operational tables (`background_jobs`, `notifications`) have no retention limit yet. Only `rate_limit_events` is pruned (24 h).
- Backups: RDS point-in-time restore for 7 days. S3 non-current versions are kept for 30 days. Restore was rehearsed locally (`restore-drill-local.md`).

## 5. Questions for the reviewers (decisions the engineering team cannot make)

1. Is giving operations staff and document managers access to all applicants acceptable for this practice, or must access follow assignment (R-07)?
2. Does the collection notice (APP 5) need to mention the honeypot or rate-limit records? They are security records about form submissions, not used for any other purpose.
3. Retention periods for enquiries that never become clients, closed cases, documents, messages, audit logs and backups (ADR-012, LBV-13).
4. Are the CloudFront transit and any future Google Meet processing adequately covered by the privacy policy and APP 8 disclosures (LBV-09/12)?
5. Should applicant MFA be required (R-09)?
6. Is a breach-response plan (NDB scheme) in place, with contacts for docs/13 §7 (LBV-14)?
