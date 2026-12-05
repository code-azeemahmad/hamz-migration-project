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
- Argon2id password hashing (`argon2-cffi`: `time_cost=3`, `memory_cost=65536`, `parallelism=4`, `hash_len=32`, `salt_len=16`; min 12 chars with upper/lower/digit/special).
- Short-lived opaque server-side sessions (`sessions` table storing SHA-256 hashes only; rotation with `replaced_by_session_id` + replay chain revocation).
- HttpOnly, Secure (outside local HTTP), SameSite=Lax cookies via Next.js same-origin BFF (`ADR-011`).
- Session-bound CSRF protection (`csrf_token_hash` in `sessions`; Next.js BFF forwards `X-CSRF-Token` header to FastAPI on state-changing requests, validated in constant time — CORS is never treated as CSRF protection).
- Single-use `auth_tokens` for email verification & password reset (non-enumerating reset requests; invalidates outstanding reset tokens & active sessions on reset).
- TOTP MFA (`pyotp`, 6-digit / 30s, `valid_window=1`, time-step replay check) + 8 single-use hashed recovery codes + reauthentication required for removal; mandatory for staff/admin, configurable for applicants. Local Fernet encryption (`LOCAL_ENCRYPTION_KEY`) is **not** equivalent to production AWS KMS (`ap-southeast-2`).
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
| CSRF | Session-bound CSRF token, Origin validation, dual-hash bootstrap grace window |
| Command injection | Avoid shell execution; validate arguments |
| SSRF | Strict outbound destination controls |
| Path traversal | Server-generated UUID object keys, sanitized filenames, partitioned vault directories |
| Request smuggling | Consistent proxy/HTTP configuration |
| Mass assignment | Explicit Pydantic input schemas |
| Unsafe deserialisation | Strict validation |
| Malicious uploads | Multi-stage upload lifecycle: quarantine partition, magic byte verification, MIME spoofing checks, EICAR detection, fail-closed ClamAV scanner provider, clean promotion to AVAILABLE |
| Unauthorized downloads | Authenticated streaming endpoints, IDOR ownership check (`assert_applicant_access`), consultant assignment boundaries, append-only tamper-evident `document_access_logs` |
| Double booking race conditions | PostgreSQL GiST exclusion constraint `ex_appointments_no_buffered_overlap`, `SELECT ... FOR UPDATE` row locks, idempotency key deduplication |
| Stale calendar desynchronization | Fail-closed availability checks if calendar sync exceeds 15-minute staleness threshold |
| Meeting URL tampering/exposure | Encrypted storage via `LocalFernetEncryptor`, HTTPS-only format validation, access limited to assigned parties and staff |
| Late cancellation abuse | Strict backend 24-hour notice cutoff on self-service cancellation and reschedule requests |
| Calendar data leakage | Data minimization on external provider events: zero visa subclass, case ID, passport, or PII exposed in calendar titles or descriptions |

Use CSP, HSTS, X-Content-Type-Options: nosniff, Referrer-Policy, Cache-Control: no-store on sensitive streams, and appropriate frame restrictions.

**Implemented (Phase 7, `HM-036`, 2026-12-05):**
- `frontend/proxy.ts` sets a per-request nonce CSP on every page: `default-src 'self'`; `script-src 'self' 'nonce-…' 'strict-dynamic'` (`'unsafe-eval'` only in development); `style-src 'self' 'unsafe-inline'` (React and `next/image` style attributes; script injection stays blocked); `img-src 'self' blob: data:`; `connect-src 'self'`; `object-src 'none'`; `base-uri 'self'`; `form-action 'self'`; `frame-ancestors 'none'`; `frame-src 'none'`. Pages render dynamically so Next.js can apply the nonce. Adding any third-party script, font or frame needs a CSP change and review.
- `next.config.ts`: `X-Frame-Options: DENY`, `Cross-Origin-Opener-Policy` and `Cross-Origin-Resource-Policy: same-origin`, `X-Permitted-Cross-Domain-Policies: none`, tighter `Permissions-Policy`. HSTS is set by Caddy.
- FastAPI adds `Cache-Control: no-store` and `nosniff` to every API response.
- Playwright (`e2e/security-headers.spec.ts`) fails on any CSP violation on public, portal and staff pages.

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

