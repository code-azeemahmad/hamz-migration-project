"""Shared fixtures for the Phase 7 hardening suites (HM-035).

Builds one synthetic "world" with every actor the permission matrix needs and walks the
application's routes (including FastAPI's nested ``_IncludedRouter`` wrappers) so suites can
assert that *every* route is covered. Synthetic data only.
"""

from __future__ import annotations

import os
from collections.abc import Iterator
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID, uuid4

from fastapi import FastAPI
from fastapi.routing import APIRoute
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.models.appointments import Appointment
from app.models.cases import Case
from app.models.enums import AppointmentStatus, MeetingMode
from app.models.intake import Applicant
from app.repositories.appointment_repo import AppointmentRepository
from app.repositories.case_repo import CaseRepository
from tests.test_wp11_documents import VALID_PDF_BYTES, _create_test_user_with_session

MIGRATION_URL = os.getenv("MIGRATION_DATABASE_URL")
ORIGIN = "http://localhost:3000"

# Every actor the matrix exercises. "applicant" owns the seeded records and "consultant" is
# assigned to them; the *_other actors exist only to prove object-level isolation.
ACTORS: tuple[str, ...] = (
    "anonymous",
    "applicant",
    "applicant_other",
    "consultant",
    "consultant_other",
    "operations_staff",
    "document_manager",
    "super_admin",
)

STATE_CHANGING = {"POST", "PUT", "PATCH", "DELETE"}


def iter_api_routes(app: FastAPI) -> Iterator[tuple[str, str, APIRoute, list[Any]]]:
    """Yield ``(method, full_path, route, router_level_dependencies)`` for every API route."""

    def walk(
        routes: list[Any], prefix: str, extra: list[Any]
    ) -> Iterator[tuple[str, APIRoute, list[Any]]]:
        for route in routes:
            if isinstance(route, APIRoute):
                yield prefix + route.path, route, extra
            elif hasattr(route, "original_router"):  # FastAPI >= 0.16x nested include
                ctx = route.include_context
                yield from walk(
                    route.original_router.routes,
                    prefix + ctx.prefix,
                    extra + list(ctx.dependencies),
                )
            elif hasattr(route, "routes") and hasattr(route, "path"):  # Mount
                yield from walk(route.routes, prefix + route.path, extra)

    for path, route, extra in walk(list(app.routes), "", []):
        for method in sorted(route.methods or ()):
            if method in {"HEAD", "OPTIONS"}:
                continue
            yield method, path, route, extra


def dependency_names(route: APIRoute, extra: list[Any]) -> set[str]:
    """Qualified names of every dependency callable reachable from a route."""
    names: set[str] = set()
    for dep in extra:
        call = getattr(dep, "dependency", None)
        if call is not None:
            names.add(getattr(call, "__qualname__", repr(call)).replace(".<locals>", ""))

    def visit(dependant: Any) -> None:
        for sub in dependant.dependencies:
            call = sub.call
            names.add(getattr(call, "__qualname__", repr(call)).replace(".<locals>", ""))
            visit(sub)

    visit(route.dependant)
    return names


def headers_for(session_token: str, csrf_token: str) -> dict[str, str]:
    return {
        "Cookie": f"hamz_session={session_token}",
        "X-CSRF-Token": csrf_token,
        "Origin": ORIGIN,
    }


@dataclass
class World:
    client: TestClient
    headers: dict[str, dict[str, str]]
    ids: dict[str, UUID]
    applicant_markers: list[str] = field(default_factory=list)

    def path(self, template: str) -> str:
        """Fill a route template with the owner's seeded record ids."""
        out = template
        for key, value in self.ids.items():
            out = out.replace("{" + key + "}", str(value))
        return out


