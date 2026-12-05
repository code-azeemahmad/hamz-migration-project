"""Client-staff messaging routes (WP16). Authorisation lives in MessageService."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.schemas.messages import (
    MessageCreateRequest,
    MessageReadResponse,
    MessageResponse,
    MessageThreadSummary,
    MessageUnreadCountResponse,
)
from app.security.rate_limit import RateLimiter
from app.security.rbac import (
    AuthenticatedPrincipal,
    require_csrf,
    require_permission,
    require_staff_role,
)
from app.services.message_service import MessageService

applicant_messages_router = APIRouter(prefix="/applicant", tags=["Applicant Messages"])
admin_messages_router = APIRouter(
    prefix="/admin",
    tags=["Admin Messages"],
    dependencies=[Depends(require_staff_role)],
)

ReadPrincipal = Annotated[AuthenticatedPrincipal, Depends(require_permission("message:read"))]
SendPrincipal = Annotated[AuthenticatedPrincipal, Depends(require_permission("message:send"))]
Csrf = Annotated[AuthenticatedPrincipal, Depends(require_csrf)]
Db = Annotated[Session, Depends(get_db)]


# ---------------------------------------------------------------------------
# Applicant
# ---------------------------------------------------------------------------
@applicant_messages_router.get("/messages/unread-count", response_model=MessageUnreadCountResponse)
def applicant_unread_count(principal: ReadPrincipal, db: Db) -> MessageUnreadCountResponse:
    return MessageUnreadCountResponse(
        unread_count=MessageService(db).unread_count_for_applicant(principal)
    )


@applicant_messages_router.get("/cases/{case_id}/messages", response_model=list[MessageResponse])
def applicant_list_messages(
    case_id: UUID, principal: ReadPrincipal, db: Db
) -> list[MessageResponse]:
    return MessageService(db).list_for_applicant(case_id, principal)


@applicant_messages_router.post(
    "/cases/{case_id}/messages",
    response_model=MessageResponse,
    status_code=status.HTTP_201_CREATED,
)
def applicant_send_message(
    case_id: UUID, payload: MessageCreateRequest, principal: SendPrincipal, _: Csrf, db: Db
) -> MessageResponse:
    RateLimiter(db).hit(("message_send:user", str(principal.user.id)))
    return MessageService(db).send_from_applicant(case_id, payload.body, principal)


@applicant_messages_router.post(
    "/cases/{case_id}/messages/read", response_model=MessageReadResponse
)
def applicant_mark_read(
    case_id: UUID, principal: ReadPrincipal, _: Csrf, db: Db
) -> MessageReadResponse:
    return MessageReadResponse(
        marked_read=MessageService(db).mark_read_by_applicant(case_id, principal)
    )


# ---------------------------------------------------------------------------
# Staff
# ---------------------------------------------------------------------------
@admin_messages_router.get("/messages/threads", response_model=list[MessageThreadSummary])
def staff_list_threads(
    principal: ReadPrincipal,
    db: Db,
    unread_only: bool = Query(default=False),
    limit: int = Query(default=50, ge=1, le=200),
) -> list[MessageThreadSummary]:
    return MessageService(db).list_threads_for_staff(
        principal, unread_only=unread_only, limit=limit
    )


@admin_messages_router.get("/cases/{case_id}/messages", response_model=list[MessageResponse])
def staff_list_messages(case_id: UUID, principal: ReadPrincipal, db: Db) -> list[MessageResponse]:
    return MessageService(db).list_for_staff(case_id, principal)


@admin_messages_router.post(
    "/cases/{case_id}/messages",
    response_model=MessageResponse,
    status_code=status.HTTP_201_CREATED,
)
def staff_send_message(
    case_id: UUID, payload: MessageCreateRequest, principal: SendPrincipal, _: Csrf, db: Db
) -> MessageResponse:
    RateLimiter(db).hit(("message_send:user", str(principal.user.id)))
    return MessageService(db).send_from_staff(case_id, payload.body, principal)


@admin_messages_router.post("/cases/{case_id}/messages/read", response_model=MessageReadResponse)
def staff_mark_read(
    case_id: UUID, principal: ReadPrincipal, _: Csrf, db: Db
) -> MessageReadResponse:
    return MessageReadResponse(
        marked_read=MessageService(db).mark_read_by_staff(case_id, principal)
    )
