from datetime import datetime, time
from typing import Any
from uuid import UUID

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    SmallInteger,
    String,
    Text,
    Time,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy import (
    Enum as SqlEnum,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.models.enums import AppointmentStatus, DeliveryStatus, MeetingMode, WebhookStatus


class ConsultationType(Base):
    __tablename__ = "consultation_types"
    __table_args__ = (
        CheckConstraint("duration_minutes > 0", name="ck_consultation_types_duration_pos"),
        CheckConstraint("buffer_before_minutes >= 0", name="ck_consultation_types_buf_before_nn"),
        CheckConstraint("buffer_after_minutes >= 0", name="ck_consultation_types_buf_after_nn"),
    )

    id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    code: Mapped[str] = mapped_column(String(40), unique=True, nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    duration_minutes: Mapped[int] = mapped_column(Integer, nullable=False)
    buffer_before_minutes: Mapped[int] = mapped_column(
        Integer, nullable=False, server_default=text("0")
    )
    buffer_after_minutes: Mapped[int] = mapped_column(
        Integer, nullable=False, server_default=text("0")
    )
    provider_event_type_id: Mapped[str | None] = mapped_column(String(128))
    is_publicly_bookable: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default=text("true")
    )
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("true"))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class Appointment(Base):
    __tablename__ = "appointments"
    __table_args__ = (
        CheckConstraint("ends_at > starts_at", name="ck_appointments_ends_after_starts"),
        CheckConstraint("buffer_before_minutes >= 0", name="ck_appointments_buf_before_nn"),
        CheckConstraint("buffer_after_minutes >= 0", name="ck_appointments_buf_after_nn"),
        UniqueConstraint(
            "provider", "provider_booking_id", name="uq_appointments_provider_booking"
        ),
        Index("ix_appointments_consultant_starts", "consultant_user_id", "starts_at"),
        Index("ix_appointments_applicant_starts", "applicant_id", "starts_at"),
    )

    id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    applicant_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("applicants.id", ondelete="RESTRICT")
    )
    enquiry_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("enquiries.id", ondelete="RESTRICT")
    )
    case_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("cases.id", ondelete="RESTRICT")
    )
    consultant_user_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("users.id", ondelete="RESTRICT")
    )
    consultation_type_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("consultation_types.id", ondelete="RESTRICT"),
        nullable=False,
    )
    rescheduled_from_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("appointments.id", ondelete="SET NULL")
    )
    provider: Mapped[str] = mapped_column(
        String(32), nullable=False, server_default=text("'FASTAPI_DIRECT'")
    )
    provider_booking_id: Mapped[str | None] = mapped_column(String(128))
    idempotency_key: Mapped[str | None] = mapped_column(String(128), unique=True)
    status: Mapped[AppointmentStatus] = mapped_column(
        SqlEnum(AppointmentStatus, name="appointment_status_enum", create_type=False),
        nullable=False,
        server_default=text("'PENDING'"),
    )
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    ends_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    buffer_before_minutes: Mapped[int] = mapped_column(
        Integer, nullable=False, server_default=text("0")
    )
    buffer_after_minutes: Mapped[int] = mapped_column(
        Integer, nullable=False, server_default=text("0")
    )
    effective_starts_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    effective_ends_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    applicant_timezone: Mapped[str] = mapped_column(String(64), nullable=False)
    consultant_timezone: Mapped[str] = mapped_column(
        String(64), nullable=False, server_default=text("'Australia/Melbourne'")
    )
    meeting_mode: Mapped[MeetingMode] = mapped_column(
        SqlEnum(MeetingMode, name="meeting_mode_enum", create_type=False),
        nullable=False,
        server_default=text("'ONLINE_VIDEO'"),
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class AppointmentEvent(Base):
    __tablename__ = "appointment_events"

    id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    appointment_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("appointments.id", ondelete="CASCADE"), nullable=False
    )
    actor_user_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL")
    )
    event_type: Mapped[str] = mapped_column(String(40), nullable=False)
    reason: Mapped[str | None] = mapped_column(Text)
    payload_json: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    occurred_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class MeetingDetail(Base):
    __tablename__ = "meeting_details"

    id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    appointment_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("appointments.id", ondelete="CASCADE"),
        unique=True,
        nullable=False,
    )
    meeting_provider: Mapped[str] = mapped_column(String(32), nullable=False)
    meeting_reference: Mapped[str | None] = mapped_column(String(128))
    join_url_ciphertext: Mapped[str | None] = mapped_column(Text)
    office_location: Mapped[str | None] = mapped_column(String(255))
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class AppointmentReminder(Base):
    __tablename__ = "appointment_reminders"
    __table_args__ = (
        UniqueConstraint("appointment_id", "reminder_type", name="uq_appointment_reminder_type"),
    )

    id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    appointment_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("appointments.id", ondelete="CASCADE"), nullable=False
    )
    reminder_type: Mapped[str] = mapped_column(String(32), nullable=False)
    scheduled_for: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    status: Mapped[DeliveryStatus] = mapped_column(
        SqlEnum(DeliveryStatus, name="delivery_status_enum", create_type=False),
        nullable=False,
        server_default=text("'QUEUED'"),
    )
    sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class WebhookEvent(Base):
    __tablename__ = "webhook_events"
    __table_args__ = (
        UniqueConstraint("provider", "provider_event_id", name="uq_webhook_events_provider_event"),
        Index("ix_webhook_events_status_received", "status", "received_at"),
    )

    id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    provider: Mapped[str] = mapped_column(String(32), nullable=False)
    provider_event_id: Mapped[str] = mapped_column(String(160), nullable=False)
    event_type: Mapped[str] = mapped_column(String(80), nullable=False)
    signature_valid: Mapped[bool] = mapped_column(Boolean, nullable=False)
    status: Mapped[WebhookStatus] = mapped_column(
        SqlEnum(WebhookStatus, name="webhook_status_enum", create_type=False),
        nullable=False,
        server_default=text("'RECEIVED'"),
    )
    payload_sha256: Mapped[str] = mapped_column(String(64), nullable=False)
    raw_payload: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
    error_message: Mapped[str | None] = mapped_column(Text)
    received_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    processed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class ExternalCalendarConnection(Base):
    __tablename__ = "external_calendar_connections"
    __table_args__ = (
        UniqueConstraint(
            "consultant_user_id",
            "provider",
            "external_account_id",
            "external_calendar_id",
            name="uq_ext_cal_conn_account_cal",
        ),
        Index("ix_ext_cal_conn_consultant_status", "consultant_user_id", "sync_status"),
        Index(
            "uq_ext_cal_conn_single_write_target",
            "consultant_user_id",
            unique=True,
            postgresql_where=text("is_write_target = true"),
        ),
    )

    id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    consultant_user_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    provider: Mapped[str] = mapped_column(
        String(32), nullable=False, server_default=text("'GOOGLE_CALENDAR'")
    )
    external_account_id: Mapped[str] = mapped_column(String(160), nullable=False)
    external_calendar_id: Mapped[str] = mapped_column(String(255), nullable=False)
    is_conflict_source: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default=text("true")
    )
    is_write_target: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default=text("false")
    )
    access_token_ciphertext: Mapped[str] = mapped_column(Text, nullable=False)
    refresh_token_ciphertext: Mapped[str] = mapped_column(Text, nullable=False)
    kms_key_id: Mapped[str] = mapped_column(String(128), nullable=False)
    token_expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    sync_cursor_ciphertext: Mapped[str | None] = mapped_column(Text)
    sync_status: Mapped[str] = mapped_column(
        String(32), nullable=False, server_default=text("'ACTIVE'")
    )
    last_synced_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    consecutive_failures: Mapped[int] = mapped_column(
        Integer, nullable=False, server_default=text("0")
    )
    last_error_code: Mapped[str | None] = mapped_column(String(64))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class CalendarSyncSubscription(Base):
    __tablename__ = "calendar_sync_subscriptions"
    __table_args__ = (Index("ix_cal_sync_sub_exp_status", "expiration_at", "status"),)

    id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    connection_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("external_calendar_connections.id", ondelete="CASCADE"),
        nullable=False,
    )
    provider: Mapped[str] = mapped_column(String(32), nullable=False)
    channel_or_subscription_id: Mapped[str] = mapped_column(
        String(255), unique=True, nullable=False
    )
    resource_id: Mapped[str | None] = mapped_column(String(255))
    client_state_hash: Mapped[str] = mapped_column(String(128), nullable=False)
    expiration_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False, server_default=text("'ACTIVE'"))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class ExternalCalendarBusyBlock(Base):
    __tablename__ = "external_calendar_busy_blocks"
    __table_args__ = (
        CheckConstraint("ends_at > starts_at", name="ck_ext_busy_blocks_ends_after_starts"),
        UniqueConstraint(
            "connection_id",
            "external_event_id",
            "occurrence_key",
            name="uq_ext_busy_blocks_conn_event_occ",
        ),
        Index("ix_ext_busy_blocks_consultant_window", "consultant_user_id", "starts_at", "ends_at"),
    )

    id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    connection_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("external_calendar_connections.id", ondelete="CASCADE"),
        nullable=False,
    )
    consultant_user_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    external_event_id: Mapped[str] = mapped_column(String(255), nullable=False)
    occurrence_key: Mapped[str] = mapped_column(String(255), nullable=False)
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    ends_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    busy_status: Mapped[str] = mapped_column(String(24), nullable=False)
    source_updated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    synced_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class AppointmentExternalEvent(Base):
    __tablename__ = "appointment_external_events"
    __table_args__ = (
        UniqueConstraint("appointment_id", "connection_id", name="uq_appt_ext_events_appt_conn"),
        UniqueConstraint(
            "connection_id", "external_event_id", name="uq_appt_ext_events_conn_ext_id"
        ),
        Index("ix_appt_ext_events_appt_state", "appointment_id", "sync_state"),
    )

    id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    appointment_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("appointments.id", ondelete="RESTRICT"), nullable=False
    )
    connection_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("external_calendar_connections.id", ondelete="RESTRICT"),
        nullable=False,
    )
    external_event_id: Mapped[str] = mapped_column(String(255), nullable=False)
    etag_or_change_key: Mapped[str | None] = mapped_column(String(255))
    last_synced_hash: Mapped[str | None] = mapped_column(String(64))
    last_external_updated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    sync_state: Mapped[str] = mapped_column(
        String(32), nullable=False, server_default=text("'CREATED'")
    )
    recreation_count: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    last_synced_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class ConsultantAvailabilityRule(Base):
    __tablename__ = "consultant_availability_rules"
    __table_args__ = (
        CheckConstraint("day_of_week BETWEEN 0 AND 6", name="ck_avail_rules_dow_range"),
        CheckConstraint("local_end_time > local_start_time", name="ck_avail_rules_end_after_start"),
    )

    id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    consultant_user_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    iana_timezone: Mapped[str] = mapped_column(String(64), nullable=False)
    day_of_week: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    local_start_time: Mapped[time] = mapped_column(Time, nullable=False)
    local_end_time: Mapped[time] = mapped_column(Time, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("true"))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class ConsultantBlackout(Base):
    __tablename__ = "consultant_blackouts"
    __table_args__ = (
        CheckConstraint("ends_at > starts_at", name="ck_consultant_blackouts_end_after_start"),
    )

    id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    consultant_user_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    ends_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    reason: Mapped[str | None] = mapped_column(String(255))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
