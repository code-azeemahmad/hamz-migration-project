"""0005 documents and vault

Revision ID: 0005_documents_and_vault
Revises: 0004_cases_notes_and_tasks
Create Date: 2026-11-28
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0005_documents_and_vault"
down_revision: str | Sequence[str] | None = "0004_cases_notes_and_tasks"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "document_requests",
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
            nullable=False,
        ),
        sa.Column(
            "case_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("cases.id", ondelete="RESTRICT")
        ),
        sa.Column(
            "requested_by_user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "category", postgresql.ENUM(name="doc_category_enum", create_type=False), nullable=False
        ),
        sa.Column("title", sa.String(160), nullable=False),
        sa.Column("instructions", sa.Text()),
        sa.Column(
            "status",
            postgresql.ENUM(name="doc_request_status_enum", create_type=False),
            nullable=False,
            server_default=sa.text("'REQUESTED'"),
        ),
        sa.Column("due_at", sa.DateTime(timezone=True)),
        sa.Column("rejection_reason", sa.Text()),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
    )
    op.create_table(
        "documents",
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
            nullable=False,
        ),
        sa.Column("case_id", postgresql.UUID(as_uuid=True)),
        sa.Column(
            "document_request_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("document_requests.id", ondelete="RESTRICT"),
        ),
        sa.Column(
            "uploaded_by",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("original_filename", sa.String(255), nullable=False),
        sa.Column(
            "storage_prefix", sa.String(32), nullable=False, server_default=sa.text("'quarantine/'")
        ),
        sa.Column("object_key", sa.String(255), nullable=False, unique=True),
        sa.Column("content_type", sa.String(128), nullable=False),
        sa.Column("file_size", sa.BigInteger(), nullable=False),
        sa.Column("checksum", sa.String(64)),
        sa.Column(
            "document_category",
            postgresql.ENUM(name="doc_category_enum", create_type=False),
            nullable=False,
        ),
        sa.Column(
            "scan_status",
            postgresql.ENUM(name="doc_scan_status_enum", create_type=False),
            nullable=False,
            server_default=sa.text("'PENDING_UPLOAD'"),
        ),
        sa.Column(
            "document_status",
            postgresql.ENUM(name="doc_status_enum", create_type=False),
            nullable=False,
            server_default=sa.text("'PENDING_UPLOAD'"),
        ),
        sa.Column(
            "is_client_visible", sa.Boolean(), nullable=False, server_default=sa.text("true")
        ),
        sa.Column("legal_hold", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("retention_until", sa.DateTime(timezone=True)),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.UniqueConstraint("id", "applicant_id", name="uq_documents_id_applicant"),
        sa.ForeignKeyConstraint(
            ["case_id", "applicant_id"],
            ["cases.id", "cases.applicant_id"],
            ondelete="RESTRICT",
            name="fk_documents_case_applicant",
        ),
        sa.CheckConstraint("file_size > 0", name="ck_documents_file_size_positive"),
    )
    op.create_index(
        "ix_documents_applicant_status", "documents", ["applicant_id", "document_status"]
    )
    op.create_index("ix_documents_case_category", "documents", ["case_id", "document_category"])

    op.create_table(
        "case_documents",
        sa.Column(
            "case_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("cases.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column(
            "document_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("documents.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column(
            "linked_by",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "linked_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
    )
    op.create_table(
        "document_versions",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column(
            "document_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("documents.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("version_number", sa.Integer(), nullable=False),
        sa.Column(
            "storage_prefix", sa.String(32), nullable=False, server_default=sa.text("'quarantine/'")
        ),
        sa.Column("object_key", sa.String(255), nullable=False, unique=True),
        sa.Column("checksum", sa.String(64), nullable=False),
        sa.Column("file_size", sa.BigInteger(), nullable=False),
        sa.Column(
            "scan_status",
            postgresql.ENUM(name="doc_scan_status_enum", create_type=False),
            nullable=False,
            server_default=sa.text("'PENDING_UPLOAD'"),
        ),
        sa.Column(
            "document_status",
            postgresql.ENUM(name="doc_status_enum", create_type=False),
            nullable=False,
            server_default=sa.text("'PENDING_UPLOAD'"),
        ),
        sa.Column(
            "uploaded_by",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.UniqueConstraint("document_id", "version_number", name="uq_doc_versions_doc_num"),
    )
    op.create_table(
        "document_scan_results",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column(
            "document_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("documents.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("scanner_name", sa.String(64), nullable=False),
        sa.Column("scanner_version", sa.String(64)),
        sa.Column("signature_verified", sa.Boolean(), nullable=False),
        sa.Column("malware_detected", sa.Boolean(), nullable=False),
        sa.Column("result_code", sa.String(64), nullable=False),
        sa.Column(
            "scanned_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
    )
    op.create_table(
        "document_access_logs",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column(
            "document_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("documents.id", ondelete="SET NULL"),
        ),
        sa.Column("document_id_snapshot", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("applicant_id_snapshot", postgresql.UUID(as_uuid=True)),
        sa.Column("is_tombstoned", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column(
            "actor_user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("action", sa.String(32), nullable=False),
        sa.Column("outcome", sa.String(16), nullable=False),
        sa.Column("ip_hash", sa.String(64)),
        sa.Column(
            "occurred_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
    )
    op.create_index(
        "ix_doc_access_logs_snapshot_time",
        "document_access_logs",
        ["document_id_snapshot", "occurred_at"],
    )
    op.create_index(
        "ix_doc_access_logs_doc_time", "document_access_logs", ["document_id", "occurred_at"]
    )


def downgrade() -> None:
    op.drop_table("document_access_logs")
    op.drop_table("document_scan_results")
    op.drop_table("document_versions")
    op.drop_table("case_documents")
    op.drop_table("documents")
    op.drop_table("document_requests")
