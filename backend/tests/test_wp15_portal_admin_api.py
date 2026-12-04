"""WP15: API support for the production applicant portal and staff workspace.

Covers the endpoints added for the portal/admin UIs and the consultant
assignment scoping added to document requests. Synthetic data only.
"""

import os
from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.main import create_app
from app.models.appointments import Appointment
from app.models.cases import Case
from app.models.enums import AppointmentStatus, MeetingMode
from app.models.intake import Applicant
from app.repositories.appointment_repo import AppointmentRepository
from app.repositories.case_repo import CaseRepository
from tests.test_wp11_documents import VALID_PDF_BYTES, _create_test_user_with_session

MIGRATION_URL = os.getenv("MIGRATION_DATABASE_URL")
ORIGIN = "http://localhost:3000"

pytestmark = pytest.mark.skipif(not MIGRATION_URL, reason="MIGRATION_DATABASE_URL not set")


def _headers(session_token: str, csrf_token: str) -> dict[str, str]:
    return {
        "Cookie": f"hamz_session={session_token}",
        "X-CSRF-Token": csrf_token,
        "Origin": ORIGIN,
    }


def _seed_scope() -> dict[str, object]:
    """Two consultants, two applicants, each applicant's case assigned to one consultant."""
    assert MIGRATION_URL is not None
    engine = create_engine(MIGRATION_URL, future=True)
    client = TestClient(create_app())
    uid = uuid4().hex[:8]

    with Session(engine) as db:
        cons1_id, s_c1, x_c1 = _create_test_user_with_session(
            db, client, email=f"wp15.cons1.{uid}@example.com", role_code="consultant"
        )
        _, s_c2, x_c2 = _create_test_user_with_session(
            db, client, email=f"wp15.cons2.{uid}@example.com", role_code="consultant"
        )
        _, s_admin, x_admin = _create_test_user_with_session(
            db, client, email=f"wp15.admin.{uid}@example.com", role_code="super_admin"
        )

        app_email = f"wp15.app.{uid}@example.com"
        applicant = Applicant(full_name="WP15 Synthetic Applicant", email_normalized=app_email)
        db.add(applicant)
        db.flush()
        app_id = applicant.id

        case = Case(
            case_reference=CaseRepository(db).generate_case_reference(),
            applicant_id=app_id,
            visa_subclass_code="189",
            title="Synthetic Skilled Independent",
            assigned_consultant_id=cons1_id,
        )
        db.add(case)
        db.commit()
        case_id = case.id

        _, s_app, x_app = _create_test_user_with_session(
            db, client, email=app_email, role_code="applicant", applicant_id=app_id
        )

    return {
        "client": client,
        "applicant_id": app_id,
        "case_id": case_id,
        "cons1": _headers(s_c1, x_c1),
        "cons2": _headers(s_c2, x_c2),
        "admin": _headers(s_admin, x_admin),
        "applicant": _headers(s_app, x_app),
        "applicant_email": app_email,
        "cons1_id": cons1_id,
    }


def test_own_applicant_profile_resolved_from_session() -> None:
    ctx = _seed_scope()
    client: TestClient = ctx["client"]  # type: ignore[assignment]

    res = client.get("/api/v1/applicant/profile", headers=ctx["applicant"])  # type: ignore[arg-type]
    assert res.status_code == 200
    body = res.json()
    assert body["id"] == str(ctx["applicant_id"])
    assert body["email"] == ctx["applicant_email"]

    # Staff have no applicant record of their own.
    staff_res = client.get("/api/v1/applicant/profile", headers=ctx["admin"])  # type: ignore[arg-type]
    assert staff_res.status_code == 404

    # Unauthenticated.
    assert client.get("/api/v1/applicant/profile").status_code == 401


def test_staff_directory_is_staff_only_and_minimal() -> None:
    ctx = _seed_scope()
    client: TestClient = ctx["client"]  # type: ignore[assignment]

    res = client.get("/api/v1/admin/staff", headers=ctx["admin"])  # type: ignore[arg-type]
    assert res.status_code == 200
    staff = res.json()
    assert staff, "expected at least the seeded staff users"
    for member in staff:
        assert set(member.keys()) == {"id", "full_name", "roles"}
        assert "applicant" not in member["roles"]

    # Applicants hold case:read but must not see the staff directory.
    denied = client.get("/api/v1/admin/staff", headers=ctx["applicant"])  # type: ignore[arg-type]
    assert denied.status_code == 403


def test_admin_document_requests_list_route_is_reachable() -> None:
    ctx = _seed_scope()
    client: TestClient = ctx["client"]  # type: ignore[assignment]
    res = client.get(
        "/api/v1/admin/documents/requests",
        params={"applicant_id": str(ctx["applicant_id"])},
        headers=ctx["admin"],  # type: ignore[arg-type]
    )
    assert res.status_code == 200
    assert res.json() == []


