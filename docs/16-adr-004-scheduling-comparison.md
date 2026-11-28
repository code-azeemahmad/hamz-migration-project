# ADR-004 Technical Comparison: Self-Hosted Cal.com (`ap-southeast-2`) vs. Custom FastAPI Scheduling Module

**Status:** `ADR-004` **`APPROVED` (`ODR-002` & `ODR-004` — 28 November 2026, Project owner)** — **Option A: Custom FastAPI Scheduling Engine with direct Google Calendar API integration** (mandatory Day-1 two-way Google Calendar synchronization; Microsoft Outlook/Graph/Teams excluded per `ODR-004`; local-only engineering authorized under WP8 Option B while AWS/prod remain gated).
**Owner Constraints Applied (`ODR-001` & `ODR-002`):**
- **Day-1 Two-Way Sync (`ODR-002`):** Mandatory two-way Google Calendar and Microsoft Outlook / Microsoft 365 synchronization from Day 1 (multiple conflict-checking calendars + one designated primary write calendar per consultant).
- **Approved Policies (`ODR-002`):** Sync failure = **Option A (Fail Closed)**; External event deletion = **Option A (Preserve & Automatically Recreate)**; Video meeting links = **Option C (Both Automatic Google Meet / MS Teams & Manual URLs)**.
- **Strict Australian Data Residency (`ODR-001`):** Primary PostgreSQL/app hosting in `ap-southeast-2` (Sydney), minimal non-sensitive metadata in external calendar events, and APP 5 / APP 8 subprocessor review (`LBV-11`, `LBV-12`, `LBV-14`).
- *(Historical reconciliation: an earlier commit `b4a8042` marked `ADR-004` approved for an `.ics`-only module without external sync; WP1–WP5 restored `ADR-004` to `OPEN`, verified mandatory Day-1 two-way sync, and recorded the authoritative owner approval in `ODR-002` on 2026-11-28.)*

---

## 1. Executive Framing

Because `ODR-001` establishes **strict Australian data residency**, external US/EU SaaS scheduling platforms (Cal.com Cloud, Calendly) introduce APP 8 cross-border disclosure friction. The two primary onshore options are:

1. **Option 1 — Self-Hosted Cal.com inside the `ap-southeast-2` VPC** (running in Docker Compose on EC2 with a dedicated database/schema on Sydney RDS PostgreSQL).
2. **Option 2 — Custom FastAPI Scheduling Module** (implemented inside the FastAPI modular monolith using the `consultation_types`, `appointments`, `appointment_events`, `meeting_details`, and `appointment_reminders` tables already modeled in `docs/04a-erd-and-schema-spec.md`).

---

## 2. Dimension-by-Dimension Evaluation

> **Historical Context Notice:** Table cells below preserve the pre-WP3 comparison (when `.ics`-only without two-way sync was still under evaluation). Under **`ODR-002` (`2026-11-28`)**, Day-1 two-way Google Calendar and Microsoft Graph synchronization is mandatory; see **Section 3** for the authoritative approved architecture.

### 2.1 Data Residency (`ODR-001` / Australian Privacy Act APP 8)
| Aspect | Self-Hosted Cal.com (`ap-southeast-2`) | Custom FastAPI Scheduling Module |
|---|---|---|
| **Booking PII & Slot Storage** | Stored in Sydney RDS PostgreSQL if deployed inside `ap-southeast-2` VPC with telemetry disabled (`CALCOM_TELEMETRY_DISABLED=1`). | 100% stored in the single Sydney RDS PostgreSQL database (`ap-southeast-2`). Zero extra app telemetry or external SaaS cookies. |
| **External Calendar / Meeting Links** | If connected to Google Calendar / Microsoft 365 or Google Meet / Zoom, calendar event payloads (title, attendee email/name, time) still flow to Google/Microsoft/Zoom servers outside Australia. | Same if Google/Microsoft/Zoom APIs are integrated; **however**, if Release 1 uses Admin-configured availability + Amazon SES (`ap-southeast-2`) `.ics` calendar attachments + pre-configured/manual meeting links, **zero booking PII leaves `ap-southeast-2`** (aside from recipient email delivery). |
| **Subprocessor Audit Surface** | Requires auditing Cal.com telemetry, third-party OAuth integrations, and package dependencies. | Minimal: only AWS (`ap-southeast-2`) + any explicitly chosen video meeting tool. |

