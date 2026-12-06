"""Phase 7 permission matrix (HM-035 / SEC-11).

Three layers:

1. **Coverage** – every API route must appear in ``POLICY``. Adding a route without declaring
   who may call it fails the build, so nothing ships untested.
2. **Role matrix** – every route x every actor. Actors outside the allowed set must get 401
   (anonymous) or 403/404 (authenticated) and the response must not leak the owner's data.
   Allowed actors must get past authentication/authorisation (any status except 401/403).
3. **Object-level isolation** – realistic requests against another party's records
   (applicant -> other applicant, consultant -> unassigned case) must be denied.

Expectations follow docs/06 §4/§8.2 as implemented. Known divergences between docs/06 and the
implementation are recorded in docs/evidence/phase7/risk-register.md, not silently encoded.
Synthetic data only.
"""

from __future__ import annotations

from typing import Any

import pytest
from cryptography.fernet import Fernet

from app.main import create_app
from tests.phase7_support import (
    ACTORS,
    MIGRATION_URL,
    World,
    build_world,
    iter_api_routes,
)

pytestmark = pytest.mark.skipif(not MIGRATION_URL, reason="MIGRATION_DATABASE_URL not set")

PUBLIC = "public"  # no authentication required
SELF = "self"  # any signed-in user acting on their own account (auth/*)

A, AO = "applicant", "applicant_other"
C, CO = "consultant", "consultant_other"
OPS, DM, SA = "operations_staff", "document_manager", "super_admin"
AUTHENTICATED = frozenset({A, AO, C, CO, OPS, DM, SA})
STAFF = frozenset({C, CO, OPS, DM, SA})


def only(*actors: str) -> frozenset[str]:
    return frozenset(actors)


def all_but(*actors: str) -> frozenset[str]:
    return AUTHENTICATED - set(actors)


P = "/api/v1"

