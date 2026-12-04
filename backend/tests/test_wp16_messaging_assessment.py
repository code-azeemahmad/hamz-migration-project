"""WP16: public Smart Assessment intake and client-staff messaging. Synthetic data only."""

import os
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

from app.main import create_app
from app.models.cases import Case
from app.models.intake import Applicant, Assessment, ConsentRecord, Enquiry
from app.models.operations import AuditLog, BackgroundJob, Message, Notification
from app.repositories.case_repo import CaseRepository
from tests.test_wp11_documents import _create_test_user_with_session
from tests.test_wp15_portal_admin_api import _headers, _seed_scope

MIGRATION_URL = os.getenv("MIGRATION_DATABASE_URL")

pytestmark = pytest.mark.skipif(not MIGRATION_URL, reason="MIGRATION_DATABASE_URL not set")

ORIGIN = {"Origin": "http://localhost:3000"}


def _engine():  # type: ignore[no-untyped-def]
    assert MIGRATION_URL is not None
    return create_engine(MIGRATION_URL, future=True)


def _assessment_payload(email: str, **overrides: object) -> dict[str, object]:
    payload: dict[str, object] = {
        "full_name": "Synthetic Assessment Person",
        "email": email,
        "phone": "+61 400 000 000",
        "preferred_contact_method": "EMAIL",
        "area_of_interest": "skilled",
        "location_status": "outside_australia",
        "answers": {
            "occupation_field": "Software engineering",
            "experience_years": "3_to_5",
            "english_level": "proficient_superior",
            "additional_notes": "Synthetic notes for local testing only.",
        },
        "eligibility_disclaimer_acknowledged": True,
        "consent_accepted": True,
    }
    payload.update(overrides)
    return payload


# ---------------------------------------------------------------------------
# Smart Assessment
# ---------------------------------------------------------------------------
def test_public_assessment_creates_enquiry_assessment_and_consent() -> None:
    ctx = _seed_scope()
    client: TestClient = ctx["client"]  # type: ignore[assignment]
    email = f"wp16.assess.{uuid4().hex[:8]}@example.com"

    res = client.post("/api/v1/public/assessments", json=_assessment_payload(email))
    assert res.status_code == 201, res.text
    body = res.json()
    assert body["status"] == "NEW"

    with Session(_engine()) as db:
        enquiry = db.get(Enquiry, body["id"])
        assert enquiry is not None
        assert enquiry.enquiry_type.value == "SMART_ASSESSMENT"
        assert enquiry.category == "Skilled Migration Assessment"
        assessment = db.scalar(select(Assessment).where(Assessment.enquiry_id == enquiry.id))
        assert assessment is not None
        assert str(assessment.id) == body["assessment_id"]
        assert assessment.answers_json["experience_years"] == "3_to_5"
        assert assessment.schema_version == "v1"
        consent = db.scalar(select(ConsentRecord).where(ConsentRecord.enquiry_id == enquiry.id))
        assert consent is not None and consent.granted

    # Staff can read the answers; applicants cannot.
    staff = client.get(
        f"/api/v1/admin/enquiries/{body['id']}/assessment",
        headers=ctx["admin"],  # type: ignore[arg-type]
    )
    assert staff.status_code == 200
    assert staff.json()["area_of_interest"] == "skilled"
    denied = client.get(
        f"/api/v1/admin/enquiries/{body['id']}/assessment",
        headers=ctx["applicant"],  # type: ignore[arg-type]
    )
    assert denied.status_code == 403

    # Duplicate within the 10-minute window is rejected.
    dup = client.post("/api/v1/public/assessments", json=_assessment_payload(email))
    assert dup.status_code == 409