def test_document_request_consultant_scope_and_review_lifecycle() -> None:
    ctx = _seed_scope()
    client: TestClient = ctx["client"]  # type: ignore[assignment]
    app_id = str(ctx["applicant_id"])
    case_id = str(ctx["case_id"])
    payload = {
        "applicant_id": app_id,
        "case_id": case_id,
        "category": "IDENTITY",
        "title": "Synthetic passport bio page",
    }

    # Unassigned consultant cannot create a request for this applicant/case.
    denied = client.post(
        "/api/v1/admin/documents/requests",
        json=payload,
        headers=ctx["cons2"],  # type: ignore[arg-type]
    )
    assert denied.status_code == 403

    created = client.post(
        "/api/v1/admin/documents/requests",
        json=payload,
        headers=ctx["cons1"],  # type: ignore[arg-type]
    )
    assert created.status_code == 201
    req_id = created.json()["id"]

    # Listing is assignment-scoped.
    listed_c1 = client.get("/api/v1/admin/documents/requests", headers=ctx["cons1"])  # type: ignore[arg-type]
    listed_c2 = client.get("/api/v1/admin/documents/requests", headers=ctx["cons2"])  # type: ignore[arg-type]
    assert any(r["id"] == req_id for r in listed_c1.json())
    assert all(r["id"] != req_id for r in listed_c2.json())

    review_url = f"/api/v1/admin/documents/requests/{req_id}/review"

    # Cannot review before an upload is received.
    early = client.post(review_url, json={"decision": "ACCEPTED"}, headers=ctx["cons1"])  # type: ignore[arg-type]
    assert early.status_code == 409

    upload = client.post(
        "/api/v1/applicant/documents/upload",
        headers=ctx["applicant"],  # type: ignore[arg-type]
        data={"category": "IDENTITY", "document_request_id": req_id, "case_id": case_id},
        files={"file": ("passport.pdf", VALID_PDF_BYTES, "application/pdf")},
    )
    assert upload.status_code == 201

    # Applicant lacks document:review.
    by_applicant = client.post(
        review_url,
        json={"decision": "ACCEPTED"},
        headers=ctx["applicant"],  # type: ignore[arg-type]
    )
    assert by_applicant.status_code == 403

    # Unassigned consultant cannot review.
    by_cons2 = client.post(review_url, json={"decision": "ACCEPTED"}, headers=ctx["cons2"])  # type: ignore[arg-type]
    assert by_cons2.status_code == 403

    # Rejection requires a reason.
    no_reason = client.post(review_url, json={"decision": "REJECTED"}, headers=ctx["cons1"])  # type: ignore[arg-type]
    assert no_reason.status_code == 400

    # Only ACCEPTED/REJECTED are valid decisions.
    bad = client.post(review_url, json={"decision": "CANCELLED"}, headers=ctx["cons1"])  # type: ignore[arg-type]
    assert bad.status_code == 400

    rejected = client.post(
        review_url,
        json={"decision": "REJECTED", "rejection_reason": "Image is blurred; please rescan."},
        headers=ctx["cons1"],  # type: ignore[arg-type]
    )
    assert rejected.status_code == 200
    assert rejected.json()["status"] == "REJECTED"

    # Applicant sees the outcome and reason on their own request list.
    mine = client.get("/api/v1/applicant/documents/requests", headers=ctx["applicant"])  # type: ignore[arg-type]
    match = next(r for r in mine.json() if r["id"] == req_id)
    assert match["rejection_reason"] == "Image is blurred; please rescan."

    # Re-upload moves it back to RECEIVED, then acceptance succeeds.
    reupload = client.post(
        "/api/v1/applicant/documents/upload",
        headers=ctx["applicant"],  # type: ignore[arg-type]
        data={"category": "IDENTITY", "document_request_id": req_id, "case_id": case_id},
        files={"file": ("passport-rescan.pdf", VALID_PDF_BYTES, "application/pdf")},
    )
    assert reupload.status_code == 201
    accepted = client.post(review_url, json={"decision": "ACCEPTED"}, headers=ctx["cons1"])  # type: ignore[arg-type]
    assert accepted.status_code == 200
    assert accepted.json()["status"] == "ACCEPTED"
    assert UUID(accepted.json()["id"]) == UUID(req_id)


STAFF_ONLY_GET_ROUTES = (
    "/api/v1/admin/appointments",
    "/api/v1/admin/appointments/sync-status",
    "/api/v1/admin/documents",
    "/api/v1/admin/documents/requests",
    "/api/v1/admin/cases",
    "/api/v1/admin/enquiries",
    "/api/v1/admin/jobs/status",
    "/api/v1/admin/audit-logs",
    "/api/v1/admin/staff",
    "/api/v1/admin/messages/threads",
    "/api/v1/consultant/appointments",
    "/api/v1/consultant/availability",
    "/api/v1/consultant/blackouts",
)