# (method, path) -> PUBLIC | SELF | frozenset of actors that must get past authorisation.
POLICY: dict[tuple[str, str], Any] = {
    # --- public / health ---------------------------------------------------------------
    ("GET", f"{P}/health"): PUBLIC,
    ("GET", f"{P}/ready"): PUBLIC,
    ("GET", f"{P}/public/meta"): PUBLIC,
    ("GET", f"{P}/public/consultation-types"): PUBLIC,
    ("POST", f"{P}/public/enquiries"): PUBLIC,
    ("POST", f"{P}/public/assessments"): PUBLIC,
    ("GET", f"{P}/public/booking/consultation-types"): PUBLIC,
    ("GET", f"{P}/public/booking/slots"): PUBLIC,
    # --- auth ----------------------------------------------------------------------------
    ("POST", f"{P}/auth/register"): PUBLIC,
    ("POST", f"{P}/auth/verify-email"): PUBLIC,
    ("POST", f"{P}/auth/login"): PUBLIC,
    ("POST", f"{P}/auth/password-reset/request"): PUBLIC,
    ("POST", f"{P}/auth/password-reset/confirm"): PUBLIC,
    ("POST", f"{P}/auth/csrf-bootstrap"): SELF,
    ("POST", f"{P}/auth/mfa/verify"): SELF,
    ("GET", f"{P}/auth/me"): SELF,
    ("POST", f"{P}/auth/refresh"): SELF,
    ("POST", f"{P}/auth/logout"): SELF,
    ("POST", f"{P}/auth/sessions/revoke-all"): SELF,
    ("POST", f"{P}/auth/password/change"): SELF,
    ("POST", f"{P}/auth/mfa/enroll"): SELF,
    ("POST", f"{P}/auth/mfa/confirm"): SELF,
    ("POST", f"{P}/auth/mfa/remove"): SELF,
    # --- applicant self-service ----------------------------------------------------------
    ("GET", f"{P}/applicant/profile"): only(A, AO),
    ("GET", f"{P}/applicant/profile/{{applicant_id}}"): only(A, C, OPS, DM, SA),
    ("GET", f"{P}/applicant/enquiries"): AUTHENTICATED,
    ("POST", f"{P}/applicant/enquiries"): AUTHENTICATED,
    ("GET", f"{P}/applicant/cases"): AUTHENTICATED,
    ("GET", f"{P}/applicant/cases/{{case_id}}"): only(A, C, OPS, DM, SA),
    ("GET", f"{P}/applicant/cases/{{case_id}}/messages"): only(A),
    ("POST", f"{P}/applicant/cases/{{case_id}}/messages"): all_but(DM),
    ("POST", f"{P}/applicant/cases/{{case_id}}/messages/read"): only(A),
    ("GET", f"{P}/applicant/messages/unread-count"): all_but(DM),
    ("GET", f"{P}/applicant/documents"): AUTHENTICATED,
    ("GET", f"{P}/applicant/documents/requests"): AUTHENTICATED,
    ("GET", f"{P}/applicant/documents/{{document_id}}"): only(A, C, OPS, DM, SA),
    ("GET", f"{P}/applicant/documents/{{document_id}}/download"): only(A, C, DM, SA),
    ("POST", f"{P}/applicant/documents/upload"): all_but(OPS),
    ("POST", f"{P}/applicant/documents/{{document_id}}/versions"): all_but(OPS),
    ("GET", f"{P}/applicant/appointments"): all_but(DM),
    ("GET", f"{P}/applicant/appointments/{{appointment_id}}"): only(A, C, OPS, SA),
    ("POST", f"{P}/applicant/appointments/book"): all_but(DM),
    ("POST", f"{P}/applicant/appointments/{{appointment_id}}/cancel"): all_but(DM),
    ("POST", f"{P}/applicant/appointments/{{appointment_id}}/reschedule"): all_but(DM),
    ("GET", f"{P}/applicant/notifications"): only(A, AO, OPS, SA),
    ("PATCH", f"{P}/applicant/notifications/{{notification_id}}/read"): AUTHENTICATED,
    # --- staff: directory / audit / jobs -------------------------------------------------
    ("GET", f"{P}/admin/staff"): STAFF,
    ("GET", f"{P}/admin/audit-logs"): only(SA),
    ("GET", f"{P}/admin/jobs/status"): only(OPS, SA),
    ("POST", f"{P}/admin/jobs/sweep"): only(OPS, SA),
    # --- staff: enquiries ------------------------------------------------------------------
    ("GET", f"{P}/admin/enquiries"): only(C, CO, OPS, SA),
    ("GET", f"{P}/admin/enquiries/{{enquiry_id}}"): only(C, CO, OPS, SA),
    ("GET", f"{P}/admin/enquiries/{{enquiry_id}}/assessment"): only(C, CO, OPS, SA),
    ("PATCH", f"{P}/admin/enquiries/{{enquiry_id}}/status"): only(C, CO, OPS, SA),
    ("POST", f"{P}/admin/enquiries/{{enquiry_id}}/convert"): only(C, CO, OPS, SA),
    # --- staff: cases, notes, tasks ------------------------------------------------------
    ("GET", f"{P}/admin/cases"): STAFF,
    ("POST", f"{P}/admin/cases"): only(C, CO, SA),
    ("GET", f"{P}/admin/cases/{{case_id}}"): only(C, OPS, DM, SA),
    ("PATCH", f"{P}/admin/cases/{{case_id}}/status"): only(C, CO, SA),
    ("POST", f"{P}/admin/cases/{{case_id}}/assign"): only(C, CO, SA),
    ("GET", f"{P}/admin/cases/{{case_id}}/notes"): only(C, SA),
    ("POST", f"{P}/admin/cases/{{case_id}}/notes"): only(C, CO, SA),
    ("GET", f"{P}/admin/cases/{{case_id}}/tasks"): only(C, OPS, DM, SA),
    ("POST", f"{P}/admin/cases/{{case_id}}/tasks"): only(C, CO, OPS, SA),
    ("PATCH", f"{P}/admin/tasks/{{task_id}}"): only(C, OPS, SA),
    # --- staff: messages -----------------------------------------------------------------
    ("GET", f"{P}/admin/messages/threads"): only(C, CO, OPS, SA),
    ("GET", f"{P}/admin/cases/{{case_id}}/messages"): only(C, OPS, SA),
    ("POST", f"{P}/admin/cases/{{case_id}}/messages"): only(C, CO, OPS, SA),
    ("POST", f"{P}/admin/cases/{{case_id}}/messages/read"): only(C, OPS, SA),
    # --- staff: documents ----------------------------------------------------------------
    ("GET", f"{P}/admin/documents"): STAFF,
    ("GET", f"{P}/admin/documents/requests"): STAFF,
    ("POST", f"{P}/admin/documents/requests"): STAFF,
    ("POST", f"{P}/admin/documents/requests/{{request_id}}/review"): only(C, CO, DM, SA),
    ("GET", f"{P}/admin/documents/{{document_id}}"): only(C, OPS, DM, SA),
    ("GET", f"{P}/admin/documents/{{document_id}}/download"): only(C, DM, SA),
    # --- staff: appointments & availability ----------------------------------------------
    ("GET", f"{P}/admin/appointments"): only(C, CO, OPS, SA),
    ("GET", f"{P}/admin/appointments/sync-status"): only(C, CO, OPS, SA),
    ("POST", f"{P}/admin/appointments/sync-trigger"): only(C, CO, OPS, SA),
    ("POST", f"{P}/admin/appointments/{{appointment_id}}/override"): only(C, CO, OPS, SA),
    ("GET", f"{P}/consultant/appointments"): only(C, CO, OPS, SA),
    ("GET", f"{P}/consultant/availability"): only(C, CO, OPS, SA),
    ("POST", f"{P}/consultant/availability"): only(C, CO, OPS, SA),
    ("DELETE", f"{P}/consultant/availability/{{rule_id}}"): only(C, CO, OPS, SA),
    ("GET", f"{P}/consultant/blackouts"): only(C, CO, OPS, SA),
    ("POST", f"{P}/consultant/blackouts"): only(C, CO, OPS, SA),
    ("DELETE", f"{P}/consultant/blackouts/{{blackout_id}}"): only(C, CO, OPS, SA),
}

