from collections.abc import Sequence
from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.appointments import AppointmentReminder
from app.models.enums import DeliveryStatus
from app.models.operations import BackgroundJob, Notification


class NotificationRepository:
    """Data access repository for notifications, background jobs, and scheduled reminders."""

    def __init__(self, db: Session) -> None:
        self._db = db

    # -------------------------------------------------------------------------
    # Notification CRUD
    # -------------------------------------------------------------------------
    def create_notification(self, notification: Notification) -> Notification:
        self._db.add(notification)
        self._db.flush()
        return notification

    def get_notification(self, notification_id: UUID) -> Notification | None:
        return self._db.get(Notification, notification_id)

    def list_for_applicant(
        self, applicant_id: UUID, limit: int = 50, offset: int = 0
    ) -> Sequence[Notification]:
        stmt = (
            select(Notification)
            .where(Notification.applicant_id == applicant_id)
            .order_by(Notification.created_at.desc())
            .limit(limit)
            .offset(offset)
        )
        return self._db.scalars(stmt).all()

    def list_for_user(
        self, user_id: UUID, limit: int = 50, offset: int = 0
    ) -> Sequence[Notification]:
        stmt = (
            select(Notification)
            .where(Notification.user_id == user_id)
            .order_by(Notification.created_at.desc())
            .limit(limit)
            .offset(offset)
        )
        return self._db.scalars(stmt).all()

    def mark_as_read(
        self, notification_id: UUID, now: datetime | None = None
    ) -> Notification | None:
        notif = self.get_notification(notification_id)
        if not notif:
            return None
        if not notif.read_at:
            notif.read_at = now or datetime.now(UTC)
            self._db.flush()
        return notif

    # -------------------------------------------------------------------------
    # Background Jobs CRUD & Polling
    # -------------------------------------------------------------------------
    def create_background_job(self, job: BackgroundJob) -> BackgroundJob:
        self._db.add(job)
        self._db.flush()
        return job

    def get_background_job(self, job_id: UUID) -> BackgroundJob | None:
        return self._db.get(BackgroundJob, job_id)

    def get_job(self, job_id: UUID) -> BackgroundJob | None:
        return self.get_background_job(job_id)

    def claim_queued_jobs(self, now: datetime, limit: int = 10) -> list[BackgroundJob]:
        """Claim eligible queued background jobs using SELECT ... FOR UPDATE SKIP LOCKED.

        Prevents concurrent workers from claiming the same job.
        """
        stmt = (
            select(BackgroundJob)
            .where(
                BackgroundJob.status == DeliveryStatus.QUEUED,
                BackgroundJob.scheduled_for <= now,
            )
            .order_by(BackgroundJob.scheduled_for.asc(), BackgroundJob.created_at.asc())
            .limit(limit)
            .with_for_update(skip_locked=True)
        )
        return list(self._db.scalars(stmt).all())

    # -------------------------------------------------------------------------
    # Appointment Reminders CRUD & Polling
    # -------------------------------------------------------------------------
    def create_appointment_reminder(self, reminder: AppointmentReminder) -> AppointmentReminder:
        self._db.add(reminder)
        self._db.flush()
        return reminder

    def get_appointment_reminder(
        self, appointment_id: UUID, reminder_type: str = "24_HOUR_EMAIL"
    ) -> AppointmentReminder | None:
        stmt = select(AppointmentReminder).where(
            AppointmentReminder.appointment_id == appointment_id,
            AppointmentReminder.reminder_type == reminder_type,
        )
        return self._db.scalar(stmt)

    def claim_queued_reminders(self, now: datetime, limit: int = 10) -> list[AppointmentReminder]:
        """Claim eligible queued reminders using SELECT ... FOR UPDATE SKIP LOCKED."""
        stmt = (
            select(AppointmentReminder)
            .where(
                AppointmentReminder.status == DeliveryStatus.QUEUED,
                AppointmentReminder.scheduled_for <= now,
            )
            .order_by(AppointmentReminder.scheduled_for.asc())
            .limit(limit)
            .with_for_update(skip_locked=True)
        )
        return list(self._db.scalars(stmt).all())

    def cancel_reminders_for_appointment(self, appointment_id: UUID) -> int:
        """Mark pending reminders for an appointment as CANCELLED."""
        stmt = select(AppointmentReminder).where(
            AppointmentReminder.appointment_id == appointment_id,
            AppointmentReminder.status == DeliveryStatus.QUEUED,
        )
        reminders = list(self._db.scalars(stmt).all())
        for r in reminders:
            r.status = DeliveryStatus.CANCELLED
        self._db.flush()
        return len(reminders)

    # -------------------------------------------------------------------------
    # Queue Monitoring Statistics
    # -------------------------------------------------------------------------
    def get_queue_stats(self) -> dict[str, int]:
        """Return aggregated status counts across jobs, notifications, and reminders."""
        job_counts = dict(
            self._db.execute(
                select(BackgroundJob.status, func.count(BackgroundJob.id)).group_by(
                    BackgroundJob.status
                )
            ).all()
        )
        notif_counts = dict(
            self._db.execute(
                select(Notification.status, func.count(Notification.id)).group_by(
                    Notification.status
                )
            ).all()
        )
        reminder_counts = dict(
            self._db.execute(
                select(AppointmentReminder.status, func.count(AppointmentReminder.id)).group_by(
                    AppointmentReminder.status
                )
            ).all()
        )

        return {
            "jobs_queued": job_counts.get(DeliveryStatus.QUEUED, 0),
            "jobs_sending": job_counts.get(DeliveryStatus.SENDING, 0),
            "jobs_sent": job_counts.get(DeliveryStatus.SENT, 0),
            "jobs_failed": job_counts.get(DeliveryStatus.FAILED, 0),
            "jobs_dead_letter": job_counts.get(DeliveryStatus.DEAD_LETTER, 0),
            "notifications_queued": notif_counts.get(DeliveryStatus.QUEUED, 0),
            "notifications_sent": notif_counts.get(DeliveryStatus.SENT, 0),
            "notifications_failed": notif_counts.get(DeliveryStatus.FAILED, 0),
            "reminders_queued": reminder_counts.get(DeliveryStatus.QUEUED, 0),
            "reminders_sent": reminder_counts.get(DeliveryStatus.SENT, 0),
            "reminders_cancelled": reminder_counts.get(DeliveryStatus.CANCELLED, 0),
        }
