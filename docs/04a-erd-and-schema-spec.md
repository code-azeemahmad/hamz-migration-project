# HAMZ Migration — Reviewed ERD & Migration-Ready PostgreSQL Schema (`HM-004`)

**Status:** Phase 1 Reviewed Schema Baseline (`PROPOSED` — ready for Alembic migration authoring in Phase 2/3)  
**Target Engine:** PostgreSQL 16 (`TIMESTAMPTZ`, `UUID`, `JSONB`, `CITEXT` or normalized lowercase `TEXT`)  
**References:** `docs/04-database-design.md`, `docs/06-rbac-permission-matrix.md`, `docs/07-security-requirements.md`, `docs/08-appointment-workflow.md`, `docs/09-document-management.md`, `docs/10-data-residency-compliance.md`.

---

## 1. Entity-Relationship Diagram (ERD)

```mermaid
erDiagram
    users ||--o{ user_roles : has
    roles ||--o{ user_roles : assigned_to
    roles ||--o{ role_permissions : grants
    permissions ||--o{ role_permissions : included_in
    users ||--o{ sessions : owns
    users ||--o{ user_mfa_methods : configures
    users ||--o{ auth_tokens : receives
    users ||--o| applicants : links_to

    applicants ||--o{ enquiries : submits
    applicants ||--o{ assessments : completes
    applicants ||--o{ consent_records : gives
    applicants ||--o{ cases : has
    applicants ||--o{ appointments : books
    applicants ||--o{ documents : owns
    applicants ||--o{ messages : exchanges
    applicants ||--o{ notifications : receives

    cases ||--o{ case_events : records
    cases ||--o{ internal_notes : has_staff_only
    cases ||--o{ tasks : tracks
    cases ||--o{ document_requests : requests
    cases ||--o{ case_documents : links
    documents ||--o{ case_documents : attached_to
    document_requests ||--o{ documents : fulfilled_by

    documents ||--o{ document_versions : versions
    documents ||--o{ document_scan_results : scanned_by
    documents ||--o{ document_access_logs : audited_by

    consultation_types ||--o{ appointments : categorizes
    appointments ||--o{ appointment_events : tracks
    appointments ||--o| meeting_details : has
    appointments ||--o{ appointment_reminders : schedules
```

---

## 2. PostgreSQL Enumerations

| Enum Name | Values | Notes |
|---|---|---|
| `user_status_enum` | `PENDING_VERIFICATION`, `ACTIVE`, `LOCKED`, `DISABLED` | Account lifecycle |
| `mfa_type_enum` | `TOTP`, `BACKUP_CODE` | Admin MFA mandatory (`docs/07`) |
| `auth_token_type_enum` | `EMAIL_VERIFICATION`, `PASSWORD_RESET` | Single-use hashed tokens |
| `enquiry_type_enum` | `GENERAL_CONTACT`, `SMART_ASSESSMENT` | `docs/01` §5 |
| `enquiry_status_enum` | `NEW`, `UNDER_REVIEW`, `CONTACTED`, `CONSULTATION_SCHEDULED`, `CONVERTED_TO_APPLICANT`, `CLOSED`, `SPAM` | `docs/01` §5 |
| `applicant_status_enum` | `PROSPECT`, `ACTIVE`, `INACTIVE`, `ARCHIVED` | Profile lifecycle |
| `case_internal_status_enum` | `ENQUIRY_RECEIVED`, `INITIAL_REVIEW`, `CONSULTATION_BOOKED`, `CONSULTATION_COMPLETED`, `SERVICE_ENGAGEMENT_PENDING`, `ACTIVE_CLIENT`, `DOCUMENTS_REQUESTED`, `DOCUMENTS_RECEIVED`, `UNDER_PROFESSIONAL_REVIEW`, `FURTHER_ACTION_REQUIRED`, `COMPLETED_CLOSED` | `docs/01` §9 internal workflow |
| `case_client_status_enum` | `RECEIVED`, `CONSULTATION_SCHEDULED`, `IN_REVIEW`, `ACTION_REQUIRED`, `COMPLETED` | Deliberately simplified client-visible status (`docs/01` §7) |
| `task_status_enum` | `OPEN`, `IN_PROGRESS`, `BLOCKED`, `DONE`, `CANCELLED` | Staff task tracking |
| `task_priority_enum` | `LOW`, `MEDIUM`, `HIGH`, `URGENT` | Staff prioritization |
| `doc_category_enum` | `IDENTITY`, `EDUCATION`, `EMPLOYMENT`, `ENGLISH`, `FINANCIAL`, `FAMILY`, `IMMIGRATION`, `OTHER` | `docs/09` §6 |
| `doc_scan_status_enum` | `PENDING_UPLOAD`, `QUEUED`, `SCANNING`, `CLEAN`, `INFECTED`, `SCAN_ERROR`, `REJECTED` | Quarantine gate (`docs/09`) |
| `doc_status_enum` | `PENDING_UPLOAD`, `QUARANTINED`, `AVAILABLE`, `SUPERSEDED`, `ARCHIVED`, `DELETED` | Storage lifecycle |
| `doc_request_status_enum` | `REQUESTED`, `RECEIVED`, `ACCEPTED`, `REJECTED`, `EXPIRED`, `CANCELLED` | `docs/09` §7 |
| `appointment_status_enum` | `PENDING`, `CONFIRMED`, `CANCELLED`, `COMPLETED`, `NO_SHOW` | Rescheduling recorded via `appointment_events` + `rescheduled_from_id` (`docs/08` §5) |
| `meeting_mode_enum` | `ONLINE_VIDEO`, `PHONE`, `IN_PERSON_MELBOURNE` | `docs/08` §8 |
| `notification_channel_enum` | `EMAIL`, `IN_APP`, `SMS` | `ODR-001` (`ADR-007`): Release 1 uses `EMAIL` (Amazon SES `ap-southeast-2`) + `IN_APP`; `SMS`/WhatsApp excluded unless separately approved |
| `delivery_status_enum` | `QUEUED`, `SENDING`, `SENT`, `FAILED`, `DEAD_LETTER` | Async delivery state |
| `webhook_status_enum` | `RECEIVED`, `PROCESSED`, `IGNORED_DUPLICATE`, `FAILED` | Idempotent webhook log |

