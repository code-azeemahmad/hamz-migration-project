from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict

from app.models.enums import DeliveryStatus, NotificationChannel


class NotificationResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    user_id: UUID
    applicant_id: UUID | None = None
    channel: NotificationChannel
    template_code: str
    subject: str | None = None
    status: DeliveryStatus
    read_at: datetime | None = None
    sent_at: datetime | None = None
    created_at: datetime


class QueueStatsResponse(BaseModel):
    jobs_queued: int
    jobs_sending: int
    jobs_sent: int
    jobs_failed: int
    jobs_dead_letter: int
    notifications_queued: int
    notifications_sent: int
    notifications_failed: int
    reminders_queued: int
    reminders_sent: int
    reminders_cancelled: int


class WorkerSweepResponse(BaseModel):
    status: str = "OK"
    jobs_processed: int
    reminders_processed: int
    errors_count: int
    duration_seconds: float
