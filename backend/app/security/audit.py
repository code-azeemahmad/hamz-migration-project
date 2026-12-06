from typing import Any
from uuid import UUID

from sqlalchemy.orm import Session

from app.core.exceptions import AppError
from app.core.logging import sanitize_log_payload
from app.models.operations import AuditLog

FORBIDDEN_METADATA_KEYS = frozenset(
    {
        "password",
        "password_hash",
        "session_token",
        "refresh_token",
        "access_token",
        "csrf_token",
        "mfa_secret",
        "recovery_code",
        "recovery_codes",
        "reset_token",
        "verification_token",
        "encryption_key",
        "local_encryption_key",
        "encryption_keys",
        "passport",
        "passport_number",
        "presigned_url",
    }
)


def sanitize_audit_metadata(metadata: dict[str, Any] | None) -> dict[str, Any]:
    """Strip sensitive secrets, tokens, keys, and applicant PII before persisting audit metadata."""
    if not metadata:
        return {}
    cleaned = sanitize_log_payload(metadata)
    result: dict[str, Any] = {}
    for key, value in cleaned.items():
        if key.lower() in FORBIDDEN_METADATA_KEYS:
            result[key] = "[REDACTED]"
        elif isinstance(value, dict):
            result[key] = sanitize_audit_metadata(value)
        else:
            result[key] = value
    return result


class AuditService:
    """Append-only security audit logger backed by PostgreSQL audit_logs."""

    def __init__(self, db: Session) -> None:
        self._db = db

    def record(
        self,
        *,
        action: str,
        resource_type: str,
        outcome: str,
        actor_user_id: UUID | None = None,
        actor_role: str | None = None,
        resource_id: UUID | None = None,
        correlation_id: UUID | None = None,
        ip_hash: str | None = None,
        user_agent_hash: str | None = None,
        metadata: dict[str, Any] | None = None,
        commit: bool = False,
    ) -> AuditLog:
        """Persist an immutable audit event.

        Raises AppError(500) on failure so sensitive operations never succeed silently
        when required audit logging fails.
        """
        safe_meta = sanitize_audit_metadata(metadata)
        if user_agent_hash is not None:
            safe_meta["user_agent_hash"] = user_agent_hash

        entry = AuditLog(
            actor_user_id=actor_user_id,
            actor_role=actor_role,
            action=action,
            resource_type=resource_type,
            resource_id=resource_id,
            outcome=outcome,
            correlation_id=correlation_id,
            ip_hash=ip_hash,
            metadata_json=safe_meta,
        )
        try:
            self._db.add(entry)
            if commit:
                self._db.commit()
                self._db.refresh(entry)
            else:
                self._db.flush()
            return entry
        except Exception as exc:
            self._db.rollback()
            raise AppError(
                code="AUDIT_WRITE_FAILED",
                message="Required security audit record could not be persisted.",
                status_code=500,
            ) from exc
