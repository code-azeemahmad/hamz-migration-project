import os
import shutil
import tempfile
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, date, datetime, time, timedelta
from pathlib import Path
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

from app.communications.base import EmailDeliveryResult, EmailMessage, EmailProvider
from app.communications.local_email import LocalFilesystemEmailProvider
from app.communications.ses_email import AmazonSESEmailProvider
from app.communications.templates import EmailTemplateEngine
from app.core.exceptions import AppError
from app.jobs.worker import BackgroundJobRunner
from app.main import app
from app.models.appointments import (
    Appointment,
    ConsultantAvailabilityRule,
    ConsultationType,
)
from app.models.enums import (
    AppointmentStatus,
    DeliveryStatus,
    DocCategory,
    MeetingMode,
    UserStatus,
)
from app.models.identity import Role, SessionRecord, User, UserRole
from app.models.intake import Applicant
from app.models.operations import BackgroundJob, Notification
from app.repositories.notification_repo import NotificationRepository
from app.schemas.appointments import (
    AppointmentBookingRequest,
    AppointmentCancelRequest,
    AppointmentRescheduleRequest,
)
from app.security.auth_tokens import AuthTokenService
from app.security.passwords import hash_password
from app.security.rbac import AuthenticatedPrincipal
from app.security.sessions import SessionService
from app.services.appointment_service import AppointmentService
from app.services.document_service import DocumentService
from app.services.notification_service import NotificationService

# Falls back to the guarded disposable test database configured in conftest.py.
DB_URL = os.getenv("MIGRATION_DATABASE_URL") or os.environ["DATABASE_URL"]


def _get_engine():
    return create_engine(DB_URL, future=True)


def _create_user_with_session(
    db: Session,
    *,
    email: str,
    role_code: str,
    full_name: str | None = None,
    applicant_id: UUID | None = None,
) -> tuple[UUID, str, str, SessionRecord]:
    """Helper to create user and session with full authentication tokens."""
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

    return user_id, issued.raw_session_token, issued.raw_csrf_token, issued.record


def _make_principal(
    user: User,
    session: SessionRecord,
    roles: set[str],
    permissions: set[str],
    applicant_id: UUID | None = None,
) -> AuthenticatedPrincipal:
    return AuthenticatedPrincipal(
        user=user,
        session=session,
        roles=frozenset(roles),
        permissions=frozenset(permissions),
        applicant_id=applicant_id,
        correlation_id=uuid4(),
        ip_hash="127.0.0.1",
    )


# ===========================================================================
# 1. Email Templates & Security Tests
# ===========================================================================
def test_email_template_rendering_all_seven_types() -> None:
    """Verify plain text and branded HTML rendering across all 7 supported email types."""
    sample_context = {
        "reference": "HAMZ-APPT-12345678",
        "applicant_name": "Test Applicant",
        "consultation_type_name": "Initial Skills Assessment",
        "melbourne_time": "Monday, 10 December 2026 at 02:00 PM AEDT",
        "karachi_time": "Monday, 10 December 2026 at 08:00 AM PKT",
        "meeting_mode_label": "Online Video (Google Meet)",
        "join_url": "https://meet.google.com/abc-defg-hij",
        "portal_url": "http://localhost:3000/portal/appointments",
        "reason": "Client requested new timeslot",
        "verification_url": "http://localhost:3000/auth/verify?token=opaque123",
        "reset_url": "http://localhost:3000/auth/reset-password?token=opaque456",
        "document_title": "Certified Passport Copy",
        "category": "IDENTITY",
        "instructions": "Please upload color scan of photo page.",
    }

    template_codes = [
        "APPOINTMENT_CONFIRMATION",
        "APPOINTMENT_RESCHEDULED",
        "APPOINTMENT_CANCELLED",
        "APPOINTMENT_REMINDER_24H",
        "AUTH_VERIFICATION",
        "AUTH_PASSWORD_RESET",
        "DOCUMENT_REQUESTED",
    ]

    for code in template_codes:
        subject, text_body, html_body = EmailTemplateEngine.render(code, sample_context)

        assert subject is not None and len(subject) > 5
        assert text_body is not None and "HAMZ Migration" in text_body
        assert html_body is not None and "<!DOCTYPE html>" in html_body
        assert "Level 26, 360 Collins St, Melbourne" in text_body
        assert "Level 26, 360 Collins St, Melbourne" in html_body
        assert "Test Applicant" in text_body or "Valued Client" in text_body or "User" in text_body


def test_email_template_anti_xss_and_escaping() -> None:
    """Verify that malicious XSS payloads in template context are strictly escaped in HTML."""
    malicious_context = {
        "applicant_name": "<script>alert('XSS')</script>John",
        "consultation_type_name": "<img src=x onerror=alert(1)>",
        "reference": "'; DROP TABLE appointments; --",
        "melbourne_time": "<b>Bold Time</b>",
        "karachi_time": "<svg onload=alert(2)>",
        "meeting_mode_label": "<iframe src='evil.com'></iframe>",
    }

    subject, text_body, html_body = EmailTemplateEngine.render(
        "APPOINTMENT_CONFIRMATION", malicious_context
    )

    assert "<script>" not in html_body
    assert "&lt;script&gt;" in html_body
    assert "<img" not in html_body
    assert "&lt;img" in html_body
    assert "<svg" not in html_body
    assert "&lt;svg" in html_body
    assert "<iframe" not in html_body
    assert "&lt;iframe" in html_body