---

## 3. Detailed Table Specifications

> **Common Conventions:**
> - All primary keys are `UUID NOT NULL DEFAULT gen_random_uuid()` unless noted.
> - All timestamps are `TIMESTAMPTZ NOT NULL DEFAULT now()`.
> - Email fields are normalized to lowercase before write (`email_normalized`) and enforced via `CHECK (email_normalized = lower(btrim(email_normalized)))`.
> - Retention columns (`retention_until TIMESTAMPTZ NULL`, `legal_hold BOOLEAN NOT NULL DEFAULT false`) are included on core case/applicant/document tables so `ADR-012` policy rules can be enforced by configuration once approved.

### 3.1 Identity & Access Tables

#### `users`
| Column | Type | Nullable | Default / Constraint | Purpose |
|---|---|---|---|---|
| `id` | `UUID` | NO | `PK` | User ID |
| `email` | `VARCHAR(320)` | NO | `UNIQUE` (via `email_normalized`) | Display email |
| `email_normalized` | `VARCHAR(320)` | NO | `UNIQUE`, lowercase check | Auth lookup key |
| `password_hash` | `TEXT` | NO | — | Argon2id hash (`docs/07`) |
| `full_name` | `VARCHAR(160)` | NO | — | Display name |
| `timezone` | `VARCHAR(64)` | NO | `'Australia/Melbourne'` | IANA TZ preference |
| `status` | `user_status_enum` | NO | `'PENDING_VERIFICATION'` | Account status |
| `email_verified_at` | `TIMESTAMPTZ` | YES | — | Verification timestamp |
| `mfa_enabled` | `BOOLEAN` | NO | `false` | Admin MFA enforcement |
| `last_login_at` | `TIMESTAMPTZ` | YES | — | Anomaly tracking |
| `created_at` | `TIMESTAMPTZ` | NO | `now()` | Audit |
| `updated_at` | `TIMESTAMPTZ` | NO | `now()` | Audit |

