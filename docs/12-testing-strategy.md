# Testing and Quality Strategy

## 1. Test layers
| Type | Coverage |
|---|---|
| Unit | Domain services, validation, state transitions |
| Integration | FastAPI, PostgreSQL, S3 adapter, Redis, worker |
| API | Schemas, status codes, auth and error contracts |
| E2E | Enquiry, assessment, booking, portal and admin workflows |
| Security | Authentication, authorisation, IDOR, upload and webhook |
| Concurrency | Simultaneous booking and idempotent event handling |
| Performance | Concurrent users, API latency and background queues |
| Recovery | Database and document restoration |
| SEO/accessibility | Metadata, crawlability, keyboard and semantic checks |

## 2. Mandatory negative security tests
- Applicant A cannot read Applicant B's profile/case.
- Applicant A cannot download Applicant B's document by changing an ID.
- Staff without permission cannot access admin settings.
- Expired/revoked sessions cannot access protected resources.
- Applicant cannot assign themselves a privileged role.
- Internal notes never appear in applicant APIs.
- Public users cannot access private API documentation or diagnostics.
- Upload cannot overwrite arbitrary S3 keys.
- Invalid, oversized or malicious files are rejected/quarantined.
- Webhook replay does not create duplicate appointments.
- Webhook with invalid signature is rejected.
- Concurrent booking attempts cannot double-book a slot.
- Presigned URLs expire and are not leaked into logs.

## 3. Business workflow tests
- Public contact submission creates enquiry and acknowledgement.
- Assessment follows conditional paths and records consent.
- Enquiry converts to applicant without data loss.
- Applicant sees only approved status and their own appointments.
- Booking is confirmed only after provider reconciliation.
- Reschedule/cancel history is retained.
- Document request and upload status update correctly.
- Notifications retry without undoing committed business operations.

## 4. Quality gates
Before merge: lint, type check, unit tests, relevant integration tests, secret/dependency scans. Before release: E2E, permission matrix, security tests, performance baseline, backup restore test, migration rehearsal, smoke tests and owner acceptance.

## 5. Evidence
Record command, environment, commit, result and known exclusions. Do not claim a test passed if it was not run. A green test suite is not proof of legal compliance or absence of vulnerabilities.
