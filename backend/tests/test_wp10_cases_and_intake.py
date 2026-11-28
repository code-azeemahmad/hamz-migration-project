import os
from datetime import UTC, datetime
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, func, select
from sqlalchemy.orm import Session

from app.main import create_app
from app.models.enums import (
    UserStatus,
)
from app.models.identity import Role, User, UserRole
from app.models.intake import Applicant
from app.models.operations import AuditLog
from app.security.passwords import hash_password
from app.security.sessions import SessionService

MIGRATION_URL = os.getenv("MIGRATION_DATABASE_URL")


def _create_test_user_with_session(
    db: Session,
    client: TestClient,
    *,
    email: str,
    role_code: str,
    applicant_id=None,
    mfa_verified: bool = True,
) -> tuple[UUID, str, str]:
    """Create test user, assign role, create session, and return tokens."""
    user = User(
        email=email,
        email_normalized=email.lower(),
        password_hash=hash_password("Valid!Passw0rd#2026"),
        full_name=f"User {role_code}",
        status=UserStatus.ACTIVE,
    )
    db.add(user)
    db.flush()
    user_id = user.id

    role = db.scalar(select(Role).where(Role.code == role_code))
    assert role is not None, f"Role {role_code} not found in database."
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
    if mfa_verified:
        issued.record.mfa_verified = True
    db.commit()

    return user_id, issued.raw_session_token, issued.raw_csrf_token


