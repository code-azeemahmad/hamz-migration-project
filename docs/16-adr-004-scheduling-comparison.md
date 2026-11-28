# ADR-004 Technical Comparison: Self-Hosted Cal.com (`ap-southeast-2`) vs. Custom FastAPI Scheduling Module

**Status:** `ADR-004` **`APPROVED` (2026-11-28)** — **Custom FastAPI Scheduling Module** (Admin availability + Amazon SES `.ics` invites, 100% `ap-southeast-2`; Phase 6 implementation remains gated on Phase 1 Exit Gate & prior phases)  
**Owner Constraints Applied (`ODR-001`):**
- **Strict Australian Data Residency:** Prioritize `ap-southeast-2` (Sydney), minimize cross-border transfers, and review all subprocessors before adoption.
- **Cost & Security:** EC2 + Docker Compose (`ADR-003` in principle), Amazon SES email-only (`ADR-007` in principle), payments deferred (`ADR-006` in principle), and zero unauthenticated public document uploads (`ADR-016` critical security control).

---

## 1. Executive Framing

Because `ODR-001` establishes **strict Australian data residency**, external US/EU SaaS scheduling platforms (Cal.com Cloud, Calendly) introduce APP 8 cross-border disclosure friction. The two primary onshore options are:

1. **Option 1 — Self-Hosted Cal.com inside the `ap-southeast-2` VPC** (running in Docker Compose on EC2 with a dedicated database/schema on Sydney RDS PostgreSQL).
2. **Option 2 — Custom FastAPI Scheduling Module** (implemented inside the FastAPI modular monolith using the `consultation_types`, `appointments`, `appointment_events`, `meeting_details`, and `appointment_reminders` tables already modeled in `docs/04a-erd-and-schema-spec.md`).

---

## 2. Dimension-by-Dimension Evaluation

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

## 3. Recommendation & Unresolved Owner Questions (`ADR-004` Remains `OPEN`)

### Conditional Recommendation
1. **If Release 1 can manage consultant availability directly inside the HAMZ Admin Dashboard and send `.ics` calendar invites via Amazon SES (`ap-southeast-2`):**  
   → Recommend **Custom FastAPI Scheduling Module**. It gives **100% Australian data residency**, **$0 additional AWS infrastructure cost**, tighter security (no second app/CVE surface or webhook drift), native dual-timezone `PKT`/`AEST` support, and lower ongoing operational maintenance.
2. **If Hamza / consultants strictly require real-time two-way busy-time sync with personal Google Calendar or Microsoft 365 on Day 1:**  
   → Recommend **Self-Hosted Cal.com in `ap-southeast-2`** (with telemetry disabled, strict VPC/admin isolation, AGPLv3/EE license check, and `t4g.medium`/`t4g.large` EC2 sizing), rather than building custom OAuth calendar sync from scratch.

### Unresolved Questions Required to Close `ADR-004`
1. **Two-way personal calendar sync:** Is automatic conflict checking against Hamza's personal Google/Outlook calendar required for Release 1, or is configuring weekly hours + blocked dates inside the HAMZ Admin Portal sufficient?
2. **Video meeting link generation:** Should online consultation links be generated automatically via Google Meet/Zoom API, or entered/reused as a configured consultant meeting room link inside `meeting_details`?
3. **Self-hosted license tolerance:** If self-hosted Cal.com is preferred, is AGPLv3 (or Cal.com commercial licensing if white-labeling/multi-team features are used) acceptable to the business?
