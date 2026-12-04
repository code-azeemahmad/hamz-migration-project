from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.exceptions import AppError
from app.db.locking import acquire_advisory_xact_lock, get_case_sequence_lock_key
from app.models.cases import Case, CaseEvent, InternalNote, Task
from app.models.enums import CaseClientStatus, CaseInternalStatus, TaskPriority, TaskStatus


class CaseRepository:
    """Data-access operations for Cases, Case Events, Internal Notes, and Tasks."""

    def __init__(self, db: Session) -> None:
        self._db = db

    def generate_case_reference(self) -> str:
        """Generate human-readable sequence reference in the format HM-YYYY-XXXX.

        Acquires an exclusive PostgreSQL transaction-level advisory lock on the
        annual sequence key so concurrent callers are serialized while computing
        and allocating the next sequence reference.
        """
        current_year = datetime.now(UTC).year
        prefix = f"HM-{current_year}-"

        lock_key = get_case_sequence_lock_key(current_year)
        acquire_advisory_xact_lock(self._db, lock_key)

        latest_ref = self._db.scalar(
            select(Case.case_reference)
            .where(Case.case_reference.op("~")(f"^{prefix}[0-9]+$"))
            .order_by(Case.case_reference.desc())
            .limit(1)
        )

        next_seq = 1
        if latest_ref and latest_ref.startswith(prefix):
            try:
                seq_str = latest_ref[len(prefix) :]
                next_seq = int(seq_str) + 1
            except ValueError:
                next_seq = 1

        candidate = f"{prefix}{next_seq:04d}"
        while self.get_by_reference(candidate) is not None:
            next_seq += 1
            candidate = f"{prefix}{next_seq:04d}"

        return candidate

    def get_by_id(self, case_id: UUID) -> Case | None:
        return self._db.get(Case, case_id)

    def get_by_reference(self, case_reference: str) -> Case | None:
        return self._db.scalar(select(Case).where(Case.case_reference == case_reference))

    def create_case(
        self,
        *,
        applicant_id: UUID,
        visa_subclass_code: str,
        title: str,
        source_enquiry_id: UUID | None = None,
        assigned_consultant_id: UUID | None = None,
        internal_status: CaseInternalStatus = CaseInternalStatus.ENQUIRY_RECEIVED,
        client_visible_status: CaseClientStatus = CaseClientStatus.RECEIVED,
        actor_user_id: UUID | None = None,
        commit: bool = True,
    ) -> Case:
        ref = self.generate_case_reference()
        case = Case(
            case_reference=ref,
            applicant_id=applicant_id,
            source_enquiry_id=source_enquiry_id,
            assigned_consultant_id=assigned_consultant_id,
            visa_subclass_code=visa_subclass_code,
            title=title,
            internal_status=internal_status,
            client_visible_status=client_visible_status,
        )
        self._db.add(case)
        try:
            self._db.flush()
        except IntegrityError as exc:
            self._db.rollback()
            raise AppError(
                code="CASE_REFERENCE_COLLISION",
                message=f"Collision allocating case reference {ref}; please retry.",
                status_code=409,
            ) from exc

        # Record creation event
        event = CaseEvent(
            case_id=case.id,
            actor_user_id=actor_user_id,
            event_type="CASE_CREATED",
            to_status=client_visible_status.value,
            is_client_visible=True,
            summary=f"Case {ref} created for visa subclass {visa_subclass_code}.",
        )
        self._db.add(event)
        if commit:
            self._db.commit()
            self._db.refresh(case)
        else:
            self._db.flush()
        return case

    def list_cases(
        self,
        *,
        applicant_id: UUID | None = None,
        consultant_id: UUID | None = None,
        internal_status: CaseInternalStatus | None = None,
        client_visible_status: CaseClientStatus | None = None,
        search: str | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> list[Case]:
        query = select(Case).order_by(Case.created_at.desc())
        if applicant_id is not None:
            query = query.where(Case.applicant_id == applicant_id)
        if consultant_id is not None:
            query = query.where(Case.assigned_consultant_id == consultant_id)
        if internal_status is not None:
            query = query.where(Case.internal_status == internal_status)
        if client_visible_status is not None:
            query = query.where(Case.client_visible_status == client_visible_status)
        if search:
            pattern = f"%{search.strip().lower()}%"
            query = query.where(
                or_(
                    func.lower(Case.case_reference).like(pattern),
                    func.lower(Case.title).like(pattern),
                    func.lower(Case.visa_subclass_code).like(pattern),
                )
            )
        query = query.limit(limit).offset(offset)
        return list(self._db.scalars(query).all())

    def update_status(
        self,
        case: Case,
        *,
        internal_status: CaseInternalStatus | None = None,
        client_visible_status: CaseClientStatus | None = None,
        actor_user_id: UUID | None = None,
        summary: str,
        is_client_visible: bool = False,
        commit: bool = True,
    ) -> Case:
        from_internal = case.internal_status.value
        from_client = case.client_visible_status.value
        to_status_val = ""

        if internal_status is not None:
            case.internal_status = internal_status
            to_status_val = internal_status.value

        if client_visible_status is not None:
            case.client_visible_status = client_visible_status
            to_status_val = client_visible_status.value

        case.updated_at = datetime.now(UTC)

        # Client-visible events must only ever carry client-facing statuses, never
        # internal workflow states (WP15: internal/applicant separation).
        if is_client_visible:
            event_from = from_client
            event_to = case.client_visible_status.value
        else:
            event_from = from_internal
            event_to = to_status_val

        event = CaseEvent(
            case_id=case.id,
            actor_user_id=actor_user_id,
            event_type="STATUS_CHANGED",
            from_status=event_from,
            to_status=event_to,
            is_client_visible=is_client_visible,
            summary=summary,
        )
        self._db.add(event)
        if commit:
            self._db.commit()
            self._db.refresh(case)
        else:
            self._db.flush()
        return case

    def assign_consultant(
        self,
        case: Case,
        *,
        consultant_id: UUID | None,
        actor_user_id: UUID | None = None,
        consultant_name: str | None = None,
        commit: bool = True,
    ) -> Case:
        case.assigned_consultant_id = consultant_id
        case.updated_at = datetime.now(UTC)

        event_summary = (
            f"Case assigned to {consultant_name}."
            if consultant_name
            else "Case assignment updated."
        )
        if consultant_id is None:
            event_summary = "Consultant unassigned from case."

        event = CaseEvent(
            case_id=case.id,
            actor_user_id=actor_user_id,
            event_type="CONSULTANT_ASSIGNED",
            is_client_visible=False,
            summary=event_summary,
        )
        self._db.add(event)
        if commit:
            self._db.commit()
            self._db.refresh(case)
        else:
            self._db.flush()
        return case

    def list_case_events(
        self,
        case_id: UUID,
        *,
        client_visible_only: bool = False,
    ) -> list[CaseEvent]:
        query = (
            select(CaseEvent)
            .where(CaseEvent.case_id == case_id)
            .order_by(CaseEvent.created_at.asc())
        )
        if client_visible_only:
            query = query.where(CaseEvent.is_client_visible.is_(True))
        return list(self._db.scalars(query).all())

    # Internal Notes
    def create_internal_note(
        self,
        *,
        case_id: UUID | None,
        applicant_id: UUID,
        author_user_id: UUID,
        body: str,
        is_pinned: bool = False,
        commit: bool = True,
    ) -> InternalNote:
        note = InternalNote(
            case_id=case_id,
            applicant_id=applicant_id,
            author_user_id=author_user_id,
            body=body,
            is_pinned=is_pinned,
        )
        self._db.add(note)
        if commit:
            self._db.commit()
            self._db.refresh(note)
        else:
            self._db.flush()
        return note

    def list_internal_notes(
        self,
        *,
        case_id: UUID | None = None,
        applicant_id: UUID | None = None,
    ) -> list[InternalNote]:
        query = select(InternalNote).order_by(
            InternalNote.is_pinned.desc(), InternalNote.created_at.desc()
        )
        if case_id is not None:
            query = query.where(InternalNote.case_id == case_id)
        if applicant_id is not None:
            query = query.where(InternalNote.applicant_id == applicant_id)
        return list(self._db.scalars(query).all())

    # Tasks
    def create_task(
        self,
        *,
        case_id: UUID | None,
        applicant_id: UUID | None,
        created_by_user_id: UUID,
        assigned_to_user_id: UUID | None,
        title: str,
        description: str | None,
        priority: TaskPriority = TaskPriority.MEDIUM,
        due_at: datetime | None = None,
        commit: bool = True,
    ) -> Task:
        task = Task(
            case_id=case_id,
            applicant_id=applicant_id,
            created_by_user_id=created_by_user_id,
            assigned_to_user_id=assigned_to_user_id,
            title=title,
            description=description,
            status=TaskStatus.OPEN,
            priority=priority,
            due_at=due_at,
        )
        self._db.add(task)
        if commit:
            self._db.commit()
            self._db.refresh(task)
        else:
            self._db.flush()
        return task

    def get_task_by_id(self, task_id: UUID) -> Task | None:
        return self._db.get(Task, task_id)

    def update_task(
        self,
        task: Task,
        *,
        title: str | None = None,
        description: str | None = None,
        status: TaskStatus | None = None,
        priority: TaskPriority | None = None,
        assigned_to_user_id: UUID | None = None,
        due_at: datetime | None = None,
        commit: bool = True,
    ) -> Task:
        if title is not None:
            task.title = title
        if description is not None:
            task.description = description
        if status is not None:
            task.status = status
            if status == TaskStatus.DONE:
                task.completed_at = datetime.now(UTC)
            elif status in (TaskStatus.OPEN, TaskStatus.IN_PROGRESS):
                task.completed_at = None
        if priority is not None:
            task.priority = priority
        if assigned_to_user_id is not None:
            task.assigned_to_user_id = assigned_to_user_id
        if due_at is not None:
            task.due_at = due_at

        task.updated_at = datetime.now(UTC)
        if commit:
            self._db.commit()
            self._db.refresh(task)
        else:
            self._db.flush()
        return task

    def list_tasks(
        self,
        *,
        case_id: UUID | None = None,
        applicant_id: UUID | None = None,
        assigned_to_user_id: UUID | None = None,
        status: TaskStatus | None = None,
    ) -> list[Task]:
        query = select(Task).order_by(Task.created_at.desc())
        if case_id is not None:
            query = query.where(Task.case_id == case_id)
        if applicant_id is not None:
            query = query.where(Task.applicant_id == applicant_id)
        if assigned_to_user_id is not None:
            query = query.where(Task.assigned_to_user_id == assigned_to_user_id)
        if status is not None:
            query = query.where(Task.status == status)
        return list(self._db.scalars(query).all())
