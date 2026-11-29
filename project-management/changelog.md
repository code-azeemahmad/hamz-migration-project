# Changelog

All notable documentation and project changes should be recorded here.

## 2026-11-29 (WP13 — Communications, Queued Notifications & Background Jobs Engine)
- Completed implementation of **WP13 (HM-017)**: Durable, local-first transactional notification outbox and background job engine.
- **Alembic Database Migration (`0009_delivery_status_cancelled`):**
  - Added `'CANCELLED'` status value to PostgreSQL `delivery_status_enum` to support clean annulment of scheduled 24-hour appointment reminders when an appointment is cancelled.
  - Executed cleanly via `MIGRATION_DATABASE_URL` as database owner `hamz_migration`.
- **Communications Package & Pluggable Email Providers (`backend/app/communications/`):**
  - Defined `EmailMessage`, `EmailDeliveryResult`, and abstract `EmailProvider` protocol in `base.py`.
  - Implemented `LocalFilesystemEmailProvider` in `local_email.py`: writes RFC 822 / HTML preview files to `backend/storage/emails/` with strict POSIX `0700` directory and `0600` file permissions; maintains zero cloud spend ($0.00 AWS).
  - Implemented `AmazonSESEmailProvider` stub in `ses_email.py`: fails closed locally with HTTP 501 `AWS_SES_NOT_AUTHORIZED` until Phase 1 Exit Gate is passed.
  - Implemented `EmailTemplateEngine` in `templates.py`: supports all 7 required notification templates (`APPOINTMENT_CONFIRMATION`, `APPOINTMENT_REMINDER_24H`, `APPOINTMENT_RESCHEDULED`, `APPOINTMENT_CANCELLED`, `DOCUMENT_REQUESTED`, `AUTH_VERIFICATION`, `AUTH_PASSWORD_RESET`).
  - Integrated anti-XSS HTML escaping on all user-supplied template parameters and dual-timezone formatting for Melbourne (`Australia/Melbourne`, AEDT/AEST) and Pakistan (`Asia/Karachi`, PKT).
  - Implemented `EmailProviderFactory` in `factory.py`.
- **Transactional Outbox Repositories & Services (`backend/app/repositories/`, `backend/app/services/`):**
  - Implemented `NotificationRepository`: handles `create_notification()`, `create_background_job()`, `claim_queued_jobs()` (with `SELECT ... FOR UPDATE SKIP LOCKED`), `claim_queued_reminders()` (with `SKIP LOCKED`), `list_for_applicant()`, `get_queue_stats()`, and reminder cancellation.
  - Implemented `NotificationService`: provides `enqueue_email_notification()`, `schedule_appointment_24h_reminder()`, `cancel_appointment_reminders()`, `list_applicant_notifications()`, `mark_as_read()`, and `get_queue_stats()`.
- **Business Event Transactional Outbox Wiring:**
  - `AppointmentService.book_appointment()`: Atomically commits booking + `APPOINTMENT_CONFIRMATION` notification + immediate job + 24-hour reminder (`24_HOUR_EMAIL`) scheduled at `starts_at - 24 hours`.
  - `AppointmentService.reschedule_appointment()`: Atomically commits reschedule + `APPOINTMENT_RESCHEDULED` notification + updates the pending 24-hour reminder schedule in `background_jobs`.
  - `AppointmentService.cancel_appointment()`: Atomically commits cancellation + `APPOINTMENT_CANCELLED` notification + marks pending 24-hour reminder jobs as `CANCELLED`.
  - `DocumentService.create_document_request()`: Atomically commits document request + `DOCUMENT_REQUESTED` notification.
  - `AuthTokenService`: Atomically commits verification and password reset tokens + outbox notifications (`AUTH_VERIFICATION`, `AUTH_PASSWORD_RESET`).
- **Background Worker Engine (`backend/app/jobs/worker.py`):**
  - Implemented `BackgroundJobRunner`: processes batches of pending jobs and appointment reminders.
  - Enforces concurrency safety across multiple workers using PostgreSQL `SELECT ... FOR UPDATE SKIP LOCKED`.
  - Implemented exponential backoff retry policy ($30 \times 2^{\text{attempts}}$ seconds) up to a maximum of 3 attempts.
  - Implemented dead-letter queue isolation: transitions failed jobs to `DEAD_LETTER` with `last_error` recorded, updating the corresponding `Notification` to `FAILED`.
  - Implemented CLI runner `run_worker_loop()` supporting both `--once` single-sweep and continuous polling modes.
- **REST API Endpoints (`backend/app/api/v1/`):**
  - `GET /api/v1/applicant/notifications`: Lists applicant's notifications (ownership enforced; IDOR protected).
  - `PATCH /api/v1/applicant/notifications/{id}/read`: Marks notification as read (ownership verified; CSRF enforced).
  - `GET /api/v1/admin/jobs/status`: Returns queue backlog, sent, and dead-letter counts.
  - `POST /api/v1/admin/jobs/sweep`: Triggers an on-demand worker sweep (requires `task:manage` permission and CSRF).
  - Mounted routers in `backend/app/api/v1/router.py`. Rebuilt and restarted `hamz-local-backend` container.
- **Next.js BFF Integration & UI Components (`frontend/`):**
  - Created BFF Route Handlers:
    - `/api/applicant/notifications`
    - `/api/applicant/notifications/[id]/read`
    - `/api/admin/jobs/status`
    - `/api/admin/jobs/sweep`
  - Extended typed SDK client `bffClient` (`frontend/lib/bff-client.ts`) with `listApplicantNotifications()`, `markNotificationRead()`, `getBackgroundJobsStatus()`, and `sweepBackgroundJobs()`.
  - Integrated notifications into `ApplicantPortalPrototype` with unread badge counter and "Mark as Read" action.
  - Integrated queue metrics cards and "Trigger Worker Sweep" button into `AdminCommandCenterPrototype`.
- **Verification Evidence:**
  - Backend: 70/70 pytest tests passing against PostgreSQL 16 (15 tests in `backend/tests/test_wp13_notifications.py`).
  - Frontend: 67/67 Vitest tests passing across 8 test suites (including 5 new tests in `frontend/tests/bff-notifications.test.ts`).
  - Code Quality: `ruff check` (clean), `ruff format` (91 files clean), `mypy` (94 source files in `app`, 0 errors), Next.js `typecheck` (clean), ESLint (0 errors, 0 warnings), Next.js production build passing (58 static/prerendered routes).
  - Zero commits or pushes; Phase 1 Exit Gate remains `BLOCKED`; $0 AWS spend.

