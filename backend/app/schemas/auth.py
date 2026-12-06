from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field


class MessageResponse(BaseModel):
    message: str


class RegisterApplicantRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    full_name: str = Field(min_length=2, max_length=160)
    email: EmailStr
    password: str = Field(min_length=12, max_length=128)
    preferred_timezone: str = Field(default="Australia/Melbourne", min_length=3, max_length=64)
    consent_accepted: bool


class RegisterApplicantResponse(BaseModel):
    user_id: UUID
    applicant_id: UUID
    status: str
    verification_required: bool = True


class EmailVerificationRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    token: str = Field(min_length=16, max_length=256)


class LoginRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class LoginResponse(BaseModel):
    status: Literal["AUTHENTICATED", "MFA_REQUIRED"]
    mfa_required: bool
    # True when MFA applies but no authenticator is set up yet (first staff sign-in):
    # the client shows authenticator enrolment instead of the code challenge.
    mfa_enrollment_required: bool = False
    csrf_token: str


class CsrfBootstrapResponse(BaseModel):
    csrf_token: str


class MfaChallengeVerifyRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    code: str = Field(min_length=4, max_length=32)


class AuthMeResponse(BaseModel):
    user_id: UUID
    email: str
    full_name: str
    roles: list[str]
    permissions: list[str]
    applicant_id: UUID | None
    mfa_enabled: bool
    mfa_verified: bool


class AuthSessionResponse(AuthMeResponse):
    csrf_token: str


class PasswordResetRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: EmailStr


class PasswordResetConfirmRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    token: str = Field(min_length=16, max_length=256)
    new_password: str = Field(min_length=12, max_length=128)


class PasswordChangeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=12, max_length=128)


class MfaEnrollInitResponse(BaseModel):
    provisioning_uri: str
    secret_base32: str


class MfaEnrollConfirmRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    code: str = Field(min_length=6, max_length=16)


class MfaEnrollConfirmResponse(BaseModel):
    mfa_enabled: bool
    recovery_codes: list[str]
    csrf_token: str


class MfaRemoveRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    current_password: str = Field(min_length=1, max_length=128)


class ApplicantProfileResponse(BaseModel):
    id: UUID
    full_name: str
    email: str
    preferred_timezone: str
    status: str


class StaffMemberResponse(BaseModel):
    id: UUID
    full_name: str
    roles: list[str]


class AuditLogItemResponse(BaseModel):
    id: UUID
    action: str
    resource_type: str
    outcome: str
    occurred_at: datetime
