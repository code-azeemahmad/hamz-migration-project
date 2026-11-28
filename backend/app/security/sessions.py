from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import TypedDict
from uuid import UUID

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.exceptions import AppError
from app.models.identity import SessionRecord
from app.security.tokens import constant_time_compare_token_hash, generate_opaque_token, hash_token


@dataclass(frozen=True)
class IssuedSession:
    record: SessionRecord
    raw_session_token: str
    raw_csrf_token: str


class CookieParams(TypedDict):
    key: str
    httponly: bool
    secure: bool
    samesite: str
    path: str
    max_age: int


def build_session_cookie_params() -> CookieParams:
    """Return safe cookie attributes for same-origin BFF session transport (ADR-011)."""
    settings = get_settings()
    return {
        "key": "hamz_session",
        "httponly": True,
        "secure": settings.cookie_secure,
        "samesite": settings.cookie_samesite,
        "path": "/",
        "max_age": settings.session_ttl_hours * 3600,
    }


class SessionService:
    """Server-side opaque session lifecycle, rotation, revocation, and CSRF validation."""

    def __init__(self, db: Session) -> None:
        self._db = db

    def create_session(
        self,
        *,
        user_id: UUID,
        ip_hash: str | None = None,
        user_agent_hash: str | None = None,
        mfa_verified: bool = False,
        ttl_hours: int | None = None,
    ) -> IssuedSession:
        settings = get_settings()
        ttl = ttl_hours if ttl_hours is not None else settings.session_ttl_hours
        raw_session = generate_opaque_token(32)
        raw_csrf = generate_opaque_token(32)
        now = datetime.now(UTC)

        record = SessionRecord(
            user_id=user_id,
            refresh_token_hash=hash_token(raw_session),
            csrf_token_hash=hash_token(raw_csrf),
            mfa_verified=mfa_verified,
            ip_hash=ip_hash,
            user_agent_hash=user_agent_hash,
            expires_at=now + timedelta(hours=ttl),
        )
        self._db.add(record)
        self._db.commit()
        self._db.refresh(record)
        return IssuedSession(record=record, raw_session_token=raw_session, raw_csrf_token=raw_csrf)

    def validate_session(
        self,
        *,
        raw_session_token: str,
        now: datetime | None = None,
    ) -> SessionRecord:
        if not raw_session_token:
            raise AppError(
                code="INVALID_SESSION", message="Authentication required.", status_code=401
            )
        token_hash = hash_token(raw_session_token)
        record = self._db.scalar(
            select(SessionRecord).where(SessionRecord.refresh_token_hash == token_hash)
        )
        if record is None:
            raise AppError(code="INVALID_SESSION", message="Invalid session.", status_code=401)

        # Replay detection: if a rotated session token is presented again, revoke active user chain.
        if record.replaced_by_session_id is not None:
            self.revoke_all_user_sessions(user_id=record.user_id)
            raise AppError(
                code="SESSION_REPLAY_DETECTED",
                message="Session is no longer valid.",
                status_code=401,
            )

        if record.revoked_at is not None:
            raise AppError(
                code="SESSION_REVOKED", message="Session has been revoked.", status_code=401
            )

        current = now or datetime.now(UTC)
        if record.expires_at <= current:
            raise AppError(code="SESSION_EXPIRED", message="Session has expired.", status_code=401)
        return record

    def rotate_session(
        self,
        *,
        raw_session_token: str,
        ip_hash: str | None = None,
        user_agent_hash: str | None = None,
        mfa_verified: bool | None = None,
    ) -> IssuedSession:
        """Rotate session token on authentication or privilege-sensitive transitions."""
        existing = self.validate_session(raw_session_token=raw_session_token)
        settings = get_settings()
        raw_new_session = generate_opaque_token(32)
        raw_new_csrf = generate_opaque_token(32)
        now = datetime.now(UTC)

        new_record = SessionRecord(
            user_id=existing.user_id,
            refresh_token_hash=hash_token(raw_new_session),
            csrf_token_hash=hash_token(raw_new_csrf),
            mfa_verified=existing.mfa_verified if mfa_verified is None else mfa_verified,
            ip_hash=ip_hash if ip_hash is not None else existing.ip_hash,
            user_agent_hash=user_agent_hash
            if user_agent_hash is not None
            else existing.user_agent_hash,
            expires_at=now + timedelta(hours=settings.session_ttl_hours),
        )
        self._db.add(new_record)
        self._db.flush()

        existing.revoked_at = now
        existing.replaced_by_session_id = new_record.id
        self._db.commit()
        self._db.refresh(new_record)
        return IssuedSession(
            record=new_record,
            raw_session_token=raw_new_session,
            raw_csrf_token=raw_new_csrf,
        )

    def rotate_csrf_token(self, *, session_record: SessionRecord) -> str:
        """Issue a new session-bound CSRF token and store its SHA-256 hash in DB.

        Maintains a dual-hash sliding window within VARCHAR(128) (new_hash:64 + prev_hash:64)
        so that concurrent in-flight requests or multiple tabs holding the immediately
        preceding token remain valid during transition grace periods.
        """
        # Row-level lock the session record to serialize concurrent rotations
        record = self._db.scalar(
            select(SessionRecord).where(SessionRecord.id == session_record.id).with_for_update()
        )
        if record is None:
            record = session_record
        raw_csrf = generate_opaque_token(32)
        new_hash = hash_token(raw_csrf)
        prev_primary = record.csrf_token_hash[:64] if record.csrf_token_hash else ""
        if prev_primary and prev_primary != new_hash:
            record.csrf_token_hash = f"{new_hash}{prev_primary}"
        else:
            record.csrf_token_hash = new_hash
        self._db.commit()
        self._db.refresh(record)
        return raw_csrf

    def revoke_session(self, *, raw_session_token: str) -> None:
        if not raw_session_token:
            return
        token_hash = hash_token(raw_session_token)
        record = self._db.scalar(
            select(SessionRecord).where(SessionRecord.refresh_token_hash == token_hash)
        )
        if record is not None and record.revoked_at is None:
            record.revoked_at = datetime.now(UTC)
            self._db.commit()

    def revoke_all_user_sessions(self, *, user_id: UUID) -> int:
        now = datetime.now(UTC)
        stmt = (
            update(SessionRecord)
            .where(SessionRecord.user_id == user_id, SessionRecord.revoked_at.is_(None))
            .values(revoked_at=now)
        )
        result = self._db.execute(stmt)
        self._db.commit()
        return int(getattr(result, "rowcount", 0) or 0)

    @staticmethod
    def validate_csrf(session_record: SessionRecord, raw_csrf_token: str | None) -> None:
        """Verify session-bound CSRF token in constant time."""
        if not constant_time_compare_token_hash(raw_csrf_token, session_record.csrf_token_hash):
            raise AppError(
                code="CSRF_INVALID",
                message="Invalid or missing CSRF token.",
                status_code=403,
            )
