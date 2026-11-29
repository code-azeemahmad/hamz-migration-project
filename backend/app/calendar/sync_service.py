from datetime import UTC, datetime

from sqlalchemy.orm import Session

from app.calendar.base import CalendarProvider
from app.calendar.mock_google import default_mock_calendar_provider
from app.models.appointments import (
    AppointmentExternalEvent,
    ExternalCalendarConnection,
)
from app.models.enums import AppointmentStatus
from app.repositories.appointment_repo import AppointmentRepository
from app.security.audit import AuditService


class CalendarSyncService:
    """Synchronizes external calendar connections and implements external deletion policy."""

    def __init__(
        self,
        db: Session,
        repo: AppointmentRepository | None = None,
        provider: CalendarProvider | None = None,
    ) -> None:
        self._db = db
        self._repo = repo or AppointmentRepository(db)
        self._provider = provider or default_mock_calendar_provider
        self._audit = AuditService(db)

    def sync_connection(self, connection: ExternalCalendarConnection) -> int:
        """Sync a single external calendar connection. Returns number of recreated events."""
        recreated_count = 0
        now = datetime.now(UTC)

        try:
            # Query confirmed appointments for this consultant
            active_appts = self._repo.list_for_consultant(
                connection.consultant_user_id,
                from_date=now,
            )
            confirmed_appts = [a for a in active_appts if a.status == AppointmentStatus.CONFIRMED]

            for appt in confirmed_appts:
                ext_event = self._repo.get_external_event(appt.id, connection.id)

                if ext_event is None:
                    # New event to be created externally
                    meeting_detail = self._repo.get_meeting_detail(appt.id)
                    meeting_url = meeting_detail.office_location if meeting_detail else None

                    result = self._provider.create_event(
                        connection,
                        appt,
                        meeting_url=meeting_url,
                    )
                    new_ext_event = AppointmentExternalEvent(
                        appointment_id=appt.id,
                        connection_id=connection.id,
                        external_event_id=result.external_event_id,
                        etag_or_change_key=result.etag_or_change_key,
                        sync_state="CREATED",
                        recreation_count=0,
                        last_synced_at=now,
                    )
                    self._repo.save_external_event(new_ext_event)

                else:
                    # Check whether external event still exists in the external calendar
                    existing = self._provider.get_event(connection, ext_event.external_event_id)
                    if existing is None:
                        # ODR-002 Option A: Detected external deletion while CONFIRMED.
                        # Preserve appointment and automatically recreate the event.
                        ext_event.recreation_count += 1
                        meeting_detail = self._repo.get_meeting_detail(appt.id)
                        meeting_url = meeting_detail.office_location if meeting_detail else None

                        new_result = self._provider.create_event(
                            connection,
                            appt,
                            meeting_url=meeting_url,
                        )
                        ext_event.external_event_id = new_result.external_event_id
                        ext_event.etag_or_change_key = new_result.etag_or_change_key
                        ext_event.sync_state = "RECREATED"
                        ext_event.last_synced_at = now
                        self._repo.save_external_event(ext_event)
                        recreated_count += 1

                        self._audit.record(
                            action="CALENDAR_EVENT_RECREATED",
                            resource_type="APPOINTMENT",
                            resource_id=appt.id,
                            outcome="SUCCESS",
                            actor_user_id=None,
                            metadata={
                                "connection_id": str(connection.id),
                                "recreation_count": ext_event.recreation_count,
                                "new_external_event_id": new_result.external_event_id,
                                "reason": "external_event_deleted_while_confirmed",
                            },
                            commit=False,
                        )
                    else:
                        ext_event.last_synced_at = now
                        self._repo.save_external_event(ext_event)

            # Update connection success state
            connection.last_synced_at = now
            connection.consecutive_failures = 0
            connection.sync_status = "ACTIVE"
            connection.last_error_code = None
            self._repo.save_connection(connection)
            self._db.flush()

        except Exception as exc:
            connection.consecutive_failures += 1
            connection.last_error_code = type(exc).__name__
            if connection.consecutive_failures >= 3:
                connection.sync_status = "ERROR"
            self._repo.save_connection(connection)
            self._db.flush()
            raise

        return recreated_count

    def sync_all_connections(self) -> tuple[int, int]:
        """Sync all connections. Returns (connections_synced, events_recreated)."""
        connections = self._repo.list_all_connections()
        synced_count = 0
        total_recreated = 0

        for conn in connections:
            try:
                recreated = self.sync_connection(conn)
                total_recreated += recreated
                synced_count += 1
            except Exception:
                # Continue syncing remaining connections
                continue

        return synced_count, total_recreated