@pytest.mark.skipif(not MIGRATION_URL, reason="MIGRATION_DATABASE_URL not set")
def test_wp10_applicant_intake_and_case_lifecycle() -> None:
    assert MIGRATION_URL is not None
    engine = create_engine(MIGRATION_URL, future=True)
    app = create_app()
    client = TestClient(app)

    uid = uuid4().hex[:8]
    super_admin_email = f"wp10.admin.{uid}@example.com"
    consultant1_email = f"wp10.consultant1.{uid}@example.com"
    consultant2_email = f"wp10.consultant2.{uid}@example.com"
    ops_email = f"wp10.ops.{uid}@example.com"
    app1_email = f"wp10.applicant1.{uid}@example.com"
    app2_email = f"wp10.applicant2.{uid}@example.com"

    with Session(engine) as db:
        # Pre-create applicants
        applicant1 = Applicant(
            full_name="Synthetic Applicant 1",
            email_normalized=app1_email,
            preferred_timezone="Australia/Melbourne",
        )
        applicant2 = Applicant(
            full_name="Synthetic Applicant 2",
            email_normalized=app2_email,
            preferred_timezone="Australia/Sydney",
        )
        db.add_all([applicant1, applicant2])
        db.commit()
        app1_id = applicant1.id
        app2_id = applicant2.id

        admin_user_id, admin_sess, admin_csrf = _create_test_user_with_session(
            db, client, email=super_admin_email, role_code="super_admin"
        )
        consultant1_id, c1_sess, c1_csrf = _create_test_user_with_session(
            db, client, email=consultant1_email, role_code="consultant"
        )
        consultant2_id, c2_sess, c2_csrf = _create_test_user_with_session(
            db, client, email=consultant2_email, role_code="consultant"
        )
        ops_user_id, ops_sess, ops_csrf = _create_test_user_with_session(
            db, client, email=ops_email, role_code="operations_staff"
        )
        app1_user_id, a1_sess, a1_csrf = _create_test_user_with_session(
            db, client, email=app1_email, role_code="applicant", applicant_id=app1_id
        )
        app2_user_id, a2_sess, a2_csrf = _create_test_user_with_session(
            db, client, email=app2_email, role_code="applicant", applicant_id=app2_id
        )

    admin_headers = {"Cookie": f"hamz_session={admin_sess}", "X-CSRF-Token": admin_csrf}
    c1_headers = {"Cookie": f"hamz_session={c1_sess}", "X-CSRF-Token": c1_csrf}
    c2_headers = {"Cookie": f"hamz_session={c2_sess}", "X-CSRF-Token": c2_csrf}
    ops_headers = {"Cookie": f"hamz_session={ops_sess}", "X-CSRF-Token": ops_csrf}
    a1_headers = {"Cookie": f"hamz_session={a1_sess}", "X-CSRF-Token": a1_csrf}
    a2_headers = {"Cookie": f"hamz_session={a2_sess}", "X-CSRF-Token": a2_csrf}

    # =========================================================================
    # 1. Applicant Intake & Enquiry Submission
    # =========================================================================

    # 1.1 Missing consent rejected (400)
    res = client.post(
        "/api/v1/applicant/enquiries",
        headers=a1_headers,
        json={
            "full_name": "Synthetic Applicant 1",
            "email": app1_email,
            "category": "Skilled Migration",
            "message": "Enquiring about skilled visa options.",
            "consent_accepted": False,
        },
    )
    assert res.status_code == 400
    assert res.json()["error"]["code"] == "CONSENT_REQUIRED"

    # 1.2 Successful enquiry submission
    res = client.post(
        "/api/v1/applicant/enquiries",
        headers=a1_headers,
        json={
            "full_name": "Synthetic Applicant 1",
            "email": app1_email,
            "category": "Skilled Migration",
            "message": "Enquiring about skilled visa options and points test.",
            "consent_accepted": True,
        },
    )
    assert res.status_code == 201
    enquiry_data = res.json()
    enquiry_id = enquiry_data["id"]
    assert enquiry_data["category"] == "Skilled Migration"
    assert enquiry_data["status"] == "NEW"

    # 1.3 Rapid duplicate enquiry rejected (409)
    dup_res = client.post(
        "/api/v1/applicant/enquiries",
        headers=a1_headers,
        json={
            "full_name": "Synthetic Applicant 1",
            "email": app1_email,
            "category": "Skilled Migration",
            "message": "Enquiring about skilled visa options and points test duplicate.",
            "consent_accepted": True,
        },
    )
    assert dup_res.status_code == 409
    assert dup_res.json()["error"]["code"] == "DUPLICATE_ENQUIRY"

    # 1.4 Applicant can list their own enquiries
    list_res = client.get("/api/v1/applicant/enquiries", headers=a1_headers)
    assert list_res.status_code == 200
    enquiries = list_res.json()
    assert len(enquiries) >= 1
    assert any(e["id"] == enquiry_id for e in enquiries)

    # 1.5 Other applicant sees empty list
    other_list = client.get("/api/v1/applicant/enquiries", headers=a2_headers)
    assert other_list.status_code == 200
    assert not any(e["id"] == enquiry_id for e in other_list.json())

    # =========================================================================
    # 2. Admin Enquiry Management & Conversion
    # =========================================================================

    # 2.1 Admin lists and searches enquiries
    admin_enq_list = client.get(
        f"/api/v1/admin/enquiries?search={app1_email}", headers=admin_headers
    )
    assert admin_enq_list.status_code == 200
    assert len(admin_enq_list.json()) >= 1

    # 2.2 Operations staff updates enquiry status
    status_res = client.patch(
        f"/api/v1/admin/enquiries/{enquiry_id}/status",
        headers=ops_headers,
        json={"status": "UNDER_REVIEW"},
    )
    assert status_res.status_code == 200
    assert status_res.json()["status"] == "UNDER_REVIEW"

    # 2.3 Convert enquiry to case
    conv_res = client.post(
        f"/api/v1/admin/enquiries/{enquiry_id}/convert",
        headers=admin_headers,
        json={
            "visa_subclass_code": "189",
            "title": "Skilled Independent Visa - Applicant 1",
            "assigned_consultant_id": str(consultant1_id),
            "initial_notes": "Client has 85 points and completed skills assessment.",
        },
    )
    assert conv_res.status_code == 201
    case_from_enq = conv_res.json()
    case_id = case_from_enq["id"]
    case_ref = case_from_enq["case_reference"]
    assert case_ref.startswith("HM-2026-")
    assert case_from_enq["visa_subclass_code"] == "189"
    assert case_from_enq["assigned_consultant_id"] == str(consultant1_id)

    # 2.4 Duplicate conversion is rejected (409)
    dup_conv = client.post(
        f"/api/v1/admin/enquiries/{enquiry_id}/convert",
        headers=admin_headers,
        json={"visa_subclass_code": "190", "title": "Second attempt"},
    )
    assert dup_conv.status_code == 409
    assert dup_conv.json()["error"]["code"] == "ALREADY_CONVERTED"

    # =========================================================================
    # 3. Direct Case Creation & Case Reference Sequencing
    # =========================================================================

    # 3.1 Creating case with invalid consultant fails (400)
    inv_case = client.post(
        "/api/v1/admin/cases",
        headers=admin_headers,
        json={
            "applicant_id": str(app2_id),
            "visa_subclass_code": "482",
            "title": "TSS Visa Case",
            "assigned_consultant_id": str(app1_user_id),  # Applicant is not a consultant
        },
    )
    assert inv_case.status_code == 400
    assert inv_case.json()["error"]["code"] == "INVALID_CONSULTANT"

    # 3.2 Create valid direct case
    direct_res = client.post(
        "/api/v1/admin/cases",
        headers=admin_headers,
        json={
            "applicant_id": str(app2_id),
            "visa_subclass_code": "482",
            "title": "Temporary Skill Shortage Visa - Applicant 2",
            "assigned_consultant_id": str(consultant2_id),
        },
    )
    assert direct_res.status_code == 201
    direct_case = direct_res.json()
    case2_id = direct_case["id"]
    case2_ref = direct_case["case_reference"]
    assert case2_ref.startswith("HM-2026-")
    # Verify sequence incremented
    seq1 = int(case_ref.split("-")[-1])
    seq2 = int(case2_ref.split("-")[-1])
    assert seq2 > seq1

    # =========================================================================
    # 4. Access Control, Scoping, and IDOR Defense
    # =========================================================================

    # 4.1 Applicant 1 reads own case: receives client view only (no internal details)
    app1_view = client.get(f"/api/v1/applicant/cases/{case_id}", headers=a1_headers)
    assert app1_view.status_code == 200
    a1_data = app1_view.json()
    assert a1_data["case_reference"] == case_ref
    assert a1_data["client_visible_status"] == "RECEIVED"
    assert "internal_status" not in a1_data
    assert "events" in a1_data
    # Client visible events only
    for ev in a1_data["events"]:
        assert ev["is_client_visible"] is True

    # 4.2 IDOR check: Applicant 1 cannot access Applicant 2's case (403)
    idor_res = client.get(f"/api/v1/applicant/cases/{case2_id}", headers=a1_headers)
    assert idor_res.status_code == 403
    assert idor_res.json()["error"]["code"] == "FORBIDDEN"

    # 4.3 Consultant scoping: Consultant 2 cannot access Consultant 1's case (403)
    c2_unassigned = client.get(f"/api/v1/admin/cases/{case_id}", headers=c2_headers)
    assert c2_unassigned.status_code == 403
    assert c2_unassigned.json()["error"]["code"] == "FORBIDDEN"

    # 4.4 Consultant 1 can access their assigned case (200)
    c1_assigned = client.get(f"/api/v1/admin/cases/{case_id}", headers=c1_headers)
    assert c1_assigned.status_code == 200
    assert c1_assigned.json()["id"] == case_id

    # 4.5 Super Admin has unrestricted access to all cases
    admin_c1 = client.get(f"/api/v1/admin/cases/{case_id}", headers=admin_headers)
    admin_c2 = client.get(f"/api/v1/admin/cases/{case2_id}", headers=admin_headers)
    assert admin_c1.status_code == 200
    assert admin_c2.status_code == 200

    # =========================================================================
    # 5. Case Status Transitions & Permission Enforcement
    # =========================================================================

    # 5.1 Consultant updates status (both internal and client-visible)
    status_update = client.patch(
        f"/api/v1/admin/cases/{case_id}/status",
        headers=c1_headers,
        json={
            "internal_status": "ACTIVE_CLIENT",
            "client_visible_status": "IN_REVIEW",
            "summary": "Formal assessment completed. Reviewing visa documentation.",
            "is_client_visible": True,
        },
    )
    assert status_update.status_code == 200
    updated_data = status_update.json()
    assert updated_data["internal_status"] == "ACTIVE_CLIENT"
    assert updated_data["client_visible_status"] == "IN_REVIEW"

    # 5.2 Applicant sees updated client-visible status
    app_updated = client.get(f"/api/v1/applicant/cases/{case_id}", headers=a1_headers)
    assert app_updated.status_code == 200
    assert app_updated.json()["client_visible_status"] == "IN_REVIEW"

    # 5.3 Reassign consultant
    reassign_res = client.post(
        f"/api/v1/admin/cases/{case_id}/assign",
        headers=admin_headers,
        json={"consultant_id": str(consultant2_id)},
    )
    assert reassign_res.status_code == 200
    assert reassign_res.json()["assigned_consultant_id"] == str(consultant2_id)

    # Now Consultant 2 has access, Consultant 1 is denied
    assert client.get(f"/api/v1/admin/cases/{case_id}", headers=c2_headers).status_code == 200
    assert client.get(f"/api/v1/admin/cases/{case_id}", headers=c1_headers).status_code == 403

    # =========================================================================
    # 6. Internal Notes & Strict Confidentiality
    # =========================================================================

    # 6.1 Create pinned internal note
    note_res = client.post(
        f"/api/v1/admin/cases/{case_id}/notes",
        headers=c2_headers,
        json={
            "body": "Applicant has private MARA-sensitive circumstances to monitor.",
            "is_pinned": True,
        },
    )
    assert note_res.status_code == 201
    note_id = note_res.json()["id"]
    assert note_res.json()["is_pinned"] is True

    # 6.2 List notes: returns notes including author name
    notes_list = client.get(f"/api/v1/admin/cases/{case_id}/notes", headers=c2_headers)
    assert notes_list.status_code == 200
    notes = notes_list.json()
    assert len(notes) >= 1
    assert any(n["id"] == note_id for n in notes)

    # 6.3 Operations staff without internal_note permission cannot read/write notes (403)
    ops_read_notes = client.get(f"/api/v1/admin/cases/{case_id}/notes", headers=ops_headers)
    assert ops_read_notes.status_code == 403

    ops_write_notes = client.post(
        f"/api/v1/admin/cases/{case_id}/notes",
        headers=ops_headers,
        json={"body": "Ops staff note attempt"},
    )
    assert ops_write_notes.status_code == 403

    # 6.4 Applicant NEVER has access to internal notes endpoints (404/403)
    app_note_attempt = client.get(f"/api/v1/admin/cases/{case_id}/notes", headers=a1_headers)
    assert app_note_attempt.status_code == 403

    # =========================================================================
    # 7. Case Tasks Management
    # =========================================================================

    # 7.1 Create task
    task_res = client.post(
        f"/api/v1/admin/cases/{case_id}/tasks",
        headers=c2_headers,
        json={
            "title": "Request certified copy of passport",
            "description": "Applicant needs to upload an apostilled passport copy.",
            "priority": "HIGH",
            "assigned_to_user_id": str(consultant2_id),
        },
    )
    assert task_res.status_code == 201
    task_data = task_res.json()
    task_id = task_data["id"]
    assert task_data["priority"] == "HIGH"
    assert task_data["status"] == "OPEN"
    assert task_data["completed_at"] is None

    # 7.2 List tasks for case
    tasks_list = client.get(f"/api/v1/admin/cases/{case_id}/tasks", headers=c2_headers)
    assert tasks_list.status_code == 200
    assert any(t["id"] == task_id for t in tasks_list.json())

    # 7.3 Update task to DONE: sets completed_at
    task_done = client.patch(
        f"/api/v1/admin/tasks/{task_id}",
        headers=c2_headers,
        json={"status": "DONE"},
    )
    assert task_done.status_code == 200
    assert task_done.json()["status"] == "DONE"
    assert task_done.json()["completed_at"] is not None

    # 7.4 Reopening task clears completed_at
    task_reopened = client.patch(
        f"/api/v1/admin/tasks/{task_id}",
        headers=c2_headers,
        json={"status": "IN_PROGRESS"},
    )
    assert task_reopened.status_code == 200
    assert task_reopened.json()["status"] == "IN_PROGRESS"
    assert task_reopened.json()["completed_at"] is None

    # =========================================================================
    # 8. Audit Trail Verification
    # =========================================================================
    with Session(engine) as db:
        actions = db.scalars(select(AuditLog.action)).all()
        assert "ENQUIRY_CREATED" in actions
        assert "ENQUIRY_STATUS_CHANGED" in actions
        assert "ENQUIRY_CONVERTED" in actions
        assert "CASE_CREATED" in actions
        assert "CASE_STATUS_CHANGED" in actions
        assert "CASE_ASSIGNED" in actions
        assert "INTERNAL_NOTE_CREATED" in actions
        assert "TASK_CREATED" in actions
        assert "TASK_UPDATED" in actions
        assert "RESOURCE_ACCESS_DENIED" in actions


