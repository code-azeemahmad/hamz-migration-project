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

## 12. Work Package 12B Targeted Remediation Baseline (2026-11-29)

In response to the independent WP12A audit findings, the scheduling engine underwent targeted security and integration remediation:

1. **Strict Consultant Scoping & Meeting URL Decryption Gating (`DEF-WP12-01` & `DEF-WP12-02`):**
   - Remedied consultant authorization across `get_appointment`, `cancel_appointment`, and `reschedule_appointment`.
   - Consultants are strictly scoped to their assigned appointments (`appt.consultant_user_id == principal.user.id`). Unassigned consultants attempting to inspect, cancel, or reschedule another consultant's appointment are rejected with HTTP 403 `FORBIDDEN`.
   - Meeting URL decryption (`join_url_ciphertext`) occurs strictly inside `_to_appointment_response()` **after** authorization checks pass, preventing unauthorized access to Google Meet links.
   - Global override privileges are preserved strictly for `super_admin` and `operations_staff`.

2. **Live Public BFF Integration (`DEF-WP12-03`):**
   - Wired `frontend/components/public/consultation-booking-flow.tsx` directly to `/api/public/booking/consultation-types` and `/api/public/booking/slots`.
   - Implemented dynamic date selection, dual-timezone display (`Australia/Melbourne` / `Asia/Karachi`), loading skeletons, error states with retry mechanisms, and empty states.
   - Preserves ADR-016 security enforcement: public document upload is removed, with booking confirmation completed through the authenticated Applicant Portal.

3. **Safe Consultant Selection & Availability Validation (`DEF-WP12-04`):**
   - Eliminated unsafe arbitrary fallback (`consultants[0]`).
   - When consultant is omitted, `_find_eligible_consultant()` queries active consultants in deterministic order (`User.id.asc()`) and validates:
     1. Calendar sync freshness (`is_calendar_sync_fresh`),
     2. Configured availability rules (`ConsultantAvailabilityRule`),
     3. Absence of blackouts (`ConsultantBlackout`),
     4. Absence of external busy blocks (`ExternalCalendarBusyBlock`),
     5. Absence of overlapping confirmed appointments.
   - If no consultant meets all criteria, returns HTTP 409 `NO_CONSULTANTS_AVAILABLE`.
   - Explicitly requested consultants undergo identical validation, returning HTTP 503 `CALENDAR_SYNC_STALE`, HTTP 409 `BOOKING_CONFLICT`, or HTTP 400 `CONSULTANT_NOT_AVAILABLE`.

4. **Hermetic Integration Tests (`DEF-WP12-05`):**
   - In `frontend/tests/bff-appointments-integration.test.ts`, tests provision dedicated synthetic consultant identities and book slots at least 48 hours in the future (`Date.now() + 3 * 86400000`).
   - Eliminates slot collisions and false-positive 24-hour notice failures across repeated test executions.

5. **Configurable Minimum Booking Notice (`DEF-WP12-06`):**
   - Added `min_booking_notice_hours: int = Field(default=2, ge=0, le=168)` to `Settings` in `backend/app/core/config.py`.
   - Integrated into `AvailabilityService` and `AppointmentService` for booking and rescheduling calculations.
   - Documented as an unratified technical default pending formal Project Owner ratification under `LBV-07`.

## 13. Work Package 13 Outbox & Notification Integration Baseline (2026-11-29)

As part of WP13 (`HM-017`), appointment scheduling is directly integrated with the transactional notification outbox and background worker:

1. **Atomic Booking Outbox Enqueueing:**
   - When `AppointmentService.book_appointment()` commits a booking, it atomically enqueues an `APPOINTMENT_CONFIRMATION` notification in the outbox (`status=QUEUED`) along with an immediate background delivery job.
   - It also schedules an automated 24-hour appointment reminder (`24_HOUR_EMAIL`) in the outbox set to fire at `starts_at - 24 hours` (`status=QUEUED`).

2. **Rescheduling Outbox Updates & Reminder Annulment (`DEF-WP13-04`):**
   - When an appointment is rescheduled via `reschedule_appointment()`, it atomically:
     - Enqueues an `APPOINTMENT_RESCHEDULED` notification with updated Melbourne and Pakistan timestamps.
     - Recalculates reminder time (`new_starts_at - 24 hours`). If the new appointment start time is $>24\text{ hours}$ away, updates the pending 24-hour reminder job in `appointment_reminders` to the new reminder time.
     - If the appointment is rescheduled to $\le 24\text{ hours}$ away from the current time, automatically marks any existing pending reminder as `CANCELLED`, ensuring that obsolete reminder emails are never delivered.

3. **Cancellation Lifecycle & Reminder Annulment:**
   - When an appointment is cancelled via `cancel_appointment()`, it atomically:
     - Enqueues an `APPOINTMENT_CANCELLED` notification.
     - Transitions any pending 24-hour reminder jobs in `appointment_reminders` from `QUEUED` to `CANCELLED` (leveraging Alembic migration `0009_delivery_status_cancelled`), guaranteeing that applicants do not receive reminders for cancelled consultations.

