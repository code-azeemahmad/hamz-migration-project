# Production Security Gap Register (WP14A)

**Date:** 2026-12-04
**Status:** `PROPOSED`. Assessment only; no fixes applied.
**WP14C independent review (2026-12-06):** `WP14C_INDEPENDENT_REVIEW.md`. SEC-01 and SEC-02 PASS WITH CONDITIONS, SEC-03 PASS, SEC-04 PASS WITH CONDITIONS, **SEC-05 FAIL**, new **SEC-41 (High)**. Gate: NOT READY.
**WP14D/WP14E (2026-12-06, branch `fix/wp14d-env-and-keys`):** `WP14E_INDEPENDENT_REREVIEW.md`. Verdict READY WITH CONDITIONS; all conditions addressed with tests (344 passed on `hamz_test`). SEC-41, SEC-04 and SEC-05 are resolved pending **owner acceptance**.
**Phase 7 update (2026-12-05):** statuses below updated after the Phase 7 hardening work (local, $0). New items SEC-30 to SEC-40. Evidence: `docs/evidence/phase7/`. Residual risks for owner acceptance: `docs/evidence/phase7/risk-register.md`.
**Scope:** Gaps between the current local implementation (`ee29f68` + uncommitted WP13C) and a production AWS deployment handling sensitive applicant data.
**Not legal advice.** Items touching the Australian Privacy Principles, OMARA Code or retention law are flagged for qualified legal review; nothing here asserts legal compliance.

**Severity scale**
- **Critical:** exploitable now or certain to cause a breach in production; must fix before any deployment with real data.
- **High:** must fix before staging handles realistic flows or before production.
- **Medium:** fix before production launch.
- **Low:** hardening or hygiene.

**Gate column**
- **G-STG:** fix before AWS staging deployment.
- **G-PROD:** fix before production / real PII.
- **G-LEGAL:** blocked on legal/owner decision.

---

## 1. Summary

