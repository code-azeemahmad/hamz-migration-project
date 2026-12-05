# API Specification — Contract Baseline

## 1. API conventions
- Base path: `/api/v1`
- JSON request/response contracts validated with Pydantic.
- Explicit input/output schemas; never expose ORM objects blindly.
- Consistent error envelope and HTTP status semantics.
- Pagination, filtering, sorting and request correlation for collection endpoints.
- Rate limiting on public and authentication endpoints.
- Server-side authentication and authorisation on all protected operations.

The following is a logical route map, not a fully frozen OpenAPI contract.

## 2. Route groups
### Public
- `POST /public/enquiries` (general contact; APP 5 consent required (400); duplicate `(email, category)` within 10 minutes → 409)
- `POST /public/assessments` (WP16: Smart Assessment intake. Creates a `SMART_ASSESSMENT` enquiry, an `assessments` row (`schema_version` `v1`, closed `answers` schema, `extra="forbid"`; no identity-document fields) and a consent record. Requires `consent_accepted` and `eligibility_disclaimer_acknowledged` (400 otherwise); same duplicate rule (409). Returns `{id, assessment_id, status, created_at}`. No eligibility outcome is calculated.)
- `GET /public/appointments/availability` (subject to provider integration)

### Authentication (`/api/v1/auth/`)
- `POST /auth/register` (applicant registration only, consent enforced)
- `POST /auth/verify-email` (single-use email verification token)
- `POST /auth/login` (email + password, anti-enumeration, account lockout, staff MFA gate)
- `POST /auth/mfa/challenge` (request challenge prompt for pending session)
- `POST /auth/mfa/verify` (verify TOTP or single-use recovery code)
- `GET /auth/me` (current user as a flat object: `user_id`, `email`, `full_name`, `roles`, `permissions`, `applicant_id`, `mfa_enabled`, `mfa_verified`)
- `POST /auth/logout` (revoke current session, clear cookie)
- `POST /auth/sessions/revoke-all` (revoke all active sessions for caller)
- `POST /auth/password-reset/request` (non-enumerating email dispatch via outbox)
- `POST /auth/password-reset/confirm` (single-use token reset, lockout cleared)
- `POST /auth/password/change` (reauth old password, rotate session, invalidate other sessions)
- `POST /auth/mfa/enroll` (initialize TOTP secret and provisioning URI)
- `POST /auth/mfa/confirm` (verify code, activate method, return 8 recovery codes)
- `POST /auth/mfa/remove` (reauth password required, remove MFA method)
- `POST /auth/refresh` (rotate opaque session token, re-issue CSRF token and cookie)

