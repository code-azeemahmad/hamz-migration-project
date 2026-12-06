"""HM-039: staff bootstrap script, first sign-in MFA enrolment, and the enrolment bypass fix."""

import os
import sys
from pathlib import Path
from uuid import uuid4

import pyotp
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

from app.db.session import SessionLocal
from app.main import create_app
from app.models.enums import AuthTokenType, UserStatus
from app.models.identity import AuthToken, Role, User, UserRole
from app.models.operations import AuditLog
from app.security.auth_tokens import AuthTokenService
from app.security.passwords import hash_password

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import bootstrap_staff  # noqa: E402

MIGRATION_URL = os.getenv("MIGRATION_DATABASE_URL")
pytestmark = pytest.mark.skipif(not MIGRATION_URL, reason="MIGRATION_DATABASE_URL not set")

PASSWORD = "Staff!Passw0rd#2026"


def _email(tag: str) -> str:
    return f"hm039.{tag}.{uuid4().hex[:8]}@example.com"


def _roles_of(db: Session, user_id) -> set[str]:
    return set(
        db.scalars(
            select(Role.code)
            .join(UserRole, UserRole.role_id == Role.id)
            .where(UserRole.user_id == user_id)
        )
    )


def test_bootstrap_creates_staff_user_queues_link_and_is_idempotent(capsys) -> None:
    email = _email("admin")
    rc = bootstrap_staff.main(
        ["--email", email.upper(), "--name", "Synthetic Admin", "--role", "super_admin"]
    )
    assert rc == 0
    out = capsys.readouterr().out
    assert email not in out and "Created staff user" in out  # masked email only

    with SessionLocal() as db:
        user = db.scalar(select(User).where(User.email_normalized == email))
        assert user is not None
        assert user.status == UserStatus.ACTIVE and user.email_verified_at is not None
        assert _roles_of(db, user.id) == {"super_admin"}
        tokens = db.scalars(
            select(AuthToken).where(
                AuthToken.user_id == user.id, AuthToken.token_type == AuthTokenType.PASSWORD_RESET
            )
        ).all()
        assert len(tokens) == 1
        audit = db.scalar(
            select(AuditLog).where(
                AuditLog.resource_id == user.id, AuditLog.action == "STAFF_ACCOUNT_BOOTSTRAPPED"
            )
        )
        assert audit is not None and audit.metadata_json["created"] is True
        first_hash = user.password_hash

    # Re-run adds a role, keeps the password, and issues a fresh link.
    rc = bootstrap_staff.main(
        [
            "--email",
            email,
            "--name",
            "Synthetic Admin",
            "--role",
            "consultant",
            "--role",
            "super_admin",
        ]
    )
    assert rc == 0
    assert "Roles added: consultant" in capsys.readouterr().out
    with SessionLocal() as db:
        user = db.scalar(select(User).where(User.email_normalized == email))
        assert _roles_of(db, user.id) == {"super_admin", "consultant"}
        assert user.password_hash == first_hash
        assert len(db.scalars(select(AuthToken).where(AuthToken.user_id == user.id)).all()) == 2


def test_bootstrap_refuses_applicant_accounts_and_bad_input(capsys) -> None:
    email = _email("applicant")
    engine = create_engine(MIGRATION_URL, future=True)
    with Session(engine) as db:
        user = User(
            email=email,
            email_normalized=email,
            password_hash=hash_password(PASSWORD),
            full_name="Synthetic Applicant",
            status=UserStatus.ACTIVE,
        )
        db.add(user)
        db.flush()
        role = db.scalar(select(Role).where(Role.code == "applicant"))
        db.add(UserRole(user_id=user.id, role_id=role.id))
        db.commit()
        user_id = user.id

    assert bootstrap_staff.main(["--email", email, "--name", "X", "--role", "consultant"]) == 2
    assert "applicant account" in capsys.readouterr().err
    with SessionLocal() as db:
        assert "consultant" not in _roles_of(db, user_id)

    assert (
        bootstrap_staff.main(["--email", "not-an-email", "--name", "X", "--role", "consultant"])
        == 2
    )
    with pytest.raises(SystemExit):  # argparse rejects non-staff roles
        bootstrap_staff.main(["--email", _email("x"), "--name", "X", "--role", "applicant"])