def test_email_template_unknown_code_raises_error() -> None:
    """Verify that an unknown template code raises an AppError."""
    with pytest.raises(AppError) as exc_info:
        EmailTemplateEngine.render("NON_EXISTENT_TEMPLATE", {})
    assert exc_info.value.code == "UNKNOWN_EMAIL_TEMPLATE"
    assert exc_info.value.status_code == 400


def test_email_template_url_scheme_validation() -> None:
    """Verify EmailTemplateEngine strictly enforces valid HTTP/HTTPS URLs across templates."""
    # 1. Malicious schemes must be rejected with INVALID_URL_SCHEME
    malicious_urls = [
        "javascript:alert(1)",
        "javascript://alert(1)",
        "data:text/html,<script>alert(1)</script>",
        "file:///etc/passwd",
        "vbscript:msgbox(1)",
        "intent://evil.com#Intent",
    ]
    for bad_url in malicious_urls:
        for tpl, var in [
            ("AUTH_VERIFICATION", "verification_url"),
            ("AUTH_PASSWORD_RESET", "reset_url"),
            ("APPOINTMENT_CONFIRMATION", "join_url"),
            ("APPOINTMENT_CONFIRMATION", "portal_url"),
            ("APPOINTMENT_CANCELLED", "booking_url"),
            ("DOCUMENT_REQUESTED", "portal_url"),
        ]:
            with pytest.raises(AppError) as exc_info:
                EmailTemplateEngine.render(tpl, {var: bad_url})
            assert exc_info.value.code == "INVALID_URL_SCHEME"
            assert exc_info.value.status_code == 400

    # 2. Malformed URLs (missing scheme, missing host, control characters) must be rejected
    malformed_urls = [
        "/relative/portal/appointments",
        "//evil.com/phish",
        "http://",
        "https://",
        "http://evil.com\r\nX-Injected: yes",
        "http://evil.com\ninjected: yes",
        "",
        "   ",
    ]
    for bad_url in malformed_urls:
        with pytest.raises(AppError) as exc_info:
            EmailTemplateEngine.render("AUTH_VERIFICATION", {"verification_url": bad_url})
        assert exc_info.value.code == "INVALID_URL_SCHEME"

    # 3. Valid HTTP and HTTPS links with query parameters must succeed and remain escaped
    valid_urls = [
        "https://meet.google.com/abc-defg-hij",
        "http://localhost:3000/auth/verify?token=xyz123&type=APPLICANT",
        "https://hamz.com.au/portal/documents?case=HM-2026-0001&lang=en",
    ]
    for good_url in valid_urls:
        _, text_body, html_body = EmailTemplateEngine.render(
            "AUTH_VERIFICATION",
            {"verification_url": good_url, "applicant_name": "Secure Applicant"},
        )
        assert good_url in text_body
        expected_href = good_url.replace("&", "&amp;")
        assert f'href="{expected_href}"' in html_body


# ===========================================================================
# 2. Filesystem & SES Providers Tests
# ===========================================================================
def test_local_filesystem_email_provider_writes_previews_with_permissions() -> None:
    """Verify that LocalFilesystemEmailProvider creates JSON and preview files with 0700/0600."""
    temp_dir = tempfile.mkdtemp(prefix="hamz_email_test_")
    try:
        provider = LocalFilesystemEmailProvider(storage_path=temp_dir)
        msg = EmailMessage(
            recipient="client.test@example.com",
            subject="Test Consultation Notice",
            body_text="Hello client,\nThis is a plain text email.",
            body_html="<p>Hello client,<br>This is an HTML email.</p>",
            metadata={"notification_id": "test-notif-123"},
        )

        result = provider.send_email(msg)
        assert result.success is True
        assert result.provider_message_id is not None
        assert result.provider_message_id.startswith("local-mail-")

        # Inspect written files
        files = list(Path(temp_dir).glob("email_*"))
        assert len(files) == 3  # .json, .txt, .html

        json_file = next(f for f in files if f.suffix == ".json")
        txt_file = next(f for f in files if f.suffix == ".txt")
        html_file = next(f for f in files if f.suffix == ".html")

        assert "client.test@example.com" in json_file.read_text(encoding="utf-8")
        assert "plain text email" in txt_file.read_text(encoding="utf-8")
        assert "HTML email" in html_file.read_text(encoding="utf-8")

        # POSIX permission verification
        if hasattr(os, "stat"):
            dir_mode = oct(Path(temp_dir).stat().st_mode & 0o777)
            assert dir_mode == "0o700"
            file_mode = oct(json_file.stat().st_mode & 0o777)
            assert file_mode == "0o600"
    finally:
        shutil.rmtree(temp_dir, ignore_errors=True)