## 2026-11-29 (WP12B — Scheduling Security & Integration Remediation)
- Resolved all 6 findings from the independent WP12A acceptance audit (`DEF-WP12-01` through `DEF-WP12-06`).
- **DEF-WP12-01 & DEF-WP12-02 (Consultant Authorization & Meeting URL Decryption Gating):**
  - Refactored `get_appointment()`, `cancel_appointment()`, and `reschedule_appointment()` in `backend/app/services/appointment_service.py`.
  - Scoped consultant capabilities strictly to assigned appointments (`appt.consultant_user_id == principal.user.id`). Unassigned consultants attempting to inspect, cancel, or reschedule an appointment receive HTTP 403 `FORBIDDEN`.
  - Decrypting meeting URL ciphertext (`join_url_ciphertext`) occurs strictly inside `_to_appointment_response()` **after** authorization checks pass, completely eliminating unauthorized exposure of Google Meet credentials.
  - Global override privileges are preserved strictly for `super_admin` and `operations_staff`.
- **DEF-WP12-03 (Live Public Consultation Booking BFF Integration):**
  - Replaced prototype mock slot dictionary in `frontend/components/public/consultation-booking-flow.tsx` with live data fetching from Next.js Route Handlers `/api/public/booking/consultation-types` and `/api/public/booking/slots`.
  - Added dynamic 14-day date picker, dual-timezone display (`Australia/Melbourne` / `Asia/Karachi`), loading skeleton states, error banners with retry buttons, and empty slot availability notices.
  - Preserved ADR-016 compliance: public file upload removed; booking reservation completed via authenticated Applicant Portal.
- **DEF-WP12-04 (Safe Consultant Selection & Availability Validation):**
  - Removed unsafe arbitrary fallback (`consultants[0]`).
  - Added `_find_eligible_consultant()` and `_validate_consultant_for_booking()` in `AppointmentService`.
  - Validates consultant active status, Google calendar sync freshness (`is_calendar_sync_fresh`), active availability rules (`ConsultantAvailabilityRule`), absence of blackouts (`ConsultantBlackout`), external busy blocks (`ExternalCalendarBusyBlock`), and internal booking conflicts.
  - Returns HTTP 503 `CALENDAR_SYNC_STALE` on stale external sync, HTTP 409 `BOOKING_CONFLICT` on blackouts/busy blocks, and HTTP 409 `NO_CONSULTANTS_AVAILABLE` when no eligible consultant exists.
- **DEF-WP12-05 (Hermetic Frontend Integration Tests):**
  - Updated `frontend/tests/bff-appointments-integration.test.ts` to provision dedicated synthetic consultant identities with weekly availability rules and select slots >= 48 hours in the future (`Date.now() + 3 * 86400000`).
  - Completely eliminated non-deterministic slot collisions and false-positive 24-hour notice failures across repeated test executions (verified 3/3 consecutive passing runs).
- **DEF-WP12-06 (Configurable Minimum Booking Notice):**
  - Added `min_booking_notice_hours: int = Field(default=2, ge=0, le=168)` to `Settings` in `backend/app/core/config.py`.
  - Wired into `AvailabilityService` and `AppointmentService` for booking and reschedule validations.
  - Documented as an unratified technical default pending formal Project Owner ratification under `LBV-07`.
- **Verification Evidence:**
  - Backend: 55/55 pytest tests passing against PostgreSQL 16 (12 appointment tests in `backend/tests/test_wp12_appointments.py`).
  - Frontend: 62/62 Vitest tests passing (3 consecutive runs), TypeScript typecheck clean, ESLint clean, Next.js production build passing (55 static/prerendered routes).
  - Ruff check & format clean (100 files clean), Mypy clean (81 source files in `app`, 0 errors).
  - Zero commits or pushes; Phase 1 Exit Gate remains `BLOCKED`; $0 AWS spend.

## 2026-11-28 (WP12 — Appointment Scheduling, Timezone-Safe Booking & Google Calendar Integration)
- Implemented complete, local-first appointment scheduling engine and two-way Google Calendar integration (`HM-015`, `HM-016`).
- **PostgreSQL Appointment Schema:** Leveraged existing PostgreSQL 16 schema (`appointments`, `consultation_types`, `consultant_availability_rules`, `consultant_blackouts`, `meeting_details`, `appointment_events`, `external_calendar_connections`, `external_calendar_busy_blocks`, `appointment_external_events`).
- **Timezone-Safe Slot Generation:** Implemented `AvailabilityService` (`backend/app/services/availability_service.py`) using Python standard library `zoneinfo.ZoneInfo` for robust daylight-saving transitions (handling Melbourne AEDT/AEST and Karachi PKT). Subtracted consultant availability rules, blackouts, existing appointments with buffers (`INITIAL_30` = 30m, `STRATEGY_60` = 60m; 0m pre, 15m post), external busy blocks, minimum notice period (2 hours), and enforced fail-closed calendar sync staleness checks (15m SLA).
- **Concurrency & GiST Exclusion Handling:** Implemented `AppointmentService.book_appointment()` (`backend/app/services/appointment_service.py`) with PostgreSQL `btree_gist` exclusion constraint `ex_appointments_no_buffered_overlap` (`23P01` / `ExclusionViolation` caught via nested transaction savepoint and mapped to HTTP 409 `BOOKING_CONFLICT`), `SELECT ... FOR UPDATE` row locks, and `idempotency_key` deduplication.
- **Strict 24-Hour Notice Enforcement:** Enforced strict 24-hour backend notice cutoff for applicant self-service cancellations and reschedules (`starts_at - now < 24h` raises HTTP 422 `LATE_CANCELLATION_DISALLOWED` / `LATE_RESCHEDULE_DISALLOWED`), with staff/admin override bypass for exceptional cases.
- **Mock Google Calendar & Meet Integration:** Built pluggable `CalendarProvider` and `MeetingProvider` protocols (`backend/app/calendar/base.py`), deterministic `MockGoogleMeetProvider` (`https://meet.google.com/xxx-yyyy-zzz`), and stateful `MockGoogleCalendarProvider` (`backend/app/calendar/mock_google.py`). Implemented `CalendarSyncService` (`backend/app/calendar/sync_service.py`) enforcing fail-closed sync status, ODR-002 Option A external deletion policy (detects external deletion, keeps appointment `CONFIRMED`, automatically recreates external event, increments `recreation_count`, and writes audit log), and meeting URL encryption via `LocalFernetEncryptor`.
- **FastAPI Endpoints:** Created 4 routers (`backend/app/api/v1/appointments.py`): public discovery (`/public/booking/*`), applicant appointments (`/applicant/appointments/*`), consultant workspace (`/consultant/*`), and admin management (`/admin/appointments/*`).
- **Next.js 14 BFF & UI:** Created 10 Next.js BFF Route Handlers, updated typed `bffClient` SDK, wired live appointments into `ApplicantPortalPrototype` (with dual timezone display, Google Meet links, and self-service cancellation), and updated `AdminCommandCenterPrototype` (with appointment queue and calendar sync status/manual trigger banner).
- **Verification Evidence:**
  - Backend: 52/52 pytest tests passing against PostgreSQL 16 (including 9 comprehensive appointment suites in `backend/tests/test_wp12_appointments.py`).
  - Frontend: 62/62 Vitest tests passing (including 11 end-to-end BFF integration tests in `frontend/tests/bff-appointments-integration.test.ts`).
  - Tooling: Ruff check clean, Ruff format clean, Mypy clean (81 source files in `app`, 0 errors), Next.js typecheck clean, ESLint clean, Next.js production build passing (55 static/prerendered routes).
  - Preserved all prior security foundations; zero AWS spend; Phase 1 Exit Gate remains `BLOCKED`.


