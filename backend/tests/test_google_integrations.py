from datetime import UTC, datetime, timedelta
from uuid import uuid4

from app.integrations.calendar.base import BusyInterval
from app.integrations.calendar.google_calendar import MockGoogleCalendarAdapter
from app.integrations.meetings.google_meet import MockGoogleMeetAdapter
from app.models.appointments import Appointment, ExternalCalendarConnection
from app.models.enums import AppointmentStatus
from app.services.scheduling_service import is_sync_fresh, should_recreate_external_event


def test_mock_google_calendar_busy_and_event_lifecycle() -> None:
    adapter = MockGoogleCalendarAdapter()
    t0 = datetime(2026, 12, 1, 9, 0, tzinfo=UTC)
    t1 = t0 + timedelta(minutes=30)
    adapter.seed_busy_interval(
        "primary@example.test",
        BusyInterval(starts_at=t0, ends_at=t1, external_event_id="ext-1", occurrence_key="occ-1"),
    )

    busy = adapter.fetch_busy_intervals(
        calendar_id="primary@example.test",
        time_min=t0 - timedelta(hours=1),
        time_max=t1 + timedelta(hours=1),
    )
    assert len(busy) == 1
    assert busy[0].external_event_id == "ext-1"

    created = adapter.upsert_appointment_event(
        calendar_id="primary@example.test",
        appointment_id="appt-001",
        summary="HAMZ Consultation — Synthetic Test",
        starts_at=t1 + timedelta(hours=1),
        ends_at=t1 + timedelta(hours=1, minutes=30),
    )
    assert created.external_event_id in adapter.events

    adapter.delete_appointment_event(
        calendar_id="primary@example.test",
        external_event_id=created.external_event_id,
    )
    assert created.external_event_id not in adapter.events


def test_mock_google_meet_auto_and_manual_fallback() -> None:
    auto_adapter = MockGoogleMeetAdapter(meet_permitted=True)
    auto_res = auto_adapter.create_meeting_link(appointment_id=str(uuid4()))
    assert auto_res.provider == "GOOGLE_MEET"
    assert auto_res.join_url is not None
    assert auto_res.is_manual_fallback is False

    restricted_adapter = MockGoogleMeetAdapter(meet_permitted=False)
    fallback_res = restricted_adapter.create_meeting_link(appointment_id=str(uuid4()))
    assert fallback_res.provider == "MANUAL"
    assert fallback_res.join_url is None
    assert fallback_res.is_manual_fallback is True
    assert fallback_res.reason == "google_meet_permission_unavailable"

    manual_res = restricted_adapter.create_meeting_link(
        appointment_id=str(uuid4()),
        manual_url="https://meet.example.test/hamz-room",
    )
    assert manual_res.provider == "MANUAL"
    assert manual_res.join_url == "https://meet.example.test/hamz-room"


def test_fail_closed_sync_freshness_policy() -> None:
    now = datetime(2026, 12, 1, 10, 0, tzinfo=UTC)
    assert is_sync_fresh([], now=now, stale_minutes=15) is False

    active_conn = ExternalCalendarConnection(
        consultant_user_id=uuid4(),
        provider="GOOGLE_CALENDAR",
        external_account_id="acct-1",
        external_calendar_id="cal-1",
        access_token_ciphertext="enc",
        refresh_token_ciphertext="enc",
        kms_key_id="local-mock",
        token_expires_at=now + timedelta(hours=1),
        sync_status="ACTIVE",
        last_synced_at=now - timedelta(minutes=5),
    )
    assert is_sync_fresh([active_conn], now=now, stale_minutes=15) is True

    stale_conn = ExternalCalendarConnection(
        consultant_user_id=uuid4(),
        provider="GOOGLE_CALENDAR",
        external_account_id="acct-1",
        external_calendar_id="cal-2",
        access_token_ciphertext="enc",
        refresh_token_ciphertext="enc",
        kms_key_id="local-mock",
        token_expires_at=now + timedelta(hours=1),
        sync_status="ACTIVE",
        last_synced_at=now - timedelta(minutes=25),
    )
    assert is_sync_fresh([active_conn, stale_conn], now=now, stale_minutes=15) is False


def test_external_deletion_recreation_policy() -> None:
    confirmed = Appointment(
        consultation_type_id=uuid4(),
        status=AppointmentStatus.CONFIRMED,
        starts_at=datetime(2026, 12, 1, 10, 0, tzinfo=UTC),
        ends_at=datetime(2026, 12, 1, 10, 30, tzinfo=UTC),
        applicant_timezone="Asia/Karachi",
    )
    assert should_recreate_external_event(confirmed, hamz_initiated_cancellation=False) is True
    assert should_recreate_external_event(confirmed, hamz_initiated_cancellation=True) is False
