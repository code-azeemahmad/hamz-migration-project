"""Applicant self-service booking: ownership and idempotency scope (portal booking work).

DEF-BOOK-01: a booking accepted any ``case_id`` / ``enquiry_id`` and linked the
appointment to it, even when it belonged to another applicant.
DEF-BOOK-02: idempotency keys were looked up across all users, so reusing another
applicant's key returned *their* appointment (including the decrypted meeting link).

Runs against the disposable ``hamz_test`` database only (see conftest.py).
"""

import os
from datetime import UTC, datetime, time, timedelta
from uuid import UUID, uuid4

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, func, select
from sqlalchemy.orm import Session

from app.models.appointments import Appointment, ConsultantAvailabilityRule, ConsultationType
from app.models.cases import Case
from app.models.enums import EnquiryType, UserStatus
from app.models.identity import Role, User, UserRole
from app.models.intake import Applicant, Enquiry
from app.repositories.case_repo import CaseRepository
from app.security.passwords import hash_password
from app.security.sessions import SessionService

DB_URL = os.getenv("MIGRATION_DATABASE_URL") or os.environ["DATABASE_URL"]


def _user(db: Session, role_code: str, label: str) -> User:
    email = f"book.{label}.{uuid4().hex[:8]}@example.com"
    user = User(
        email=email,
        email_normalized=email,
        password_hash=hash_password("Valid!Passw0rd#2026"),
        full_name=f"Booking {label}",
        status=UserStatus.ACTIVE,
    )
    db.add(user)
    db.flush()
    role = db.scalar(select(Role).where(Role.code == role_code))
    assert role is not None
    db.add(UserRole(user_id=user.id, role_id=role.id))
    db.flush()
    return user


def _applicant_session(db: Session, label: str) -> tuple[UUID, str, str]:
    """Applicant user + linked applicant profile + session. Returns (applicant_id, tok, csrf)."""
    user = _user(db, "applicant", label)
    applicant = Applicant(user_id=user.id, full_name=user.full_name, email_normalized=user.email)
    db.add(applicant)
    db.flush()
    issued = SessionService(db).create_session(
        user_id=user.id, ip_hash="test-ip", user_agent_hash="test-ua"
    )
    issued.record.mfa_verified = True
    db.commit()
    return applicant.id, issued.raw_session_token, issued.raw_csrf_token


def _case(db: Session, applicant_id: UUID, consultant_id: UUID) -> Case:
    case = Case(
        case_reference=CaseRepository(db).generate_case_reference(),
        applicant_id=applicant_id,
        visa_subclass_code="189",
        title="Synthetic booking case",
        assigned_consultant_id=consultant_id,
    )
    db.add(case)
    db.commit()
    return case


def _setup(db: Session) -> dict[str, object]:
    consultant = _user(db, "consultant", "cons")
    db.commit()
    ctype = db.scalar(
        select(ConsultationType).where(
            ConsultationType.code == "INITIAL_30", ConsultationType.is_active.is_(True)
        )
    )
    assert ctype is not None
    a_id, a_tok, a_csrf = _applicant_session(db, "a")
    b_id, b_tok, b_csrf = _applicant_session(db, "b")
    return {
        "consultant_id": consultant.id,
        "type_id": ctype.id,
        "a": (a_id, a_tok, a_csrf),
        "b": (b_id, b_tok, b_csrf),
    }


def _slot(days: int, hour: int = 0) -> str:
    start = (datetime.now(UTC) + timedelta(days=days)).replace(
        hour=hour, minute=0, second=0, microsecond=0
    )
    return start.isoformat()


def _book(client: TestClient, session: tuple[UUID, str, str], body: dict[str, object]) -> object:
    _, tok, csrf = session
    client.cookies.set("hamz_session", tok)
    return client.post(
        "/api/v1/applicant/appointments/book",
        json=body,
        headers={"X-CSRF-Token": csrf},
    )


def _count(db: Session, applicant_id: UUID) -> int:
    return int(
        db.scalar(
            select(func.count(Appointment.id)).where(Appointment.applicant_id == applicant_id)
        )
        or 0
    )


def test_booking_links_own_case_and_refuses_another_applicants_case(client: TestClient) -> None:
    engine = create_engine(DB_URL, future=True)
    with Session(engine) as db:
        ctx = _setup(db)
        a, b = ctx["a"], ctx["b"]
        assert isinstance(a, tuple) and isinstance(b, tuple)
        cid = ctx["consultant_id"]
        assert isinstance(cid, UUID)
        own_case = _case(db, a[0], cid)
        other_case = _case(db, b[0], cid)
        base = {
            "consultation_type_id": str(ctx["type_id"]),
            "consultant_user_id": str(cid),
            "applicant_timezone": "Asia/Karachi",
            "meeting_mode": "PHONE",
        }

        # Another applicant's case: refused as not found, nothing booked.
        res = _book(client, a, {**base, "starts_at": _slot(9), "case_id": str(other_case.id)})
        assert res.status_code == 404, res.text  # type: ignore[attr-defined]
        assert res.json()["error"]["code"] == "CASE_NOT_FOUND"  # type: ignore[attr-defined]
        assert _count(db, a[0]) == 0

        # Unknown case: same answer (no probing).
        res = _book(client, a, {**base, "starts_at": _slot(9), "case_id": str(uuid4())})
        assert res.status_code == 404  # type: ignore[attr-defined]

        # Own case: booked and linked.
        res = _book(client, a, {**base, "starts_at": _slot(9), "case_id": str(own_case.id)})
        assert res.status_code == 201, res.text  # type: ignore[attr-defined]
        appt = db.get(Appointment, UUID(res.json()["id"]))  # type: ignore[attr-defined]
        assert appt is not None
        assert appt.case_id == own_case.id
        assert appt.applicant_id == a[0]


