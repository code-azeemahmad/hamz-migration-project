from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.models.enums import EnquiryStatus, EnquiryType


class EnquiryCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    full_name: str = Field(min_length=2, max_length=160)
    email: EmailStr
    phone: str | None = Field(default=None, max_length=40)
    preferred_contact_method: Literal["EMAIL", "PHONE"] = "EMAIL"
    category: str = Field(min_length=2, max_length=64)
    message: str = Field(min_length=10, max_length=2000)
    source_page: str | None = Field(default="/contact", max_length=255)
    enquiry_type: EnquiryType = EnquiryType.GENERAL_CONTACT
    consent_accepted: bool = Field(description="Explicit APP 5 privacy consent acceptance.")


class EnquiryStatusUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: EnquiryStatus
    assigned_to_user_id: UUID | None = None


class EnquiryConvertRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    visa_subclass_code: str = Field(min_length=2, max_length=32)
    title: str = Field(min_length=3, max_length=160)
    assigned_consultant_id: UUID | None = None
    initial_notes: str | None = Field(default=None, max_length=2000)


class EnquiryResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    applicant_id: UUID | None = None
    assigned_to_user_id: UUID | None = None
    enquiry_type: EnquiryType
    status: EnquiryStatus
    full_name: str
    email_normalized: str
    phone: str | None = None
    preferred_contact_method: str
    category: str
    message: str | None = None
    source_page: str | None = None
    converted_at: datetime | None = None
    converted_by: UUID | None = None
    created_at: datetime
    updated_at: datetime


class ApplicantEnquiryResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    enquiry_type: EnquiryType
    status: EnquiryStatus
    category: str
    message: str | None = None
    created_at: datetime
    updated_at: datetime


class ApplicantResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    user_id: UUID | None = None
    assigned_consultant_id: UUID | None = None
    full_name: str
    email_normalized: str
    phone: str | None = None
    country_of_residence: str | None = None
    preferred_timezone: str
    preferred_contact_method: str | None = None
    status: str
    created_at: datetime
    updated_at: datetime


class AssessmentResponse(BaseModel):
    """Smart Assessment answers for staff review (WP16). Not an eligibility outcome."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    enquiry_id: UUID
    area_of_interest: str
    location_status: str
    schema_version: str
    answers_json: dict[str, Any]
    reviewed_by: UUID | None = None
    reviewed_at: datetime | None = None
    created_at: datetime