## 2026-11-28 (WP11B — Targeted Document Security & Concurrency Remediation)
- Resolved defects from independent WP11A acceptance audit (`DEF-WP11-01`, `DEF-WP11-02`, `DEF-WP11-04`, `DEF-WP11-05`).
- **DEF-WP11-01 (Consultant Document Listing Authorization Scoping):** Refactored `DocumentService.list_documents_for_admin()` (`backend/app/services/document_service.py`):
  - When `case_id` is supplied by a consultant, the case is verified in PostgreSQL; if not found, returns HTTP 404 (`CASE_NOT_FOUND`); if not assigned to the consultant, returns HTTP 403 (`FORBIDDEN`). If `applicant_id` is passed, it is strictly validated against `case.applicant_id` (returning `[]` if non-matching).
  - When `case_id` is omitted by a consultant, the service queries PostgreSQL for all case IDs assigned to the consultant and scopes the document repository query strictly to `Document.case_id.in_(assigned_case_ids)`. If the consultant has no assigned cases, it returns an empty list `[]` immediately, preventing global document disclosure.
  - Updated `DocumentRepository.list_documents()` (`backend/app/repositories/document_repo.py`) to support `case_ids: Sequence[UUID] | None`.
- **DEF-WP11-02 (Concurrent Version Allocation & Row Locking):** Refactored `DocumentService.upload_new_version()`:
  - Acquired a PostgreSQL row-level lock on the parent document (`select(Document).where(Document.id == document_id).with_for_update()`).
  - Sequentially allocated version numbers within the locked transaction, ensuring concurrent uploads observe committed version numbers and increment monotonically without unique constraint collisions.
  - Added safe compensation and conflict handling: wrapped in `try ... except IntegrityError`, rolling back the transaction, deleting the promoted file in `clean/`, and mapping the error to HTTP 409 Conflict (`VERSION_CONFLICT`).
  - Added multi-threaded concurrent upload test in `backend/tests/test_wp11_documents.py` verifying 5 simultaneous version uploads allocate strictly unique and consecutive versions (2, 3, 4, 5, 6) with 0 collisions.
- **DEF-WP11-05 (Historical Version Download Audit Checksum):** Corrected `DocumentService.download_document()`:
  - When downloading historical versions (`version_number is not None`), the access log and audit record capture the specific historical version's checksum (`v_match.checksum`) and version number, eliminating discrepancies with the master document record.
- **DEF-WP11-04 (Bounded Streaming Upload Size Enforcement):** Added `_read_bounded_upload_file()` in `backend/app/api/v1/documents.py`:
  - Streams upload payloads in 64 KB chunks, immediately raising HTTP 413 (`FILE_TOO_LARGE`) if total bytes exceed `settings.max_upload_size_bytes` (25 MB), preventing excessive memory usage.
- **Architectural Limitations & Legal Qualification:**
  - `DEF-WP11-03`: Documented plaintext-at-rest limitation in local filesystem vault; application-layer envelope encryption or AWS KMS/S3 encryption required before cloud deployment.
  - `DEF-WP11-06`: Documented absence of automated orphan file deletion, proposing a future non-destructive reconciliation worker.
  - Legal Qualification: Explicitly qualified that technical security controls cannot be claimed as Australian Privacy Act 1988 (APP 11) legal compliance without independent review.
- **Verification Evidence:**
  - Backend: 43/43 pytest tests passing against PostgreSQL 16 (including 4 new dedicated WP11B suites: `test_wp11b_consultant_authorization_scoping`, `test_wp11b_concurrent_version_uploads`, `test_wp11b_historical_version_download_checksum`, `test_wp11b_bounded_upload_size_enforcement`).
  - Frontend: 51/51 Vitest tests passing, TypeScript typecheck clean, ESLint clean, Next.js production build passing (49 routes).
  - Ruff check & format clean (91 files), Mypy clean (73 source files in `app`, 0 errors).
  - Zero commits or pushes; Phase 1 Exit Gate remains `BLOCKED`; $0 AWS spend.

## 2026-11-28 (WP11 — Local Private Document Management & Secure Upload Lifecycle)
- Implemented complete, local-first, cloud-portable document management lifecycle for HAMZ Migration (`HM-014`).
- Built storage provider abstraction: `StorageProvider` abstract base class (`backend/app/storage/base.py`) and `LocalFilesystemStorageProvider` (`backend/app/storage/local.py`) storing encrypted/private files under `backend/storage/vault/` with strict directory permissions (`0700` directories, `0600` files), atomic temp-file replace, path traversal defense, and three distinct partitions: `quarantine/`, `clean/`, and `rejected/`. S3 portability preserved via interface.
- Built scanner provider abstraction: `ScannerProvider` abstract base class (`backend/app/scanner/base.py`) and `LocalSignatureAndHeuristicScanner` (`backend/app/scanner/local_scanner.py`) verifying magic byte signatures for PDF (`%PDF-`), PNG, JPEG, and DOCX (`PK\x03\x04`), catching extension/MIME spoofing, enforcing file size limits, detecting the standard EICAR test signature (`INFECTED_EICAR`), and detecting disguised PE/ELF/script executables. Also built `ClamAVScannerProvider` (`backend/app/scanner/clamav.py`) communicating over TCP socket and failing closed on unreachable or timeout.
- Implemented document upload, scanning, promotion, and versioning engine: `DocumentRepository` (`backend/app/repositories/document_repo.py`) and `DocumentService` (`backend/app/services/document_service.py`) providing transactional quarantine-to-clean promotion (`DocStatus.AVAILABLE`, `DocScanStatus.CLEAN`), version bumping with historical version immutability and master pointer updates, compensating cleanup on scanner failures, and tamper-evident append-only access logging (`document_access_logs` with REVOKE UPDATE/DELETE).
- Created versioned FastAPI document endpoints (`backend/app/api/v1/documents.py`):
  - Applicant: `POST /api/v1/applicant/documents/upload` (multipart upload), `POST /api/v1/applicant/documents/{id}/versions` (new version), `GET /api/v1/applicant/documents` (listing), `GET /api/v1/applicant/documents/{id}` (metadata), `GET /api/v1/applicant/documents/{id}/download` (streaming download with `Content-Disposition`, `X-Content-Type-Options: nosniff`, `Cache-Control: no-store`), `GET /api/v1/applicant/documents/requests` (request listing).
  - Admin: `GET /api/v1/admin/documents` (filtered listing), `GET /api/v1/admin/documents/{id}` (detailed view with version history and scan results), `GET /api/v1/admin/documents/{id}/download` (staff download stream), `POST /api/v1/admin/documents/requests` (request creation), `PATCH /api/v1/admin/documents/requests/{id}` (status update).