def test_ses_email_provider_stub_fails_closed_locally() -> None:
    """Verify that AmazonSESEmailProvider fails closed in local environment ($0 budget)."""
    ses_provider = AmazonSESEmailProvider()
    msg = EmailMessage(
        recipient="cloud.user@example.com",
        subject="Cloud Dispatch Attempt",
        body_text="Test",
    )
    with pytest.raises(AppError) as exc_info:
        ses_provider.send_email(msg)
    assert exc_info.value.code == "AWS_SES_NOT_AUTHORIZED"
    assert exc_info.value.status_code == 501


# ===========================================================================
# 3. Transactional Outbox Queuing Tests
# ===========================================================================
def test_appointment_booking_queues_outbox_and_reminder() -> None:
    """Verify that booking an appointment creates an atomic outbox notification and 24h reminder."""
    engine = _get_engine()
    with Session(engine) as db:
        # Create applicant
        applicant = Applicant(
            email_normalized=f"app.{uuid4().hex[:8]}@example.com",
            full_name="Booking Applicant",
        )
        db.add(applicant)
        db.flush()

        # Create consultant
        consultant = User(
            email=f"cons.{uuid4().hex[:8]}@example.com",
            email_normalized=f"cons.{uuid4().hex[:8]}@example.com",
            password_hash=hash_password("Valid!Passw0rd#2026"),
            full_name="Assigned Consultant",
            status=UserStatus.ACTIVE,
        )
        db.add(consultant)
        db.flush()
        c_role = db.scalar(select(Role).where(Role.code == "consultant"))
        assert c_role is not None
        db.add(UserRole(user_id=consultant.id, role_id=c_role.id))

        # Create consultation type
        ctype = ConsultationType(
            code=f"TYPE_{uuid4().hex[:6]}",
            name="General Visa Review",
            duration_minutes=30,
            buffer_before_minutes=10,
            buffer_after_minutes=10,
            is_active=True,
            is_publicly_bookable=True,
        )
        db.add(ctype)
        db.flush()

        # Monday rule
        rule = ConsultantAvailabilityRule(
            consultant_user_id=consultant.id,
            iana_timezone="Australia/Melbourne",
            day_of_week=0,
            local_start_time=time(9, 0),
            local_end_time=time(17, 0),
            is_active=True,
        )
        db.add(rule)
        db.commit()

        # Target future Monday > 24h away
        days_ahead = (7 - date.today().weekday()) % 7
        if days_ahead < 2:
            days_ahead += 7
        target_date = date.today() + timedelta(days=days_ahead)
        melb_tz = ZoneInfo("Australia/Melbourne")
        starts_at = datetime.combine(target_date, time(10, 0), tzinfo=melb_tz).astimezone(UTC)

        user_id, token, csrf, sess_rec = _create_user_with_session(
            db,
            email=applicant.email_normalized,
            role_code="applicant",
            applicant_id=applicant.id,
        )
        user = db.get(User, user_id)
        assert user is not None

        principal = _make_principal(
            user=user,
            session=sess_rec,
            roles={"applicant"},
            permissions={"appointment:create", "appointment:read"},
            applicant_id=applicant.id,
        )

        service = AppointmentService(db)
        req = AppointmentBookingRequest(
            consultation_type_id=ctype.id,
            starts_at=starts_at,
            applicant_timezone="Australia/Melbourne",
            meeting_mode=MeetingMode.ONLINE_VIDEO,
            consultant_user_id=consultant.id,
        )

        resp = service.book_appointment(req, principal)
        assert resp.id is not None

        # Verify Outbox Notification persisted in database
        repo = NotificationRepository(db)
        notifs = repo.list_for_applicant(applicant.id)
        assert len(notifs) >= 1
        conf_notif = next(n for n in notifs if n.template_code == "APPOINTMENT_CONFIRMATION")
        assert conf_notif.status == DeliveryStatus.QUEUED
        assert conf_notif.subject is not None
        assert "Confirmed: Consultation with HAMZ Migration" in conf_notif.subject

        # Verify BackgroundJob persisted
        stmt = select(BackgroundJob).where(
            BackgroundJob.payload_json["notification_id"].as_string() == str(conf_notif.id)
        )
        job = db.scalar(stmt)
        assert job is not None
        assert job.status == DeliveryStatus.QUEUED
        assert job.job_type in {"SEND_EMAIL", "EMAIL_NOTIFICATION"}

        # Verify 24-hour reminder created
        reminder = repo.get_appointment_reminder(resp.id, "24_HOUR_EMAIL")
        assert reminder is not None
        assert reminder.status == DeliveryStatus.QUEUED
        expected_reminder_time = starts_at - timedelta(hours=24)
        assert abs((reminder.scheduled_for - expected_reminder_time).total_seconds()) < 5


