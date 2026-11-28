import os
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pyotp
import pytest
from cryptography.fernet import Fernet
from pydantic import ValidationError
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.exceptions import AppError
from app.core.logging import sanitize_log_payload
from app.models.identity import AuthToken, SessionRecord, User
from app.security.auth_tokens import AuthTokenService, MockEmailOutbox
from app.security.encryption import LocalFernetEncryptor
from app.security.login_guard import LoginGuard
from app.security.mfa import MfaService, is_mfa_required_for_roles
from app.security.passwords import hash_password, verify_password
from app.security.sessions import SessionService, build_session_cookie_params
from app.security.tokens import hash_token

MIGRATION_URL = os.getenv("MIGRATION_DATABASE_URL")


def _create_synthetic_user(db: Session, *, prefix: str = "sec") -> tuple[User, str]:
    raw_pw = "Valid!Passw0rd#2026"
    uid = uuid4()
    email = f"{prefix}.{uid.hex[:8]}@example.com"
    user = User(
        id=uid,
        email=email,
        email_normalized=email,
        password_hash=hash_password(raw_pw),
        full_name="Synthetic Security User",
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user, raw_pw


def test_argon2id_hashing_verification_and_strength() -> None:
    pw = "Strong!Passw0rd#2026"
    hashed = hash_password(pw)
    assert hashed.startswith("$argon2id$")
    assert verify_password(pw, hashed) is True
    assert verify_password("Wrong!Passw0rd#2026", hashed) is False
    assert verify_password("", hashed) is False

    for weak in (
        "short",
        "alllowercase123!",
        "ALLUPPERCASE123!",
        "NoDigitsHere!!",
        "NoSpecialChar123",
    ):
        with pytest.raises(AppError) as exc:
            hash_password(weak)
        assert exc.value.code == "WEAK_PASSWORD"


def test_local_fernet_encryption_roundtrip_and_prod_config_guard() -> None:
    key = Fernet.generate_key().decode("utf-8")
    enc = LocalFernetEncryptor(key=key)
    ciphertext = enc.encrypt("JBSWY3DPEHPK3PXP")
    assert ciphertext != "JBSWY3DPEHPK3PXP"
    assert enc.decrypt(ciphertext) == "JBSWY3DPEHPK3PXP"

    with pytest.raises(AppError) as exc:
        enc.decrypt("tampered-ciphertext")
    assert exc.value.code == "DECRYPTION_FAILED"

    with pytest.raises(ValidationError):
        Settings(environment="production", cookie_secure=True)


def test_log_redaction_covers_wp9_2_secrets_and_mfa_policy() -> None:
    payload = {
        "session_token": "raw-session",
        "csrf_token": "raw-csrf",
        "otp": "123456",
        "recovery_code": "ABCD-EFGH",
        "mfa_secret": "BASE32SECRET",
        "user_id": "safe-id",
    }
    sanitized = sanitize_log_payload(payload)
    assert sanitized["session_token"] == "[REDACTED]"
    assert sanitized["csrf_token"] == "[REDACTED]"
    assert sanitized["otp"] == "[REDACTED]"
    assert sanitized["recovery_code"] == "[REDACTED]"
    assert sanitized["mfa_secret"] == "[REDACTED]"
    assert sanitized["user_id"] == "safe-id"

    assert is_mfa_required_for_roles({"super_admin"}) is True
    assert is_mfa_required_for_roles({"consultant"}) is True
    assert is_mfa_required_for_roles({"applicant"}) is False

    cookie_params = build_session_cookie_params()
    assert cookie_params["httponly"] is True
    assert cookie_params["samesite"] == "lax"
    assert cookie_params["path"] == "/"


@pytest.mark.skipif(not MIGRATION_URL, reason="MIGRATION_DATABASE_URL not set")
def test_session_lifecycle_rotation_replay_and_csrf() -> None:
    assert MIGRATION_URL is not None
    engine = create_engine(MIGRATION_URL, future=True)

    with Session(engine) as db:
        user, _ = _create_synthetic_user(db, prefix="sess")
        svc = SessionService(db)

        issued = svc.create_session(user_id=user.id, ip_hash="ip1", user_agent_hash="ua1")
        assert issued.record.refresh_token_hash != issued.raw_session_token
        assert issued.record.refresh_token_hash == hash_token(issued.raw_session_token)

        # Valid session & CSRF
        validated = svc.validate_session(raw_session_token=issued.raw_session_token)
        assert validated.id == issued.record.id
        svc.validate_csrf(validated, issued.raw_csrf_token)

        # Missing or mismatched CSRF rejected
        with pytest.raises(AppError) as csrf_err:
            svc.validate_csrf(validated, None)
        assert csrf_err.value.status_code == 403
        with pytest.raises(AppError):
            svc.validate_csrf(validated, "wrong-csrf")

        # Expired session rejected
        with pytest.raises(AppError) as exp_err:
            svc.validate_session(
                raw_session_token=issued.raw_session_token,
                now=datetime.now(UTC) + timedelta(days=30),
            )
        assert exp_err.value.code == "SESSION_EXPIRED"

        # Rotation sets replaced_by_session_id & prevents fixation/replay
        rotated = svc.rotate_session(raw_session_token=issued.raw_session_token, mfa_verified=True)
        assert rotated.raw_session_token != issued.raw_session_token
        db.refresh(issued.record)
        assert issued.record.replaced_by_session_id == rotated.record.id
        assert issued.record.revoked_at is not None

        # Replaying old rotated session triggers replay detection and revokes new session
        with pytest.raises(AppError) as replay_err:
            svc.validate_session(raw_session_token=issued.raw_session_token)
        assert replay_err.value.code == "SESSION_REPLAY_DETECTED"
        with pytest.raises(AppError) as revoked_err:
            svc.validate_session(raw_session_token=rotated.raw_session_token)
        assert revoked_err.value.code == "SESSION_REVOKED"

        # Logout revocation
        s2 = svc.create_session(user_id=user.id)
        svc.revoke_session(raw_session_token=s2.raw_session_token)
        with pytest.raises(AppError) as logout_err:
            svc.validate_session(raw_session_token=s2.raw_session_token)
        assert logout_err.value.code == "SESSION_REVOKED"


@pytest.mark.skipif(not MIGRATION_URL, reason="MIGRATION_DATABASE_URL not set")
def test_mfa_enrollment_totp_replay_recovery_and_removal() -> None:
    assert MIGRATION_URL is not None
    engine = create_engine(MIGRATION_URL, future=True)

    with Session(engine) as db:
        user, _ = _create_synthetic_user(db, prefix="mfa")
        mfa = MfaService(db)

        init = mfa.begin_totp_enrollment(user_id=user.id, email=user.email_normalized)
        assert "HAMZ" in init.provisioning_uri
        t0 = datetime(2026, 12, 1, 10, 0, 0, tzinfo=UTC)
        totp = pyotp.TOTP(init.secret_base32, digits=6, interval=30)

        # Invalid OTP rejected on confirmation
        with pytest.raises(AppError) as bad_otp:
            mfa.confirm_totp_enrollment(user_id=user.id, code="000000", now=t0)
        assert bad_otp.value.code == "INVALID_OTP"

        # Valid OTP confirms enrollment & generates 8 single-use recovery codes
        recovery_codes = mfa.confirm_totp_enrollment(user_id=user.id, code=totp.at(t0), now=t0)
        assert len(recovery_codes) == 8
        db.refresh(user)
        assert user.mfa_enabled is True

        # OTP replay within same 30s step is rejected
        assert mfa.verify_totp(user_id=user.id, code=totp.at(t0), now=t0) is False

        # Next 30s step succeeds; expired step fails
        t1 = t0 + timedelta(seconds=30)
        assert mfa.verify_totp(user_id=user.id, code=totp.at(t1), now=t1) is True
        t_expired = t0 + timedelta(minutes=5)
        assert mfa.verify_totp(user_id=user.id, code=totp.at(t0), now=t_expired) is False

        # Recovery code works once, then replay is rejected
        assert mfa.verify_recovery_code(user_id=user.id, recovery_code=recovery_codes[0]) is True
        assert mfa.verify_recovery_code(user_id=user.id, recovery_code=recovery_codes[0]) is False

        # Removal requires reauthentication
        with pytest.raises(AppError) as reauth_err:
            mfa.remove_mfa(user_id=user.id, reauthenticated=False)
        assert reauth_err.value.status_code == 403
        mfa.remove_mfa(user_id=user.id, reauthenticated=True)
        db.refresh(user)
        assert user.mfa_enabled is False


@pytest.mark.skipif(not MIGRATION_URL, reason="MIGRATION_DATABASE_URL not set")
def test_auth_tokens_and_login_guard_lockout_and_rate_limit() -> None:
    assert MIGRATION_URL is not None
    engine = create_engine(MIGRATION_URL, future=True)

    with Session(engine) as db:
        user, old_pw = _create_synthetic_user(db, prefix="tok")
        outbox = MockEmailOutbox()
        tokens = AuthTokenService(db, outbox=outbox)
        sessions = SessionService(db)
        guard = LoginGuard(db)

        # Email verification token: expired rejected, valid consumed once, replay rejected
        t0 = datetime(2026, 12, 1, 12, 0, 0, tzinfo=UTC)
        ver_tok = tokens.issue_verification_token(
            user_id=user.id, email=user.email_normalized, now=t0
        )
        with pytest.raises(AppError):
            tokens.consume_verification_token(raw_token=ver_tok, now=t0 + timedelta(hours=2))
        assert (
            tokens.consume_verification_token(raw_token=ver_tok, now=t0 + timedelta(minutes=5))
            == user.id
        )
        with pytest.raises(AppError):
            tokens.consume_verification_token(raw_token=ver_tok, now=t0 + timedelta(minutes=6))

        # Non-enumerating password reset for missing account returns None silently
        assert tokens.issue_password_reset_token(email="nonexistent@example.com") is None

        # Password reset invalidates other tokens & active sessions
        active_sess = sessions.create_session(user_id=user.id)
        reset_1 = tokens.issue_password_reset_token(email=user.email_normalized, now=t0)
        reset_2 = tokens.issue_password_reset_token(email=user.email_normalized, now=t0)
        assert reset_1 is not None and reset_2 is not None

        new_pw = "Rotated!Passw0rd#2026"
        tokens.consume_password_reset_token(
            raw_token=reset_1, new_password=new_pw, now=t0 + timedelta(minutes=2)
        )
        db.refresh(user)
        assert verify_password(new_pw, user.password_hash) is True
        assert verify_password(old_pw, user.password_hash) is False

        # Replay of reset_1 or outstanding reset_2 fails; active session revoked
        with pytest.raises(AppError):
            tokens.consume_password_reset_token(raw_token=reset_1, new_password=new_pw, now=t0)
        with pytest.raises(AppError):
            tokens.consume_password_reset_token(raw_token=reset_2, new_password=new_pw, now=t0)
        with pytest.raises(AppError):
            sessions.validate_session(raw_session_token=active_sess.raw_session_token)

        # Login guard: 5 failures trigger 15m lock; success after expiry resets counter
        for i in range(5):
            ip_h = f"ip-distinct-{i}"
            target = guard.check_allowed(email=user.email_normalized, ip_hash=ip_h, now=t0)
            guard.record_failure(email=user.email_normalized, ip_hash=ip_h, user=target, now=t0)

        with pytest.raises(AppError) as lock_err:
            guard.check_allowed(
                email=user.email_normalized, ip_hash="ip-fresh", now=t0 + timedelta(minutes=5)
            )
        assert lock_err.value.code == "ACCOUNT_TEMPORARILY_LOCKED"

        # After 15m cooldown, login allowed and success resets failed_login_count
        after_cooldown = t0 + timedelta(minutes=16)
        unlocked_user = guard.check_allowed(
            email=user.email_normalized, ip_hash="ip-fresh", now=after_cooldown
        )
        assert unlocked_user is not None
        guard.record_success(
            email=user.email_normalized, ip_hash="ip-fresh", user=unlocked_user, now=after_cooldown
        )
        db.refresh(user)
        assert user.failed_login_count == 0
        assert user.locked_until is None

        # IP rate limit blocks high-volume brute force from same IP
        flood_ip = "ip-flood-attacker"
        for _ in range(20):
            guard.record_failure(
                email="unknown.target@example.com", ip_hash=flood_ip, user=None, now=t0
            )
        with pytest.raises(AppError) as rate_err:
            guard.check_allowed(email="unknown.target@example.com", ip_hash=flood_ip, now=t0)
        assert rate_err.value.code == "RATE_LIMITED"
        # Silence unused import lint while verifying AuthToken/SessionRecord rows exist
        assert db.scalar(select(AuthToken.id).where(AuthToken.user_id == user.id)) is not None
        assert (
            db.scalar(select(SessionRecord.id).where(SessionRecord.user_id == user.id)) is not None
        )
