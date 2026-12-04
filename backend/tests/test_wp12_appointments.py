import os
from datetime import UTC, date, datetime, time, timedelta
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

from app.calendar.mock_google import MockGoogleCalendarProvider
from app.calendar.sync_service import CalendarSyncService
from app.core.exceptions import AppError
from app.models.appointments import (
    Appointment,
    ConsultantAvailabilityRule,
    ConsultantBlackout,
    ExternalCalendarConnection,
)
from app.models.enums import AppointmentStatus, MeetingMode, UserStatus
from app.models.identity import Role, SessionRecord, User, UserRole
from app.models.intake import Applicant
from app.repositories.appointment_repo import AppointmentRepository
from app.schemas.appointments import (
    AppointmentBookingRequest,
    AppointmentCancelRequest,
    AppointmentRescheduleRequest,
)
from app.security.passwords import hash_password
from app.security.sessions import SessionService
from app.services.appointment_service import AppointmentService
from app.services.availability_service import AvailabilityService

# Falls back to the guarded disposable test database configured in conftest.py.
DB_URL = os.getenv("MIGRATION_DATABASE_URL") or os.environ["DATABASE_URL"]


def _create_user_with_session(
    db: Session,
    *,
    email: str,
    role_code: str,
    full_name: str | None = None,
    applicant_id: UUID | None = None,
) -> tuple[UUID, str, str]:
    """Helper to create user and session."""
    user = User(
        email=email,
        email_normalized=email.lower(),
        password_hash=hash_password("Valid!Passw0rd#2026"),
        full_name=full_name or f"User {role_code}",
        status=UserStatus.ACTIVE,
    )
    db.add(user)
    db.flush()
    user_id = user.id

    role = db.scalar(select(Role).where(Role.code == role_code))
    assert role is not None, f"Role {role_code} not found."
    db.add(UserRole(user_id=user_id, role_id=role.id))

    if role_code == "applicant" and applicant_id is not None:
        applicant = db.get(Applicant, applicant_id)
        if applicant:
            applicant.user_id = user_id
            db.flush()

    session_svc = SessionService(db)
    issued = session_svc.create_session(
        user_id=user_id,
        ip_hash="test-ip-hash",
        user_agent_hash="test-ua-hash",
    )
    issued.record.mfa_verified = True
    db.commit()

    return user_id, issued.raw_session_token, issued.raw_csrf_token


# ===========================================================================
# 1. Availability & Timezone Tests
# ===========================================================================
def test_slot_generation_and_buffers() -> None:
    engine = create_engine(DB_URL, future=True)
    with Session(engine) as db:
        repo = AppointmentRepository(db)
        avail_svc = AvailabilityService(db, repo)

        # 1. Create unique consultant
        cid = uuid4()
        c_user = User(
            id=cid,
            email=f"cons.{cid.hex[:8]}@example.com",
            email_normalized=f"cons.{cid.hex[:8]}@example.com",
            password_hash=hash_password("Valid!Passw0rd#2026"),
            full_name="Consultant Dr. Melbourne",
            status=UserStatus.ACTIVE,
        )
        db.add(c_user)
        db.flush()

        c_role = db.scalar(select(Role).where(Role.code == "consultant"))
        assert c_role is not None
        db.add(UserRole(user_id=cid, role_id=c_role.id))

        # Add Monday availability: 09:00 - 12:00 Melbourne
        rule = ConsultantAvailabilityRule(
            consultant_user_id=cid,
            iana_timezone="Australia/Melbourne",
            day_of_week=0,  # Monday
            local_start_time=time(9, 0),
            local_end_time=time(12, 0),
            is_active=True,
        )
        repo.create_availability_rule(rule)
        db.commit()

        # Find a future Monday
        target_date = date.today() + timedelta(days=(7 - date.today().weekday()) % 7 or 7)
        c_type = repo.get_consultation_type_by_code("INITIAL_30")
        assert c_type is not None

        # Search slots
        res = avail_svc.get_available_slots(
            consultation_type_id=c_type.id,
            start_date=target_date,
            end_date=target_date,
            applicant_timezone_str="Australia/Melbourne",
            consultant_user_id=cid,
            min_notice_hours=0,
        )

        assert len(res.slots) > 0
        # Each slot is 30 mins
        for s in res.slots:
            assert s.duration_minutes == 30
            assert s.consultant_user_id == cid


def test_timezone_dst_transitions() -> None:
    """Verify zoneinfo handles Melbourne AEDT (UTC+11) vs AEST (UTC+10) without fixed offsets."""
    engine = create_engine(DB_URL, future=True)
    with Session(engine) as db:
        repo = AppointmentRepository(db)
        avail_svc = AvailabilityService(db, repo)

        cid = uuid4()
        c_user = User(
            id=cid,
            email=f"dst.cons.{cid.hex[:8]}@example.com",
            email_normalized=f"dst.cons.{cid.hex[:8]}@example.com",
            password_hash=hash_password("Valid!Passw0rd#2026"),
            full_name="DST Consultant",
            status=UserStatus.ACTIVE,
        )
        db.add(c_user)
        db.flush()
        c_role = db.scalar(select(Role).where(Role.code == "consultant"))
        assert c_role is not None
        db.add(UserRole(user_id=cid, role_id=c_role.id))

        # Availability on Friday 09:00 - 11:00
        rule = ConsultantAvailabilityRule(
            consultant_user_id=cid,
            iana_timezone="Australia/Melbourne",
            day_of_week=4,  # Friday
            local_start_time=time(9, 0),
            local_end_time=time(11, 0),
            is_active=True,
        )
        repo.create_availability_rule(rule)
        db.commit()

        c_type = repo.get_consultation_type_by_code("INITIAL_30")
        assert c_type is not None

        # 1. Test summer date (AEDT: UTC+11) e.g., 2027-01-15 (Friday)
        summer_date = date(2027, 1, 15)
        summer_slots = avail_svc.get_available_slots(
            consultation_type_id=c_type.id,
            start_date=summer_date,
            end_date=summer_date,
            applicant_timezone_str="Australia/Melbourne",
            consultant_user_id=cid,
            min_notice_hours=0,
        )
        assert len(summer_slots.slots) > 0
        first_summer = summer_slots.slots[0]
        # 09:00 AEDT = 22:00 UTC previous day (UTC+11)
        assert first_summer.starts_at.hour == 22
        assert first_summer.starts_at.day == 14

        # 2. Test winter date (AEST: UTC+10) e.g., 2027-07-16 (Friday)
        winter_date = date(2027, 7, 16)
        winter_slots = avail_svc.get_available_slots(
            consultation_type_id=c_type.id,
            start_date=winter_date,
            end_date=winter_date,
            applicant_timezone_str="Australia/Melbourne",
            consultant_user_id=cid,
            min_notice_hours=0,
        )
        assert len(winter_slots.slots) > 0
        first_winter = winter_slots.slots[0]
        # 09:00 AEST = 23:00 UTC previous day (UTC+10)
        assert first_winter.starts_at.hour == 23
        assert first_winter.starts_at.day == 15