#### `roles`, `permissions`, `role_permissions`, `user_roles`
- **`roles`**: `id (UUID PK)`, `code (VARCHAR(40) UNIQUE NOT NULL)` (`super_admin`, `consultant`, `operations_staff`, `document_manager`, `applicant`), `name (VARCHAR(80) NOT NULL)`, `description (TEXT)`, `is_system (BOOLEAN NOT NULL DEFAULT true)`, `created_at`.
- **`permissions`**: `id (UUID PK)`, `code (VARCHAR(80) UNIQUE NOT NULL)` (e.g., `applicant:read`, `internal_note:manage`), `description (TEXT)`.
- **`role_permissions`**: `role_id (UUID FK -> roles.id ON DELETE CASCADE)`, `permission_id (UUID FK -> permissions.id ON DELETE CASCADE)`, `PK(role_id, permission_id)`.
- **`user_roles`**: `user_id (UUID FK -> users.id ON DELETE CASCADE)`, `role_id (UUID FK -> roles.id ON DELETE RESTRICT)`, `assigned_by (UUID FK -> users.id NULL)`, `assigned_at (TIMESTAMPTZ NOT NULL DEFAULT now())`, `PK(user_id, role_id)`.

#### `sessions`
| Column | Type | Nullable | Default / Constraint | Purpose |
|---|---|---|---|---|
| `id` | `UUID` | NO | `PK` | Session ID |
| `user_id` | `UUID` | NO | `FK -> users.id ON DELETE CASCADE` | Owner |
| `refresh_token_hash` | `VARCHAR(128)` | NO | `UNIQUE` | SHA-256 of opaque refresh token |
| `csrf_token_hash` | `VARCHAR(128)` | NO | — | Bound CSRF token hash |
| `mfa_verified` | `BOOLEAN` | NO | `false` | Step-up MFA verified |
| `ip_hash` | `VARCHAR(64)` | YES | — | Salted hash of client IP |
| `user_agent_hash` | `VARCHAR(64)` | YES | — | Fingerprinting without raw PII |
| `expires_at` | `TIMESTAMPTZ` | NO | — | Absolute expiry |
| `revoked_at` | `TIMESTAMPTZ` | YES | — | Explicit revocation |
| `replaced_by_session_id` | `UUID` | YES | `FK -> sessions.id` | Refresh rotation tracking |
| `created_at` | `TIMESTAMPTZ` | NO | `now()` | Issued timestamp |

#### `user_mfa_methods`, `auth_tokens`, `login_attempts`
- **`user_mfa_methods`**: `id (UUID PK)`, `user_id (UUID FK -> users.id ON DELETE CASCADE)`, `method_type (mfa_type_enum NOT NULL)`, `secret_ciphertext (TEXT NOT NULL)` (encrypted at app layer via KMS/Fernet), `is_active (BOOLEAN NOT NULL DEFAULT true)`, `last_used_at (TIMESTAMPTZ NULL)`, `created_at`.
- **`auth_tokens`**: `id (UUID PK)`, `user_id (UUID FK -> users.id ON DELETE CASCADE)`, `token_type (auth_token_type_enum NOT NULL)`, `token_hash (VARCHAR(128) UNIQUE NOT NULL)`, `expires_at (TIMESTAMPTZ NOT NULL)`, `consumed_at (TIMESTAMPTZ NULL)`, `created_at`.
- **`login_attempts`**: `id (UUID PK)`, `email_normalized (VARCHAR(320) NOT NULL)`, `user_id (UUID FK -> users.id NULL)`, `ip_hash (VARCHAR(64) NOT NULL)`, `succeeded (BOOLEAN NOT NULL)`, `failure_reason (VARCHAR(64) NULL)`, `attempted_at (TIMESTAMPTZ NOT NULL DEFAULT now())`.

---

### 3.2 Applicant & Intake Tables

#### `applicants`
| Column | Type | Nullable | Default / Constraint | Purpose |
|---|---|---|---|---|
| `id` | `UUID` | NO | `PK` | Applicant ID |
| `user_id` | `UUID` | YES | `UNIQUE FK -> users.id` | Linked portal login (nullable before conversion) |
| `assigned_consultant_id` | `UUID` | YES | `FK -> users.id` | Primary consultant scope (`docs/06`) |
| `full_name` | `VARCHAR(160)` | NO | — | Applicant legal/contact name |
| `email_normalized` | `VARCHAR(320)` | NO | `UNIQUE` | Primary contact email |
| `phone` | `VARCHAR(40)` | YES | — | E.164 or formatted phone |
| `country_of_residence` | `VARCHAR(2)` | YES | — | ISO-3166 alpha-2 |
| `preferred_timezone` | `VARCHAR(64)` | NO | `'Australia/Melbourne'` | IANA timezone |
| `preferred_contact_method` | `VARCHAR(32)` | YES | — | `EMAIL`, `PHONE` |
| `status` | `applicant_status_enum` | NO | `'PROSPECT'` | Profile state |
| `legal_hold` | `BOOLEAN` | NO | `false` | Retention override (`ADR-012`) |
| `retention_until` | `TIMESTAMPTZ` | YES | — | Configurable retention date |
| `deleted_at` | `TIMESTAMPTZ` | YES | — | Soft-delete / disposal marker |
| `created_at`, `updated_at` | `TIMESTAMPTZ` | NO | `now()` | Audit |

