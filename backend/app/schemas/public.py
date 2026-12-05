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
    # HM-031 bot signals: must stay empty / be set by the browser when the form is shown.
    website: str | None = Field(default=None, max_length=200)
    form_started_at: int | None = Field(default=None, ge=0, description="Epoch ms.")


class PublicEnquiryCreateResponse(BaseModel):
    id: UUID
    status: str
    created_at: datetime


# ---------------------------------------------------------------------------
# WP16 Smart Assessment intake
# ---------------------------------------------------------------------------
AssessmentArea = Literal[
    "skilled",
    "student",
    "partner_family",
    "employer_sponsored",
    "visitor",
    "refusal_art",
    "other",
]

ASSESSMENT_AREA_CATEGORY: dict[str, str] = {
    "skilled": "Skilled Migration Assessment",
    "student": "Student Visa Assessment",
    "partner_family": "Partner & Family Assessment",
    "employer_sponsored": "Employer Sponsored Assessment",
    "visitor": "Visitor Visa Assessment",
    "refusal_art": "Refusal / ART Review Assessment",
    "other": "General Migration Assessment",
}


class AssessmentAnswers(BaseModel):
    """Closed set of guided answers. No identity-document fields are accepted (ADR-016)."""

    model_config = ConfigDict(extra="forbid")

    occupation_field: str | None = Field(default=None, max_length=120)
    experience_years: Literal["under_1", "1_to_3", "3_to_5", "5_plus"] | None = None
    english_level: Literal["planned", "competent", "proficient_superior"] | None = None
    study_goal_level: Literal["bachelor", "masters", "vet", "phd"] | None = None
    has_offer_letter: Literal["no", "conditional", "coe"] | None = None
    relationship_type: Literal["spouse_partner", "prospective_marriage", "parent_child"] | None = (
        None
    )
    decision_timeline: Literal["within_7_days", "within_28_days", "older"] | None = None
    additional_notes: str | None = Field(default=None, max_length=1500)


class PublicAssessmentCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    full_name: str = Field(min_length=2, max_length=160)
    email: EmailStr
    phone: str | None = Field(default=None, max_length=40)
    preferred_contact_method: Literal["EMAIL", "PHONE"] = "EMAIL"
    area_of_interest: AssessmentArea
    location_status: Literal["in_australia", "outside_australia"]
    answers: AssessmentAnswers
    source_page: str | None = Field(default="/assessment", max_length=255)
    eligibility_disclaimer_acknowledged: bool = Field(
        description="Applicant understands this is not an automated eligibility determination."
    )
    consent_accepted: bool = Field(description="Explicit APP 5 privacy consent flag.")
    # HM-031 bot signals: must stay empty / be set by the browser when the form is shown.
    website: str | None = Field(default=None, max_length=200)
    form_started_at: int | None = Field(default=None, ge=0, description="Epoch ms.")


class PublicAssessmentCreateResponse(BaseModel):
    id: UUID
    assessment_id: UUID
    status: str
    created_at: datetime