ROUTES = sorted(
    {(m, p) for m, p, _, _ in iter_api_routes(create_app())},
    # Reads first so deletes/state changes during the sweep cannot mask a read result.
    key=lambda mp: (mp[0] != "GET", mp[0] == "DELETE", mp[1]),
)


@pytest.fixture(scope="module")
def world() -> World:
    return build_world(create_app())


# ---------------------------------------------------------------------------------------
# Layer 1: coverage
# ---------------------------------------------------------------------------------------
def test_every_route_has_a_declared_policy() -> None:
    declared = set(POLICY)
    actual = set(ROUTES)
    assert not (actual - declared), (
        f"Routes missing from the permission matrix: {actual - declared}"
    )
    assert not (declared - actual), f"Stale matrix entries: {declared - actual}"


# ---------------------------------------------------------------------------------------
# Layer 2: role matrix
# ---------------------------------------------------------------------------------------
def _send(world: World, method: str, path: str, actor: str) -> Any:
    kwargs: dict[str, Any] = {"headers": world.headers[actor]}
    if method != "GET":
        kwargs["json"] = {}
    return world.client.request(method, world.path(path), **kwargs)


@pytest.mark.parametrize(("method", "path"), ROUTES, ids=[f"{m} {p}" for m, p in ROUTES])
def test_role_matrix(world: World, method: str, path: str) -> None:
    policy = POLICY[(method, path)]
    failures: list[str] = []

    if policy == PUBLIC:
        res = _send(world, method, path, "anonymous")
        if res.status_code in (401, 403):
            failures.append(f"anonymous got {res.status_code} on a public route")
    elif policy == SELF:
        # Only the unauthenticated path is exercised here: positive calls would log the
        # shared test actors out. Auth flows are covered by test_wp9_4_auth_api.py.
        res = _send(world, method, path, "anonymous")
        if res.status_code not in (401, 403):
            failures.append(f"anonymous got {res.status_code}, expected 401/403")
    else:
        allowed: frozenset[str] = policy
        for actor in ACTORS:
            res = _send(world, method, path, actor)
            code = res.status_code
            if actor == "anonymous":
                if code != 401:
                    failures.append(f"anonymous got {code}, expected 401")
            elif actor in allowed:
                if code in (401, 403):
                    failures.append(f"{actor} got {code}, expected to be authorised")
            else:
                if code not in (403, 404):
                    failures.append(f"{actor} got {code}, expected 403/404")
                leaked = [m for m in world.applicant_markers if m in res.text]
                if leaked:
                    failures.append(f"{actor} denial leaked applicant data: {leaked}")

    assert not failures, f"{method} {path}: " + "; ".join(failures)


