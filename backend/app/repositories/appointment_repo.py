from datetime import datetime
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.appointments import (
    Appointment,
    AppointmentEvent,
    AppointmentExternalEvent,
    ConsultantAvailabilityRule,
    ConsultantBlackout,
    ConsultationType,
    ExternalCalendarBusyBlock,
    ExternalCalendarConnection,
    MeetingDetail,
)
from app.models.enums import AppointmentStatus


class AppointmentRepository:
    """Data-access for consultation types, availability, appointments, and sync."""

    def __init__(self, db: Session) -> None:
        self._db = db

    # -------------------------------------------------------------------------
    # Consultation Types
    # -------------------------------------------------------------------------
    def list_public_consultation_types(self) -> list[ConsultationType]:
        stmt = (
            select(ConsultationType)
            .where(
                ConsultationType.is_active.is_(True),
                ConsultationType.is_publicly_bookable.is_(True),
            )
            .order_by(ConsultationType.duration_minutes.asc())
        )
        return list(self._db.scalars(stmt).all())

    def get_consultation_type(self, type_id: UUID) -> ConsultationType | None:
        return self._db.get(ConsultationType, type_id)

    def get_consultation_type_by_code(self, code: str) -> ConsultationType | None:
        stmt = select(ConsultationType).where(ConsultationType.code == code)
        return self._db.scalars(stmt).first()

    # -------------------------------------------------------------------------
    # Availability Rules & Blackouts
    # -------------------------------------------------------------------------
    def list_rules_for_consultant(
        self, consultant_user_id: UUID, *, active_only: bool = True
    ) -> list[ConsultantAvailabilityRule]:
        stmt = select(ConsultantAvailabilityRule).where(
            ConsultantAvailabilityRule.consultant_user_id == consultant_user_id
        )
        if active_only:
            stmt = stmt.where(ConsultantAvailabilityRule.is_active.is_(True))
        stmt = stmt.order_by(
            ConsultantAvailabilityRule.day_of_week.asc(),
            ConsultantAvailabilityRule.local_start_time.asc(),
        )
        return list(self._db.scalars(stmt).all())

    def create_availability_rule(
        self, rule: ConsultantAvailabilityRule
    ) -> ConsultantAvailabilityRule:
        self._db.add(rule)
        self._db.flush()
        return rule

    def delete_availability_rule(self, rule_id: UUID, consultant_user_id: UUID) -> bool:
        rule = self._db.get(ConsultantAvailabilityRule, rule_id)
        if rule and rule.consultant_user_id == consultant_user_id:
            self._db.delete(rule)
            self._db.flush()
            return True
        return False

    def list_blackouts(
        self,
        consultant_user_id: UUID,
        starts_after: datetime | None = None,
        ends_before: datetime | None = None,
    ) -> list[ConsultantBlackout]:
        stmt = select(ConsultantBlackout).where(
            ConsultantBlackout.consultant_user_id == consultant_user_id
        )
        if starts_after:
            stmt = stmt.where(ConsultantBlackout.ends_at >= starts_after)
        if ends_before:
            stmt = stmt.where(ConsultantBlackout.starts_at <= ends_before)
        stmt = stmt.order_by(ConsultantBlackout.starts_at.asc())
        return list(self._db.scalars(stmt).all())

    def create_blackout(self, blackout: ConsultantBlackout) -> ConsultantBlackout:
        self._db.add(blackout)
        self._db.flush()
        return blackout

    def delete_blackout(self, blackout_id: UUID, consultant_user_id: UUID) -> bool:
        blackout = self._db.get(ConsultantBlackout, blackout_id)
        if blackout and blackout.consultant_user_id == consultant_user_id:
            self._db.delete(blackout)
            self._db.flush()
            return True
        return False

    # -------------------------------------------------------------------------
    # Calendar Connections & Busy Blocks
    # -------------------------------------------------------------------------
    def list_active_connections(self, consultant_user_id: UUID) -> list[ExternalCalendarConnection]:
        stmt = select(ExternalCalendarConnection).where(
            ExternalCalendarConnection.consultant_user_id == consultant_user_id,
            ExternalCalendarConnection.provider == "GOOGLE_CALENDAR",
            ExternalCalendarConnection.is_conflict_source.is_(True),
        )
        return list(self._db.scalars(stmt).all())

    def get_primary_write_connection(
        self, consultant_user_id: UUID
    ) -> ExternalCalendarConnection | None:
        stmt = select(ExternalCalendarConnection).where(
            ExternalCalendarConnection.consultant_user_id == consultant_user_id,
            ExternalCalendarConnection.provider == "GOOGLE_CALENDAR",
            ExternalCalendarConnection.is_write_target.is_(True),
        )
        return self._db.scalars(stmt).first()

    def get_connection(self, connection_id: UUID) -> ExternalCalendarConnection | None:
        return self._db.get(ExternalCalendarConnection, connection_id)

    def list_all_connections(self) -> list[ExternalCalendarConnection]:
        stmt = select(ExternalCalendarConnection).order_by(
            ExternalCalendarConnection.consultant_user_id.asc()
        )
        return list(self._db.scalars(stmt).all())

    def save_connection(self, connection: ExternalCalendarConnection) -> ExternalCalendarConnection:
        self._db.add(connection)
        self._db.flush()
        return connection

    def list_busy_blocks(
        self, consultant_user_id: UUID, starts_at: datetime, ends_at: datetime
    ) -> list[ExternalCalendarBusyBlock]:
        stmt = select(ExternalCalendarBusyBlock).where(
            ExternalCalendarBusyBlock.consultant_user_id == consultant_user_id,
            ExternalCalendarBusyBlock.ends_at > starts_at,
            ExternalCalendarBusyBlock.starts_at < ends_at,
        )
        return list(self._db.scalars(stmt).all())

    # -------------------------------------------------------------------------
    # Appointments
    # -------------------------------------------------------------------------
    def get_appointment(
        self, appointment_id: UUID, *, for_update: bool = False
    ) -> Appointment | None:
        stmt = select(Appointment).where(Appointment.id == appointment_id)
        if for_update:
            stmt = stmt.with_for_update()
        return self._db.scalars(stmt).first()

    def get_appointment_by_idempotency_key(self, idempotency_key: str) -> Appointment | None:
        stmt = select(Appointment).where(Appointment.idempotency_key == idempotency_key)
        return self._db.scalars(stmt).first()

    def list_appointments_in_window(
        self,
        consultant_user_id: UUID,
        starts_at: datetime,
        ends_at: datetime,
        statuses: list[AppointmentStatus] | None = None,
    ) -> list[Appointment]:
        target_statuses = statuses or [AppointmentStatus.PENDING, AppointmentStatus.CONFIRMED]
        stmt = select(Appointment).where(
            Appointment.consultant_user_id == consultant_user_id,
            Appointment.status.in_(target_statuses),
            Appointment.effective_ends_at > starts_at,
            Appointment.effective_starts_at < ends_at,
        )
        return list(self._db.scalars(stmt).all())

    def list_for_applicant(self, applicant_id: UUID) -> list[Appointment]:
        stmt = (
            select(Appointment)
            .where(Appointment.applicant_id == applicant_id)
            .order_by(Appointment.starts_at.desc())
        )
        return list(self._db.scalars(stmt).all())

    def list_for_consultant(
        self,
        consultant_user_id: UUID,
        *,
        from_date: datetime | None = None,
        to_date: datetime | None = None,
    ) -> list[Appointment]:
        stmt = select(Appointment).where(Appointment.consultant_user_id == consultant_user_id)
        if from_date:
            stmt = stmt.where(Appointment.starts_at >= from_date)
        if to_date:
            stmt = stmt.where(Appointment.starts_at <= to_date)
        stmt = stmt.order_by(Appointment.starts_at.asc())
        return list(self._db.scalars(stmt).all())

    def list_all_appointments(
        self,
        *,
        status: AppointmentStatus | None = None,
        consultant_user_id: UUID | None = None,
        from_date: datetime | None = None,
        to_date: datetime | None = None,
    ) -> list[Appointment]:
        stmt = select(Appointment)
        if status:
            stmt = stmt.where(Appointment.status == status)
        if consultant_user_id:
            stmt = stmt.where(Appointment.consultant_user_id == consultant_user_id)
        if from_date:
            stmt = stmt.where(Appointment.starts_at >= from_date)
        if to_date:
            stmt = stmt.where(Appointment.starts_at <= to_date)
        stmt = stmt.order_by(Appointment.starts_at.desc())
        return list(self._db.scalars(stmt).all())

    def create_appointment(self, appointment: Appointment) -> Appointment:
        self._db.add(appointment)
        self._db.flush()
        return appointment

    def save_appointment(self, appointment: Appointment) -> Appointment:
        self._db.add(appointment)
        self._db.flush()
        return appointment

    # -------------------------------------------------------------------------
    # Appointment Events & Meeting Details
    # -------------------------------------------------------------------------
    def record_event(self, event: AppointmentEvent) -> AppointmentEvent:
        self._db.add(event)
        self._db.flush()
        return event

    def list_events_for_appointment(self, appointment_id: UUID) -> list[AppointmentEvent]:
        stmt = (
            select(AppointmentEvent)
            .where(AppointmentEvent.appointment_id == appointment_id)
            .order_by(AppointmentEvent.occurred_at.asc())
        )
        return list(self._db.scalars(stmt).all())

    def get_meeting_detail(self, appointment_id: UUID) -> MeetingDetail | None:
        stmt = select(MeetingDetail).where(MeetingDetail.appointment_id == appointment_id)
        return self._db.scalars(stmt).first()

    def save_meeting_detail(self, detail: MeetingDetail) -> MeetingDetail:
        self._db.add(detail)
        self._db.flush()
        return detail

    # -------------------------------------------------------------------------
    # Appointment External Events
    # -------------------------------------------------------------------------
    def get_external_event(
        self, appointment_id: UUID, connection_id: UUID
    ) -> AppointmentExternalEvent | None:
        stmt = select(AppointmentExternalEvent).where(
            AppointmentExternalEvent.appointment_id == appointment_id,
            AppointmentExternalEvent.connection_id == connection_id,
        )
        return self._db.scalars(stmt).first()

    def get_external_event_by_external_id(
        self, connection_id: UUID, external_event_id: str
    ) -> AppointmentExternalEvent | None:
        stmt = select(AppointmentExternalEvent).where(
            AppointmentExternalEvent.connection_id == connection_id,
            AppointmentExternalEvent.external_event_id == external_event_id,
        )
        return self._db.scalars(stmt).first()

    def save_external_event(
        self, external_event: AppointmentExternalEvent
    ) -> AppointmentExternalEvent:
        self._db.add(external_event)
        self._db.flush()
        return external_event
