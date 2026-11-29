from datetime import datetime, time
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models.enums import AppointmentStatus, MeetingMode


class ConsultationTypeResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    code: str
    name: str
    duration_minutes: int
    buffer_before_minutes: int
    buffer_after_minutes: int
    is_publicly_bookable: bool
    is_active: bool


class AvailabilityRuleCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    day_of_week: int = Field(ge=0, le=6, description="0=Monday, 6=Sunday")
    local_start_time: time
    local_end_time: time
    iana_timezone: str = Field(default="Australia/Melbourne", min_length=2, max_length=64)
    is_active: bool = True

    @field_validator("local_end_time")
    @classmethod
    def validate_times(cls, v: time, info) -> time:
        if "local_start_time" in info.data and v <= info.data["local_start_time"]:
            raise ValueError("local_end_time must be after local_start_time")
        return v


class AvailabilityRuleResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    consultant_user_id: UUID
    day_of_week: int
    local_start_time: time
    local_end_time: time
    iana_timezone: str
    is_active: bool
    created_at: datetime


class ConsultantBlackoutCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    starts_at: datetime
    ends_at: datetime
    reason: str | None = Field(default=None, max_length=255)

    @field_validator("ends_at")
    @classmethod
    def validate_window(cls, v: datetime, info) -> datetime:
        if "starts_at" in info.data and v <= info.data["starts_at"]:
            raise ValueError("ends_at must be after starts_at")
        return v


class ConsultantBlackoutResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    consultant_user_id: UUID
    starts_at: datetime
    ends_at: datetime
    reason: str | None
    created_at: datetime


class TimeSlot(BaseModel):
    consultant_user_id: UUID
    consultant_name: str | None = None
    starts_at: datetime
    ends_at: datetime
    local_starts_at: str
    local_ends_at: str
    duration_minutes: int


class SlotSearchResponse(BaseModel):
    timezone: str
    consultation_type: ConsultationTypeResponse
    slots: list[TimeSlot]


class AppointmentBookingRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    consultation_type_id: UUID
    consultant_user_id: UUID | None = None
    starts_at: datetime
    applicant_timezone: str = Field(default="Australia/Melbourne", min_length=2, max_length=64)
    meeting_mode: MeetingMode = MeetingMode.ONLINE_VIDEO
    case_id: UUID | None = None
    enquiry_id: UUID | None = None
    notes: str | None = Field(default=None, max_length=1000)
    idempotency_key: str | None = Field(default=None, max_length=128)


class AppointmentRescheduleRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    new_starts_at: datetime
    reason: str | None = Field(default=None, max_length=500)
    applicant_timezone: str | None = Field(default=None, max_length=64)


class AppointmentCancelRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    reason: str = Field(min_length=1, max_length=500)


class AdminAppointmentOverrideRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    starts_at: datetime | None = None
    consultant_user_id: UUID | None = None
    status: AppointmentStatus | None = None
    manual_meeting_url: str | None = Field(default=None, max_length=1000)
    office_location: str | None = Field(default=None, max_length=255)
    reason: str = Field(min_length=1, max_length=500)


class MeetingDetailResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    meeting_provider: str
    meeting_reference: str | None = None
    join_url: str | None = None
    office_location: str | None = None


class AppointmentEventResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    event_type: str
    reason: str | None = None
    occurred_at: datetime
    actor_user_id: UUID | None = None


class AppointmentResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    applicant_id: UUID | None = None
    applicant_name: str | None = None
    applicant_email: str | None = None
    consultant_user_id: UUID | None = None
    consultant_name: str | None = None
    consultation_type_id: UUID
    consultation_type_name: str | None = None
    consultation_type_code: str | None = None
    rescheduled_from_id: UUID | None = None
    status: AppointmentStatus
    starts_at: datetime
    ends_at: datetime
    effective_starts_at: datetime | None = None
    effective_ends_at: datetime | None = None
    applicant_timezone: str
    consultant_timezone: str
    meeting_mode: MeetingMode
    meeting_details: MeetingDetailResponse | None = None
    created_at: datetime
    updated_at: datetime
    events: list[AppointmentEventResponse] = []


class ExternalCalendarConnectionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    consultant_user_id: UUID
    provider: str
    external_account_id: str
    external_calendar_id: str
    sync_status: str
    consecutive_failures: int
    last_synced_at: datetime | None = None
    last_error_code: str | None = None


class CalendarSyncTriggerResponse(BaseModel):
    status: str
    synced_connections: int
    recreated_events: int
