"""Phase 7 rate limiting and bot protection (HM-031 / SEC-08). Synthetic data only."""

from __future__ import annotations

import os
import random
import re
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest
from cryptography.fernet import Fernet
from fastapi.testclient import TestClient
from pydantic import ValidationError
from sqlalchemy import create_engine, func, select, text
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.exceptions import AppError
from app.main import create_app
from app.models.intake import Enquiry
from app.models.rate_limit import RateLimitEvent
from app.security.rate_limit import RULES, RateLimiter, is_probable_bot, subject_hash
from tests.test_wp11_documents import _create_test_user_with_session

MIGRATION_URL = os.getenv("MIGRATION_DATABASE_URL")
pytestmark = pytest.mark.skipif(not MIGRATION_URL, reason="MIGRATION_DATABASE_URL not set")
ORIGIN = "http://localhost:3000"


@pytest.fixture(autouse=True)
def limits_on(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    monkeypatch.setattr(get_settings(), "rate_limit_enabled", True)
    yield


def _engine():  # type: ignore[no-untyped-def]
    assert MIGRATION_URL is not None
    return create_engine(MIGRATION_URL, future=True)


def _fresh_ip_client() -> TestClient:
    """A client with a random TEST-NET-3 address and no rate-limit history."""
    ip = f"203.0.113.{random.randint(1, 254)}"
    buckets = [r.bucket for r in RULES.values() if r.bucket.endswith(":ip")]
    with Session(_engine()) as db:
        db.execute(
            text("DELETE FROM rate_limit_events WHERE key_hash = ANY(:hashes)"),
            {"hashes": [subject_hash(b, ip) for b in buckets]},
        )
        db.commit()
    return TestClient(create_app(), client=(ip, 40000))


def _enquiry(email: str, category: str, **extra: object) -> dict[str, object]:
    return {
        "full_name": "Rate Limit Synthetic",
        "email": email,
        "category": category,
        "message": "Synthetic enquiry for HM-031 rate limit tests.",
        "consent_accepted": True,
        **extra,
    }


def _stored(email: str) -> int:
    with Session(_engine()) as db:
        return int(
            db.scalar(select(func.count(Enquiry.id)).where(Enquiry.email_normalized == email)) or 0
        )


def test_public_form_ip_limit_returns_429_with_retry_after() -> None:
    client = _fresh_ip_client()
    limit = RULES["public_form:ip"].limit
    uid = uuid4().hex[:8]
    for i in range(limit):
        res = client.post(
            "/api/v1/public/enquiries",
            json=_enquiry(f"rl.ip.{uid}.{i}@example.com", "Skilled"),
            headers={"Origin": ORIGIN},
        )
        assert res.status_code == 201, res.text
    blocked = client.post(
        "/api/v1/public/enquiries",
        json=_enquiry(f"rl.ip.{uid}.x@example.com", "Skilled"),
        headers={"Origin": ORIGIN},
    )
    assert blocked.status_code == 429
    assert blocked.json()["error"]["code"] == "RATE_LIMITED"
    retry_after = int(blocked.headers["Retry-After"])
    assert 0 < retry_after <= 3600
    # Assessments share the public-form bucket.
    assess = client.post("/api/v1/public/assessments", json={}, headers={"Origin": ORIGIN})
    assert assess.status_code in (422, 429)


def test_public_form_email_limit_spans_ips() -> None:
    email = f"rl.email.{uuid4().hex[:8]}@example.com"
    limit = RULES["public_form:email"].limit
    for i in range(limit):
        client = _fresh_ip_client()
        res = client.post(
            "/api/v1/public/enquiries",
            json=_enquiry(email, f"Category {i}"),
            headers={"Origin": ORIGIN},
        )
        assert res.status_code == 201, res.text
    res = _fresh_ip_client().post(
        "/api/v1/public/enquiries",
        json=_enquiry(email, "Category extra"),
        headers={"Origin": ORIGIN},
    )
    assert res.status_code == 429


def test_honeypot_and_fast_submit_get_decoy_success_and_store_nothing() -> None:
    client = _fresh_ip_client()
    uid = uuid4().hex[:8]
    honeypot_email = f"rl.bot1.{uid}@example.com"
    res = client.post(
        "/api/v1/public/enquiries",
        json=_enquiry(honeypot_email, "Skilled", website="http://spam.example"),
        headers={"Origin": ORIGIN},
    )
    assert res.status_code == 201
    assert res.json()["status"] == "NEW"
    assert _stored(honeypot_email) == 0

    fast_email = f"rl.bot2.{uid}@example.com"
    now_ms = int(datetime.now(UTC).timestamp() * 1000)
    res = client.post(
        "/api/v1/public/enquiries",
        json=_enquiry(fast_email, "Skilled", form_started_at=now_ms),
        headers={"Origin": ORIGIN},
    )
    assert res.status_code == 201
    assert _stored(fast_email) == 0

    human_email = f"rl.human.{uid}@example.com"
    res = client.post(
        "/api/v1/public/enquiries",
        json=_enquiry(human_email, "Skilled", form_started_at=now_ms - 20_000, website=""),
        headers={"Origin": ORIGIN},
    )
    assert res.status_code == 201
    assert _stored(human_email) == 1


def test_is_probable_bot_signals() -> None:
    now_ms = int(datetime.now(UTC).timestamp() * 1000)
    assert is_probable_bot("x", None)
    assert is_probable_bot(None, now_ms)
    assert not is_probable_bot("  ", None)
    assert not is_probable_bot(None, None)
    assert not is_probable_bot(None, now_ms - 10_000)


def test_rate_limit_table_holds_no_raw_identifiers() -> None:
    client = _fresh_ip_client()
    email = f"rl.raw.{uuid4().hex[:8]}@example.com"
    client.post(
        "/api/v1/public/enquiries",
        json=_enquiry(email, "Skilled"),
        headers={"Origin": ORIGIN},
    )
    with Session(_engine()) as db:
        rows = db.execute(select(RateLimitEvent.bucket, RateLimitEvent.key_hash)).all()
    assert rows
    for bucket, key_hash in rows:
        assert re.fullmatch(r"[0-9a-f]{64}", key_hash)
        assert email not in key_hash and "@" not in key_hash and "." not in key_hash
        assert bucket in {r.bucket for r in RULES.values()}
    # Keyed: the stored value is not a plain SHA-256 of the subject.
    import hashlib

    assert subject_hash("public_form:email", email) != hashlib.sha256(email.encode()).hexdigest()


def test_register_and_password_reset_are_limited_per_email() -> None:
    email = f"rl.reset.{uuid4().hex[:8]}@example.com"
    limit = RULES["password_reset:email"].limit
    for _ in range(limit):
        res = _fresh_ip_client().post("/api/v1/auth/password-reset/request", json={"email": email})
        assert res.status_code == 200, res.text
    res = _fresh_ip_client().post("/api/v1/auth/password-reset/request", json={"email": email})
    assert res.status_code == 429


def test_mfa_failures_are_throttled_per_user() -> None:
    client = TestClient(create_app())
    with Session(_engine()) as db:
        _, session_token, csrf = _create_test_user_with_session(
            db,
            client,
            email=f"rl.mfa.{uuid4().hex[:8]}@example.com",
            role_code="consultant",
            mfa_verified=False,
        )
    headers = {"Cookie": f"hamz_session={session_token}", "X-CSRF-Token": csrf, "Origin": ORIGIN}
    limit = RULES["mfa_failure:user"].limit
    for _ in range(limit):
        res = client.post("/api/v1/auth/mfa/verify", json={"code": "000000"}, headers=headers)
        assert res.status_code == 401, res.text
    res = client.post("/api/v1/auth/mfa/verify", json={"code": "000000"}, headers=headers)
    assert res.status_code == 429
    assert "Retry-After" in res.headers


def test_message_send_is_limited_per_user() -> None:
    from tests.phase7_support import build_world

    world = build_world(create_app())
    limit = RULES["message_send:user"].limit
    path = world.path("/api/v1/applicant/cases/{case_id}/messages")
    # build_world already sent one message as the owner.
    codes = [
        world.client.post(
            path, headers=world.headers["applicant"], json={"body": f"m{i}"}
        ).status_code
        for i in range(limit)
    ]
    assert codes[:-1] == [201] * (limit - 1)
    assert codes[-1] == 429


def test_limiter_window_reset_and_prune() -> None:
    with Session(_engine()) as db:
        limiter = RateLimiter(db)
        subject = f"user-{uuid4()}"
        past = datetime.now(UTC) - timedelta(minutes=20)
        for _ in range(RULES["mfa_failure:user"].limit):
            limiter.record("mfa_failure:user", subject, now=past)
        with pytest.raises(AppError) as exc:
            limiter.check("mfa_failure:user", subject, now=past + timedelta(minutes=1))
        assert exc.value.status_code == 429
        assert exc.value.headers and int(exc.value.headers["Retry-After"]) <= 14 * 60
        # 15-minute window has elapsed by "now".
        limiter.check("mfa_failure:user", subject)

        old = datetime.now(UTC) - timedelta(hours=25)
        limiter.record("booking:user", subject, now=old)
        assert limiter.prune() >= 1
        remaining = db.scalar(
            select(func.count(RateLimitEvent.id)).where(
                RateLimitEvent.created_at < old + timedelta(minutes=1)
            )
        )
        assert remaining == 0


def test_rate_limits_cannot_be_disabled_in_production() -> None:
    with pytest.raises(ValidationError, match="rate_limit_enabled"):
        Settings(
            environment="production",
            public_base_url="https://example.invalid",
            allowed_origins=["https://example.invalid"],
            email_provider_mode="ses",
            database_url="postgresql+psycopg://u:p@db/hamz",
            local_encryption_key=Fernet.generate_key().decode(),
            cookie_secure=True,
            storage_backend="s3",
            s3_document_bucket="bucket",
            s3_kms_key_id="arn:aws:kms:ap-southeast-2:111122223333:key/1234abcd-12ab-34cd-56ef-1234567890ab",
            scanner_mode="guardduty_s3",
            rate_limit_enabled=False,
        )
