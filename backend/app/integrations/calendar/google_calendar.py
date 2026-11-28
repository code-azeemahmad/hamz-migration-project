from datetime import datetime
from uuid import uuid4

from app.integrations.calendar.base import BusyInterval, CalendarProvider, ExternalEventResult


class MockGoogleCalendarAdapter(CalendarProvider):
    """Local-only mocked Google Calendar adapter (zero live OAuth or external network calls)."""

    provider_name = "GOOGLE_CALENDAR"

    def __init__(self) -> None:
        self.events: dict[str, dict[str, object]] = {}
        self.busy_intervals: dict[str, list[BusyInterval]] = {}

    def seed_busy_interval(self, calendar_id: str, interval: BusyInterval) -> None:
        self.busy_intervals.setdefault(calendar_id, []).append(interval)

    def fetch_busy_intervals(
        self,
        *,
        calendar_id: str,
        time_min: datetime,
        time_max: datetime,
    ) -> list[BusyInterval]:
        return [
            item
            for item in self.busy_intervals.get(calendar_id, [])
            if item.ends_at > time_min and item.starts_at < time_max
        ]

    def upsert_appointment_event(
        self,
        *,
        calendar_id: str,
        appointment_id: str,
        summary: str,
        starts_at: datetime,
        ends_at: datetime,
        existing_event_id: str | None = None,
    ) -> ExternalEventResult:
        # Enforce data minimization: summary must not carry passport/visa PII.
        event_id = existing_event_id or f"gcal_mock_{uuid4().hex[:12]}"
        etag = f'"mock-etag-{uuid4().hex[:8]}"'
        self.events[event_id] = {
            "calendar_id": calendar_id,
            "appointment_id": appointment_id,
            "summary": summary,
            "starts_at": starts_at,
            "ends_at": ends_at,
            "etag": etag,
        }
        return ExternalEventResult(external_event_id=event_id, etag=etag)

    def delete_appointment_event(
        self,
        *,
        calendar_id: str,
        external_event_id: str,
    ) -> None:
        self.events.pop(external_event_id, None)
