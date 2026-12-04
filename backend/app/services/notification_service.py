import json
import logging
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.communications.templates import EmailTemplateEngine
from app.core.exceptions import AppError
from app.models.appointments import AppointmentReminder
from app.models.enums import DeliveryStatus, NotificationChannel
from app.models.intake import Applicant
from app.models.operations import BackgroundJob, Notification
from app.repositories.notification_repo import NotificationRepository
from app.schemas.notifications import NotificationResponse, QueueStatsResponse
from app.security.encryption import LocalFernetEncryptor, SecretEncryptor
from app.security.rbac import AuthenticatedPrincipal

logger = logging.getLogger("hamz.services.notification")

# Template variables that carry bearer secrets and must never be stored in plaintext in
# background_jobs.payload_json (WP14B SEC-01 / DEF-WP14A-04).
SENSITIVE_TEMPLATE_KEYS: frozenset[str] = frozenset({"verification_url", "reset_url", "join_url"})
SEALED_CONTEXT_KEY = "sealed_context"


class NotificationService:
    """Transactional service for managing notifications, reminders, and background jobs."""

    def __init__(
        self,
        db: Session,
        repo: NotificationRepository | None = None,
        encryptor: SecretEncryptor | None = None,
    ) -> None:
        self._db = db
        self._repo = repo or NotificationRepository(db)
        self._encryptor = encryptor

    def _get_encryptor(self) -> SecretEncryptor:
        if self._encryptor is None:
            self._encryptor = LocalFernetEncryptor()
        return self._encryptor

    # -------------------------------------------------------------------------
    # Sensitive Payload Sealing (WP14B SEC-01)
    # -------------------------------------------------------------------------
    def seal_template_context(self, context: dict[str, Any]) -> tuple[dict[str, Any], str | None]:
        """Split a template context into a persistable public part and an encrypted blob.

        Values under ``SENSITIVE_TEMPLATE_KEYS`` (bearer tokens embedded in links, meeting
        join URLs) are removed from the public context and encrypted with the configured
        ``SecretEncryptor`` (local Fernet now; AWS KMS envelope encryption in production).
        """
        public_context = {k: v for k, v in context.items() if k not in SENSITIVE_TEMPLATE_KEYS}
        sensitive = {
            k: v for k, v in context.items() if k in SENSITIVE_TEMPLATE_KEYS and v is not None
        }
        if not sensitive:
            return public_context, None
        return public_context, self._get_encryptor().encrypt(json.dumps(sensitive))

    def unseal_template_context(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Return the full template context for rendering (decrypting sealed values)."""
        context = dict(payload.get("template_context") or {})
        sealed = payload.get(SEALED_CONTEXT_KEY)
        if sealed:
            decrypted = json.loads(self._get_encryptor().decrypt(sealed))
            if not isinstance(decrypted, dict):
                raise AppError(
                    code="DECRYPTION_FAILED",
                    message="Sealed notification context is malformed.",
                    status_code=500,
                )
            context.update(decrypted)
        return context

    @staticmethod
    def scrub_job_payload(job: BackgroundJob) -> None:
        """Irreversibly remove sensitive material from a job that reached a terminal state.

        Also strips legacy plaintext keys written before WP14B (duplicate ``context``
        and sensitive values inside ``template_context``). Reassigns the dict so that the
        JSONB column change is detected by SQLAlchemy.
        """
        payload = dict(job.payload_json or {})
        payload.pop(SEALED_CONTEXT_KEY, None)
        payload.pop("context", None)
        template_context = payload.get("template_context")
        if isinstance(template_context, dict):
            payload["template_context"] = {
                k: v for k, v in template_context.items() if k not in SENSITIVE_TEMPLATE_KEYS
            }
        job.payload_json = payload

    # -------------------------------------------------------------------------
    # Outbox Queuing (Atomic with Business Domain Transactions)
    # -------------------------------------------------------------------------
    def enqueue_email_notification(
        self,
        *,
        recipient_email: str,
        template_code: str,
        user_id: UUID | None = None,
        recipient_name: str | None = None,
        context: dict[str, Any] | None = None,
        template_context: dict[str, Any] | None = None,
        applicant_id: UUID | None = None,
        subject: str | None = None,
        idempotency_key: str | None = None,
        scheduled_for: datetime | None = None,
        now: datetime | None = None,
    ) -> tuple[Notification, BackgroundJob]:
        """Enqueue an email notification and background job within caller's transaction.

        Fails and rolls back atomically with calling domain operation if outbox fails.
        Does not perform external delivery side effects inside the transaction.
        """
        current_time = now or datetime.now(UTC)
        effective_context = template_context if template_context is not None else (context or {})
        effective_recipient_name = (
            recipient_name or effective_context.get("applicant_name") or "Valued Client"
        )

        effective_user_id = user_id
        if effective_user_id is None and applicant_id is not None:
            effective_user_id = self._db.scalar(
                select(Applicant.user_id).where(Applicant.id == applicant_id)
            )
        if effective_user_id is None:
            raise AppError(
                code="USER_ID_REQUIRED",
                message="A valid user_id is required to persist a notification outbox record.",
                status_code=400,
            )

        # Pre-render subject to ensure template_code is valid (full context, in memory only)
        if not subject:
            rendered_subject, _, _ = EmailTemplateEngine.render(template_code, effective_context)
            subject = rendered_subject

        # WP14B SEC-01: bearer secrets (auth tokens, meeting links) never persist in plaintext.
        public_context, sealed_context = self.seal_template_context(effective_context)

        notification = Notification(
            user_id=effective_user_id,
            applicant_id=applicant_id,
            channel=NotificationChannel.EMAIL,
            template_code=template_code,
            subject=subject,
            status=DeliveryStatus.QUEUED,
            attempts=0,
            created_at=current_time,
        )
        self._repo.create_notification(notification)

        job_payload: dict[str, Any] = {
            "notification_id": str(notification.id),
            "recipient_email": recipient_email,
            "recipient_name": effective_recipient_name,
            "template_code": template_code,
            "subject": subject,
            "template_context": public_context,
        }
        if sealed_context is not None:
            job_payload[SEALED_CONTEXT_KEY] = sealed_context

        job = BackgroundJob(
            job_type="EMAIL_NOTIFICATION",
            idempotency_key=idempotency_key,
            payload_json=job_payload,
            status=DeliveryStatus.QUEUED,
            attempts=0,
            scheduled_for=scheduled_for or current_time,
            created_at=current_time,
        )
        self._repo.create_background_job(job)

        logger.debug(
            "Enqueued notification %s and background job %s (template=%s)",
            notification.id,
            job.id,
            template_code,
        )
        return notification, job

    # -------------------------------------------------------------------------
    # Appointment Reminders Lifecycle
    # -------------------------------------------------------------------------
    def schedule_appointment_24h_reminder(
        self,
        appointment_id: UUID,
        starts_at: datetime,
        *,
        now: datetime | None = None,
    ) -> AppointmentReminder | None:
        """Schedule or update a 24-hour reminder for an appointment.

        Per specifications:
        - Schedules one 24-hour reminder if the reminder time is in the future.
        - Does not create a reminder if the appointment is less than 24 hours away.
        - On rescheduling, updates the existing pending reminder and recalculates time.
        """
        current_time = now or datetime.now(UTC)
        reminder_time = starts_at - timedelta(hours=24)

        if reminder_time <= current_time:
            logger.debug(
                "Appointment %s is <= 24h away (reminder_time=%s <= now=%s); "
                "cancelling any pending reminder.",
                appointment_id,
                reminder_time,
                current_time,
            )
            self.cancel_appointment_reminders(appointment_id)
            return None

        existing = self._repo.get_appointment_reminder(
            appointment_id, reminder_type="24_HOUR_EMAIL"
        )
        if existing:
            existing.scheduled_for = reminder_time
            existing.status = DeliveryStatus.QUEUED
            self._db.flush()
            return existing

        reminder = AppointmentReminder(
            appointment_id=appointment_id,
            reminder_type="24_HOUR_EMAIL",
            scheduled_for=reminder_time,
            status=DeliveryStatus.QUEUED,
        )
        return self._repo.create_appointment_reminder(reminder)

    def cancel_appointment_reminders(self, appointment_id: UUID) -> int:
        """Mark all pending reminders for an appointment as CANCELLED."""
        count = self._repo.cancel_reminders_for_appointment(appointment_id)
        logger.debug("Cancelled %d pending reminders for appointment %s", count, appointment_id)
        return count

    # -------------------------------------------------------------------------
    # Applicant Queries & State Updates
    # -------------------------------------------------------------------------
    def list_applicant_notifications(
        self,
        applicant_id: UUID,
        principal: AuthenticatedPrincipal,
        *,
        limit: int = 50,
        offset: int = 0,
    ) -> list[NotificationResponse]:
        """List notifications for an applicant with strict IDOR ownership checks."""
        is_admin_or_ops = bool(principal.roles & {"super_admin", "operations_staff"})
        caller_app_id = principal.applicant_id
        if not caller_app_id:
            caller_app_id = self._db.scalar(
                select(Applicant.id).where(Applicant.user_id == principal.user.id)
            )

        if not is_admin_or_ops and caller_app_id != applicant_id:
            raise AppError(
                code="FORBIDDEN",
                message="You are not authorized to view notifications for this applicant.",
                status_code=403,
            )

        notifications = self._repo.list_for_applicant(
            applicant_id=applicant_id, limit=limit, offset=offset
        )
        return [NotificationResponse.model_validate(n) for n in notifications]

    def mark_as_read(
        self, notification_id: UUID, principal: AuthenticatedPrincipal
    ) -> NotificationResponse:
        """Mark an owned notification as read."""
        notif = self._repo.get_notification(notification_id)
        if not notif:
            raise AppError(
                code="NOTIFICATION_NOT_FOUND",
                message="Notification not found.",
                status_code=404,
            )

        is_admin_or_ops = bool(principal.roles & {"super_admin", "operations_staff"})
        caller_app_id = principal.applicant_id
        if not caller_app_id:
            caller_app_id = self._db.scalar(
                select(Applicant.id).where(Applicant.user_id == principal.user.id)
            )

        is_owner = (notif.user_id == principal.user.id) or (
            caller_app_id is not None and notif.applicant_id == caller_app_id
        )

        if not is_admin_or_ops and not is_owner:
            raise AppError(
                code="FORBIDDEN",
                message="You are not authorized to modify this notification.",
                status_code=403,
            )

        updated = self._repo.mark_as_read(notification_id)
        assert updated is not None
        return NotificationResponse.model_validate(updated)

    def get_queue_stats(self) -> QueueStatsResponse:
        """Return aggregated queue monitoring statistics."""
        raw_stats = self._repo.get_queue_stats()
        return QueueStatsResponse(**raw_stats)
