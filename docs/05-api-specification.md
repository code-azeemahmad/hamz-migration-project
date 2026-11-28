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
- `POST /public/enquiries`
- `POST /public/assessments`
- `GET /public/appointments/availability` (subject to provider integration)

### Authentication (`/api/v1/auth/`)
- `POST /auth/register` (applicant registration only, consent enforced)
- `POST /auth/verify-email` (single-use email verification token)
- `POST /auth/login` (email + password, anti-enumeration, account lockout, staff MFA gate)
- `POST /auth/mfa/challenge` (request challenge prompt for pending session)
- `POST /auth/mfa/verify` (verify TOTP or single-use recovery code)
- `GET /auth/me` (current authenticated user + roles + permissions + session metadata)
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
- `GET /applicant/profile/{applicant_id}` (IDOR ownership guard: applicants may only access their own profile; staff with `applicant:read` may access any)
- `/applicant/cases`
- `/applicant/documents`
- `/applicant/appointments`
- `/applicant/messages`
- `/applicant/notifications`

### Admin (`/api/v1/admin/`)
- `GET /admin/audit-logs` (requires `audit:read` permission)
- `/admin/applicants`
- `/admin/enquiries`
- `/admin/assessments`
- `/admin/cases`
- `/admin/documents`
- `/admin/appointments`
- `/admin/users`
- `/admin/tasks`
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
- **Cookie Transport:** Next.js receives the HttpOnly `hamz_session` cookie from the browser and forwards it via `Cookie: hamz_session=...` to FastAPI. Fast-API `Set-Cookie` response headers are transparently returned to the browser.
- **CSRF Token Lifecycle & Concurrency Hardening (`WP9.5B` & `WP9.5C`):** The backend issues an opaque CSRF token on login, refresh, challenge, password changes, and explicit bootstrap requests (`POST /api/v1/auth/csrf-bootstrap`). The frontend passes this token via the `X-CSRF-Token` header for state-changing operations. Next.js validates the request `Origin` before proxying to FastAPI. To prevent token invalidation across concurrent requests and multiple open tabs, the backend maintains a dual-hash sliding window in `sessions.csrf_token_hash` (`VARCHAR(128)`): one current 64-character SHA-256 hex digest and one previous 64-character SHA-256 hex digest concatenated into 128 characters. FastAPI row-locks the session record (`SELECT ... FOR UPDATE`) during rotation and compares candidate hashes in constant time without short-circuiting. The sliding window is strictly limited to two tokens (a 3rd rotation evicts the oldest). In addition, `bffClient` deduplicates concurrent in-flight bootstrap calls, tracks monotonic arrival timestamps to eliminate out-of-order regression, and transparently self-heals via a single retry in `bffClient.logout()` and `bffClient.refreshSession()` on `403 CSRF_INVALID`.
- **Cache Invalidation:** Authenticated responses return `Cache-Control: no-store, no-cache, must-revalidate` to prevent intermediary or browser caching of sensitive data.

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
