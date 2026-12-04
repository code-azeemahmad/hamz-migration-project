"""Client-staff messaging (WP16).

Messages are applicant-visible case correspondence. They are stored in ``messages`` and
are deliberately separate from ``internal_notes``: nothing here reads or writes internal
notes, and nothing in the internal-notes flow reads messages.

Authorisation (enforced here, server-side):
- Applicants read and send only on cases they own. A case owned by someone else is
  reported as not found so case IDs cannot be probed.
- Staff need ``message:read`` / ``message:send`` (checked at the route) and a staff role
  (router gate). Consultants without a broader staff role are limited to cases assigned
  to them.

Message bodies are never written to audit metadata, logs or notification emails.
"""

from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import and_, func, select, update
from sqlalchemy.orm import Session

from app.core.exceptions import AppError
from app.core.urls import build_public_url
from app.models.cases import Case
from app.models.identity import User
from app.models.intake import Applicant
from app.models.operations import Message
from app.schemas.messages import MessageResponse, MessageThreadSummary
from app.security.audit import AuditService
from app.security.rbac import AuthenticatedPrincipal
from app.services.appointment_service import is_consultant_scoped
from app.services.notification_service import NotificationService

NEW_MESSAGE_TEMPLATE = "NEW_MESSAGE"


class MessageService:
    def __init__(
        self, db: Session, notification_service: NotificationService | None = None
    ) -> None:
        self._db = db
        self._audit = AuditService(db)
        self._notifications = notification_service or NotificationService(db)

    # ------------------------------------------------------------------
    # Scope helpers
    # ------------------------------------------------------------------
    def _case_for_applicant(self, case_id: UUID, principal: AuthenticatedPrincipal) -> Case:
        case = self._db.get(Case, case_id)
        if (
            case is None
            or principal.applicant_id is None
            or case.applicant_id != principal.applicant_id
        ):
            raise AppError(code="CASE_NOT_FOUND", message="Case not found.", status_code=404)
        return case

    def _case_for_staff(self, case_id: UUID, principal: AuthenticatedPrincipal) -> Case:
        case = self._db.get(Case, case_id)
        if case is None:
            raise AppError(code="CASE_NOT_FOUND", message="Case not found.", status_code=404)
        if is_consultant_scoped(principal) and case.assigned_consultant_id != principal.user.id:
            self._audit.record(
                action="RESOURCE_ACCESS_DENIED",
                resource_type="MESSAGE_THREAD",
                resource_id=case.id,
                outcome="DENY",
                actor_user_id=principal.user.id,
                actor_role=",".join(sorted(principal.roles)) or None,
                correlation_id=principal.correlation_id,
                ip_hash=principal.ip_hash,
                metadata={"reason": "consultant_not_assigned"},
                commit=True,
            )
            raise AppError(
                code="FORBIDDEN", message="You are not assigned to this case.", status_code=403
            )
        return case

    # ------------------------------------------------------------------
    # Serialisation
    # ------------------------------------------------------------------
    def _to_responses(self, messages: list[Message], applicant: Applicant) -> list[MessageResponse]:
        sender_ids = {m.sender_user_id for m in messages}
        names: dict[UUID, str] = {}
        if sender_ids:
            rows = self._db.execute(
                select(User.id, User.full_name).where(User.id.in_(sender_ids))
            ).all()
            names = {row.id: row.full_name for row in rows}
        result: list[MessageResponse] = []
        for m in messages:
            from_applicant = applicant.user_id is not None and m.sender_user_id == applicant.user_id
            result.append(
                MessageResponse(
                    id=m.id,
                    case_id=m.case_id,
                    sender_role="APPLICANT" if from_applicant else "STAFF",
                    sender_name=(
                        applicant.full_name
                        if from_applicant
                        else names.get(m.sender_user_id, "HAMZ Migration")
                    ),
                    body=m.body,
                    created_at=m.created_at,
                    read_by_applicant_at=m.read_by_applicant_at,
                    read_by_staff_at=m.read_by_staff_at,
                )
            )
        return result

    def _thread(self, case: Case) -> list[MessageResponse]:
        applicant = self._db.get(Applicant, case.applicant_id)
        if applicant is None:  # pragma: no cover - FK guarantees presence
            raise AppError(code="CASE_NOT_FOUND", message="Case not found.", status_code=404)
        messages = list(
            self._db.scalars(
                select(Message)
                .where(Message.case_id == case.id)
                .order_by(Message.created_at.asc(), Message.id.asc())
            )
        )
        return self._to_responses(messages, applicant)

    def _create(
        self, case: Case, body: str, principal: AuthenticatedPrincipal, *, from_staff: bool
    ) -> Message:
        text = body.strip()
        if not text:
            raise AppError(
                code="MESSAGE_EMPTY", message="Message cannot be empty.", status_code=400
            )
        now = datetime.now(UTC)
        message = Message(
            applicant_id=case.applicant_id,
            case_id=case.id,
            sender_user_id=principal.user.id,
            body=text,
            # The sender has, by definition, read their own message.
            read_by_staff_at=now if from_staff else None,
            read_by_applicant_at=None if from_staff else now,
            created_at=now,
        )
        self._db.add(message)
        self._db.flush()
        self._audit.record(
            action="MESSAGE_SENT",
            resource_type="MESSAGE",
            resource_id=message.id,
            outcome="SUCCESS",
            actor_user_id=principal.user.id,
            actor_role=",".join(sorted(principal.roles)) or None,
            correlation_id=principal.correlation_id,
            ip_hash=principal.ip_hash,
            metadata={
                "case_id": str(case.id),
                "sender_role": "STAFF" if from_staff else "APPLICANT",
                "length": len(text),
            },
            commit=False,
        )
        return message

    # ------------------------------------------------------------------
    # Applicant
    # ------------------------------------------------------------------
    def list_for_applicant(
        self, case_id: UUID, principal: AuthenticatedPrincipal
    ) -> list[MessageResponse]:
        return self._thread(self._case_for_applicant(case_id, principal))

    def send_from_applicant(
        self, case_id: UUID, body: str, principal: AuthenticatedPrincipal
    ) -> MessageResponse:
        case = self._case_for_applicant(case_id, principal)
        try:
            message = self._create(case, body, principal, from_staff=False)
            self._db.commit()
        except Exception:
            self._db.rollback()
            raise
        self._db.refresh(message)
        applicant = self._db.get(Applicant, case.applicant_id)
        assert applicant is not None
        return self._to_responses([message], applicant)[0]

    def mark_read_by_applicant(self, case_id: UUID, principal: AuthenticatedPrincipal) -> int:
        case = self._case_for_applicant(case_id, principal)
        result = self._db.execute(
            update(Message)
            .where(
                Message.case_id == case.id,
                Message.read_by_applicant_at.is_(None),
                Message.sender_user_id != principal.user.id,
            )
            .values(read_by_applicant_at=datetime.now(UTC))
        )
        self._db.commit()
        return int(getattr(result, "rowcount", 0) or 0)

    def unread_count_for_applicant(self, principal: AuthenticatedPrincipal) -> int:
        if principal.applicant_id is None:
            return 0
        count = self._db.scalar(
            select(func.count(Message.id)).where(
                Message.applicant_id == principal.applicant_id,
                Message.read_by_applicant_at.is_(None),
                Message.sender_user_id != principal.user.id,
            )
        )
        return int(count or 0)

    # ------------------------------------------------------------------
    # Staff
    # ------------------------------------------------------------------
    def list_for_staff(
        self, case_id: UUID, principal: AuthenticatedPrincipal
    ) -> list[MessageResponse]:
        return self._thread(self._case_for_staff(case_id, principal))

    def send_from_staff(
        self, case_id: UUID, body: str, principal: AuthenticatedPrincipal
    ) -> MessageResponse:
        case = self._case_for_staff(case_id, principal)
        applicant = self._db.get(Applicant, case.applicant_id)
        assert applicant is not None
        try:
            message = self._create(case, body, principal, from_staff=True)
            if applicant.user_id is not None:
                # The email says only that a message is waiting: no body, no case detail.
                self._notifications.enqueue_email_notification(
                    recipient_email=applicant.email_normalized,
                    recipient_name=applicant.full_name,
                    template_code=NEW_MESSAGE_TEMPLATE,
                    template_context={
                        "applicant_name": applicant.full_name,
                        "portal_url": build_public_url("portal"),
                    },
                    user_id=applicant.user_id,
                    applicant_id=applicant.id,
                )
            self._db.commit()
        except Exception:
            self._db.rollback()
            raise
        self._db.refresh(message)
        return self._to_responses([message], applicant)[0]

    def mark_read_by_staff(self, case_id: UUID, principal: AuthenticatedPrincipal) -> int:
        case = self._case_for_staff(case_id, principal)
        applicant = self._db.get(Applicant, case.applicant_id)
        if applicant is None or applicant.user_id is None:
            return 0
        result = self._db.execute(
            update(Message)
            .where(
                Message.case_id == case.id,
                Message.read_by_staff_at.is_(None),
                Message.sender_user_id == applicant.user_id,
            )
            .values(read_by_staff_at=datetime.now(UTC))
        )
        self._db.commit()
        return int(getattr(result, "rowcount", 0) or 0)

    def list_threads_for_staff(
        self, principal: AuthenticatedPrincipal, *, unread_only: bool = False, limit: int = 50
    ) -> list[MessageThreadSummary]:
        unread_expr = func.count(Message.id).filter(
            and_(Message.read_by_staff_at.is_(None), Message.sender_user_id == Applicant.user_id)
        )
        stmt = (
            select(
                Case.id,
                Case.case_reference,
                Applicant.full_name,
                func.max(Message.created_at).label("last_message_at"),
                unread_expr.label("unread_count"),
            )
            .join(Case, Case.id == Message.case_id)
            .join(Applicant, Applicant.id == Case.applicant_id)
            .group_by(Case.id, Case.case_reference, Applicant.full_name)
            .order_by(func.max(Message.created_at).desc())
            .limit(limit)
        )
        if is_consultant_scoped(principal):
            stmt = stmt.where(Case.assigned_consultant_id == principal.user.id)
        if unread_only:
            stmt = stmt.having(unread_expr > 0)
        return [
            MessageThreadSummary(
                case_id=row[0],
                case_reference=row[1],
                applicant_name=row[2],
                last_message_at=row[3],
                unread_count=int(row[4] or 0),
            )
            for row in self._db.execute(stmt).all()
        ]
