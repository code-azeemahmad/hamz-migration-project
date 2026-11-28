from dataclasses import dataclass
from datetime import datetime
from typing import Protocol


@dataclass(frozen=True)
class BusyInterval:
    starts_at: datetime
    ends_at: datetime
    external_event_id: str
    occurrence_key: str


@dataclass(frozen=True)
class ExternalEventResult:
    external_event_id: str
    etag: str
    meet_url: str | None = None


class CalendarProvider(Protocol):
    """Provider-agnostic calendar synchronization contract (Google-only in ODR-004)."""

    provider_name: str

    def fetch_busy_intervals(
        self,
        *,
        calendar_id: str,
        time_min: datetime,
        time_max: datetime,
    ) -> list[BusyInterval]: ...

    def upsert_appointment_event(
        self,
        *,
        calendar_id: str,
        appointment_id: str,
        summary: str,
        starts_at: datetime,
        ends_at: datetime,
        existing_event_id: str | None = None,
    ) -> ExternalEventResult: ...

    def delete_appointment_event(
        self,
        *,
        calendar_id: str,
        external_event_id: str,
    ) -> None: ...