def build_world(app: FastAPI) -> World:
    """Seed two applicants (each with a case), two consultants, and one of each staff role."""
    assert MIGRATION_URL is not None
    engine = create_engine(MIGRATION_URL, future=True)
    client = TestClient(app)
    uid = uuid4().hex[:8]
    headers: dict[str, dict[str, str]] = {"anonymous": {"Origin": ORIGIN}}
    ids: dict[str, UUID] = {}

    with Session(engine) as db:
        actor_ids: dict[str, UUID] = {}
        for actor, role in (
            ("consultant", "consultant"),
            ("consultant_other", "consultant"),
            ("operations_staff", "operations_staff"),
            ("document_manager", "document_manager"),
            ("super_admin", "super_admin"),
        ):
            user_id, sess, csrf = _create_test_user_with_session(
                db, client, email=f"p7.{actor}.{uid}@example.com", role_code=role
            )
            actor_ids[actor] = user_id
            headers[actor] = headers_for(sess, csrf)

        markers: list[str] = []
        for actor, consultant in (
            ("applicant", "consultant"),
            ("applicant_other", "consultant_other"),
        ):
            email = f"p7.{actor}.{uid}@example.com"
            full_name = f"Phase7 {actor} {uid}"
            markers += [email, full_name] if actor == "applicant" else []
            applicant = Applicant(
                full_name=full_name,
                email_normalized=email,
                assigned_consultant_id=actor_ids[consultant],
            )
            db.add(applicant)
            db.flush()
            case = Case(
                case_reference=CaseRepository(db).generate_case_reference(),
                applicant_id=applicant.id,
                visa_subclass_code="189",
                title=f"Synthetic case {actor}",
                assigned_consultant_id=actor_ids[consultant],
            )
            db.add(case)
            db.commit()
            suffix = "" if actor == "applicant" else "_other"
            ids["applicant_id" + suffix] = applicant.id
            ids["case_id" + suffix] = case.id
            _, sess, csrf = _create_test_user_with_session(
                db, client, email=email, role_code="applicant", applicant_id=applicant.id
            )
            headers[actor] = headers_for(sess, csrf)

        start = datetime.now(UTC) + timedelta(days=90, hours=5)
        repo = AppointmentRepository(db)
        c_type = repo.get_consultation_type_by_code("INITIAL_30")
        assert c_type is not None
        appt = Appointment(
            applicant_id=ids["applicant_id"],
            consultant_user_id=actor_ids["consultant"],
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
        ids["appointment_id"] = appt.id

    owner = headers["applicant"]
    admin = headers["super_admin"]
    consultant = headers["consultant"]

    up = client.post(
        "/api/v1/applicant/documents/upload",
        headers=owner,
        data={"category": "IDENTITY"},
        files={"file": ("p7.pdf", VALID_PDF_BYTES, "application/pdf")},
    )
    assert up.status_code == 201, up.text
    ids["document_id"] = UUID(up.json()["id"])

    req = client.post(
        "/api/v1/admin/documents/requests",
        headers=admin,
        json={
            "applicant_id": str(ids["applicant_id"]),
            "category": "ENGLISH",
            "title": "Phase 7 synthetic request",
        },
    )
    assert req.status_code == 201, req.text
    ids["request_id"] = UUID(req.json()["id"])

    msg = client.post(
        f"/api/v1/applicant/cases/{ids['case_id']}/messages",
        headers=owner,
        json={"body": "Phase 7 synthetic message"},
    )
    assert msg.status_code in (200, 201), msg.text

    enq = client.post(
        "/api/v1/applicant/enquiries",
        headers=owner,
        json={
            "full_name": "Phase7 Applicant",
            "email": f"p7.applicant.{uid}@example.com",
            "category": "SKILLED",
            "message": "Synthetic enquiry for the Phase 7 matrix.",
            "consent_accepted": True,
        },
    )
    assert enq.status_code in (200, 201), enq.text
    ids["enquiry_id"] = UUID(enq.json()["id"])

    task = client.post(
        f"/api/v1/admin/cases/{ids['case_id']}/tasks",
        headers=admin,
        json={"title": "Phase 7 synthetic task"},
    )
    assert task.status_code in (200, 201), task.text
    ids["task_id"] = UUID(task.json()["id"])

    note = client.post(
        f"/api/v1/admin/cases/{ids['case_id']}/notes",
        headers=admin,
        json={"body": "PHASE7-INTERNAL-NOTE-MARKER"},
    )
    assert note.status_code in (200, 201), note.text

    rule = client.post(
        "/api/v1/consultant/availability",
        headers=consultant,
        json={"day_of_week": 2, "local_start_time": "09:00", "local_end_time": "10:00"},
    )
    assert rule.status_code in (200, 201), rule.text
    ids["rule_id"] = UUID(rule.json()["id"])

    blackout_start = datetime.now(UTC) + timedelta(days=200)
    blackout = client.post(
        "/api/v1/consultant/blackouts",
        headers=consultant,
        json={
            "starts_at": blackout_start.isoformat(),
            "ends_at": (blackout_start + timedelta(hours=2)).isoformat(),
            "reason": "Phase 7 synthetic",
        },
    )
    assert blackout.status_code in (200, 201), blackout.text
    ids["blackout_id"] = UUID(blackout.json()["id"])

    # No notification is guaranteed to exist for the owner; a random id exercises the
    # not-found/ownership path, which is what the matrix needs.
    ids["notification_id"] = uuid4()

    return World(client=client, headers=headers, ids=ids, applicant_markers=markers)
