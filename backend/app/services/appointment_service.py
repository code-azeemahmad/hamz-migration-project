from datetime import UTC, datetime, timedelta
from uuid import UUID
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.calendar.base import CalendarProvider, MeetingProvider
from app.calendar.mock_google import default_mock_calendar_provider, default_mock_meet_provider
from app.core.business import BUSINESS_OFFICE_ADDRESS
from app.core.config import get_settings
from app.core.exceptions import AppError
from app.core.urls import build_public_url
from app.models.appointments import (
    Appointment,
    AppointmentEvent,
    MeetingDetail,
)
from app.models.cases import Case
from app.models.enums import AppointmentStatus, MeetingMode, UserStatus
from app.models.identity import Role, User, UserRole
from app.models.intake import Applicant, Enquiry
from app.repositories.appointment_repo import AppointmentRepository
from app.schemas.appointments import (
    AdminAppointmentOverrideRequest,
    AppointmentBookingRequest,
    AppointmentCancelRequest,
    AppointmentEventResponse,
    AppointmentRescheduleRequest,
    AppointmentResponse,
    MeetingDetailResponse,
)
from app.security.audit import AuditService
from app.security.encryption import LocalFernetEncryptor, SecretEncryptor
from app.security.rbac import AuthenticatedPrincipal
from app.services.availability_service import is_calendar_sync_fresh, validate_iana_timezone
from app.services.notification_service import NotificationService


def is_consultant_scoped(principal: AuthenticatedPrincipal) -> bool:
    """Consultants without a broader staff role see and manage only their own appointments."""
    return "consultant" in principal.roles and not (
        principal.roles & {"super_admin", "operations_staff"}
    )