def test_fail_closed_calendar_sync_policy() -> None:
    """Fail-closed policy: If consultant external calendar is stale or in ERROR, omit slots."""
    engine = create_engine(DB_URL, future=True)
    with Session(engine) as db:
        repo = AppointmentRepository(db)
        avail_svc = AvailabilityService(db, repo)

        cid = uuid4()
        c_user = User(
            id=cid,
            email=f"sync.cons.{cid.hex[:8]}@example.com",
            email_normalized=f"sync.cons.{cid.hex[:8]}@example.com",
            password_hash=hash_password("Valid!Passw0rd#2026"),
            full_name="Sync Failure Consultant",
            status=UserStatus.ACTIVE,
        )
        db.add(c_user)
        db.flush()
        c_role = db.scalar(select(Role).where(Role.code == "consultant"))
        assert c_role is not None
        db.add(UserRole(user_id=cid, role_id=c_role.id))

        target_date = date.today() + timedelta(days=10)
        dow = target_date.weekday()

        rule = ConsultantAvailabilityRule(
            consultant_user_id=cid,
            iana_timezone="Australia/Melbourne",
            day_of_week=dow,
            local_start_time=time(9, 0),
            local_end_time=time(17, 0),
            is_active=True,
        )
        repo.create_availability_rule(rule)

        # Add stale connection (> 15 mins)
        now = datetime.now(UTC)
        conn = ExternalCalendarConnection(
            consultant_user_id=cid,
            provider="GOOGLE_CALENDAR",
            external_account_id="user@example.com",
            external_calendar_id="primary",
            access_token_ciphertext="cipher",
            refresh_token_ciphertext="cipher",
            kms_key_id="local",
            token_expires_at=now + timedelta(hours=1),
            sync_status="ACTIVE",
            last_synced_at=now - timedelta(minutes=45),  # STALE!
            consecutive_failures=0,
        )
        repo.save_connection(conn)
        db.commit()

        c_type = repo.get_consultation_type_by_code("INITIAL_30")
        assert c_type is not None

        # Fail closed check: Expect NO slots
        res = avail_svc.get_available_slots(
            consultation_type_id=c_type.id,
            start_date=target_date,
            end_date=target_date,
            consultant_user_id=cid,
            min_notice_hours=0,
        )
        assert len(res.slots) == 0

        # Now update connection to fresh
        conn.last_synced_at = now - timedelta(minutes=2)
        repo.save_connection(conn)
        db.commit()

        res_fresh = avail_svc.get_available_slots(
            consultation_type_id=c_type.id,
            start_date=target_date,
            end_date=target_date,
            consultant_user_id=cid,
            min_notice_hours=0,
        )
        assert len(res_fresh.slots) > 0


# ===========================================================================
# 2. Booking Engine, GiST Exclusion, & Concurrency Tests
# ===========================================================================
def test_appointment_booking_and_idempotency() -> None:
    engine = create_engine(DB_URL, future=True)
    with Session(engine) as db:
        repo = AppointmentRepository(db)
        service = AppointmentService(db, repo)

        cid = uuid4()
        c_user = User(
            id=cid,
            email=f"book.cons.{cid.hex[:8]}@example.com",
            email_normalized=f"book.cons.{cid.hex[:8]}@example.com",
            password_hash=hash_password("Valid!Passw0rd#2026"),
            full_name="Booking Consultant",
            status=UserStatus.ACTIVE,
        )
        db.add(c_user)
        db.flush()
        c_role = db.scalar(select(Role).where(Role.code == "consultant"))
        assert c_role is not None
        db.add(UserRole(user_id=cid, role_id=c_role.id))

        app_id, session_tok, csrf_tok = _create_user_with_session(
            db, email=f"app.book.{uuid4().hex[:8]}@example.com", role_code="applicant"
        )
        user = db.get(User, app_id)
        assert user is not None
        sess_rec = db.scalar(select(SessionRecord).where(SessionRecord.user_id == app_id))
        assert sess_rec is not None

        from app.security.rbac import AuthenticatedPrincipal

        principal = AuthenticatedPrincipal(
            user=user,
            session=sess_rec,
            roles=frozenset({"applicant"}),
            permissions=frozenset({"appointment:manage", "appointment:read"}),
            applicant_id=None,
            correlation_id=uuid4(),
            ip_hash="test-ip",
        )

        c_type = repo.get_consultation_type_by_code("INITIAL_30")
        assert c_type is not None

        start_time = datetime.now(UTC) + timedelta(days=2)
        start_time = start_time.replace(minute=0, second=0, microsecond=0)
        idem_key = f"idem-{uuid4().hex}"

        req = AppointmentBookingRequest(
            consultation_type_id=c_type.id,
            consultant_user_id=cid,
            starts_at=start_time,
            applicant_timezone="Australia/Melbourne",
            meeting_mode=MeetingMode.ONLINE_VIDEO,
            idempotency_key=idem_key,
        )

        # 1. Initial booking
        booked = service.book_appointment(req, principal)
        assert booked.status == AppointmentStatus.CONFIRMED
        assert booked.starts_at == start_time
        assert booked.meeting_details is not None
        assert booked.meeting_details.join_url is not None
        assert "meet.google.com" in booked.meeting_details.join_url

        # 2. Idempotent duplicate booking
        duplicate = service.book_appointment(req, principal)
        assert duplicate.id == booked.id
        db.commit()


