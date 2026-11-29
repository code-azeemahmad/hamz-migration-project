from dataclasses import dataclass
from datetime import datetime
from typing import Any, Protocol
from uuid import UUID

from app.models.appointments import Appointment, ExternalCalendarConnection


@dataclass(frozen=True)
class ExternalCalendarEventResult:
    external_event_id: str
    etag_or_change_key: str
    starts_at: datetime
    ends_at: datetime
    summary: str
    html_link: str | None = None
    conference_join_url: str | None = None


class CalendarProvider(Protocol):
    """Abstract interface for external calendar synchronization (Google Calendar / Mock)."""

    def create_event(
        self,
        connection: ExternalCalendarConnection,
        appointment: Appointment,
        *,
        meeting_url: str | None = None,
        summary: str | None = None,
    ) -> ExternalCalendarEventResult: ...

    def update_event(
        self,
        connection: ExternalCalendarConnection,
        external_event_id: str,
        appointment: Appointment,
        *,
        meeting_url: str | None = None,
        summary: str | None = None,
    ) -> ExternalCalendarEventResult: ...

    def delete_event(
        self,
        connection: ExternalCalendarConnection,
        external_event_id: str,
    ) -> bool: ...

    def get_event(
        self,
        connection: ExternalCalendarConnection,
        external_event_id: str,
    ) -> dict[str, Any] | None: ...


class MeetingProvider(Protocol):
    """Abstract interface for video meeting generation (Google Meet / Manual)."""

    def generate_meeting_link(self, appointment_id: UUID | None = None) -> str: ...

    def validate_manual_url(self, url: str) -> bool: ...
