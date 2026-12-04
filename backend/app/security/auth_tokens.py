from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from uuid import UUID

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.exceptions import AppError
from app.core.urls import build_public_url
from app.models.enums import AuthTokenType, UserStatus
from app.models.identity import AuthToken, User
from app.security.passwords import hash_password
from app.security.sessions import SessionService
from app.security.tokens import generate_opaque_token, hash_token
from app.services.notification_service import NotificationService


@dataclass(frozen=True)
class MockEmailMessage:
    recipient: str
    template_code: str
    token_preview_redacted: bool = True


class MockEmailOutbox:
    """Local-only email outbox stub (never sends live emails)."""

    def __init__(self) -> None:
        self.messages: list[MockEmailMessage] = []

    def queue(self, *, recipient: str, template_code: str) -> None:
        self.messages.append(MockEmailMessage(recipient=recipient, template_code=template_code))


class AuthTokenService:
    """Single-use email verification and password reset token lifecycle."""

    def __init__(
        self,
        db: Session,
        outbox: MockEmailOutbox | None = None,
        notification_service: NotificationService | None = None,
    ) -> None:
        self._db = db
        self._outbox = outbox or MockEmailOutbox()
        self._notification_service = notification_service or NotificationService(db)

    def issue_verification_token(
        self,
        *,
        user_id: UUID,
        email: str,
        now: datetime | None = None,
    ) -> str:
        settings = get_settings()
        current = now or datetime.now(UTC)
        user = self._db.get(User, user_id)
        raw_token = generate_opaque_token(32)
        token_row = AuthToken(
            user_id=user_id,
            token_type=AuthTokenType.EMAIL_VERIFICATION,
            token_hash=hash_token(raw_token),
            expires_at=current + timedelta(minutes=settings.auth_token_ttl_minutes),
        )
        self._db.add(token_row)
        self._outbox.queue(recipient=email, template_code="EMAIL_VERIFICATION")

        verify_url = build_public_url("verify_email", {"token": raw_token})
        self._notification_service.enqueue_email_notification(
            recipient_email=email,
            recipient_name=user.full_name if user and user.full_name else "User",
            template_code="AUTH_VERIFICATION",
            template_context={
                "applicant_name": user.full_name if user and user.full_name else "User",
                "verification_url": verify_url,
            },
            user_id=user_id,
        )
        self._db.commit()
        return raw_token

    def consume_verification_token(self, *, raw_token: str, now: datetime | None = None) -> UUID:
        current = now or datetime.now(UTC)
        token_row = self._get_valid_token(
            raw_token=raw_token,
            expected_type=AuthTokenType.EMAIL_VERIFICATION,
            now=current,
        )
        token_row.consumed_at = current
        user = self._db.get(User, token_row.user_id)
        if user is not None:
            user.email_verified_at = current
            if user.status == UserStatus.PENDING_VERIFICATION:
                user.status = UserStatus.ACTIVE
        self._db.commit()
        return token_row.user_id

    def issue_password_reset_token(
        self,
        *,
        email: str,
        now: datetime | None = None,
    ) -> str | None:
        """Non-enumerating reset issuance: returns None silently if account is absent."""
        normalized = email.strip().lower()
        user = self._db.scalar(select(User).where(User.email_normalized == normalized))
        if user is None:
            return None

        settings = get_settings()
        current = now or datetime.now(UTC)
        raw_token = generate_opaque_token(32)
        token_row = AuthToken(
            user_id=user.id,
            token_type=AuthTokenType.PASSWORD_RESET,
            token_hash=hash_token(raw_token),
            expires_at=current + timedelta(minutes=settings.auth_token_ttl_minutes),
        )
        self._db.add(token_row)
        self._outbox.queue(recipient=normalized, template_code="PASSWORD_RESET")

        reset_url = build_public_url("reset_password", {"token": raw_token})
        self._notification_service.enqueue_email_notification(
            recipient_email=normalized,
            recipient_name=user.full_name if user.full_name else "User",
            template_code="AUTH_PASSWORD_RESET",
            template_context={
                "applicant_name": user.full_name if user.full_name else "User",
                "reset_url": reset_url,
            },
            user_id=user.id,
        )
        self._db.commit()
        return raw_token

    def consume_password_reset_token(
        self,
        *,
        raw_token: str,
        new_password: str,
        now: datetime | None = None,
    ) -> UUID:
        current = now or datetime.now(UTC)
        token_row = self._get_valid_token(
            raw_token=raw_token,
            expected_type=AuthTokenType.PASSWORD_RESET,
            now=current,
        )
        new_hash = hash_password(new_password)
        user = self._db.get(User, token_row.user_id)
        if user is None:
            raise AppError(code="INVALID_TOKEN", message="Token is invalid.", status_code=400)

        user.password_hash = new_hash
        user.failed_login_count = 0
        user.locked_until = None
        token_row.consumed_at = current

        # Invalidate all other unconsumed password reset tokens for this user
        self._db.execute(
            update(AuthToken)
            .where(
                AuthToken.user_id == user.id,
                AuthToken.token_type == AuthTokenType.PASSWORD_RESET,
                AuthToken.consumed_at.is_(None),
                AuthToken.id != token_row.id,
            )
            .values(consumed_at=current)
        )
        self._db.commit()

        # Revoke all active sessions on password reset
        SessionService(self._db).revoke_all_user_sessions(user_id=user.id)
        return user.id

    def _get_valid_token(
        self,
        *,
        raw_token: str,
        expected_type: AuthTokenType,
        now: datetime,
    ) -> AuthToken:
        if not raw_token:
            raise AppError(
                code="INVALID_TOKEN", message="Invalid or expired token.", status_code=400
            )
        token_hash = hash_token(raw_token)
        token_row = self._db.scalar(
            select(AuthToken).where(
                AuthToken.token_hash == token_hash,
                AuthToken.token_type == expected_type,
            )
        )
        if token_row is None or token_row.consumed_at is not None or token_row.expires_at <= now:
            raise AppError(
                code="INVALID_TOKEN", message="Invalid or expired token.", status_code=400
            )
        return token_row
