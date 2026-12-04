from datetime import datetime
from typing import Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from app.models.enums import CaseClientStatus, CaseInternalStatus, TaskPriority, TaskStatus


class CaseCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    applicant_id: UUID
    visa_subclass_code: str = Field(min_length=2, max_length=32)
    title: str = Field(min_length=3, max_length=160)
    source_enquiry_id: UUID | None = None
    assigned_consultant_id: UUID | None = None
    initial_internal_status: CaseInternalStatus = CaseInternalStatus.ENQUIRY_RECEIVED
    initial_client_status: CaseClientStatus = CaseClientStatus.RECEIVED


class CaseStatusUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    internal_status: CaseInternalStatus | None = None
    client_visible_status: CaseClientStatus | None = None
    summary: str = Field(min_length=3, max_length=255)
    is_client_visible: bool = False


class CaseAssignConsultantRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    consultant_id: UUID | None


class CaseEventResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    case_id: UUID
    actor_user_id: UUID | None = None
    event_type: str
    from_status: str | None = None
    to_status: str | None = None
    is_client_visible: bool
    summary: str
    created_at: datetime


class CaseInternalDetailResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    case_reference: str
    applicant_id: UUID
    applicant_name: str | None = None
    applicant_email: str | None = None
    source_enquiry_id: UUID | None = None
    assigned_consultant_id: UUID | None = None
    consultant_name: str | None = None
    visa_subclass_code: str
    title: str
    internal_status: CaseInternalStatus
    client_visible_status: CaseClientStatus
    legal_hold: bool
    closed_at: datetime | None = None
    created_at: datetime
    updated_at: datetime
    events: list[CaseEventResponse] = []


class CaseClientEventResponse(BaseModel):
    """Applicant-facing case event: no staff identifiers, client statuses only."""

    id: UUID
    case_id: UUID
    event_type: str
    from_status: CaseClientStatus | None = None
    to_status: CaseClientStatus | None = None
    is_client_visible: bool
    summary: str
    created_at: datetime

    @classmethod
    def from_event(cls, event: Any) -> "CaseClientEventResponse":
        client_values = {s.value for s in CaseClientStatus}

        def _client(value: str | None) -> CaseClientStatus | None:
            return CaseClientStatus(value) if value in client_values else None

        return cls(
            id=event.id,
            case_id=event.case_id,
            event_type=event.event_type,
            from_status=_client(event.from_status),
            to_status=_client(event.to_status),
            is_client_visible=event.is_client_visible,
            summary=event.summary,
            created_at=event.created_at,
        )


class CaseClientDetailResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    case_reference: str
    visa_subclass_code: str
    title: str
    client_visible_status: CaseClientStatus
    created_at: datetime
    updated_at: datetime
    events: list[CaseClientEventResponse] = []


class InternalNoteCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    body: str = Field(min_length=1, max_length=5000)
    is_pinned: bool = False


class InternalNoteResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    case_id: UUID | None = None
    applicant_id: UUID
    author_user_id: UUID
    author_name: str | None = None
    body: str
    is_pinned: bool
    created_at: datetime
    updated_at: datetime


class TaskCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    case_id: UUID | None = None
    applicant_id: UUID | None = None
    assigned_to_user_id: UUID | None = None
    title: str = Field(min_length=2, max_length=160)
    description: str | None = Field(default=None, max_length=2000)
    priority: TaskPriority = TaskPriority.MEDIUM
    due_at: datetime | None = None


class TaskUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str | None = Field(default=None, min_length=2, max_length=160)
    description: str | None = Field(default=None, max_length=2000)
    status: TaskStatus | None = None
    priority: TaskPriority | None = None
    assigned_to_user_id: UUID | None = None
    due_at: datetime | None = None


class TaskResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    case_id: UUID | None = None
    applicant_id: UUID | None = None
    assigned_to_user_id: UUID | None = None
    created_by_user_id: UUID
    title: str
    description: str | None = None
    status: TaskStatus
    priority: TaskPriority
    due_at: datetime | None = None
    completed_at: datetime | None = None
    created_at: datetime
    updated_at: datetime
