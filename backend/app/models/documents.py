from datetime import datetime
from uuid import UUID

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy import (
    Enum as SqlEnum,
)
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.models.enums import DocCategory, DocRequestStatus, DocScanStatus, DocStatus


class DocumentRequest(Base):
    __tablename__ = "document_requests"

    id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    applicant_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("applicants.id", ondelete="RESTRICT"), nullable=False
    )
    case_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("cases.id", ondelete="RESTRICT")
    )
    requested_by_user_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    category: Mapped[DocCategory] = mapped_column(
        SqlEnum(DocCategory, name="doc_category_enum", create_type=False), nullable=False
    )
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    instructions: Mapped[str | None] = mapped_column(Text)
    status: Mapped[DocRequestStatus] = mapped_column(
        SqlEnum(DocRequestStatus, name="doc_request_status_enum", create_type=False),
        nullable=False,
        server_default=text("'REQUESTED'"),
    )
    due_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    rejection_reason: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class Document(Base):
    __tablename__ = "documents"
    __table_args__ = (
        UniqueConstraint("id", "applicant_id", name="uq_documents_id_applicant"),
        ForeignKeyConstraint(
            ["case_id", "applicant_id"],
            ["cases.id", "cases.applicant_id"],
            ondelete="RESTRICT",
            name="fk_documents_case_applicant",
        ),
        CheckConstraint("file_size > 0", name="ck_documents_file_size_positive"),
        Index("ix_documents_applicant_status", "applicant_id", "document_status"),
        Index("ix_documents_case_category", "case_id", "document_category"),
    )

    id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    applicant_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("applicants.id", ondelete="RESTRICT"), nullable=False
    )
    case_id: Mapped[UUID | None] = mapped_column(PG_UUID(as_uuid=True))
    document_request_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("document_requests.id", ondelete="RESTRICT")
    )
    uploaded_by: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    original_filename: Mapped[str] = mapped_column(String(255), nullable=False)
    storage_prefix: Mapped[str] = mapped_column(
        String(32), nullable=False, server_default=text("'quarantine/'")
    )
    object_key: Mapped[str] = mapped_column(String(255), unique=True, nullable=False)
    content_type: Mapped[str] = mapped_column(String(128), nullable=False)
    file_size: Mapped[int] = mapped_column(BigInteger, nullable=False)
    checksum: Mapped[str | None] = mapped_column(String(64))
    document_category: Mapped[DocCategory] = mapped_column(
        SqlEnum(DocCategory, name="doc_category_enum", create_type=False), nullable=False
    )
    scan_status: Mapped[DocScanStatus] = mapped_column(
        SqlEnum(DocScanStatus, name="doc_scan_status_enum", create_type=False),
        nullable=False,
        server_default=text("'PENDING_UPLOAD'"),
    )
    document_status: Mapped[DocStatus] = mapped_column(
        SqlEnum(DocStatus, name="doc_status_enum", create_type=False),
        nullable=False,
        server_default=text("'PENDING_UPLOAD'"),
    )
    is_client_visible: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default=text("true")
    )
    legal_hold: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("false"))
    retention_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class DocumentVersion(Base):
    __tablename__ = "document_versions"
    __table_args__ = (
        UniqueConstraint("document_id", "version_number", name="uq_doc_versions_doc_num"),
    )

    id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    document_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("documents.id", ondelete="RESTRICT"), nullable=False
    )
    version_number: Mapped[int] = mapped_column(Integer, nullable=False)
    storage_prefix: Mapped[str] = mapped_column(
        String(32), nullable=False, server_default=text("'quarantine/'")
    )
    object_key: Mapped[str] = mapped_column(String(255), unique=True, nullable=False)
    checksum: Mapped[str] = mapped_column(String(64), nullable=False)
    file_size: Mapped[int] = mapped_column(BigInteger, nullable=False)
    # Per-version file metadata (0012); NULL on rows created before it.
    original_filename: Mapped[str | None] = mapped_column(String(255), nullable=True)
    content_type: Mapped[str | None] = mapped_column(String(128), nullable=True)
    scan_status: Mapped[DocScanStatus] = mapped_column(
        SqlEnum(DocScanStatus, name="doc_scan_status_enum", create_type=False),
        nullable=False,
        server_default=text("'PENDING_UPLOAD'"),
    )
    document_status: Mapped[DocStatus] = mapped_column(
        SqlEnum(DocStatus, name="doc_status_enum", create_type=False),
        nullable=False,
        server_default=text("'PENDING_UPLOAD'"),
    )
    uploaded_by: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class DocumentScanResult(Base):
    __tablename__ = "document_scan_results"

    id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    document_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("documents.id", ondelete="RESTRICT"), nullable=False
    )
    scanner_name: Mapped[str] = mapped_column(String(64), nullable=False)
    scanner_version: Mapped[str | None] = mapped_column(String(64))
    signature_verified: Mapped[bool] = mapped_column(Boolean, nullable=False)
    malware_detected: Mapped[bool] = mapped_column(Boolean, nullable=False)
    result_code: Mapped[str] = mapped_column(String(64), nullable=False)
    scanned_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class DocumentAccessLog(Base):
    __tablename__ = "document_access_logs"
    __table_args__ = (
        Index("ix_doc_access_logs_snapshot_time", "document_id_snapshot", "occurred_at"),
        Index("ix_doc_access_logs_doc_time", "document_id", "occurred_at"),
    )

    id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    document_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("documents.id", ondelete="SET NULL")
    )
    document_id_snapshot: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), nullable=False)
    applicant_id_snapshot: Mapped[UUID | None] = mapped_column(PG_UUID(as_uuid=True))
    is_tombstoned: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default=text("false")
    )
    actor_user_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    action: Mapped[str] = mapped_column(String(32), nullable=False)
    outcome: Mapped[str] = mapped_column(String(16), nullable=False)
    ip_hash: Mapped[str | None] = mapped_column(String(64))
    occurred_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
