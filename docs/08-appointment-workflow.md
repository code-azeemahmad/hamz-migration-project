# Appointment and Consultation Workflow

## 1. Product intent
Booking is a business workflow, not just a calendar embed. The platform must reconcile provider state with its own authoritative appointment record.

## 2. Provider choice (`ADR-004` — APPROVED via `ODR-002` & `ODR-004`, 2026-11-28)
Per owner decision (`ODR-002` & `ODR-004`, 28 November 2026), `ADR-004` is **APPROVED — Option A: Custom FastAPI Scheduling Engine with direct Google Calendar API integration** (Microsoft Outlook/Graph/Teams excluded per `ODR-004`).
- **Day-1 Two-Way Google Calendar Synchronization:** Mandatory from Day 1 (`events.watch` + `syncToken` + `freebusy.query` + `events` CRUD).
- **No External Scheduling SaaS:** Self-hosted Cal.com, Cal.com Cloud, Calendly, and Microsoft integrations are not used.
- *(Historical note: an earlier commit `b4a8042` described an `.ics`-only module without external sync; `ODR-002` supersedes that draft with mandatory Day-1 two-way Google/Microsoft sync.)*

## 3. Authoritative booking architecture
FastAPI owns all scheduling business logic, slot calculation, availability rules, buffers, blackouts, and appointment lifecycle inside RDS PostgreSQL (`ap-southeast-2`). **PostgreSQL remains the authoritative source of truth for HAMZ appointments.**
- Each consultant may connect **multiple external calendars** (Google and/or Microsoft) as **conflict-checking sources**, with **one designated primary write calendar** per consultant.
- Payments remain deferred from Release 1 (`ADR-006` / `ODR-001`).

## 4. Booking flow
1. Applicant chooses consultation type.
2. Applicant supplies basic contact details (no public document uploads per `ADR-016`).
3. Applicant selects online, phone or in-person format.
4. Backend evaluates consultant availability rules, blackouts, buffers, active HAMZ `appointments`, and synchronized `external_calendar_busy_blocks` (plus live `freebusy`/`getSchedule` freshness guard), failing closed if the consultant's external sync is stale or unavailable.
5. Applicant selects slot in their chosen IANA timezone.
6. Backend acquires per-consultant transaction lock, revalidates slot + external freshness, persists the appointment in PostgreSQL, and atomically enqueues outbound Google/Microsoft calendar-creation + notification jobs (`background_jobs` outbox).
7. Background worker creates the external calendar event (with minimal non-sensitive metadata and correlation ID) and stores external event mapping + ETag/changeKey.
8. Inbound provider notifications (`events.watch` / Graph `/subscriptions`) trigger incremental delta/syncToken fetches to detect external busy changes, edits, or deletions.
9. Notification/reminder jobs deliver confirmation and meeting link.
10. Portal displays authoritative PostgreSQL appointment state.

Do not mark confirmed solely because the browser displays success.

## 5. Appointment lifecycle
Candidate states:
- PENDING
- CONFIRMED
- RESCHEDULED (prefer event/history representation alongside current status)
- CANCELLED
- COMPLETED
- NO_SHOW

Keep appointment history: who changed what, when and why.

## 6. Time zones
- Store instants as UTC/TIMESTAMPTZ.
- Store IANA timezone identifiers, e.g. `Australia/Melbourne`, `Asia/Karachi`.
- Display in applicant timezone and consultant's configured timezone.
- Use date-specific daylight-saving rules; never use a fixed offset.
- Confirm time zone explicitly in booking review and confirmation.