@pytest.mark.parametrize(
    "overrides",
    [
        {"consent_accepted": False},
        {"eligibility_disclaimer_acknowledged": False},
    ],
)
def test_public_assessment_requires_consent_and_disclaimer(overrides: dict[str, object]) -> None:
    client = TestClient(create_app())
    email = f"wp16.noconsent.{uuid4().hex[:8]}@example.com"
    res = client.post("/api/v1/public/assessments", json=_assessment_payload(email, **overrides))
    assert res.status_code == 400


@pytest.mark.parametrize(
    "overrides",
    [
        {"answers": {"passport_number": "X1234567"}},  # unknown field: no ID documents
        {"area_of_interest": "citizenship_guarantee"},
        {"answers": {"experience_years": "40_plus"}},
        {"extra_field": "nope"},
    ],
)
def test_public_assessment_rejects_unexpected_input(overrides: dict[str, object]) -> None:
    client = TestClient(create_app())
    email = f"wp16.bad.{uuid4().hex[:8]}@example.com"
    res = client.post("/api/v1/public/assessments", json=_assessment_payload(email, **overrides))
    assert res.status_code == 422


def test_assessment_endpoint_404_for_general_enquiry() -> None:
    ctx = _seed_scope()
    client: TestClient = ctx["client"]  # type: ignore[assignment]
    res = client.post(
        "/api/v1/public/enquiries",
        json={
            "full_name": "Synthetic Contact",
            "email": f"wp16.contact.{uuid4().hex[:8]}@example.com",
            "category": "General Migration Question",
            "message": "A synthetic general enquiry message.",
            "consent_accepted": True,
        },
    )
    assert res.status_code == 201
    missing = client.get(
        f"/api/v1/admin/enquiries/{res.json()['id']}/assessment",
        headers=ctx["admin"],  # type: ignore[arg-type]
    )
    assert missing.status_code == 404


# ---------------------------------------------------------------------------
# Messaging
# ---------------------------------------------------------------------------
def _case_path(ctx: dict[str, object], audience: str) -> str:
    return f"/api/v1/{audience}/cases/{ctx['case_id']}/messages"


def test_applicant_and_assigned_consultant_exchange_messages() -> None:
    ctx = _seed_scope()
    client: TestClient = ctx["client"]  # type: ignore[assignment]

    sent = client.post(
        _case_path(ctx, "applicant"),
        json={"body": "Hello, I have a synthetic question."},
        headers=ctx["applicant"],  # type: ignore[arg-type]
    )
    assert sent.status_code == 201, sent.text
    assert sent.json()["sender_role"] == "APPLICANT"
    assert sent.json()["read_by_applicant_at"] is not None
    assert sent.json()["read_by_staff_at"] is None

    # Assigned consultant sees it as unread in the thread list.
    threads = client.get(
        "/api/v1/admin/messages/threads",
        params={"unread_only": "true"},
        headers=ctx["cons1"],  # type: ignore[arg-type]
    )
    assert threads.status_code == 200
    mine = [t for t in threads.json() if t["case_id"] == str(ctx["case_id"])]
    assert mine and mine[0]["unread_count"] == 1

    marked = client.post(
        f"{_case_path(ctx, 'admin')}/read",
        headers=ctx["cons1"],  # type: ignore[arg-type]
    )
    assert marked.status_code == 200 and marked.json()["marked_read"] == 1

    reply = client.post(
        _case_path(ctx, "admin"),
        json={"body": "Thanks, here is a synthetic reply."},
        headers=ctx["cons1"],  # type: ignore[arg-type]
    )
    assert reply.status_code == 201, reply.text
    assert reply.json()["sender_role"] == "STAFF"

    unread = client.get(
        "/api/v1/applicant/messages/unread-count",
        headers=ctx["applicant"],  # type: ignore[arg-type]
    )
    assert unread.json() == {"unread_count": 1}

    thread = client.get(_case_path(ctx, "applicant"), headers=ctx["applicant"])  # type: ignore[arg-type]
    assert thread.status_code == 200
    items = thread.json()
    assert [m["sender_role"] for m in items] == ["APPLICANT", "STAFF"]
    # Applicants never receive staff user IDs.
    for m in items:
        assert "sender_user_id" not in m

    client.post(f"{_case_path(ctx, 'applicant')}/read", headers=ctx["applicant"])  # type: ignore[arg-type]
    unread_after = client.get(
        "/api/v1/applicant/messages/unread-count",
        headers=ctx["applicant"],  # type: ignore[arg-type]
    )
    assert unread_after.json() == {"unread_count": 0}

    with Session(_engine()) as db:
        # A data-minimised email was queued: it names no message content.
        notes = list(
            db.scalars(
                select(Notification).where(
                    Notification.applicant_id == ctx["applicant_id"],
                    Notification.template_code == "NEW_MESSAGE",
                )
            )
        )
        assert len(notes) == 1
        jobs = list(
            db.scalars(
                select(BackgroundJob).where(
                    BackgroundJob.payload_json["notification_id"].astext == str(notes[0].id)
                )
            )
        )
        assert len(jobs) == 1
        assert "synthetic reply" not in str(jobs[0].payload_json)

        # Audit records exist and never contain the message body.
        audits = list(
            db.scalars(
                select(AuditLog).where(
                    AuditLog.action == "MESSAGE_SENT",
                    AuditLog.metadata_json["case_id"].astext == str(ctx["case_id"]),
                )
            )
        )
        assert len(audits) == 2
        assert all("synthetic" not in str(a.metadata_json) for a in audits)