def test_gist_exclusion_double_booking_conflict() -> None:
    """PostgreSQL ex_appointments_no_buffered_overlap GiST exclusion constraint test."""
    engine = create_engine(DB_URL, future=True)
    with Session(engine) as db:
        repo = AppointmentRepository(db)
        service = AppointmentService(db, repo)

        cid = uuid4()
        c_user = User(
            id=cid,
            email=f"gist.cons.{cid.hex[:8]}@example.com",
            email_normalized=f"gist.cons.{cid.hex[:8]}@example.com",
            password_hash=hash_password("Valid!Passw0rd#2026"),
            full_name="GiST Consultant",
            status=UserStatus.ACTIVE,
        )
        db.add(c_user)
        db.flush()
        c_role = db.scalar(select(Role).where(Role.code == "consultant"))
        assert c_role is not None
        db.add(UserRole(user_id=cid, role_id=c_role.id))

        app_id, _, _ = _create_user_with_session(
            db, email=f"app.gist.{uuid4().hex[:8]}@example.com", role_code="applicant"
        )
        user = db.get(User, app_id)
        assert user is not None
        sess_rec = db.scalar(select(SessionRecord).where(SessionRecord.user_id == app_id))
        assert sess_rec is not None

        from app.security.rbac import AuthenticatedPrincipal

        principal = AuthenticatedPrincipal(
            user=user,
            session=sess_rec,
            roles=frozenset({"applicant"}),
            permissions=frozenset({"appointment:manage", "appointment:read"}),
            applicant_id=None,
            correlation_id=uuid4(),
            ip_hash="test-ip",
        )

        c_type = repo.get_consultation_type_by_code("INITIAL_30")  # 30m duration, 15m post buffer
        assert c_type is not None

        start_time = datetime.now(UTC) + timedelta(days=3)
        start_time = start_time.replace(minute=0, second=0, microsecond=0)

        # 1. Book first appointment (10:00 - 10:30, effective end 10:45)
        req1 = AppointmentBookingRequest(
            consultation_type_id=c_type.id,
            consultant_user_id=cid,
            starts_at=start_time,
            applicant_timezone="Australia/Melbourne",
        )
        service.book_appointment(req1, principal)
        db.commit()

        # 2. Attempt overlapping booking (e.g. at 10:15 - 10:45) -> Direct overlap
        req2 = AppointmentBookingRequest(
            consultation_type_id=c_type.id,
            consultant_user_id=cid,
            starts_at=start_time + timedelta(minutes=15),
            applicant_timezone="Australia/Melbourne",
        )
        with pytest.raises(AppError) as exc_info:
            service.book_appointment(req2, principal)
        assert exc_info.value.status_code == 409
        assert exc_info.value.code == "BOOKING_CONFLICT"

        # 3. Buffer collision (10:30 - 11:00) overlaps with 15m post-buffer [10:30-10:45]
        req3 = AppointmentBookingRequest(
            consultation_type_id=c_type.id,
            consultant_user_id=cid,
            starts_at=start_time + timedelta(minutes=30),
            applicant_timezone="Australia/Melbourne",
        )
        with pytest.raises(AppError) as exc_info2:
            service.book_appointment(req3, principal)
        assert exc_info2.value.status_code == 409
        assert exc_info2.value.code == "BOOKING_CONFLICT"