def test_appointment_reschedule_updates_reminder_and_queues_notification() -> None:
    """Verify rescheduling updates the pending 24h reminder and creates an outbox notification."""
    engine = _get_engine()
    with Session(engine) as db:
        # Create applicant and consultant
        applicant = Applicant(
            email_normalized=f"app.{uuid4().hex[:8]}@example.com",
            full_name="Reschedule Applicant",
        )
        db.add(applicant)
        db.flush()

        consultant = User(
            email=f"cons.{uuid4().hex[:8]}@example.com",
            email_normalized=f"cons.{uuid4().hex[:8]}@example.com",
            password_hash=hash_password("Valid!Passw0rd#2026"),
            full_name="Reschedule Consultant",
            status=UserStatus.ACTIVE,
        )
        db.add(consultant)
        db.flush()
        c_role = db.scalar(select(Role).where(Role.code == "consultant"))
        assert c_role is not None
        db.add(UserRole(user_id=consultant.id, role_id=c_role.id))

        ctype = ConsultationType(
            code=f"TYPE_{uuid4().hex[:6]}",
            name="General Visa Review",
            duration_minutes=30,
            buffer_before_minutes=10,
            buffer_after_minutes=10,
            is_active=True,
            is_publicly_bookable=True,
        )
        db.add(ctype)
        db.flush()

        rule = ConsultantAvailabilityRule(
            consultant_user_id=consultant.id,
            iana_timezone="Australia/Melbourne",
            day_of_week=0,
            local_start_time=time(9, 0),
            local_end_time=time(17, 0),
            is_active=True,
        )
        db.add(rule)
        db.commit()

        days_ahead = (7 - date.today().weekday()) % 7
        if days_ahead < 2:
            days_ahead += 7
        target_date_1 = date.today() + timedelta(days=days_ahead)
        target_date_2 = target_date_1 + timedelta(days=7)  # following Monday
        melb_tz = ZoneInfo("Australia/Melbourne")
        starts_at_1 = datetime.combine(target_date_1, time(10, 0), tzinfo=melb_tz).astimezone(UTC)
        starts_at_2 = datetime.combine(target_date_2, time(11, 0), tzinfo=melb_tz).astimezone(UTC)

        user_id, token, csrf, sess_rec = _create_user_with_session(
            db,
            email=applicant.email_normalized,
            role_code="applicant",
            applicant_id=applicant.id,
        )
        user = db.get(User, user_id)
        assert user is not None

        principal = _make_principal(
            user=user,
            session=sess_rec,
            roles={"applicant"},
            permissions={"appointment:create", "appointment:reschedule", "appointment:read"},
            applicant_id=applicant.id,
        )

        service = AppointmentService(db)
        booking_resp = service.book_appointment(
            AppointmentBookingRequest(
                consultation_type_id=ctype.id,
                starts_at=starts_at_1,
                applicant_timezone="Australia/Melbourne",
                meeting_mode=MeetingMode.ONLINE_VIDEO,
                consultant_user_id=consultant.id,
            ),
            principal,
        )

        # Reschedule to following Monday
        resched_req = AppointmentRescheduleRequest(
            new_starts_at=starts_at_2,
            reason="Applicant schedule conflict",
            applicant_timezone="Australia/Melbourne",
        )
        resched_resp = service.reschedule_appointment(booking_resp.id, resched_req, principal)
        assert resched_resp.starts_at == starts_at_2

        # Verify updated reminder
        repo = NotificationRepository(db)
        reminder = repo.get_appointment_reminder(booking_resp.id, "24_HOUR_EMAIL")
        assert reminder is not None
        assert reminder.status == DeliveryStatus.QUEUED
        expected_new_reminder_time = starts_at_2 - timedelta(hours=24)
        assert abs((reminder.scheduled_for - expected_new_reminder_time).total_seconds()) < 5

        # Verify Rescheduled notification enqueued
        notifs = repo.list_for_applicant(applicant.id)
        resched_notif = next(n for n in notifs if n.template_code == "APPOINTMENT_RESCHEDULED")
        assert resched_notif.status == DeliveryStatus.QUEUED