- Enforced strict authorization and IDOR protection: `assert_applicant_access()` ensures applicants can only access their own documents, and consultants without `super_admin` are restricted to cases assigned to them.
- Updated Next.js same-origin BFF: added binary streaming and multipart proxying support in `lib/server/backend-proxy.ts`, created 8 Next.js Route Handlers (`app/api/applicant/documents/*`, `app/api/admin/documents/*`), typed SDK interfaces and methods in `lib/bff-client.ts`, and added live document upload/download capabilities into `ApplicantPortalPrototype`.
- Added comprehensive automated test suites:
  - `backend/tests/test_wp11_documents.py`: 9 comprehensive test suites covering storage isolation, magic signatures, ClamAV fail-closed, end-to-end upload/download lifecycle, validation rejections, malware quarantine, document versioning, IDOR defense, and document requests.
  - `frontend/tests/bff-documents-integration.test.ts`: 11 Vitest integration tests covering CSRF enforcement on uploads, multipart binary forwarding, document listing, streaming downloads with nosniff/no-store headers, document request workflows, and origin checks.
- Full verification: 39/39 backend pytest tests, 51/51 frontend vitest tests, `ruff check` (clean), `ruff format` (94 files), `mypy` (73 source files, zero errors), Next.js `typecheck`, `eslint`, and production build (49 routes). Phase 1 Exit Gate remains `BLOCKED`; $0 AWS spend.

## 2026-11-28 (ODR-005 — Local-First, Cloud-Portable Infrastructure & WP11 Authorization)
- Recorded Owner Decision Record `ODR-005` in `project-management/decisions.md`: Approved local-first, open-source development strategy for HAMZ Migration with strict infrastructure provider abstraction.
- Established provider interface requirements (`StorageProvider`, `ScannerProvider`, `EmailProvider`, `KeyManagementProvider`, `JobQueueProvider`, `CacheProvider`, `MetricsProvider`) to ensure zero vendor lock-in and a seamless future migration path to AWS (`S3StorageProvider`, Amazon SES, AWS KMS, etc.) without modifying core business logic.
- Explicitly authorized WP11 (Local Private Document Management) using private filesystem vault (`backend/storage/vault/` with `quarantine/` and `clean/` partitions), PostgreSQL document metadata & version tracking (`documents`, `document_versions`, `document_scan_results`, `document_access_logs`), local ClamAV/signature scanning, authenticated upload/download endpoints, RBAC/ownership guards, and synthetic test documents only.
- Updated `docs/02-system-architecture.md` (§7a), `docs/09-document-management.md` (§2a), `project-management/tasks.md` (`HM-014` moved to `IN_PROGRESS`), and `progress.md`. Reaffirmed Phase 1 Exit Gate remains `BLOCKED` and AWS provisioning/deployment/real-PII `NOT AUTHORIZED`.

## 2026-11-28 (WP10B — PostgreSQL Concurrency & Transaction Integrity Remediation)
- Resolved WP10-DEF-01 (Concurrent duplicate enquiry prevention): Established canonical duplicate policy as `(email_normalized, category)` within a 10-minute sliding window; telephone is an optional contact field excluded from duplicate hashing. Added PostgreSQL transaction-level advisory lock (`pg_advisory_xact_lock`) in `backend/app/db/locking.py` derived deterministically from SHA-256 of `intake:{email_normalized}:{category}`. Verified via multi-threaded concurrent test that exactly 1 request succeeds (HTTP 201) and all concurrent duplicates are rejected with HTTP 409 (`DUPLICATE_ENQUIRY`).
- Resolved WP10-DEF-02 (Concurrent case reference allocation): Replaced un-locked `MAX(case_reference)` sequence allocation with annual PostgreSQL transaction-level advisory lock on `case_seq:{year}`. Concurrent case creations generate strictly monotonic sequence numbers (`HM-YYYY-XXXX`) without collisions. Handled unexpected database collisions defensively by mapping `IntegrityError` to HTTP 409 (`CASE_REFERENCE_COLLISION`). Verified with multi-threaded test that 5 concurrent case creations allocate 5 consecutive sequence references with 0 collisions.
- Resolved WP10-DEF-03 (Atomic enquiry conversion): Refactored `convert_enquiry_to_case()` to establish a strict single-transaction boundary. Added `commit: bool = True` parameter to repository methods (`enquiry_repo.py`, `case_repo.py`), allowing intermediate operations to execute with `db.flush()` and commit together in a single `db.commit()` managed by `case_service.py`. If internal note creation or audit logging fails, the entire transaction rolls back cleanly (`db.rollback()`), leaving the database with zero partial state changes.
- Added automated regression test suites in `backend/tests/test_wp10_cases_and_intake.py` (`test_wp10b_concurrent_duplicate_enquiry_prevention`, `test_wp10b_concurrent_case_reference_allocation`, and `test_wp10b_atomic_enquiry_conversion_and_rollback`).
- Updated `docs/05-api-specification.md` (§4b), `docs/07-security-requirements.md` (§9b), `project-management/tasks.md` (`HM-013`), `progress.md`, and `changelog.md`. Full verification: 30/30 backend `pytest` tests, 40/40 frontend `vitest` tests, `ruff check`, `ruff format`, `mypy` (61 files, 0 errors), Next.js `typecheck`, `eslint`, and production build (45 routes). Preserved all prior WP9 security foundations, kept **Phase 1 Exit Gate `BLOCKED`**, and AWS/prod/live-OAuth/real-PII `NOT AUTHORIZED`.