# ===========================================================================
# 3. Cancellation, Rescheduling, & 24-Hour Notice Rule Tests
# ===========================================================================
def test_self_service_24h_cancellation_enforcement() -> None:
    """Enforce strict 24-hour notice backend rule: applicants cannot cancel < 24h."""
    engine = create_engine(DB_URL, future=True)
    with Session(engine) as db:
        repo = AppointmentRepository(db)
        service = AppointmentService(db, repo)

        cid = uuid4()
        c_user = User(
            id=cid,
            email=f"cancel.cons.{cid.hex[:8]}@example.com",
            email_normalized=f"cancel.cons.{cid.hex[:8]}@example.com",
            password_hash=hash_password("Valid!Passw0rd#2026"),
            full_name="Cancel Consultant",
            status=UserStatus.ACTIVE,
        )
        db.add(c_user)
        db.flush()
        c_role = db.scalar(select(Role).where(Role.code == "consultant"))
        assert c_role is not None
        db.add(UserRole(user_id=cid, role_id=c_role.id))

        app_id, _, _ = _create_user_with_session(
            db, email=f"app.cancel.{uuid4().hex[:8]}@example.com", role_code="applicant"
        )
        user = db.get(User, app_id)
        assert user is not None
        sess_rec = db.scalar(select(SessionRecord).where(SessionRecord.user_id == app_id))
        assert sess_rec is not None

        from app.security.rbac import AuthenticatedPrincipal

        # Create applicant profile
        applicant = Applicant(
            user_id=user.id,
            email_normalized=user.email,
            full_name=user.full_name,
        )
        db.add(applicant)
        db.flush()

        principal = AuthenticatedPrincipal(
            user=user,
            session=sess_rec,
            roles=frozenset({"applicant"}),
            permissions=frozenset({"appointment:manage", "appointment:read"}),
            applicant_id=applicant.id,
            correlation_id=uuid4(),
            ip_hash="test-ip",
        )

        c_type = repo.get_consultation_type_by_code("INITIAL_30")
        assert c_type is not None

        # 1. Appointment scheduled in 10 hours (< 24h)
        appt_late = Appointment(
            applicant_id=applicant.id,
            consultant_user_id=cid,
            consultation_type_id=c_type.id,
            status=AppointmentStatus.CONFIRMED,
            starts_at=datetime.now(UTC) + timedelta(hours=10),
            ends_at=datetime.now(UTC) + timedelta(hours=10, minutes=30),
            effective_starts_at=datetime.now(UTC) + timedelta(hours=10),
            effective_ends_at=datetime.now(UTC) + timedelta(hours=10, minutes=45),
            applicant_timezone="Australia/Melbourne",
            consultant_timezone="Australia/Melbourne",
            meeting_mode=MeetingMode.ONLINE_VIDEO,
        )
        repo.create_appointment(appt_late)
        db.commit()

        # Late cancellation attempt -> Expect 422 LATE_CANCELLATION_DISALLOWED
        cancel_req = AppointmentCancelRequest(reason="Cannot make it")
        with pytest.raises(AppError) as exc_info:
            service.cancel_appointment(appt_late.id, cancel_req, principal)
        assert exc_info.value.status_code == 422
        assert exc_info.value.code == "LATE_CANCELLATION_DISALLOWED"

        # 2. Appointment scheduled in 48 hours (> 24h)
        appt_valid = Appointment(
            applicant_id=applicant.id,
            consultant_user_id=cid,
            consultation_type_id=c_type.id,
            status=AppointmentStatus.CONFIRMED,
            starts_at=datetime.now(UTC) + timedelta(hours=48),
            ends_at=datetime.now(UTC) + timedelta(hours=48, minutes=30),
            effective_starts_at=datetime.now(UTC) + timedelta(hours=48),
            effective_ends_at=datetime.now(UTC) + timedelta(hours=48, minutes=45),
            applicant_timezone="Australia/Melbourne",
            consultant_timezone="Australia/Melbourne",
            meeting_mode=MeetingMode.ONLINE_VIDEO,
        )
        repo.create_appointment(appt_valid)
        db.commit()

        # Cancellation outside 24h -> Succeeds
        cancelled = service.cancel_appointment(appt_valid.id, cancel_req, principal)
        assert cancelled.status == AppointmentStatus.CANCELLED

        # 3. Staff override: Admin cancelling late appointment (< 24h) succeeds
        admin_id, _, _ = _create_user_with_session(
            db, email=f"admin.cancel.{uuid4().hex[:8]}@example.com", role_code="super_admin"
        )
        admin_user = db.get(User, admin_id)
        assert admin_user is not None
        admin_sess = db.scalar(select(SessionRecord).where(SessionRecord.user_id == admin_id))
        assert admin_sess is not None

        admin_principal = AuthenticatedPrincipal(
            user=admin_user,
            session=admin_sess,
            roles=frozenset({"super_admin"}),
            permissions=frozenset({"appointment:manage", "appointment:read"}),
            applicant_id=None,
            correlation_id=uuid4(),
            ip_hash="admin-ip",
        )

        admin_cancelled = service.cancel_appointment(appt_late.id, cancel_req, admin_principal)
        assert admin_cancelled.status == AppointmentStatus.CANCELLED


def test_self_service_24h_rescheduling_enforcement() -> None:
    """Enforce strict 24-hour notice backend rule: applicants cannot reschedule < 24h."""
    engine = create_engine(DB_URL, future=True)
    with Session(engine) as db:
        repo = AppointmentRepository(db)
        service = AppointmentService(db, repo)

        cid = uuid4()
        c_user = User(
            id=cid,
            email=f"resched.cons.{cid.hex[:8]}@example.com",
            email_normalized=f"resched.cons.{cid.hex[:8]}@example.com",
            password_hash=hash_password("Valid!Passw0rd#2026"),
            full_name="Resched Consultant",
            status=UserStatus.ACTIVE,
        )
        db.add(c_user)
        db.flush()
        c_role = db.scalar(select(Role).where(Role.code == "consultant"))
        assert c_role is not None
        db.add(UserRole(user_id=cid, role_id=c_role.id))

        app_id, _, _ = _create_user_with_session(
            db, email=f"app.resched.{uuid4().hex[:8]}@example.com", role_code="applicant"
        )
        user = db.get(User, app_id)
        assert user is not None
        sess_rec = db.scalar(select(SessionRecord).where(SessionRecord.user_id == app_id))
        assert sess_rec is not None

        from app.security.rbac import AuthenticatedPrincipal

        applicant = Applicant(
            user_id=user.id,
            email_normalized=user.email,
            full_name=user.full_name,
        )
        db.add(applicant)
        db.flush()

        principal = AuthenticatedPrincipal(
            user=user,
            session=sess_rec,
            roles=frozenset({"applicant"}),
            permissions=frozenset({"appointment:reschedule", "appointment:read"}),
            applicant_id=applicant.id,
            correlation_id=uuid4(),
            ip_hash="test-ip",
        )

        c_type = repo.get_consultation_type_by_code("INITIAL_30")
        assert c_type is not None

        # 1. Appointment scheduled in 6 hours (< 24h)
        appt_late = Appointment(
            applicant_id=applicant.id,
            consultant_user_id=cid,
            consultation_type_id=c_type.id,
            status=AppointmentStatus.CONFIRMED,
            starts_at=datetime.now(UTC) + timedelta(hours=6),
            ends_at=datetime.now(UTC) + timedelta(hours=6, minutes=30),
            effective_starts_at=datetime.now(UTC) + timedelta(hours=6),
            effective_ends_at=datetime.now(UTC) + timedelta(hours=6, minutes=45),
            applicant_timezone="Australia/Melbourne",
            consultant_timezone="Australia/Melbourne",
            meeting_mode=MeetingMode.ONLINE_VIDEO,
        )
        repo.create_appointment(appt_late)
        db.commit()

        # Reschedule attempt on late appointment -> Expect 422 LATE_RESCHEDULE_DISALLOWED
        resched_req = AppointmentRescheduleRequest(
            new_starts_at=datetime.now(UTC) + timedelta(days=5),
            reason="Rescheduling to next week",
        )
        with pytest.raises(AppError) as exc_info:
            service.reschedule_appointment(appt_late.id, resched_req, principal)
        assert exc_info.value.status_code == 422
        assert exc_info.value.code == "LATE_RESCHEDULE_DISALLOWED"

        # 2. Appointment scheduled in 72 hours (> 24h)
        appt_valid = Appointment(
            applicant_id=applicant.id,
            consultant_user_id=cid,
            consultation_type_id=c_type.id,
            status=AppointmentStatus.CONFIRMED,
            starts_at=datetime.now(UTC) + timedelta(hours=72),
            ends_at=datetime.now(UTC) + timedelta(hours=72, minutes=30),
            effective_starts_at=datetime.now(UTC) + timedelta(hours=72),
            effective_ends_at=datetime.now(UTC) + timedelta(hours=72, minutes=45),
            applicant_timezone="Australia/Melbourne",
            consultant_timezone="Australia/Melbourne",
            meeting_mode=MeetingMode.ONLINE_VIDEO,
        )
        repo.create_appointment(appt_valid)
        db.commit()

        # Reschedule succeeds
        rescheduled = service.reschedule_appointment(appt_valid.id, resched_req, principal)
        assert rescheduled.starts_at == resched_req.new_starts_at


