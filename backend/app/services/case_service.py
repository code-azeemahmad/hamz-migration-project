from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.exceptions import AppError
from app.models.cases import Case, Task
from app.models.enums import CaseClientStatus, CaseInternalStatus, UserStatus
from app.models.identity import Role, User, UserRole
from app.models.intake import Applicant
from app.repositories.case_repo import CaseRepository
from app.repositories.enquiry_repo import EnquiryRepository
from app.schemas.cases import (
    CaseAssignConsultantRequest,
    CaseClientDetailResponse,
    CaseClientEventResponse,
    CaseCreateRequest,
    CaseEventResponse,
    CaseInternalDetailResponse,
    CaseStatusUpdateRequest,
    InternalNoteCreateRequest,
    InternalNoteResponse,
    TaskCreateRequest,
    TaskResponse,
    TaskUpdateRequest,
)
from app.schemas.intake import EnquiryConvertRequest
from app.security.audit import AuditService
from app.security.rbac import AuthenticatedPrincipal, assert_applicant_access


class CaseService:
    """Business logic for Case Management, Case Events, Internal Notes, and Case Tasks."""

    def __init__(
        self,
        db: Session,
        repo: CaseRepository | None = None,
        enquiry_repo: EnquiryRepository | None = None,
    ) -> None:
        self._db = db
        self._repo = repo or CaseRepository(db)
        self._enquiry_repo = enquiry_repo or EnquiryRepository(db)
        self._audit = AuditService(db)

    @staticmethod
    def _assert_consultant_case_scope(case: Case, principal: AuthenticatedPrincipal) -> None:
        """Consultants (without super_admin) may only act on cases assigned to them (SEC-11)."""
        if (
            "consultant" in principal.roles
            and "super_admin" not in principal.roles
            and case.assigned_consultant_id != principal.user.id
        ):
            raise AppError(
                code="FORBIDDEN",
                message="You are not assigned to this case.",
                status_code=403,
            )

    def _validate_consultant(self, user_id: UUID) -> User:
        """Validate that user exists, is active, and has consultant or super_admin role."""
        user = self._db.get(User, user_id)
        if not user or user.status != UserStatus.ACTIVE:
            raise AppError(
                code="INVALID_CONSULTANT",
                message="Assigned consultant not found or inactive.",
                status_code=400,
            )
        roles = set(
            self._db.scalars(
                select(Role.code)
                .join(UserRole, UserRole.role_id == Role.id)
                .where(UserRole.user_id == user_id)
            ).all()
        )
        if not ({"consultant", "super_admin"} & roles):
            raise AppError(
                code="INVALID_CONSULTANT",
                message="Assigned user does not hold a consultant role.",
                status_code=400,
            )
        return user

    def _enrich_internal_detail(self, case: Case) -> CaseInternalDetailResponse:
        applicant = self._db.get(Applicant, case.applicant_id)
        consultant = (
            self._db.get(User, case.assigned_consultant_id) if case.assigned_consultant_id else None
        )
        events = self._repo.list_case_events(case.id, client_visible_only=False)

        return CaseInternalDetailResponse(
            id=case.id,
            case_reference=case.case_reference,
            applicant_id=case.applicant_id,
            applicant_name=applicant.full_name if applicant else None,
            applicant_email=applicant.email_normalized if applicant else None,
            source_enquiry_id=case.source_enquiry_id,
            assigned_consultant_id=case.assigned_consultant_id,
            consultant_name=consultant.full_name if consultant else None,
            visa_subclass_code=case.visa_subclass_code,
            title=case.title,
            internal_status=case.internal_status,
            client_visible_status=case.client_visible_status,
            legal_hold=case.legal_hold,
            closed_at=case.closed_at,
            created_at=case.created_at,
            updated_at=case.updated_at,
            events=[CaseEventResponse.model_validate(ev) for ev in events],
        )

    def create_case(
        self,
        payload: CaseCreateRequest,
        principal: AuthenticatedPrincipal,
    ) -> CaseInternalDetailResponse:
        applicant = self._db.get(Applicant, payload.applicant_id)
        if not applicant:
            raise AppError(
                code="APPLICANT_NOT_FOUND",
                message="Applicant not found.",
                status_code=404,
            )

        if payload.assigned_consultant_id is not None:
            self._validate_consultant(payload.assigned_consultant_id)

        try:
            case = self._repo.create_case(
                applicant_id=payload.applicant_id,
                visa_subclass_code=payload.visa_subclass_code.strip(),
                title=payload.title.strip(),
                source_enquiry_id=payload.source_enquiry_id,
                assigned_consultant_id=payload.assigned_consultant_id,
                internal_status=payload.initial_internal_status,
                client_visible_status=payload.initial_client_status,
                actor_user_id=principal.user.id,
                commit=False,
            )

            assigned_id = str(case.assigned_consultant_id) if case.assigned_consultant_id else None
            self._audit.record(
                action="CASE_CREATED",
                resource_type="CASE",
                resource_id=case.id,
                outcome="SUCCESS",
                actor_user_id=principal.user.id,
                actor_role=",".join(sorted(principal.roles)) or None,
                correlation_id=principal.correlation_id,
                ip_hash=principal.ip_hash,
                metadata={
                    "case_reference": case.case_reference,
                    "visa_subclass_code": case.visa_subclass_code,
                    "applicant_id": str(case.applicant_id),
                    "assigned_consultant_id": assigned_id,
                },
                commit=False,
            )
            self._db.commit()
            self._db.refresh(case)
            return self._enrich_internal_detail(case)
        except Exception:
            self._db.rollback()
            raise

    def convert_enquiry_to_case(
        self,
        enquiry_id: UUID,
        payload: EnquiryConvertRequest,
        principal: AuthenticatedPrincipal,
    ) -> CaseInternalDetailResponse:
        enquiry = self._enquiry_repo.get_by_id(enquiry_id)
        if not enquiry:
            raise AppError(code="ENQUIRY_NOT_FOUND", message="Enquiry not found.", status_code=404)
        if enquiry.converted_at is not None:
            raise AppError(
                code="ALREADY_CONVERTED",
                message="Enquiry has already been converted to a case.",
                status_code=409,
            )

        if payload.assigned_consultant_id is not None:
            self._validate_consultant(payload.assigned_consultant_id)

        try:
            applicant = self._enquiry_repo.get_or_create_applicant(
                full_name=enquiry.full_name,
                email_normalized=enquiry.email_normalized,
                phone=enquiry.phone,
                preferred_contact_method=enquiry.preferred_contact_method,
            )

            case = self._repo.create_case(
                applicant_id=applicant.id,
                visa_subclass_code=payload.visa_subclass_code.strip(),
                title=payload.title.strip(),
                source_enquiry_id=enquiry.id,
                assigned_consultant_id=payload.assigned_consultant_id,
                actor_user_id=principal.user.id,
                commit=False,
            )

            self._enquiry_repo.mark_converted(
                enquiry,
                converted_by=principal.user.id,
                applicant_id=applicant.id,
                commit=False,
            )

            if payload.initial_notes:
                self._repo.create_internal_note(
                    case_id=case.id,
                    applicant_id=applicant.id,
                    author_user_id=principal.user.id,
                    body=payload.initial_notes.strip(),
                    is_pinned=True,
                    commit=False,
                )

            self._audit.record(
                action="ENQUIRY_CONVERTED",
                resource_type="ENQUIRY",
                resource_id=enquiry.id,
                outcome="SUCCESS",
                actor_user_id=principal.user.id,
                actor_role=",".join(sorted(principal.roles)) or None,
                correlation_id=principal.correlation_id,
                ip_hash=principal.ip_hash,
                metadata={
                    "case_id": str(case.id),
                    "case_reference": case.case_reference,
                    "applicant_id": str(applicant.id),
                },
                commit=False,
            )

            self._db.commit()
            self._db.refresh(case)
            return self._enrich_internal_detail(case)
        except Exception:
            self._db.rollback()
            raise

    def get_case_for_admin(
        self,
        case_id: UUID,
        principal: AuthenticatedPrincipal,
    ) -> CaseInternalDetailResponse:
        case = self._repo.get_by_id(case_id)
        if not case:
            raise AppError(code="CASE_NOT_FOUND", message="Case not found.", status_code=404)

        if (
            "consultant" in principal.roles
            and "super_admin" not in principal.roles
            and case.assigned_consultant_id != principal.user.id
        ):
            raise AppError(
                code="FORBIDDEN",
                message="You are not assigned to this case.",
                status_code=403,
            )

        return self._enrich_internal_detail(case)

    def list_cases_for_admin(
        self,
        principal: AuthenticatedPrincipal,
        *,
        internal_status: CaseInternalStatus | None = None,
        client_visible_status: CaseClientStatus | None = None,
        search: str | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> list[CaseInternalDetailResponse]:
        consultant_id = None
        if "consultant" in principal.roles and "super_admin" not in principal.roles:
            consultant_id = principal.user.id

        cases = self._repo.list_cases(
            consultant_id=consultant_id,
            internal_status=internal_status,
            client_visible_status=client_visible_status,
            search=search,
            limit=limit,
            offset=offset,
        )
        return [self._enrich_internal_detail(c) for c in cases]

    def get_case_for_applicant(
        self,
        case_id: UUID,
        principal: AuthenticatedPrincipal,
    ) -> CaseClientDetailResponse:
        case = self._repo.get_by_id(case_id)
        if not case:
            raise AppError(code="CASE_NOT_FOUND", message="Case not found.", status_code=404)

        assert_applicant_access(
            self._db,
            principal,
            case.applicant_id,
            assigned_consultant_id=case.assigned_consultant_id,
        )

        events = self._repo.list_case_events(case.id, client_visible_only=True)
        return CaseClientDetailResponse(
            id=case.id,
            case_reference=case.case_reference,
            visa_subclass_code=case.visa_subclass_code,
            title=case.title,
            client_visible_status=case.client_visible_status,
            created_at=case.created_at,
            updated_at=case.updated_at,
            events=[CaseClientEventResponse.from_event(ev) for ev in events],
        )

    def list_cases_for_applicant(
        self,
        principal: AuthenticatedPrincipal,
    ) -> list[CaseClientDetailResponse]:
        if principal.applicant_id is None:
            return []

        cases = self._repo.list_cases(
            applicant_id=principal.applicant_id,
            limit=100,
            offset=0,
        )

        results = []
        for case in cases:
            events = self._repo.list_case_events(case.id, client_visible_only=True)
            results.append(
                CaseClientDetailResponse(
                    id=case.id,
                    case_reference=case.case_reference,
                    visa_subclass_code=case.visa_subclass_code,
                    title=case.title,
                    client_visible_status=case.client_visible_status,
                    created_at=case.created_at,
                    updated_at=case.updated_at,
                    events=[CaseClientEventResponse.from_event(ev) for ev in events],
                )
            )
        return results

    def update_case_status(
        self,
        case_id: UUID,
        payload: CaseStatusUpdateRequest,
        principal: AuthenticatedPrincipal,
    ) -> CaseInternalDetailResponse:
        case = self._repo.get_by_id(case_id)
        if not case:
            raise AppError(code="CASE_NOT_FOUND", message="Case not found.", status_code=404)

        if (
            "consultant" in principal.roles
            and "super_admin" not in principal.roles
            and case.assigned_consultant_id != principal.user.id
        ):
            raise AppError(
                code="FORBIDDEN",
                message="You are not assigned to this case.",
                status_code=403,
            )

        if (
            payload.client_visible_status is not None
            and payload.client_visible_status != case.client_visible_status
            and "case:publish_client_status" not in principal.permissions
        ):
            raise AppError(
                code="FORBIDDEN",
                message="You do not have permission to publish client status.",
                status_code=403,
            )

        try:
            updated = self._repo.update_status(
                case,
                internal_status=payload.internal_status,
                client_visible_status=payload.client_visible_status,
                actor_user_id=principal.user.id,
                summary=payload.summary.strip(),
                is_client_visible=payload.is_client_visible,
                commit=False,
            )

            self._audit.record(
                action="CASE_STATUS_CHANGED",
                resource_type="CASE",
                resource_id=case.id,
                outcome="SUCCESS",
                actor_user_id=principal.user.id,
                actor_role=",".join(sorted(principal.roles)) or None,
                correlation_id=principal.correlation_id,
                ip_hash=principal.ip_hash,
                metadata={
                    "internal_status": updated.internal_status.value,
                    "client_visible_status": updated.client_visible_status.value,
                    "is_client_visible": payload.is_client_visible,
                    "summary": payload.summary,
                },
                commit=False,
            )
            self._db.commit()
            self._db.refresh(updated)
            return self._enrich_internal_detail(updated)
        except Exception:
            self._db.rollback()
            raise

    def assign_consultant(
        self,
        case_id: UUID,
        payload: CaseAssignConsultantRequest,
        principal: AuthenticatedPrincipal,
    ) -> CaseInternalDetailResponse:
        case = self._repo.get_by_id(case_id)
        if not case:
            raise AppError(code="CASE_NOT_FOUND", message="Case not found.", status_code=404)

        consultant_name = None
        if payload.consultant_id is not None:
            consultant = self._validate_consultant(payload.consultant_id)
            consultant_name = consultant.full_name

        try:
            updated = self._repo.assign_consultant(
                case,
                consultant_id=payload.consultant_id,
                actor_user_id=principal.user.id,
                consultant_name=consultant_name,
                commit=False,
            )

            assigned_id = str(payload.consultant_id) if payload.consultant_id else None
            self._audit.record(
                action="CASE_ASSIGNED",
                resource_type="CASE",
                resource_id=case.id,
                outcome="SUCCESS",
                actor_user_id=principal.user.id,
                actor_role=",".join(sorted(principal.roles)) or None,
                correlation_id=principal.correlation_id,
                ip_hash=principal.ip_hash,
                metadata={
                    "assigned_consultant_id": assigned_id,
                    "consultant_name": consultant_name,
                },
                commit=False,
            )
            self._db.commit()
            self._db.refresh(updated)
            return self._enrich_internal_detail(updated)
        except Exception:
            self._db.rollback()
            raise

    # Internal Notes
    def create_internal_note(
        self,
        case_id: UUID,
        payload: InternalNoteCreateRequest,
        principal: AuthenticatedPrincipal,
    ) -> InternalNoteResponse:
        case = self._repo.get_by_id(case_id)
        if not case:
            raise AppError(code="CASE_NOT_FOUND", message="Case not found.", status_code=404)

        if (
            "consultant" in principal.roles
            and "super_admin" not in principal.roles
            and case.assigned_consultant_id != principal.user.id
        ):
            raise AppError(
                code="FORBIDDEN",
                message="You are not assigned to this case.",
                status_code=403,
            )

        try:
            note = self._repo.create_internal_note(
                case_id=case.id,
                applicant_id=case.applicant_id,
                author_user_id=principal.user.id,
                body=payload.body.strip(),
                is_pinned=payload.is_pinned,
                commit=False,
            )

            self._audit.record(
                action="INTERNAL_NOTE_CREATED",
                resource_type="INTERNAL_NOTE",
                resource_id=note.id,
                outcome="SUCCESS",
                actor_user_id=principal.user.id,
                actor_role=",".join(sorted(principal.roles)) or None,
                correlation_id=principal.correlation_id,
                ip_hash=principal.ip_hash,
                metadata={"case_id": str(case.id), "is_pinned": note.is_pinned},
                commit=False,
            )
            self._db.commit()
            self._db.refresh(note)

            return InternalNoteResponse(
                id=note.id,
                case_id=note.case_id,
                applicant_id=note.applicant_id,
                author_user_id=note.author_user_id,
                author_name=principal.user.full_name,
                body=note.body,
                is_pinned=note.is_pinned,
                created_at=note.created_at,
                updated_at=note.updated_at,
            )
        except Exception:
            self._db.rollback()
            raise

    def list_internal_notes(
        self,
        case_id: UUID,
        principal: AuthenticatedPrincipal,
    ) -> list[InternalNoteResponse]:
        case = self._repo.get_by_id(case_id)
        if not case:
            raise AppError(code="CASE_NOT_FOUND", message="Case not found.", status_code=404)

        if (
            "consultant" in principal.roles
            and "super_admin" not in principal.roles
            and case.assigned_consultant_id != principal.user.id
        ):
            raise AppError(
                code="FORBIDDEN",
                message="You are not assigned to this case.",
                status_code=403,
            )

        notes = self._repo.list_internal_notes(case_id=case_id)
        results = []
        for n in notes:
            author = self._db.get(User, n.author_user_id)
            results.append(
                InternalNoteResponse(
                    id=n.id,
                    case_id=n.case_id,
                    applicant_id=n.applicant_id,
                    author_user_id=n.author_user_id,
                    author_name=author.full_name if author else None,
                    body=n.body,
                    is_pinned=n.is_pinned,
                    created_at=n.created_at,
                    updated_at=n.updated_at,
                )
            )
        return results

    # Tasks
    def create_task(
        self,
        payload: TaskCreateRequest,
        principal: AuthenticatedPrincipal,
    ) -> TaskResponse:
        applicant_id = payload.applicant_id
        if payload.case_id is not None:
            case = self._repo.get_by_id(payload.case_id)
            if not case:
                raise AppError(code="CASE_NOT_FOUND", message="Case not found.", status_code=404)
            self._assert_consultant_case_scope(case, principal)
            if applicant_id is not None and applicant_id != case.applicant_id:
                raise AppError(
                    code="APPLICANT_CASE_MISMATCH",
                    message="Task applicant does not match the case applicant.",
                    status_code=400,
                )
            applicant_id = case.applicant_id

        if payload.assigned_to_user_id is not None:
            assigned_user = self._db.get(User, payload.assigned_to_user_id)
            if not assigned_user or assigned_user.status != UserStatus.ACTIVE:
                raise AppError(
                    code="USER_NOT_FOUND",
                    message="Assigned user not found or inactive.",
                    status_code=400,
                )

        try:
            task = self._repo.create_task(
                case_id=payload.case_id,
                applicant_id=applicant_id,
                created_by_user_id=principal.user.id,
                assigned_to_user_id=payload.assigned_to_user_id,
                title=payload.title.strip(),
                description=payload.description.strip() if payload.description else None,
                priority=payload.priority,
                due_at=payload.due_at,
                commit=False,
            )

            meta_case = str(payload.case_id) if payload.case_id else None
            self._audit.record(
                action="TASK_CREATED",
                resource_type="TASK",
                resource_id=task.id,
                outcome="SUCCESS",
                actor_user_id=principal.user.id,
                actor_role=",".join(sorted(principal.roles)) or None,
                correlation_id=principal.correlation_id,
                ip_hash=principal.ip_hash,
                metadata={"case_id": meta_case, "title": task.title},
                commit=False,
            )
            self._db.commit()
            self._db.refresh(task)
            return TaskResponse.model_validate(task)
        except Exception:
            self._db.rollback()
            raise

    def update_task(
        self,
        task_id: UUID,
        payload: TaskUpdateRequest,
        principal: AuthenticatedPrincipal,
    ) -> TaskResponse:
        task = self._repo.get_task_by_id(task_id)
        if not task:
            raise AppError(code="TASK_NOT_FOUND", message="Task not found.", status_code=404)
        self._assert_task_scope(task, principal)

        if payload.assigned_to_user_id is not None:
            assigned_user = self._db.get(User, payload.assigned_to_user_id)
            if not assigned_user or assigned_user.status != UserStatus.ACTIVE:
                raise AppError(
                    code="USER_NOT_FOUND",
                    message="Assigned user not found or inactive.",
                    status_code=400,
                )

        try:
            updated = self._repo.update_task(
                task,
                title=payload.title.strip() if payload.title else None,
                description=payload.description.strip() if payload.description else None,
                status=payload.status,
                priority=payload.priority,
                assigned_to_user_id=payload.assigned_to_user_id,
                due_at=payload.due_at,
                commit=False,
            )

            self._audit.record(
                action="TASK_UPDATED",
                resource_type="TASK",
                resource_id=task.id,
                outcome="SUCCESS",
                actor_user_id=principal.user.id,
                actor_role=",".join(sorted(principal.roles)) or None,
                correlation_id=principal.correlation_id,
                ip_hash=principal.ip_hash,
                metadata={"status": updated.status.value, "priority": updated.priority.value},
                commit=False,
            )
            self._db.commit()
            self._db.refresh(updated)
            return TaskResponse.model_validate(updated)
        except Exception:
            self._db.rollback()
            raise

    def list_tasks(
        self,
        case_id: UUID | None,
        principal: AuthenticatedPrincipal,
    ) -> list[TaskResponse]:
        if case_id is not None:
            case = self._repo.get_by_id(case_id)
            if not case:
                raise AppError(code="CASE_NOT_FOUND", message="Case not found.", status_code=404)
            self._assert_consultant_case_scope(case, principal)

        tasks = self._repo.list_tasks(case_id=case_id)
        if (
            case_id is None
            and "consultant" in principal.roles
            and ("super_admin" not in principal.roles)
        ):
            tasks = [t for t in tasks if self._task_in_consultant_scope(t, principal)]
        return [TaskResponse.model_validate(t) for t in tasks]

    # Task scope helpers (SEC-11 / HM-035)
    def _task_in_consultant_scope(self, task: Task, principal: AuthenticatedPrincipal) -> bool:
        if task.case_id is not None:
            case = self._repo.get_by_id(task.case_id)
            return case is not None and case.assigned_consultant_id == principal.user.id
        return principal.user.id in {task.assigned_to_user_id, task.created_by_user_id}

    def _assert_task_scope(self, task: Task, principal: AuthenticatedPrincipal) -> None:
        if "consultant" not in principal.roles or "super_admin" in principal.roles:
            return
        if not self._task_in_consultant_scope(task, principal):
            raise AppError(
                code="FORBIDDEN",
                message="You are not assigned to this task's case.",
                status_code=403,
            )
