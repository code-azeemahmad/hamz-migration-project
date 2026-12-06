"""Postgres-backed sliding-window rate limiting and bot signals (HM-031 / SEC-08).

No third-party CAPTCHA is used (owner decision 2026-12-05, APP 8): abuse is limited by
per-IP / per-email / per-user windows stored in ``rate_limit_events`` plus a honeypot field
and a minimum form-fill time on public forms.

Subjects are stored only as HMAC-SHA256(server key, bucket + subject), so the table holds
no raw IP addresses or email addresses. The client IP is ``request.client.host``, which in
production is the CloudFront-verified address (Caddy replaces X-Forwarded-For; uvicorn
--proxy-headers trusts only the Compose network).
"""

from __future__ import annotations

import hashlib
import hmac
import math
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from fastapi import Request
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.exceptions import AppError
from app.models.rate_limit import RateLimitEvent


@dataclass(frozen=True)
class RateRule:
    bucket: str
    limit: int
    window: timedelta


def _minutes(n: int) -> timedelta:
    return timedelta(minutes=n)


# Defaults are deliberately generous for genuine users (a family filling several forms from
# one household IP) and tight enough to stop scripted abuse. Documented in docs/07 §5.
RULES: dict[str, RateRule] = {
    "public_form:ip": RateRule("public_form:ip", 10, _minutes(60)),
    "public_form:email": RateRule("public_form:email", 5, _minutes(60)),
    "register:ip": RateRule("register:ip", 10, _minutes(60)),
    "register:email": RateRule("register:email", 3, _minutes(60)),
    "password_reset:ip": RateRule("password_reset:ip", 10, _minutes(60)),
    "password_reset:email": RateRule("password_reset:email", 3, _minutes(60)),
    "token_redeem:ip": RateRule("token_redeem:ip", 20, _minutes(60)),
    "mfa_failure:user": RateRule("mfa_failure:user", 5, _minutes(15)),
    "message_send:user": RateRule("message_send:user", 30, _minutes(10)),
    "document_upload:user": RateRule("document_upload:user", 30, _minutes(60)),
    "applicant_enquiry:user": RateRule("applicant_enquiry:user", 10, _minutes(60)),
    "booking:user": RateRule("booking:user", 20, _minutes(60)),
}

RETENTION = timedelta(hours=24)


def client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def _hmac_key() -> bytes:
    # Derived sub-key so the stored hashes cannot be reproduced without the server secret.
    # Uses the newest key of the ring: rotating keys resets the 24-hour rate-limit windows,
    # which is harmless (rows expire after 24 h).
    secret = get_settings().fernet_keys()[0].encode("utf-8")
    return hmac.new(secret, b"hamz-rate-limit-v1", hashlib.sha256).digest()


def subject_hash(bucket: str, subject: str) -> str:
    message = f"{bucket}\x00{subject.strip().lower()}".encode()
    return hmac.new(_hmac_key(), message, hashlib.sha256).hexdigest()


class RateLimiter:
    def __init__(self, db: Session) -> None:
        self._db = db

    def _count(self, rule: RateRule, key_hash: str, now: datetime) -> tuple[int, datetime | None]:
        row = self._db.execute(
            select(func.count(RateLimitEvent.id), func.min(RateLimitEvent.created_at)).where(
                RateLimitEvent.bucket == rule.bucket,
                RateLimitEvent.key_hash == key_hash,
                RateLimitEvent.created_at > now - rule.window,
            )
        ).one()
        return int(row[0] or 0), row[1]

    def check(self, rule_name: str, subject: str, *, now: datetime | None = None) -> None:
        """Raise 429 if the subject has used up the window; does not record a hit."""
        if not get_settings().rate_limit_enabled:
            return
        rule = RULES[rule_name]
        current = now or datetime.now(UTC)
        count, oldest = self._count(rule, subject_hash(rule.bucket, subject), current)
        if count >= rule.limit:
            reset_at = (oldest or current) + rule.window
            retry_after = max(1, math.ceil((reset_at - current).total_seconds()))
            raise AppError(
                code="RATE_LIMITED",
                message="Too many requests. Please try again later.",
                status_code=429,
                headers={"Retry-After": str(retry_after)},
            )

    def record(self, rule_name: str, subject: str, *, now: datetime | None = None) -> None:
        if not get_settings().rate_limit_enabled:
            return
        rule = RULES[rule_name]
        self._db.add(
            RateLimitEvent(
                bucket=rule.bucket,
                key_hash=subject_hash(rule.bucket, subject),
                created_at=now or datetime.now(UTC),
            )
        )
        # Committed immediately so a later rollback in the request cannot erase the hit.
        self._db.commit()

    def hit(self, *pairs: tuple[str, str | None], now: datetime | None = None) -> None:
        """Check every (rule, subject) pair first, then record them all."""
        active = [(rule, subject) for rule, subject in pairs if subject]
        for rule, subject in active:
            self.check(rule, subject, now=now)
        for rule, subject in active:
            self.record(rule, subject, now=now)

    def prune(self, *, now: datetime | None = None) -> int:
        cutoff = (now or datetime.now(UTC)) - RETENTION
        result = self._db.execute(delete(RateLimitEvent).where(RateLimitEvent.created_at < cutoff))
        self._db.commit()
        return int(getattr(result, "rowcount", 0) or 0)


def is_probable_bot(honeypot: str | None, form_started_at_ms: int | None) -> bool:
    """Weak bot signals for public forms. A True result is answered with a decoy success.

    ``form_started_at_ms`` is set by the browser when the form is shown. It is forgeable,
    so it only filters naive scripts; the rate limits above are the real control.
    """
    if honeypot and honeypot.strip():
        return True
    if form_started_at_ms is not None:
        elapsed = datetime.now(UTC).timestamp() - form_started_at_ms / 1000
        if elapsed < get_settings().bot_min_form_fill_seconds:
            return True
    return False