@pytest.mark.skipif(not MIGRATION_URL, reason="MIGRATION_DATABASE_URL not set")
def test_wp10b_concurrent_duplicate_enquiry_prevention() -> None:
    """WP10-DEF-01: Verify PostgreSQL advisory lock prevents concurrent duplicate enquiries."""
    import threading
    from concurrent.futures import ThreadPoolExecutor

    assert MIGRATION_URL is not None
    engine = create_engine(MIGRATION_URL, future=True)
    app = create_app()

    uid = uuid4().hex[:8]
    test_email = f"wp10b.dup.{uid}@example.com"
    category = "SKILLED_MIGRATION"

    # 1. Five simultaneous submissions with identical email and category
    barrier = threading.Barrier(5)
    results = []

    def submit_task():
        thread_client = TestClient(app)
        barrier.wait(timeout=5)
        res = thread_client.post(
            "/api/v1/public/enquiries",
            json={
                "full_name": "WP10B Duplicate Tester",
                "email": test_email,
                "phone": "+61400000001",
                "preferred_contact_method": "EMAIL",
                "category": category,
                "message": "Testing WP10B concurrent duplicate locking.",
                "source_page": "/contact",
                "consent_accepted": True,
            },
        )
        return res.status_code, res.json()

    with ThreadPoolExecutor(max_workers=5) as executor:
        futures = [executor.submit(submit_task) for _ in range(5)]
        for f in futures:
            results.append(f.result())

    success_responses = [r for r in results if r[0] == 201]
    duplicate_responses = [r for r in results if r[0] == 409]

    assert len(success_responses) == 1, f"Expected 1 success, got {len(success_responses)}"
    assert len(duplicate_responses) == 4, (
        f"Expected 4 duplicate rejections, got {len(duplicate_responses)}"
    )

    for _status, data in duplicate_responses:
        assert data.get("error", {}).get("code") == "DUPLICATE_ENQUIRY"

    # Verify database has exactly 1 enquiry record
    with Session(engine) as db:
        from app.models.intake import Enquiry

        count = db.scalar(
            select(func.count(Enquiry.id)).where(
                Enquiry.email_normalized == test_email,
                Enquiry.category == category,
            )
        )
        assert count == 1

    # 2. Verify submission with a DIFFERENT category is permitted
    client = TestClient(app)
    diff_cat_res = client.post(
        "/api/v1/public/enquiries",
        json={
            "full_name": "WP10B Duplicate Tester",
            "email": test_email,
            "category": "FAMILY_MIGRATION",
            "message": "Testing different category submission.",
            "consent_accepted": True,
        },
    )
    assert diff_cat_res.status_code == 201

    # 3. Verify submission from a DIFFERENT applicant is permitted concurrently
    diff_email = f"wp10b.diff.{uid}@example.com"
    diff_applicant_res = client.post(
        "/api/v1/public/enquiries",
        json={
            "full_name": "WP10B Second Applicant",
            "email": diff_email,
            "category": category,
            "message": "Testing distinct applicant submission.",
            "consent_accepted": True,
        },
    )
    assert diff_applicant_res.status_code == 201