| # | Area | Severity | Gate | Status |
|---|---|---|---|---|
| SEC-01 | Auth tokens in background-job payloads | **High** | G-STG | Remediated locally (WP14B); KMS pending WP-AWS-01 |
| SEC-02 | Hard-coded localhost / wrong-path auth links | **High** | G-STG | Remediated locally (WP14B) |
| SEC-03 | Open redirect after login | **High** | G-STG | Remediated locally (WP14B) |
| SEC-04 | Document encryption at rest | **High** | G-STG | WP14E 2026-12-06: PASS (KMS key ARN required in production; WP14D). WP14C 2026-12-06: PASS WITH CONDITIONS (S3 SSE-KMS key-pinned; KMS-ARN validation and GuardDuty validation-object check open). Previously: Open (DEF-WP11-03) |
| SEC-05 | Encryption-key management | **High** | G-STG | Resolved pending owner acceptance: WP14D key ring + rotation script, WP14E PASS WITH CONDITIONS, conditions closed. Was: Open. WP14C 2026-12-06: **FAIL** (single static Fernet key, no rotation, no startup validation) |
| SEC-06 | Server-side route protection (portal/admin pages) | Medium | G-PROD | Optimistic gate added (WP14B); production UI pending |
| SEC-07 | Content Security Policy & HSTS | Medium | G-PROD | Remediated locally (Phase 7, HM-036): nonce CSP + header hardening; HSTS at Caddy |
| SEC-08 | API rate limiting beyond login | Medium | G-PROD | Layer 2 implemented (Phase 7, HM-031); WAF layer 1 pending provisioning |
| SEC-09 | Session & cookie hardening | Low–Medium | G-PROD | Verified (Phase 7); idle timeout / `__Host-` owner decision (R-08) |
| SEC-10 | CSRF | Low | G-PROD | Verified by automated route coverage (Phase 7); prod CORS origins enforced |
| SEC-11 | Authorisation & applicant/consultant isolation | Medium | G-PROD | Matrix suite added (Phase 7, HM-035); SEC-30/31 fixed; SEC-33 open (owner) |
| SEC-12 | Audit logging integrity & retention | Medium | G-PROD | Partially implemented |
| SEC-13 | Backup & recovery | **High** | G-PROD | Local restore + rollback drills PASS (Phase 7); AWS drills pending ODR-007 |
| SEC-14 | Malware scanning in production | **High** | G-STG | Implemented locally (ODR-008: GuardDuty S3, async); not deployed |
| SEC-15 | Secrets management | **High** | G-STG | Not started (AWS) |
| SEC-16 | Database privileges & migrations | Medium | G-STG | Partially implemented |
| SEC-17 | Data retention & deletion | Medium | G-LEGAL | Blocked (ADR-012) |
| SEC-18 | Privacy & cross-border data flows | **High** | G-LEGAL | Blocked (LBV-09–14) |
| SEC-19 | Webhook authenticity & replay | Medium | G-PROD | Not implemented |
| SEC-20 | API documentation exposure | Low | G-STG | Remediated locally (WP14B) |
| SEC-21 | Logging & telemetry hygiene | Medium | G-PROD | Partially implemented |
| SEC-22 | Container & supply-chain hardening | Medium | G-STG | Images patched and slimmed (Phase 7); Action SHA pinning open (SEC-38) |
| SEC-23 | Threat detection & posture monitoring | Medium | G-PROD | Depends on AWS plan |
| SEC-24 | Applicants could call staff `/admin/*` and `/consultant/*` endpoints | **Critical** | G-STG | Found and remediated locally (WP15) |
| SEC-25 | Internal case status and staff IDs leaked in client-visible case events | **High** | G-STG | Found and remediated locally (WP15) |
| SEC-26 | Consultant assignment not enforced on document requests and staff appointment views | **High** | G-STG | Found and remediated locally (WP15) |
| SEC-27 | `GET /admin/documents/requests` unreachable (route shadowed) | Low | G-STG | Fixed (WP15) |
| SEC-28 | Booking linked another applicant's case or enquiry (IDOR) | **High** | G-STG | Found and remediated locally (HM-032) |
| SEC-29 | Idempotency-key replay returned another applicant's appointment | **High** | G-STG | Found and remediated locally (HM-032) |
| SEC-30 | Consultants could list, create and update tasks on unassigned cases | **High** | G-STG | Found and remediated locally (Phase 7) |
| SEC-31 | Availability rules/blackouts never persisted; foreign delete answered 204 | Medium | G-PROD | Found and remediated locally (Phase 7) |
| SEC-32 | MFA challenge verification had no attempt limit | **High** | G-STG | Found and remediated locally (Phase 7, HM-031) |
| SEC-33 | Operations staff and document managers can read all applicants (docs/06 says assigned/authorised) | Medium | G-PROD | Open: owner decision (R-07) |
| SEC-34 | Upload filenames: non-ASCII download 500; RTL/control characters stored | Medium | G-PROD | Found and remediated locally (Phase 7) |
| SEC-35 | Logical restore into a pre-configured database drops append-only REVOKEs | Medium | G-PROD | Found by drill; procedure fixed (Phase 7) |
| SEC-36 | Unkeyed SHA-256 IP hashes in `login_attempts`/`audit_logs` | Low | G-PROD | Open (R-12) |
| SEC-37 | Vulnerable `cryptography` 45 and base-image packages | **High** | G-STG | Remediated (Phase 7) |
| SEC-38 | GitHub Actions on mutable tags (incl. `trivy-action@master`) | Medium | G-STG | Remediated on branch `feat/aws-ghcr-cicd` (2026-12-06): all actions pinned to commit SHAs. Previously: Open (R-11) |
| SEC-39 | Caddy container runs as root (capabilities dropped) | Low | G-PROD | Open (R-13) |
| SEC-40 | Prod settings accepted loopback/HTTP origins; BFF trusted localhost in prod builds | Low | G-PROD | Remediated locally (Phase 7) |
| SEC-41 | Production safety checks off when `ENVIRONMENT` is unset (defaults to `local`) | **High** | G-STG | Resolved pending owner acceptance: WP14D image default + WP14E PASS. Was: Open (WP14C NEW-01). Deploy-time guard added in `deploy/deploy.sh`; app-level fail-closed fix pending (proposed WP14D) |
| SEC-42 | Staff MFA bypass: a password-only session could enrol a new authenticator and get an MFA-verified session | **High** | G-PROD | Fixed 2026-12-06 (HM-039, `feat/staff-bootstrap`): enrolment from a password-only session is allowed only while the account has no authenticator; otherwise 403 `MFA_REQUIRED` and an `MFA_ENROLLMENT_DENIED` audit record. Regression test `test_hm039_staff_bootstrap.py`. No staff accounts existed in production, so it was not exploitable there. Pending owner acceptance |

---

## 2. Detailed register