#### `enquiries`
| Column | Type | Nullable | Default / Constraint | Purpose |
|---|---|---|---|---|
| `id` | `UUID` | NO | `PK` | Enquiry ID |
| `applicant_id` | `UUID` | YES | `FK -> applicants.id` | Populated upon conversion or match |
| `assigned_to_user_id` | `UUID` | YES | `FK -> users.id` | Staff owner |
| `enquiry_type` | `enquiry_type_enum` | NO | — | Contact vs Assessment |
| `status` | `enquiry_status_enum` | NO | `'NEW'` | Workflow state |
| `full_name` | `VARCHAR(160)` | NO | — | Submitter name |
| `email_normalized` | `VARCHAR(320)` | NO | — | Submitter email |
| `phone` | `VARCHAR(40)` | YES | — | Submitter phone |
| `preferred_contact_method` | `VARCHAR(32)` | NO | `'EMAIL'` | Contact preference |
| `category` | `VARCHAR(64)` | NO | — | Visa/service category |
| `message` | `TEXT` | YES | — | General enquiry text |
| `source_page` | `VARCHAR(255)` | YES | — | Funnel tracking (no PII) |
| `converted_at` | `TIMESTAMPTZ` | YES | — | Conversion timestamp |
| `converted_by` | `UUID` | YES | `FK -> users.id` | Staff actor |
| `created_at`, `updated_at` | `TIMESTAMPTZ` | NO | `now()` | Audit |

#### `assessments` & `consent_records`
- **`assessments`**: `id (UUID PK)`, `enquiry_id (UUID UNIQUE FK -> enquiries.id ON DELETE CASCADE)`, `applicant_id (UUID FK -> applicants.id NULL)`, `area_of_interest (VARCHAR(64) NOT NULL)`, `location_status (VARCHAR(32) NOT NULL)` (`IN_AUSTRALIA`, `OUTSIDE_AUSTRALIA`), `schema_version (VARCHAR(16) NOT NULL)`, `answers_json (JSONB NOT NULL)` (validated conditional answers; **must not** contain passport numbers), `reviewed_by (UUID FK -> users.id NULL)`, `reviewed_at (TIMESTAMPTZ NULL)`, `created_at`.
- **`consent_records`**: `id (UUID PK)`, `applicant_id (UUID FK -> applicants.id NULL)`, `enquiry_id (UUID FK -> enquiries.id NULL)`, `user_id (UUID FK -> users.id NULL)`, `purpose (VARCHAR(64) NOT NULL)` (`PRIVACY_COLLECTION`, `CONTACT_CONSENT`, `TERMS_ACCEPTANCE`), `policy_version (VARCHAR(32) NOT NULL)`, `consent_text_hash (VARCHAR(64) NOT NULL)`, `granted (BOOLEAN NOT NULL)`, `ip_hash (VARCHAR(64) NULL)`, `consented_at (TIMESTAMPTZ NOT NULL DEFAULT now())`.

---

### 3.3 Case Management Tables

#### `cases`
| Column | Type | Nullable | Default / Constraint | Purpose |
|---|---|---|---|---|
| `id` | `UUID` | NO | `PK` | Case ID |
| `case_reference` | `VARCHAR(32)` | NO | `UNIQUE` | Human-readable ref (e.g., `HM-2026-0001`) |
| `applicant_id` | `UUID` | NO | `FK -> applicants.id` | Owning applicant |
| `assigned_consultant_id` | `UUID` | YES | `FK -> users.id` | Assigned consultant |
| `visa_subclass_code` | `VARCHAR(32)` | NO | — | e.g., `189`, `190`, `482`, `500`, `ART` |
| `title` | `VARCHAR(160)` | NO | — | Matter title |
| `internal_status` | `case_internal_status_enum` | NO | `'ENQUIRY_RECEIVED'` | Staff workflow status |
| `client_visible_status` | `case_client_status_enum` | NO | `'RECEIVED'` | Approved applicant-facing status |
| `legal_hold` | `BOOLEAN` | NO | `false` | Retention override |
| `retention_until` | `TIMESTAMPTZ` | YES | — | Retention target |
| `closed_at` | `TIMESTAMPTZ` | YES | — | Closure instant |
| `created_at`, `updated_at` | `TIMESTAMPTZ` | NO | `now()` | Audit |

