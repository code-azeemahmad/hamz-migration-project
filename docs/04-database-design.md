# Database Design — PostgreSQL

## 1. Principles
- PostgreSQL is the authoritative source for structured business data.
- Use UUID identifiers for externally addressable records.
- Enforce foreign keys, unique constraints, check constraints and transactions.
- Use Alembic for schema migrations.
- Store appointment instants as `TIMESTAMPTZ`/UTC and preserve IANA timezone identifiers.
- Keep document bytes in S3; store metadata and access relationships in PostgreSQL.
- Avoid putting sensitive identifiers in object keys.
- Index real query paths and validate with query plans.

## 2. Initial domain entities
### Identity and access
`users`, `roles`, `permissions`, `user_roles`, `sessions`, `login_attempts`.

### Applicant and sales intake
`applicants`, `enquiries`, `assessments`, `consent_records`.

### Case management
`cases`, `case_events`, `internal_notes`, `tasks`, `case_documents`.

### Documents
`documents`, `document_versions`, `document_access_logs`, `document_scan_results`.

### Appointments
`appointments`, `appointment_events`, `meeting_details`, `appointment_reminders`, `webhook_events`.

### Communications and operations
`messages`, `notifications`, `audit_logs`, `background_jobs`.

These are conceptual table candidates, not a final migration-ready schema.

## 3. Relationship direction
- User identity may be linked to an applicant profile.
- An applicant can have multiple enquiries, assessments, cases, appointments and messages.
- A case can have events, tasks, internal notes and linked documents.
- A document has an owner/applicant, optional case, uploader and versions/scan/access history.
- An appointment has provider identifiers and a history of changes.
- Webhook events are persisted for idempotent processing.
- Consent evidence is recorded with purpose, wording/version, timestamp and actor.

## 4. Document metadata
Candidate fields:
- `id UUID`
- `applicant_id UUID`
- `case_id UUID NULL`
- `uploaded_by UUID`
- `original_filename`
- `object_key UNIQUE`
- `content_type`
- `file_size`
- `checksum`
- `document_category`
- `scan_status`
- `document_status`
- `created_at`, `updated_at`

Add versioning, scanning, access and retention records. Use random UUID-based object keys, not filenames, names or passport numbers.

## 5. Important constraints
- Unique external provider booking/event IDs.
- Prevent duplicate webhook processing.
- Enforce ownership and tenant/resource scope in service logic and, where appropriate, database constraints or row-level policies.
- Separate internal notes from applicant-visible messages at the schema and API level.
- Do not let applicants update roles, permission assignments, audit records or protected workflow fields.
- Use transactions for enquiry conversion, booking reconciliation and multi-record operations.

## 6. Index candidates
- Applicant email (with privacy-aware normalisation policy)
- Applicant status
- Case status and applicant
- Appointment start time and consultant
- Document applicant/case identifiers
- Unique webhook provider event ID
- Foreign keys and common list/filter combinations

Final indexes should follow actual query patterns.

## 7. Migration policy
All schema changes use reviewed Alembic migrations. Production migrations are controlled deployment steps with backup verification, backward compatibility planning, smoke tests and rollback/forward-fix strategy. Never assume an application rollback safely reverses a database migration.

## 8. Migration-ready ERD & schema specification
The reviewed Entity-Relationship Diagram, PostgreSQL enumerations, full column definitions, nullability, constraints, indexes, retention/legal-hold hooks and Alembic migration sequence for Phase 1 (`HM-004`) are specified in [04a-erd-and-schema-spec.md](file:///home/ubuntu/projects/hamz-migration-project/docs/04a-erd-and-schema-spec.md). Production schema implementation remains gated on Phase 1 owner sign-off of open compliance/retention decisions (`ADR-012`).
