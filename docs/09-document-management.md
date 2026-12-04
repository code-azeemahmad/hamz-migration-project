# Applicant Document Management

## 1. Purpose
Provide a private document vault for applicant and case evidence, including CVs, passports, academic records, English test results, employment references, birth/marriage certificates, financial evidence and immigration correspondence.

## 2. Storage architecture
- Private AWS S3 bucket stores file bytes.
- PostgreSQL stores metadata, ownership, case linkage, status and audit history.
- FastAPI authorises every upload/download request.
- Browser uploads directly to S3 only through short-lived, scoped presigned URLs.
- Uploaded objects remain quarantined/unavailable until backend verification and scanning complete.

### 2a. Infrastructure Provider Abstraction & Local-First Strategy (`ODR-005`)
Per **`ODR-005` (2026-11-28)**, document management is built locally first using open-source components with clean infrastructure provider abstraction:
- **`StorageProvider` Abstraction:** Storage operations are decoupled from physical storage media via an abstract interface:
  - `save(key, stream, content_type) -> int`
  - `get(key) -> BinaryIO`
  - `delete(key) -> bool`
  - `move(src_key, dst_key) -> bool`
  - `exists(key) -> bool`
  - `get_url(key, expires_in) -> str`
- **Local Implementation (`LocalFileStorageProvider`):** Stores encrypted or isolated file bytes under a private local filesystem path (`backend/storage/vault/`) that is strictly outside public web directories and never exposed via web server static mounts. Partitioned into:
  - `quarantine/`: Isolated temporary holding area for newly uploaded files awaiting validation and scanning.
  - `clean/`: Verified document storage for files that passed signature and malware checks.
  - `rejected/`: Quarantined infected or invalid uploads.
- **Future AWS Implementation (`S3StorageProvider`):** Future migration will implement `S3StorageProvider` targeting Amazon S3 in `ap-southeast-2` using short-lived presigned URLs and S3 bucket partitioning, without changing metadata models or business services.
- **`ScannerProvider` Abstraction:** Malware scanning is abstracted via `ScannerProvider` (`scan_file`, `scan_bytes`). The local implementation uses open-source ClamAV daemon (`clamd`) or signature/heuristic scanning with EICAR test signature detection.
- **Zero Cloud Coupling:** WP11 runs entirely locally with zero AWS credentials, network calls, or cloud costs.

### 2b. AWS storage and asynchronous malware verdicts (`ODR-008`, implemented locally, not deployed)
- **`S3StorageProvider`** (`backend/app/storage/s3.py`) is selected with `STORAGE_BACKEND=s3`. Its behaviour:
  - Keys must match `^(quarantine|clean|rejected)/<hex id>$`. The existing local partition name `clean/` is kept, rather than a new `vault/`.
  - Every write and copy sends SSE-KMS with the configured key ARN.
  - `move` is copy-then-delete.
  - `get_tags` reads the GuardDuty verdict tag.
  - It is tested against moto.
- **Uploads still stream through the BFF and API** (bounded by `max_upload_size_bytes`). Presigned browser uploads (§3, steps 5–6) are **not** implemented, and the API remains the only writer.
- **`SCANNER_MODE=guardduty_s3`** (`backend/app/scanner/guardduty.py`):
  1. The upload runs the synchronous local signature, MIME and heuristic checks. A mismatched or dangerous file is rejected at once.
  2. Otherwise the object stays in `quarantine/`. The document and version are `SCANNING` / `QUARANTINED`, and the document request is not yet `RECEIVED`.
  3. GuardDuty Malware Protection for S3 (plan scoped to `quarantine/`) tags the object `GuardDutyMalwareScanStatus`.
  4. The worker (`BackgroundJobRunner.process_pending_scans` → `DocumentService.sweep_pending_scans` / `resolve_pending_scan`) reads the tag:
     - `NO_THREATS_FOUND` → move to `clean/`, `CLEAN`/`AVAILABLE`. For a first version, the request becomes `RECEIVED`. For a later version, the document pointer moves to it only if it is the newest.
     - `THREATS_FOUND` → move to `rejected/`, `INFECTED`, hidden from the client, audit `DOCUMENT_MALWARE_DETECTED`.
     - `UNSUPPORTED`, `ACCESS_DENIED`, `FAILED`, an unknown value, a missing object, or no tag after `ASYNC_SCAN_TIMEOUT_MINUTES` (30) → `SCAN_ERROR`, kept in quarantine.
  5. Resolution is idempotent and row-locked. A failed DB commit moves the object back to quarantine.
  6. **Fail closed:** downloads require `CLEAN` + `AVAILABLE`, so nothing is served before an explicit clean verdict. The portal shows "Being checked".
- **Migration `0012_document_version_file_meta`** adds nullable `original_filename` and `content_type` to `document_versions`. A version promoted later then carries its own name and type, and historical versions download with their own type.
- Deployed environments (staging/production) must use `STORAGE_BACKEND=s3`, a bucket, a KMS key, no custom endpoint, `SCANNER_MODE=guardduty_s3` and region `ap-southeast-2`. The settings validator enforces this.

## 3. Upload workflow
1. Applicant selects file.
2. Frontend requests upload initialisation.
3. FastAPI authenticates user and verifies applicant/case access.
4. Backend creates pending upload metadata.
5. Backend generates short-lived presigned upload URL for a server-generated object key.
6. Browser uploads to S3.
7. Backend verifies object existence, size and expected metadata.
8. File signature/type validation and malware scanning run.
9. Clean file becomes available; failed file remains quarantined/rejected.
10. Audit and notification events are recorded.