#### `case_events`, `internal_notes`, `tasks`, `case_documents`
- **`case_events`**: `id (UUID PK)`, `case_id (UUID FK -> cases.id ON DELETE CASCADE)`, `actor_user_id (UUID FK -> users.id NULL)`, `event_type (VARCHAR(64) NOT NULL)`, `from_status (VARCHAR(64) NULL)`, `to_status (VARCHAR(64) NULL)`, `is_client_visible (BOOLEAN NOT NULL DEFAULT false)`, `summary (VARCHAR(255) NOT NULL)`, `created_at`.
- **`internal_notes`** *(Strictly isolated from applicant APIs per `docs/06` §6)*: `id (UUID PK)`, `case_id (UUID FK -> cases.id NULL)`, `applicant_id (UUID FK -> applicants.id NOT NULL)`, `author_user_id (UUID FK -> users.id NOT NULL)`, `body (TEXT NOT NULL)`, `is_pinned (BOOLEAN NOT NULL DEFAULT false)`, `created_at`, `updated_at`.
- **`tasks`**: `id (UUID PK)`, `case_id (UUID FK -> cases.id NULL)`, `applicant_id (UUID FK -> applicants.id NULL)`, `assigned_to_user_id (UUID FK -> users.id NULL)`, `created_by_user_id (UUID FK -> users.id NOT NULL)`, `title (VARCHAR(160) NOT NULL)`, `description (TEXT NULL)`, `status (task_status_enum NOT NULL DEFAULT 'OPEN')`, `priority (task_priority_enum NOT NULL DEFAULT 'MEDIUM')`, `due_at (TIMESTAMPTZ NULL)`, `completed_at (TIMESTAMPTZ NULL)`, `created_at`, `updated_at`.
- **`case_documents`**: `case_id (UUID FK -> cases.id ON DELETE CASCADE)`, `document_id (UUID FK -> documents.id ON DELETE CASCADE)`, `linked_by (UUID FK -> users.id NOT NULL)`, `linked_at (TIMESTAMPTZ NOT NULL DEFAULT now())`, `PK(case_id, document_id)`.

---

### 3.4 Document Management Tables

#### `document_requests`
`id (UUID PK)`, `applicant_id (UUID FK -> applicants.id NOT NULL)`, `case_id (UUID FK -> cases.id NULL)`, `requested_by_user_id (UUID FK -> users.id NOT NULL)`, `category (doc_category_enum NOT NULL)`, `title (VARCHAR(160) NOT NULL)`, `instructions (TEXT NULL)`, `status (doc_request_status_enum NOT NULL DEFAULT 'REQUESTED')`, `due_at (TIMESTAMPTZ NULL)`, `rejection_reason (TEXT NULL)`, `created_at`, `updated_at`.

#### `documents`
| Column | Type | Nullable | Default / Constraint | Purpose |
|---|---|---|---|---|
| `id` | `UUID` | NO | `PK` | Document ID |
| `applicant_id` | `UUID` | NO | `FK -> applicants.id` | Data owner |
| `case_id` | `UUID` | YES | `FK -> cases.id` | Optional primary case |
| `document_request_id` | `UUID` | YES | `FK -> document_requests.id` | Request linkage |
| `uploaded_by` | `UUID` | NO | `FK -> users.id` | Uploader |
| `original_filename` | `VARCHAR(255)` | NO | — | Display only (never used in S3 key) |
| `object_key` | `VARCHAR(255)` | NO | `UNIQUE` | Server-generated UUID path (`quarantine/<uuid>` / `clean/<uuid>`) |
| `content_type` | `VARCHAR(128)` | NO | — | Validated MIME |
| `file_size` | `BIGINT` | NO | `CHECK (file_size > 0)` | Bytes |
| `checksum` | `VARCHAR(64)` | YES | — | SHA-256 hex digest verified post-upload |
| `document_category` | `doc_category_enum` | NO | — | Document category |
| `scan_status` | `doc_scan_status_enum` | NO | `'PENDING_UPLOAD'` | Malware/signature gate |
| `document_status` | `doc_status_enum` | NO | `'PENDING_UPLOAD'` | Availability state |
| `is_client_visible` | `BOOLEAN` | NO | `true` | Staff can hide internal/rejected artifacts |
| `legal_hold` | `BOOLEAN` | NO | `false` | Retention override |
| `retention_until` | `TIMESTAMPTZ` | YES | — | Retention target |
| `created_at`, `updated_at` | `TIMESTAMPTZ` | NO | `now()` | Audit |

