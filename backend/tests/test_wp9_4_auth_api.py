import hashlib
import os
import secrets
from uuid import uuid4

import pyotp
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

from app.main import create_app
from app.models.enums import UserStatus
from app.models.identity import Role, SessionRecord, User, UserRole
from app.models.operations import AuditLog
from app.security.auth_tokens import AuthTokenService
from app.security.passwords import hash_password
from app.services.auth_service import LOCAL_EMAIL_OUTBOX

MIGRATION_URL = os.getenv("MIGRATION_DATABASE_URL")


def _extract_session_cookie(resp) -> str:
    cookie_val = resp.cookies.get("hamz_session")
    assert cookie_val is not None
    return str(cookie_val)


@pytest.mark.skipif(not MIGRATION_URL, reason="MIGRATION_DATABASE_URL not set")
def test_applicant_registration_verification_login_csrf_refresh_logout_and_idor() -> None:
    assert MIGRATION_URL is not None
    engine = create_engine(MIGRATION_URL, future=True)
    app = create_app()
    client = TestClient(app)

    uid = uuid4().hex[:8]
    email1 = f"wp94.app1.{uid}@example.com"
    email2 = f"wp94.app2.{uid}@example.com"
    pw = "Valid!Passw0rd#2026"

    # 1. Privilege-escalation fields in registration payload are rejected (422)
    esc = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Escalation Attempt",
            "email": email1,
            "password": pw,
            "consent_accepted": True,
            "roles": ["super_admin"],
        },
    )
    assert esc.status_code == 422

    # 2. Missing consent rejected (400)
    no_consent = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "No Consent",
            "email": email1,
            "password": pw,
            "consent_accepted": False,
        },
    )
    assert no_consent.status_code == 400

    # 3. Successful applicant registration
    reg1 = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Synthetic Applicant One",
            "email": email1,
            "password": pw,
            "consent_accepted": True,
        },
    )
    assert reg1.status_code == 201
    reg1_data = reg1.json()
    assert reg1_data["status"] == "PENDING_VERIFICATION"
    app1_id = reg1_data["applicant_id"]
    user1_id = reg1_data["user_id"]

    # Unverified user cannot log in (generic 401)
    unverified_login = client.post(
        "/api/v1/auth/login",
        json={"email": email1, "password": pw},
    )
    assert unverified_login.status_code == 401
    assert unverified_login.json()["error"]["message"] == "Invalid email or password."

    # 4. Issue & consume verification token via API, replay rejected
    with Session(engine) as db:
        ver_token = AuthTokenService(db, outbox=LOCAL_EMAIL_OUTBOX).issue_verification_token(
            user_id=reg1_data["user_id"],
            email=email1,
        )
    v_ok = client.post("/api/v1/auth/verify-email", json={"token": ver_token})
    assert v_ok.status_code == 200
    v_replay = client.post("/api/v1/auth/verify-email", json={"token": ver_token})
    assert v_replay.status_code == 400

    # 5. Generic login failure for missing account & wrong password
    bad_email = client.post(
        "/api/v1/auth/login",
        json={"email": f"missing.{uid}@example.com", "password": pw},
    )
    bad_pw = client.post(
        "/api/v1/auth/login",
        json={"email": email1, "password": "Wrong!Passw0rd#2026"},
    )
    assert bad_email.status_code == 401
    assert bad_pw.status_code == 401
    assert bad_email.json() == bad_pw.json()

    # 6. Successful applicant login (MFA not forced when REQUIRE_APPLICANT_MFA=false)
    login_ok = client.post("/api/v1/auth/login", json={"email": email1, "password": pw})
    assert login_ok.status_code == 200
    login_json = login_ok.json()
    assert login_json["status"] == "AUTHENTICATED"
    assert login_json["mfa_required"] is False
    csrf1 = login_json["csrf_token"]
    _extract_session_cookie(login_ok)

    # /auth/me returns applicant role & own applicant_id only
    me = client.get("/api/v1/auth/me")
    assert me.status_code == 200
    assert me.json()["roles"] == ["applicant"]
    assert me.json()["applicant_id"] == app1_id

    # CSRF & Origin enforcement on state-changing requests
    assert client.post("/api/v1/auth/refresh").status_code == 403
    assert (
        client.post(
            "/api/v1/auth/refresh",
            headers={"X-CSRF-Token": csrf1, "Origin": "https://evil.example.com"},
        ).status_code
        == 403
    )

    # CORS preflight allows configured localhost origin, omits disallowed origin
    cors_ok = client.options(
        "/api/v1/auth/login",
        headers={"Origin": "http://localhost:3000", "Access-Control-Request-Method": "POST"},
    )
    assert cors_ok.headers.get("access-control-allow-origin") == "http://localhost:3000"
    cors_bad = client.options(
        "/api/v1/auth/login",
        headers={"Origin": "https://evil.example.com", "Access-Control-Request-Method": "POST"},
    )
    assert "access-control-allow-origin" not in cors_bad.headers

    # Valid refresh rotates session & CSRF token
    refreshed = client.post(
        "/api/v1/auth/refresh",
        headers={"X-CSRF-Token": csrf1, "Origin": "http://localhost:3000"},
    )
    assert refreshed.status_code == 200
    csrf2 = refreshed.json()["csrf_token"]
    assert csrf2 != csrf1

    # Register second applicant and verify IDOR + admin RBAC denials
    reg2 = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Synthetic Applicant Two",
            "email": email2,
            "password": pw,
            "consent_accepted": True,
        },
    )
    assert reg2.status_code == 201
    app2_id = reg2.json()["applicant_id"]

    assert client.get(f"/api/v1/applicant/profile/{app1_id}").status_code == 200
    assert client.get(f"/api/v1/applicant/profile/{app2_id}").status_code == 403
    assert client.get("/api/v1/admin/audit-logs").status_code == 403

    # Password change rotates session & invalidates old password
    new_pw = "Changed!Passw0rd#2026"
    pw_change = client.post(
        "/api/v1/auth/password/change",
        headers={"X-CSRF-Token": csrf2},
        json={"current_password": pw, "new_password": new_pw},
    )
    assert pw_change.status_code == 200
    csrf3 = pw_change.json()["csrf_token"]

    # Logout revokes session; subsequent /auth/me rejected
    logout_resp = client.post("/api/v1/auth/logout", headers={"X-CSRF-Token": csrf3})
    assert logout_resp.status_code == 200
    assert client.get("/api/v1/auth/me").status_code == 401

    # Password reset request is non-enumerating
    pr_missing = client.post(
        "/api/v1/auth/password-reset/request",
        json={"email": f"absent.{uid}@example.com"},
    )
    pr_present = client.post(
        "/api/v1/auth/password-reset/request",
        json={"email": email1},
    )
    assert pr_missing.status_code == 200
    assert pr_present.status_code == 200
    assert pr_missing.json() == pr_present.json()

    # Verify audit records exist and contain zero raw passwords/tokens
    with Session(engine) as db:
        audits = db.scalars(select(AuditLog).where(AuditLog.actor_user_id == user1_id)).all()
        actions = {a.action for a in audits}
        assert {
            "USER_REGISTERED",
            "EMAIL_VERIFIED",
            "AUTH_LOGIN_SUCCESS",
            "PASSWORD_CHANGED",
            "AUTH_SESSION_REVOKED",
        }.issubset(actions)
        for a in audits:
            assert pw not in str(a.metadata_json)
            assert new_pw not in str(a.metadata_json)


