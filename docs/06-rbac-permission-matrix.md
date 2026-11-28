# Role-Based Access Control and Permission Matrix

## 1. Model
Use RBAC plus resource-level ownership/assignment checks. Role grants broad capability; the backend must additionally determine whether the actor may access the specific applicant, case, appointment or document.

## 2. Roles
- Super Admin
- Consultant
- Operations Staff
- Document Manager
- Applicant
- Public Visitor

Initial business assumption in source brief: Hamza may act as Super Admin and Consultant. This must be configured explicitly, not hard-coded.

## 3. Permission catalogue candidates
- `applicant:read`
- `applicant:create`
- `applicant:update`
- `case:read`
- `case:manage`
- `document:upload`
- `document:read`
- `document:download`
- `document:request`
- `appointment:read`
- `appointment:manage`
- `user:manage`
- `settings:manage`
- `audit:read`
- `message:send`
- `internal_note:manage`

Refine permission granularity during implementation.

## 4. High-level matrix
| Operation | Super Admin | Consultant | Operations Staff | Document Manager | Applicant |
|---|---|---|---|---|---|
| View all applicants | Yes | Authorised scope | Limited | No by default | No |
| View assigned cases | Yes | Yes | Limited if assigned | No by default | Own/client-visible only |
| Edit applicant profile | Yes | Yes within scope | Limited | No | Own permitted fields |
| Upload documents | Yes | Yes | If authorised | If authorised | Own |
| Download documents | Yes | Yes | If authorised | If authorised | Own approved documents |
| Manage appointments | Yes | Yes | Yes within scope | No | Own bookings |
| Manage users | Yes | Limited if granted | No | No | No |
| Manage system settings | Yes | No | No | No | No |
| View audit logs | Yes | Limited if granted | No | No | No |
| Manage internal notes | Yes | Yes within scope | No by default | No | No |

Public visitors may only access public pages and constrained public submission endpoints.

## 5. Mandatory enforcement
Every protected API operation checks authentication, permission, resource ownership/assignment, state/business rules and audit requirements. Never rely on frontend visibility. Test ID tampering and cross-applicant access explicitly.

## 6. Sensitive separation
Internal notes and applicant-visible messages are different entities and endpoints. An applicant must never receive internal notes, staff-only metadata or hidden case events through API serialization.

## 7. Administration safeguards
Require MFA for administrators. Audit role/permission changes. Prevent self-service privilege escalation. Apply least privilege and periodically review staff access.

## 8. Phase 1 granular permission & ownership policy specification

### 8.1 Granular permission catalog
- **Applicant & Enquiry:** `enquiry:read`, `enquiry:manage`, `enquiry:convert`, `applicant:read`, `applicant:create`, `applicant:update`, `applicant:assign`
- **Cases & Tasks:** `case:read`, `case:create`, `case:manage`, `case:publish_client_status`, `task:read`, `task:manage`
- **Internal Notes & Messaging:** `internal_note:read`, `internal_note:manage`, `message:read`, `message:send`
- **Documents:** `document:request`, `document:upload`, `document:read`, `document:download`, `document:review`, `document:archive`
- **Appointments:** `appointment:read`, `appointment:manage`, `appointment:reschedule`
- **Administration & Audit:** `user:read`, `user:manage`, `role:assign`, `settings:manage`, `audit:read`, `report:read`

> **Default Seeding Note (`0008_rbac_lockout_append_only`):** Ambiguous cells in §4 (`"Limited if granted"` for Consultant `user:manage`/`audit:read`, `"If authorised"` for Operations Staff `document:upload`/`download`) are **not** seeded by default under least privilege; explicit per-user grants or future policy changes must be audited.

### 8.2 Resource-level authorization rules (mandatory backend policy)
Every protected FastAPI service method must evaluate: `authenticate(session)` → `enforce_mfa_if_staff()` → `has_permission(role, perm)` → `has_resource_scope(actor, resource)`:

| Role | Resource Scope Rule | Explicit Denials |
|---|---|---|
| **Super Admin** | All applicants, cases, documents, appointments, users, settings, and audit logs | Cannot bypass audit logging or mutate append-only `audit_logs` |
| **Consultant** | Assigned applicants (`applicants.assigned_consultant_id == actor.id` or `cases.assigned_consultant_id == actor.id`) and assigned appointments; broader read only if explicitly granted | Cannot change `settings:manage` or assign `super_admin` role |
| **Operations Staff** | Enquiries queue, appointment scheduling/rescheduling, and explicitly assigned applicant/case intake tasks | **Denied** `internal_note:manage` (unless explicitly granted), `user:manage`, `settings:manage`, `audit:read`, and raw passport/identity document downloads unless specifically authorized |
| **Document Manager** | Document requests, scan/review queue, and document metadata for assigned/authorized cases | **Denied** `internal_note:*`, `user:manage`, `settings:manage`, `audit:read`, and `appointment:manage` |
| **Applicant** | Strict ownership: `resource.applicant_id == actor.applicant_id` only. Documents must additionally have `scan_status == 'CLEAN'`, `document_status == 'AVAILABLE'`, and `is_client_visible == true` | **Denied** all `internal_notes`, staff-only `case_events`, other applicants' IDs, and all `/admin/*` operations |
| **Public Visitor** | Unauthenticated `/api/v1/public/*` constrained creation/availability endpoints only | **Denied** all private reads, document uploads (`docs/09`), and admin/portal routes |

---

## 9. Centralized RBAC Dependency Architecture (`WP9.3`)
- **Dependencies (`backend/app/security/rbac.py`):**
  - `get_current_user`: Extracts opaque `hamz_session` cookie, validates via `SessionService.validate_session()`, verifies `User.status == ACTIVE`, enforces staff `session.mfa_verified`, loads `roles`, `permissions`, and `applicant_id` fresh from PostgreSQL (zero stale permission cache; never trusts client-supplied `X-User-Id`/`X-Roles` headers).
  - `require_permission(*perms, mode="all"|"any")`: Enforces AND (`all`) or OR (`any`) semantics; records `AUTHZ_DENIED` in `audit_logs` on denial and returns `403 FORBIDDEN`.
  - `require_roles(*roles, mode="any"|"all")`: Enforces role membership with audited `403` denial.
  - `assert_applicant_access(db, principal, target_applicant_id, assigned_consultant_id=...)`: Enforces strict self-ownership for `applicant` (`principal.applicant_id == target_applicant_id`), assignment scope for `consultant`, and logs `RESOURCE_ACCESS_DENIED` on IDOR attempts.