class AppointmentService:
    """Core appointment scheduling engine: booking, concurrency, cancellation, and rescheduling."""

    def __init__(
        self,
        db: Session,
        repo: AppointmentRepository | None = None,
        calendar_provider: CalendarProvider | None = None,
        meet_provider: MeetingProvider | None = None,
        encryptor: SecretEncryptor | None = None,
        min_notice_hours: int | None = None,
        notification_service: NotificationService | None = None,
    ) -> None:
        self._db = db
        self._repo = repo or AppointmentRepository(db)
        self._calendar_provider = calendar_provider or default_mock_calendar_provider
        self._meet_provider = meet_provider or default_mock_meet_provider
        self._encryptor = encryptor or LocalFernetEncryptor()
        self._audit = AuditService(db)
        self._notification_service = notification_service or NotificationService(db)
        self._min_notice_hours = (
            min_notice_hours
            if min_notice_hours is not None
            else get_settings().min_booking_notice_hours
        )

    # -------------------------------------------------------------------------
    # Response Serialization Helper
    # -------------------------------------------------------------------------
    def _to_appointment_response(self, appt: Appointment) -> AppointmentResponse:
        consultation_type = self._repo.get_consultation_type(appt.consultation_type_id)
        consultant_user = (
            self._db.get(User, appt.consultant_user_id) if appt.consultant_user_id else None
        )
        applicant_user = self._db.get(Applicant, appt.applicant_id) if appt.applicant_id else None

        meeting_detail = self._repo.get_meeting_detail(appt.id)
        meeting_detail_resp = None
        if meeting_detail:
            join_url = None
            if meeting_detail.join_url_ciphertext:
                try:
                    join_url = self._encryptor.decrypt(meeting_detail.join_url_ciphertext)
                except Exception:
                    join_url = None
            meeting_detail_resp = MeetingDetailResponse(
                meeting_provider=meeting_detail.meeting_provider,
                meeting_reference=meeting_detail.meeting_reference,
                join_url=join_url,
                office_location=meeting_detail.office_location,
            )

        events = self._repo.list_events_for_appointment(appt.id)
        event_responses = [
            AppointmentEventResponse(
                id=e.id,
                event_type=e.event_type,
                reason=e.reason,
                occurred_at=e.occurred_at,
                actor_user_id=e.actor_user_id,
            )
            for e in events
        ]

        return AppointmentResponse(
            id=appt.id,
            applicant_id=appt.applicant_id,
            applicant_name=applicant_user.full_name if applicant_user else None,
            applicant_email=applicant_user.email_normalized if applicant_user else None,
            consultant_user_id=appt.consultant_user_id,
            consultant_name=consultant_user.full_name if consultant_user else None,
            consultation_type_id=appt.consultation_type_id,
            consultation_type_name=consultation_type.name if consultation_type else None,
            consultation_type_code=consultation_type.code if consultation_type else None,
            rescheduled_from_id=appt.rescheduled_from_id,
            status=appt.status,
            starts_at=appt.starts_at,
            ends_at=appt.ends_at,
            effective_starts_at=appt.effective_starts_at,
            effective_ends_at=appt.effective_ends_at,
            applicant_timezone=appt.applicant_timezone,
            consultant_timezone=appt.consultant_timezone,
            meeting_mode=appt.meeting_mode,
            meeting_details=meeting_detail_resp,
            created_at=appt.created_at,
            updated_at=appt.updated_at,
            events=event_responses,
        )

    # -------------------------------------------------------------------------
    # Consultant Eligibility & Selection Helpers
    # -------------------------------------------------------------------------
    def _validate_consultant_for_booking(
        self,
        consultant_id: UUID,
        effective_starts_at: datetime,
        effective_ends_at: datetime,
        current_time: datetime,
    ) -> None:
        """Validate that a consultant is active, has fresh calendar sync, and is available."""
        consultant_user = self._db.get(User, consultant_id)
        if not consultant_user or consultant_user.status != UserStatus.ACTIVE:
            raise AppError(
                code="CONSULTANT_NOT_FOUND",
                message="Specified consultant not found or inactive.",
                status_code=404,
            )

        is_consultant = (
            self._db.scalar(
                select(UserRole.role_id)
                .join(Role, Role.id == UserRole.role_id)
                .where(UserRole.user_id == consultant_id, Role.code == "consultant")
            )
            is not None
        )
        if not is_consultant:
            raise AppError(
                code="CONSULTANT_NOT_FOUND",
                message="Specified user does not have the consultant role.",
                status_code=404,
            )

        # 1. Fail-closed external calendar sync freshness check
        connections = self._repo.list_active_connections(consultant_id)
        if connections and not is_calendar_sync_fresh(connections, now=current_time):
            stale_msg = (
                "Consultant calendar sync is stale or failing; booking is temporarily disabled."
            )
            raise AppError(
                code="CALENDAR_SYNC_STALE",
                message=stale_msg,
                status_code=503,
            )

        # 2. Availability rules check (if configured)
        rules = self._repo.list_rules_for_consultant(consultant_id, active_only=True)
        if rules:
            covered = False
            for rule in rules:
                rule_tz = validate_iana_timezone(rule.iana_timezone)
                local_start = effective_starts_at.astimezone(rule_tz)
                local_end = effective_ends_at.astimezone(rule_tz)
                is_same_dow = (
                    local_start.weekday() == rule.day_of_week
                    and local_end.weekday() == rule.day_of_week
                )
                fits_hours = (
                    local_start.time() >= rule.local_start_time
                    and local_end.time() <= rule.local_end_time
                )
                if is_same_dow and fits_hours:
                    covered = True
                    break
            if not covered:
                raise AppError(
                    code="CONSULTANT_NOT_AVAILABLE",
                    message="The specified consultant is not available at the requested time.",
                    status_code=400,
                )

        # 3. Consultant blackouts check
        blackouts = self._repo.list_blackouts(
            consultant_id,
            starts_after=effective_starts_at - timedelta(days=1),
            ends_before=effective_ends_at + timedelta(days=1),
        )
        for bo in blackouts:
            if effective_starts_at < bo.ends_at and effective_ends_at > bo.starts_at:
                raise AppError(
                    code="BOOKING_CONFLICT",
                    message="The consultant has a blackout period during the requested time.",
                    status_code=409,
                )

        # 4. External busy blocks check
        busy_blocks = self._repo.list_busy_blocks(
            consultant_id,
            effective_starts_at - timedelta(days=1),
            effective_ends_at + timedelta(days=1),
        )
        for bb in busy_blocks:
            if effective_starts_at < bb.ends_at and effective_ends_at > bb.starts_at:
                raise AppError(
                    code="BOOKING_CONFLICT",
                    message="The consultant is busy on their synchronized external calendar.",
                    status_code=409,
                )

    def _find_eligible_consultant(
        self,
        effective_starts_at: datetime,
        effective_ends_at: datetime,
        current_time: datetime,
    ) -> UUID:
        """Deterministically find the first eligible consultant available for the given slot."""
        consultants = list(
            self._db.scalars(
                select(User)
                .join(UserRole, UserRole.user_id == User.id)
                .join(Role, Role.id == UserRole.role_id)
                .where(Role.code == "consultant", User.status == UserStatus.ACTIVE)
                .order_by(User.id.asc())
            ).all()
        )
        if not consultants:
            raise AppError(
                code="NO_CONSULTANTS_AVAILABLE",
                message="No registered migration consultants are configured in the system.",
                status_code=503,
            )

        for consultant in consultants:
            try:
                self._validate_consultant_for_booking(
                    consultant.id,
                    effective_starts_at,
                    effective_ends_at,
                    current_time,
                )
            except AppError:
                continue

            # Check existing internal appointment conflicts
            existing = self._repo.list_appointments_in_window(
                consultant.id,
                effective_starts_at - timedelta(days=1),
                effective_ends_at + timedelta(days=1),
                statuses=[AppointmentStatus.PENDING, AppointmentStatus.CONFIRMED],
            )
            has_conflict = False
            for ea in existing:
                ea_start = ea.effective_starts_at or (
                    ea.starts_at - timedelta(minutes=ea.buffer_before_minutes)
                )
                ea_end = ea.effective_ends_at or (
                    ea.ends_at + timedelta(minutes=ea.buffer_after_minutes)
                )
                if effective_starts_at < ea_end and effective_ends_at > ea_start:
                    has_conflict = True
                    break
            if has_conflict:
                continue

            return consultant.id

        raise AppError(
            code="NO_CONSULTANTS_AVAILABLE",
            message="No eligible consultants are available at the requested time.",
            status_code=409,
        )

    # -------------------------------------------------------------------------
    # Booking
    # -------------------------------------------------------------------------
    def _idempotent_replay(
        self, existing: Appointment, applicant_id: UUID | None
    ) -> AppointmentResponse:
        if existing.applicant_id != applicant_id:
            raise AppError(
                code="IDEMPOTENCY_KEY_CONFLICT",
                message="This request key has already been used. Please try again.",
                status_code=409,
            )
        return self._to_appointment_response(existing)

    def _assert_links_owned(
        self, payload: AppointmentBookingRequest, applicant_id: UUID | None
    ) -> None:
        if payload.case_id is not None:
            case = self._db.get(Case, payload.case_id)
            if case is None or (applicant_id is not None and case.applicant_id != applicant_id):
                raise AppError(code="CASE_NOT_FOUND", message="Case not found.", status_code=404)
        if payload.enquiry_id is not None:
            enquiry = self._db.get(Enquiry, payload.enquiry_id)
            if enquiry is None or (
                applicant_id is not None and enquiry.applicant_id != applicant_id
            ):
                raise AppError(
                    code="ENQUIRY_NOT_FOUND", message="Enquiry not found.", status_code=404
                )

    def book_appointment(
        self,
        payload: AppointmentBookingRequest,
        principal: AuthenticatedPrincipal,
        *,
        now: datetime | None = None,
        min_notice_hours: int | None = None,
    ) -> AppointmentResponse:
        current_time = now or datetime.now(UTC)

        # 1. Resolve Applicant ID (needed to scope idempotency and ownership checks)
        applicant_id = principal.applicant_id
        if "applicant" in principal.roles and not applicant_id:
            # Look up or auto-link applicant profile
            app_record = self._db.scalar(
                select(Applicant).where(Applicant.user_id == principal.user.id)
            )
            if not app_record:
                app_record = Applicant(
                    user_id=principal.user.id,
                    email_normalized=principal.user.email.lower(),
                    full_name=principal.user.full_name,
                )
                self._db.add(app_record)
                self._db.flush()
            applicant_id = app_record.id

        # 1a. Idempotency, scoped to the same applicant: a key used by someone else never
        # returns their appointment (DEF-BOOK-02).
        if payload.idempotency_key:
            existing = self._repo.get_appointment_by_idempotency_key(payload.idempotency_key)
            if existing:
                return self._idempotent_replay(existing, applicant_id)

        # 1b. Linked case/enquiry must belong to this applicant (DEF-BOOK-01). Reported as
        # not found so another applicant's IDs cannot be probed.
        self._assert_links_owned(payload, applicant_id)

        # 2. Validate Consultation Type
        consultation_type = self._repo.get_consultation_type(payload.consultation_type_id)
        if not consultation_type or not consultation_type.is_active:
            raise AppError(
                code="CONSULTATION_TYPE_NOT_FOUND",
                message="Consultation type not found or inactive.",
                status_code=404,
            )

        # 3. Validate Timezone & Minimum Notice
        validate_iana_timezone(payload.applicant_timezone)

        effective_notice = self._min_notice_hours if min_notice_hours is None else min_notice_hours
        min_notice = timedelta(hours=effective_notice)
        if payload.starts_at < current_time + min_notice:
            msg = f"Appointments must be booked at least {effective_notice} hours in advance."
            raise AppError(
                code="MINIMUM_NOTICE_REQUIRED",
                message=msg,
                status_code=400,
            )

        # 5. Calculate Time Windows
        duration = timedelta(minutes=consultation_type.duration_minutes)
        ends_at = payload.starts_at + duration
        buf_before = consultation_type.buffer_before_minutes
        buf_after = consultation_type.buffer_after_minutes
        effective_starts_at = payload.starts_at - timedelta(minutes=buf_before)
        effective_ends_at = ends_at + timedelta(minutes=buf_after)

        # 6. Resolve & Validate Consultant ID
        consultant_id = payload.consultant_user_id
        if not consultant_id:
            consultant_id = self._find_eligible_consultant(
                effective_starts_at, effective_ends_at, current_time
            )
        else:
            self._validate_consultant_for_booking(
                consultant_id, effective_starts_at, effective_ends_at, current_time
            )

        # 7. Create Appointment Record and Persist with PostgreSQL Exclusion Handling
        appointment = Appointment(
            applicant_id=applicant_id,
            enquiry_id=payload.enquiry_id,
            case_id=payload.case_id,
            consultant_user_id=consultant_id,
            consultation_type_id=consultation_type.id,
            provider="FASTAPI_DIRECT",
            idempotency_key=payload.idempotency_key,
            status=AppointmentStatus.CONFIRMED,
            starts_at=payload.starts_at,
            ends_at=ends_at,
            buffer_before_minutes=buf_before,
            buffer_after_minutes=buf_after,
            effective_starts_at=effective_starts_at,
            effective_ends_at=effective_ends_at,
            applicant_timezone=payload.applicant_timezone,
            consultant_timezone="Australia/Melbourne",
            meeting_mode=payload.meeting_mode,
        )

        try:
            with self._db.begin_nested():
                self._repo.create_appointment(appointment)
        except IntegrityError as exc:
            orig_msg = str(exc.orig) if hasattr(exc, "orig") else str(exc)
            if "ex_appointments_no_buffered_overlap" in orig_msg or "23P01" in orig_msg:
                conflict_msg = (
                    "The selected appointment slot is no longer available "
                    "due to a scheduling conflict."
                )
                raise AppError(
                    code="BOOKING_CONFLICT",
                    message=conflict_msg,
                    status_code=409,
                ) from exc
            if payload.idempotency_key and (
                "uq_appointments_provider_booking" in orig_msg or "idempotency" in orig_msg
            ):
                existing = self._repo.get_appointment_by_idempotency_key(payload.idempotency_key)
                if existing:
                    return self._idempotent_replay(existing, applicant_id)
            raise

        # 8. Create Meeting Detail
        if payload.meeting_mode == MeetingMode.ONLINE_VIDEO:
            join_url = self._meet_provider.generate_meeting_link(appointment.id)
            ciphertext = self._encryptor.encrypt(join_url)
            meeting_detail = MeetingDetail(
                appointment_id=appointment.id,
                meeting_provider="GOOGLE_MEET",
                meeting_reference=f"meet-{str(appointment.id)[:8]}",
                join_url_ciphertext=ciphertext,
            )
            self._repo.save_meeting_detail(meeting_detail)
        elif payload.meeting_mode == MeetingMode.IN_PERSON_MELBOURNE:
            meeting_detail = MeetingDetail(
                appointment_id=appointment.id,
                meeting_provider="IN_PERSON",
                office_location=BUSINESS_OFFICE_ADDRESS,
            )
            self._repo.save_meeting_detail(meeting_detail)
        else:
            meeting_detail = MeetingDetail(
                appointment_id=appointment.id,
                meeting_provider="PHONE",
            )
            self._repo.save_meeting_detail(meeting_detail)

        # 9. Record Appointment Event
        event = AppointmentEvent(
            appointment_id=appointment.id,
            actor_user_id=principal.user.id,
            event_type="BOOKED",
            reason="Initial booking confirmed",
            payload_json={
                "starts_at": payload.starts_at.isoformat(),
                "ends_at": ends_at.isoformat(),
                "consultant_user_id": str(consultant_id),
                "meeting_mode": payload.meeting_mode.value,
            },
        )
        self._repo.record_event(event)

        # 10. Audit Log
        self._audit.record(
            action="APPOINTMENT_BOOKED",
            resource_type="APPOINTMENT",
            resource_id=appointment.id,
            outcome="SUCCESS",
            actor_user_id=principal.user.id,
            actor_role=",".join(sorted(principal.roles)),
            correlation_id=principal.correlation_id,
            ip_hash=principal.ip_hash,
            metadata={
                "consultant_user_id": str(consultant_id),
                "consultation_type_id": str(consultation_type.id),
                "meeting_mode": payload.meeting_mode.value,
            },
            commit=False,
        )

        # 11. Transactional Outbox: Confirmation Email & 24h Reminder
        applicant = (
            self._db.get(Applicant, appointment.applicant_id) if appointment.applicant_id else None
        )
        recipient_email = applicant.email_normalized if applicant else principal.user.email
        recipient_name = (
            applicant.full_name if applicant else (principal.user.full_name or "Applicant")
        )

        melbourne_tz = ZoneInfo("Australia/Melbourne")
        karachi_tz = ZoneInfo("Asia/Karachi")
        melbourne_str = appointment.starts_at.astimezone(melbourne_tz).strftime(
            "%A, %d %B %Y at %I:%M %p %Z"
        )
        karachi_str = appointment.starts_at.astimezone(karachi_tz).strftime(
            "%A, %d %B %Y at %I:%M %p %Z"
        )
        ref = f"HAMZ-APPT-{str(appointment.id)[:8].upper()}"

        online_join_url: str | None = None
        if meeting_detail and meeting_detail.join_url_ciphertext:
            try:
                online_join_url = self._encryptor.decrypt(meeting_detail.join_url_ciphertext)
            except Exception:
                online_join_url = None

        context = {
            "reference": ref,
            "applicant_name": recipient_name,
            "consultation_type_name": consultation_type.name,
            "melbourne_time": melbourne_str,
            "karachi_time": karachi_str,
            "meeting_mode_label": appointment.meeting_mode.value,
            "join_url": online_join_url,
            "portal_url": build_public_url("portal"),
        }

        self._notification_service.enqueue_email_notification(
            recipient_email=recipient_email,
            recipient_name=recipient_name,
            template_code="APPOINTMENT_CONFIRMATION",
            template_context=context,
            user_id=applicant.user_id if (applicant and applicant.user_id) else principal.user.id,
            applicant_id=appointment.applicant_id,
        )

        self._notification_service.schedule_appointment_24h_reminder(
            appointment_id=appointment.id,
            starts_at=appointment.starts_at,
            now=current_time,
        )

        self._db.commit()
        return self._to_appointment_response(appointment)

    # -------------------------------------------------------------------------
    # Cancellation (with 24h Notice Backend Rule)
    # -------------------------------------------------------------------------
    def cancel_appointment(
        self,
        appointment_id: UUID,
        payload: AppointmentCancelRequest,
        principal: AuthenticatedPrincipal,
        *,
        now: datetime | None = None,
    ) -> AppointmentResponse:
        current_time = now or datetime.now(UTC)
        appt = self._repo.get_appointment(appointment_id, for_update=True)
        if not appt:
            raise AppError(
                code="APPOINTMENT_NOT_FOUND",
                message="Appointment not found.",
                status_code=404,
            )

        if appt.status in {AppointmentStatus.CANCELLED, AppointmentStatus.COMPLETED}:
            raise AppError(
                code="INVALID_APPOINTMENT_STATUS",
                message=f"Cannot cancel appointment with status {appt.status.value}.",
                status_code=400,
            )

        # Ownership & authorization check
        is_admin_or_ops = bool(principal.roles & {"super_admin", "operations_staff"})
        is_assigned_consultant = (
            "consultant" in principal.roles and appt.consultant_user_id == principal.user.id
        )
        applicant_id = principal.applicant_id
        if not applicant_id:
            applicant_id = self._db.scalar(
                select(Applicant.id).where(Applicant.user_id == principal.user.id)
            )
        is_owner_applicant = appt.applicant_id is not None and appt.applicant_id == applicant_id

        if not is_admin_or_ops and not is_assigned_consultant:
            if not is_owner_applicant:
                raise AppError(
                    code="FORBIDDEN",
                    message="You are not authorized to cancel this appointment.",
                    status_code=403,
                )
            # 24-Hour Notice Rule: Strict backend enforcement for applicant self-service
            if appt.starts_at - current_time < timedelta(hours=24):
                late_cancel_msg = (
                    "Appointments cannot be cancelled within 24 hours of scheduled start time. "
                    "Please contact HAMZ support."
                )
                raise AppError(
                    code="LATE_CANCELLATION_DISALLOWED",
                    message=late_cancel_msg,
                    status_code=422,
                )

        # Transition status
        appt.status = AppointmentStatus.CANCELLED
        self._repo.save_appointment(appt)

        staff_override = is_admin_or_ops or is_assigned_consultant

        # Record event
        event = AppointmentEvent(
            appointment_id=appt.id,
            actor_user_id=principal.user.id,
            event_type="CANCELLED",
            reason=payload.reason,
            payload_json={
                "cancelled_by": principal.user.email,
                "staff_override": staff_override,
            },
        )
        self._repo.record_event(event)

        # Audit log
        self._audit.record(
            action="APPOINTMENT_CANCELLED",
            resource_type="APPOINTMENT",
            resource_id=appt.id,
            outcome="SUCCESS",
            actor_user_id=principal.user.id,
            actor_role=",".join(sorted(principal.roles)),
            correlation_id=principal.correlation_id,
            ip_hash=principal.ip_hash,
            metadata={
                "reason": payload.reason,
                "staff_override": staff_override,
            },
            commit=False,
        )

        # Transactional Outbox: Cancellation Email & Cancel Reminders
        applicant = self._db.get(Applicant, appt.applicant_id) if appt.applicant_id else None
        recipient_email = applicant.email_normalized if applicant else principal.user.email
        recipient_name = (
            applicant.full_name if applicant else (principal.user.full_name or "Applicant")
        )

        melbourne_tz = ZoneInfo("Australia/Melbourne")
        karachi_tz = ZoneInfo("Asia/Karachi")
        melbourne_str = appt.starts_at.astimezone(melbourne_tz).strftime(
            "%A, %d %B %Y at %I:%M %p %Z"
        )
        karachi_str = appt.starts_at.astimezone(karachi_tz).strftime("%A, %d %B %Y at %I:%M %p %Z")
        ref = f"HAMZ-APPT-{str(appt.id)[:8].upper()}"

        context = {
            "reference": ref,
            "applicant_name": recipient_name,
            "melbourne_time": melbourne_str,
            "karachi_time": karachi_str,
            "reason": payload.reason,
            "portal_url": build_public_url("portal"),
        }

        self._notification_service.enqueue_email_notification(
            recipient_email=recipient_email,
            recipient_name=recipient_name,
            template_code="APPOINTMENT_CANCELLED",
            template_context=context,
            user_id=applicant.user_id if (applicant and applicant.user_id) else principal.user.id,
            applicant_id=appt.applicant_id,
        )

        self._notification_service.cancel_appointment_reminders(appt.id)

        self._db.commit()
        return self._to_appointment_response(appt)

    # -------------------------------------------------------------------------
    # Rescheduling (with 24h Notice Backend Rule & GiST Concurrency)
    # -------------------------------------------------------------------------
    def reschedule_appointment(
        self,
        appointment_id: UUID,
        payload: AppointmentRescheduleRequest,
        principal: AuthenticatedPrincipal,
        *,
        now: datetime | None = None,
        min_notice_hours: int | None = None,
    ) -> AppointmentResponse:
        current_time = now or datetime.now(UTC)
        appt = self._repo.get_appointment(appointment_id, for_update=True)
        if not appt:
            raise AppError(
                code="APPOINTMENT_NOT_FOUND",
                message="Appointment not found.",
                status_code=404,
            )

        if appt.status not in {AppointmentStatus.CONFIRMED, AppointmentStatus.PENDING}:
            raise AppError(
                code="INVALID_APPOINTMENT_STATUS",
                message=f"Cannot reschedule appointment with status {appt.status.value}.",
                status_code=400,
            )

        # Ownership & authorization check
        is_admin_or_ops = bool(principal.roles & {"super_admin", "operations_staff"})
        is_assigned_consultant = (
            "consultant" in principal.roles and appt.consultant_user_id == principal.user.id
        )
        applicant_id = principal.applicant_id
        if not applicant_id:
            applicant_id = self._db.scalar(
                select(Applicant.id).where(Applicant.user_id == principal.user.id)
            )
        is_owner_applicant = appt.applicant_id is not None and appt.applicant_id == applicant_id

        if not is_admin_or_ops and not is_assigned_consultant:
            if not is_owner_applicant:
                raise AppError(
                    code="FORBIDDEN",
                    message="You are not authorized to reschedule this appointment.",
                    status_code=403,
                )
            # 24-Hour Notice Rule on original appointment for applicant self-service
            if appt.starts_at - current_time < timedelta(hours=24):
                late_resched_msg = (
                    "Appointments cannot be rescheduled within 24 hours of scheduled start time. "
                    "Please contact HAMZ support."
                )
                raise AppError(
                    code="LATE_RESCHEDULE_DISALLOWED",
                    message=late_resched_msg,
                    status_code=422,
                )

        # Validate new time has minimum notice
        effective_notice = self._min_notice_hours if min_notice_hours is None else min_notice_hours
        min_notice = timedelta(hours=effective_notice)
        if payload.new_starts_at < current_time + min_notice:
            resched_notice_msg = (
                f"Rescheduled appointments must be booked at least "
                f"{effective_notice} hours in advance."
            )
            raise AppError(
                code="MINIMUM_NOTICE_REQUIRED",
                message=resched_notice_msg,
                status_code=400,
            )

        if payload.applicant_timezone:
            validate_iana_timezone(payload.applicant_timezone)

        # Calculate new duration and effective bounds
        duration = appt.ends_at - appt.starts_at
        new_ends_at = payload.new_starts_at + duration
        new_eff_start = payload.new_starts_at - timedelta(minutes=appt.buffer_before_minutes)
        new_eff_end = new_ends_at + timedelta(minutes=appt.buffer_after_minutes)

        old_starts_at = appt.starts_at
        old_ends_at = appt.ends_at

        # Atomic update with exclusion violation handling
        appt.starts_at = payload.new_starts_at
        appt.ends_at = new_ends_at
        appt.effective_starts_at = new_eff_start
        appt.effective_ends_at = new_eff_end
        if payload.applicant_timezone:
            appt.applicant_timezone = payload.applicant_timezone

        try:
            with self._db.begin_nested():
                self._repo.save_appointment(appt)
        except IntegrityError as exc:
            orig_msg = str(exc.orig) if hasattr(exc, "orig") else str(exc)
            if "ex_appointments_no_buffered_overlap" in orig_msg or "23P01" in orig_msg:
                resched_conflict_msg = (
                    "The requested reschedule slot is not available due to a scheduling conflict."
                )
                raise AppError(
                    code="BOOKING_CONFLICT",
                    message=resched_conflict_msg,
                    status_code=409,
                ) from exc
            raise

        staff_override = is_admin_or_ops or is_assigned_consultant

        # Record event
        event = AppointmentEvent(
            appointment_id=appt.id,
            actor_user_id=principal.user.id,
            event_type="RESCHEDULED",
            reason=payload.reason or "Rescheduled by user",
            payload_json={
                "old_starts_at": old_starts_at.isoformat(),
                "old_ends_at": old_ends_at.isoformat(),
                "new_starts_at": payload.new_starts_at.isoformat(),
                "new_ends_at": new_ends_at.isoformat(),
                "staff_override": staff_override,
            },
        )
        self._repo.record_event(event)

        # Audit log
        self._audit.record(
            action="APPOINTMENT_RESCHEDULED",
            resource_type="APPOINTMENT",
            resource_id=appt.id,
            outcome="SUCCESS",
            actor_user_id=principal.user.id,
            actor_role=",".join(sorted(principal.roles)),
            correlation_id=principal.correlation_id,
            ip_hash=principal.ip_hash,
            metadata={
                "old_starts_at": old_starts_at.isoformat(),
                "new_starts_at": payload.new_starts_at.isoformat(),
                "reason": payload.reason,
                "staff_override": staff_override,
            },
            commit=False,
        )

        # Transactional Outbox: Reschedule Email & Update 24h Reminder
        applicant = self._db.get(Applicant, appt.applicant_id) if appt.applicant_id else None
        recipient_email = applicant.email_normalized if applicant else principal.user.email
        recipient_name = (
            applicant.full_name if applicant else (principal.user.full_name or "Applicant")
        )

        melbourne_tz = ZoneInfo("Australia/Melbourne")
        karachi_tz = ZoneInfo("Asia/Karachi")
        melbourne_str = appt.starts_at.astimezone(melbourne_tz).strftime(
            "%A, %d %B %Y at %I:%M %p %Z"
        )
        karachi_str = appt.starts_at.astimezone(karachi_tz).strftime("%A, %d %B %Y at %I:%M %p %Z")
        ref = f"HAMZ-APPT-{str(appt.id)[:8].upper()}"

        meeting_detail = self._repo.get_meeting_detail(appt.id)
        join_url = None
        if meeting_detail and meeting_detail.join_url_ciphertext:
            try:
                join_url = self._encryptor.decrypt(meeting_detail.join_url_ciphertext)
            except Exception:
                join_url = None

        context = {
            "reference": ref,
            "applicant_name": recipient_name,
            "melbourne_time": melbourne_str,
            "karachi_time": karachi_str,
            "reason": payload.reason or "Rescheduled per request",
            "join_url": join_url,
            "portal_url": build_public_url("portal"),
        }

        self._notification_service.enqueue_email_notification(
            recipient_email=recipient_email,
            recipient_name=recipient_name,
            template_code="APPOINTMENT_RESCHEDULED",
            template_context=context,
            user_id=applicant.user_id if (applicant and applicant.user_id) else principal.user.id,
            applicant_id=appt.applicant_id,
        )

        self._notification_service.schedule_appointment_24h_reminder(
            appointment_id=appt.id,
            starts_at=appt.starts_at,
            now=current_time,
        )

        self._db.commit()
        return self._to_appointment_response(appt)

    # -------------------------------------------------------------------------
    # Admin Override
    # -------------------------------------------------------------------------
    def admin_override(
        self,
        appointment_id: UUID,
        payload: AdminAppointmentOverrideRequest,
        principal: AuthenticatedPrincipal,
    ) -> AppointmentResponse:
        appt = self._repo.get_appointment(appointment_id, for_update=True)
        if not appt:
            raise AppError(
                code="APPOINTMENT_NOT_FOUND",
                message="Appointment not found.",
                status_code=404,
            )

        # Consultants may only override their own appointments (WP15 assignment scope).
        if is_consultant_scoped(principal) and appt.consultant_user_id != principal.user.id:
            raise AppError(
                code="FORBIDDEN",
                message="You can only change your own appointments.",
                status_code=403,
            )

        if payload.consultant_user_id:
            consultant = self._db.get(User, payload.consultant_user_id)
            if not consultant:
                raise AppError(
                    code="CONSULTANT_NOT_FOUND",
                    message="Specified consultant not found.",
                    status_code=404,
                )
            appt.consultant_user_id = payload.consultant_user_id

        if payload.status:
            appt.status = payload.status

        if payload.starts_at:
            duration = appt.ends_at - appt.starts_at
            appt.starts_at = payload.starts_at
            appt.ends_at = payload.starts_at + duration
            appt.effective_starts_at = payload.starts_at - timedelta(
                minutes=appt.buffer_before_minutes
            )
            appt.effective_ends_at = appt.ends_at + timedelta(minutes=appt.buffer_after_minutes)

        # Meeting detail override
        if payload.manual_meeting_url or payload.office_location:
            meeting_detail = self._repo.get_meeting_detail(appt.id)
            if not meeting_detail:
                meeting_detail = MeetingDetail(
                    appointment_id=appt.id,
                    meeting_provider="MANUAL_OVERRIDE",
                )
            if payload.manual_meeting_url:
                if not self._meet_provider.validate_manual_url(payload.manual_meeting_url):
                    raise AppError(
                        code="INVALID_MEETING_URL",
                        message="Manual meeting URL must be a valid HTTPS URL.",
                        status_code=400,
                    )
                meeting_detail.join_url_ciphertext = self._encryptor.encrypt(
                    payload.manual_meeting_url
                )
                meeting_detail.meeting_provider = "MANUAL_OVERRIDE"
            if payload.office_location:
                meeting_detail.office_location = payload.office_location

            self._repo.save_meeting_detail(meeting_detail)

        try:
            with self._db.begin_nested():
                self._repo.save_appointment(appt)
        except IntegrityError as exc:
            orig_msg = str(exc.orig) if hasattr(exc, "orig") else str(exc)
            if "ex_appointments_no_buffered_overlap" in orig_msg or "23P01" in orig_msg:
                admin_conflict_msg = (
                    "Admin override resulted in a scheduling conflict with another appointment."
                )
                raise AppError(
                    code="BOOKING_CONFLICT",
                    message=admin_conflict_msg,
                    status_code=409,
                ) from exc
            raise

        event = AppointmentEvent(
            appointment_id=appt.id,
            actor_user_id=principal.user.id,
            event_type="ADMIN_OVERRIDE",
            reason=payload.reason,
            payload_json={
                "admin_email": principal.user.email,
                "new_status": payload.status.value if payload.status else None,
                "has_manual_url": bool(payload.manual_meeting_url),
            },
        )
        self._repo.record_event(event)

        self._audit.record(
            action="APPOINTMENT_OVERRIDE",
            resource_type="APPOINTMENT",
            resource_id=appt.id,
            outcome="SUCCESS",
            actor_user_id=principal.user.id,
            actor_role=",".join(sorted(principal.roles)),
            correlation_id=principal.correlation_id,
            ip_hash=principal.ip_hash,
            metadata={
                "reason": payload.reason,
                "new_status": payload.status.value if payload.status else None,
            },
            commit=False,
        )

        self._db.commit()
        return self._to_appointment_response(appt)

    # -------------------------------------------------------------------------
    # Retrieval Methods
    # -------------------------------------------------------------------------
    def get_appointment(
        self, appointment_id: UUID, principal: AuthenticatedPrincipal
    ) -> AppointmentResponse:
        appt = self._repo.get_appointment(appointment_id)
        if not appt:
            raise AppError(
                code="APPOINTMENT_NOT_FOUND",
                message="Appointment not found.",
                status_code=404,
            )

        is_admin_or_ops = bool(principal.roles & {"super_admin", "operations_staff"})
        is_assigned_consultant = (
            "consultant" in principal.roles and appt.consultant_user_id == principal.user.id
        )
        applicant_id = principal.applicant_id
        if not applicant_id:
            applicant_id = self._db.scalar(
                select(Applicant.id).where(Applicant.user_id == principal.user.id)
            )
        is_owner_applicant = appt.applicant_id is not None and appt.applicant_id == applicant_id

        if not is_admin_or_ops and not is_assigned_consultant and not is_owner_applicant:
            raise AppError(
                code="FORBIDDEN",
                message="You are not authorized to view this appointment.",
                status_code=403,
            )

        return self._to_appointment_response(appt)

    def list_applicant_appointments(
        self, principal: AuthenticatedPrincipal
    ) -> list[AppointmentResponse]:
        applicant_id = principal.applicant_id
        if not applicant_id:
            applicant_id = self._db.scalar(
                select(Applicant.id).where(Applicant.user_id == principal.user.id)
            )
        if not applicant_id:
            return []
        appts = self._repo.list_for_applicant(applicant_id)
        return [self._to_appointment_response(a) for a in appts]

    def list_consultant_appointments(
        self, principal: AuthenticatedPrincipal
    ) -> list[AppointmentResponse]:
        appts = self._repo.list_for_consultant(principal.user.id)
        return [self._to_appointment_response(a) for a in appts]

    def list_all_appointments(
        self,
        *,
        status: AppointmentStatus | None = None,
        consultant_user_id: UUID | None = None,
        from_date: datetime | None = None,
        to_date: datetime | None = None,
    ) -> list[AppointmentResponse]:
        appts = self._repo.list_all_appointments(
            status=status,
            consultant_user_id=consultant_user_id,
            from_date=from_date,
            to_date=to_date,
        )
        return [self._to_appointment_response(a) for a in appts]
