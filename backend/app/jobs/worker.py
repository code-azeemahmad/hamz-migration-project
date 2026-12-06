import argparse
import logging
import signal
import time
from datetime import UTC, datetime, timedelta
from uuid import UUID
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session

from app.communications.base import EmailMessage, EmailProvider
from app.communications.factory import get_email_provider
from app.communications.templates import EmailTemplateEngine
from app.core.config import get_settings
from app.core.urls import build_public_url
from app.db.session import SessionLocal
from app.models.appointments import Appointment
from app.models.enums import AppointmentStatus, DeliveryStatus
from app.models.intake import Applicant
from app.models.operations import BackgroundJob
from app.repositories.appointment_repo import AppointmentRepository
from app.repositories.notification_repo import NotificationRepository
from app.scanner.guardduty import GuardDutyVerdictReader, VerdictReader
from app.security.encryption import LocalFernetEncryptor, SecretEncryptor
from app.security.rate_limit import RateLimiter
from app.services.document_service import DocumentService
from app.services.notification_service import NotificationService
from app.storage.factory import get_storage
from app.storage.s3 import S3StorageProvider

logger = logging.getLogger("hamz.jobs.worker")
logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(name)s: %(message)s")


class BackgroundJobRunner:
    """Processes asynchronous queued background jobs and scheduled appointment reminders.

    Guarantees concurrency safety using PostgreSQL `SELECT ... FOR UPDATE SKIP LOCKED`
    and implements exponential backoff retry with dead-letter queue transitions.
    """

    def __init__(
        self,
        db: Session,
        email_provider: EmailProvider | None = None,
        encryptor: SecretEncryptor | None = None,
        max_attempts: int | None = None,
    ) -> None:
        self._db = db
        settings = get_settings()
        self._email_provider = email_provider or get_email_provider()
        self._encryptor = encryptor or LocalFernetEncryptor()
        self._max_attempts = (
            max_attempts
            if max_attempts is not None
            else getattr(settings, "background_worker_max_attempts", 3)
        )
        self._repo = NotificationRepository(db)
        self._appt_repo = AppointmentRepository(db)
        self._notification_service = NotificationService(
            db, repo=self._repo, encryptor=self._encryptor
        )

    # -------------------------------------------------------------------------
    # 1. Background Jobs Outbox Batch Processor
    # -------------------------------------------------------------------------
    def process_batch(self, max_jobs: int = 10, now: datetime | None = None) -> int:
        """Claim and process queued background jobs.

        Returns the number of jobs processed.
        """
        current_time = now or datetime.now(UTC)
        jobs = self._repo.claim_queued_jobs(current_time, limit=max_jobs)
        if not jobs:
            return 0

        processed_count = 0
        for job in jobs:
            self._process_single_job(job, current_time)
            processed_count += 1

        return processed_count

    def _process_single_job(self, job: BackgroundJob, current_time: datetime) -> None:
        """Process an individual background job with error handling and exponential backoff."""
        notif_id_raw = job.payload_json.get("notification_id")
        notification = None
        if notif_id_raw:
            try:
                notification = self._repo.get_notification(UUID(notif_id_raw))
            except Exception:
                notification = None

        try:
            job.status = DeliveryStatus.SENDING
            if notification:
                notification.status = DeliveryStatus.SENDING
            self._db.flush()

            if job.job_type in {"SEND_EMAIL", "EMAIL_NOTIFICATION"}:
                recipient_email = job.payload_json["recipient_email"]
                recipient_name = job.payload_json.get("recipient_name", "Valued Client")
                template_code = job.payload_json["template_code"]
                # WP14B SEC-01: sensitive values are decrypted only in memory at send time.
                template_context = self._notification_service.unseal_template_context(
                    job.payload_json
                )

                # Render email template
                subject, text_body, html_body = EmailTemplateEngine.render(
                    template_code, template_context
                )

                # Send via configured email provider
                email_msg = EmailMessage(
                    recipient=recipient_email,
                    subject=subject,
                    body_text=text_body,
                    body_html=html_body,
                    sender=get_settings().email_sender,
                    metadata={
                        "notification_id": str(notification.id) if notification else str(job.id),
                        "recipient_name": recipient_name,
                    },
                )
                result = self._email_provider.send_email(email_msg)

                if result.success:
                    job.status = DeliveryStatus.SENT
                    job.completed_at = current_time
                    job.last_error = None
                    NotificationService.scrub_job_payload(job)
                    if notification:
                        notification.status = DeliveryStatus.SENT
                        notification.sent_at = current_time
                        notification.provider_message_id = result.provider_message_id
                        notification.subject = subject
                        notification.last_error = None
                    self._db.commit()
                    logger.info(
                        "Successfully delivered email job %s (type=%s)", job.id, template_code
                    )
                    return

                # Provider returned failure result
                raise RuntimeError(result.error_message or "Provider failed delivery")

            # Unsupported job type
            raise ValueError(f"Unsupported job type: {job.job_type}")

        except Exception as exc:
            self._db.rollback()
            # Refetch job to apply retry / dead-letter state cleanly
            reloaded_job = self._repo.get_job(job.id)
            if not reloaded_job:
                return
            job = reloaded_job

            if notif_id_raw:
                try:
                    notification = self._repo.get_notification(UUID(notif_id_raw))
                except Exception:
                    notification = None

            job.attempts += 1
            error_msg = str(exc)[:1000]
            job.last_error = error_msg
            if notification:
                notification.attempts = job.attempts
                notification.last_error = error_msg

            if job.attempts >= self._max_attempts:
                # Transition to dead letter queue
                job.status = DeliveryStatus.DEAD_LETTER
                NotificationService.scrub_job_payload(job)
                if notification:
                    notification.status = DeliveryStatus.FAILED
                logger.error(
                    "Job %s reached max attempts (%d); moved to DEAD_LETTER. Error: %s",
                    job.id,
                    job.attempts,
                    error_msg,
                )
            else:
                # Reschedule with exponential backoff: 30s * 2^attempts
                backoff_seconds = (2**job.attempts) * 30
                job.scheduled_for = current_time + timedelta(seconds=backoff_seconds)
                job.status = DeliveryStatus.QUEUED
                if notification:
                    notification.status = DeliveryStatus.QUEUED
                logger.warning(
                    "Job %s failed attempt %d/%d; retrying in %ds. Error: %s",
                    job.id,
                    job.attempts,
                    self._max_attempts,
                    backoff_seconds,
                    error_msg,
                )

            self._db.commit()

    # -------------------------------------------------------------------------
    # 2. Appointment 24-Hour Reminder Processor
    # -------------------------------------------------------------------------
    def process_reminders(self, max_reminders: int = 10, now: datetime | None = None) -> int:
        """Claim and process scheduled appointment reminders whose time has arrived."""
        current_time = now or datetime.now(UTC)
        reminders = self._repo.claim_queued_reminders(current_time, limit=max_reminders)
        if not reminders:
            return 0

        processed = 0
        for reminder in reminders:
            try:
                appt = self._db.get(Appointment, reminder.appointment_id)
                if not appt or appt.status != AppointmentStatus.CONFIRMED:
                    reminder.status = DeliveryStatus.CANCELLED
                    self._db.commit()
                    processed += 1
                    continue

                # If appointment is in the past, cancel reminder
                if current_time >= appt.starts_at:
                    reminder.status = DeliveryStatus.CANCELLED
                    self._db.commit()
                    processed += 1
                    continue

                # Resolve recipient details
                applicant = (
                    self._db.get(Applicant, appt.applicant_id) if appt.applicant_id else None
                )
                recipient_email = applicant.email_normalized if applicant else None
                if not recipient_email:
                    # Cannot deliver without email; mark cancelled
                    reminder.status = DeliveryStatus.CANCELLED
                    self._db.commit()
                    processed += 1
                    continue

                recipient_name = applicant.full_name if applicant else "Valued Client"

                melbourne_tz = ZoneInfo("Australia/Melbourne")
                karachi_tz = ZoneInfo("Asia/Karachi")
                melbourne_str = appt.starts_at.astimezone(melbourne_tz).strftime(
                    "%A, %d %B %Y at %I:%M %p %Z"
                )
                karachi_str = appt.starts_at.astimezone(karachi_tz).strftime(
                    "%A, %d %B %Y at %I:%M %p %Z"
                )
                ref = f"HAMZ-APPT-{str(appt.id)[:8].upper()}"

                meeting_detail = self._appt_repo.get_meeting_detail(appt.id)
                join_url = None
                if meeting_detail and meeting_detail.join_url_ciphertext:
                    try:
                        join_url = self._encryptor.decrypt(meeting_detail.join_url_ciphertext)
                    except Exception:
                        join_url = None

                context = {
                    "reference": ref,
                    "applicant_name": recipient_name,
                    "melbourne_time": melbourne_str,
                    "karachi_time": karachi_str,
                    "join_url": join_url,
                    "portal_url": build_public_url("portal"),
                }

                self._notification_service.enqueue_email_notification(
                    recipient_email=recipient_email,
                    recipient_name=recipient_name,
                    template_code="APPOINTMENT_REMINDER_24H",
                    template_context=context,
                    user_id=applicant.user_id if applicant else None,
                    applicant_id=appt.applicant_id,
                )

                reminder.status = DeliveryStatus.SENT
                reminder.sent_at = current_time
                self._db.commit()
                processed += 1
                logger.info("Processed 24h reminder for appointment %s", appt.id)

            except Exception as exc:
                self._db.rollback()
                logger.exception("Error processing reminder %s: %s", reminder.id, exc)

        return processed

    # -------------------------------------------------------------------------
    # 3. Complete Sweep
    # -------------------------------------------------------------------------
    def sweep_all(
        self,
        max_jobs: int = 10,
        max_reminders: int = 10,
        now: datetime | None = None,
    ) -> dict[str, int]:
        """Execute a full sweep: first process due reminders, then process queued outbox jobs."""
        current_time = now or datetime.now(UTC)
        reminders_count = self.process_reminders(max_reminders=max_reminders, now=current_time)
        jobs_count = self.process_batch(max_jobs=max_jobs, now=current_time)
        scans_resolved = self.process_pending_scans(now=current_time)
        rate_limit_rows_pruned = RateLimiter(self._db).prune(now=current_time)
        return {
            "reminders_processed": reminders_count,
            "jobs_processed": jobs_count,
            "scans_resolved": scans_resolved,
            "rate_limit_rows_pruned": rate_limit_rows_pruned,
        }

    # -------------------------------------------------------------------------
    # 3. Asynchronous malware verdicts (GuardDuty Malware Protection for S3, ODR-008)
    # -------------------------------------------------------------------------
    def process_pending_scans(
        self,
        reader: VerdictReader | None = None,
        batch_size: int = 20,
        now: datetime | None = None,
    ) -> int:
        """Resolve quarantined document versions whose malware verdict has arrived.

        Runs only in `guardduty_s3` scanner mode (or when a reader is injected by tests).
        Returns the number of versions finalised (clean, infected or failed).
        """
        if reader is None:
            if get_settings().scanner_mode != "guardduty_s3":
                return 0
            storage = get_storage()
            if not isinstance(storage, S3StorageProvider):
                logger.error("guardduty_s3 scanner mode requires the S3 storage backend")
                return 0
            reader = GuardDutyVerdictReader(storage)
        stats = DocumentService(self._db, storage=get_storage()).sweep_pending_scans(
            reader, batch_size=batch_size, now=now
        )
        resolved = stats["clean"] + stats["infected"] + stats["failed"]
        if resolved:
            logger.info("Resolved %d pending malware scans: %s", resolved, stats)
        return resolved