### 2.2 Calendar Integrations & UX Fit (`reference_ui/app.jpeg`, `schedule.jpeg`)
| Aspect | Self-Hosted Cal.com (`ap-southeast-2`) | Custom FastAPI Scheduling Module |
|---|---|---|
| **Two-Way Calendar Sync (Google / Outlook)** | **Built-in:** Real-time busy-time conflict checking against consultant's personal Google/Outlook calendars, buffers, and automatic calendar event creation. | **Must be built** if required (OAuth2, token refresh, free/busy polling/webhooks). Simpler alternative: manage consultant availability + blocked dates directly in HAMZ Admin Dashboard and attach standard `.ics` invites in SES emails. |
| **Dual-Timezone UX (`PKT` + `AEST/AEDT`)** | Cal.com's built-in embed defaults to single selected timezone; rendering the exact dual-timezone (`Asia/Karachi` + `Australia/Melbourne` with date-specific DST and `+1d` badge from `app.jpeg`/`schedule.jpeg`) requires building a custom Next.js UI calling Cal.com APIs anyway. | **Native fit:** Next.js renders the exact dual-timezone slot picker from FastAPI availability endpoints using `zoneinfo` (`Australia/Melbourne` & `Asia/Karachi`). |
| **Case / Enquiry Linkage** | Requires webhook reconciliation (`webhook_events`) to link Cal.com bookings back to `enquiries`, `applicants`, and `cases`. | **Single ACID transaction:** Booking creates/updates `appointments`, `enquiries`, `appointment_events`, and `appointment_reminders` atomically with zero webhook lag or state drift. |

### 2.3 Security & Attack Surface
| Aspect | Self-Hosted Cal.com (`ap-southeast-2`) | Custom FastAPI Scheduling Module |
|---|---|---|
| **Application Surface** | Introduces a second large Next.js/Node/Prisma application into the VPC. Must disable open signups, restrict Cal.com admin routes behind private access/VPN or strong auth, and monitor Cal.com CVEs. | **Single unified perimeter:** Protected by the same FastAPI RBAC, resource ownership checks, Argon2id/BFF session rules, CSRF, and rate limiting (`docs/06`, `docs/07`). |
| **OAuth Token Storage** | Cal.com stores Google/Microsoft OAuth refresh tokens in its database (requires strict encryption key management). | Zero external OAuth tokens stored unless Google/Microsoft integration is explicitly added later. |
| **Webhook & Replay Surface** | Requires public/edge webhook endpoint (`POST /api/v1/webhooks/calcom`), HMAC verification, and idempotency reconciliation (`webhook_events`). | No external scheduling webhook required for internal bookings; eliminates webhook spoofing/out-of-order reconciliation failure modes. |
| **Public Upload Rule (`ADR-016`)** | Must ensure Cal.com booking questions/forms do **not** allow file uploads or sensitive immigration history collection. | Schema & Pydantic validation enforce constrained intake fields only; uploads stay gated behind `/portal/documents`. |

### 2.4 Operational Maintenance & Licensing
| Aspect | Self-Hosted Cal.com (`ap-southeast-2`) | Custom FastAPI Scheduling Module |
|---|---|---|
| **Ongoing Ops & Upgrades** | **Medium–High:** Rapid upstream release cycle, Prisma DB migrations, container rebuilds, Google OAuth verification (sensitive calendar scopes require Google app review for production), and separate backup coordination. | **Low:** Lives inside the existing FastAPI modular monolith (`ADR-001`) with a single Alembic migration stream and pytest suite. |
| **Licensing Considerations** | Cal.com core uses AGPLv3, and certain enterprise/multi-team/white-label capabilities fall under Cal.com's commercial/Enterprise license. Legal/license review is required before self-hosting or modifying. | 100% proprietary project code under your ownership; zero third-party scheduling license constraints. |