## 7. Concurrency, idempotency, and two-way sync policies (`ODR-002`)
- **Concurrency & Double-Booking Prevention:**
  - Acquire a per-consultant database lock (`SELECT ... FOR UPDATE` / advisory lock) during booking/reschedule transactions.
  - Enforce PostgreSQL `btree_gist` `EXCLUDE USING gist` over buffered `[starts_at - buffer_before, ends_at + buffer_after)` on `PENDING`/`CONFIRMED` appointments.
  - Check `consultant_availability_rules`, `consultant_blackouts`, and `external_calendar_busy_blocks` across all active conflict-checking calendars (excluding the appointment's own external event during reschedules, ignoring `transparent`/`free` events, and expanding recurring events).
  - Use `idempotency_key` and unique `(connection_id, external_event_id)` / `(appointment_id, connection_id)` constraints; frontend availability checks are never a concurrency control.
- **Two-Way Sync & Recovery:**
  - Use Google `events.watch` + `syncToken` (`410 Gone` `fullSyncRequired` → full baseline `events.list` resync), backed by periodic safety sweeps and proactive <24h channel renewal.
  - Suppress echo-webhook loops by comparing inbound `etag` and `last_synced_hash` on `appointment_external_events` so HAMZ's own outbound create, update, or recreate operations do not trigger duplicate updates.
  - Honor HTTP `403`/`429` rate limits (truncated exponential backoff with jitter).
- **Approved Policy — Sync Failure (Option A: Fail Closed):**
  - If external calendar sync is unavailable, stale beyond SLA, or cannot be verified, **stop accepting new public bookings for the affected consultant**.
  - Keep existing confirmed HAMZ appointments intact, record the sync failure, alert administrators, and resume public booking only after connectivity and freshness are restored and verified.
- **Approved Policy — External Event Deletion (Option A: Preserve and Automatically Recreate):**
  - Distinguish manual external deletion from legitimate HAMZ-initiated cancellation.
  - If a consultant manually deletes an externally synchronized appointment event in Google Calendar or Outlook, detect the deletion, keep the HAMZ appointment `CONFIRMED`, **automatically recreate** the external calendar event, notify the consultant and administrator, and record detection, recreation attempt, result, and notification in `audit_logs`.

## 8. Meeting details (Option C — Automatic Google Meet & Manual Links)
- Support **automatic** Google Meet link generation (Google Calendar `conferenceData`) where Google account tier, OAuth permissions, and Workspace policies permit.
- Support **manual meeting URLs** as a first-class alternative and fallback; allow authorized administrators or consultants to provide or update a manual link.
- **Important Permission Rule:** Do **not** assume calendar OAuth scopes (`calendar.events`) automatically grant Google Meet creation across all Google account tiers. Document and handle permission/generation failures gracefully by falling back to manual link entry and alerting staff. Microsoft Teams is excluded (`ODR-004`).
- Store meeting reference and encrypted/protected URL securely in `meeting_details` (`join_url_ciphertext`), include the link in relevant applicant notifications, audit all meeting-link changes, and never expose private meeting links on public pages.

## 9. Reminders, privacy minimization, and notifications
- Queue confirmations, reschedule/cancellation notices, and reminders via `background_jobs` / `notifications`. Email failures must not roll back a committed booking.
- **External Calendar Data Minimization:** Never place sensitive visa, passport, health, character, or case details in external Google/Microsoft event titles or descriptions; send only minimal operational metadata (booking reference, minimal title, UTC time, meeting link).

## 10. Remaining configuration / verification items (`HM-003` / `LBV-07`)
- Consultation types, durations, buffers, and cancellation/rescheduling windows (`LBV-07` — pending owner approval)
- Google Sensitive Scope Verification, Microsoft Entra ID Admin Consent, and APP 5 / APP 8 subprocessor disclosures (`LBV-11`, `LBV-12`, `LBV-14`)

## 11. Work Package 12 Implementation Baseline (2026-11-28)

The core appointment scheduling and two-way calendar sync engine has been implemented locally:
1. **Schema & Tables:**
   - `consultation_types`: Configurable durations (`INITIAL_30` = 30m, `STRATEGY_60` = 60m) and buffers (0m pre, 15m post).
   - `consultant_availability_rules`: Weekly recurring availability windows per consultant with timezone awareness.
   - `consultant_blackouts`: Ad-hoc consultant leave and holiday exclusions.
   - `appointments`: Authoritative booking records with `effective_starts_at` and `effective_ends_at`.
   - `meeting_details`: Secure encrypted meeting credentials (`join_url_ciphertext`) via `LocalFernetEncryptor`.
   - `appointment_events`: State transitions, cancellations, reschedules, and audit trails.
   - `external_calendar_connections`: Google Calendar OAuth connection tracking with status and `last_synced_at`.
   - `external_calendar_busy_blocks`: Synchronized external calendar busy blocks preventing internal bookings.
   - `appointment_external_events`: Outbox and external sync mappings with recreation count tracking.

2. **Concurrency Control:**
   - PostgreSQL `btree_gist` exclusion constraint `ex_appointments_no_buffered_overlap` enforcing `[effective_starts_at, effective_ends_at)` non-overlapping windows per consultant.
   - Database error code `23P01` (`ExclusionViolation`) mapped to HTTP 409 `BOOKING_CONFLICT`.
   - Database row locks (`SELECT ... FOR UPDATE`) during slot reservation and cancellation/rescheduling.
   - Idempotency key tracking preventing duplicate double-submissions.

3. **Timezone & Slot Engine:**
   - Python standard library `zoneinfo.ZoneInfo` for daylight-saving transitions (AEDT/AEST in Melbourne, PKT in Karachi).
   - Dynamic subtraction of working hours, blackout periods, existing appointments with buffers, and external calendar busy blocks.
   - Minimum notice threshold (2 hours) preventing last-minute unworkable bookings.

4. **Self-Service Notice Enforcement:**
   - Strict 24-hour notice backend enforcement for applicant cancellations and reschedules (`starts_at - now < 24h` raises HTTP 422 `LATE_CANCELLATION_DISALLOWED` / `LATE_RESCHEDULE_DISALLOWED`).
   - Staff/Admin override bypass for exceptional circumstances with mandatory audit reason logging.

5. **Two-Way Calendar Sync & Provider Architecture:**
   - Pluggable `CalendarProvider` and `MeetingProvider` protocols.
   - Mock Google Calendar and Google Meet adapters for local engineering ($0 cloud spend).
   - Staleness threshold enforcement (15 minutes): fails closed by stopping new public bookings if consultant calendar sync is stale.
   - ODR-002 Option A external deletion policy: preserves confirmed HAMZ appointments upon external deletion, automatically recreates external event, increments `recreation_count`, and emits an audit event.

