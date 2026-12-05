"""Phase 7 session hardening confirmations (SEC-09). Synthetic data only.

Rotation/replay and CSRF are covered in test_wp9_2_security_core.py. These tests pin the
remaining SEC-09 evidence: cookie attributes, session revocation on password reset, and that
a revoked session yields no data. Idle timeout and the ``__Host-`` prefix are open owner
decisions (docs/evidence/phase7/risk-register.md).
"""

from __future__ import annotations

import os
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.main import create_app
from app.security.auth_tokens import AuthTokenService
from app.security.sessions import build_session_cookie_params
from tests.test_wp11_documents import _create_test_user_with_session

MIGRATION_URL = os.getenv("MIGRATION_DATABASE_URL")
pytestmark = pytest.mark.skipif(not MIGRATION_URL, reason="MIGRATION_DATABASE_URL not set")
ORIGIN = "http://localhost:3000"


def test_session_cookie_attributes(monkeypatch: pytest.MonkeyPatch) -> None:
    params = build_session_cookie_params()
    assert params["httponly"] is True
    assert params["path"] == "/"
    assert params["samesite"] in ("lax", "strict")
    assert params["max_age"] == get_settings().session_ttl_hours * 3600
    monkeypatch.setattr(get_settings(), "cookie_secure", True)
    assert build_session_cookie_params()["secure"] is True


def test_login_sets_httponly_cookie_and_never_returns_session_token_in_body() -> None:
    client = TestClient(create_app())
    assert MIGRATION_URL is not None
    email = f"p7.sess.{uuid4().hex[:8]}@example.com"
    with Session(create_engine(MIGRATION_URL, future=True)) as db:
        _create_test_user_with_session(db, client, email=email, role_code="applicant")
    res = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": "Valid!Passw0rd#2026"},
        headers={"Origin": ORIGIN},
    )
    assert res.status_code == 200, res.text
    cookie = res.headers["set-cookie"].lower()
    assert "hamz_session=" in cookie
    assert "httponly" in cookie
    assert "samesite=" in cookie
    session_value = res.cookies.get("hamz_session")
    assert session_value and session_value not in res.text


def test_password_reset_revokes_every_existing_session() -> None:
    client = TestClient(create_app())
    assert MIGRATION_URL is not None
    email = f"p7.reset.{uuid4().hex[:8]}@example.com"
    with Session(create_engine(MIGRATION_URL, future=True)) as db:
        _, session_token, csrf = _create_test_user_with_session(
            db, client, email=email, role_code="applicant"
        )
        token = AuthTokenService(db).issue_password_reset_token(email=email)
    assert token
    headers = {"Cookie": f"hamz_session={session_token}", "Origin": ORIGIN}
    assert client.get("/api/v1/auth/me", headers=headers).status_code == 200

    res = client.post(
        "/api/v1/auth/password-reset/confirm",
        json={"token": token, "new_password": "N3w!Synthetic#Passw0rd"},
        headers={"Origin": ORIGIN},
    )
    assert res.status_code == 200, res.text

    assert client.get("/api/v1/auth/me", headers=headers).status_code == 401
    write = client.post("/api/v1/auth/logout", headers={**headers, "X-CSRF-Token": csrf})
    assert write.status_code in (401, 403)
    # The token is single use.
    again = client.post(
        "/api/v1/auth/password-reset/confirm",
        json={"token": token, "new_password": "An0ther!Synthetic#Pass"},
        headers={"Origin": ORIGIN},
    )
    assert again.status_code == 400