## 4. Security controls
- S3 Block Public Access (or local filesystem vault with `0700` directory and `0600` file permissions outside web root).
- Encryption at rest: In local engineering, document payloads are stored in raw plaintext relying on POSIX filesystem permissions; application-layer envelope encryption or AWS KMS S3 SSE-KMS/SSE-S3 is required before any cloud deployment.
- TLS in transit / HTTPS.
- Short-lived presigned URLs (cloud) or authenticated BFF binary streaming proxy with `no-store` and `nosniff` headers (local).
- File size limits: Bounded 64 KB chunk-by-chunk reading with early abort on exceeding `max_upload_size_bytes` (25 MB).
- Extension, declared MIME and actual file signature validation (magic bytes).
- Malware scanning (quarantine partition first, heuristic detection and ClamAV TCP socket scanner failing closed on error).
- Random UUID object keys (`uuid4().hex`) completely decoupled from original filenames and user IDs.
- Least-privilege IAM and database roles (`hamz_app` with `REVOKE UPDATE, DELETE` on `document_access_logs`).
- Versioning with PostgreSQL row-level locking (`with_for_update()`) on parent documents.
- Tamper-evident, append-only access audit logs recording version-specific checksums.
- Quarantine prefix or bucket for untrusted uploads.
- Never use original filename or personal identifiers as object key.

### 4a. Document Concurrency & Authorization Scoping (`WP11B`)

#### 1. Consultant Document Listing Authorization Scoping (`DEF-WP11-01`)
To prevent Broken Object Level Authorization (BOLA/IDOR), `DocumentService.list_documents_for_admin()` enforces strict consultant assignment boundaries:
- **When `case_id` is supplied:** The case is verified in PostgreSQL. If the case does not exist, an HTTP 404 (`CASE_NOT_FOUND`) is raised. If `case.assigned_consultant_id != principal.user.id`, access is rejected with HTTP 403 (`FORBIDDEN`). The query is restricted strictly to `case_id`. If `applicant_id` is also supplied, it must match `case.applicant_id`, preventing parameter tampering.
- **When `case_id` is omitted:** The complete set of case IDs assigned to the authenticated consultant is retrieved from PostgreSQL. The document listing is filtered strictly by `Document.case_id.in_(assigned_case_ids)`. If the consultant has zero assigned cases, an empty list `[]` is returned immediately without executing an unrestricted query.
- **Super Administrator and Staff:** Unrestricted document listings across all cases and applicants remain reserved exclusively for `super_admin` and authorized staff roles.

#### 2. Document Version Allocation Concurrency (`DEF-WP11-02`)
To prevent version collisions and unhandled database errors during simultaneous uploads for the same document:
- `DocumentService.upload_new_version()` acquires a PostgreSQL row-level lock on the parent document (`select(Document).where(Document.id == document_id).with_for_update()`) within the active database transaction.
- In `read committed` isolation, subsequent concurrent transactions block on `with_for_update()`, acquire the lock sequentially after the prior transaction commits, and observe the freshly committed `MAX(version_number)`.
- If an `IntegrityError` occurs on `uq_doc_versions_doc_num`, the transaction is rolled back, the promoted file in `clean/` is deleted (compensated), and an HTTP 409 Conflict (`VERSION_CONFLICT`) is returned.
- A failed transaction or scanning failure never leaves an unreferenced promoted clean file.

#### 3. Version-Specific Audit Trail Metadata (`DEF-WP11-05`)
- When downloading a historical document version (`version_number is not None`), the access log and audit record capture the specific historical version's checksum (`v_match.checksum`) and version number, rather than the current master document hash.

#### 4. Known Architectural Limitations & Compliance Qualification
- **Plaintext at Rest (`DEF-WP11-03`):** Document binary payloads in `backend/storage/vault/clean/` are stored in plaintext on the local filesystem. This is acceptable strictly for local engineering sandboxes with POSIX `0600`/`0700` isolation. Application-layer encryption or AWS KMS/S3 encryption must be designed, tested, and implemented prior to staging or cloud deployment.
- **Orphan File Reconciliation (`DEF-WP11-06`):** If a process abruptly terminates after promoting a file to `clean/` but before the database transaction commits, an orphan storage file can remain on disk. Automatic deletion is excluded in this stage; a future non-destructive reconciliation worker is proposed to audit storage objects against database records.
- **Legal Compliance Qualification:** Technical access controls and filesystem isolation support data protection principles, but **cannot be asserted as legal compliance under the Australian Privacy Act 1988 (including APP 11)** without an independent legal and compliance audit.

## 5. Metadata model
Candidate fields:
`id`, `applicant_id`, optional `case_id`, `uploaded_by`, `original_filename`, unique `object_key`, `content_type`, `file_size`, `checksum`, `document_category`, `scan_status`, `document_status`, `created_at`, `updated_at`.

Additional entities: document versions, access logs, scan results, requests and retention actions.

## 6. Categories
- Identity
- Education
- Employment
- English
- Financial
- Family
- Immigration
- Other

## 7. Document requests
Consultant can request named categories/documents and track requested, received, rejected, accepted or expired states. Applicants see only their own requests and documents approved for their access.

## 8. Access and audit
Every read/download is authorised server-side. Changing document or applicant IDs must not expose another applicant's file. Record actor, resource, action, time, result and relevant context without logging file contents or secret URLs.

## 9. Retention and deletion
Retention duration, legal holds, deletion approval, client export and disposal process require professional compliance review. Do not implement a fixed retention period as a universal rule until approved.
