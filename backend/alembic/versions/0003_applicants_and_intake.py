"""0003 applicants and intake

Revision ID: 0003_applicants_and_intake
Revises: 0002_identity_and_rbac
Create Date: 2026-11-28
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0003_applicants_and_intake"
down_revision: str | Sequence[str] | None = "0002_identity_and_rbac"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "applicants",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="RESTRICT"),
            unique=True,
        ),
        sa.Column(
            "assigned_consultant_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="RESTRICT"),
        ),
        sa.Column("full_name", sa.String(160), nullable=False),
        sa.Column("email_normalized", sa.String(320), nullable=False, unique=True),
        sa.Column("phone", sa.String(40)),
        sa.Column("country_of_residence", sa.String(2)),
        sa.Column(
            "preferred_timezone",
            sa.String(64),
            nullable=False,
            server_default=sa.text("'Australia/Melbourne'"),
        ),
        sa.Column("preferred_contact_method", sa.String(32)),
        sa.Column(
            "status",
            postgresql.ENUM(name="applicant_status_enum", create_type=False),
            nullable=False,
            server_default=sa.text("'PROSPECT'"),
        ),
        sa.Column("legal_hold", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("retention_until", sa.DateTime(timezone=True)),
        sa.Column("deleted_at", sa.DateTime(timezone=True)),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
    )
    op.create_index(
        "ix_applicants_consultant_status", "applicants", ["assigned_consultant_id", "status"]
    )

    op.create_table(
        "enquiries",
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
            "assigned_to_user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
        ),
        sa.Column(
            "enquiry_type",
            postgresql.ENUM(name="enquiry_type_enum", create_type=False),
            nullable=False,
        ),
        sa.Column(
            "status",
            postgresql.ENUM(name="enquiry_status_enum", create_type=False),
            nullable=False,
            server_default=sa.text("'NEW'"),
        ),
        sa.Column("full_name", sa.String(160), nullable=False),
        sa.Column("email_normalized", sa.String(320), nullable=False),
        sa.Column("phone", sa.String(40)),
        sa.Column(
            "preferred_contact_method",
            sa.String(32),
            nullable=False,
            server_default=sa.text("'EMAIL'"),
        ),
        sa.Column("category", sa.String(64), nullable=False),
        sa.Column("message", sa.Text()),
        sa.Column("source_page", sa.String(255)),
        sa.Column("converted_at", sa.DateTime(timezone=True)),
        sa.Column(
            "converted_by",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
        ),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
    )
    op.create_index("ix_enquiries_status_created", "enquiries", ["status", "created_at"])
    op.create_index("ix_enquiries_email", "enquiries", ["email_normalized"])

    op.create_table(
        "assessments",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column(
            "enquiry_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("enquiries.id", ondelete="CASCADE"),
            nullable=False,
            unique=True,
        ),
        sa.Column(
            "applicant_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("applicants.id", ondelete="RESTRICT"),
        ),
        sa.Column("area_of_interest", sa.String(64), nullable=False),
        sa.Column("location_status", sa.String(32), nullable=False),
        sa.Column("schema_version", sa.String(16), nullable=False),
        sa.Column("answers_json", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column(
            "reviewed_by",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
        ),
        sa.Column("reviewed_at", sa.DateTime(timezone=True)),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
    )
    op.create_table(
        "consent_records",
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
            "user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="RESTRICT")
        ),
        sa.Column("purpose", sa.String(64), nullable=False),
        sa.Column("policy_version", sa.String(32), nullable=False),
        sa.Column("consent_text_hash", sa.String(64), nullable=False),
        sa.Column("granted", sa.Boolean(), nullable=False),
        sa.Column("ip_hash", sa.String(64)),
        sa.Column(
            "consented_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.CheckConstraint(
            "applicant_id IS NOT NULL OR enquiry_id IS NOT NULL OR user_id IS NOT NULL",
            name="ck_consent_records_subject_present",
        ),
    )


def downgrade() -> None:
    op.drop_table("consent_records")
    op.drop_table("assessments")
    op.drop_table("enquiries")
    op.drop_table("applicants")