# ===========================================================================
# 4. Outbox & Calendar Sync Recreation Policy Tests
# ===========================================================================
def test_calendar_sync_and_external_deletion_recreation() -> None:
    """ODR-002: Detect external deletion while CONFIRMED, preserve and recreate."""
    engine = create_engine(DB_URL, future=True)
    with Session(engine) as db:
        repo = AppointmentRepository(db)
        mock_cal = MockGoogleCalendarProvider()
        sync_svc = CalendarSyncService(db, repo, provider=mock_cal)

        cid = uuid4()
        c_user = User(
            id=cid,
            email=f"recreate.cons.{cid.hex[:8]}@example.com",
            email_normalized=f"recreate.cons.{cid.hex[:8]}@example.com",
            password_hash=hash_password("Valid!Passw0rd#2026"),
            full_name="Recreate Consultant",
            status=UserStatus.ACTIVE,
        )
        db.add(c_user)
        db.flush()
        c_role = db.scalar(select(Role).where(Role.code == "consultant"))
        assert c_role is not None
        db.add(UserRole(user_id=cid, role_id=c_role.id))

        now = datetime.now(UTC)
        conn = ExternalCalendarConnection(
            consultant_user_id=cid,
            provider="GOOGLE_CALENDAR",
            external_account_id="cons@hamz.example.test",
            external_calendar_id="primary-cal",
            is_write_target=True,
            is_conflict_source=True,
            access_token_ciphertext="cipher",
            refresh_token_ciphertext="cipher",
            kms_key_id="local",
            token_expires_at=now + timedelta(hours=1),
            sync_status="ACTIVE",
            last_synced_at=now - timedelta(minutes=5),
            consecutive_failures=0,
        )
        repo.save_connection(conn)

        c_type = repo.get_consultation_type_by_code("INITIAL_30")
        assert c_type is not None

        # Confirmed appointment in the future
        appt = Appointment(
            consultant_user_id=cid,
            consultation_type_id=c_type.id,
            status=AppointmentStatus.CONFIRMED,
            starts_at=now + timedelta(days=4),
            ends_at=now + timedelta(days=4, minutes=30),
            effective_starts_at=now + timedelta(days=4),
            effective_ends_at=now + timedelta(days=4, minutes=45),
            applicant_timezone="Australia/Melbourne",
            consultant_timezone="Australia/Melbourne",
            meeting_mode=MeetingMode.ONLINE_VIDEO,
        )
        repo.create_appointment(appt)
        db.commit()

        # Step 1: Initial Sync creates external event
        recreated_1 = sync_svc.sync_connection(conn)
        assert recreated_1 == 0
        ext_evt = repo.get_external_event(appt.id, conn.id)
        assert ext_evt is not None
        assert ext_evt.sync_state == "CREATED"
        orig_ext_id = ext_evt.external_event_id

        # Step 2: Consultant manually deletes external event in Google Calendar
        mock_cal.simulate_external_deletion(conn.external_calendar_id, orig_ext_id)
        assert mock_cal.get_event(conn, orig_ext_id) is None

        # Step 3: Run sync again -> Detects deletion, preserves CONFIRMED appointment, and recreates
        recreated_2 = sync_svc.sync_connection(conn)
        assert recreated_2 == 1

        # Verify recreation
        ext_evt_recreated = repo.get_external_event(appt.id, conn.id)
        assert ext_evt_recreated is not None
        assert ext_evt_recreated.sync_state == "RECREATED"
        assert ext_evt_recreated.recreation_count == 1
        assert ext_evt_recreated.external_event_id != orig_ext_id
        # Appointment remains CONFIRMED
        appt_fresh = repo.get_appointment(appt.id)
        assert appt_fresh is not None
        assert appt_fresh.status == AppointmentStatus.CONFIRMED


