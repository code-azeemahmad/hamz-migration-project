# Appointment and Consultation Workflow

## 1. Product intent
Booking is a business workflow, not just a calendar embed. The platform must reconcile provider state with its own authoritative appointment record.

## 2. Provider choice (`ADR-004` — OPEN)
Cal.com (including self-hosted in `ap-southeast-2`) and Calendly have been identified as candidates, alongside a custom booking engine. **No provider is selected (`ADR-004` remains OPEN under `ODR-001`)** until features, pricing, reliability, webhook/API support, operational responsibility, and **strict Australian data residency (`ODR-001`)** are reviewed and approved. Do not introduce provider-specific implementation dependencies before `ADR-004` is decided.

## 3. Hybrid architecture
If an external scheduling provider is chosen, it manages calendar/slot coordination while FastAPI maintains the internal authoritative business record and reconciles signed webhooks. Payments are deferred from Release 1 in principle (`ADR-006` / `ODR-001`).

## 4. Booking flow
1. Applicant chooses consultation type.
2. Applicant supplies basic contact details.
3. Applicant selects online, phone or in-person format.
4. Backend retrieves provider availability.
5. Applicant selects slot in their chosen timezone.
6. Backend revalidates and creates booking with provider.
7. Provider sends webhook.
8. Backend verifies signature, validates event, checks idempotency and persists appointment.
9. Notification is queued.
10. Portal displays reconciled booking details.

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

## 7. Concurrency and idempotency
- Revalidate slot availability at booking time.
- Use provider atomic booking mechanism.
- Use idempotency keys where supported.
- Enforce unique provider event/booking IDs in PostgreSQL.
- Use short-lived Redis reservations only if required.
- Reconcile booking/cancellation via webhooks and periodic jobs.
- Frontend availability checks are not a concurrency control.

## 8. Meeting details
Support Google Meet, Zoom, provider-integrated meeting links, phone and Melbourne office as possible modes. Store meeting reference and URL securely. Never expose private meeting links on public pages.

## 9. Reminders and notifications
Queue confirmations, reschedule/cancellation notices and reminders. Email provider failures must not roll back a successfully committed booking. Track delivery attempts and failures.

## 10. Decisions required
- Scheduling provider and hosting mode
- Consultation types and durations
- Availability rules and buffers
- Cancellation/rescheduling windows
- Payment requirements
- Meeting providers
- Consultant timezone and office calendar
- Provider data residency and subprocessors