def run_worker_loop(once: bool = False, batch_size: int = 10, poll_interval: float = 2.0) -> None:
    """CLI runner entry point for the HAMZ background worker."""
    running = True

    def _signal_handler(sig: int, _frame: object) -> None:
        nonlocal running
        logger.info("Received signal %d; shutting down gracefully...", sig)
        running = False

    signal.signal(signal.SIGINT, _signal_handler)
    signal.signal(signal.SIGTERM, _signal_handler)

    logger.info(
        "Starting HAMZ Background Worker (once=%s, batch_size=%d, poll_interval=%.1fs)",
        once,
        batch_size,
        poll_interval,
    )

    with SessionLocal() as db:
        runner = BackgroundJobRunner(db=db)

        if once:
            stats = runner.sweep_all(max_jobs=batch_size, max_reminders=batch_size)
            logger.info("Sweep complete: %s", stats)
            return

        while running:
            try:
                stats = runner.sweep_all(max_jobs=batch_size, max_reminders=batch_size)
                total = stats["reminders_processed"] + stats["jobs_processed"]
                if total > 0:
                    logger.info("Sweep processed %d items: %s", total, stats)
                else:
                    time.sleep(poll_interval)
            except Exception as exc:
                logger.exception("Unexpected error in worker loop: %s", exc)
                time.sleep(poll_interval)

    logger.info("HAMZ Background Worker stopped.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="HAMZ Migration Background Job Worker")
    parser.add_argument(
        "--once",
        action="store_true",
        help="Run a single sweep of reminders and outbox jobs, then exit.",
    )
    parser.add_argument(
        "--batch-size",
        type=int,
        default=10,
        help="Maximum jobs/reminders to claim per sweep (default: 10).",
    )
    parser.add_argument(
        "--poll-interval",
        type=float,
        default=2.0,
        help="Polling sleep interval in seconds when queue is empty (default: 2.0).",
    )
    args = parser.parse_args()

    run_worker_loop(once=args.once, batch_size=args.batch_size, poll_interval=args.poll_interval)