### SEC-01: Authentication tokens exposed in background-job payloads (**High**)
- **Evidence:** `auth_tokens.py:68,122` builds verification/reset URLs containing the **raw** token and passes them as `template_context` to `NotificationService.enqueue_email_notification`, which stores the context **twice** (`template_context` and `context`) in `background_jobs.payload_json` (`notification_service.py:87-96`). Payloads are never purged after `SENT`. `LocalFilesystemEmailProvider` also writes the rendered emails (with links) to `backend/storage/emails/` (1,440 files present locally; gitignored).
- **Risk:** Anyone with DB read access (DBA, compromised read replica, backup/snapshot, SQL injection elsewhere, support export) can take over accounts within the 30-minute TTL. Tokens are correctly hashed in `auth_tokens`, so the job payload defeats that design.
- **Recommendation:**
  1. Remove the duplicate `context` key.
  2. Encrypt sensitive template fields with application-level envelope encryption (`KmsEncryptor`, SEC-05) or store only a `token_ref` and have the worker request a fresh short-lived link at send time.
  3. Redact or delete `payload_json` sensitive fields on `SENT`/`DEAD_LETTER`, and add a retention purge for `background_jobs`.
  4. Never write token-bearing emails to disk outside `local` mode.
  5. Add a regression test asserting no raw token appears in `background_jobs`.

### SEC-02: Hard-coded, incorrect auth link URLs (**High**)
- **Evidence:** `http://localhost:3000/auth/verify?token=` and `/auth/reset-password?token=`. Frontend routes are `/verify-email` and `/reset-password`. Template defaults also fall back to `http://localhost:3000/...`. `validate_email_url` permits `http`.
- **Risk:** Broken registration and password reset in any deployed environment. If a default ever leaks into production, links point to a host the applicant's machine resolves locally.
- **Recommendation:** add a `public_base_url` setting validated as `https://` in staging/production (same pattern as `cookie_secure`); build all links from it; require `https` in `validate_email_url` outside local/test; add tests for route parity.