# ---------------------------------------------------------------------------------------
# Layer 3: object-level isolation with realistic payloads
# ---------------------------------------------------------------------------------------
OBJECT_CASES: list[tuple[str, str, str, dict[str, Any] | None]] = [
    # Another applicant probing the owner's records.
    ("GET", f"{P}/applicant/cases/{{case_id}}", AO, None),
    ("GET", f"{P}/applicant/cases/{{case_id}}/messages", AO, None),
    ("POST", f"{P}/applicant/cases/{{case_id}}/messages", AO, {"body": "probe"}),
    ("GET", f"{P}/applicant/documents/{{document_id}}", AO, None),
    ("GET", f"{P}/applicant/documents/{{document_id}}/download", AO, None),
    ("GET", f"{P}/applicant/appointments/{{appointment_id}}", AO, None),
    ("POST", f"{P}/applicant/appointments/{{appointment_id}}/cancel", AO, {"reason": "probe"}),
    ("GET", f"{P}/applicant/profile/{{applicant_id}}", AO, None),
    # A consultant probing a case assigned to someone else.
    ("GET", f"{P}/admin/cases/{{case_id}}", CO, None),
    ("GET", f"{P}/admin/cases/{{case_id}}/notes", CO, None),
    ("POST", f"{P}/admin/cases/{{case_id}}/notes", CO, {"body": "probe"}),
    ("GET", f"{P}/admin/cases/{{case_id}}/tasks", CO, None),
    ("POST", f"{P}/admin/cases/{{case_id}}/tasks", CO, {"title": "probe task"}),
    ("PATCH", f"{P}/admin/tasks/{{task_id}}", CO, {"title": "hijacked"}),
    ("GET", f"{P}/admin/cases/{{case_id}}/messages", CO, None),
    ("POST", f"{P}/admin/cases/{{case_id}}/messages", CO, {"body": "probe"}),
    (
        "PATCH",
        f"{P}/admin/cases/{{case_id}}/status",
        CO,
        {
            "internal_status": "COMPLETED_CLOSED",
            "summary": "probe",
        },
    ),
    ("GET", f"{P}/admin/documents/{{document_id}}", CO, None),
    ("GET", f"{P}/admin/documents/{{document_id}}/download", CO, None),
    (
        "POST",
        f"{P}/admin/appointments/{{appointment_id}}/override",
        CO,
        {
            "status": "NO_SHOW",
            "reason": "probe",
        },
    ),
    ("GET", f"{P}/applicant/profile/{{applicant_id}}", CO, None),
    # Internal notes are never reachable by non-consultant staff roles (docs/06 §8.2).
    ("GET", f"{P}/admin/cases/{{case_id}}/notes", OPS, None),
    ("GET", f"{P}/admin/cases/{{case_id}}/notes", DM, None),
    ("POST", f"{P}/admin/cases/{{case_id}}/notes", OPS, {"body": "probe"}),
]


@pytest.mark.parametrize(
    ("method", "path", "actor", "body"),
    OBJECT_CASES,
    ids=[f"{a}:{m} {p}" for m, p, a, _ in OBJECT_CASES],
)
def test_object_level_isolation(
    world: World, method: str, path: str, actor: str, body: dict[str, Any] | None
) -> None:
    res = world.client.request(method, world.path(path), headers=world.headers[actor], json=body)
    assert res.status_code in (403, 404), f"{actor} {method} {path} -> {res.status_code} {res.text}"
    assert "PHASE7-INTERNAL-NOTE-MARKER" not in res.text
    for marker in world.applicant_markers:
        assert marker not in res.text


def test_owner_and_assigned_consultant_retain_access(world: World) -> None:
    """Positive control: isolation must not lock out the legitimate parties."""
    checks = [
        (A, f"{P}/applicant/cases/{{case_id}}"),
        (A, f"{P}/applicant/documents/{{document_id}}/download"),
        (C, f"{P}/admin/cases/{{case_id}}/notes"),
        (C, f"{P}/admin/cases/{{case_id}}/tasks"),
        # Applicant-level assignment grants access to case-less uploads (docs/06 §8.2).
        (C, f"{P}/admin/documents/{{document_id}}"),
        (C, f"{P}/applicant/documents/{{document_id}}"),
    ]
    for actor, path in checks:
        res = world.client.get(world.path(path), headers=world.headers[actor])
        assert res.status_code == 200, f"{actor} {path} -> {res.status_code} {res.text}"
    notes = world.client.get(
        world.path(f"{P}/admin/cases/{{case_id}}/notes"), headers=world.headers[C]
    )
    assert "PHASE7-INTERNAL-NOTE-MARKER" in notes.text