## 2026-11-28 (WP10 — Applicant Intake & Case Management APIs)
- Implemented complete applicant intake and case lifecycle operations in backend FastAPI (`app/schemas/intake.py`, `app/schemas/cases.py`, `app/repositories/enquiry_repo.py`, `app/repositories/case_repo.py`, `app/services/enquiry_service.py`, `app/services/case_service.py`, `app/api/v1/enquiries.py`, `app/api/v1/cases.py`).
- Added duplicate enquiry prevention with a 10-minute sliding window per normalized email, telephone, and enquiry category (`409 Conflict`), along with explicit APP 5 consent verification (`422 Unprocessable Entity`).
- Implemented atomic sequential reference generation for matter cases following the `HM-YYYY-XXXX` format (e.g. `HM-2026-0001`, `HM-2026-0002`).
- Enforced strict staff/applicant separation and confidentiality: internal notes (`internal_notes`) and internal case status (`internal_status`) are strictly excluded from applicant schemas; `CaseClientDetailResponse` only exposes client-approved status and client-visible milestone events; operations staff are denied `internal_note:read` and `internal_note:manage` (403); and consultants without `super_admin` are restricted to cases where `assigned_consultant_id == user.id`.
- Implemented Next.js same-origin BFF route handlers under `frontend/app/api/applicant/enquiries`, `frontend/app/api/applicant/cases`, `frontend/app/api/admin/enquiries`, `frontend/app/api/admin/cases`, `frontend/app/api/admin/cases/[id]/notes`, `frontend/app/api/admin/cases/[id]/tasks`, and `frontend/app/api/admin/tasks/[id]`.
- Expanded `frontend/lib/bff-client.ts` with 12 typed SDK methods and integrated real authenticated data fetching into `ApplicantPortalPrototype` and `AdminCommandCenterPrototype`.
- Added comprehensive test suites: `backend/tests/test_wp10_cases_and_intake.py` (8 lifecycle test phases against PostgreSQL) and `frontend/tests/bff-cases-integration.test.ts` (11 Vitest route handler and client tests).
- Verified `ruff check` (clean), `ruff format` (80 files clean), `mypy` (60 source files, 0 errors), backend `pytest` (27/27 passed), frontend `vitest` (40/40 passed), `npm run typecheck`, `npm run lint`, and `npm run build` (45 routes). Preserved all prior WP9 security foundations, kept **Phase 1 Exit Gate `BLOCKED`**, and AWS/prod/live-OAuth/real-PII `NOT AUTHORIZED`.

## 2026-11-28 (WP9.5C — CSRF Bootstrap Concurrency Acceptance & Hardening)
- Resolved concurrent CSRF bootstrap race conditions and multi-tab token invalidation identified during concurrency verification of WP9.5B.
- Implemented a dual-hash sliding window in `SessionService.rotate_csrf_token()` (`backend/app/security/sessions.py`) within existing `VARCHAR(128)` column `sessions.csrf_token_hash`: stores `f"{new_hash}{prev_primary}"` (64 chars + 64 chars) with zero database migrations or schema alterations.
- Added PostgreSQL row-level locking (`with_for_update()`) in `rotate_csrf_token()` to eliminate dirty reads and serialize concurrent token rotations across multiple FastAPI workers/threads.
- Updated `constant_time_compare_token_hash()` in `backend/app/security/tokens.py` to evaluate both primary and grace window predecessor hashes in constant time using `hmac.compare_digest` with bitwise OR, preventing timing side-channel leakage.
- Added client-side in-flight request deduplication in `frontend/lib/bff-client.ts` (`inFlightBootstrap` Promise memoization) ensuring multiple mounting React components within a browser tab share a single network call.
- Added monotonic sequence timestamp verification (`lastCsrfTimestamp`) in `setCsrfToken()` preventing out-of-order delayed network responses from regressing in-memory CSRF tokens.
- Added transparent single-retry recovery on `403 CSRF_INVALID` in `bffClient.logout()` and `bffClient.refreshSession()` allowing dormant tabs to self-heal seamlessly.
- Updated `backend/tests/test_wp9_4_auth_api.py` with `test_csrf_bootstrap_concurrency_dual_window` and verified dual-token grace window acceptance and eviction behavior.
- Added Vitest tests in `frontend/tests/bff-auth-integration.test.ts` (test 26 usability verification, test 28 in-flight promise deduplication, test 29 monotonic sequence protection, and test 30 multi-tab dual-token grace window verification).
- Updated `docs/05-api-specification.md` and `docs/07-security-requirements.md` (§6e); preserved all WP9.1–WP9.5B foundations, kept **Phase 1 Exit Gate `BLOCKED`**, and AWS/prod/live-OAuth/real-PII `NOT AUTHORIZED`.

## 2026-11-28 (WP9.5B — CSRF Browser-Reload Recovery Remediation)
- Resolved the High-severity CSRF recovery defect identified in the WP9.5A audit: implemented dedicated CSRF bootstrap operation via `POST /api/v1/auth/csrf-bootstrap` in FastAPI and `POST /api/auth/csrf-bootstrap` in Next.js Route Handlers.
- Enforced session validation via existing HttpOnly `hamz_session` cookie, mandatory `Origin` header matching allowed origins, same-origin fetch metadata validation (`Sec-Fetch-Site` rejecting `cross-site`), rotation of `csrf_token_hash` in PostgreSQL `sessions` table, and `Cache-Control: no-store` response headers.
- Updated `frontend/lib/bff-client.ts` with `bootstrapCsrf()` and auto-recovery in `logout()` and `refreshSession()`.
- Updated `frontend/components/auth/auth-provider.tsx` with automatic CSRF bootstrap on initialization and `bootstrapCsrf` context handler.
- Added regression tests in `backend/tests/test_wp9_4_auth_api.py` (`test_csrf_bootstrap_lifecycle_and_origin_enforcement`) and `frontend/tests/bff-auth-integration.test.ts` (tests 25, 26, 27). Verified 25/25 backend `pytest` tests, 26/26 frontend `vitest` tests, `npm run typecheck`, `npm run lint`, and `npm run build` (41 routes).
- Updated `docs/05-api-specification.md` (§4a) and `docs/07-security-requirements.md` (§6d); kept **Phase 1 Exit Gate `BLOCKED`** and AWS/prod/live-OAuth/real-PII `NOT AUTHORIZED`.

## 2026-11-28 (WP9.5 — Next.js BFF Integration & End-to-End Session Handshake)
- Implemented same-origin Next.js BFF route handlers under `frontend/app/api/auth/*` (`register`, `verify-email`, `login`, `mfa/challenge`, `mfa/verify`, `mfa/enroll`, `mfa/confirm`, `mfa/remove`, `me`, `logout`, `sessions/revoke-all`, `password-reset/request`, `password-reset/confirm`, `password/change`, `refresh`) and protected proxy routes (`/api/applicant/profile/[id]`, `/api/admin/audit-logs`).
- Implemented server-side backend proxy in `frontend/lib/server/backend-proxy.ts` (using `INTERNAL_API_BASE_URL`, server-to-server HttpOnly cookie forwarding, request Origin validation, `Cache-Control: no-store`, and fail-safe 503 error handling).
- Implemented browser-facing API client in `frontend/lib/bff-client.ts`, React `AuthProvider` / `useAuth()` hook in `frontend/components/auth/auth-provider.tsx`, and wrapped root application layout.
- Added public authentication pages (`/login`, `/register`, `/verify-email`, `/forgot-password`, `/reset-password`) and reusable UI forms (`LoginForm`, `RegisterForm`, `VerifyEmailView`, `ForgotPasswordForm`, `ResetPasswordForm`, `MfaChallengeForm`).
- Integrated session awareness and RBAC into `ApplicantPortalPrototype` (live authenticated applicant header, sign out action, IDOR guard) and `AdminCommandCenterPrototype` (mandatory staff MFA gate, 403 Forbidden denial for applicants, live staff identity display).
- Updated `docs/05-api-specification.md` (§4a), `docs/07-security-requirements.md` (§6c), `frontend/.env.example`, `project-management/tasks.md` (`HM-010`, `HM-011`, `HM-012`), `progress.md`, and `changelog.md`.
- Added 13-test end-to-end BFF integration test suite in `frontend/tests/bff-auth-integration.test.ts`. Verified `23/23` passing `vitest` tests, `npm run typecheck`, `npm run lint`, `npm run build` (40 routes), backend `24/24` `pytest` tests, `ruff`, and `mypy` (54 source files); kept **Phase 1 Exit Gate `BLOCKED`** and AWS/prod/live-OAuth/real-PII `NOT AUTHORIZED`.