### 2.5 Scalability & Double-Booking Concurrency
| Aspect | Self-Hosted Cal.com (`ap-southeast-2`) | Custom FastAPI Scheduling Module |
|---|---|---|
| **Concurrency / Double-Booking** | Handled by Cal.com's internal booking lock + FastAPI `UNIQUE(provider, provider_booking_id)` reconciliation. | Handled atomically in PostgreSQL using `SELECT ... FOR UPDATE` on consultant availability/slots plus a PostgreSQL `EXCLUDE USING gist (consultant_user_id WITH =, tstzrange(starts_at, ends_at) WITH &&) WHERE (status IN ('PENDING', 'CONFIRMED'))` constraint + `idempotency_key`. |
| **Traffic Fit** | Heavy runtime for low-to-moderate consultancy volume; handles multi-consultant round-robin if team grows significantly. | Easily handles hundreds of bookings/minute on minimal RDS/FastAPI resources; straightforward to extend for multiple consultants in `consultation_types` + consultant availability schedules. |

### 2.6 Realistic AWS Cost Drivers (`ap-southeast-2`)
> Note: Exact monthly bills depend on final instance sizing and AWS pricing at provisioning time; figures below compare *cost drivers* under the `ODR-001` EC2 + Docker Compose baseline (`ADR-003`).

| Cost Driver | Self-Hosted Cal.com (`ap-southeast-2`) | Custom FastAPI Scheduling Module |
|---|---|---|
| **EC2 Compute & RAM** | Cal.com (Next.js/Node + Prisma) typically adds ~1–2+ GiB RAM overhead alongside Next.js + FastAPI + Worker + ClamAV + Redis + Nginx. This makes a `t4g.small` (2 GiB) insufficient and pushes EC2 up to **`t4g.medium` (4 GiB) or `t4g.large` (8 GiB)** (or a dedicated EC2 instance). | **$0 extra compute:** Runs inside the already-planned FastAPI + PostgreSQL containers. |
| **RDS PostgreSQL** | Needs a separate database/schema, extra connection pool slots, and higher memory pressure (`db.t4g.small` 2 GiB minimum recommended over `db.t4g.micro` 1 GiB). Note: AWS RDS docs recommend T-class instances for dev/test and M-class (`db.m6g`/`db.m7g`) for sustained production loads if CPU/memory grows. | **$0 extra RDS tier:** Shares existing FastAPI connection pool and tables (`docs/04a`). |
| **CloudWatch Logs / EBS** | Additional container logs and image layers in ECR (`ap-southeast-2`). | Negligible incremental log/EBS footprint. |
| **Engineering Build Effort** | Lower Phase 6 backend logic for availability/calendar OAuth sync; **higher** DevOps/Docker/webhook-reconciliation/OAuth-review setup. | **Higher** Phase 6 backend work if 2-way Google/Outlook sync is required; **comparable or lower** overall effort if availability is managed in the Admin Portal + `.ics` SES emails. |

---

## 3. WP4 Technical Verification & Approved Outcome (`ODR-002`, 2026-11-28)

Following the owner's Day-1 two-way sync mandate (WP3) and independent technical verification (WP4):
1. **Why Self-Hosted Cal.com (Option B) Was Rejected:**
   - **Licensing split:** `calcom/cal.diy` (MIT) removes Teams, Organizations, Workflows, Routing Forms, and SSO and is positioned strictly for personal/non-production use; commercial/team self-hosting requires a paid `CALCOM_LICENSE_KEY` / Enterprise agreement.
   - **External edit/deletion sync gap:** Verified `calcom/cal.com` GitHub Issue `#29720` (and related `#12182`, `#1919`) shows external deletes/edits inside Google Calendar do not reliably cancel/reconcile bookings in Cal.com automatically.
   - **No OAuth relief:** Self-hosted Cal.com still requires HAMZ to register, verify, and maintain its own Google Cloud OAuth app (Sensitive Scope Verification) and Microsoft Entra ID app.
   - **Split-brain & AWS overhead:** Adds Node/Next.js + Prisma + second schema + SSRF webhook constraints inside `ap-southeast-2` without removing reconciliation complexity.
2. **Approved Architecture (`ADR-004` Option A via `ODR-002`):**
   - **Custom FastAPI Scheduling Engine** with direct Google Calendar (`events.watch` + `syncToken` + `freebusy.query`) and Microsoft Graph (`/subscriptions` + `calendarView/delta` + `getSchedule`) integrations, transactional PostgreSQL locking (`FOR UPDATE` / advisory lock + `EXCLUDE USING gist`), `background_jobs` outbox, and fail-closed / preserve-and-recreate / auto+manual video link policies.
   - *(Note: Sections 1–2 above retain the original pre-WP3 comparison context for historical traceability.)*