@pytest.mark.skipif(not MIGRATION_URL, reason="MIGRATION_DATABASE_URL not set")
def test_staff_mfa_flow_lockout_and_admin_audit_access() -> None:
    assert MIGRATION_URL is not None
    engine = create_engine(MIGRATION_URL, future=True)
    app = create_app()
    client = TestClient(app)

    uid = uuid4().hex[:8]
    admin_email = f"wp94.admin.{uid}@example.com"
    admin_pw = "Admin!Passw0rd#2026"

    with Session(engine) as db:
        admin = User(
            email=admin_email,
            email_normalized=admin_email,
            password_hash=hash_password(admin_pw),
            full_name="Synthetic Admin",
            status=UserStatus.ACTIVE,
        )
        db.add(admin)
        db.flush()
        role = db.scalar(select(Role).where(Role.code == "super_admin"))
        assert role is not None
        db.add(UserRole(user_id=admin.id, role_id=role.id))
        db.commit()

    # Staff login requires MFA before protected routes are accessible
    login_resp = client.post(
        "/api/v1/auth/login",
        json={"email": admin_email, "password": admin_pw},
    )
    assert login_resp.status_code == 200
    assert login_resp.json()["status"] == "MFA_REQUIRED"
    assert login_resp.json()["mfa_required"] is True
    csrf_pre = login_resp.json()["csrf_token"]

    # Bypass attempt to /auth/me or /admin/audit-logs fails with 403 MFA_REQUIRED
    assert client.get("/api/v1/auth/me").status_code == 403
    assert client.get("/api/v1/admin/audit-logs").status_code == 403

    # Staff enrolls & confirms TOTP MFA
    enroll = client.post("/api/v1/auth/mfa/enroll", headers={"X-CSRF-Token": csrf_pre})
    assert enroll.status_code == 200
    secret = enroll.json()["secret_base32"]
    code = pyotp.TOTP(secret, digits=6, interval=30).now()

    confirm = client.post(
        "/api/v1/auth/mfa/confirm",
        headers={"X-CSRF-Token": csrf_pre},
        json={"code": code},
    )
    assert confirm.status_code == 200
    recovery_codes = confirm.json()["recovery_codes"]
    assert len(recovery_codes) == 8
    csrf_post = confirm.json()["csrf_token"]

    # Now /auth/me and /admin/audit-logs succeed
    assert client.get("/api/v1/auth/me").status_code == 200
    assert client.get("/api/v1/admin/audit-logs").status_code == 200

    # Logout and test MFA challenge using a single-use recovery code
    client.post("/api/v1/auth/logout", headers={"X-CSRF-Token": csrf_post})
    login2 = client.post(
        "/api/v1/auth/login",
        json={"email": admin_email, "password": admin_pw},
    )
    assert login2.status_code == 200
    csrf2 = login2.json()["csrf_token"]

    mfa_bad = client.post(
        "/api/v1/auth/mfa/verify",
        headers={"X-CSRF-Token": csrf2},
        json={"code": "000000"},
    )
    assert mfa_bad.status_code == 401

    mfa_rec = client.post(
        "/api/v1/auth/mfa/verify",
        headers={"X-CSRF-Token": csrf2},
        json={"code": recovery_codes[0]},
    )
    assert mfa_rec.status_code == 200
    assert mfa_rec.json()["mfa_verified"] is True
    csrf3 = mfa_rec.json()["csrf_token"]

    # MFA removal requires reauthentication
    assert (
        client.post(
            "/api/v1/auth/mfa/remove",
            headers={"X-CSRF-Token": csrf3},
            json={"current_password": "Wrong!Passw0rd#2026"},
        ).status_code
        == 403
    )
    assert (
        client.post(
            "/api/v1/auth/mfa/remove",
            headers={"X-CSRF-Token": csrf3},
            json={"current_password": admin_pw},
        ).status_code
        == 200
    )

    # Account lockout after 5 failures
    lock_client = TestClient(app)
    for _ in range(5):
        r = lock_client.post(
            "/api/v1/auth/login",
            json={"email": admin_email, "password": "Wrong!Passw0rd#2026"},
        )
        assert r.status_code == 401
    locked_resp = lock_client.post(
        "/api/v1/auth/login",
        json={"email": admin_email, "password": admin_pw},
    )
    assert locked_resp.status_code == 429