def test_unassigned_consultant_cannot_read_or_send() -> None:
    ctx = _seed_scope()
    client: TestClient = ctx["client"]  # type: ignore[assignment]
    client.post(
        _case_path(ctx, "applicant"),
        json={"body": "Synthetic message for scope test."},
        headers=ctx["applicant"],  # type: ignore[arg-type]
    )

    assert client.get(_case_path(ctx, "admin"), headers=ctx["cons2"]).status_code == 403  # type: ignore[arg-type]
    send = client.post(
        _case_path(ctx, "admin"),
        json={"body": "Should not be allowed."},
        headers=ctx["cons2"],  # type: ignore[arg-type]
    )
    assert send.status_code == 403
    read = client.post(f"{_case_path(ctx, 'admin')}/read", headers=ctx["cons2"])  # type: ignore[arg-type]
    assert read.status_code == 403

    threads = client.get("/api/v1/admin/messages/threads", headers=ctx["cons2"])  # type: ignore[arg-type]
    assert threads.status_code == 200
    assert all(t["case_id"] != str(ctx["case_id"]) for t in threads.json())

    # Super admin sees every thread.
    admin_threads = client.get("/api/v1/admin/messages/threads", headers=ctx["admin"])  # type: ignore[arg-type]
    assert any(t["case_id"] == str(ctx["case_id"]) for t in admin_threads.json())


def test_applicant_cannot_access_another_applicants_thread() -> None:
    ctx = _seed_scope()
    other = _seed_scope()
    client: TestClient = ctx["client"]  # type: ignore[assignment]
    path = f"/api/v1/applicant/cases/{other['case_id']}/messages"

    assert client.get(path, headers=ctx["applicant"]).status_code == 404  # type: ignore[arg-type]
    send = client.post(path, json={"body": "IDOR attempt"}, headers=ctx["applicant"])  # type: ignore[arg-type]
    assert send.status_code == 404
    assert client.post(f"{path}/read", headers=ctx["applicant"]).status_code == 404  # type: ignore[arg-type]

    # Applicants cannot use the staff messaging routes at all.
    staff_path = f"/api/v1/admin/cases/{ctx['case_id']}/messages"
    assert client.get(staff_path, headers=ctx["applicant"]).status_code == 403  # type: ignore[arg-type]
    assert (
        client.post(staff_path, json={"body": "x"}, headers=ctx["applicant"]).status_code  # type: ignore[arg-type]
        == 403
    )

    with Session(_engine()) as db:
        count = db.scalar(select(Message).where(Message.body == "IDOR attempt").limit(1))
        assert count is None


