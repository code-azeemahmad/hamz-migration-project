# System Architecture

## 1. Architecture style
Use a modular monolith for the first production release. One FastAPI application and one PostgreSQL database, with clear domain modules, shared authentication/authorisation and separate background workers. Do not introduce microservices without an approved ADR.

## 2. Logical layers
1. Client layer: visitor, applicant, consultant/staff browser sessions.
2. Edge layer: DNS, CloudFront, WAF and DDoS protection.
3. Entry/presentation: load balancer, Nginx where needed, Next.js.
4. Backend: FastAPI authentication, authorisation, validation and business services.
5. Domain modules: identity, applicants, enquiries, assessments, cases, appointments, documents, messaging, notifications, tasks, meetings, reporting and audit.
6. Data: RDS PostgreSQL, private S3, Redis.
7. Async: background workers and scheduler.
8. External integrations: scheduling, email, meeting provider and AWS services.

## 3. Trust boundaries
- Public pages may submit constrained public forms only.
- Applicant requests require authenticated identity and ownership checks.
- Staff requests require role/permission plus resource assignment or explicit scope.
- Backend is the authority for access decisions.
- S3 objects are private; browser access uses narrowly scoped, short-lived presigned URLs issued after backend checks.
- External webhooks are untrusted until signature and event validation succeed.

## 4. Frontend
Next.js App Router + TypeScript, Tailwind CSS and shadcn/ui. Keep public, auth, applicant portal and admin route groups logically distinct. A same-origin Next.js BFF is recommended for authenticated browser requests to keep access tokens out of browser JavaScript.

## 5. Backend
FastAPI + Pydantic, SQLAlchemy 2.x and Alembic. Business logic belongs in services, not route handlers. Modules should separate models, schemas, routers, services, repositories, permissions and tests.

## 6. Backend module candidates
- auth
- users
- applicants
- enquiries
- assessments
- cases
- appointments
- documents
- messages
- notifications
- tasks
- meetings
- reports
- audit

Integrations:
- Google Calendar API (`ADR-004` APPROVED via `ODR-002` / `ODR-004` — sole approved external calendar integration; Microsoft excluded)
- email provider
- AWS S3 (production/staging target; local dev uses local/mocked boundaries)
- meeting provider (automatic Google Meet where supported + manual URL fallback)

## 7. Data and async
PostgreSQL is the source of truth for structured data. S3 stores private document bytes; PostgreSQL stores metadata and relationships. Redis is temporary/cache/coordination infrastructure, not the permanent record. Use a background queue/worker for email, reminders and lengthy document processing.

### 7a. Infrastructure Provider Abstraction & Cloud Portability (`ODR-005`)
To support a local-first engineering strategy while preserving an effortless, non-disruptive migration path to AWS, the architecture enforces strict abstraction boundaries between core business logic and infrastructure dependencies:
- **Document / Object Storage:** Core business services depend on the abstract `StorageProvider` interface (`save`, `get`, `delete`, `move`, `exists`, `get_url`). The active local implementation is `LocalFileStorageProvider` (storing bytes in a private, non-web-accessible filesystem directory with `quarantine/` and `clean/` partitions). The future production implementation is `S3StorageProvider` (backed by Amazon S3 in `ap-southeast-2`), which can be swapped in without modifying document domain logic.
- **Malware Scanning:** The scanning engine is decoupled via `ScannerProvider` (`scan_file`, `scan_bytes`). The local implementation uses open-source scanning (ClamAV daemon or local signature/heuristic scanner with EICAR detection). Future cloud deployment can swap to AWS GuardDuty / Inspector or containerized ClamAV.
- **Email Delivery:** Decoupled via `EmailProvider`. Local development uses `MockEmailOutbox` (persisting to `communications_outbox`); future production uses Amazon SES (`ap-southeast-2`).
- **Key Management & Secrets:** Decoupled via `KeyManagementProvider` (`LocalFernetProvider` locally; AWS KMS in `ap-southeast-2` for production).
- **Zero Cloud Coupling:** Local implementations must operate completely without AWS credentials, accounts, network calls, or paid services ($0 AWS spend).

