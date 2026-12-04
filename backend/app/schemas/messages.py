"""Client-staff messaging schemas (WP16).

Messages are applicant-visible by definition. Internal notes live in a separate table
(``internal_notes``) and are never returned by these schemas.
"""

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

MESSAGE_BODY_MAX = 4000


class MessageCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    body: str = Field(min_length=1, max_length=MESSAGE_BODY_MAX)


class MessageResponse(BaseModel):
    """A message as either party sees it. Staff user IDs are not exposed to applicants."""

    id: UUID
    case_id: UUID | None
    sender_role: Literal["APPLICANT", "STAFF"]
    sender_name: str
    body: str
    created_at: datetime
    read_by_applicant_at: datetime | None
    read_by_staff_at: datetime | None


class MessageReadResponse(BaseModel):
    marked_read: int


class MessageUnreadCountResponse(BaseModel):
    unread_count: int


class MessageThreadSummary(BaseModel):
    case_id: UUID
    case_reference: str
    applicant_name: str
    last_message_at: datetime
    unread_count: int
