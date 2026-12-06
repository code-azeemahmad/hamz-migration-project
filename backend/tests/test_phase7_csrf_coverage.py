"""Phase 7 CSRF / Origin coverage (HM-035 / SEC-10).

Every state-changing route must either depend on ``require_csrf`` or be on an explicit,
reviewed allow-list of pre-session routes. A behavioural check then proves that an
authenticated request without the CSRF token, or from a foreign Origin, is rejected.
"""

from __future__ import annotations

import pytest
from cryptography.fernet import Fernet
from pydantic import ValidationError

from app.core.config import Settings
from app.main import create_app
from tests.phase7_support import (
    MIGRATION_URL,
    STATE_CHANGING,
    World,
    build_world,
    dependency_names,
    iter_api_routes,
)

P = "/api/v1"

# Pre-session routes: there is no session to bind a CSRF token to. They are protected by
# rate limiting / generic responses instead (docs/07 §5), and the BFF still enforces Origin.
CSRF_EXEMPT: dict[tuple[str, str], str] = {
    ("POST", f"{P}/public/enquiries"): "anonymous public form",
    ("POST", f"{P}/public/assessments"): "anonymous public form",
    ("POST", f"{P}/auth/register"): "pre-session",
    ("POST", f"{P}/auth/verify-email"): "pre-session, single-use token",
    ("POST", f"{P}/auth/login"): "pre-session; session rotation on success",
    ("POST", f"{P}/auth/password-reset/request"): "pre-session, generic response",
    ("POST", f"{P}/auth/password-reset/confirm"): "pre-session, single-use token",
    # Issues the CSRF token itself; validate_csrf_bootstrap_origin enforces Origin/Fetch-Site.
    ("POST", f"{P}/auth/csrf-bootstrap"): "token issuer, origin-checked in handler",
}

STATE_ROUTES = sorted(
    (m, p, r, e) for m, p, r, e in iter_api_routes(create_app()) if m in STATE_CHANGING
)


def test_every_state_changing_route_requires_csrf_or_is_exempt() -> None:
    missing: list[str] = []
    for method, path, route, extra in STATE_ROUTES:
        if (method, path) in CSRF_EXEMPT:
            continue
        if "require_csrf" not in dependency_names(route, extra):
            missing.append(f"{method} {path}")
    assert not missing, f"State-changing routes without require_csrf: {missing}"


def test_csrf_exemptions_are_not_stale() -> None:
    actual = {(m, p) for m, p, _, _ in STATE_ROUTES}
    assert set(CSRF_EXEMPT) <= actual, set(CSRF_EXEMPT) - actual


def test_exempt_routes_do_not_require_an_authenticated_session_except_bootstrap() -> None:
    for method, path, route, extra in STATE_ROUTES:
        if (method, path) not in CSRF_EXEMPT or path.endswith("/csrf-bootstrap"):
            continue
        names = dependency_names(route, extra)
        assert "get_current_user" not in names, f"{method} {path} is exempt but authenticated"


# --- behavioural checks ------------------------------------------------------------------
pytestmark_db = pytest.mark.skipif(not MIGRATION_URL, reason="MIGRATION_DATABASE_URL not set")


@pytest.fixture(scope="module")
def world() -> World:
    if not MIGRATION_URL:
        pytest.skip("MIGRATION_DATABASE_URL not set")
    return build_world(create_app())


PROBES = [
    ("POST", f"{P}/applicant/cases/{{case_id}}/messages", "applicant", {"body": "csrf probe"}),
    ("POST", f"{P}/admin/cases/{{case_id}}/notes", "super_admin", {"body": "csrf probe"}),
    ("PATCH", f"{P}/admin/tasks/{{task_id}}", "super_admin", {"title": "csrf probe"}),
    ("POST", f"{P}/auth/logout", "applicant_other", None),
]


@pytestmark_db
@pytest.mark.parametrize(("method", "path", "actor", "body"), PROBES)
def test_missing_or_wrong_csrf_token_is_rejected(
    world: World, method: str, path: str, actor: str, body: dict[str, str] | None
) -> None:
    base = dict(world.headers[actor])
    no_token = {k: v for k, v in base.items() if k != "X-CSRF-Token"}
    wrong_token = {**base, "X-CSRF-Token": "not-the-token"}
    for headers in (no_token, wrong_token):
        res = world.client.request(method, world.path(path), headers=headers, json=body)
        assert res.status_code == 403, f"{method} {path} -> {res.status_code} {res.text}"


@pytestmark_db
def test_foreign_origin_is_rejected_even_with_valid_token(world: World) -> None:
    headers = {**world.headers["applicant"], "Origin": "https://evil.example"}
    res = world.client.post(
        world.path(f"{P}/applicant/cases/{{case_id}}/messages"),
        headers=headers,
        json={"body": "cross-site"},
    )
    assert res.status_code == 403
    assert res.json()["error"]["code"] == "ORIGIN_FORBIDDEN"


# --- CORS allow-list (SEC-10) ------------------------------------------------------------
_DEPLOYED = {
    "environment": "production",
    "public_base_url": "https://example.invalid",
    "email_provider_mode": "ses",
    "database_url": "postgresql+psycopg://u:p@db/hamz",
    "local_encryption_key": Fernet.generate_key().decode(),
    "cookie_secure": True,
    "storage_backend": "s3",
    "s3_document_bucket": "bucket",
    "s3_kms_key_id": (
        "arn:aws:kms:ap-southeast-2:111122223333:key/1234abcd-12ab-34cd-56ef-1234567890ab"
    ),
    "scanner_mode": "guardduty_s3",
}


@pytest.mark.parametrize(
    "origins",
    [
        ["*"],
        ["http://localhost:3000"],
        ["https://localhost:8443"],
        ["https://127.0.0.1"],
        ["http://www.example.invalid"],
    ],
)
def test_deployed_settings_reject_non_production_origins(origins: list[str]) -> None:
    with pytest.raises(ValidationError):
        Settings(**_DEPLOYED, allowed_origins=origins)


def test_deployed_settings_accept_https_production_origin() -> None:
    settings = Settings(**_DEPLOYED, allowed_origins=["https://www.example.invalid"])
    assert settings.allowed_origins == ["https://www.example.invalid"]


# --- response hardening (HM-036) ---------------------------------------------------------
def test_api_responses_are_never_cacheable(client) -> None:  # type: ignore[no-untyped-def]
    for path in ("/api/v1/health", "/api/v1/public/meta", "/api/v1/auth/me"):
        res = client.get(path)
        assert "no-store" in res.headers["cache-control"], path
        assert res.headers["x-content-type-options"] == "nosniff"