**Implemented (Phase 7, `HM-031`, 2026-12-05).** Values are in `backend/app/security/rate_limit.py` (`RULES`) and can be tuned without a schema change:

| Bucket | Limit |
|---|---|
| Public enquiry + assessment | 10/h per IP, 5/h per email |
| Registration | 10/h per IP, 3/h per email |
| Password-reset request | 10/h per IP, 3/h per email |
| Email-verification and reset-confirm tokens | 20/h per IP |
| Failed MFA challenge | 5 per 15 min per user |
| Message send | 30 per 10 min per user |
| Document upload (new and version) | 30/h per user |
| Booking | 20/h per user |
| Applicant enquiry | 10/h per user |
| Login | unchanged: `login_guard.py` (per-IP failures + 5/15 min account lockout) |

- Storage: PostgreSQL `rate_limit_events` (migration `0013`), sliding window. Subjects are stored as HMAC-SHA256 under a server-derived key, never as raw IP or email; rows older than 24 h are pruned by the worker. `hamz_app` may SELECT/INSERT/DELETE only.
- Response: `429 RATE_LIMITED` with `Retry-After` (forwarded by the BFF).
- Client IP: `request.client.host`, i.e. the CloudFront-verified address (Caddy replaces `X-Forwarded-For`, uvicorn trusts only the Compose network).
- **No CAPTCHA** (owner decision 2026-12-05, APP 8): public forms carry a hidden honeypot field (`website`) and the time the form was shown (`form_started_at`); a filled honeypot or a submission faster than `BOT_MIN_FORM_FILL_SECONDS` (default 3) gets a decoy `201` and nothing is stored. These are weak signals; the limits and the CloudFront WAF rate rules (layer 1, configured at provisioning) are the real controls.
- `RATE_LIMIT_ENABLED` can be turned off only in local/test (load tests, E2E); deployed settings refuse it.

### 6a. Account Lockout & MFA Enrollment Policy (`0008`)
- Track `failed_login_count` and `locked_until` on `users` alongside `login_attempts`.
- Apply **temporary timed lockout** (e.g., 5 consecutive failed attempts → 15-minute `locked_until` cooldown) rather than permanent auto-disable, mitigating lockout denial-of-service attacks.
- Reset `failed_login_count = 0` and `locked_until = NULL` upon successful authentication or completed password reset.
- MFA enrollment timestamp is tracked via `user_mfa_methods.created_at` (for active methods) rather than duplicating an `mfa_enrolled_at` column on `users`.

### 6b. Authentication Endpoints & Session Protection (`WP9.4`)
- **Transport & Cookies:** The backend sets the `hamz_session` cookie (`HttpOnly`, `SameSite=Lax`, `Secure` in production, `Path=/`, `Max-Age=43200` [12h]).
- **CSRF Defense:** State-changing requests (`POST`, `PUT`, `PATCH`, `DELETE`) require the `X-CSRF-Token` header. The backend validates the token in constant time against `session_records.csrf_token_hash`. Origin checking verifies the `Origin` header matches `ALLOWED_ORIGINS`.
- **Anti-Enumeration:** Login and password reset endpoints return identical generic error messages for invalid credentials, unverified accounts, or non-existent emails.
- **Account Lockout:** Failed logins increment `failed_login_count`. 5 consecutive failed attempts trigger a 15-minute lockout (`locked_until`).
- **Staff Mandatory MFA:** Non-applicant roles (`super_admin`, `consultant`, `operations_staff`, `document_manager`) cannot access protected resources or `/api/v1/auth/me` without completing MFA (`mfa_verified=True` on the session record).
- **Session Lifecycle & Invalidation:** Logout revokes the current session and clears the cookie. Password change rotates the active session and revokes all other sessions. Password reset clears any lockout.

