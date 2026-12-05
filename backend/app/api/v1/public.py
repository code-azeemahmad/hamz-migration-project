from datetime import UTC, datetime
from typing import Annotated
from uuid import uuid4

from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.session import get_db
from app.models.enums import EnquiryStatus
from app.repositories.appointment_repo import AppointmentRepository
from app.repositories.enquiry_repo import EnquiryRepository
from app.schemas.public import (
    ConsultationTypeResponse,
    PublicAssessmentCreateRequest,
    PublicAssessmentCreateResponse,
    PublicEnquiryCreateRequest,
    PublicEnquiryCreateResponse,
    PublicMetaResponse,
)
from app.security.rate_limit import RateLimiter, client_ip, is_probable_bot
from app.services.enquiry_service import EnquiryService
from app.services.scheduling_service import SchedulingService

router = APIRouter(prefix="/public", tags=["public"])


@router.get("/meta", response_model=PublicMetaResponse)
def get_public_meta() -> PublicMetaResponse:
    settings = get_settings()
    return PublicMetaResponse(
        public_uploads_enabled=settings.public_uploads_enabled,
        automated_deletion_enabled=settings.automated_deletion_enabled,
        local_mode=True,
    )


@router.get("/consultation-types", response_model=list[ConsultationTypeResponse])
def list_consultation_types(
    db: Annotated[Session, Depends(get_db)],
) -> list[ConsultationTypeResponse]:
    service = SchedulingService(AppointmentRepository(db))
    rows = service.list_public_consultation_types()
    return [ConsultationTypeResponse.model_validate(row) for row in rows]


@router.post("/enquiries", response_model=PublicEnquiryCreateResponse, status_code=201)
def create_public_enquiry(
    payload: PublicEnquiryCreateRequest,
    request: Request,
    db: Annotated[Session, Depends(get_db)],
) -> PublicEnquiryCreateResponse:
    RateLimiter(db).hit(
        ("public_form:ip", client_ip(request)), ("public_form:email", str(payload.email))
    )
    if is_probable_bot(payload.website, payload.form_started_at):
        # Decoy success: nothing is stored and the bot learns nothing.
        return PublicEnquiryCreateResponse(
            id=uuid4(), status=EnquiryStatus.NEW.value, created_at=datetime.now(UTC)
        )
    service = EnquiryService(EnquiryRepository(db))
    enquiry = service.submit_public_enquiry(payload)
    return PublicEnquiryCreateResponse(
        id=enquiry.id,
        status=enquiry.status.value,
        created_at=enquiry.created_at,
    )


@router.post("/assessments", response_model=PublicAssessmentCreateResponse, status_code=201)
def create_public_assessment(
    payload: PublicAssessmentCreateRequest,
    request: Request,
    db: Annotated[Session, Depends(get_db)],
) -> PublicAssessmentCreateResponse:
    RateLimiter(db).hit(
        ("public_form:ip", client_ip(request)), ("public_form:email", str(payload.email))
    )
    if is_probable_bot(payload.website, payload.form_started_at):
        return PublicAssessmentCreateResponse(
            id=uuid4(),
            assessment_id=uuid4(),
            status=EnquiryStatus.NEW.value,
            created_at=datetime.now(UTC),
        )
    service = EnquiryService(EnquiryRepository(db))
    enquiry, assessment = service.submit_public_assessment(payload)
    return PublicAssessmentCreateResponse(
        id=enquiry.id,
        assessment_id=assessment.id,
        status=enquiry.status.value,
        created_at=enquiry.created_at,
    )