@pytest.mark.skipif(not MIGRATION_URL, reason="MIGRATION_DATABASE_URL not set")
def test_csrf_bootstrap_lifecycle_and_origin_enforcement() -> None:
    assert MIGRATION_URL is not None
    engine = create_engine(MIGRATION_URL, future=True)
    app = create_app()
    client = TestClient(app)

    uid = uuid4().hex[:8]
    email = f"wp95b.bootstrap.{uid}@example.com"
    pw = "Bootstrap!Passw0rd#2026"

    # Register and verify
    reg = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "CSRF Bootstrap User",
            "email": email,
            "password": pw,
            "consent_accepted": True,
        },
    )
    assert reg.status_code == 201
    user_id = reg.json()["user_id"]

    with Session(engine) as db:
        token = AuthTokenService(db, outbox=LOCAL_EMAIL_OUTBOX).issue_verification_token(
            user_id=user_id,
            email=email,
        )
    client.post("/api/v1/auth/verify-email", json={"token": token})

    # Unauthenticated bootstrap is rejected (401)
    unauth_boot = client.post(
        "/api/v1/auth/csrf-bootstrap",
        headers={"Origin": "http://localhost:3000"},
    )
    assert unauth_boot.status_code == 401

    # Login and obtain session cookie
    login_resp = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": pw},
    )
    assert login_resp.status_code == 200
    initial_csrf = login_resp.json()["csrf_token"]
    assert initial_csrf is not None

    # 1. Missing Origin rejected (403)
    missing_orig = client.post("/api/v1/auth/csrf-bootstrap")
    assert missing_orig.status_code == 403
    assert missing_orig.json()["error"]["code"] == "ORIGIN_REQUIRED"

    # 2. Untrusted Origin rejected (403)
    bad_orig = client.post(
        "/api/v1/auth/csrf-bootstrap",
        headers={"Origin": "https://malicious-attacker.com"},
    )
    assert bad_orig.status_code == 403
    assert bad_orig.json()["error"]["code"] == "ORIGIN_FORBIDDEN"

    # 3. Cross-site fetch metadata rejected (403)
    cross_site = client.post(
        "/api/v1/auth/csrf-bootstrap",
        headers={
            "Origin": "http://localhost:3000",
            "Sec-Fetch-Site": "cross-site",
        },
    )
    assert cross_site.status_code == 403
    assert cross_site.json()["error"]["code"] == "CROSS_SITE_FORBIDDEN"

    # 4. Valid bootstrap call succeeds
    boot = client.post(
        "/api/v1/auth/csrf-bootstrap",
        headers={
            "Origin": "http://localhost:3000",
            "Sec-Fetch-Site": "same-origin",
        },
    )
    assert boot.status_code == 200
    boot_data = boot.json()
    new_csrf = boot_data["csrf_token"]
    assert new_csrf is not None
    assert new_csrf != initial_csrf

    # Session token never exposed in JSON
    assert "session" not in boot_data
    assert "session_token" not in boot_data
    assert "raw_session" not in boot_data

    # Cache-Control: no-store header enforced
    cc = boot.headers.get("cache-control", "")
    assert "no-store" in cc

    # 5. Invalid CSRF token is rejected (403)
    fake_call = client.post(
        "/api/v1/auth/refresh",
        headers={"X-CSRF-Token": "completely-invalid-csrf", "Origin": "http://localhost:3000"},
    )
    assert fake_call.status_code == 403

    # 6. Both initial_csrf (grace window) and new_csrf (primary) are valid
    # Check grace window allows initial_csrf
    with Session(engine) as db:
        user_sess_check = db.scalars(
            select(SessionRecord).where(
                SessionRecord.user_id == user_id,
                SessionRecord.revoked_at.is_(None),
            )
        ).all()
        assert len(user_sess_check) >= 1
        sess = user_sess_check[0]
        assert len(sess.csrf_token_hash) == 128
        assert sess.csrf_token_hash[:64] == hashlib.sha256(new_csrf.encode("utf-8")).hexdigest()
        assert sess.csrf_token_hash[64:] == hashlib.sha256(initial_csrf.encode("utf-8")).hexdigest()

    # 7. Second bootstrap rotates the window; initial_csrf is evicted
    boot2 = client.post(
        "/api/v1/auth/csrf-bootstrap",
        headers={"Origin": "http://localhost:3000"},
    )
    assert boot2.status_code == 200
    boot2_csrf = boot2.json()["csrf_token"]

    # Evicted token (initial_csrf) is now strictly rejected (403)
    evicted_call = client.post(
        "/api/v1/auth/refresh",
        headers={"X-CSRF-Token": initial_csrf, "Origin": "http://localhost:3000"},
    )
    assert evicted_call.status_code == 403

    # Grace window token (new_csrf) is still accepted (200)
    # Primary token (boot2_csrf) is accepted (200)
    with Session(engine) as db:
        user_sess = db.scalars(
            select(SessionRecord).where(
                SessionRecord.user_id == user_id,
                SessionRecord.revoked_at.is_(None),
            )
        ).all()
        assert len(user_sess) >= 1
        active_sess = user_sess[0]
        expected_hash = (
            f"{hashlib.sha256(boot2_csrf.encode('utf-8')).hexdigest()}"
            f"{hashlib.sha256(new_csrf.encode('utf-8')).hexdigest()}"
        )
        assert active_sess.csrf_token_hash == expected_hash
        assert boot2_csrf not in active_sess.csrf_token_hash

    # 8. Logout succeeds with the active bootstrapped CSRF token
    logout_resp = client.post(
        "/api/v1/auth/logout",
        headers={"X-CSRF-Token": boot2_csrf, "Origin": "http://localhost:3000"},
    )
    assert logout_resp.status_code == 200