#### `document_versions`, `document_scan_results`, `document_access_logs`
- **`document_versions`**: `id (UUID PK)`, `document_id (UUID FK -> documents.id ON DELETE CASCADE)`, `version_number (INTEGER NOT NULL)`, `object_key (VARCHAR(255) UNIQUE NOT NULL)`, `checksum (VARCHAR(64) NOT NULL)`, `file_size (BIGINT NOT NULL)`, `uploaded_by (UUID FK -> users.id NOT NULL)`, `created_at`, `UNIQUE(document_id, version_number)`.
- **`document_scan_results`**: `id (UUID PK)`, `document_id (UUID FK -> documents.id ON DELETE CASCADE)`, `scanner_name (VARCHAR(64) NOT NULL)`, `scanner_version (VARCHAR(64) NULL)`, `signature_verified (BOOLEAN NOT NULL)`, `malware_detected (BOOLEAN NOT NULL)`, `result_code (VARCHAR(64) NOT NULL)`, `scanned_at (TIMESTAMPTZ NOT NULL DEFAULT now())`.
- **`document_access_logs`**: `id (UUID PK)`, `document_id (UUID FK -> documents.id NOT NULL)`, `actor_user_id (UUID FK -> users.id NOT NULL)`, `action (VARCHAR(32) NOT NULL)` (`INIT_UPLOAD`, `COMPLETE_UPLOAD`, `PRESIGN_DOWNLOAD`, `REJECT`, `DELETE`), `outcome (VARCHAR(16) NOT NULL)` (`ALLOW`, `DENY`), `ip_hash (VARCHAR(64) NULL)`, `occurred_at (TIMESTAMPTZ NOT NULL DEFAULT now())`. *(No presigned URLs stored!)*

---

### 3.5 Appointment & Webhook Tables

#### `consultation_types`
`id (UUID PK)`, `code (VARCHAR(40) UNIQUE NOT NULL)`, `name (VARCHAR(120) NOT NULL)`, `duration_minutes (INTEGER NOT NULL CHECK (duration_minutes > 0))`, `provider_event_type_id (VARCHAR(128) NULL)`, `is_publicly_bookable (BOOLEAN NOT NULL DEFAULT true)`, `is_active (BOOLEAN NOT NULL DEFAULT true)`, `created_at`, `updated_at`.

#### `appointments`
| Column | Type | Nullable | Default / Constraint | Purpose |
|---|---|---|---|---|
| `id` | `UUID` | NO | `PK` | Appointment ID |
| `applicant_id` | `UUID` | YES | `FK -> applicants.id` | Linked applicant |
| `enquiry_id` | `UUID` | YES | `FK -> enquiries.id` | Linked enquiry |
| `case_id` | `UUID` | YES | `FK -> cases.id` | Optional case |
| `consultant_user_id` | `UUID` | YES | `FK -> users.id` | Assigned consultant |
| `consultation_type_id` | `UUID` | NO | `FK -> consultation_types.id` | Consultation category |
| `rescheduled_from_id` | `UUID` | YES | `FK -> appointments.id` | Reschedule lineage |
| `provider` | `VARCHAR(32)` | NO | `'INTERNAL'` (placeholder; `ADR-004` OPEN) | Scheduling provider (`ADR-004` remains OPEN) |
| `provider_booking_id` | `VARCHAR(128)` | YES | `UNIQUE (provider, provider_booking_id)` | Prevents duplicate bookings (`docs/08` §7) |
| `idempotency_key` | `VARCHAR(128)` | YES | `UNIQUE` | Client/server booking idempotency |
| `status` | `appointment_status_enum` | NO | `'PENDING'` | Authoritative status |
| `starts_at` | `TIMESTAMPTZ` | NO | — | UTC instant |
| `ends_at` | `TIMESTAMPTZ` | NO | `CHECK (ends_at > starts_at)` | UTC instant |
| `applicant_timezone` | `VARCHAR(64)` | NO | — | IANA TZ (e.g., `Asia/Karachi`) |
| `consultant_timezone` | `VARCHAR(64)` | NO | `'Australia/Melbourne'` | IANA TZ |
| `meeting_mode` | `meeting_mode_enum` | NO | `'ONLINE_VIDEO'` | Format |
| `created_at`, `updated_at` | `TIMESTAMPTZ` | NO | `now()` | Audit |

