from datetime import UTC, datetime, timedelta
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.calendar.base import CalendarProvider, MeetingProvider
from app.calendar.mock_google import default_mock_calendar_provider, default_mock_meet_provider
from app.core.exceptions import AppError
from app.models.appointments import (
    Appointment,
    AppointmentEvent,
    MeetingDetail,
)
from app.models.enums import AppointmentStatus, MeetingMode
from app.models.identity import Role, User, UserRole
from app.models.intake import Applicant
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
from app.services.availability_service import validate_iana_timezone


class AppointmentService:
    """Core appointment scheduling engine: booking, concurrency, cancellation, and rescheduling."""

    def __init__(
        self,
        db: Session,
        repo: AppointmentRepository | None = None,
        calendar_provider: CalendarProvider | None = None,
        meet_provider: MeetingProvider | None = None,
        encryptor: SecretEncryptor | None = None,
    ) -> None:
        self._db = db
        self._repo = repo or AppointmentRepository(db)
        self._calendar_provider = calendar_provider or default_mock_calendar_provider
        self._meet_provider = meet_provider or default_mock_meet_provider
        self._encryptor = encryptor or LocalFernetEncryptor()
        self._audit = AuditService(db)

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
    # Booking
    # -------------------------------------------------------------------------
    def book_appointment(
        self,
        payload: AppointmentBookingRequest,
        principal: AuthenticatedPrincipal,
        *,
        now: datetime | None = None,
        min_notice_hours: int = 2,
    ) -> AppointmentResponse:
        current_time = now or datetime.now(UTC)

        # 1. Idempotency Check
        if payload.idempotency_key:
            existing = self._repo.get_appointment_by_idempotency_key(payload.idempotency_key)
            if existing:
                return self._to_appointment_response(existing)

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

        # Minimum notice check (starts_at must be at least min_notice_hours from now)
        min_notice = timedelta(hours=min_notice_hours)
        if payload.starts_at < current_time + min_notice:
            msg = f"Appointments must be booked at least {min_notice_hours} hours in advance."
            raise AppError(
                code="MINIMUM_NOTICE_REQUIRED",
                message=msg,
                status_code=400,
            )

        # 4. Resolve Applicant ID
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

        # 5. Resolve Consultant ID
        consultant_id = payload.consultant_user_id
        if not consultant_id:
            # Auto-assign first available consultant
            consultants = self._db.scalars(
                select(User)
                .join(UserRole, UserRole.user_id == User.id)
                .join(Role, Role.id == UserRole.role_id)
                .where(Role.code == "consultant")
            ).all()
            if not consultants:
                raise AppError(
                    code="NO_CONSULTANTS_AVAILABLE",
                    message="No registered migration consultants are configured in the system.",
                    status_code=503,
                )
            consultant_id = consultants[0].id
        else:
            consultant_user = self._db.get(User, consultant_id)
            if not consultant_user:
                raise AppError(
                    code="CONSULTANT_NOT_FOUND",
                    message="Specified consultant not found.",
                    status_code=404,
                )

        # 6. Calculate Time Windows
        duration = timedelta(minutes=consultation_type.duration_minutes)
        ends_at = payload.starts_at + duration
        buf_before = consultation_type.buffer_before_minutes
        buf_after = consultation_type.buffer_after_minutes
        effective_starts_at = payload.starts_at - timedelta(minutes=buf_before)
        effective_ends_at = ends_at + timedelta(minutes=buf_after)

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
                    return self._to_appointment_response(existing)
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
                office_location="Level 14, 333 Collins St, Melbourne VIC 3000",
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

        # Ownership & 24h notice rule check
        is_staff = bool(principal.roles & {"super_admin", "operations_staff", "consultant"})
        if not is_staff:
            # Enforce applicant ownership
            if appt.applicant_id != principal.applicant_id:
                raise AppError(
                    code="FORBIDDEN",
                    message="You are not authorized to cancel this appointment.",
                    status_code=403,
                )
            # 24-Hour Notice Rule: Strict backend enforcement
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

        # Record event
        event = AppointmentEvent(
            appointment_id=appt.id,
            actor_user_id=principal.user.id,
            event_type="CANCELLED",
            reason=payload.reason,
            payload_json={
                "cancelled_by": principal.user.email,
                "staff_override": is_staff,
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
                "staff_override": is_staff,
            },
            commit=False,
        )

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
        min_notice_hours: int = 2,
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

        # Ownership & 24h notice rule check
        is_staff = bool(principal.roles & {"super_admin", "operations_staff", "consultant"})
        if not is_staff:
            if appt.applicant_id != principal.applicant_id:
                raise AppError(
                    code="FORBIDDEN",
                    message="You are not authorized to reschedule this appointment.",
                    status_code=403,
                )
            # 24-Hour Notice Rule on original appointment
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
        min_notice = timedelta(hours=min_notice_hours)
        if payload.new_starts_at < current_time + min_notice:
            resched_notice_msg = (
                f"Rescheduled appointments must be booked at least "
                f"{min_notice_hours} hours in advance."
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
                "staff_override": is_staff,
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
                "staff_override": is_staff,
            },
            commit=False,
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

        is_staff = bool(principal.roles & {"super_admin", "operations_staff", "consultant"})
        applicant_id = principal.applicant_id
        if not applicant_id:
            applicant_id = self._db.scalar(
                select(Applicant.id).where(Applicant.user_id == principal.user.id)
            )
        if not is_staff and appt.applicant_id != applicant_id:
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