def test_appointment_cancellation_cancels_reminder_and_queues_notification() -> None:
    """Verify cancellation marks pending reminders as CANCELLED and enqueues cancellation email."""
    engine = _get_engine()
    with Session(engine) as db:
        applicant = Applicant(
            email_normalized=f"app.{uuid4().hex[:8]}@example.com",
            full_name="Cancel Applicant",
        )
        db.add(applicant)
        db.flush()

        consultant = User(
            email=f"cons.{uuid4().hex[:8]}@example.com",
            email_normalized=f"cons.{uuid4().hex[:8]}@example.com",
            password_hash=hash_password("Valid!Passw0rd#2026"),
            full_name="Cancel Consultant",
            status=UserStatus.ACTIVE,
        )
        db.add(consultant)
        db.flush()
        c_role = db.scalar(select(Role).where(Role.code == "consultant"))
        assert c_role is not None
        db.add(UserRole(user_id=consultant.id, role_id=c_role.id))

        ctype = ConsultationType(
            code=f"TYPE_{uuid4().hex[:6]}",
            name="General Visa Review",
            duration_minutes=30,
            buffer_before_minutes=10,
            buffer_after_minutes=10,
            is_active=True,
            is_publicly_bookable=True,
        )
        db.add(ctype)
        db.flush()

        rule = ConsultantAvailabilityRule(
            consultant_user_id=consultant.id,
            iana_timezone="Australia/Melbourne",
            day_of_week=0,
            local_start_time=time(9, 0),
            local_end_time=time(17, 0),
            is_active=True,
        )
        db.add(rule)
        db.commit()

        days_ahead = (7 - date.today().weekday()) % 7
        if days_ahead < 2:
            days_ahead += 7
        target_date = date.today() + timedelta(days=days_ahead)
        melb_tz = ZoneInfo("Australia/Melbourne")
        starts_at = datetime.combine(target_date, time(10, 0), tzinfo=melb_tz).astimezone(UTC)

        user_id, token, csrf, sess_rec = _create_user_with_session(
            db,
            email=applicant.email_normalized,
            role_code="applicant",
            applicant_id=applicant.id,
        )
        user = db.get(User, user_id)
        assert user is not None

        principal = _make_principal(
            user=user,
            session=sess_rec,
            roles={"applicant"},
            permissions={"appointment:create", "appointment:manage", "appointment:read"},
            applicant_id=applicant.id,
        )

        service = AppointmentService(db)
        booking_resp = service.book_appointment(
            AppointmentBookingRequest(
                consultation_type_id=ctype.id,
                starts_at=starts_at,
                applicant_timezone="Australia/Melbourne",
                meeting_mode=MeetingMode.ONLINE_VIDEO,
                consultant_user_id=consultant.id,
            ),
            principal,
        )

        # Cancel
        cancel_req = AppointmentCancelRequest(reason="Change of plans")
        service.cancel_appointment(booking_resp.id, cancel_req, principal)

        repo = NotificationRepository(db)
        reminder = repo.get_appointment_reminder(booking_resp.id, "24_HOUR_EMAIL")
        assert reminder is not None
        assert reminder.status == DeliveryStatus.CANCELLED

        notifs = repo.list_for_applicant(applicant.id)
        cancel_notif = next(n for n in notifs if n.template_code == "APPOINTMENT_CANCELLED")
        assert cancel_notif.status == DeliveryStatus.QUEUED


def test_appointment_reminder_rescheduling_and_cancellation_lifecycle() -> None:
    """Verify DEF-WP13-04: reminder cancellation on reschedule to <= 24 hours,
    normal reschedule, and initial <= 24h booking."""
    engine = _get_engine()
    with Session(engine) as db:
        # Create required parent entities for FK integrity
        consultant = User(
            email=f"cons.{uuid4().hex[:8]}@example.com",
            email_normalized=f"cons.{uuid4().hex[:8]}@example.com",
            password_hash=hash_password("Valid!Passw0rd#2026"),
            full_name="Assigned Consultant",
            status=UserStatus.ACTIVE,
        )
        db.add(consultant)
        db.flush()

        ctype = ConsultationType(
            code=f"TYPE_{uuid4().hex[:6]}",
            name="General Visa Review",
            duration_minutes=30,
            buffer_before_minutes=10,
            buffer_after_minutes=10,
            is_active=True,
            is_publicly_bookable=True,
        )
        db.add(ctype)
        db.flush()

        base_time = datetime(2026, 12, 1, 10, 0, tzinfo=UTC)
        appt = Appointment(
            consultant_user_id=consultant.id,
            consultation_type_id=ctype.id,
            status=AppointmentStatus.CONFIRMED,
            starts_at=base_time + timedelta(hours=48),
            ends_at=base_time + timedelta(hours=48, minutes=30),
            applicant_timezone="Australia/Melbourne",
            consultant_timezone="Australia/Melbourne",
            meeting_mode=MeetingMode.ONLINE_VIDEO,
        )
        db.add(appt)
        db.commit()
        appt_id = appt.id

        notif_svc = NotificationService(db)
        repo = NotificationRepository(db)

        # 1. Initial booking <= 24 hours ahead (e.g., 12h away) -> returns None, no reminder
        rem_initial_late = notif_svc.schedule_appointment_24h_reminder(
            appointment_id=appt_id,
            starts_at=base_time + timedelta(hours=12),
            now=base_time,
        )
        assert rem_initial_late is None
        assert repo.get_appointment_reminder(appt_id, "24_HOUR_EMAIL") is None

        # 2. Rescheduling from >24h ahead (48h away) -> creates reminder at base_time + 24h
        rem_48h = notif_svc.schedule_appointment_24h_reminder(
            appointment_id=appt_id,
            starts_at=base_time + timedelta(hours=48),
            now=base_time,
        )
        assert rem_48h is not None
        assert rem_48h.status == DeliveryStatus.QUEUED
        assert rem_48h.scheduled_for == base_time + timedelta(hours=24)
        db.commit()

        # 3. Rescheduling from 48h to <24h away (e.g. 10h) -> DEF-WP13-04: reminder CANCELLED
        rem_rescheduled_late = notif_svc.schedule_appointment_24h_reminder(
            appointment_id=appt_id,
            starts_at=base_time + timedelta(hours=10),
            now=base_time,
        )
        assert rem_rescheduled_late is None
        db.refresh(rem_48h)
        assert rem_48h.status == DeliveryStatus.CANCELLED

        # Ensure worker claim does not pick up cancelled reminder
        claimed = repo.claim_queued_reminders(base_time + timedelta(days=5), limit=10)
        assert rem_48h.id not in [r.id for r in claimed]

        # 4. Rescheduling to another time >24h away (72h) -> updates existing to QUEUED
        rem_72h = notif_svc.schedule_appointment_24h_reminder(
            appointment_id=appt_id,
            starts_at=base_time + timedelta(hours=72),
            now=base_time,
        )
        assert rem_72h is not None
        assert rem_72h.id == rem_48h.id  # Same record, not duplicate
        assert rem_72h.status == DeliveryStatus.QUEUED
        assert rem_72h.scheduled_for == base_time + timedelta(hours=48)
        db.commit()

        # 5. Rescheduling to EXACTLY 24h away -> reminder_time == current_time -> CANCELLED
        rem_exact_24h = notif_svc.schedule_appointment_24h_reminder(
            appointment_id=appt_id,
            starts_at=base_time + timedelta(hours=24),
            now=base_time,
        )
        assert rem_exact_24h is None
        db.refresh(rem_72h)
        assert rem_72h.status == DeliveryStatus.CANCELLED

        # 6. Cancellation of appointment marks any pending reminder CANCELLED
        rem_reset = notif_svc.schedule_appointment_24h_reminder(
            appointment_id=appt_id,
            starts_at=base_time + timedelta(hours=96),
            now=base_time,
        )
        assert rem_reset is not None
        assert rem_reset.status == DeliveryStatus.QUEUED
        db.commit()

        cancelled_count = notif_svc.cancel_appointment_reminders(appt_id)
        assert cancelled_count == 1
        db.refresh(rem_reset)
        assert rem_reset.status == DeliveryStatus.CANCELLED