#### `appointment_events`, `meeting_details`, `appointment_reminders`, `webhook_events`
- **`appointment_events`**: `id (UUID PK)`, `appointment_id (UUID FK -> appointments.id ON DELETE CASCADE)`, `actor_user_id (UUID FK -> users.id NULL)`, `event_type (VARCHAR(40) NOT NULL)`, `reason (TEXT NULL)`, `payload_json (JSONB NULL)`, `occurred_at (TIMESTAMPTZ NOT NULL DEFAULT now())`.
- **`meeting_details`**: `id (UUID PK)`, `appointment_id (UUID UNIQUE FK -> appointments.id ON DELETE CASCADE)`, `meeting_provider (VARCHAR(32) NOT NULL)`, `meeting_reference (VARCHAR(128) NULL)`, `join_url_ciphertext (TEXT NULL)` (never exposed publicly), `office_location (VARCHAR(255) NULL)`, `updated_at`.
- **`appointment_reminders`**: `id (UUID PK)`, `appointment_id (UUID FK -> appointments.id ON DELETE CASCADE)`, `reminder_type (VARCHAR(32) NOT NULL)` (`24H_BEFORE`, `1H_BEFORE`), `scheduled_for (TIMESTAMPTZ NOT NULL)`, `status (delivery_status_enum NOT NULL DEFAULT 'QUEUED')`, `sent_at (TIMESTAMPTZ NULL)`, `UNIQUE(appointment_id, reminder_type)`.
- **`webhook_events`**: `id (UUID PK)`, `provider (VARCHAR(32) NOT NULL)`, `provider_event_id (VARCHAR(160) NOT NULL)`, `event_type (VARCHAR(80) NOT NULL)`, `signature_valid (BOOLEAN NOT NULL)`, `status (webhook_status_enum NOT NULL DEFAULT 'RECEIVED')`, `payload_sha256 (VARCHAR(64) NOT NULL)`, `raw_payload (JSONB NOT NULL)`, `error_message (TEXT NULL)`, `received_at (TIMESTAMPTZ NOT NULL DEFAULT now())`, `processed_at (TIMESTAMPTZ NULL)`, `UNIQUE(provider, provider_event_id)`.

---

### 3.6 Communications, Audit & Async Operations Tables

- **`messages`** *(Applicant-visible thread only; distinct from `internal_notes`)*: `id (UUID PK)`, `applicant_id (UUID FK -> applicants.id NOT NULL)`, `case_id (UUID FK -> cases.id NULL)`, `sender_user_id (UUID FK -> users.id NOT NULL)`, `body (TEXT NOT NULL)`, `read_by_applicant_at (TIMESTAMPTZ NULL)`, `read_by_staff_at (TIMESTAMPTZ NULL)`, `created_at`.
- **`notifications`**: `id (UUID PK)`, `user_id (UUID FK -> users.id NOT NULL)`, `applicant_id (UUID FK -> applicants.id NULL)`, `channel (notification_channel_enum NOT NULL)`, `template_code (VARCHAR(64) NOT NULL)`, `subject (VARCHAR(200) NULL)`, `status (delivery_status_enum NOT NULL DEFAULT 'QUEUED')`, `attempts (INTEGER NOT NULL DEFAULT 0)`, `provider_message_id (VARCHAR(160) NULL)`, `read_at (TIMESTAMPTZ NULL)`, `last_error (TEXT NULL)`, `created_at`, `sent_at (TIMESTAMPTZ NULL)`.
- **`audit_logs`** *(Append-only from application role — revoke `UPDATE`/`DELETE` in DB migration)*: `id (UUID PK)`, `actor_user_id (UUID FK -> users.id NULL)`, `actor_role (VARCHAR(40) NULL)`, `action (VARCHAR(80) NOT NULL)`, `resource_type (VARCHAR(64) NOT NULL)`, `resource_id (UUID NULL)`, `outcome (VARCHAR(16) NOT NULL)`, `correlation_id (UUID NULL)`, `ip_hash (VARCHAR(64) NULL)`, `metadata_json (JSONB NOT NULL DEFAULT '{}')` *(sanitized — zero passports, tokens, or presigned URLs)*, `occurred_at (TIMESTAMPTZ NOT NULL DEFAULT now())`.
- **`background_jobs`**: `id (UUID PK)`, `job_type (VARCHAR(64) NOT NULL)`, `idempotency_key (VARCHAR(128) UNIQUE NULL)`, `payload_json (JSONB NOT NULL)`, `status (delivery_status_enum NOT NULL DEFAULT 'QUEUED')`, `attempts (INTEGER NOT NULL DEFAULT 0)`, `last_error (TEXT NULL)`, `scheduled_for (TIMESTAMPTZ NOT NULL DEFAULT now())`, `completed_at (TIMESTAMPTZ NULL)`, `created_at`.

