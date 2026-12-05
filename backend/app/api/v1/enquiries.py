from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models.enums import EnquiryStatus
from app.schemas.cases import CaseInternalDetailResponse
from app.schemas.intake import (
    ApplicantEnquiryResponse,
    AssessmentResponse,
    EnquiryConvertRequest,
    EnquiryCreateRequest,
    EnquiryResponse,
    EnquiryStatusUpdateRequest,
)
from app.security.rate_limit import RateLimiter
from app.security.rbac import (
    AuthenticatedPrincipal,
    get_current_user,
    require_csrf,
    require_permission,
    require_staff_role,
)
from app.services.case_service import CaseService
from app.services.enquiry_service import EnquiryService

applicant_enquiries_router = APIRouter(prefix="/applicant/enquiries", tags=["Applicant Enquiries"])
admin_enquiries_router = APIRouter(
    prefix="/admin/enquiries",
    tags=["Admin Enquiries"],
    dependencies=[Depends(require_staff_role)],
)


# ---------------------------------------------------------------------------
# Applicant Enquiry Endpoints
# ---------------------------------------------------------------------------


@applicant_enquiries_router.post(
    "",
    response_model=ApplicantEnquiryResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Submit applicant enquiry",
)
def submit_applicant_enquiry(
    payload: EnquiryCreateRequest,
    principal: Annotated[AuthenticatedPrincipal, Depends(get_current_user)],
    _: Annotated[AuthenticatedPrincipal, Depends(require_csrf)],
    db: Annotated[Session, Depends(get_db)],
) -> ApplicantEnquiryResponse:
    RateLimiter(db).hit(("applicant_enquiry:user", str(principal.user.id)))
    enquiry = EnquiryService(db).submit_applicant_enquiry(payload, principal)
    return ApplicantEnquiryResponse.model_validate(enquiry)


@applicant_enquiries_router.get(
    "",
    response_model=list[ApplicantEnquiryResponse],
    summary="List applicant enquiries",
)
def list_applicant_enquiries(
    principal: Annotated[AuthenticatedPrincipal, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
) -> list[ApplicantEnquiryResponse]:
    enquiries = EnquiryService(db).list_enquiries_for_applicant(principal)
    return [ApplicantEnquiryResponse.model_validate(e) for e in enquiries]


# ---------------------------------------------------------------------------
# Admin Enquiry Endpoints
# ---------------------------------------------------------------------------


@admin_enquiries_router.get(
    "",
    response_model=list[EnquiryResponse],
    summary="List enquiries (admin)",
)
def list_admin_enquiries(
    _: Annotated[AuthenticatedPrincipal, Depends(require_permission("enquiry:read"))],
    db: Annotated[Session, Depends(get_db)],
    status_filter: Annotated[EnquiryStatus | None, Query(alias="status")] = None,
    search: Annotated[str | None, Query(max_length=160)] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> list[EnquiryResponse]:
    enquiries = EnquiryService(db).list_enquiries_for_admin(
        status=status_filter,
        search=search,
        limit=limit,
        offset=offset,
    )
    return [EnquiryResponse.model_validate(e) for e in enquiries]


@admin_enquiries_router.get(
    "/{enquiry_id}",
    response_model=EnquiryResponse,
    summary="Get enquiry details (admin)",
)
def get_admin_enquiry(
    enquiry_id: UUID,
    _: Annotated[AuthenticatedPrincipal, Depends(require_permission("enquiry:read"))],
    db: Annotated[Session, Depends(get_db)],
) -> EnquiryResponse:
    enquiry = EnquiryService(db).get_enquiry(enquiry_id)
    return EnquiryResponse.model_validate(enquiry)


@admin_enquiries_router.get(
    "/{enquiry_id}/assessment",
    response_model=AssessmentResponse,
    summary="Get Smart Assessment answers for an enquiry (admin)",
)
def get_admin_enquiry_assessment(
    enquiry_id: UUID,
    _: Annotated[AuthenticatedPrincipal, Depends(require_permission("enquiry:read"))],
    db: Annotated[Session, Depends(get_db)],
) -> AssessmentResponse:
    assessment = EnquiryService(db).get_assessment_for_enquiry(enquiry_id)
    return AssessmentResponse.model_validate(assessment)


@admin_enquiries_router.patch(
    "/{enquiry_id}/status",
    response_model=EnquiryResponse,
    summary="Update enquiry status (admin)",
)
def update_enquiry_status(
    enquiry_id: UUID,
    payload: EnquiryStatusUpdateRequest,
    principal: Annotated[AuthenticatedPrincipal, Depends(require_permission("enquiry:manage"))],
    _: Annotated[AuthenticatedPrincipal, Depends(require_csrf)],
    db: Annotated[Session, Depends(get_db)],
) -> EnquiryResponse:
    updated = EnquiryService(db).update_enquiry_status(enquiry_id, payload, principal)
    return EnquiryResponse.model_validate(updated)


@admin_enquiries_router.post(
    "/{enquiry_id}/convert",
    response_model=CaseInternalDetailResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Convert enquiry to case (admin)",
)
def convert_enquiry_to_case(
    enquiry_id: UUID,
    payload: EnquiryConvertRequest,
    principal: Annotated[AuthenticatedPrincipal, Depends(require_permission("enquiry:convert"))],
    _: Annotated[AuthenticatedPrincipal, Depends(require_csrf)],
    db: Annotated[Session, Depends(get_db)],
) -> CaseInternalDetailResponse:
    return CaseService(db).convert_enquiry_to_case(enquiry_id, payload, principal)