# ===========================================================================
# 5. Full REST API & RBAC Integration Tests
# ===========================================================================
def test_appointment_rest_api_endpoints(client: TestClient) -> None:
    engine = create_engine(DB_URL, future=True)
    with Session(engine) as db:
        # 1. Public discovery endpoints
        types_res = client.get("/api/v1/public/booking/consultation-types")
        assert types_res.status_code == 200
        types_data = types_res.json()
        assert len(types_data) >= 2
        type_id = types_data[0]["id"]

        # 2. Public slots endpoint
        today = date.today()
        end_day = today + timedelta(days=7)
        slots_url = (
            f"/api/v1/public/booking/slots?consultation_type_id={type_id}"
            f"&start_date={today.isoformat()}&end_date={end_day.isoformat()}"
            "&timezone=Australia/Melbourne"
        )
        slots_res = client.get(slots_url)
        assert slots_res.status_code == 200
        assert "slots" in slots_res.json()

        # 3. Applicant booking endpoint with dedicated consultant
        cid = uuid4()
        c_user = User(
            id=cid,
            email=f"api.cons.{cid.hex[:8]}@example.com",
            email_normalized=f"api.cons.{cid.hex[:8]}@example.com",
            password_hash=hash_password("Valid!Passw0rd#2026"),
            full_name="API Consultant",
            status=UserStatus.ACTIVE,
        )
        db.add(c_user)
        db.flush()
        c_role = db.scalar(select(Role).where(Role.code == "consultant"))
        assert c_role is not None
        db.add(UserRole(user_id=cid, role_id=c_role.id))
        db.commit()

        app_id, session_tok, csrf_tok = _create_user_with_session(
            db, email=f"api.app.{uuid4().hex[:8]}@example.com", role_code="applicant"
        )
        client.cookies.set("hamz_session", session_tok)
        headers = {"X-CSRF-Token": csrf_tok}

        future_start = (datetime.now(UTC) + timedelta(days=6)).replace(
            minute=0, second=0, microsecond=0
        )
        book_res = client.post(
            "/api/v1/applicant/appointments/book",
            json={
                "consultation_type_id": type_id,
                "consultant_user_id": str(cid),
                "starts_at": future_start.isoformat(),
                "applicant_timezone": "Australia/Melbourne",
                "meeting_mode": "ONLINE_VIDEO",
            },
            headers=headers,
        )
        assert book_res.status_code == 201
        appt_data = book_res.json()
        appt_id = appt_data["id"]

        # 4. Applicant list appointments
        list_res = client.get("/api/v1/applicant/appointments", headers=headers)
        assert list_res.status_code == 200
        assert any(a["id"] == appt_id for a in list_res.json())

        # 5. Admin override endpoint
        admin_id, admin_tok, admin_csrf = _create_user_with_session(
            db, email=f"api.admin.{uuid4().hex[:8]}@example.com", role_code="super_admin"
        )
        client.cookies.set("hamz_session", admin_tok)
        admin_headers = {"X-CSRF-Token": admin_csrf}

        override_res = client.post(
            f"/api/v1/admin/appointments/{appt_id}/override",
            json={
                "manual_meeting_url": "https://meet.google.com/xyz-abcd-efg",
                "office_location": "Level 26, 360 Collins St, Melbourne VIC 3000",
                "reason": "Administrative link override for VIP client",
            },
            headers=admin_headers,
        )
        assert override_res.status_code == 200
        assert (
            override_res.json()["meeting_details"]["join_url"]
            == "https://meet.google.com/xyz-abcd-efg"
        )

        # 6. Admin sync status and trigger
        sync_status_res = client.get(
            "/api/v1/admin/appointments/sync-status", headers=admin_headers
        )
        assert sync_status_res.status_code == 200

        sync_trigger_res = client.post(
            "/api/v1/admin/appointments/sync-trigger", headers=admin_headers
        )
        assert sync_trigger_res.status_code == 200
        assert sync_trigger_res.json()["status"] == "OK"