def test_document_request_enqueues_outbox_notification() -> None:
    """Verify creating a document request enqueues a DOCUMENT_REQUESTED notification."""
    engine = _get_engine()
    with Session(engine) as db:
        applicant = Applicant(
            email_normalized=f"app.{uuid4().hex[:8]}@example.com",
            full_name="Doc Applicant",
        )
        db.add(applicant)
        db.flush()

        staff_id, _, _, staff_sess = _create_user_with_session(
            db,
            email=f"staff.{uuid4().hex[:8]}@example.com",
            role_code="operations_staff",
        )
        staff_user = db.get(User, staff_id)
        assert staff_user is not None

        principal = _make_principal(
            user=staff_user,
            session=staff_sess,
            roles={"operations_staff"},
            permissions={"document:request", "document:read", "applicant:read"},
        )

        doc_svc = DocumentService(db)
        doc_req = doc_svc.create_document_request(
            applicant_id=applicant.id,
            category=DocCategory.IDENTITY,
            title="Passport Bio Page",
            instructions="High resolution color scan.",
            principal=principal,
        )
        assert doc_req.id is not None

        repo = NotificationRepository(db)
        notifs = repo.list_for_applicant(applicant.id)
        assert len(notifs) >= 1
        doc_notif = next(n for n in notifs if n.template_code == "DOCUMENT_REQUESTED")
        assert doc_notif.status == DeliveryStatus.QUEUED
        assert "Document Requested: Passport Bio Page" in (doc_notif.subject or "")


def test_auth_token_issuance_enqueues_outbox_notifications() -> None:
    """Verify email verification and password reset token issuance enqueue notifications."""
    engine = _get_engine()
    with Session(engine) as db:
        user_id, _, _, _ = _create_user_with_session(
            db,
            email=f"auth.{uuid4().hex[:8]}@example.com",
            role_code="applicant",
            full_name="Auth Applicant",
        )
        user = db.get(User, user_id)
        assert user is not None

        auth_svc = AuthTokenService(db)
        v_token = auth_svc.issue_verification_token(user_id=user.id, email=user.email)
        assert v_token is not None

        r_token = auth_svc.issue_password_reset_token(email=user.email)
        assert r_token is not None

        stmt = select(Notification).where(Notification.user_id == user.id)
        user_notifs = list(db.scalars(stmt).all())

        assert any(n.template_code == "AUTH_VERIFICATION" for n in user_notifs)
        assert any(n.template_code == "AUTH_PASSWORD_RESET" for n in user_notifs)