4. **Delivery Semantics & Security Policy (`DEF-WP13-01`, `DEF-WP13-03`):**
   - Notification delivery operates on an **at-least-once** guarantee. In rare worker crash or network timeout events occurring between external email dispatch and PostgreSQL commit, an uncommitted job will roll back and be re-delivered upon worker recovery.
   - All appointment links (`portal_url`, `join_url`, `booking_url`) are strictly validated against authorized absolute HTTP/HTTPS schemes with host verification before rendering.
   - In local development, all confirmation, reminder, reschedule, and cancellation emails are formatted by `EmailTemplateEngine` and written to `backend/storage/emails/` with POSIX `0700`/`0600` permissions. No external SES calls or cloud spend are incurred.

## 14. Portal booking (HM-032, 2026-12-04)
The applicant books inside the portal; the public page only previews times (applicants must be signed in to book, ADR-016).

- **Portal:** Appointments → **Book a consultation** (also from the overview). The form loads live consultation types and 21 days of slots (`GET /public/booking/slots`), shown in Pakistan or Melbourne time. The applicant picks a meeting mode, a day and a time, and may link **one of their own** cases and add notes (≤ 1000 characters). Submit calls `POST /api/applicant/appointments` → `POST /api/v1/applicant/appointments/book` with the slot's `consultant_user_id` and an idempotency key generated per form (`portal-<uuid>`, held in React state only, never in browser storage).
- **If the time has gone** (`BOOKING_CONFLICT`, `CONSULTANT_NOT_AVAILABLE`, `MINIMUM_NOTICE_REQUIRED`, stale calendar sync, …) the form says so, clears the choice and reloads the times. Other errors are shown as the server words them.
- **Public page (`/book-consultation`, redesigned in HM-033 phase 2):** three steps: consultation and meeting mode; day and time (live slots only, grouped by consultant, nothing preselected; no fallback or sample times); review. The page asks for no name or email (they were never sent anywhere, so the step was removed for data minimisation). The review step says the time is not booked yet and links to sign in.
- **Choosing a time (HM-034, both the public page and the portal form):** rules in `frontend/lib/utilities/booking-times.ts`.
  - **One search per consultation type.** The public page asks for about two weeks of times in one request (the API reads `start_date`/`end_date` as UTC days, so the window is a day wider). It groups them by calendar day in the chosen clock. Changing the day or the clock needs no new request.
  - **Days are listed with how many times they have.** Days without times stay visible but greyed out and cannot be chosen. The page opens on the first day with times, and a "Next available" button picks the earliest time in one click.
  - **Both clocks on every time.** Each time shows the other office's clock (e.g. "10:00 am", "4:00 am in Pakistan"), including "previous day" or "next day" where the date differs. Times outside comfortable hours on the other side are marked: night 00:00–03:59, early morning 04:00–07:59, late evening from 21:00. These thresholds are a technical default and can be adjusted.
  - **Filter.** "Only times that suit both Pakistan and Melbourne" keeps times between 8 am and 9 pm on both clocks. A chosen time that falls outside is cleared, with a note.
  - **Grouping.** Times are grouped Morning (before 12:00), Afternoon (12:00–16:59) and Evening (from 17:00) in the chosen clock.
  - **Starting clock** (owner decision, 2026-12-05): Pakistan time when the device is set to Pakistan; Melbourne time for Australian devices and everyone else. Visitors can switch. The public page works this out when the visitor reaches the time step, so server and browser render the same.
- **Public page → portal:** the review step's "Sign in to confirm" links to `/login?redirect=` + `/portal?book=1&type=<uuid>&start=<ISO>&consultant=<uuid>&mode=<MODE>&tz=<IANA>`. Only catalogue ids, the start time and display choices travel in the URL (never name or email). `getSafeRedirectPath` keeps the query; `AuthGate` now preserves the query when it sends a signed-out visitor to sign in. The portal validates every parameter (UUID, ISO instant with offset, mode and timezone allow-lists), opens the booking form, keeps the time if it is still offered (otherwise says it is no longer available), and replaces the hand-off query with `?section=appointments` (HM-033 phase 3: portal sections have their own URLs), so a reload does not reopen the hand-off.
- **Server-side rules (authoritative):** a `case_id` or `enquiry_id` must belong to the booking applicant (else `404 CASE_NOT_FOUND` / `ENQUIRY_NOT_FOUND`, nothing booked; `SEC-28`). An idempotency key replays only the same applicant's appointment; another applicant reusing it gets `409 IDEMPOTENCY_KEY_CONFLICT` with nothing of the original returned (`SEC-29`). Slot search offers only **active** consultants, matching the booking check (`DEF-BOOK-03`).
- **Tests:** backend `tests/test_portal_booking.py`; Vitest `tests/portal-booking.test.tsx`; Playwright `e2e/booking.spec.ts` (portal booking, and public page → sign-in → prefilled portal booking).