### 6c. Next.js Same-Origin BFF Security Controls (`WP9.5`)
- **No Token Exposure:** Raw session tokens (`hamz_session`) reside strictly in HttpOnly cookies and are forwarded server-to-server. They are never returned in JSON bodies or exposed to JavaScript.
- **CSRF Token Binding:** CSRF tokens are issued in memory and echoed in `X-CSRF-Token`. Next.js validates request `Origin` before proxying state-changing requests, and FastAPI validates the hash in constant time.
- **Cache Invalidation:** All authenticated BFF endpoints send `Cache-Control: no-store, no-cache, must-revalidate` and `Pragma: no-cache` to eliminate intermediate caching.
- **Fail-Safe Network Handling:** Next.js proxies catch network exceptions gracefully, returning standard 503 `BACKEND_UNAVAILABLE` errors without leaking node stack traces or internal host topologies.

### 6d. CSRF Token Lifecycle & Browser-Reload Recovery (`WP9.5B`)
- **Storage Boundaries:** The raw session token is stored exclusively in the browser's HttpOnly cookie (`hamz_session`) and never returned in response JSON or stored in Web Storage (`localStorage` / `sessionStorage`). The raw CSRF token is kept in-memory in browser JavaScript (`inMemoryCsrfToken`) and never written to Web Storage. In PostgreSQL (`sessions` table), `refresh_token_hash` stores a single 64-character SHA-256 hex digest. The `csrf_token_hash` column (`VARCHAR(128)`) stores either a single 64-character SHA-256 hex digest (on initial session creation) or two concatenated 64-character SHA-256 hex digests (exactly 128 characters total: one current primary digest and one previous grace digest).
- **Browser-Reload Recovery:** When a browser tab is reloaded, in-memory JavaScript state is reset. The application automatically recovers a fresh, valid CSRF token by issuing `POST /api/auth/csrf-bootstrap` to the BFF, which proxies to `POST /api/v1/auth/csrf-bootstrap`.
- **Bootstrap Security Guarantees:**
  1. Authenticates via the existing HttpOnly `hamz_session` cookie; unauthenticated or expired sessions are rejected with `401 Unauthorized`.
  2. Enforces mandatory `Origin` matching configured site URLs; missing or untrusted origins are rejected with `403 Forbidden` (`ORIGIN_REQUIRED` / `ORIGIN_FORBIDDEN`).
  3. Rejects cross-site fetch metadata (`Sec-Fetch-Site: cross-site`) with `403 Forbidden` (`CROSS_SITE_FORBIDDEN`).
  4. Does not require `X-CSRF-Token` (bootstrap exception), but immediately generates a new cryptographically secure opaque token and updates `sessions.csrf_token_hash` in PostgreSQL.
  5. Never returns the session token in JSON; returns `Cache-Control: no-store`.
  6. All protected state-changing endpoints (`/logout`, `/refresh`, `/mfa/*`, `/password/*`) continue to strictly require valid session-bound `X-CSRF-Token` headers.

### 6e. Concurrency Hardening & Dual-Token Sliding Window (`WP9.5C`)
- **Concurrency Defect Analysis:** Rotating a single scalar hash on every bootstrap request causes concurrent or multi-tab requests to overwrite PostgreSQL state, leaving peers with invalidated tokens that fail with `403 CSRF_INVALID`.
- **Dual-Hash Sliding Window (`VARCHAR(128)`):**
  1. **Structure:** `sessions.csrf_token_hash` holds exactly one current SHA-256 hex digest (64 hex characters) and one previous SHA-256 hex digest (64 hex characters), stored contiguously as `current_hash (64) + previous_hash (64) = 128 chars`. Zero database migration or schema alteration was required because the column was already defined as `VARCHAR(128)`.
  2. **Row-Level Concurrency Serialization:** `SessionService.rotate_csrf_token()` executes `SELECT ... FOR UPDATE` on the session row before reading or writing. This serializes concurrent bootstrap calls across FastAPI workers/threads and guarantees atomic rotation without dirty reads or lost updates.
  3. **Verification Logic:** `constant_time_compare_token_hash()` parses the 128-character stored string into `current_hash = stored[:64]` and `previous_hash = stored[64:]`. Both comparisons execute unconditionally using constant-time `hmac.compare_digest` combined via bitwise OR (`match_curr | match_prev`) to ensure no short-circuit evaluation or timing side-channel leakage.
  4. **Two-Token Sliding Window Limitation:** The window is strictly limited to two tokens: the active primary token and the immediate predecessor grace token. If two or more rotations occur in succession (e.g. three tabs opening), the token from the earliest rotation is evicted from the sliding window and rejected with `403 CSRF_INVALID`.
  5. **Invalid / Evicted Token Rejection:** Any token that does not match either the primary or previous hash—including expired, revoked, malformed, or evicted tokens—is strictly rejected with `403 CSRF_INVALID`.
