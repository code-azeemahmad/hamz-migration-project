"""0001 extensions and enums

Revision ID: 0001_extensions_and_enums
Revises:
Create Date: 2026-11-28
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0001_extensions_and_enums"
down_revision: str | Sequence[str] | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


ENUM_DEFS: dict[str, tuple[str, ...]] = {
    "user_status_enum": ("PENDING_VERIFICATION", "ACTIVE", "LOCKED", "DISABLED"),
    "mfa_type_enum": ("TOTP", "BACKUP_CODE"),
    "auth_token_type_enum": ("EMAIL_VERIFICATION", "PASSWORD_RESET"),
    "enquiry_type_enum": ("GENERAL_CONTACT", "SMART_ASSESSMENT"),
    "enquiry_status_enum": (
        "NEW",
        "UNDER_REVIEW",
        "CONTACTED",
        "CONSULTATION_SCHEDULED",
        "CONVERTED_TO_APPLICANT",
        "CLOSED",
        "SPAM",
    ),
    "applicant_status_enum": ("PROSPECT", "ACTIVE", "INACTIVE", "ARCHIVED"),
    "case_internal_status_enum": (
        "ENQUIRY_RECEIVED",
        "INITIAL_REVIEW",
        "CONSULTATION_BOOKED",
        "CONSULTATION_COMPLETED",
        "SERVICE_ENGAGEMENT_PENDING",
        "ACTIVE_CLIENT",
        "DOCUMENTS_REQUESTED",
        "DOCUMENTS_RECEIVED",
        "UNDER_PROFESSIONAL_REVIEW",
        "FURTHER_ACTION_REQUIRED",
        "COMPLETED_CLOSED",
    ),
    "case_client_status_enum": (
        "RECEIVED",
        "CONSULTATION_SCHEDULED",
        "IN_REVIEW",
        "ACTION_REQUIRED",
        "COMPLETED",
    ),
    "task_status_enum": ("OPEN", "IN_PROGRESS", "BLOCKED", "DONE", "CANCELLED"),
    "task_priority_enum": ("LOW", "MEDIUM", "HIGH", "URGENT"),
    "doc_category_enum": (
        "IDENTITY",
        "EDUCATION",
        "EMPLOYMENT",
        "ENGLISH",
        "FINANCIAL",
        "FAMILY",
        "IMMIGRATION",
        "OTHER",
    ),
    "doc_scan_status_enum": (
        "PENDING_UPLOAD",
        "QUEUED",
        "SCANNING",
        "CLEAN",
        "INFECTED",
        "SCAN_ERROR",
        "REJECTED",
    ),
    "doc_status_enum": (
        "PENDING_UPLOAD",
        "QUARANTINED",
        "AVAILABLE",
        "SUPERSEDED",
        "ARCHIVED",
        "DELETED",
    ),
    "doc_request_status_enum": (
        "REQUESTED",
        "RECEIVED",
        "ACCEPTED",
        "REJECTED",
        "EXPIRED",
        "CANCELLED",
    ),
    "appointment_status_enum": ("PENDING", "CONFIRMED", "CANCELLED", "COMPLETED", "NO_SHOW"),
    "meeting_mode_enum": ("ONLINE_VIDEO", "PHONE", "IN_PERSON_MELBOURNE"),
    "notification_channel_enum": ("EMAIL", "IN_APP", "SMS"),
    "delivery_status_enum": ("QUEUED", "SENDING", "SENT", "FAILED", "DEAD_LETTER"),
    "webhook_status_enum": ("RECEIVED", "PROCESSED", "IGNORED_DUPLICATE", "FAILED"),
}


def upgrade() -> None:
    op.execute("CREATE EXTENSION IF NOT EXISTS pgcrypto;")
    op.execute("CREATE EXTENSION IF NOT EXISTS btree_gist;")
    op.execute(
        """
        CREATE OR REPLACE FUNCTION set_updated_at()
        RETURNS TRIGGER AS $$
        BEGIN
            NEW.updated_at = now();
            RETURN NEW;
        END;
        $$ LANGUAGE plpgsql;
        """
    )
    for name, values in ENUM_DEFS.items():
        quoted = ", ".join(f"'{v}'" for v in values)
        op.execute(
            f"""
            DO $$
            BEGIN
                IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = '{name}') THEN
                    CREATE TYPE {name} AS ENUM ({quoted});
                END IF;
            END
            $$;
            """
        )


def downgrade() -> None:
    for name in reversed(list(ENUM_DEFS.keys())):
        op.execute(f"DROP TYPE IF EXISTS {name};")
    op.execute("DROP FUNCTION IF EXISTS set_updated_at();")
