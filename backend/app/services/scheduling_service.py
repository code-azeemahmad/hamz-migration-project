from datetime import UTC, datetime, timedelta

from app.core.config import get_settings
from app.models.appointments import Appointment, ConsultationType, ExternalCalendarConnection
from app.repositories.appointment_repo import AppointmentRepository


def is_sync_fresh(
    connections: list[ExternalCalendarConnection],
    *,
    now: datetime | None = None,
    stale_minutes: int | None = None,
) -> bool:
    """Fail-closed policy (ODR-002/ODR-004): return False if any conflict source is stale/error."""
    if not connections:
        return False
    current = now or datetime.now(UTC)
    max_age = timedelta(minutes=stale_minutes or get_settings().calendar_sync_stale_minutes)
    for conn in connections:
        if conn.provider != "GOOGLE_CALENDAR":
            return False
        if conn.sync_status != "ACTIVE" or conn.last_synced_at is None:
            return False
        if current - conn.last_synced_at > max_age:
            return False
    return True


def should_recreate_external_event(
    appointment: Appointment,
    *,
    hamz_initiated_cancellation: bool,
) -> bool:
    """External deletion policy (ODR-002 Option A): preserve and recreate confirmed events."""
    if hamz_initiated_cancellation:
        return False
    return appointment.status.value == "CONFIRMED"


class SchedulingService:
    """Coordinates consultation types and fail-closed calendar checks."""

    def __init__(self, repo: AppointmentRepository) -> None:
        self._repo = repo

    def list_public_consultation_types(self) -> list[ConsultationType]:
        return self._repo.list_public_consultation_types()
