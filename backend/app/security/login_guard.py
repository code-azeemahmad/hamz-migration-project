from datetime import UTC, datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.exceptions import AppError
from app.models.identity import LoginAttempt, User


class LoginGuard:
    """Timed account lockout (5 attempts / 15m) plus IP-based abuse rate limiting."""

    def __init__(self, db: Session) -> None:
        self._db = db

    def check_allowed(
        self,
        *,
        email: str,
        ip_hash: str,
        now: datetime | None = None,
    ) -> User | None:
        settings = get_settings()
        current = now or datetime.now(UTC)

        # 1. Check IP rate limit FIRST to mitigate targeted account-lockout DoS.
        window_start = current - timedelta(minutes=settings.ip_rate_limit_window_minutes)
        recent_ip_failures = self._db.scalar(
            select(func.count(LoginAttempt.id)).where(
                LoginAttempt.ip_hash == ip_hash,
                LoginAttempt.succeeded.is_(False),
                LoginAttempt.attempted_at >= window_start,
            )
        )
        if (recent_ip_failures or 0) >= settings.ip_rate_limit_max_attempts:
            raise AppError(
                code="RATE_LIMITED",
                message="Too many authentication attempts. Please try again later.",
                status_code=429,
            )

        # 2. Check timed account lockout
        normalized = email.strip().lower()
        user = self._db.scalar(select(User).where(User.email_normalized == normalized))
        if user is not None and user.locked_until is not None and user.locked_until > current:
            raise AppError(
                code="ACCOUNT_TEMPORARILY_LOCKED",
                message="Authentication failed or account is temporarily locked.",
                status_code=429,
            )
        return user

    def record_failure(
        self,
        *,
        email: str,
        ip_hash: str,
        user: User | None,
        reason: str = "INVALID_CREDENTIALS",
        now: datetime | None = None,
    ) -> None:
        settings = get_settings()
        current = now or datetime.now(UTC)
        normalized = email.strip().lower()

        self._db.add(
            LoginAttempt(
                email_normalized=normalized,
                user_id=user.id if user is not None else None,
                ip_hash=ip_hash,
                succeeded=False,
                failure_reason=reason,
                attempted_at=current,
            )
        )
        if user is not None:
            # Reset stale counter if previous lock already expired
            if user.locked_until is not None and user.locked_until <= current:
                user.failed_login_count = 0
                user.locked_until = None
            user.failed_login_count += 1
            if user.failed_login_count >= settings.lockout_max_attempts:
                user.locked_until = current + timedelta(minutes=settings.lockout_cooldown_minutes)
        self._db.commit()

    def record_success(
        self,
        *,
        email: str,
        ip_hash: str,
        user: User,
        now: datetime | None = None,
    ) -> None:
        current = now or datetime.now(UTC)
        self._db.add(
            LoginAttempt(
                email_normalized=email.strip().lower(),
                user_id=user.id,
                ip_hash=ip_hash,
                succeeded=True,
                attempted_at=current,
            )
        )
        user.failed_login_count = 0
        user.locked_until = None
        user.last_login_at = current
        self._db.commit()
