from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models.enums import CaseClientStatus, CaseInternalStatus
from app.schemas.cases import (
    CaseAssignConsultantRequest,
    CaseClientDetailResponse,
    CaseCreateRequest,
    CaseInternalDetailResponse,
    CaseStatusUpdateRequest,
    InternalNoteCreateRequest,
    InternalNoteResponse,
    TaskCreateRequest,
    TaskResponse,
    TaskUpdateRequest,
)
from app.security.rbac import (
    AuthenticatedPrincipal,
    get_current_user,
    require_csrf,
    require_permission,
    require_staff_role,
)
from app.services.case_service import CaseService

applicant_cases_router = APIRouter(prefix="/applicant/cases", tags=["Applicant Cases"])
admin_cases_router = APIRouter(
    prefix="/admin",
    tags=["Admin Cases & Tasks"],
    dependencies=[Depends(require_staff_role)],
)


# ---------------------------------------------------------------------------
# Applicant Case Endpoints
# ---------------------------------------------------------------------------


@applicant_cases_router.get(
    "",
    response_model=list[CaseClientDetailResponse],
    summary="List applicant cases",
)
def list_applicant_cases(
    principal: Annotated[AuthenticatedPrincipal, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
) -> list[CaseClientDetailResponse]:
    return CaseService(db).list_cases_for_applicant(principal)


@applicant_cases_router.get(
    "/{case_id}",
    response_model=CaseClientDetailResponse,
    summary="Get applicant case details",
)
def get_applicant_case(
    case_id: UUID,
    principal: Annotated[AuthenticatedPrincipal, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
) -> CaseClientDetailResponse:
    return CaseService(db).get_case_for_applicant(case_id, principal)


# ---------------------------------------------------------------------------
# Admin Case Endpoints
# ---------------------------------------------------------------------------


@admin_cases_router.get(
    "/cases",
    response_model=list[CaseInternalDetailResponse],
    summary="List cases (admin)",
)
def list_admin_cases(
    principal: Annotated[AuthenticatedPrincipal, Depends(require_permission("case:read"))],
    db: Annotated[Session, Depends(get_db)],
    internal_status: Annotated[CaseInternalStatus | None, Query()] = None,
    client_visible_status: Annotated[CaseClientStatus | None, Query()] = None,
    search: Annotated[str | None, Query(max_length=160)] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> list[CaseInternalDetailResponse]:
    return CaseService(db).list_cases_for_admin(
        principal,
        internal_status=internal_status,
        client_visible_status=client_visible_status,
        search=search,
        limit=limit,
        offset=offset,
    )


@admin_cases_router.post(
    "/cases",
    response_model=CaseInternalDetailResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create case directly (admin)",
)
def create_case(
    payload: CaseCreateRequest,
    principal: Annotated[AuthenticatedPrincipal, Depends(require_permission("case:create"))],
    _: Annotated[AuthenticatedPrincipal, Depends(require_csrf)],
    db: Annotated[Session, Depends(get_db)],
) -> CaseInternalDetailResponse:
    return CaseService(db).create_case(payload, principal)


@admin_cases_router.get(
    "/cases/{case_id}",
    response_model=CaseInternalDetailResponse,
    summary="Get case internal details (admin)",
)
def get_admin_case(
    case_id: UUID,
    principal: Annotated[AuthenticatedPrincipal, Depends(require_permission("case:read"))],
    db: Annotated[Session, Depends(get_db)],
) -> CaseInternalDetailResponse:
    return CaseService(db).get_case_for_admin(case_id, principal)


@admin_cases_router.patch(
    "/cases/{case_id}/status",
    response_model=CaseInternalDetailResponse,
    summary="Update case status (admin)",
)
def update_case_status(
    case_id: UUID,
    payload: CaseStatusUpdateRequest,
    principal: Annotated[AuthenticatedPrincipal, Depends(require_permission("case:manage"))],
    _: Annotated[AuthenticatedPrincipal, Depends(require_csrf)],
    db: Annotated[Session, Depends(get_db)],
) -> CaseInternalDetailResponse:
    return CaseService(db).update_case_status(case_id, payload, principal)


@admin_cases_router.post(
    "/cases/{case_id}/assign",
    response_model=CaseInternalDetailResponse,
    summary="Assign consultant to case (admin)",
)
def assign_consultant(
    case_id: UUID,
    payload: CaseAssignConsultantRequest,
    principal: Annotated[
        AuthenticatedPrincipal,
        Depends(require_permission("case:manage", "applicant:assign", mode="any")),
    ],
    _: Annotated[AuthenticatedPrincipal, Depends(require_csrf)],
    db: Annotated[Session, Depends(get_db)],
) -> CaseInternalDetailResponse:
    return CaseService(db).assign_consultant(case_id, payload, principal)


# ---------------------------------------------------------------------------
# Internal Notes Endpoints
# ---------------------------------------------------------------------------


@admin_cases_router.get(
    "/cases/{case_id}/notes",
    response_model=list[InternalNoteResponse],
    summary="List internal notes for case",
)
def list_internal_notes(
    case_id: UUID,
    principal: Annotated[AuthenticatedPrincipal, Depends(require_permission("internal_note:read"))],
    db: Annotated[Session, Depends(get_db)],
) -> list[InternalNoteResponse]:
    return CaseService(db).list_internal_notes(case_id, principal)


@admin_cases_router.post(
    "/cases/{case_id}/notes",
    response_model=InternalNoteResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create internal note for case",
)
def create_internal_note(
    case_id: UUID,
    payload: InternalNoteCreateRequest,
    principal: Annotated[
        AuthenticatedPrincipal, Depends(require_permission("internal_note:manage"))
    ],
    _: Annotated[AuthenticatedPrincipal, Depends(require_csrf)],
    db: Annotated[Session, Depends(get_db)],
) -> InternalNoteResponse:
    return CaseService(db).create_internal_note(case_id, payload, principal)


# ---------------------------------------------------------------------------
# Tasks Endpoints
# ---------------------------------------------------------------------------


@admin_cases_router.get(
    "/cases/{case_id}/tasks",
    response_model=list[TaskResponse],
    summary="List tasks for case",
)
def list_case_tasks(
    case_id: UUID,
    principal: Annotated[AuthenticatedPrincipal, Depends(require_permission("task:read"))],
    db: Annotated[Session, Depends(get_db)],
) -> list[TaskResponse]:
    return CaseService(db).list_tasks(case_id, principal)


@admin_cases_router.post(
    "/cases/{case_id}/tasks",
    response_model=TaskResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create task for case",
)
def create_case_task(
    case_id: UUID,
    payload: TaskCreateRequest,
    principal: Annotated[AuthenticatedPrincipal, Depends(require_permission("task:manage"))],
    _: Annotated[AuthenticatedPrincipal, Depends(require_csrf)],
    db: Annotated[Session, Depends(get_db)],
) -> TaskResponse:
    payload.case_id = case_id
    return CaseService(db).create_task(payload, principal)


@admin_cases_router.patch(
    "/tasks/{task_id}",
    response_model=TaskResponse,
    summary="Update task",
)
def update_task(
    task_id: UUID,
    payload: TaskUpdateRequest,
    principal: Annotated[AuthenticatedPrincipal, Depends(require_permission("task:manage"))],
    _: Annotated[AuthenticatedPrincipal, Depends(require_csrf)],
    db: Annotated[Session, Depends(get_db)],
) -> TaskResponse:
    return CaseService(db).update_task(task_id, payload, principal)