# ===========================================================================
# 6. WP12B Targeted Remediation Tests
# ===========================================================================
def test_consultant_scoping_and_meeting_url_security() -> None:
    """DEF-WP12-01 & DEF-WP12-02: Scoped consultant access and meeting URL protection."""
    from app.security.rbac import AuthenticatedPrincipal

    engine = create_engine(DB_URL, future=True)
    with Session(engine) as db:
        repo = AppointmentRepository(db)
        service = AppointmentService(db, repo)

        # 1. Create Consultant A and Consultant B
        cid_a, _, _ = _create_user_with_session(
            db, email=f"cons.a.{uuid4().hex[:8]}@example.com", role_code="consultant"
        )
        cid_b, _, _ = _create_user_with_session(
            db, email=f"cons.b.{uuid4().hex[:8]}@example.com", role_code="consultant"
        )

        # Add daily availability rules for Consultant A
        for dow in range(7):
            repo.create_availability_rule(
                ConsultantAvailabilityRule(
                    consultant_user_id=cid_a,
                    iana_timezone="Australia/Melbourne",
                    day_of_week=dow,
                    local_start_time=time(8, 0),
                    local_end_time=time(18, 0),
                    is_active=True,
                )
            )

        # 2. Create Applicant 1 and Applicant 2
        uid_app1, _, _ = _create_user_with_session(
            db, email=f"app.1.{uuid4().hex[:8]}@example.com", role_code="applicant"
        )
        applicant1 = Applicant(
            user_id=uid_app1,
            email_normalized=f"app.1.{uid_app1.hex[:8]}@example.com",
            full_name="Applicant One",
        )
        db.add(applicant1)

        uid_app2, _, _ = _create_user_with_session(
            db, email=f"app.2.{uuid4().hex[:8]}@example.com", role_code="applicant"
        )
        applicant2 = Applicant(
            user_id=uid_app2,
            email_normalized=f"app.2.{uid_app2.hex[:8]}@example.com",
            full_name="Applicant Two",
        )
        db.add(applicant2)

        # 3. Create Operations Staff
        uid_ops, _, _ = _create_user_with_session(
            db, email=f"ops.{uuid4().hex[:8]}@example.com", role_code="operations_staff"
        )
        db.flush()

        # Build AuthenticatedPrincipal objects
        user_ca = db.get(User, cid_a)
        user_cb = db.get(User, cid_b)
        user_a1 = db.get(User, uid_app1)
        user_a2 = db.get(User, uid_app2)
        user_ops = db.get(User, uid_ops)

        sess_ca = db.scalar(select(SessionRecord).where(SessionRecord.user_id == cid_a))
        sess_cb = db.scalar(select(SessionRecord).where(SessionRecord.user_id == cid_b))
        sess_a1 = db.scalar(select(SessionRecord).where(SessionRecord.user_id == uid_app1))
        sess_a2 = db.scalar(select(SessionRecord).where(SessionRecord.user_id == uid_app2))
        sess_ops = db.scalar(select(SessionRecord).where(SessionRecord.user_id == uid_ops))

        assert (
            user_ca
            and user_cb
            and user_a1
            and user_a2
            and user_ops
            and sess_ca
            and sess_cb
            and sess_a1
            and sess_a2
            and sess_ops
        )

        p_cons_a = AuthenticatedPrincipal(
            user=user_ca,
            session=sess_ca,
            roles=frozenset({"consultant"}),
            permissions=frozenset(
                {"appointment:read", "appointment:manage", "appointment:reschedule"}
            ),
            applicant_id=None,
            correlation_id=uuid4(),
            ip_hash="ip-ca",
        )
        p_cons_b = AuthenticatedPrincipal(
            user=user_cb,
            session=sess_cb,
            roles=frozenset({"consultant"}),
            permissions=frozenset(
                {"appointment:read", "appointment:manage", "appointment:reschedule"}
            ),
            applicant_id=None,
            correlation_id=uuid4(),
            ip_hash="ip-cb",
        )
        p_app1 = AuthenticatedPrincipal(
            user=user_a1,
            session=sess_a1,
            roles=frozenset({"applicant"}),
            permissions=frozenset(
                {"appointment:read", "appointment:manage", "appointment:reschedule"}
            ),
            applicant_id=applicant1.id,
            correlation_id=uuid4(),
            ip_hash="ip-a1",
        )
        p_app2 = AuthenticatedPrincipal(
            user=user_a2,
            session=sess_a2,
            roles=frozenset({"applicant"}),
            permissions=frozenset(
                {"appointment:read", "appointment:manage", "appointment:reschedule"}
            ),
            applicant_id=applicant2.id,
            correlation_id=uuid4(),
            ip_hash="ip-a2",
        )
        p_ops = AuthenticatedPrincipal(
            user=user_ops,
            session=sess_ops,
            roles=frozenset({"operations_staff"}),
            permissions=frozenset({"appointment:read", "appointment:manage"}),
            applicant_id=None,
            correlation_id=uuid4(),
            ip_hash="ip-ops",
        )

        # 4. Book appointment assigned to Consultant A and Applicant 1
        c_type = repo.get_consultation_type_by_code("INITIAL_30")
        assert c_type is not None

        start_time = datetime.now(UTC) + timedelta(days=3)
        start_time = start_time.replace(hour=1, minute=0, second=0, microsecond=0)

        booked = service.book_appointment(
            AppointmentBookingRequest(
                consultation_type_id=c_type.id,
                consultant_user_id=cid_a,
                starts_at=start_time,
                applicant_timezone="Australia/Melbourne",
                meeting_mode=MeetingMode.ONLINE_VIDEO,
            ),
            p_app1,
        )
        appt_id = booked.id

        # Verification 1: Consultant A (assigned) views appointment -> decrypted join_url
        res_ca = service.get_appointment(appt_id, p_cons_a)
        assert res_ca.id == appt_id
        assert res_ca.meeting_details is not None
        assert res_ca.meeting_details.join_url is not None
        assert "meet.google.com" in res_ca.meeting_details.join_url

        # Verification 2: Consultant B (unassigned) views appointment -> 403 FORBIDDEN
        with pytest.raises(AppError) as exc_cb:
            service.get_appointment(appt_id, p_cons_b)
        assert exc_cb.value.status_code == 403
        assert exc_cb.value.code == "FORBIDDEN"

        # Verification 3: Applicant 2 (cross-applicant) views appointment -> 403 FORBIDDEN
        with pytest.raises(AppError) as exc_a2:
            service.get_appointment(appt_id, p_app2)
        assert exc_a2.value.status_code == 403

        # Verification 4: Consultant B attempts cancellation -> 403 FORBIDDEN
        with pytest.raises(AppError) as exc_cb_cancel:
            service.cancel_appointment(
                appt_id,
                AppointmentCancelRequest(reason="Unauthorized cancellation attempt"),
                p_cons_b,
            )
        assert exc_cb_cancel.value.status_code == 403

        # Verification 5: Consultant B attempts reschedule -> 403 FORBIDDEN
        new_slot = start_time + timedelta(hours=2)
        with pytest.raises(AppError) as exc_cb_resched:
            service.reschedule_appointment(
                appt_id,
                AppointmentRescheduleRequest(
                    new_starts_at=new_slot, reason="Unassigned reschedule"
                ),
                p_cons_b,
            )
        assert exc_cb_resched.value.status_code == 403

        # Verification 6: Operations staff has global view access -> 200 OK
        res_ops = service.get_appointment(appt_id, p_ops)
        assert res_ops.id == appt_id

        # Verification 7: Consultant A (assigned) reschedules -> 200 OK
        res_resched = service.reschedule_appointment(
            appt_id,
            AppointmentRescheduleRequest(
                new_starts_at=new_slot, reason="Rescheduled by assigned consultant"
            ),
            p_cons_a,
        )
        assert res_resched.starts_at == new_slot

        # Verification 8: Consultant A (assigned) cancels -> 200 OK
        res_cancel = service.cancel_appointment(
            appt_id,
            AppointmentCancelRequest(reason="Cancelled by assigned consultant"),
            p_cons_a,
        )
        assert res_cancel.status == AppointmentStatus.CANCELLED