### 7b. ODR-008 lean AWS deployment shape (not provisioned)
One EC2 `t4g.small` runs Docker Compose with four services:
- `caddy`: origin TLS, CloudFront-only, verified client IP;
- `web`: the Next.js BFF and the only upstream of Caddy;
- `api`: FastAPI, never published;
- `worker`: outbox email, reminders, GuardDuty verdict sweep.

The services use RDS PostgreSQL (single-AZ), S3 + KMS, SES and SSM Parameter Store.

| Abstraction | Local | ODR-008 production |
|---|---|---|
| Storage | `LocalFilesystemStorageProvider` | `S3StorageProvider` |
| Scanning | Local signature scanner | `GuardDutyS3Scanner` (local checks + async GuardDuty verdict) |
| Email | Local/mock | `AmazonSESEmailProvider` (SES v2; fails closed outside deployed environments unless a client is injected) |

See `docs/14` §0, `docs/03` §0 and `infra/terraform/`.

## 8. API boundaries
Version API routes under `/api/v1`. Candidate groups:
- `/public`
- `/auth`
- `/applicant`
- `/admin`
- `/webhooks`

Route names do not constitute access control. Apply backend policies to every endpoint. Disable public Swagger, ReDoc and OpenAPI JSON in production unless an approved private access mechanism is implemented.

## 9. Frontend route candidates
Public: `/`, `/about`, `/services/...`, `/study-in-australia`, `/smart-assessment`, `/book-consultation`, `/contact`, `/privacy`, `/terms`, `/disclaimer`.
Auth: `/login`, `/register`, `/reset-password`.
Portal: `/portal/dashboard`, `/portal/profile`, `/portal/assessment`, `/portal/appointments`, `/portal/documents`, `/portal/cases`, `/portal/messages`, `/portal/notifications`, `/portal/security`, `/portal/settings`.
Admin: `/admin/dashboard`, `/admin/applicants`, `/admin/enquiries`, `/admin/assessments`, `/admin/appointments`, `/admin/cases`, `/admin/documents`, `/admin/messages`, `/admin/tasks`, `/admin/calendar`, `/admin/users`, `/admin/reports`, `/admin/audit-logs`, `/admin/settings`.

## 10. Proposed repository layout
Adapt to the actual repository; do not force a restructure without inspection.

```text
frontend/
  app/
    (public)/
    (auth)/
    portal/
    admin/
  components/
    ui/
    public/
    portal/
    admin/
  lib/
    api/
    auth/
    validation/
    utilities/
  hooks/
  types/
  styles/

backend/
  app/
    main.py
    config.py
    core/
    modules/
    integrations/
    workers/
  alembic/
  requirements/
  tests/

docker/
  docker-compose.dev.yml
  docker-compose.staging.yml
  docker-compose.prod.yml
  nginx/
  scripts/

infra/
  terraform/

docs/
project-management/
tests/
```

## 11. Architecture constraints
- Do not run production PostgreSQL in a container; use managed RDS as proposed.
- Do not store production documents in container volumes; use S3.
- Avoid running both Nginx and Caddy without a justified responsibility split. The supplied recommendation is Nginx, with TLS termination at the AWS ALB using ACM.
- Keep business logic independent of deployment choice so EC2/Compose can later move to ECS if justified.
- Do not claim high availability with a single application instance.

## 12. Phase 1 architecture diagrams (baseline)