@pytest.mark.skipif(not MIGRATION_URL, reason="MIGRATION_DATABASE_URL not set")
def test_wp10b_concurrent_case_reference_allocation() -> None:
    """WP10-DEF-02: Annual advisory lock produces consecutive references without collision."""
    import threading
    from concurrent.futures import ThreadPoolExecutor

    assert MIGRATION_URL is not None
    engine = create_engine(MIGRATION_URL, future=True)
    app = create_app()
    client = TestClient(app)

    uid = uuid4().hex[:8]
    admin_email = f"wp10b.seq.admin.{uid}@example.com"
    app_email = f"wp10b.seq.app.{uid}@example.com"

    with Session(engine) as db:
        applicant = Applicant(
            full_name="WP10B Sequence Applicant",
            email_normalized=app_email,
            preferred_timezone="Australia/Melbourne",
        )
        db.add(applicant)
        db.commit()
        app_id = applicant.id

        admin_id, admin_sess, admin_csrf = _create_test_user_with_session(
            db, client, email=admin_email, role_code="super_admin"
        )

    admin_headers = {
        "Cookie": f"hamz_session={admin_sess}",
        "X-CSRF-Token": admin_csrf,
        "Origin": "http://localhost:3000",
    }

    # 5 simultaneous case creations for the applicant
    barrier = threading.Barrier(5)
    results = []

    def create_case_task(idx):
        thread_client = TestClient(app)
        barrier.wait(timeout=5)
        res = thread_client.post(
            "/api/v1/admin/cases",
            headers=admin_headers,
            json={
                "applicant_id": str(app_id),
                "visa_subclass_code": "189",
                "title": f"Concurrent Sequence Case {idx}",
                "initial_internal_status": "ENQUIRY_RECEIVED",
                "initial_client_status": "RECEIVED",
            },
        )
        return res.status_code, res.json()

    with ThreadPoolExecutor(max_workers=5) as executor:
        futures = [executor.submit(create_case_task, i) for i in range(5)]
        for f in futures:
            results.append(f.result())

    # All 5 must succeed (HTTP 201)
    status_codes = [r[0] for r in results]
    assert all(code == 201 for code in status_codes), f"Expected all 201, got {status_codes}"

    refs = [r[1]["case_reference"] for r in results]
    assert len(refs) == 5
    assert len(set(refs)) == 5, f"All references must be distinct: {refs}"

    # Verify references are consecutive integers within current year
    current_year = datetime.now(UTC).year
    prefix = f"HM-{current_year}-"
    seq_nums = sorted([int(r[len(prefix) :]) for r in refs])
    assert len(seq_nums) == 5
    # Consecutive check: max - min == 4
    diff = seq_nums[-1] - seq_nums[0]
    assert diff == 4, f"Sequence numbers should be strictly consecutive: {seq_nums}"