def test_safe_consultant_selection_and_validation() -> None:
    """DEF-WP12-04: Deterministic, transaction-safe consultant selection and availability checks."""
    from app.security.rbac import AuthenticatedPrincipal

    engine = create_engine(DB_URL, future=True)
    with Session(engine) as db:
        repo = AppointmentRepository(db)
        service = AppointmentService(db, repo)

        cid_x, _, _ = _create_user_with_session(
            db, email=f"cons.x.{uuid4().hex[:8]}@example.com", role_code="consultant"
        )
        cid_y, _, _ = _create_user_with_session(
            db, email=f"cons.y.{uuid4().hex[:8]}@example.com", role_code="consultant"
        )
        app_uid, _, _ = _create_user_with_session(
            db, email=f"app.select.{uuid4().hex[:8]}@example.com", role_code="applicant"
        )
        applicant = Applicant(
            user_id=app_uid,
            email_normalized=f"app.select.{app_uid.hex[:8]}@example.com",
            full_name="Selection Applicant",
        )
        db.add(applicant)
        db.flush()

        user_app = db.get(User, app_uid)
        sess_app = db.scalar(select(SessionRecord).where(SessionRecord.user_id == app_uid))
        assert user_app and sess_app

        principal = AuthenticatedPrincipal(
            user=user_app,
            session=sess_app,
            roles=frozenset({"applicant"}),
            permissions=frozenset({"appointment:manage", "appointment:read"}),
            applicant_id=applicant.id,
            correlation_id=uuid4(),
            ip_hash="ip-select",
        )

        c_type = repo.get_consultation_type_by_code("INITIAL_30")
        assert c_type is not None

        target_time = datetime.now(UTC) + timedelta(days=4)
        target_time = target_time.replace(hour=2, minute=0, second=0, microsecond=0)

        # Add stale connection for Consultant Y
        now = datetime.now(UTC)
        stale_conn = ExternalCalendarConnection(
            consultant_user_id=cid_y,
            provider="GOOGLE_CALENDAR",
            external_account_id="user.y@example.com",
            external_calendar_id="primary",
            access_token_ciphertext="cipher",
            refresh_token_ciphertext="cipher",
            kms_key_id="local",
            token_expires_at=now + timedelta(hours=1),
            sync_status="ACTIVE",
            last_synced_at=now - timedelta(minutes=60),  # Stale > 15m
            consecutive_failures=0,
        )
        repo.save_connection(stale_conn)
        db.commit()

        # 1. Booking explicit Consultant Y fails closed with 503 CALENDAR_SYNC_STALE
        with pytest.raises(AppError) as exc_stale:
            service.book_appointment(
                AppointmentBookingRequest(
                    consultation_type_id=c_type.id,
                    consultant_user_id=cid_y,
                    starts_at=target_time,
                    applicant_timezone="Australia/Melbourne",
                ),
                principal,
            )
        assert exc_stale.value.status_code == 503
        assert exc_stale.value.code == "CALENDAR_SYNC_STALE"

        # 2. Booking non-consultant user fails with 404 CONSULTANT_NOT_FOUND
        with pytest.raises(AppError) as exc_non_cons:
            service.book_appointment(
                AppointmentBookingRequest(
                    consultation_type_id=c_type.id,
                    consultant_user_id=app_uid,  # Applicant, not a consultant
                    starts_at=target_time,
                    applicant_timezone="Australia/Melbourne",
                ),
                principal,
            )
        assert exc_non_cons.value.status_code == 404
        assert exc_non_cons.value.code == "CONSULTANT_NOT_FOUND"

        # 3. Add blackout for Consultant X
        repo.create_blackout(
            ConsultantBlackout(
                consultant_user_id=cid_x,
                starts_at=target_time - timedelta(hours=1),
                ends_at=target_time + timedelta(hours=2),
                reason="Medical leave",
            )
        )
        db.commit()

        # Booking explicit Consultant X during blackout fails with 409 BOOKING_CONFLICT
        with pytest.raises(AppError) as exc_bo:
            service.book_appointment(
                AppointmentBookingRequest(
                    consultation_type_id=c_type.id,
                    consultant_user_id=cid_x,
                    starts_at=target_time,
                    applicant_timezone="Australia/Melbourne",
                ),
                principal,
            )
        assert exc_bo.value.status_code == 409
        assert exc_bo.value.code == "BOOKING_CONFLICT"


def test_configurable_minimum_notice_enforcement() -> None:
    """DEF-WP12-06: Configurable minimum booking notice rule enforcement."""
    from app.security.rbac import AuthenticatedPrincipal

    engine = create_engine(DB_URL, future=True)
    with Session(engine) as db:
        repo = AppointmentRepository(db)
        # Instantiate service with 4 hours minimum notice
        service = AppointmentService(db, repo, min_notice_hours=4)

        cid, _, _ = _create_user_with_session(
            db, email=f"cons.notice.{uuid4().hex[:8]}@example.com", role_code="consultant"
        )
        app_uid, _, _ = _create_user_with_session(
            db, email=f"app.notice.{uuid4().hex[:8]}@example.com", role_code="applicant"
        )

        user_app = db.get(User, app_uid)
        sess_app = db.scalar(select(SessionRecord).where(SessionRecord.user_id == app_uid))
        assert user_app and sess_app

        principal = AuthenticatedPrincipal(
            user=user_app,
            session=sess_app,
            roles=frozenset({"applicant"}),
            permissions=frozenset({"appointment:manage", "appointment:read"}),
            applicant_id=None,
            correlation_id=uuid4(),
            ip_hash="ip-notice",
        )

        c_type = repo.get_consultation_type_by_code("INITIAL_30")
        assert c_type is not None

        now = datetime.now(UTC)

        # 1. Attempt booking only 2 hours in advance (less than 4 hours notice) -> 400
        too_soon = now + timedelta(hours=2)
        with pytest.raises(AppError) as exc_notice:
            service.book_appointment(
                AppointmentBookingRequest(
                    consultation_type_id=c_type.id,
                    consultant_user_id=cid,
                    starts_at=too_soon,
                    applicant_timezone="Australia/Melbourne",
                ),
                principal,
                now=now,
            )
        assert exc_notice.value.status_code == 400
        assert exc_notice.value.code == "MINIMUM_NOTICE_REQUIRED"

        # 2. Attempt booking 5 hours in advance (satisfies 4 hours notice) -> 200/201
        valid_time = now + timedelta(hours=5)
        booked = service.book_appointment(
            AppointmentBookingRequest(
                consultation_type_id=c_type.id,
                consultant_user_id=cid,
                starts_at=valid_time,
                applicant_timezone="Australia/Melbourne",
            ),
            principal,
            now=now,
        )
        assert booked.status == AppointmentStatus.CONFIRMED
        assert booked.starts_at == valid_time