### 12.1 Logical system & trust-boundary architecture
```mermaid
flowchart TB
    Visitor["Public Visitor / Applicant / Staff Browser"]
    Edge["Edge: Route 53 + CloudFront + AWS WAF (ADR-015 Approved in Principle)"]
    ALB["AWS ALB (ACM TLS Termination)"]
    Nginx["Nginx Internal Reverse Proxy"]
    NextJS["Next.js App Router + Same-Origin BFF"]
    FastAPI["FastAPI Modular Monolith (/api/v1)"]
    Worker["Background Worker & Scheduler"]
    RDS[("Amazon RDS PostgreSQL (Authoritative Store, ap-southeast-2)")]
    Redis[("Redis (Cache / Rate Limit / Queue Coordination)")]
    S3[("Private Amazon S3 (Quarantine + Clean Vault, ap-southeast-2)")]
    ExtSched["Google Calendar & Google Meet APIs (ADR-004 / ODR-004 — Sole Calendar Provider)"]
    ExtEmail["Email Provider: Amazon SES ap-southeast-2 (ADR-007 Approved in Principle)"]

    Visitor -->|HTTPS| Edge --> ALB --> Nginx --> NextJS
    NextJS -->|Same-origin BFF / Internal API| FastAPI
    Visitor -->|Short-lived Presigned URL| S3
    FastAPI --> RDS
    FastAPI --> Redis
    FastAPI -->|Presign / Metadata Verify| S3
    FastAPI --> ExtSched
    ExtSched -->|Signed Webhook -> /api/v1/webhooks/*| ALB
    Redis --> Worker
    Worker --> RDS
    Worker -->|Malware Scan / Verify| S3
    Worker --> ExtEmail
```

### 12.2 Secure document upload & scan sequence
```mermaid
sequenceDiagram
    autonumber
    actor User as Authenticated Applicant / Staff
    participant BFF as Next.js BFF
    participant API as FastAPI Backend
    participant DB as PostgreSQL
    participant S3 as Private S3 (Quarantine Prefix)
    participant Worker as Background Scanner Worker

    User->>BFF: Request upload init (case_id, category, filename, size, mime)
    BFF->>API: Forward with HttpOnly session + CSRF verified
    API->>API: Check RBAC + applicant/case ownership + file constraints
    API->>DB: Insert document (status=PENDING_UPLOAD, random UUID object_key)
    API-->>BFF: Return presigned PUT URL (short-lived) + document_id
    BFF-->>User: Presigned PUT URL
    User->>S3: Direct PUT to quarantine/<uuid>
    User->>BFF: Notify upload complete (document_id)
    BFF->>API: POST /documents/{id}/complete
    API->>S3: HeadObject (verify existence, size, content-type)
    API->>DB: Update scan_status=QUEUED, document_status=QUARANTINED
    API->>Worker: Enqueue scan job
    Worker->>S3: Fetch object bytes, verify magic signature & malware scan
    alt Clean
        Worker->>S3: Copy to clean/<uuid> (or tag) & remove quarantine object
        Worker->>DB: Update scan_status=CLEAN, document_status=AVAILABLE + audit_log
    else Infected or Invalid Signature
        Worker->>DB: Update scan_status=INFECTED/REJECTED, document_status=REJECTED + audit_log
    end
```

### 12.3 Transactional Notification Outbox & Background Jobs Architecture (`WP13` / `HM-017`)
To guarantee reliable delivery of notifications without coupling critical business operations to upstream email provider latency or outages, HAMZ Migration implements the **Transactional Outbox Pattern**:

```mermaid
sequenceDiagram
    autonumber
    actor User as Authenticated Applicant / Staff
    participant BFF as Next.js BFF
    participant API as FastAPI Backend Service
    participant DB as RDS PostgreSQL (Atomic Tx)
    participant Worker as BackgroundJobRunner Worker
    participant Storage as Local Email Vault / SES

    User->>BFF: Submit business action (e.g. book appointment)
    BFF->>API: Forward request with session & CSRF
    API->>API: Validate authorization & business constraints
    rect rgb(240, 248, 255)
        Note over API,DB: Single ACID Database Transaction
        API->>DB: 1. Persist business record (Appointment / Case / User)
        API->>DB: 2. Insert outbox Notification (status=QUEUED)
        API->>DB: 3. Insert BackgroundJob (job_type=EMAIL_NOTIFICATION, status=QUEUED)
        opt Scheduled Future Reminder (e.g. 24h prior)
            API->>DB: 4. Insert 24h reminder BackgroundJob (scheduled_for = starts_at - 24h)
        end
    end
    API-->>BFF: 200 OK / 201 Created (immediate response)
    BFF-->>User: Immediate success confirmation

    loop Worker Loop (Autonomous or On-Demand)
        Worker->>DB: SELECT ... FOR UPDATE SKIP LOCKED (claim batch)
        DB-->>Worker: Return claimed jobs (status -> IN_PROGRESS)
        Worker->>Storage: Render template & deliver email
        alt Delivery Succeeded
            Worker->>DB: UPDATE BackgroundJob & Notification status=SENT, completed_at=now()
        else Upstream Failure (attempts < 3)
            Worker->>DB: UPDATE status=QUEUED, scheduled_for = now() + (30s * 2^attempts)
        else Upstream Failure (attempts >= 3)
            Worker->>DB: UPDATE BackgroundJob status=DEAD_LETTER, Notification status=FAILED
        end
    end
```