## 2026-11-28 (WP9.4 — Authentication & RBAC API Endpoints)
- Implemented versioned authentication HTTP endpoints in `backend/app/api/v1/auth.py` (`register`, `verify-email`, `login`, `mfa/challenge`, `mfa/verify`, `me`, `logout`, `sessions/revoke-all`, `password-reset/request`, `password-reset/confirm`, `password/change`, `mfa/enroll`, `mfa/confirm`, `mfa/remove`, `refresh`) and protected demo routes in `backend/app/api/v1/protected.py`.
- Implemented `AuthService` (`backend/app/services/auth_service.py`), Pydantic schemas (`backend/app/schemas/auth.py`), and CSRF verification dependency `require_csrf` (`backend/app/security/rbac.py`).
- Configured CORS middleware with credentials protection (`backend/app/core/config.py`, `backend/app/main.py`).
- Updated `docs/05-api-specification.md`, `docs/07-security-requirements.md` (§6b), `tasks.md` (`HM-010`, `HM-011`, `HM-012` marked `DONE` for local engineering), `progress.md`, and `changelog.md`.
- Added endpoint integration test suite `backend/tests/test_wp9_4_auth_api.py`. Verified `ruff check .`, `ruff format --check .`, `mypy app` (54 source files), and `24/24` `pytest` tests against running local Docker PostgreSQL 16; kept WP9.5 pending, **Phase 1 Exit Gate `BLOCKED`**, and AWS/prod/live-OAuth/real-PII `NOT AUTHORIZED`.

## 2026-11-28 (WP9.3 — RBAC Dependency Guards & Security Audit Service)
- Implemented centralized RBAC dependencies in `backend/app/security/rbac.py` (`get_current_user`, `require_permission` with `all`/`any` semantics, `require_roles`, and `assert_applicant_access` ownership/IDOR guard) and append-only `AuditService` in `backend/app/security/audit.py`.
- Updated `docs/06-rbac-permission-matrix.md` (§9), `docs/07-security-requirements.md` (§9a), `tasks.md` (`HM-011`, `HM-012`), `progress.md`, and `changelog.md`.
- Verified `ruff check .`, `mypy app` (50 source files), and `22/22` `pytest` tests against running local Docker PostgreSQL 16; kept WP9.4–9.5 pending, **Phase 1 Exit Gate `BLOCKED`**, and AWS/prod/live-OAuth/real-PII `NOT AUTHORIZED`.

## 2026-11-28 (WP9.2 — Password Hashing, MFA & Secure Session Core)
- Added `argon2-cffi`, `pyotp`, and `cryptography` to `backend/pyproject.toml` and implemented `backend/app/security/` (`passwords.py`, `encryption.py`, `tokens.py`, `sessions.py`, `mfa.py`, `auth_tokens.py`, `login_guard.py`) reusing `0001`–`0008` schema with zero extra migrations.
- Updated `backend/app/core/config.py` (fail-safe non-local secret validation), `backend/app/core/logging.py` (OTP/CSRF/session/recovery-code redaction), `.env.example`, and `docs/07-security-requirements.md`.
- Verified `ruff check .`, `mypy app` (48 source files), and `19/19` `pytest` tests against local Docker PostgreSQL 16; kept WP9 incomplete, **Phase 1 Exit Gate `BLOCKED`**, and AWS/prod/live-OAuth/real-PII `NOT AUTHORIZED`.

## 2026-11-28 (WP9.1 — Database Permissions & Security Hardening)
- Added migration `0008_rbac_lockout_append_only` (`backend/alembic/versions/0008_rbac_permissions_lockout_append_only.py`): idempotent seeding of all 32 `docs/06` permissions and least-privilege `role_permissions` mappings, `users.failed_login_count` (`>= 0`) + `users.locked_until`, and `REVOKE UPDATE, DELETE ON document_access_logs, consent_records FROM hamz_app`.
- Updated `backend/app/models/identity.py`, `docs/04a-erd-and-schema-spec.md` (`effective_starts_at`/`effective_ends_at` + `failed_login_count`/`locked_until`), `docs/06-rbac-permission-matrix.md` (least-privilege seeding note), and `docs/07-security-requirements.md` (§6a timed lockout policy & `user_mfa_methods.created_at` note).
- Verified `0008` upgrade/downgrade/upgrade cycle, `ruff check .`, `mypy app`, and `13/13` `pytest` tests against local Docker PostgreSQL 16; kept WP9 incomplete, **Phase 1 Exit Gate `BLOCKED`**, `ADR-012` `OPEN`, and `LBV` items `PENDING`.

## 2026-11-28 (WP8 — Authorized Local Engineering Exception & Google-Only Reconciliation)
- Recorded `ODR-004` (2026-11-28, Project owner) establishing **Google Calendar + Google Meet (with manual fallback)** as the sole external calendar/meeting direction and excluding Microsoft Outlook, Graph, Entra ID, Teams, and Azure from the active architecture (`decisions.md`, `README.md`, `docs/02`, `docs/04a`, `docs/07`, `docs/08`, `docs/10`, `docs/14`, `docs/16`, `LEGAL_AND_BUSINESS_VERIFICATION_CHECKLIST.md`).
- Implemented local-only `backend/` FastAPI foundation (`app/core/`, `app/db/`, `app/models/`, `app/schemas/`, `app/repositories/`, `app/services/`, `app/integrations/calendar/google_calendar.py`, `app/integrations/meetings/google_meet.py`, `app/workers/outbox.py`, `app/api/v1/health.py`, `app/api/v1/public.py`) with zero AWS resources, zero live Google OAuth credentials, and zero Microsoft dependencies.
- Created `docker-compose.yml`, `.env.example`, `docker/postgres/init-roles.sql`, and all 7 `HM-004` Alembic migrations (`0001`–`0007`), verified against local Docker PostgreSQL 16 (`alembic upgrade/downgrade/upgrade`, `10/10` `pytest`, `ruff`, `mypy`, and containerized `/api/v1/health` + `/api/v1/ready`).
- Created `.github/workflows/ci.yml` (backend/frontend CI + Gitleaks, Semgrep, Trivy) and `frontend/lib/api-client.ts` + `frontend/.env.example` local API wiring; preserved all existing frontend pages (`vitest` `10/10`, `next build` 19 routes).
- Kept **Phase 1 Exit Gate `BLOCKED`**, `ADR-012` `OPEN`, `LBV-01`–`LBV-06` & `LBV-09`–`LBV-14` `PENDING`, and **AWS provisioning / production deployment / public launch / real PII `NOT AUTHORIZED`**.

