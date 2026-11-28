"""0006 appointments and calendar sync

Revision ID: 0006_appointments_and_webhooks
Revises: 0005_documents_and_vault
Create Date: 2026-11-28
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0006_appointments_and_webhooks"
down_revision: str | Sequence[str] | None = "0005_documents_and_vault"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "consultation_types",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column("code", sa.String(40), nullable=False, unique=True),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("duration_minutes", sa.Integer(), nullable=False),
        sa.Column(
            "buffer_before_minutes", sa.Integer(), nullable=False, server_default=sa.text("0")
        ),
        sa.Column(
            "buffer_after_minutes", sa.Integer(), nullable=False, server_default=sa.text("0")
        ),
        sa.Column("provider_event_type_id", sa.String(128)),
        sa.Column(
            "is_publicly_bookable", sa.Boolean(), nullable=False, server_default=sa.text("true")
        ),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.CheckConstraint("duration_minutes > 0", name="ck_consultation_types_duration_pos"),
        sa.CheckConstraint(
            "buffer_before_minutes >= 0", name="ck_consultation_types_buf_before_nn"
        ),
        sa.CheckConstraint("buffer_after_minutes >= 0", name="ck_consultation_types_buf_after_nn"),
    )

    op.create_table(
        "appointments",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column(
            "applicant_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("applicants.id", ondelete="RESTRICT"),
        ),
        sa.Column(
            "enquiry_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("enquiries.id", ondelete="RESTRICT"),
        ),
        sa.Column(
            "case_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("cases.id", ondelete="RESTRICT")
        ),
        sa.Column(
            "consultant_user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="RESTRICT"),
        ),
        sa.Column(
            "consultation_type_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("consultation_types.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "rescheduled_from_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("appointments.id", ondelete="SET NULL"),
        ),
        sa.Column(
            "provider", sa.String(32), nullable=False, server_default=sa.text("'FASTAPI_DIRECT'")
        ),
        sa.Column("provider_booking_id", sa.String(128)),
        sa.Column("idempotency_key", sa.String(128), unique=True),
        sa.Column(
            "status",
            postgresql.ENUM(name="appointment_status_enum", create_type=False),
            nullable=False,
            server_default=sa.text("'PENDING'"),
        ),
        sa.Column("starts_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("ends_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            "buffer_before_minutes", sa.Integer(), nullable=False, server_default=sa.text("0")
        ),
        sa.Column(
            "buffer_after_minutes", sa.Integer(), nullable=False, server_default=sa.text("0")
        ),
        sa.Column("effective_starts_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("effective_ends_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("applicant_timezone", sa.String(64), nullable=False),
        sa.Column(
            "consultant_timezone",
            sa.String(64),
            nullable=False,
            server_default=sa.text("'Australia/Melbourne'"),
        ),
        sa.Column(
            "meeting_mode",
            postgresql.ENUM(name="meeting_mode_enum", create_type=False),
            nullable=False,
            server_default=sa.text("'ONLINE_VIDEO'"),
        ),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.CheckConstraint("ends_at > starts_at", name="ck_appointments_ends_after_starts"),
        sa.CheckConstraint("buffer_before_minutes >= 0", name="ck_appointments_buf_before_nn"),
        sa.CheckConstraint("buffer_after_minutes >= 0", name="ck_appointments_buf_after_nn"),
        sa.UniqueConstraint(
            "provider", "provider_booking_id", name="uq_appointments_provider_booking"
        ),
    )
    op.create_index(
        "ix_appointments_consultant_starts", "appointments", ["consultant_user_id", "starts_at"]
    )
    op.create_index(
        "ix_appointments_applicant_starts", "appointments", ["applicant_id", "starts_at"]
    )
    op.execute(
        """
        CREATE OR REPLACE FUNCTION set_appointment_effective_window()
        RETURNS TRIGGER AS $$
        BEGIN
            NEW.effective_starts_at = NEW.starts_at - (NEW.buffer_before_minutes * interval '1 minute');
            NEW.effective_ends_at = NEW.ends_at + (NEW.buffer_after_minutes * interval '1 minute');
            RETURN NEW;
        END;
        $$ LANGUAGE plpgsql;

        CREATE TRIGGER trg_appointments_effective_window
        BEFORE INSERT OR UPDATE ON appointments
        FOR EACH ROW
        EXECUTE FUNCTION set_appointment_effective_window();

        ALTER TABLE appointments
        ADD CONSTRAINT ex_appointments_no_buffered_overlap
        EXCLUDE USING gist (
            consultant_user_id WITH =,
            tstzrange(effective_starts_at, effective_ends_at, '[)') WITH &&
        )
        WHERE (status IN ('PENDING', 'CONFIRMED') AND consultant_user_id IS NOT NULL);
        """
    )

    op.create_table(
        "appointment_events",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column(
            "appointment_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("appointments.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "actor_user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
        ),
        sa.Column("event_type", sa.String(40), nullable=False),
        sa.Column("reason", sa.Text()),
        sa.Column("payload_json", postgresql.JSONB(astext_type=sa.Text())),
        sa.Column(
            "occurred_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
    )
    op.create_table(
        "meeting_details",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column(
            "appointment_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("appointments.id", ondelete="CASCADE"),
            nullable=False,
            unique=True,
        ),
        sa.Column("meeting_provider", sa.String(32), nullable=False),
        sa.Column("meeting_reference", sa.String(128)),
        sa.Column("join_url_ciphertext", sa.Text()),
        sa.Column("office_location", sa.String(255)),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
    )
    op.create_table(
        "appointment_reminders",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column(
            "appointment_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("appointments.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("reminder_type", sa.String(32), nullable=False),
        sa.Column("scheduled_for", sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            "status",
            postgresql.ENUM(name="delivery_status_enum", create_type=False),
            nullable=False,
            server_default=sa.text("'QUEUED'"),
        ),
        sa.Column("sent_at", sa.DateTime(timezone=True)),
        sa.UniqueConstraint("appointment_id", "reminder_type", name="uq_appointment_reminder_type"),
    )
    op.create_table(
        "webhook_events",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column("provider", sa.String(32), nullable=False),
        sa.Column("provider_event_id", sa.String(160), nullable=False),
        sa.Column("event_type", sa.String(80), nullable=False),
        sa.Column("signature_valid", sa.Boolean(), nullable=False),
        sa.Column(
            "status",
            postgresql.ENUM(name="webhook_status_enum", create_type=False),
            nullable=False,
            server_default=sa.text("'RECEIVED'"),
        ),
        sa.Column("payload_sha256", sa.String(64), nullable=False),
        sa.Column("raw_payload", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("error_message", sa.Text()),
        sa.Column(
            "received_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.Column("processed_at", sa.DateTime(timezone=True)),
        sa.UniqueConstraint(
            "provider", "provider_event_id", name="uq_webhook_events_provider_event"
        ),
    )
    op.create_index(
        "ix_webhook_events_status_received", "webhook_events", ["status", "received_at"]
    )

    op.create_table(
        "external_calendar_connections",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column(
            "consultant_user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "provider", sa.String(32), nullable=False, server_default=sa.text("'GOOGLE_CALENDAR'")
        ),
        sa.Column("external_account_id", sa.String(160), nullable=False),
        sa.Column("external_calendar_id", sa.String(255), nullable=False),
        sa.Column(
            "is_conflict_source", sa.Boolean(), nullable=False, server_default=sa.text("true")
        ),
        sa.Column("is_write_target", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("access_token_ciphertext", sa.Text(), nullable=False),
        sa.Column("refresh_token_ciphertext", sa.Text(), nullable=False),
        sa.Column("kms_key_id", sa.String(128), nullable=False),
        sa.Column("token_expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("sync_cursor_ciphertext", sa.Text()),
        sa.Column("sync_status", sa.String(32), nullable=False, server_default=sa.text("'ACTIVE'")),
        sa.Column("last_synced_at", sa.DateTime(timezone=True)),
        sa.Column(
            "consecutive_failures", sa.Integer(), nullable=False, server_default=sa.text("0")
        ),
        sa.Column("last_error_code", sa.String(64)),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.UniqueConstraint(
            "consultant_user_id",
            "provider",
            "external_account_id",
            "external_calendar_id",
            name="uq_ext_cal_conn_account_cal",
        ),
    )
    op.create_index(
        "ix_ext_cal_conn_consultant_status",
        "external_calendar_connections",
        ["consultant_user_id", "sync_status"],
    )
    op.execute(
        """
        CREATE UNIQUE INDEX uq_ext_cal_conn_single_write_target
        ON external_calendar_connections (consultant_user_id)
        WHERE (is_write_target = true);
        """
    )

    op.create_table(
        "calendar_sync_subscriptions",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column(
            "connection_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("external_calendar_connections.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("provider", sa.String(32), nullable=False),
        sa.Column("channel_or_subscription_id", sa.String(255), nullable=False, unique=True),
        sa.Column("resource_id", sa.String(255)),
        sa.Column("client_state_hash", sa.String(128), nullable=False),
        sa.Column("expiration_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("status", sa.String(32), nullable=False, server_default=sa.text("'ACTIVE'")),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
    )
    op.create_index(
        "ix_cal_sync_sub_exp_status", "calendar_sync_subscriptions", ["expiration_at", "status"]
    )

    op.create_table(
        "external_calendar_busy_blocks",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column(
            "connection_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("external_calendar_connections.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "consultant_user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("external_event_id", sa.String(255), nullable=False),
        sa.Column("occurrence_key", sa.String(255), nullable=False),
        sa.Column("starts_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("ends_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("busy_status", sa.String(24), nullable=False),
        sa.Column("source_updated_at", sa.DateTime(timezone=True)),
        sa.Column(
            "synced_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.CheckConstraint("ends_at > starts_at", name="ck_ext_busy_blocks_ends_after_starts"),
        sa.UniqueConstraint(
            "connection_id",
            "external_event_id",
            "occurrence_key",
            name="uq_ext_busy_blocks_conn_event_occ",
        ),
    )
    op.create_index(
        "ix_ext_busy_blocks_consultant_window",
        "external_calendar_busy_blocks",
        ["consultant_user_id", "starts_at", "ends_at"],
    )

    op.create_table(
        "appointment_external_events",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column(
            "appointment_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("appointments.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "connection_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("external_calendar_connections.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("external_event_id", sa.String(255), nullable=False),
        sa.Column("etag_or_change_key", sa.String(255)),
        sa.Column("last_synced_hash", sa.String(64)),
        sa.Column("last_external_updated_at", sa.DateTime(timezone=True)),
        sa.Column("sync_state", sa.String(32), nullable=False, server_default=sa.text("'CREATED'")),
        sa.Column("recreation_count", sa.Integer(), nullable=False, server_default=sa.text("0")),
        sa.Column("last_synced_at", sa.DateTime(timezone=True)),
        sa.UniqueConstraint("appointment_id", "connection_id", name="uq_appt_ext_events_appt_conn"),
        sa.UniqueConstraint(
            "connection_id", "external_event_id", name="uq_appt_ext_events_conn_ext_id"
        ),
    )
    op.create_index(
        "ix_appt_ext_events_appt_state",
        "appointment_external_events",
        ["appointment_id", "sync_state"],
    )

    op.create_table(
        "consultant_availability_rules",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column(
            "consultant_user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("iana_timezone", sa.String(64), nullable=False),
        sa.Column("day_of_week", sa.SmallInteger(), nullable=False),
        sa.Column("local_start_time", sa.Time(), nullable=False),
        sa.Column("local_end_time", sa.Time(), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.CheckConstraint("day_of_week BETWEEN 0 AND 6", name="ck_avail_rules_dow_range"),
        sa.CheckConstraint(
            "local_end_time > local_start_time", name="ck_avail_rules_end_after_start"
        ),
    )
    op.create_table(
        "consultant_blackouts",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column(
            "consultant_user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("starts_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("ends_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("reason", sa.String(255)),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.CheckConstraint("ends_at > starts_at", name="ck_consultant_blackouts_end_after_start"),
    )

    op.execute(
        """
        INSERT INTO consultation_types (code, name, duration_minutes, buffer_before_minutes, buffer_after_minutes, is_publicly_bookable, is_active)
        VALUES
            ('INITIAL_30', 'Initial Visa Consultation', 30, 0, 15, true, true),
            ('STRATEGY_60', 'Comprehensive Migration Strategy Consultation', 60, 0, 15, true, true)
        ON CONFLICT (code) DO NOTHING;
        """
    )


def downgrade() -> None:
    op.drop_table("consultant_blackouts")
    op.drop_table("consultant_availability_rules")
    op.drop_table("appointment_external_events")
    op.drop_table("external_calendar_busy_blocks")
    op.drop_table("calendar_sync_subscriptions")
    op.drop_table("external_calendar_connections")
    op.drop_table("webhook_events")
    op.drop_table("appointment_reminders")
    op.drop_table("meeting_details")
    op.drop_table("appointment_events")
    op.drop_table("appointments")
    op.execute("DROP FUNCTION IF EXISTS set_appointment_effective_window();")
    op.drop_table("consultation_types")
