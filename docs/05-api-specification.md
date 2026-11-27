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

### Authentication
- `POST /auth/login`
- `POST /auth/logout`
- `POST /auth/refresh`
- `POST /auth/password-reset`
- Registration, verification and MFA endpoints to be specified.

### Applicant
- `/applicant/profile`
- `/applicant/cases`
- `/applicant/documents`
- `/applicant/appointments`
- `/applicant/messages`
- `/applicant/notifications`

### Admin
- `/admin/applicants`
- `/admin/enquiries`
- `/admin/assessments`
- `/admin/cases`
- `/admin/documents`
- `/admin/appointments`
- `/admin/users`
- `/admin/tasks`
- `/admin/reports`
- `/admin/audit-logs`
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

A same-origin Next.js BFF is preferred for browser sessions so tokens are not exposed to browser JavaScript. Final cookie, refresh rotation and CSRF details require an implementation-level security design.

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