## 2026-11-28 (`ODR-003` — WP7 Technical/Product Defaults Recorded)
- Recorded `ODR-003` (2026-11-28, Project owner) approving WP7 recommended defaults for `LBV-07` (30m Initial + 60m Strategy consultations, free Release 1, 0m/15m buffers, 24h cutoff), `LBV-08` (`Skills in Demand (Subclass 482)` naming baseline), `LBV-12` (HAMZ-owned Google Cloud & Microsoft Entra OAuth app baseline), and `ADR-012` (configurable 7-year retention technical default with auto-purge disabled).
- Kept `LBV-01`–`LBV-06`, `LBV-09`–`LBV-14`, and `ADR-012` legal basis open/pending actual ABN/MARA/legal documentation; **Phase 1 Exit Gate remains `BLOCKED`** and **Phase 2 remains `NOT AUTHORIZED`**.

## 2026-11-28 (WP6 Approved & WP7 Initiated)
- Recorded explicit owner approval of `HM-004` (**`DONE`** as Phase 1 design/ERD baseline in `docs/04a-erd-and-schema-spec.md`, `README.md`, `LEGAL_AND_BUSINESS_VERIFICATION_CHECKLIST.md`, `tasks.md`, and `progress.md`; migration authoring/execution remains gated on Phase 1 Exit Gate & `ADR-012`).
- Initiated **WP7** (`LBV-01`–`LBV-14` & `ADR-012` legal/business validation) while keeping `ADR-012` `OPEN`, `LBV-01`–`LBV-14` `PENDING`, **Phase 1 Exit Gate `BLOCKED`**, and **Phase 2 `NOT AUTHORIZED`**.

## 2026-11-28 (WP6 — `HM-004` Schema Remediation & WP5A Cleanups)
- Applied all 9 WP1 `HM-004` schema conditions and WP5A audit cleanups to `docs/04a-erd-and-schema-spec.md`: updated §1 ERD with the 6 calendar-sync/availability tables, added `consent_records` non-null subject `CHECK`, `cases.source_enquiry_id` + `UNIQUE(id, applicant_id)`, `documents`/`document_versions` `storage_prefix` + per-version scan/status + composite `(case_id, applicant_id)` FK, `document_access_logs` nullable FK + UUID snapshots + `is_tombstoned`, `appointment_external_events.last_synced_hash`, §4 composite/partial indexes, and §5 `btree_gist` + `set_updated_at()` + `migration_owner`/`app_user` role split.
- Added echo-webhook loop suppression to `docs/08-appointment-workflow.md` (§7) and historical-context banner above §2 in `docs/16-adr-004-scheduling-comparison.md`.
- Kept `HM-004` **`IN_REVIEW`** (awaiting explicit owner approval), `ADR-012` **`OPEN`**, `LBV-01`–`LBV-14` **`PENDING`**, and **Phase 1 Exit Gate `BLOCKED`** (zero SQL executed, zero Alembic migrations created).

## 2026-11-28 (WP5 — Owner Decision Recording & Architecture Documentation Reconciliation)
- Recorded `ODR-002` (2026-11-28, Project owner) in `project-management/decisions.md` and reconciled `ADR-004` as **APPROVED — Option A: Custom FastAPI Scheduling Engine with direct Google Calendar API and Microsoft Graph API integrations (mandatory Day-1 two-way sync)**, explicitly documenting the correction of the earlier agent-generated `b4a8042` `.ics`-only approval without attributing WP5's approval to `b4a8042`.
- Documented the three owner-approved scheduling policies across `decisions.md`, `docs/08-appointment-workflow.md`, and `docs/16-adr-004-scheduling-comparison.md`: Sync Failure = **Option A (Fail Closed)**; External Deletion = **Option A (Preserve & Automatically Recreate)**; Video Meeting Links = **Option C (Both Automatic & Manual Links)**.
- Reconciled `docs/02-system-architecture.md`, `docs/04a-erd-and-schema-spec.md` (`HM-004` preserved `IN_REVIEW` with 9 WP1 conditions + 14 Day-1 calendar-sync design requirements), `docs/10-data-residency-compliance.md` (explicit cross-border Google/Microsoft APP 8 flow), `docs/14-aws-architecture-and-cost-analysis.md`, `README.md`, `project-management/LEGAL_AND_BUSINESS_VERIFICATION_CHECKLIST.md`, `project-management/tasks.md`, and `project-management/progress.md`.
- Kept `ADR-012` `OPEN`, `HM-004` `IN_REVIEW`, `LBV-01`–`LBV-14` `PENDING`, **Phase 1 Exit Gate `BLOCKED`**, and **Phase 2 `NOT AUTHORIZED`** (zero code, migrations, AWS resources, or commits/pushes).

## 2026-11-28 (Phase 1 Closure Execution Sprint — Work Package 1)
- Completed read-only Git reconciliation verifying `HEAD` (`b4a8042`) == `origin/main` (`b4a8042`), commit `4292777` (Milestone 2 UI prototypes), and commit `b4a8042` discrepancy against WP1's confirmed position (`ADR-004` `OPEN`, `HM-004` `IN_REVIEW`).
- Completed `HM-004` technical database review across all 33 tables in `docs/04a-erd-and-schema-spec.md`: verdict **APPROVE WITH CONDITIONS** (9 concrete findings logged without live DB/Alembic execution).
- Reconciled `tasks.md` and `progress.md` to restore `HM-004` to `IN_REVIEW`, keep `ADR-004` and `ADR-012` `OPEN` in active tracking, keep `LBV-01`–`LBV-14` `PENDING`, keep `HM-008`/`HM-009` `IN_PROGRESS` (UI prototypes only), and keep **Phase 1 Exit Gate `BLOCKED`** (leaving all frozen files untouched and `0` Git changes staged/committed).

## 2026-11-28 (Owner Approval — ADR-004, HM-004, Merged README)
- Recorded owner approval of `ADR-004` (**Custom FastAPI Scheduling Module**, Admin-configured availability + Amazon SES `ap-southeast-2` `.ics` invites) in `decisions.md`, `docs/08-appointment-workflow.md`, `docs/10-data-residency-compliance.md`, and `docs/16-adr-004-scheduling-comparison.md`.
- Marked `HM-004` (33-table ERD/schema in `docs/04a-erd-and-schema-spec.md`) as `DONE` in `tasks.md`; updated `README.md` with approved `ADR-004` and `HM-004` status (retaining `README copy.md` intact).
- Kept `ADR-012` `OPEN`, `LBV-01`–`LBV-14` `PENDING`, and **Phase 1 Exit Gate `BLOCKED`**.

