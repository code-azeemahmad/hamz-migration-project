from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.exceptions import AppError
from app.db.session import get_db
from app.models.intake import Applicant
from app.models.operations import AuditLog
from app.schemas.auth import ApplicantProfileResponse, AuditLogItemResponse
from app.security.rbac import (
    AuthenticatedPrincipal,
    assert_applicant_access,
    require_permission,
)

router = APIRouter(tags=["protected"])


@router.get("/applicant/profile/{applicant_id}", response_model=ApplicantProfileResponse)
def get_applicant_profile(
    applicant_id: UUID,
    principal: Annotated[AuthenticatedPrincipal, Depends(require_permission("applicant:read"))],
    db: Annotated[Session, Depends(get_db)],
) -> ApplicantProfileResponse:
    applicant = db.get(Applicant, applicant_id)
    assigned_consultant_id = applicant.assigned_consultant_id if applicant else None
    assert_applicant_access(
        db,
        principal,
        applicant_id,
        assigned_consultant_id=assigned_consultant_id,
    )
    if applicant is None:
        raise AppError(code="NOT_FOUND", message="Applicant not found.", status_code=404)
    return ApplicantProfileResponse(
        id=applicant.id,
        full_name=applicant.full_name,
        email=applicant.email_normalized,
        preferred_timezone=applicant.preferred_timezone,
        status=applicant.status.value,
    )


@router.get("/admin/audit-logs", response_model=list[AuditLogItemResponse])
def list_audit_logs(
    _: Annotated[AuthenticatedPrincipal, Depends(require_permission("audit:read"))],
    db: Annotated[Session, Depends(get_db)],
) -> list[AuditLogItemResponse]:
    rows = db.scalars(select(AuditLog).order_by(AuditLog.occurred_at.desc()).limit(50)).all()
    return [
        AuditLogItemResponse(
            id=row.id,
            action=row.action,
            resource_type=row.resource_type,
            outcome=row.outcome,
            occurred_at=row.occurred_at,
        )
        for row in rows
    ]