#### Outbox & Background Worker Principles:
1. **Guaranteed Delivery without Two-Phase Commit:** Business entities, `notifications`, and `background_jobs` are committed in the same database transaction. An email provider outage never rolls back an appointment or document request.
2. **At-Least-Once Delivery Semantics (`DEF-WP13-01`):** Outbox email delivery is guaranteed **at-least-once**, not exactly-once. Because external email dispatch (via Amazon SES or filesystem output) and PostgreSQL status persistence cannot participate in a single distributed two-phase commit, a worker host crash or network failure occurring after email transmission but before `self._db.commit()` records the `SENT` status will roll back the database transaction. The job will revert to `QUEUED` and be re-delivered on a subsequent sweep, resulting in a duplicate external email.
3. **PostgreSQL SKIP LOCKED Concurrency:** Workers query pending jobs using `SELECT ... FOR UPDATE SKIP LOCKED`. This guarantees mutual exclusion among active concurrent worker threads, preventing race conditions and simultaneous double-claims, but does not eliminate external delivery retry duplication. Idempotency keys (`idempotency_key`) on `BackgroundJob` prevent duplicate job insertion into the database, but do not prevent external re-delivery upon interrupted transaction commit.
4. **Exponential Backoff & Dead-Letter Isolation:** Failed jobs retry up to 3 times with exponential backoff ($30 \times 2^{\text{attempts}}$ seconds: 30s, 60s, 120s). Jobs exceeding the retry limit transition to `DEAD_LETTER` with `last_error` recorded, preventing toxic jobs from blocking the queue.
5. **Stale SENDING Recovery Boundary (`DEF-WP13-02`):** In the active implementation, the worker flushes `status = SENDING` within its ongoing database transaction without committing it in an independent transaction. Consequently, an unexpected process kill (`SIGKILL` or OOM) abruptly closes the database connection, causing PostgreSQL to automatically roll back the uncommitted `SENDING` state and return the job to `QUEUED`. If future architecture refactoring commits `SENDING` in an isolated pre-dispatch transaction, an automated stale-job sweeper (`status == SENDING AND updated_at < now - heartbeat_timeout`) must be implemented to prevent orphaned jobs.
6. **Local Security & Zero Cloud Spend:** Under local development (`EMAIL_PROVIDER_MODE=local`), `LocalFilesystemEmailProvider` writes RFC 822 / HTML preview files to `backend/storage/emails/` with POSIX `0700` directory and `0600` file permissions. Amazon SES is stubbed and fails closed.
7. **Anti-XSS & Strict URL Scheme Whitelisting (`DEF-WP13-03`):** `EmailTemplateEngine` strictly validates that all URLs rendered into `href` attributes (`portal_url`, `join_url`, `booking_url`, `verification_url`, `reset_url`) must be absolute URLs matching authorized schemes (`http://` or `https://`) with a valid host and no control characters. In addition, all dynamic user variables are recursively HTML-escaped. Appointment times are rendered in both Melbourne (`Australia/Melbourne`, AEDT/AEST) and Pakistan (`Asia/Karachi`, PKT).