## 2026-11-28 (Phase 1 Closure Readiness Review & Tracking Reconciliation)
- Conducted full Phase 1 Closure Readiness Review across all governance, architecture, compliance, and frontend evidence; confirmed **Phase 1 Exit Gate remains `BLOCKED`**.
- Reconciled `project-management/tasks.md` and `project-management/progress.md` to align `HM-001` (`DONE`), `HM-004` (`IN_REVIEW`), `HM-002`/`HM-003`/`HM-005` (`BLOCKED`), and `HM-008`/`HM-009` (`IN_PROGRESS` under explicit local UI prototype exception; Portal/Admin prototypes explicitly marked non-production).
- Recorded Milestone 2 verification evidence (`vitest` 10/10, `next build` 19 static routes, local commit `4292777`, `origin/main` `0abe967`) and documented `PROJECT_ANALYSIS.md` checklist lag without altering frozen files.

## 2026-11-28 (Authorized Local Frontend Milestone 2 — HM-008 / HM-009 UI Prototypes)
- Implemented interactive 5-step Smart Assessment UI (`/smart-assessment`), client-side validated Contact & Enquiry UI (`/contact`), provider-independent dual-timezone Consultation Booking UI (`/book-consultation`), Applicant Portal prototype (`/portal`, `/portal/dashboard`), and Admin Command Center prototype (`/admin`, `/admin/dashboard`) using fictional data only.
- Removed actual MARN number (`2619642`) and unverified personal name from public-facing UI, replacing them with explicit `[Pending Verification]` placeholders; labeled `/privacy`, `/terms`, and `/disclaimer` as `UNVERIFIED LEGAL DRAFT`.
- Enforced `ADR-016` (zero public file inputs), `ADR-004` (`OPEN`), `ADR-007` (email-only, no WhatsApp), and `ADR-015` (`AWS CloudFront + WAF` planned in Admin prototype).
- Added Milestone 2 interactive and security tests (`tests/milestone2-flows.test.tsx`); verified `typecheck`, `lint`, `vitest` (10/10 passing), and `next build`.

## 2026-11-28 (Authorized Local Frontend Development — HM-008)
- Scaffolded `frontend/` (`Next.js 16.4.6`, `React 19.3.1`, `TypeScript 5.9.3`, `Tailwind CSS 4.3.5`, `Vitest 5.1.2`, `@fontsource/playfair-display`, `@fontsource/inter`, `lucide-react`).
- Implemented design tokens (`styles/tokens.css`, `styles/globals.css`), `SiteHeader`, `SiteFooter`, reference-matched homepage (`HeroSection`, `VisaPathwaysSection`, `TrustCredentialsSection`, `CoreServicesSection`, `HowItWorksSection`, `ConsultantProfileSection`, `AssessmentCtaSection`, `OfficeContactSection`), reusable UI primitives, and honest placeholder subroutes.
- Enforced `ADR-016` (zero public file inputs), kept `ADR-004` `OPEN`, kept `LBV-01`–`LBV-14` as explicit placeholders, and introduced zero AWS dependencies.
- Verified `npm run typecheck`, `npm run lint`, `npm test` (5/5 passing), and `npm run build` (15 static routes).

## 2026-11-28 (ODR-001 Reconciliation & Exit Gate Prep)
- Authored `docs/16-adr-004-scheduling-comparison.md` evaluating self-hosted Cal.com in `ap-southeast-2` vs a custom FastAPI scheduling module across residency, calendar sync, security, ops, concurrency, and AWS cost drivers (`ADR-004` preserved `OPEN`).
- Added `ODR-001` post-baseline status note to `project-management/PROJECT_ANALYSIS.md`.
- Recorded Owner Decision Record `ODR-001` in `project-management/decisions.md` (`ADR-003`, `005`, `006`, `007`, `008`, `015`, `016` approved in principle; `ADR-004` preserved `OPEN`; strict Australian data residency requirement added).
- Reconciled `docs/02-system-architecture.md`, `docs/04a-erd-and-schema-spec.md`, `docs/08-appointment-workflow.md`, `docs/10-data-residency-compliance.md`, `docs/14-aws-architecture-and-cost-analysis.md`, and `docs/15-design-system-and-ui-conflicts.md` with `ODR-001`.
- Merged `README copy.md` into `README.md` for review (preserving `README copy.md` until verified).
- Created `project-management/LEGAL_AND_BUSINESS_VERIFICATION_CHECKLIST.md` (`LBV-01`..`LBV-14`).
- Updated `project-management/tasks.md` and `project-management/progress.md`; kept Phase 1 Exit Gate blocked.

## 2026-11-28
- Updated `.gitignore` to remove blanket `*.md`, `**/*.md`, and image exclusions so documentation, ADRs, project-management records, and `reference_ui/` mockups can be version-controlled (while retaining secret/env/build/Terraform-state exclusions).
- Created `project-management/PHASE_1_DECISION_BRIEFS.md` with structured decision briefs (`ADR-003`–`ADR-008`, `ADR-015`, `ADR-016`), legal/business verification checklist, Australian data-residency/subprocessor matrix, and owner sign-off checklist.
- Recorded `help_level = HIGH` in `AGENTS.md` and `GEMINI.md`.
- Completed repository baseline audit (`HM-001`) and Phase 1 checklist in `project-management/PROJECT_ANALYSIS.md`.
- Added system, document-upload, and VPC topology Mermaid diagrams to `docs/02-system-architecture.md` and `docs/03-network-architecture.md`.
- Added AWS service selection, justification, and cost-optimization specification in `docs/14-aws-architecture-and-cost-analysis.md`.
- Defined 33-table reviewed ERD and migration-ready PostgreSQL schema specification (`HM-004`) in `docs/04a-erd-and-schema-spec.md` and linked from `docs/04-database-design.md`.
- Expanded `docs/06-rbac-permission-matrix.md` with granular permission codes and resource-ownership policies.
- Added draft data-flow and subprocessor register (`HM-005` prep) in `docs/10-data-residency-compliance.md`.
- Documented Reference UI design tokens and UI-vs-docs conflicts in `docs/15-design-system-and-ui-conflicts.md`.
- Updated `project-management/tasks.md`, `project-management/decisions.md` (`ADR-015`..`ADR-017`), and `project-management/progress.md`.

## 2026-11-26
- Created initial HAMZ Migration documentation baseline from the supplied system architecture and technical design.
- Added product requirements, system/network architecture, database/API design, RBAC, security, appointment and document workflows, compliance, CI/CD, testing and operations specifications.
- Added eight-phase roadmap, implementation work breakdown, task register, progress baseline and architecture decision register.
- Marked implementation status as unknown because no source repository was supplied.
