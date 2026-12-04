from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from app.models.enums import DocCategory, DocRequestStatus, DocScanStatus, DocStatus


class DocumentResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    applicant_id: UUID
    case_id: UUID | None = None
    document_request_id: UUID | None = None
    uploaded_by: UUID
    original_filename: str
    content_type: str
    file_size: int
    checksum: str | None = None
    document_category: DocCategory
    scan_status: DocScanStatus
    document_status: DocStatus
    is_client_visible: bool
    legal_hold: bool
    retention_until: datetime | None = None
    created_at: datetime
    updated_at: datetime


class DocumentVersionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    document_id: UUID
    version_number: int
    checksum: str
    file_size: int
    scan_status: DocScanStatus
    document_status: DocStatus
    uploaded_by: UUID
    created_at: datetime


class DocumentScanResultResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    document_id: UUID
    scanner_name: str
    scanner_version: str | None = None
    signature_verified: bool
    malware_detected: bool
    result_code: str
    scanned_at: datetime


class DocumentDetailResponse(DocumentResponse):
    versions: list[DocumentVersionResponse] = Field(default_factory=list)
    scan_results: list[DocumentScanResultResponse] = Field(default_factory=list)


class DocumentRequestCreateRequest(BaseModel):
    applicant_id: UUID
    case_id: UUID | None = None
    category: DocCategory
    title: str = Field(min_length=2, max_length=160)
    instructions: str | None = Field(default=None, max_length=2000)
    due_at: datetime | None = None


class DocumentRequestStatusUpdateRequest(BaseModel):
    status: DocRequestStatus
    rejection_reason: str | None = Field(default=None, max_length=1000)


class DocumentRequestReviewRequest(BaseModel):
    decision: DocRequestStatus
    rejection_reason: str | None = Field(default=None, max_length=1000)


class DocumentRequestResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    applicant_id: UUID
    case_id: UUID | None = None
    requested_by_user_id: UUID
    category: DocCategory
    title: str
    instructions: str | None = None
    status: DocRequestStatus
    due_at: datetime | None = None
    rejection_reason: str | None = None
    created_at: datetime
    updated_at: datetime