---

## 4. Critical Index Strategy

| Table | Index | Rationale |
|---|---|---|
| `users` | `UNIQUE (email_normalized)` | Fast login lookup |
| `sessions` | `(user_id, revoked_at, expires_at)` | Active session validation & revocation |
| `login_attempts` | `(email_normalized, attempted_at DESC)`, `(ip_hash, attempted_at DESC)` | Rate limiting & anomaly detection |
| `applicants` | `UNIQUE (email_normalized)`, `(assigned_consultant_id, status)` | Staff queue & duplicate detection |
| `enquiries` | `(status, created_at DESC)`, `(email_normalized)` | Triage queue |
| `cases` | `(applicant_id, internal_status)`, `(assigned_consultant_id, internal_status)` | Portal & consultant dashboard |
| `internal_notes` | `(applicant_id, created_at DESC)`, `(case_id, created_at DESC)` | Staff case view |
| `documents` | `(applicant_id, document_status)`, `(case_id, document_category)`, `UNIQUE (object_key)` | Vault queries & scan worker |
| `document_access_logs` | `(document_id, occurred_at DESC)` | Compliance audit |
| `appointments` | `(consultant_user_id, starts_at)`, `(applicant_id, starts_at DESC)`, `UNIQUE (provider, provider_booking_id)` | Calendar & idempotency |
| `webhook_events` | `UNIQUE (provider, provider_event_id)`, `(status, received_at)` | Replay protection & retry |
| `audit_logs` | `(occurred_at DESC)`, `(resource_type, resource_id)`, `(actor_user_id, occurred_at DESC)` | Security audit queries |

---

## 5. Planned Alembic Migration Sequence

1. **`0001_extensions_and_enums`**: Enable `pgcrypto` (if needed for `gen_random_uuid()`), create all PostgreSQL `ENUM` types.
2. **`0002_identity_and_rbac`**: Create `users`, `roles`, `permissions`, `role_permissions`, `user_roles`, `sessions`, `user_mfa_methods`, `auth_tokens`, `login_attempts`; seed baseline roles & permission catalog.
3. **`0003_applicants_and_intake`**: Create `applicants`, `enquiries`, `assessments`, `consent_records`.
4. **`0004_cases_notes_and_tasks`**: Create `cases`, `case_events`, `internal_notes`, `tasks`.
5. **`0005_documents_and_vault`**: Create `document_requests`, `documents`, `case_documents`, `document_versions`, `document_scan_results`, `document_access_logs`.
6. **`0006_appointments_and_webhooks`**: Create `consultation_types`, `appointments`, `appointment_events`, `meeting_details`, `appointment_reminders`, `webhook_events`.
7. **`0007_communications_audit_jobs`**: Create `messages`, `notifications`, `audit_logs` (with DB privilege restrictions preventing app `UPDATE`/`DELETE`), `background_jobs`.

---

## 6. Retention & Deletion Model (`ADR-012` Ready)

- Do **not** auto-purge records on a hardcoded 7-year timer until legal/OMARA counsel signs off on `ADR-012`.
- All applicant, case, and document records include `legal_hold` and `retention_until` fields so automated archival/disposal jobs respect legal holds and configurable retention policies once approved.
- Audit logs and consent records remain immutable/append-only with separate archival policy.
