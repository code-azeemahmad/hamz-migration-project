from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field


class PublicMetaResponse(BaseModel):
    calendar_provider: Literal["google_calendar"] = "google_calendar"
    meeting_provider: Literal["google_meet_or_manual"] = "google_meet_or_manual"
    public_uploads_enabled: bool = False
    automated_deletion_enabled: bool = False
    local_mode: bool = True


class ConsultationTypeResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    code: str
    name: str
    duration_minutes: int
    buffer_before_minutes: int
    buffer_after_minutes: int


class PublicEnquiryCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    full_name: str = Field(min_length=2, max_length=160)
    email: EmailStr
    phone: str | None = Field(default=None, max_length=40)
    preferred_contact_method: Literal["EMAIL", "PHONE"] = "EMAIL"
    category: str = Field(min_length=2, max_length=64)
    message: str = Field(min_length=10, max_length=2000)
    source_page: str | None = Field(default="/contact", max_length=255)
    consent_accepted: bool = Field(description="Explicit APP 5 privacy consent flag.")


class PublicEnquiryCreateResponse(BaseModel):
    id: UUID
    status: str
    created_at: datetime