# ===========================================================================
# 4. Background Worker Execution, Retry & Concurrency Tests
# ===========================================================================
def _drain_queued_jobs(db: Session) -> None:
    """Helper to process any backlog of queued jobs from earlier test steps."""
    runner = BackgroundJobRunner(db=db)
    for _ in range(20):
        if runner.process_batch(max_jobs=50) == 0:
            break


def test_background_worker_process_batch_success() -> None:
    """Verify background worker processes queued jobs and updates Notification/Job state."""
    engine = _get_engine()
    with Session(engine) as db:
        _drain_queued_jobs(db)
        user_id, _, _, _ = _create_user_with_session(
            db,
            email=f"worker.{uuid4().hex[:8]}@example.com",
            role_code="applicant",
        )
        notif_svc = NotificationService(db)
        notif, job = notif_svc.enqueue_email_notification(
            user_id=user_id,
            recipient_email="worker.client@example.com",
            template_code="AUTH_VERIFICATION",
            template_context={
                "applicant_name": "Worker Client",
                "verification_url": "http://localhost:3000/auth/verify?token=abc",
            },
        )
        db.commit()

        # Run worker single batch
        runner = BackgroundJobRunner(db=db)
        processed = runner.process_batch(max_jobs=10)
        assert processed >= 1

        db.refresh(job)
        db.refresh(notif)
        assert job.status == DeliveryStatus.SENT
        assert job.completed_at is not None
        assert notif.status == DeliveryStatus.SENT
        assert notif.sent_at is not None
        assert notif.provider_message_id is not None


def test_background_worker_exponential_backoff_and_dead_letter() -> None:
    """Verify worker retries with backoff and moves to DEAD_LETTER after max attempts."""

    class FailingProvider(EmailProvider):
        def send_email(self, message: EmailMessage) -> EmailDeliveryResult:
            return EmailDeliveryResult(
                success=False,
                error_message="Simulated upstream network timeout",
            )

        def health_check(self) -> bool:
            return True

    engine = _get_engine()
    with Session(engine) as db:
        _drain_queued_jobs(db)
        user_id, _, _, _ = _create_user_with_session(
            db,
            email=f"fail.{uuid4().hex[:8]}@example.com",
            role_code="applicant",
        )
        notif_svc = NotificationService(db)
        notif, job = notif_svc.enqueue_email_notification(
            user_id=user_id,
            recipient_email="fail.client@example.com",
            template_code="AUTH_VERIFICATION",
            template_context={"applicant_name": "Fail Client", "verification_url": "http://test"},
        )
        db.commit()

        runner = BackgroundJobRunner(
            db=db,
            email_provider=FailingProvider(),
            max_attempts=3,
        )

        now = datetime.now(UTC)

        # Attempt 1
        runner.process_batch(max_jobs=10, now=now)
        db.refresh(job)
        assert job.attempts == 1
        assert job.status == DeliveryStatus.QUEUED
        assert job.scheduled_for > now

        # Attempt 2 (advance simulated time past backoff: 30s * 2^1 = 60s)
        now_2 = now + timedelta(seconds=70)
        runner.process_batch(max_jobs=10, now=now_2)
        db.refresh(job)
        assert job.attempts == 2
        assert job.status == DeliveryStatus.QUEUED

        # Attempt 3 (advance past backoff: 30s * 2^2 = 120s) -> should DEAD_LETTER
        now_3 = now_2 + timedelta(seconds=130)
        runner.process_batch(max_jobs=10, now=now_3)
        db.refresh(job)
        db.refresh(notif)
        assert job.attempts == 3
        assert job.status == DeliveryStatus.DEAD_LETTER
        assert notif.status == DeliveryStatus.FAILED
        assert "Simulated upstream network timeout" in (job.last_error or "")


def test_concurrent_worker_skip_locked_prevents_duplicate_processing() -> None:
    """Verify that multiple concurrent workers using SKIP LOCKED claim distinct jobs."""
    engine = _get_engine()
    with Session(engine) as db:
        _drain_queued_jobs(db)
        user_id, _, _, _ = _create_user_with_session(
            db,
            email=f"concur.{uuid4().hex[:8]}@example.com",
            role_code="applicant",
        )
        notif_svc = NotificationService(db)

        # Enqueue 10 distinct jobs
        job_ids = []
        for i in range(10):
            notif, job = notif_svc.enqueue_email_notification(
                user_id=user_id,
                recipient_email=f"concur.{i}@example.com",
                template_code="AUTH_VERIFICATION",
                template_context={
                    "applicant_name": f"Client {i}",
                    "verification_url": "http://test",
                },
            )
            job_ids.append(job.id)
        db.commit()

    def _worker_thread() -> int:
        thread_engine = _get_engine()
        with Session(thread_engine) as thread_db:
            thread_runner = BackgroundJobRunner(db=thread_db)
            return thread_runner.process_batch(max_jobs=10)

    # Run 3 workers in parallel threads
    with ThreadPoolExecutor(max_workers=3) as executor:
        f1 = executor.submit(_worker_thread)
        f2 = executor.submit(_worker_thread)
        f3 = executor.submit(_worker_thread)
        counts = [f1.result(), f2.result(), f3.result()]

    total_processed = sum(counts)
    assert total_processed == 10

    # Verify all 10 jobs are SENT exactly once
    with Session(engine) as db:
        stmt = select(BackgroundJob).where(BackgroundJob.id.in_(job_ids))
        jobs = list(db.scalars(stmt).all())
        assert len(jobs) == 10
        assert all(j.status == DeliveryStatus.SENT for j in jobs)
        assert all(j.attempts == 0 for j in jobs)