def test_availability_and_blackouts_persist_and_are_owner_scoped(world: World) -> None:
    """Regression (Phase 7): create/delete previously flushed without commit and were lost.

    Deletes are owner-scoped: another consultant's id is reported as 404 and nothing is removed.
    """
    owner, other = world.headers[C], world.headers[CO]
    rule = world.client.post(
        f"{P}/consultant/availability",
        headers=owner,
        json={"day_of_week": 4, "local_start_time": "13:00", "local_end_time": "14:00"},
    )
    assert rule.status_code == 201, rule.text
    rule_id = rule.json()["id"]

    def owner_rule_ids() -> set[str]:
        res = world.client.get(f"{P}/consultant/availability", headers=owner)
        return {r["id"] for r in res.json()}

    assert rule_id in owner_rule_ids(), "created rule was not persisted"
    foreign = world.client.delete(f"{P}/consultant/availability/{rule_id}", headers=other)
    assert foreign.status_code == 404
    assert rule_id in owner_rule_ids(), "foreign delete removed the rule"
    mine = world.client.delete(f"{P}/consultant/availability/{rule_id}", headers=owner)
    assert mine.status_code == 204
    assert rule_id not in owner_rule_ids(), "owner delete was not persisted"

    start = "2031-03-01T00:00:00+00:00"
    blackout = world.client.post(
        f"{P}/consultant/blackouts",
        headers=owner,
        json={"starts_at": start, "ends_at": "2031-03-01T04:00:00+00:00"},
    )
    assert blackout.status_code == 201, blackout.text
    blackout_id = blackout.json()["id"]
    listing = world.client.get(f"{P}/consultant/blackouts", headers=owner).json()
    assert any(b["id"] == blackout_id for b in listing), "created blackout was not persisted"
    foreign = world.client.delete(f"{P}/consultant/blackouts/{blackout_id}", headers=other)
    assert foreign.status_code == 404
    assert (
        world.client.delete(f"{P}/consultant/blackouts/{blackout_id}", headers=owner).status_code
        == 204
    )


def test_task_create_rejects_mismatched_applicant(world: World) -> None:
    res = world.client.post(
        world.path(f"{P}/admin/cases/{{case_id}}/tasks"),
        headers=world.headers[SA],
        json={"title": "mismatch", "applicant_id": str(world.ids["applicant_id_other"])},
    )
    assert res.status_code == 400, res.text
    assert res.json()["error"]["code"] == "APPLICANT_CASE_MISMATCH"


# ---------------------------------------------------------------------------------------
# SEC-11: in-request sweep endpoints are local/test only
# ---------------------------------------------------------------------------------------
@pytest.mark.parametrize("path", [f"{P}/admin/jobs/sweep", f"{P}/admin/appointments/sync-trigger"])
def test_sweep_endpoints_hidden_when_disabled(
    world: World, path: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    from app.core.config import get_settings

    monkeypatch.setattr(get_settings(), "admin_sweep_endpoints_enabled", False)
    res = world.client.post(path, headers=world.headers[SA])
    assert res.status_code == 404


def test_sweep_endpoints_prohibited_in_deployed_settings() -> None:
    from pydantic import ValidationError

    from app.core.config import Settings

    with pytest.raises(ValidationError, match="sweep"):
        Settings(
            environment="production",
            public_base_url="https://example.invalid",
            email_provider_mode="ses",
            database_url="postgresql+psycopg://u:p@db/hamz",
            local_encryption_key=Fernet.generate_key().decode(),
            cookie_secure=True,
            storage_backend="s3",
            s3_document_bucket="bucket",
            s3_kms_key_id="arn:aws:kms:ap-southeast-2:111122223333:key/1234abcd-12ab-34cd-56ef-1234567890ab",
            scanner_mode="guardduty_s3",
            allowed_origins=["https://www.example.invalid"],
            admin_sweep_endpoints_enabled=True,
        )
    deployed = Settings(
        environment="production",
        public_base_url="https://example.invalid",
        email_provider_mode="ses",
        database_url="postgresql+psycopg://u:p@db/hamz",
        local_encryption_key=Fernet.generate_key().decode(),
        cookie_secure=True,
        storage_backend="s3",
        s3_document_bucket="bucket",
        s3_kms_key_id="arn:aws:kms:ap-southeast-2:111122223333:key/1234abcd-12ab-34cd-56ef-1234567890ab",
        scanner_mode="guardduty_s3",
        allowed_origins=["https://www.example.invalid"],
    )
    assert deployed.effective_admin_sweep_endpoints_enabled is False
