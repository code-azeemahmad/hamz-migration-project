import hashlib
import random
import re
import string
from typing import Any
from urllib.parse import urlparse
from uuid import UUID, uuid4

from app.calendar.base import CalendarProvider, ExternalCalendarEventResult, MeetingProvider
from app.core.exceptions import AppError
from app.models.appointments import Appointment, ExternalCalendarConnection


class MockGoogleMeetProvider(MeetingProvider):
    """Deterministic local mock for Google Meet conference generation."""

    def generate_meeting_link(self, appointment_id: UUID | None = None) -> str:
        if appointment_id:
            h = hashlib.sha256(str(appointment_id).encode("utf-8")).hexdigest()
            p1 = h[:3]
            p2 = h[3:7]
            p3 = h[7:10]
        else:
            chars = string.ascii_lowercase
            p1 = "".join(random.choices(chars, k=3))
            p2 = "".join(random.choices(chars, k=4))
            p3 = "".join(random.choices(chars, k=3))
        return f"https://meet.google.com/{p1}-{p2}-{p3}"

    def validate_manual_url(self, url: str) -> bool:
        if not url:
            return False
        try:
            parsed = urlparse(url)
            if parsed.scheme != "https":
                return False
            if not parsed.netloc:
                return False
            # Basic character verification
            return bool(re.match(r"^https://[a-zA-Z0-9\-\.]+(\:[0-9]+)?(/.*)?$", url))
        except Exception:
            return False


class MockGoogleCalendarProvider(CalendarProvider):
    """Local in-memory mock for Google Calendar API interactions."""

    def __init__(self) -> None:
        # store: {f"{calendar_id}:{event_id}": event_dict}
        self._store: dict[str, dict[str, Any]] = {}
        self.simulate_stale_sync: bool = False
        self.simulate_error: bool = False

    def _key(self, calendar_id: str, event_id: str) -> str:
        return f"{calendar_id}:{event_id}"

    def create_event(
        self,
        connection: ExternalCalendarConnection,
        appointment: Appointment,
        *,
        meeting_url: str | None = None,
        summary: str | None = None,
    ) -> ExternalCalendarEventResult:
        if self.simulate_error:
            raise AppError(
                code="CALENDAR_PROVIDER_ERROR",
                message="Mock Google Calendar API simulated failure.",
                status_code=502,
            )

        event_id = f"gcal_{uuid4().hex[:16]}"
        etag = f'"{hashlib.sha256(event_id.encode()).hexdigest()[:16]}"'
        event_summary = summary or f"HAMZ Migration Consultation - {str(appointment.id)[:8]}"

        event_data = {
            "id": event_id,
            "etag": etag,
            "calendar_id": connection.external_calendar_id,
            "status": "confirmed",
            "summary": event_summary,
            "starts_at": appointment.starts_at.isoformat(),
            "ends_at": appointment.ends_at.isoformat(),
            "conference_url": meeting_url,
            "html_link": f"https://calendar.google.com/calendar/event?eid={event_id}",
        }
        self._store[self._key(connection.external_calendar_id, event_id)] = event_data

        return ExternalCalendarEventResult(
            external_event_id=event_id,
            etag_or_change_key=etag,
            starts_at=appointment.starts_at,
            ends_at=appointment.ends_at,
            summary=event_summary,
            html_link=event_data["html_link"],
            conference_join_url=meeting_url,
        )

    def update_event(
        self,
        connection: ExternalCalendarConnection,
        external_event_id: str,
        appointment: Appointment,
        *,
        meeting_url: str | None = None,
        summary: str | None = None,
    ) -> ExternalCalendarEventResult:
        if self.simulate_error:
            raise AppError(
                code="CALENDAR_PROVIDER_ERROR",
                message="Mock Google Calendar API simulated failure.",
                status_code=502,
            )

        key = self._key(connection.external_calendar_id, external_event_id)
        existing = self._store.get(key)
        raw_etag = f"{external_event_id}:{uuid4().hex}"
        new_etag = f'"{hashlib.sha256(raw_etag.encode()).hexdigest()[:16]}"'
        event_summary = (
            summary
            or (existing.get("summary") if existing else None)
            or f"HAMZ Migration Consultation - {str(appointment.id)[:8]}"
        )

        event_data = {
            "id": external_event_id,
            "etag": new_etag,
            "calendar_id": connection.external_calendar_id,
            "status": "confirmed",
            "summary": event_summary,
            "starts_at": appointment.starts_at.isoformat(),
            "ends_at": appointment.ends_at.isoformat(),
            "conference_url": meeting_url or (existing.get("conference_url") if existing else None),
            "html_link": f"https://calendar.google.com/calendar/event?eid={external_event_id}",
        }
        self._store[key] = event_data

        return ExternalCalendarEventResult(
            external_event_id=external_event_id,
            etag_or_change_key=new_etag,
            starts_at=appointment.starts_at,
            ends_at=appointment.ends_at,
            summary=event_summary,
            html_link=event_data["html_link"],
            conference_join_url=event_data["conference_url"],
        )

    def delete_event(
        self,
        connection: ExternalCalendarConnection,
        external_event_id: str,
    ) -> bool:
        if self.simulate_error:
            raise AppError(
                code="CALENDAR_PROVIDER_ERROR",
                message="Mock Google Calendar API simulated failure.",
                status_code=502,
            )

        key = self._key(connection.external_calendar_id, external_event_id)
        if key in self._store:
            del self._store[key]
            return True
        return False

    def get_event(
        self,
        connection: ExternalCalendarConnection,
        external_event_id: str,
    ) -> dict[str, Any] | None:
        if self.simulate_error:
            raise AppError(
                code="CALENDAR_PROVIDER_ERROR",
                message="Mock Google Calendar API simulated failure.",
                status_code=502,
            )
        key = self._key(connection.external_calendar_id, external_event_id)
        return self._store.get(key)

    def simulate_external_deletion(
        self,
        calendar_id: str,
        external_event_id: str,
    ) -> None:
        """Simulate an external actor manually deleting the event from Google Calendar."""
        key = self._key(calendar_id, external_event_id)
        if key in self._store:
            del self._store[key]

    def clear_all(self) -> None:
        """Reset mock store for testing."""
        self._store.clear()
        self.simulate_stale_sync = False
        self.simulate_error = False


# Global singleton instance for local/test use
default_mock_calendar_provider = MockGoogleCalendarProvider()
default_mock_meet_provider = MockGoogleMeetProvider()