# ===========================================================================
# 5. API Endpoints & Authorization Security Tests
# ===========================================================================
def test_applicant_notifications_api_and_idor() -> None:
    """Verify GET /api/v1/applicant/notifications enlists owned notifications and prevents IDOR."""
    client = TestClient(app)
    engine = _get_engine()
    with Session(engine) as db:
        app1 = Applicant(email_normalized=f"app1.{uuid4().hex[:8]}@example.com", full_name="App 1")
        app2 = Applicant(email_normalized=f"app2.{uuid4().hex[:8]}@example.com", full_name="App 2")
        db.add_all([app1, app2])
        db.flush()

        u1_id, token1, csrf1, _ = _create_user_with_session(
            db, email=app1.email_normalized, role_code="applicant", applicant_id=app1.id
        )
        u2_id, token2, csrf2, _ = _create_user_with_session(
            db, email=app2.email_normalized, role_code="applicant", applicant_id=app2.id
        )

        notif_svc = NotificationService(db)
        notif1, _ = notif_svc.enqueue_email_notification(
            user_id=u1_id,
            applicant_id=app1.id,
            recipient_email=app1.email_normalized,
            template_code="AUTH_VERIFICATION",
            template_context={"applicant_name": "App 1", "verification_url": "http://test"},
        )
        notif2, _ = notif_svc.enqueue_email_notification(
            user_id=u2_id,
            applicant_id=app2.id,
            recipient_email=app2.email_normalized,
            template_code="AUTH_VERIFICATION",
            template_context={"applicant_name": "App 2", "verification_url": "http://test"},
        )
        db.commit()

        # User 1 requests notifications
        resp1 = client.get(
            "/api/v1/applicant/notifications",
            cookies={"hamz_session": token1},
        )
        assert resp1.status_code == 200
        items1 = resp1.json()
        ids1 = [item["id"] for item in items1]
        assert str(notif1.id) in ids1
        assert str(notif2.id) not in ids1  # IDOR prevention

        # User 1 marks notif1 as read with CSRF
        read_resp = client.patch(
            f"/api/v1/applicant/notifications/{notif1.id}/read",
            cookies={"hamz_session": token1},
            headers={"X-CSRF-Token": csrf1},
        )
        assert read_resp.status_code == 200
        assert read_resp.json()["read_at"] is not None

        # User 2 attempts to mark notif1 as read (IDOR attack) -> 403 Forbidden
        idor_resp = client.patch(
            f"/api/v1/applicant/notifications/{notif1.id}/read",
            cookies={"hamz_session": token2},
            headers={"X-CSRF-Token": csrf2},
        )
        assert idor_resp.status_code == 403


def test_admin_jobs_status_and_sweep_endpoints() -> None:
    """Verify admin endpoints return queue metrics and execute on-demand sweeps."""
    client = TestClient(app)
    engine = _get_engine()
    with Session(engine) as db:
        admin_id, admin_token, admin_csrf, _ = _create_user_with_session(
            db, email=f"admin.{uuid4().hex[:8]}@example.com", role_code="super_admin"
        )
        app_id, app_token, app_csrf, _ = _create_user_with_session(
            db, email=f"app.{uuid4().hex[:8]}@example.com", role_code="applicant"
        )

        # GET /api/v1/admin/jobs/status as admin -> 200
        status_resp = client.get(
            "/api/v1/admin/jobs/status",
            cookies={"hamz_session": admin_token},
        )
        assert status_resp.status_code == 200
        data = status_resp.json()
        assert "jobs_queued" in data
        assert "notifications_sent" in data
        assert "reminders_queued" in data

        # GET /api/v1/admin/jobs/status as applicant -> 403
        forbidden_resp = client.get(
            "/api/v1/admin/jobs/status",
            cookies={"hamz_session": app_token},
        )
        assert forbidden_resp.status_code == 403

        # POST /api/v1/admin/jobs/sweep with CSRF -> 200
        sweep_resp = client.post(
            "/api/v1/admin/jobs/sweep?batch_size=10",
            cookies={"hamz_session": admin_token},
            headers={"X-CSRF-Token": admin_csrf},
        )
        assert sweep_resp.status_code == 200
        sweep_data = sweep_resp.json()
        assert sweep_data["status"] == "OK"
        assert "duration_seconds" in sweep_data
        assert "jobs_processed" in sweep_data