### SEC-03: Open redirect after login (**High**)
- **Evidence:** `login-form.tsx:15,29,61`: `router.push(searchParams.get("redirect"))` with no validation.
- **Risk:** Phishing: `https://hamz…/login?redirect=https://evil.example` sends a freshly authenticated user to an attacker page (credential re-prompt, fake "upload your passport").
- **Recommendation:** allow only same-origin relative paths (`/` prefix, not `//`, no `\`, no scheme), optionally an allow-list of prefixes (`/portal`, `/admin`); add unit tests.

### SEC-04: Document encryption at rest (**High**)
- **Evidence:** DEF-WP11-03: local vault stores plaintext files (POSIX 0600/0700 only). No `S3StorageProvider`.
- **Recommendation (AWS):** S3 bucket per environment with Block Public Access, **SSE-KMS with a customer-managed key and S3 Bucket Keys** (reduces KMS request cost), versioning, `aws:SecureTransport` deny, deny non-KMS PUTs, access only via the API task role (no browser direct access except short-lived presigned URLs if adopted), S3 gateway endpoint, server access logging or CloudTrail data events for the document prefix (cost decision). Consider Object Lock only after ADR-012 is resolved.

### SEC-05: Encryption-key management (**High**)
- **Evidence:** `LocalFernetEncryptor` uses a single static key from settings for MFA secrets and meeting URLs. No key versioning, no `MultiFernet`, no rotation path. A `kms_key_id` column exists on an appointments model (schema anticipates KMS). The default dev key is rejected outside local/test (good).
- **Recommendation:** implement `KmsEnvelopeEncryptor` (AWS KMS `GenerateDataKey`, AES-GCM locally, store `key_id`/ciphertext-blob with each value); one CMK per environment per purpose (data-at-rest vs application field encryption); key policies restricted to task roles; automatic annual rotation; a re-encryption migration for existing local values (synthetic only). Google OAuth refresh tokens must use this (ODR-002 requirement).

### SEC-06: Server-side protection of applicant & admin routes (Medium)
- **Evidence:** No `middleware.ts`/`proxy.ts`; `/portal` and `/admin` render client prototypes. Data APIs are protected server-side (FastAPI RBAC + BFF), so **data** is not exposed, but the admin UI shell and any embedded mock data are publicly served.
- **Recommendation:** Next.js middleware/proxy session check (redirect unauthenticated users; role check for `/admin`), server components fetching via BFF, and removal of mock data from production bundles. FastAPI remains the authoritative enforcement point.

### SEC-07: Content Security Policy & security headers (Medium)
- **Evidence:** `next.config.ts` sets `nosniff`, `Referrer-Policy`, `X-Frame-Options: SAMEORIGIN`, `Permissions-Policy`. **No CSP, no HSTS.** FastAPI sets no headers (fine if never exposed publicly).
- **Recommendation:** nonce-based CSP (`default-src 'self'`; `frame-ancestors 'none'`; `object-src 'none'`; `base-uri 'self'`; `form-action 'self'`; allow-list CAPTCHA provider when chosen); HSTS (`max-age=31536000; includeSubDomains`, preload only after owner decision) via CloudFront response-headers policy; `Cross-Origin-Opener-Policy: same-origin`.

### SEC-08: API rate limiting (Medium)
- **Evidence:** DB-backed lockout and IP throttling for **login only** (`login_guard.py`). No limits on registration, password-reset requests (email-bombing / SES cost / reputation), public enquiries, slot search, MFA verification (to verify), document upload.
- **Recommendation:** two layers. (1) AWS WAF rate-based rules per IP on `/api/auth/*`, `/api/public/*`. (2) Application limiter keyed by IP hash + account/email (PostgreSQL-backed initially; Redis/ElastiCache only if justified). CAPTCHA decision for public forms (provider choice affects APP 8).
- **WP16 update (2026-12-04):** the unauthenticated surface now also includes `POST /public/assessments` (live Smart Assessment). Only the 10-minute duplicate rule and BFF Origin checks limit abuse; rate limiting and bot protection remain required before any public launch.
- **ODR-008 update (2026-12-04):** layer (1) becomes the WAF included in the CloudFront flat-rate plan. Rate-based rules on `/api/auth/*` and `/api/public/*` are configured with the plan subscription (console step, not Terraform) and are still **to be configured and tested**. Client-IP integrity is fixed at the origin: Caddy trusts `X-Forwarded-For` only from CloudFront ranges and replaces it with the verified client IP before the BFF and API see it. Layer (2), the application limiter, remains open.

### SEC-09: Session & cookie security (Low–Medium)
- **Evidence:** Opaque session token, hashed, rotation with replay detection, `HttpOnly`, `Secure` enforced outside local/test, `SameSite=lax` default, 24h TTL, revoke-all, sessions revoked on password reset.
- **Gaps:** no idle timeout distinct from absolute TTL; no `__Host-` cookie prefix; consider `SameSite=strict` for staff; 24h absolute lifetime for staff with MFA should be an owner/security decision.

### SEC-10: CSRF (Low)
- **Evidence:** `require_csrf` dependency, `X-CSRF-Token` header, in-memory token in browser, bootstrap route, concurrency hardening (WP9.5B/C).
- **Action:** Phase 7 automated check that **every** state-changing route (FastAPI + BFF) enforces CSRF; confirm CORS allow-list is production domains only.

### SEC-11: Authorisation & data isolation (Medium)
- **Evidence:** `assert_applicant_access`, `require_permission`, consultant assignment scoping (DEF-WP11-01, DEF-WP12-01/02 fixed), internal notes separated from client-visible status.
- **Gap:** no systematic, matrix-driven negative test covering every endpoint × role × ownership state (`docs/06`). Admin "sweep" endpoint executes worker jobs inside an API request.
- **Recommendation:** generate a permission-matrix test suite in Phase 7; disable or restrict the sweep endpoint in production.

### SEC-12: Audit logging (Medium)
- **Evidence:** `audit_logs` append-only via `REVOKE UPDATE, DELETE` from `hamz_app`; `document_access_logs` and `consent_records` likewise; metadata redaction; fail-closed.
- **Gaps:** the migration-owner role can still alter or delete rows; no tamper-evident export; no retention policy; no alerting on security events.
- **Recommendation:** ship audit events to CloudWatch Logs (and optionally S3 with Object Lock, decision tied to ADR-012); CloudTrail for AWS-level actions; alarms on auth anomalies.

### SEC-13: Backup & recovery (**High**)
- **Evidence:** No infrastructure; ADR-013 (RPO 1h / RTO 4h) `PROPOSED`; HM-019 `BACKLOG`.
- **Correction (2026-12-05):** ADR-013 has been **APPROVED** since ODR-006 (2026-12-04); the line above is the original WP14A wording.
- **Phase 7 update (2026-12-05):** local drills automated and passing: `deploy/drills/backup_restore_drill.py` (dump, loss, restore, row counts, grants, document checksums, API smoke; recovery 7 s) and `deploy/drills/rollback_drill.py` (N-1/N images, forward migration, app rollback on the new schema, downgrade/re-upgrade on a copy). The first restore run found SEC-35. AWS drills (RDS PITR, S3 version restore, host rebuild, deploy rollback) remain open until provisioning is approved.
- **Recommendation:** RDS automated backups + PITR (retention 7–35 days, decision), Multi-AZ for production (cost decision), S3 versioning + lifecycle on non-current versions, AWS Backup plan only if unified vaulting required, **quarterly restore drill** with evidence. All backups stay in `ap-southeast-2` (cross-Region copies are not possible under the project's SCPs, so a DR-region strategy is unavailable; record the risk acceptance).
- **ODR-008 update (2026-12-04):** Single-AZ RDS is accepted (owner, cost). The Terraform plan includes:
  - 7-day automated backups with PITR, deletion protection and a final snapshot;
  - S3 versioning with a 30-day non-current window;
  - weekly DLM host snapshots.

  Restore drills are written up in `docs/13` §0.2 and remain **open until first executed**.

### SEC-14: Malware scanning (**High**)
- **Evidence:** default `scanner_mode = local_signature` (heuristics + EICAR); `ClamAVScannerProvider` fails closed; `clamav_with_fallback` mode exists.
- **Recommendation:** production must use a real engine with updated signatures and **must not fall back** to heuristics silently. Options:
  - (A) ClamAV `clamd` as an internal Fargate service (≈2–3 GB memory; `freshclam` needs outbound internet via NAT).
  - (B) Amazon GuardDuty Malware Protection for S3 (managed; **requires activating advanced AWS features** on this account type; per-GB cost).
  - Owner decision required. Disable `clamav_with_fallback` in production via settings validator.
- **ODR-008 update (2026-12-04): owner chose (B).** Implemented locally and tested offline:
  - `GuardDutyS3Scanner`, the verdict reader and the worker sweep (`docs/09` §2b).
  - Uploads stay `SCANNING`/quarantined until an explicit `NO_THREATS_FOUND`.
  - Threats are moved to `rejected/` and audited. Failures and timeouts become `SCAN_ERROR`.
  - The settings validator now **requires** `scanner_mode=guardduty_s3` outside local/test, so there is no ClamAV fallback.
  - The Terraform plan scopes GuardDuty to `quarantine/` with the IAM role from the AWS docs.

  Remaining: account Paid plan (owner), apply (approval), and an end-to-end check with the EICAR test file in the real bucket.

### SEC-15: Secrets management (**High**)
- **Evidence:** All secrets via environment/`.env`; no AWS integration.
- **Recommendation:** Secrets Manager for DB credentials (RDS-managed master secret + separate app and migration users), session/CSRF signing material, Google OAuth client secret; ECS task-definition `secrets` injection (never in images, never in `NEXT_PUBLIC_*`); rotation for DB credentials; SSM Parameter Store (Standard, $0) for non-secret config.
- **ODR-008 update (2026-12-04):** the lean design uses SSM Parameter Store SecureString (KMS CMK) for all application secrets.
  - `deploy/fetch-params.sh` writes per-service env files (root, mode 600), so web never receives database credentials.
  - Secrets Manager is used only for the RDS-managed master secret (break-glass).
  - App and migration DB users are created outside Terraform, so their passwords are not in state.
  - Terraform state holds the CloudFront origin-verify secret, so the remote state must be encrypted.
  - Automatic rotation is not configured and remains open.

### SEC-16: Database privileges & migrations (Medium)
- **Evidence:** App/migration role split; grants in `0007`/`0008` wrapped in `IF EXISTS (… 'hamz_app')`. **If the app role does not exist when migrations run (likely on a fresh RDS instance), grants and append-only `REVOKE`s are silently skipped**, and no `ALTER DEFAULT PRIVILEGES` covers future tables.
- **Recommendation:** an explicit, idempotent bootstrap step that creates `hamz_app`/migration roles *before* `alembic upgrade`; fail the migration if the role is missing in staging/production; add a post-migration privilege assertion test (`has_table_privilege`). Run migrations as a one-off ECS task in CI/CD, never from app containers. Enforce `rds.force_ssl=1`.

### SEC-17: Data retention & deletion (Medium; **G-LEGAL**)
- **Evidence:** ADR-012 `OPEN`; automated deletion hard-disabled (`Literal[False]`); orphan files (DEF-WP11-06); unbounded retention of `background_jobs`, `notifications`, logs.
- **Recommendation:** technical retention for operational tables (jobs/notifications payloads 30–90 days, proposed) can be decided independently of the legal 7-year record question; applicant-record disposal awaits LBV-13.

### SEC-18: Privacy & cross-border handling (**High**; **G-LEGAL**)
- **Flows:** Google Calendar/Meet (US processing), CloudFront edge PoPs worldwide, GitHub (code only), CAPTCHA provider (undecided), SES (`ap-southeast-2`).
- **Status:** LBV-09 to LBV-14 pending. Real applicant data must not be processed until approved. Region lock (`ap-southeast-2`) is technically enforced by the account's SCPs, which supports but does not prove residency compliance.

### SEC-19: Webhook authenticity & replay (Medium)
- **Evidence:** `webhook_events` with unique `(provider, provider_event_id)` exists; no endpoint.
- **Recommendation:** if Google push channels are adopted: per-channel secret `X-Goog-Channel-Token` verified in constant time, channel-ID allow-list, idempotent insert into `webhook_events`, async processing via the outbox, replay tests (closes the Phase 6 exit criterion). Alternatively record an ADR choosing polling-only sync.

### SEC-20: API documentation exposure (Low)
- `/api/docs`, `/api/openapi.json` always on. Disable outside local/test; FastAPI must not be publicly routable (only the BFF).

### SEC-21: Logging & telemetry hygiene (Medium)
- Worker logs job IDs/template codes (good) but logs provider `error_msg` verbatim; SES errors can include recipient addresses. Add a redaction filter, JSON logs with correlation IDs, CloudWatch retention (30d staging / 90d prod proposed), and no presigned URLs or tokens in logs (`docs/07`).

### SEC-22: Container & supply-chain hardening (Medium)
- Backend image: `python:3.12-slim` (not digest-pinned), non-root `USER app` (good), single stage. **No `.dockerignore`** (context includes `.venv`, `storage/`). No frontend/worker/ClamAV Dockerfiles. CI has Gitleaks, Semgrep and Trivy (good).
- Recommendation: multi-stage builds, digest pinning, `.dockerignore`, read-only root FS, ECR scan-on-push, SBOM, pinned GitHub Action SHAs.

### SEC-23: Threat detection & posture (Medium)
- GuardDuty, Security Hub, Macie and IAM Access Analyzer are **not available** on the current AWS account type without activating advanced features (see discovery report). Without them, detection relies on CloudTrail + CloudWatch alarms. **Owner decision** (advanced features) recommended before production holds passports.

### SEC-24: Staff endpoints reachable by applicants (Critical) — found in WP15
- Applicants legitimately hold `appointment:read`, `appointment:manage`, `document:read` and `case:read` for their own records. Several staff routes checked only those permissions, so an applicant session received **200** from `GET /admin/appointments` (every client's appointments, names and emails), `GET /admin/documents` (every document's metadata), `GET /admin/cases`, `GET /admin/appointments/sync-status`, `GET /consultant/appointments`, and could call `POST /admin/appointments/{id}/override` and `/sync-trigger`.
- **Fix (WP15):** router-level `require_staff_role` dependency on every `/admin/*` and `/consultant/*` router (staff roles only), in addition to the per-route permission and assignment checks. `/admin/staff` checks staff roles explicitly. Regression test `test_applicant_cannot_reach_any_staff_route` covers 12 GET routes and 2 POST routes.
- Note: this was exploitable only in local development; nothing is deployed and no real data exists.

### SEC-25: Internal status leak in client-visible case events (High) — found in WP15
- When staff marked an internal-only status change as client-visible, the event's `to_status` held the internal status name (e.g. `UNDER_PROFESSIONAL_REVIEW`), and applicant case responses also carried `actor_user_id` (staff user IDs).
- **Fix (WP15):** client-visible events record only client-facing statuses; applicant responses use `CaseClientEventResponse`, which omits `actor_user_id` and drops any non-client status value.

### SEC-26: Assignment scope gaps (High) — found in WP15
- Consultants could create and list document requests for applicants not on their assigned cases, and list/override any appointment through `/admin/appointments`.
- **Fix (WP15):** `DocumentService` enforces consultant case assignment on create/list/review of document requests; `is_consultant_scoped()` limits `/admin/appointments` listing and overrides to the consultant's own appointments (super_admin and operations_staff keep full scope).

### SEC-27: Shadowed route (Low)
- `GET /admin/documents/requests` was registered after `GET /admin/documents/{document_id}` and always returned 422. Route order fixed; covered by a test.

### SEC-28: Booking accepted any case or enquiry id (High) — found in HM-032
- `POST /applicant/appointments/book` accepted any `case_id` / `enquiry_id` and linked the new appointment to it, even when it belonged to another applicant. The applicant could then attach their booking to someone else's case, which staff would see on that case.
- **Fix (HM-032):** `AppointmentService._assert_links_owned` loads the case or enquiry and requires `applicant_id` to match the booking applicant; otherwise `404 CASE_NOT_FOUND` / `ENQUIRY_NOT_FOUND` (same answer as an unknown id, so ids cannot be probed) and nothing is booked. Tests: `test_booking_links_own_case_and_refuses_another_applicants_case`, `test_booking_refuses_another_applicants_enquiry`.

### SEC-29: Idempotency keys were global (High) — found in HM-032
- The idempotency lookup searched all appointments by key. An applicant who sent another applicant's key received **that applicant's appointment** in the response, including the decrypted meeting link.
- **Fix (HM-032):** the applicant is resolved first; a key that matches an appointment of a different applicant returns `409 IDEMPOTENCY_KEY_CONFLICT` with no appointment data, both on the pre-check and on the unique-constraint race path. Test: `test_idempotency_key_is_scoped_to_the_applicant`. Keys are random per portal form (`portal-<uuid>`), held in memory only.
- Note: both were exploitable only in local development; nothing is deployed and no real data exists.

---

## 3. Gate summary
- **Before AWS staging (G-STG):** SEC-01, 02, 03, 04, 05, 14, 15, 16, 20, 22, 24, 25, 26, 28, 29.
- **Before production / real PII (G-PROD):** all G-STG items plus SEC-06–13, 19, 21, 23.
- **Legal (G-LEGAL):** SEC-17 and SEC-18 require LBV-09–LBV-14 and ADR-012 decisions.

---

## 4. Phase 7 additions (2026-12-05)

### SEC-30: Consultant task scope (High) — found by the Phase 7 permission matrix
- `CaseService.list_tasks`, `create_task` and `update_task` checked only `task:read`/`task:manage`, so any consultant could list the tasks of a case assigned to someone else, add tasks to it, or edit them (`PATCH /admin/tasks/{id}`). Task create also accepted an `applicant_id` that did not match the case.
- **Fix:** consultant scope check on all three (case assignment, or assignee/creator for case-less tasks); mismatched applicant returns 400 `APPLICANT_CASE_MISMATCH`. Tests: object-level cases in `test_phase7_permission_matrix.py`.

### SEC-31: Availability and blackouts not persisted (Medium) — found by the matrix
- `POST/DELETE /consultant/availability` and `/consultant/blackouts` flushed but never committed: the API answered 201/204 and nothing was saved. A delete of another consultant's id also answered 204.
- **Fix:** commit after create/delete; a missing or foreign id returns 404. Regression test `test_availability_and_blackouts_persist_and_are_owner_scoped`.

### SEC-32: MFA brute force (High)
- `POST /auth/mfa/verify` had no attempt limit: with a stolen password, a 6-digit TOTP could be guessed.
- **Fix (HM-031):** 5 failed attempts per user per 15 minutes, then 429 with `Retry-After`. Test `test_mfa_failures_are_throttled_per_user`.

### SEC-33: Operations staff and document manager scope (Medium, owner decision)
- `assert_applicant_access` lets any `operations_staff` or `document_manager` with `applicant:read` read every applicant. docs/06 §8.2 says these roles see "explicitly assigned" / "assigned/authorised" records, but there is no assignment model for them. Not changed: an owner decision is needed (accept and update docs/06, or build role assignment). Risk R-07.

### SEC-34: Upload filename handling (Medium)
- Names were checked only for `/`, `\`, NUL and `..`. Non-ASCII names made the download header fail (HTTP 500, so applicants could not download e.g. Urdu-named files); right-to-left override and other control/format characters were stored (extension spoofing in staff views); header metacharacters relied on the client's multipart encoding.
- **Fix:** `app/core/filenames.py`: NFC normalisation, control/format characters removed, metacharacters replaced; `Content-Disposition` built per RFC 6266 (ASCII fallback + `filename*`). Tests: `test_phase7_upload_abuse.py`.

### SEC-35: Restore loses append-only privileges (Medium) — found by the restore drill
- `pg_dump` records table ACLs as differences from the built-in default. Restoring into a database already prepared with `init-roles.sql`-style `ALTER DEFAULT PRIVILEGES` creates every table with `UPDATE, DELETE` for `hamz_app`, so the REVOKEs on `audit_logs`, `document_access_logs` and `consent_records` were silently lost.
- **Fix:** restore into a bare database (CONNECT grant only); the drill asserts the privileges after every restore (docs/13 §0.2). RDS point-in-time restore is not affected (whole-cluster restore).

### SEC-36: Unkeyed IP hashes (Low)
- `login_attempts.ip_hash` and audit `ip_hash` are plain SHA-256 of the IP; the IPv4 space can be enumerated, so they are pseudonymous at best. The new `rate_limit_events` uses a keyed HMAC. Recommendation: switch the others to the same keyed HMAC before real data. Risk R-12.

### SEC-37: Dependency and image vulnerabilities (High) — Phase 7 scans
- `cryptography` was pinned `<46` and resolved to 45.0.7 (8 advisories); dev `pytest` and npm dev packages had advisories; the API image carried unpatched OpenSSL/zstd and pip's vendored setuptools SBOM entry; the web image carried npm's bundled `tar` (19 HIGH).
- **Fix:** `cryptography>=50,<51`, `pytest>=9.0.3`, `npm audit fix`; API image applies Debian updates and ships no pip; web image ships no npm/npx/corepack. Results: `docs/evidence/phase7/security-scans.md`.

### SEC-38: Unpinned GitHub Actions (Medium)
- 13 workflow steps use mutable tags, including `aquasecurity/trivy-action@master`; the deploy workflow will hold an AWS OIDC role. Pin to commit SHAs (Dependabot can update them). Risk R-11.

### SEC-39: Caddy runs as root (Low)
- The edge container runs as root with all capabilities dropped except `NET_BIND_SERVICE`, a read-only root filesystem and `no-new-privileges`. Run as non-root with `setcap cap_net_bind_service` on the binary. Risk R-13.

### SEC-40: Origin allow-lists (Low)
- Production settings accepted loopback and plain-HTTP origins in `ALLOWED_ORIGINS`; the BFF always trusted `http://localhost:3000` and `http://127.0.0.1:3000`, even in production builds.
- **Fix:** deployed settings require `https://` non-loopback origins (new `/hamz/prod/api/ALLOWED_ORIGINS` parameter, docs/13 §0.1); the BFF trusts loopback only outside production builds.

### SEC-41: Production safety checks depend on an unset-by-default `ENVIRONMENT` (**High**, WP14C 2026-12-06)
- **Finding:** `backend/app/core/config.py` defaults `environment` to `local`. The production validators only run for staging and production. They enforce:
  - an https `PUBLIC_BASE_URL`;
  - a non-default Fernet key;
  - `cookie_secure`;
  - S3 + KMS storage;
  - SES;
  - docs off and sweep endpoints off;
  - rate limits on.

  A missing parameter therefore starts production with local defaults, including the public dev Fernet key.
- **Done (2026-12-06, branch `feat/aws-ghcr-cicd`):**
  - `deploy/deploy.sh` refuses to deploy unless `/etc/hamz/api.env` contains `ENVIRONMENT=production`;
  - runbook §0.1 lists every required parameter.
- **Open (proposed WP14D):**
  - set `ENVIRONMENT=production` in the runtime image, or make it required outside the test harness;
  - add a test that the production configuration is a deployed environment.

### SEC-42: Staff MFA could be replaced with only the password (**High**, found 2026-12-06 during HM-039)
**Finding.** `POST /auth/mfa/enroll` and `/auth/mfa/confirm` accept a session that has passed only the password step (`require_csrf` allows pending MFA). Confirming deactivated the existing authenticator and rotated the session to `mfa_verified=True`. So anyone with a staff password could replace the authenticator and reach the staff console without the second factor.
**Fix.** `AuthService._guard_mfa_enrollment`: a password-only session may enrol only while the account has no active TOTP method (first sign-in). Otherwise the request gets 403 `MFA_REQUIRED` and an `MFA_ENROLLMENT_DENIED` audit record. The login response now has `mfa_enrollment_required`, so the client knows when to offer first-time enrolment.
**Evidence.** `backend/tests/test_hm039_staff_bootstrap.py::test_first_sign_in_enrols_mfa_and_password_alone_cannot_replace_it`; full backend suite 348 passed on `hamz_test`.
**Exposure.** Production had no staff accounts before this fix was deployed, so there was nothing to exploit.