- **Client-Side In-Flight Request Deduplication:**
  1. `bffClient.bootstrapCsrf()` caches its pending `inFlightBootstrap` Promise so multiple React components mounting concurrently within a single tab share a single network round-trip.
  2. **Monotonic Arrival Timestamp Protection:** `setCsrfToken(token, timestamp)` records `lastCsrfTimestamp`. Out-of-order delayed network responses from earlier requests are rejected if their issue timestamp is less than `lastCsrfTimestamp`, preventing in-memory token regression.
- **BFF Operations with Automatic Recovery:**
  1. `bffClient.logout()` and `bffClient.refreshSession()` are the two operations that implement automatic single-retry self-healing: if either operation encounters a `403 CSRF_INVALID` (e.g. because the tab's token was evicted past the 2-token sliding window by peer tabs), it automatically calls `bootstrapCsrf()` and retries the operation once before reporting any error.
  2. Other protected operations (e.g., `changePassword`, `mfaEnroll`, `mfaConfirm`, `mfaRemove`, `revokeAllSessions`) use the active in-memory token initialized on mount via `AuthProvider` / `bootstrapCsrf()`.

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

### 9a. Security Audit Service & Failure Policy (`WP9.3`)
- `AuditService` (`backend/app/security/audit.py`) persists append-only events to `audit_logs` (`action`, `resource_type`, `resource_id`, `outcome`, `actor_user_id`, `actor_role`, `correlation_id`, `ip_hash`, `metadata_json`).
- **Sanitization:** `sanitize_audit_metadata()` redacts passwords, session/CSRF/reset/verification tokens, MFA secrets, recovery codes, encryption keys, presigned URLs, and passport fields before persistence.
- **Transactional & Failure Policy:** Supports `commit=False` (transactional with business write) or `commit=True` (for `403` denials). **Never swallows DB errors:** audit write failure raises `AppError(500, "AUDIT_WRITE_FAILED")` and rolls back so sensitive actions never succeed silently without an audit record.

### 9b. PostgreSQL Concurrency, Advisory Locking & Transaction Integrity (`WP10B`)
- **Advisory Locks vs Table-Level Locks:** To avoid database bottlenecking and deadlocks associated with coarse table-level locking (`LOCK TABLE`), HAMZ Migration uses PostgreSQL transaction-level advisory locks (`pg_advisory_xact_lock`). These locks operate at the application semantic level, are scoped to the active database transaction, and automatically release when the transaction commits or rolls back.
- **Deterministic Lock Key Derivation:** Lock keys are derived using SHA-256 over a namespaced identifier and truncated to a signed 64-bit integer (`int.from_bytes(digest[:8], byteorder="big", signed=True)`), matching PostgreSQL `bigint` parameter expectations.
- **Intake Duplicate Race Prevention (`WP10-DEF-01`):** In intake endpoints, an advisory lock on `intake:{email_normalized}:{category}` serializes concurrent submissions for the same identity. Any concurrent duplicate request waits for the active transaction, detects the committed duplicate record, and fails closed with `409 Conflict` (`DUPLICATE_ENQUIRY`), preventing multiple identical records from entering the system.
- **Sequential Reference Race Prevention (`WP10-DEF-02`):** Case reference generation (`HM-YYYY-XXXX`) acquires an advisory lock on `case_seq:{year}` during reference calculation. This guarantees strictly monotonic sequence allocation without collisions or deadlocks on the `cases_case_reference_key` unique constraint. In addition, the repository handles collisions defensively by mapping any unexpected `IntegrityError` to a clean `409 Conflict` (`CASE_REFERENCE_COLLISION`).
- **Atomic Multi-Entity Transaction Boundaries (`WP10-DEF-03`):** Business workflows involving multiple entities—such as enquiry conversion, case creation, task state updates, and internal notes—strictly adhere to a single transaction boundary. Repository methods accept `commit: bool = True` (defaulting to `db.flush()` when `commit=False`). The overarching service manages the single `db.commit()` block wrapped in `try ... except: db.rollback(); raise`. If non-repudiation audit logging fails or an intermediate operation raises an error, the entire set of mutations is rolled back completely.

### 9c. Document Vault Concurrency, Scoping & Storage Security (`WP11B`)
- **Consultant Document Scoping (`DEF-WP11-01`):** `DocumentService.list_documents_for_admin()` enforces case assignment scoping for consultants. When `case_id` is supplied, existence is verified (404) and assignment is checked (403). When `case_id` is omitted, the query is scoped strictly to `Document.case_id.in_(assigned_case_ids)`, returning an empty list `[]` if no cases are assigned. Passing another applicant's `applicant_id` cannot bypass consultant assignment restrictions.
- **Document Version Concurrency (`DEF-WP11-02`):** `upload_new_version()` acquires a PostgreSQL row lock (`select(Document).where(Document.id == document_id).with_for_update()`) on the parent document. Consecutive version numbering, version insert, and master document pointer update occur within that single locked transaction. Any `IntegrityError` triggers rollback and clean-storage compensation, returning HTTP 409 Conflict (`VERSION_CONFLICT`).
- **Historical Version Audit Integrity (`DEF-WP11-05`):** Document download audit logging records the specific version's checksum (`v_match.checksum`) and version number when downloading historical versions, preserving accurate audit trails.
- **Streaming Upload Size Limits (`DEF-WP11-04`):** File uploads are read in 64 KB chunks, immediately aborting with HTTP 413 (`FILE_TOO_LARGE`) if the stream exceeds `max_upload_size_bytes` (25 MB), avoiding unbounded in-memory buffering.
- **Plaintext at Rest Limitation (`DEF-WP11-03`):** Files stored in `backend/storage/vault/` are unencrypted at rest, relying on POSIX `0600`/`0700` filesystem isolation. This is an architectural limitation acceptable for local engineering; envelope encryption or S3 SSE-KMS is required before cloud deployment.
- **Orphan File Policy (`DEF-WP11-06`):** Files promoted to clean storage before a database crash are not automatically deleted, preventing accidental data loss; a non-destructive reconciliation audit worker is proposed for future release.
- **Legal Compliance Qualification:** Technical controls support security principles, but legal compliance under the Australian Privacy Act 1988 (including APP 11) requires formal independent assessment and cannot be claimed purely by engineering assertion.

## 10. Webhooks and async jobs
Verify signatures, enforce idempotency, persist event identifiers, retry transient failures and use dead-letter handling. Prevent replay and duplicate side effects.

## 10a. Two-Way Google Calendar Synchronization & Video-Link Security (`ADR-004` / `ODR-004`)
- **OAuth & Credentials:** Use Google Authorization Code flow with PKCE and session-bound `state` CSRF validation; encrypt OAuth access/refresh tokens and sync cursors at rest via AWS KMS (`ap-southeast-2`) in production (local dev uses non-production placeholder/mocked secrets); never log or expose tokens to browsers.
- **Least Privilege & Video Permissions:** Request minimum Google Calendar scopes; do not assume calendar OAuth permissions automatically grant Google Meet creation across all Google account tiers (fall back cleanly to manual links when restricted).
- **Webhooks & Channels:** Validate Google push-notification headers/tokens (`X-Goog-Channel-ID`, `X-Goog-Resource-ID`, `X-Goog-Channel-Token`) in constant time; renew expiring `events.watch` channels proactively (<24h); handle `403`/`429` jittered exponential backoff and `410 Gone` (`fullSyncRequired`) full resynchronization.
- **Idempotency & Fail-Closed Protection:** Enforce idempotent external event mapping, fail closed for new public bookings when a consultant's Google calendar sync is unavailable/stale, and preserve/recreate externally deleted HAMZ appointments with admin/consultant alerts and full audit logging.
- **Data Minimization & Residency:** Never write visa, passport, or case details into Google Calendar titles/descriptions; disclose cross-border Google transfers (`APP 8`) rather than assuming `ap-southeast-2` hosting keeps external calendar data exclusively in Australia.
- **Authorization:** Restrict calendar connection management, manual meeting-link overrides, and sync diagnostics to authorized consultants/administrators (`docs/06`). Microsoft integrations are excluded (`ODR-004`).

### 10b. Appointment Scoping, IDOR Mitigation & Meeting URL Gating (`WP12B`)
- **Strict Consultant Ownership (`DEF-WP12-01` & `DEF-WP12-02`):** `AppointmentService.get_appointment()`, `cancel_appointment()`, and `reschedule_appointment()` enforce resource-level authorization. A user with role `consultant` is granted access **only** if `appt.consultant_user_id == principal.user.id`. Any attempt by an unassigned consultant or non-owner applicant to access or mutate an appointment is rejected with HTTP 403 `FORBIDDEN`.
- **Meeting URL Decryption Gating:** Meeting join URL ciphertext (`join_url_ciphertext`) is stored encrypted at rest via `LocalFernetEncryptor` and decrypted only within `_to_appointment_response()` **after** the principal's ownership/authorization check succeeds. Unauthorized callers cannot retrieve decrypted Google Meet links.
- **Safe Consultant Allocation (`DEF-WP12-04`):** Public booking allocation validates candidate consultants against configured availability rules, blackouts, external busy blocks, and fail-closed calendar sync freshness. Auto-assignment deterministically chooses an eligible consultant rather than assigning an unvalidated fallback.
- **Configurable Notice Threshold (`DEF-WP12-06`):** The minimum notice threshold (`min_booking_notice_hours: int = 2`) is managed via application configuration and enforced across booking and rescheduling requests.

### 10c. Pre-Cloud Security Remediation (`WP14B`, 2026-12-04)
- **Sealed Outbox Secrets (`SEC-01` / `DEF-WP14A-04`):** Template values that carry bearer secrets (`verification_url`, `reset_url`, `join_url`) are never persisted in plaintext in `background_jobs.payload_json`. `NotificationService` encrypts them into a `sealed_context` blob via the `SecretEncryptor` abstraction (local Fernet now; AWS KMS envelope encryption required before cloud deployment). The worker decrypts only in memory at send time and irreversibly scrubs `sealed_context` (and legacy plaintext keys) when a job reaches `SENT` or `DEAD_LETTER`. Alembic `0010_scrub_job_payload_secrets` removes the redundant `context`/`recipient` keys and scrubs secrets from legacy terminal jobs (irreversible by design).
- **Public Link Construction (`SEC-02` / `DEF-WP14A-01`):** All email links are built by `app/core/urls.build_public_url()` from `PUBLIC_BASE_URL` using route keys that are tested for parity with `frontend/app` pages. `PUBLIC_BASE_URL` must be an `https://` origin in staging/production, and `validate_email_url()` rejects plain HTTP links there.
- **Open-Redirect Prevention (`SEC-03` / `DEF-WP14A-03`):** Post-login `?redirect=` targets pass through `getSafeRedirectPath()`: only same-origin relative paths under `/portal`, `/admin` and `/book-consultation` are honoured; absolute, protocol-relative, backslash and control-character variants fall back to a safe default.
- **Optimistic Route Gate (`SEC-06` / `DEF-WP14A-05`):** `frontend/proxy.ts` (Next.js 16 Proxy) redirects requests for `/portal/*` and `/admin/*` without a `hamz_session` cookie to `/login`. This is not an authorization control: FastAPI remains the authoritative enforcement point for session validity, roles, ownership and assignment.
- **Deployed-Environment Guards (`SEC-20`):** Outside local/test, settings validation rejects enabled API docs, non-HTTPS `PUBLIC_BASE_URL`, and any email provider other than `ses` (local/mock providers persist or discard message bodies). `/api/docs`, `/api/redoc` and `/api/openapi.json` are disabled by default in staging/production.
- **Build Context Hygiene (`SEC-22`):** `backend/.dockerignore` and `frontend/.dockerignore` exclude local vault documents, rendered emails, `.env*`, keys and tooling caches from Docker build contexts.

### 10d. Staff Surface Isolation & Client-Visible Data (`WP15`, 2026-12-04)
- **Staff-only routers (`SEC-24`):** every `/api/v1/admin/*` and `/api/v1/consultant/*` router carries a router-level `require_staff_role` dependency (roles `super_admin`, `consultant`, `operations_staff`, `document_manager`). Applicant permissions such as `appointment:read` or `document:read` exist for the applicant's own records and must never be the only barrier on a staff endpoint. New staff routes must be added to one of these routers.
- **Client-visible case events (`SEC-25`):** a client-visible event carries only client-facing statuses; applicant APIs serialise events with `CaseClientEventResponse` (no `actor_user_id`, no internal status values).
- **Assignment scope (`SEC-26`):** consultants (without `super_admin`/`operations_staff`) can only create, list and review document requests for their assigned cases, and only list or override their own appointments.
- **Document review:** `POST /admin/documents/requests/{id}/review` (`document:review`, CSRF) accepts or rejects a `RECEIVED` request; rejection requires a reason, which is shown to the applicant. Audited as `DOCUMENT_REQUEST_REVIEWED`.
- **Portal and staff UI gates:** `AuthGate` redirects signed-out users and refuses the wrong audience, and the staff navigation hides sections the user lacks permission for. These are UX only; FastAPI remains authoritative.

### 10e. Public Intake & Client-Staff Messaging (`WP16`, 2026-12-04)
- **Public forms:** the contact form and Smart Assessment post through same-origin BFF routes that require an allowed `Origin` (cross-site → 403). The assessment schema is closed (`extra="forbid"`, enumerated answers, length limits) and accepts no identity-document fields (ADR-016). Consent and the "not an automated eligibility outcome" acknowledgement are enforced server-side. Rate limiting and bot protection were added in Phase 7 (`HM-031`, §6); the CloudFront WAF rate rules are still to be configured at provisioning.
- **Messages vs internal notes:** applicant-visible messages (`messages`) and staff-only internal notes (`internal_notes`) are separate tables, services, endpoints and UI panels. Message serialisation never includes staff user IDs. Tests assert an internal note never appears in any applicant response.
- **Scope:** applicants can only read or post on cases they own (other cases → 404, no enumeration). Staff messaging routes sit on a `require_staff_role` router; consultants are limited to assigned cases (403 + `RESOURCE_ACCESS_DENIED` audit); `document_manager` has no message permission.
- **Data minimisation:** `MESSAGE_SENT` audit metadata holds case ID, sender role and length, never the body. The `NEW_MESSAGE` email tells the applicant a message is waiting and links to the portal; it never contains message text. Message bodies are limited to 1–4000 characters (API validation plus `ck_messages_body_length`).
- **Browser storage:** message threads and form data are held only in React state; nothing is written to `localStorage`/`sessionStorage`. Text is rendered as text, never as HTML.

### 10f. Phase 7 hardening (2026-12-05)
- **Permission matrix** (`backend/tests/test_phase7_permission_matrix.py`): every API route must have a declared policy (new routes without one fail the build); every route is called as 8 actors; object-level probes cover another applicant and an unassigned consultant. It found and fixed `SEC-30` (consultant task scope) and `SEC-31` (availability not persisted).
- **CSRF coverage** (`test_phase7_csrf_coverage.py`): every state-changing route depends on `require_csrf` or is on a reviewed pre-session list; the BFF test checks every mutating route handler uses the Origin check.
- **Origins:** deployed settings require `https://` non-loopback `ALLOWED_ORIGINS`; the BFF trusts loopback only outside production builds (`SEC-40`).
- **Sweep endpoints** (`/admin/jobs/sweep`, `/admin/appointments/sync-trigger`) return 404 outside local/test and cannot be enabled in deployed settings.
- **Uploads:** file names are NFC-normalised and stripped of control/format characters and header metacharacters; downloads use RFC 6266 `Content-Disposition` (`SEC-34`). Caddy caps request bodies at 26 MB and the BFF refuses larger multipart bodies before reading them.
- **Images:** the API image applies Debian security updates and ships without pip; the web image ships without npm/npx/corepack (`SEC-37`).

## 11. Security verification
Use OWASP ASVS as a verification reference and OWASP Top 10 as an awareness baseline. Perform dependency, secret, container and static analysis scans. Conduct independent security testing before production.

## 12. No absolute guarantees
No architecture can guarantee perfect security. Reduce attack surface, apply least privilege, patch dependencies, monitor, test, rotate credentials and rehearse incident response.