### Applicant (`/api/v1/applicant/`)
- `POST /applicant/enquiries` (submit public/applicant enquiry; validates payload, records APP 5 consent, prevents duplicates within 10-minute sliding window)
- `GET /applicant/enquiries` (list authenticated applicant's own submitted enquiries; filtered strictly by caller's identity)
- `GET /applicant/cases` (list caller's cases, exposing ONLY client-visible statuses; internal notes/statuses strictly excluded)
- `GET /applicant/cases/{case_id}` (get client-visible case detail including client milestones & events; IDOR guarded via `assert_applicant_access`)
- `GET /applicant/profile` (WP15: the signed-in applicant's own profile, resolved from the session; staff receive 404)
- `GET /applicant/profile/{applicant_id}` (IDOR ownership guard: applicants may only access their own profile; staff with `applicant:read` may access any)
- `POST /applicant/documents/upload` (multipart/form-data upload; quarantines, scans magic bytes & signatures, promotes clean file to AVAILABLE; requires `document:upload` and CSRF)
- `POST /applicant/documents/{document_id}/versions` (upload new document version; updates master pointer; requires `document:upload` and CSRF)
- `GET /applicant/documents` (list applicant's own verified documents; optional `case_id` and `category` filters; requires `document:read`)
- `GET /applicant/documents/{document_id}` (get document metadata; IDOR enforced via `assert_applicant_access`; requires `document:read`)
- `GET /applicant/documents/{document_id}/download` (authenticated binary streaming download with nosniff and no-store headers; records `document_access_logs`; requires `document:download`)
- `GET /applicant/documents/requests` (list pending document requests for caller; requires `document:read`)
- `/applicant/appointments`
- `POST /applicant/appointments/book` (book appointment with idempotency, slot validation, safe consultant allocation, and GiST concurrency)
- `GET /applicant/appointments` (list authenticated applicant's appointments)
- `GET /applicant/appointments/{appointment_id}` (get appointment detail and meeting link; IDOR guarded: applicant owner, assigned consultant, or super_admin/operations_staff only; unassigned consultants rejected with 403)
- `POST /applicant/appointments/{appointment_id}/reschedule` (reschedule appointment; 24h notice enforced for applicants; scoped to applicant owner, assigned consultant, or staff; unassigned rejected with 403)
- `POST /applicant/appointments/{appointment_id}/cancel` (cancel appointment; 24h notice enforced for applicants; scoped to applicant owner, assigned consultant, or staff; unassigned rejected with 403)
- `GET /applicant/notifications` (list caller's notifications and unread status; strictly scoped to authenticated applicant; IDOR guarded)
- `PATCH /applicant/notifications/{id}/read` (mark notification as read; verifies applicant ownership and requires CSRF header)
- `GET /applicant/messages/unread-count` (WP16: staff messages the caller has not read; requires `message:read`)
- `GET /applicant/cases/{case_id}/messages` (WP16: the case conversation; caller must own the case, otherwise 404; requires `message:read`)
- `POST /applicant/cases/{case_id}/messages` (WP16: body 1–4000 chars; requires `message:send` and CSRF; audited `MESSAGE_SENT` without the body)
- `POST /applicant/cases/{case_id}/messages/read` (WP16: marks staff messages read; requires `message:read` and CSRF)

### Public Booking (`/api/v1/public/booking/`)
- `GET /public/booking/consultation-types` (list active bookable consultation types)
- `GET /public/booking/slots` (query available slots by type, date range, and IANA timezone)

### Consultant Workspace (`/api/v1/consultant/`)
All routes require a staff role (router-level `require_staff_role`, WP15).
- `GET /consultant/appointments` (list consultant's scheduled appointments)
- `GET /consultant/availability` (list availability rules)
- `POST /consultant/availability` (create availability rule)
- `GET /consultant/blackouts` (list blackout periods)
- `POST /consultant/blackouts` (create blackout period)

### Admin Appointments & Calendar (`/api/v1/admin/appointments/`)
All routes require a staff role (WP15).
- `GET /admin/appointments` (list appointments with filter by status/consultant/dates; consultants are limited to their own appointments, WP15)
- `POST /admin/appointments/{appointment_id}/override` (override meeting link, reschedule, cancel or record outcome; consultants may only override their own appointments, WP15)
- `GET /admin/appointments/sync-status` (list external calendar connection sync statuses)
- `POST /admin/appointments/sync-trigger` (manually trigger full calendar sync sweep)
- `/applicant/notifications`

### Admin (`/api/v1/admin/`)
Every `/admin/*` router requires a staff role in addition to the listed permission (WP15, `SEC-24`).
- `GET /admin/staff` (WP15: minimal staff directory `id`, `full_name`, `roles` for assignment pickers; staff roles only)
- `GET /admin/enquiries` (list/search enquiries; requires `enquiry:read`)
- `GET /admin/enquiries/{id}/assessment` (WP16: Smart Assessment answers for a `SMART_ASSESSMENT` enquiry, 404 otherwise; requires `enquiry:read`)
- `GET /admin/messages/threads` (WP16: case conversations with last message time and unread count; `unread_only`, `limit` ≤ 200; consultants see only assigned cases; requires `message:read`)
- `GET /admin/cases/{case_id}/messages` (WP16: case conversation; consultant scoped to assigned cases (403); requires `message:read`)
- `POST /admin/cases/{case_id}/messages` (WP16: reply visible to the client; requires `message:send` and CSRF; queues a `NEW_MESSAGE` email that contains no message text when the applicant has a portal account)
- `POST /admin/cases/{case_id}/messages/read` (WP16: marks applicant messages read; requires `message:read` and CSRF)
- `PATCH /admin/enquiries/{id}/status` (update enquiry lifecycle status; requires `enquiry:manage`)
- `POST /admin/enquiries/{id}/convert` (convert enquiry to matter case + applicant profile; generates sequential reference `HM-YYYY-XXXX`; requires `enquiry:convert`)
- `GET /admin/cases` (list all cases with staff internal status, applicant info, consultant assignments; requires `case:read`)
- `POST /admin/cases` (create case directly; generates sequential reference `HM-YYYY-XXXX`; requires `case:create`)
- `GET /admin/cases/{id}` (case internal detail; requires `case:read`; consultant scoped unless `super_admin`)
- `PATCH /admin/cases/{id}/status` (update case internal and/or client-visible status; publishing client status requires `case:publish_client_status`)
- `POST /admin/cases/{id}/assign` (assign consultant; validates consultant role; requires `applicant:assign` or `case:manage`)
- `GET /admin/cases/{id}/notes` (list confidential internal notes; requires `internal_note:read`; operations_staff denied)
- `POST /admin/cases/{id}/notes` (create confidential internal note; requires `internal_note:manage`; operations_staff denied)
- `GET /admin/cases/{id}/tasks` (list case tasks; requires `task:read`)
- `POST /admin/cases/{id}/tasks` (create case task; requires `task:manage`)
- `PATCH /admin/tasks/{id}` (update task status; sets completed_at on DONE, clears on reopen; requires `task:manage`)
- `GET /admin/audit-logs` (requires `audit:read` permission)
- `GET /admin/documents` (list all system documents with applicant/case filters, status, pagination; consultant access scoped to assigned cases; requires `document:read`)
- `GET /admin/documents/{document_id}` (get internal document detail including all version history and malware scan results; requires `document:read`)
- `GET /admin/documents/{document_id}/download` (staff document streaming download with access logging; requires `document:download`)
- `POST /admin/documents/requests` (create formal document request for applicant; requires `document:request`)
- `GET /admin/documents/requests` (list document requests; consultants limited to their assigned cases, WP15)
- `POST /admin/documents/requests/{request_id}/review` (WP15: accept or reject a `RECEIVED` request; body `{decision: ACCEPTED|REJECTED, rejection_reason}`; reason required on rejection; requires `document:review`, assignment scope and CSRF). *Doc/code drift corrected:* earlier versions of this spec listed a `PATCH /admin/documents/requests/{request_id}` route that was never implemented.
- `GET /admin/jobs/status` (query background worker queue metrics: backlog, sent, dead-letter, oldest queued; requires `audit:read` or admin privilege)
- `POST /admin/jobs/sweep` (trigger on-demand background worker batch sweep of queued jobs & reminders; requires `task:manage` and CSRF header)
- `/admin/applicants`
- `/admin/assessments`
- `/admin/appointments`
- `/admin/users`
- `/admin/reports`
- `/admin/settings`

### Webhooks
- `/webhooks/calcom` (candidate)
- Other provider routes only after provider selection.

## 3. Security requirements
For every endpoint:
1. Authenticate the caller where required.
2. Check required permission.
3. Check resource ownership, assignment or authorised scope.
4. Check resource state and business rules.
5. Record audit events for sensitive actions.
6. Return no unnecessary personal or internal information.

A route prefix such as `/admin` is not a security boundary.

**Phase 7 contract additions (2026-12-05):**
- **Rate limits:** public forms, registration, password reset, token redemption, failed MFA challenges, message send, document upload, booking and applicant enquiries may return `429 RATE_LIMITED` with a `Retry-After` header (seconds). Limits are listed in docs/07 §6.
- **Public form bot signals:** `POST /public/enquiries` and `POST /public/assessments` accept two optional fields: `website` (honeypot, must be empty) and `form_started_at` (epoch milliseconds when the form was shown). A tripped signal gets a normal-looking `201` with a random id, and nothing is stored.
- **Consultant availability and blackouts:** `DELETE /consultant/availability/{id}` and `DELETE /consultant/blackouts/{id}` return `404` for an id that does not exist or belongs to another consultant (previously `204`).
- **Sweep endpoints:** `POST /admin/jobs/sweep` and `POST /admin/appointments/sync-trigger` exist only in local/test; elsewhere they return `404`.
- **Tasks:** `POST /admin/cases/{id}/tasks` returns `400 APPLICANT_CASE_MISMATCH` if `applicant_id` does not match the case. Consultants get `403` for tasks of cases not assigned to them.
- **Downloads:** `Content-Disposition` uses an ASCII `filename` plus an RFC 5987 `filename*` for non-ASCII names. Every API response carries `Cache-Control: no-store`.
- **Coverage:** `backend/tests/test_phase7_permission_matrix.py` declares the access policy of every route. Add each new route there.

## 4. Authentication approach
The source brief recommends short-lived access, secure refresh handling, HttpOnly/Secure cookies, appropriate SameSite, CSRF protection for cookie-authenticated state changes, Argon2id password hashing, email verification, single-use password reset, admin MFA and session revocation.

### 4a. Next.js Same-Origin BFF Architecture (`ADR-011` / `WP9.5`)
- **Boundary Isolation:** The browser never communicates with the FastAPI backend directly and never has access to the backend's internal URL or raw session tokens.
- **Route Mapping:** All authentication flows are exposed under same-origin Next.js Route Handlers (`/api/auth/*`), which proxy requests server-to-server to the FastAPI backend (`INTERNAL_API_BASE_URL`):
  - `POST /api/auth/register` → `POST /api/v1/auth/register`
  - `POST /api/auth/verify-email` → `POST /api/v1/auth/verify-email`
  - `POST /api/auth/login` → `POST /api/v1/auth/login`
  - `POST /api/auth/mfa/challenge` → `POST /api/v1/auth/mfa/challenge`
  - `POST /api/auth/mfa/verify` → `POST /api/v1/auth/mfa/verify`
  - `GET /api/auth/me` → `GET /api/v1/auth/me`
  - `POST /api/auth/logout` → `POST /api/v1/auth/logout`
  - `POST /api/auth/sessions/revoke-all` → `POST /api/v1/auth/sessions/revoke-all`
  - `POST /api/auth/password-reset/request` → `POST /api/v1/auth/password-reset/request`
  - `POST /api/auth/password-reset/confirm` → `POST /api/v1/auth/password-reset/confirm`
  - `POST /api/auth/password/change` → `POST /api/v1/auth/password/change`
  - `POST /api/auth/refresh` → `POST /api/v1/auth/refresh`
  - `POST /api/auth/csrf-bootstrap` → `POST /api/v1/auth/csrf-bootstrap` (CSRF token recovery after browser reload)
  - `POST /api/auth/mfa/enroll` → `POST /api/v1/auth/mfa/enroll`
  - `POST /api/auth/mfa/confirm` → `POST /api/v1/auth/mfa/confirm`
  - `POST /api/auth/mfa/remove` → `POST /api/v1/auth/mfa/remove`
- **Protected Proxies:**
  - `GET /api/applicant/profile/[id]` → `GET /api/v1/applicant/profile/{id}` (ownership-scoped IDOR check)
  - `GET /api/admin/audit-logs` → `GET /api/v1/admin/audit-logs` (requires `audit:read` permission)
  - `GET /api/applicant/profile` → `GET /api/v1/applicant/profile` (WP15)
  - `GET /api/admin/staff` → `GET /api/v1/admin/staff` (WP15)
  - `POST /api/admin/documents/requests/[id]/review` → `POST /api/v1/admin/documents/requests/{id}/review` (WP15)
  - `POST /api/applicant/documents/[id]/versions` → `POST /api/v1/applicant/documents/{id}/versions` (WP15: previously missing BFF route)
- **Public form and messaging proxies (WP16):** public POSTs use `requireOrigin` (no Origin → 403); `[id]` segments are validated as UUIDs before being placed in a backend URL (`invalidIdResponse`, 400).
  - `POST /api/public/enquiries` → `POST /api/v1/public/enquiries`
  - `POST /api/public/assessments` → `POST /api/v1/public/assessments`
  - `GET /api/admin/enquiries/[id]/assessment` → `GET /api/v1/admin/enquiries/{id}/assessment`
  - `GET /api/applicant/messages/unread-count` → `GET /api/v1/applicant/messages/unread-count`
  - `GET, POST /api/applicant/cases/[id]/messages`, `POST …/messages/read` → `/api/v1/applicant/cases/{id}/messages[/read]`
  - `GET /api/admin/messages/threads` (only `unread_only`, `limit` forwarded) → `GET /api/v1/admin/messages/threads`
  - `GET, POST /api/admin/cases/[id]/messages`, `POST …/messages/read` → `/api/v1/admin/cases/{id}/messages[/read]`
- **`GET /api/auth/me` response shape:** FastAPI returns a flat `AuthMeResponse` (`user_id`, `email`, `full_name`, `roles`, `permissions`, `applicant_id`, `mfa_enabled`, `mfa_verified`). `bffClient.getMe()` normalises it (`normalizeMe`) to the nested `{user, roles, permissions, session}` shape used by the auth context (WP16 `DEF-WP16-01`).
- **Additional trusted origins:** the BFF Origin check also accepts the server-only, runtime `BFF_ALLOWED_ORIGINS` (comma-separated), used by the E2E stack on `:3101`.
- **Protected Intake & Case Management Proxies (WP10):**
  - `GET, POST /api/applicant/enquiries` → `GET, POST /api/v1/applicant/enquiries`
  - `GET /api/applicant/cases` → `GET /api/v1/applicant/cases`
  - `GET /api/applicant/cases/[id]` → `GET /api/v1/applicant/cases/{id}`
  - `GET /api/admin/enquiries` → `GET /api/v1/admin/enquiries`
  - `PATCH /api/admin/enquiries/[id]/status` → `PATCH /api/v1/admin/enquiries/{id}/status`
  - `POST /api/admin/enquiries/[id]/convert` → `POST /api/v1/admin/enquiries/{id}/convert`
  - `GET, POST /api/admin/cases` → `GET, POST /api/v1/admin/cases`
  - `GET /api/admin/cases/[id]` → `GET /api/v1/admin/cases/{id}`
  - `PATCH /api/admin/cases/[id]/status` → `PATCH /api/v1/admin/cases/{id}/status`
  - `POST /api/admin/cases/[id]/assign` → `POST /api/v1/admin/cases/{id}/assign`
  - `GET, POST /api/admin/cases/[id]/notes` → `GET, POST /api/v1/admin/cases/{id}/notes`
  - `GET, POST /api/admin/cases/[id]/tasks` → `GET, POST /api/admin/cases/{id}/tasks`
  - `PATCH /api/admin/tasks/[id]` → `PATCH /api/v1/admin/tasks/{id}`
- **Protected Notifications & Background Jobs Proxies (WP13):**
  - `GET /api/applicant/notifications` → `GET /api/v1/applicant/notifications`
  - `PATCH /api/applicant/notifications/[id]/read` → `PATCH /api/v1/applicant/notifications/{id}/read`
  - `GET /api/admin/jobs/status` → `GET /api/v1/admin/jobs/status`
  - `POST /api/admin/jobs/sweep` → `POST /api/v1/admin/jobs/sweep`
- **Cookie Transport:** Next.js receives the HttpOnly `hamz_session` cookie from the browser and forwards it via `Cookie: hamz_session=...` to FastAPI. Fast-API `Set-Cookie` response headers are transparently returned to the browser.
- **CSRF Token Lifecycle & Concurrency Hardening (`WP9.5B` & `WP9.5C`):** The backend issues an opaque CSRF token on login, refresh, challenge, password changes, and explicit bootstrap requests (`POST /api/v1/auth/csrf-bootstrap`). The frontend passes this token via the `X-CSRF-Token` header for state-changing operations. Next.js validates the request `Origin` before proxying to FastAPI. To prevent token invalidation across concurrent requests and multiple open tabs, the backend maintains a dual-hash sliding window in `sessions.csrf_token_hash` (`VARCHAR(128)`): one current 64-character SHA-256 hex digest and one previous 64-character SHA-256 hex digest concatenated into 128 characters. FastAPI row-locks the session record (`SELECT ... FOR UPDATE`) during rotation and compares candidate hashes in constant time without short-circuiting. The sliding window is strictly limited to two tokens (a 3rd rotation evicts the oldest). In addition, `bffClient` deduplicates concurrent in-flight bootstrap calls, tracks monotonic arrival timestamps to eliminate out-of-order regression, and transparently self-heals via a single retry in `bffClient.logout()` and `bffClient.refreshSession()` on `403 CSRF_INVALID`.
- **Cache Invalidation:** Authenticated responses return `Cache-Control: no-store, no-cache, must-revalidate` to prevent intermediary or browser caching of sensitive data.

### 4b. Concurrency Controls & Transaction Integrity (`WP10B`)
- **Canonical Duplicate Identity Policy:** For intake enquiries (`POST /api/v1/applicant/enquiries` and `POST /public/enquiries`), duplicate detection strictly compares `(email_normalized, category)` within a 10-minute sliding window (`409 Conflict`). Telephone is an optional contact field that is intentionally excluded from the duplicate hash because family members or joint applicants applying under the same category may legitimately share a contact phone number.
- **Intake Concurrency Advisory Locking:** To serialize concurrent duplicate submissions across distributed workers without table-level locking, FastAPI acquires a PostgreSQL transaction-level advisory lock (`pg_advisory_xact_lock`) on a deterministic 64-bit integer derived from `intake:{email_normalized}:{category}`. The lock is acquired inside the transaction before checking duplicates and is released automatically on `COMMIT` or `ROLLBACK`.
- **Annual Case Sequence Advisory Locking:** Sequential case reference allocation (`HM-YYYY-XXXX`) acquires an annual sequence advisory lock (`pg_advisory_xact_lock`) on `case_seq:{year}` before querying the maximum sequence number. This serializes concurrent case creations for that calendar year, completely eliminating race conditions and `cases_case_reference_key` unique constraint collisions.
- **Atomic Multi-Entity Transaction Boundaries:** Critical operations such as `convert_enquiry_to_case()` execute case creation, enquiry status update (`CONVERTED`), initial internal note creation, and audit logging within a single, unified database transaction using `commit=False` across repository calls. If any step fails—including audit logging or note creation—the entire transaction rolls back cleanly via `db.rollback()`, ensuring zero partial state persistence or orphan records.

## 5. Webhook contract
- Verify provider signature against raw request body as required by provider.
- Validate event type and required fields.
- Persist provider event ID under a uniqueness constraint.
- Process idempotently; replay must not duplicate appointments or notifications.
- Acknowledge safely and retry transient failures.
- Do not trust browser success state as proof of confirmed booking.

## 6. Production API documentation
Disable public FastAPI Swagger UI, ReDoc and OpenAPI JSON in production unless access is explicitly restricted to an approved internal environment. Disable debug mode and prevent stack traces/internal diagnostics from reaching users.

## 7. Contract completion checklist
For each endpoint document: method/path, purpose, auth requirement, permission, resource scope, request schema, response schema, validation, status codes, error codes, rate limit, audit event, idempotency behaviour and tests.