def test_applicant_cannot_reach_any_staff_route() -> None:
    """SEC-24: applicants hold appointment/document/case read permissions for their own
    records; those must never open staff (/admin, /consultant) endpoints."""
    ctx = _seed_scope()
    client: TestClient = ctx["client"]  # type: ignore[assignment]
    for path in STAFF_ONLY_GET_ROUTES:
        res = client.get(path, headers=ctx["applicant"])  # type: ignore[arg-type]
        assert res.status_code == 403, f"{path} returned {res.status_code} to an applicant"

    # State-changing staff routes are also closed (role gate runs before body handling).
    override = client.post(
        f"/api/v1/admin/appointments/{uuid4()}/override",
        json={"status": "CANCELLED", "reason": "probe"},
        headers=ctx["applicant"],  # type: ignore[arg-type]
    )
    assert override.status_code == 403
    sync = client.post("/api/v1/admin/appointments/sync-trigger", headers=ctx["applicant"])  # type: ignore[arg-type]
    assert sync.status_code == 403

    # Staff still reach them.
    for path in ("/api/v1/admin/appointments", "/api/v1/admin/documents", "/api/v1/admin/cases"):
        assert client.get(path, headers=ctx["admin"]).status_code == 200  # type: ignore[arg-type]


def test_client_visible_case_events_never_expose_internal_status_or_staff_ids() -> None:
    """A staff update marked client-visible that changes only the internal status must not
    reveal the internal status name, and applicant events must omit staff identifiers."""
    ctx = _seed_scope()
    client: TestClient = ctx["client"]  # type: ignore[assignment]
    case_id = str(ctx["case_id"])

    res = client.patch(
        f"/api/v1/admin/cases/{case_id}/status",
        json={
            "internal_status": "UNDER_PROFESSIONAL_REVIEW",
            "summary": "Your file is being reviewed by your practitioner.",
            "is_client_visible": True,
        },
        headers=ctx["cons1"],  # type: ignore[arg-type]
    )
    assert res.status_code == 200, res.text

    detail = client.get(f"/api/v1/applicant/cases/{case_id}", headers=ctx["applicant"])  # type: ignore[arg-type]
    assert detail.status_code == 200
    events = detail.json()["events"]
    shared = [e for e in events if e["summary"].startswith("Your file is being reviewed")]
    assert shared, "client-visible event should be returned to the applicant"
    for event in events:
        assert "actor_user_id" not in event
        assert event["to_status"] != "UNDER_PROFESSIONAL_REVIEW"
        assert event["from_status"] != "UNDER_PROFESSIONAL_REVIEW"
    assert "UNDER_PROFESSIONAL_REVIEW" not in detail.text

    listing = client.get("/api/v1/applicant/cases", headers=ctx["applicant"])  # type: ignore[arg-type]
    assert "UNDER_PROFESSIONAL_REVIEW" not in listing.text
    assert "actor_user_id" not in listing.text


def test_consultant_sees_and_overrides_only_own_appointments() -> None:
    ctx = _seed_scope()
    client: TestClient = ctx["client"]  # type: ignore[assignment]
    assert MIGRATION_URL is not None
    engine = create_engine(MIGRATION_URL, future=True)
    start = datetime.now(UTC) + timedelta(days=60, hours=3)
    with Session(engine) as db:
        repo = AppointmentRepository(db)
        c_type = repo.get_consultation_type_by_code("INITIAL_30")
        assert c_type is not None
        appt = Appointment(
            applicant_id=ctx["applicant_id"],
            consultant_user_id=ctx["cons1_id"],
            consultation_type_id=c_type.id,
            status=AppointmentStatus.CONFIRMED,
            starts_at=start,
            ends_at=start + timedelta(minutes=30),
            effective_starts_at=start,
            effective_ends_at=start + timedelta(minutes=30),
            applicant_timezone="Australia/Melbourne",
            consultant_timezone="Australia/Melbourne",
            meeting_mode=MeetingMode.ONLINE_VIDEO,
        )
        repo.create_appointment(appt)
        db.commit()
        appt_id = str(appt.id)

    mine = client.get("/api/v1/admin/appointments", headers=ctx["cons1"])  # type: ignore[arg-type]
    others = client.get("/api/v1/admin/appointments", headers=ctx["cons2"])  # type: ignore[arg-type]
    assert any(a["id"] == appt_id for a in mine.json())
    assert all(a["id"] != appt_id for a in others.json())

    # cons2 cannot filter their way into cons1's diary either.
    spoof = client.get(
        "/api/v1/admin/appointments",
        params={"consultant_user_id": str(ctx["cons1_id"])},
        headers=ctx["cons2"],  # type: ignore[arg-type]
    )
    assert all(a["id"] != appt_id for a in spoof.json())

    denied = client.post(
        f"/api/v1/admin/appointments/{appt_id}/override",
        json={"status": "NO_SHOW", "reason": "probe"},
        headers=ctx["cons2"],  # type: ignore[arg-type]
    )
    assert denied.status_code == 403

    allowed = client.post(
        f"/api/v1/admin/appointments/{appt_id}/override",
        json={"status": "COMPLETED", "reason": "Consultation held"},
        headers=ctx["cons1"],  # type: ignore[arg-type]
    )
    assert allowed.status_code == 200, allowed.text
    assert allowed.json()["status"] == "COMPLETED"