def test_booking_refuses_another_applicants_enquiry(client: TestClient) -> None:
    engine = create_engine(DB_URL, future=True)
    with Session(engine) as db:
        ctx = _setup(db)
        a, b = ctx["a"], ctx["b"]
        assert isinstance(a, tuple) and isinstance(b, tuple)
        enquiry = Enquiry(
            applicant_id=b[0],
            full_name="Other Applicant",
            email_normalized=f"other.{uuid4().hex[:8]}@example.com",
            enquiry_type=EnquiryType.GENERAL_CONTACT,
            category="GENERAL",
            message="Synthetic enquiry",
        )
        db.add(enquiry)
        db.commit()
        res = _book(
            client,
            a,
            {
                "consultation_type_id": str(ctx["type_id"]),
                "consultant_user_id": str(ctx["consultant_id"]),
                "starts_at": _slot(10),
                "applicant_timezone": "Asia/Karachi",
                "meeting_mode": "PHONE",
                "enquiry_id": str(enquiry.id),
            },
        )
        assert res.status_code == 404, res.text  # type: ignore[attr-defined]
        assert res.json()["error"]["code"] == "ENQUIRY_NOT_FOUND"  # type: ignore[attr-defined]
        assert _count(db, a[0]) == 0


def test_idempotency_key_is_scoped_to_the_applicant(client: TestClient) -> None:
    engine = create_engine(DB_URL, future=True)
    with Session(engine) as db:
        ctx = _setup(db)
        a, b = ctx["a"], ctx["b"]
        assert isinstance(a, tuple) and isinstance(b, tuple)
        key = f"portal-{uuid4().hex}"
        body = {
            "consultation_type_id": str(ctx["type_id"]),
            "consultant_user_id": str(ctx["consultant_id"]),
            "starts_at": _slot(11),
            "applicant_timezone": "Asia/Karachi",
            "meeting_mode": "ONLINE_VIDEO",
            "idempotency_key": key,
        }
        first = _book(client, b, body)
        assert first.status_code == 201, first.text  # type: ignore[attr-defined]
        b_appt_id = first.json()["id"]  # type: ignore[attr-defined]

        # Same applicant repeats the request: same appointment, no duplicate.
        again = _book(client, b, body)
        assert again.json()["id"] == b_appt_id  # type: ignore[attr-defined]
        assert _count(db, b[0]) == 1

        # Another applicant reusing the key: refused, and nothing of B's is returned.
        stolen = _book(client, a, {**body, "starts_at": _slot(12)})
        assert stolen.status_code == 409  # type: ignore[attr-defined]
        payload = stolen.text  # type: ignore[attr-defined]
        assert stolen.json()["error"]["code"] == "IDEMPOTENCY_KEY_CONFLICT"  # type: ignore[attr-defined]
        assert b_appt_id not in payload
        assert "meet.google.com" not in payload
        assert _count(db, a[0]) == 0


def test_slot_search_never_offers_a_disabled_consultant(client: TestClient) -> None:
    """DEF-BOOK-03: slot search must apply the same 'active consultant' rule as booking."""
    engine = create_engine(DB_URL, future=True)
    with Session(engine) as db:
        consultant = _user(db, "consultant", "disabled")
        for dow in range(7):
            db.add(
                ConsultantAvailabilityRule(
                    consultant_user_id=consultant.id,
                    iana_timezone="Australia/Melbourne",
                    day_of_week=dow,
                    local_start_time=time(9, 0),
                    local_end_time=time(17, 0),
                    is_active=True,
                )
            )
        db.commit()
        ctype = db.scalar(select(ConsultationType).where(ConsultationType.code == "INITIAL_30"))
        assert ctype is not None
        day = (datetime.now(UTC) + timedelta(days=5)).date().isoformat()
        params = {
            "consultation_type_id": str(ctype.id),
            "start_date": day,
            "end_date": day,
            "timezone": "Australia/Melbourne",
        }

        def offered() -> bool:
            res = client.get("/api/v1/public/booking/slots", params=params)
            assert res.status_code == 200, res.text
            return any(s["consultant_user_id"] == str(consultant.id) for s in res.json()["slots"])

        assert offered()
        consultant.status = UserStatus.DISABLED
        db.commit()
        assert not offered()
        res = client.get(
            "/api/v1/public/booking/slots",
            params={**params, "consultant_user_id": str(consultant.id)},
        )
        assert res.status_code == 404