def test_messages_and_internal_notes_stay_separate() -> None:
    ctx = _seed_scope()
    client: TestClient = ctx["client"]  # type: ignore[assignment]

    note = client.post(
        f"/api/v1/admin/cases/{ctx['case_id']}/notes",
        json={"body": "INTERNAL ONLY synthetic note"},
        headers=ctx["cons1"],  # type: ignore[arg-type]
    )
    assert note.status_code == 201
    client.post(
        _case_path(ctx, "admin"),
        json={"body": "Applicant-visible synthetic message"},
        headers=ctx["cons1"],  # type: ignore[arg-type]
    )

    applicant_thread = client.get(_case_path(ctx, "applicant"), headers=ctx["applicant"])  # type: ignore[arg-type]
    assert "INTERNAL ONLY" not in applicant_thread.text
    assert "Applicant-visible synthetic message" in applicant_thread.text

    notes = client.get(
        f"/api/v1/admin/cases/{ctx['case_id']}/notes",
        headers=ctx["cons1"],  # type: ignore[arg-type]
    )
    assert "Applicant-visible synthetic message" not in notes.text

    # The applicant case view never includes internal notes either.
    case_view = client.get(
        f"/api/v1/applicant/cases/{ctx['case_id']}",
        headers=ctx["applicant"],  # type: ignore[arg-type]
    )
    assert "INTERNAL ONLY" not in case_view.text


@pytest.mark.parametrize("body", ["", "   ", "x" * 4001])
def test_message_body_validation(body: str) -> None:
    ctx = _seed_scope()
    client: TestClient = ctx["client"]  # type: ignore[assignment]
    res = client.post(
        _case_path(ctx, "applicant"),
        json={"body": body},
        headers=ctx["applicant"],  # type: ignore[arg-type]
    )
    assert res.status_code in (400, 422)


def test_message_send_requires_csrf() -> None:
    ctx = _seed_scope()
    client: TestClient = ctx["client"]  # type: ignore[assignment]
    headers = dict(ctx["applicant"])  # type: ignore[call-overload]
    headers.pop("X-CSRF-Token")
    res = client.post(_case_path(ctx, "applicant"), json={"body": "No CSRF"}, headers=headers)
    assert res.status_code == 403


def test_staff_message_to_applicant_without_portal_account_skips_email() -> None:
    ctx = _seed_scope()
    client: TestClient = ctx["client"]  # type: ignore[assignment]
    with Session(_engine()) as db:
        applicant = Applicant(
            full_name="WP16 No Portal Applicant",
            email_normalized=f"wp16.noportal.{uuid4().hex[:8]}@example.com",
        )
        db.add(applicant)
        db.flush()
        case = Case(
            case_reference=CaseRepository(db).generate_case_reference(),
            applicant_id=applicant.id,
            visa_subclass_code="500",
            title="Synthetic No Portal",
        )
        db.add(case)
        db.commit()
        case_id, applicant_id = case.id, applicant.id

    res = client.post(
        f"/api/v1/admin/cases/{case_id}/messages",
        json={"body": "Synthetic message"},
        headers=ctx["admin"],  # type: ignore[arg-type]
    )
    assert res.status_code == 201
    with Session(_engine()) as db:
        assert (
            db.scalar(select(Notification).where(Notification.applicant_id == applicant_id)) is None
        )


def test_document_manager_has_no_message_access() -> None:
    ctx = _seed_scope()
    client: TestClient = ctx["client"]  # type: ignore[assignment]
    with Session(_engine()) as db:
        _, s, x = _create_test_user_with_session(
            db,
            client,
            email=f"wp16.docmgr.{uuid4().hex[:8]}@example.com",
            role_code="document_manager",
        )
    res = client.get(_case_path(ctx, "admin"), headers=_headers(s, x))
    assert res.status_code == 403
