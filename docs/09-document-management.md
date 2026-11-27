# Applicant Document Management

## 1. Purpose
Provide a private document vault for applicant and case evidence, including CVs, passports, academic records, English test results, employment references, birth/marriage certificates, financial evidence and immigration correspondence.

## 2. Storage architecture
- Private AWS S3 bucket stores file bytes.
- PostgreSQL stores metadata, ownership, case linkage, status and audit history.
- FastAPI authorises every upload/download request.
- Browser uploads directly to S3 only through short-lived, scoped presigned URLs.
- Uploaded objects remain quarantined/unavailable until backend verification and scanning complete.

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
- S3 Block Public Access.
- Encryption at rest (KMS configuration to be finalised).
- TLS in transit.
- Short-lived presigned URLs; treat as bearer credentials.
- File size limits.
- Extension, declared MIME and actual file signature validation.
- Malware scanning.
- Random UUID object keys.
- Least-privilege IAM.
- Versioning/retention policies as approved.
- Access audit logs.
- Quarantine prefix or bucket for untrusted uploads.
- Never use original filename or personal identifiers as object key.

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