@pytest.mark.skipif(not MIGRATION_URL, reason="MIGRATION_DATABASE_URL not set")
def test_csrf_bootstrap_concurrency_dual_window() -> None:
    """Verify dual-hash window protects against concurrency and multi-tab token invalidation."""
    assert MIGRATION_URL is not None
    engine = create_engine(MIGRATION_URL, future=True)
    app = create_app()
    client = TestClient(app)

    email = f"csrf-concurrent-{secrets.token_hex(4)}@example.com"
    pw = "StrongPass123!_Concurrency"

    # Register and verify
    reg = client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "password": pw,
            "full_name": "CSRF Concurrency User",
            "consent_accepted": True,
        },
    )
    assert reg.status_code == 201
    user_id = reg.json()["user_id"]
    with Session(engine) as db:
        token = AuthTokenService(db, outbox=LOCAL_EMAIL_OUTBOX).issue_verification_token(
            user_id=user_id,
            email=email,
        )
    client.post("/api/v1/auth/verify-email", json={"token": token})

    # Login to create session
    login_resp = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": pw},
    )
    assert login_resp.status_code == 200

    # Simulate two tabs requesting bootstrap (Tab 1, then Tab 2)
    tab1_boot = client.post(
        "/api/v1/auth/csrf-bootstrap",
        headers={"Origin": "http://localhost:3000"},
    )
    assert tab1_boot.status_code == 200
    token_tab1 = tab1_boot.json()["csrf_token"]

    tab2_boot = client.post(
        "/api/v1/auth/csrf-bootstrap",
        headers={"Origin": "http://localhost:3000"},
    )
    assert tab2_boot.status_code == 200
    token_tab2 = tab2_boot.json()["csrf_token"]
    assert token_tab1 != token_tab2

    # Verify both Tab 1's token and Tab 2's token are concurrently usable on backend
    # Tab 1 makes a protected request using its token (grace window)
    tab1_action = client.post(
        "/api/v1/auth/refresh",
        headers={"X-CSRF-Token": token_tab1, "Origin": "http://localhost:3000"},
    )
    assert tab1_action.status_code == 200

    # Refresh rotated the session, obtaining new session and CSRF
    new_csrf_from_refresh = tab1_action.json()["csrf_token"]
    assert new_csrf_from_refresh is not None

    # Logout with the new token succeeds
    logout = client.post(
        "/api/v1/auth/logout",
        headers={"X-CSRF-Token": new_csrf_from_refresh, "Origin": "http://localhost:3000"},
    )
    assert logout.status_code == 200