@pytest.mark.skipif(not MIGRATION_URL, reason="MIGRATION_DATABASE_URL not set")
def test_wp10b_atomic_enquiry_conversion_and_rollback(monkeypatch: pytest.MonkeyPatch) -> None:
    """WP10-DEF-03: Verify atomic transaction boundary and full rollback on partial failure."""
    assert MIGRATION_URL is not None
    engine = create_engine(MIGRATION_URL, future=True)
    app = create_app()
    client = TestClient(app, raise_server_exceptions=False)

    uid = uuid4().hex[:8]
    admin_email = f"wp10b.atomic.admin.{uid}@example.com"
    consultant_email = f"wp10b.atomic.consultant.{uid}@example.com"

    with Session(engine) as db:
        admin_id, admin_sess, admin_csrf = _create_test_user_with_session(
            db, client, email=admin_email, role_code="super_admin"
        )
        consultant_id, _, _ = _create_test_user_with_session(
            db, client, email=consultant_email, role_code="consultant"
        )

    admin_headers = {
        "Cookie": f"hamz_session={admin_sess}",
        "X-CSRF-Token": admin_csrf,
        "Origin": "http://localhost:3000",
    }

    # 1. Injected failure during internal-note creation
    enq_res_1 = client.post(
        "/api/v1/public/enquiries",
        json={
            "full_name": "WP10B Rollback Prospect 1",
            "email": f"wp10b.rollback1.{uid}@example.com",
            "category": "SKILLED_MIGRATION",
            "message": "Testing atomic rollback on note failure.",
            "consent_accepted": True,
        },
    )
    assert enq_res_1.status_code == 201
    enquiry_id_1 = enq_res_1.json()["id"]

    from app.repositories.case_repo import CaseRepository

    original_create_note = CaseRepository.create_internal_note

    def failing_create_note(*args, **kwargs):
        from app.core.exceptions import AppError

        raise AppError("NOTE_CRASH", "Simulated internal-note creation crash", 500)

    monkeypatch.setattr(CaseRepository, "create_internal_note", failing_create_note)

    fail_res_1 = client.post(
        f"/api/v1/admin/enquiries/{enquiry_id_1}/convert",
        headers=admin_headers,
        json={
            "visa_subclass_code": "190",
            "title": "Should Roll Back Case 1",
            "assigned_consultant_id": str(consultant_id),
            "initial_notes": "This note creation will fail and trigger rollback",
        },
    )
    assert fail_res_1.status_code == 500

    # Verify complete rollback in database
    with Session(engine) as db:
        from app.models.cases import Case, InternalNote
        from app.models.enums import EnquiryStatus
        from app.models.intake import Enquiry

        # Enquiry MUST still be NEW, not CONVERTED
        enq1 = db.get(Enquiry, UUID(enquiry_id_1))
        assert enq1 is not None
        assert enq1.status == EnquiryStatus.NEW
        assert enq1.converted_at is None

        # Case MUST NOT exist
        rolled_back_case = db.scalar(
            select(Case).where(Case.source_enquiry_id == UUID(enquiry_id_1))
        )
        assert rolled_back_case is None

        # No notes or events for this enquiry's case
        notes = db.scalars(select(InternalNote).where(InternalNote.body.like("%Roll Back%"))).all()
        assert len(notes) == 0

    # 2. Injected failure during audit recording
    monkeypatch.setattr(CaseRepository, "create_internal_note", original_create_note)

    enq_res_2 = client.post(
        "/api/v1/public/enquiries",
        json={
            "full_name": "WP10B Rollback Prospect 2",
            "email": f"wp10b.rollback2.{uid}@example.com",
            "category": "SKILLED_MIGRATION",
            "message": "Testing atomic rollback on audit failure.",
            "consent_accepted": True,
        },
    )
    assert enq_res_2.status_code == 201
    enquiry_id_2 = enq_res_2.json()["id"]

    from app.security.audit import AuditService

    def failing_audit_record(*args, **kwargs):
        from app.core.exceptions import AppError

        raise AppError("AUDIT_WRITE_FAILED", "Simulated audit persistence failure", 500)

    monkeypatch.setattr(AuditService, "record", failing_audit_record)

    fail_res_2 = client.post(
        f"/api/v1/admin/enquiries/{enquiry_id_2}/convert",
        headers=admin_headers,
        json={
            "visa_subclass_code": "491",
            "title": "Should Roll Back Case 2",
            "assigned_consultant_id": str(consultant_id),
            "initial_notes": "Initial notes before audit failure",
        },
    )
    assert fail_res_2.status_code == 500

    # Verify complete rollback
    with Session(engine) as db:
        enq2 = db.get(Enquiry, UUID(enquiry_id_2))
        assert enq2 is not None
        assert enq2.status == EnquiryStatus.NEW
        assert enq2.converted_at is None

        rolled_back_case_2 = db.scalar(
            select(Case).where(Case.source_enquiry_id == UUID(enquiry_id_2))
        )
        assert rolled_back_case_2 is None
