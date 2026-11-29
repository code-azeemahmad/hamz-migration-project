from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.exceptions import AppError
from app.db.session import get_db
from app.models.intake import Applicant
from app.schemas.notifications import NotificationResponse
from app.security.rbac import (
    AuthenticatedPrincipal,
    get_current_user,
    require_csrf,
)
from app.services.notification_service import NotificationService

applicant_notifications_router = APIRouter(
    prefix="/applicant/notifications",
    tags=["Applicant Notifications"],
)


@applicant_notifications_router.get(
    "",
    response_model=list[NotificationResponse],
    summary="List notifications for the authenticated applicant",
)
def list_applicant_notifications(
    principal: Annotated[AuthenticatedPrincipal, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> list[NotificationResponse]:
    applicant_id = principal.applicant_id
    if not applicant_id:
        applicant_id = db.scalar(select(Applicant.id).where(Applicant.user_id == principal.user.id))

    if not applicant_id and not (principal.roles & {"super_admin", "operations_staff"}):
        raise AppError(
            code="APPLICANT_PROFILE_REQUIRED",
            message="An applicant profile is required to view notifications.",
            status_code=403,
        )

    if not applicant_id:
        return []

    service = NotificationService(db)
    return service.list_applicant_notifications(
        applicant_id=applicant_id,
        principal=principal,
        limit=limit,
        offset=offset,
    )


@applicant_notifications_router.patch(
    "/{notification_id}/read",
    response_model=NotificationResponse,
    summary="Mark a notification as read",
)
def mark_notification_read(
    notification_id: UUID,
    principal: Annotated[AuthenticatedPrincipal, Depends(get_current_user)],
    _: Annotated[AuthenticatedPrincipal, Depends(require_csrf)],
    db: Annotated[Session, Depends(get_db)],
) -> NotificationResponse:
    service = NotificationService(db)
    notification = service.mark_as_read(notification_id=notification_id, principal=principal)
    return NotificationResponse.model_validate(notification)