def _set_password_via_link(client: TestClient, email: str) -> None:
    with SessionLocal() as db:
        token = AuthTokenService(db).issue_password_reset_token(email=email)
    resp = client.post(
        "/api/v1/auth/password-reset/confirm", json={"token": token, "new_password": PASSWORD}
    )
    assert resp.status_code == 200, resp.text


def test_first_sign_in_enrols_mfa_and_password_alone_cannot_replace_it() -> None:
    email = _email("consultant")
    assert (
        bootstrap_staff.main(
            [
                "--email",
                email,
                "--name",
                "Synthetic Consultant",
                "--role",
                "consultant",
                "--no-email",
            ]
        )
        == 0
    )
    client = TestClient(create_app())
    _set_password_via_link(client, email)

    # First sign-in: MFA is required and the client is told to enrol.
    login = client.post("/api/v1/auth/login", json={"email": email, "password": PASSWORD})
    assert login.status_code == 200
    body = login.json()
    assert body["mfa_required"] is True and body["mfa_enrollment_required"] is True
    csrf = body["csrf_token"]
    enroll = client.post("/api/v1/auth/mfa/enroll", headers={"X-CSRF-Token": csrf})
    assert enroll.status_code == 200
    secret = enroll.json()["secret_base32"]
    confirm = client.post(
        "/api/v1/auth/mfa/confirm",
        headers={"X-CSRF-Token": csrf},
        json={"code": pyotp.TOTP(secret).now()},
    )
    assert confirm.status_code == 200
    recovery_code = confirm.json()["recovery_codes"][0]
    assert client.get("/api/v1/auth/me").status_code == 200

    # Second sign-in, password only: challenge, not enrolment, and enrolment is refused.
    attacker = TestClient(create_app())
    login2 = attacker.post("/api/v1/auth/login", json={"email": email, "password": PASSWORD})
    assert login2.json()["mfa_enrollment_required"] is False
    csrf2 = login2.json()["csrf_token"]
    denied = attacker.post("/api/v1/auth/mfa/enroll", headers={"X-CSRF-Token": csrf2})
    assert denied.status_code == 403
    assert denied.json()["error"]["code"] == "MFA_REQUIRED"
    denied_confirm = attacker.post(
        "/api/v1/auth/mfa/confirm", headers={"X-CSRF-Token": csrf2}, json={"code": "123456"}
    )
    assert denied_confirm.status_code == 403
    assert attacker.get("/api/v1/auth/me").status_code == 403

    with SessionLocal() as db:
        user = db.scalar(select(User).where(User.email_normalized == email))
        assert (
            db.scalar(
                select(AuditLog).where(
                    AuditLog.resource_id == user.id, AuditLog.action == "MFA_ENROLLMENT_DENIED"
                )
            )
            is not None
        )

    # After the challenge, the verified session may replace its authenticator.
    verify = attacker.post(
        "/api/v1/auth/mfa/verify",
        headers={"X-CSRF-Token": csrf2},
        # A recovery code: a second TOTP in the same 30 s step is refused as a replay.
        json={"code": recovery_code},
    )
    assert verify.status_code == 200
    csrf3 = verify.json()["csrf_token"]
    assert (
        attacker.post("/api/v1/auth/mfa/enroll", headers={"X-CSRF-Token": csrf3}).status_code == 200
    )


def test_bootstrap_random_password_always_meets_the_policy(monkeypatch) -> None:
    # token_urlsafe output may lack an uppercase letter, digit or symbol (prod failure 2026-12-06).
    monkeypatch.setattr(bootstrap_staff.secrets, "token_urlsafe", lambda n: "a" * 64)
    email = _email("policy")
    assert (
        bootstrap_staff.main(
            ["--email", email, "--name", "P", "--role", "consultant", "--no-email"]
        )
        == 0
    )
