import json
import secrets
from dataclasses import dataclass
from datetime import UTC, datetime
from uuid import UUID

import pyotp
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.exceptions import AppError
from app.models.enums import MfaType
from app.models.identity import User, UserMfaMethod
from app.security.encryption import LocalFernetEncryptor, SecretEncryptor
from app.security.tokens import hash_token

STAFF_MFA_ROLES = frozenset({"super_admin", "consultant", "operations_staff", "document_manager"})


@dataclass(frozen=True)
class MfaEnrollmentInit:
    method_id: UUID
    provisioning_uri: str
    secret_base32: str


def is_mfa_required_for_roles(role_codes: set[str]) -> bool:
    """Staff/admin roles always require MFA; applicant MFA is policy-configurable."""
    if role_codes & STAFF_MFA_ROLES:
        return True
    return get_settings().require_applicant_mfa


def _generate_recovery_codes(count: int = 8) -> list[str]:
    codes: list[str] = []
    for _ in range(count):
        raw = secrets.token_hex(4).upper()
        codes.append(f"{raw[:4]}-{raw[4:]}")
    return codes


class MfaService:
    """TOTP MFA enrollment, confirmation, OTP replay protection, recovery codes, and removal."""

    def __init__(self, db: Session, encryptor: SecretEncryptor | None = None) -> None:
        self._db = db
        self._encryptor = encryptor or LocalFernetEncryptor()

    def has_active_totp(self, *, user_id: UUID) -> bool:
        """True once the user has a confirmed authenticator (TOTP) method."""
        return (
            self._db.scalar(
                select(UserMfaMethod.id).where(
                    UserMfaMethod.user_id == user_id,
                    UserMfaMethod.method_type == MfaType.TOTP,
                    UserMfaMethod.is_active.is_(True),
                )
            )
            is not None
        )

    def begin_totp_enrollment(self, *, user_id: UUID, email: str) -> MfaEnrollmentInit:
        # Deactivate any prior unconfirmed pending TOTP methods for clean restart
        pending = self._db.scalars(
            select(UserMfaMethod).where(
                UserMfaMethod.user_id == user_id,
                UserMfaMethod.method_type == MfaType.TOTP,
                UserMfaMethod.is_active.is_(False),
            )
        ).all()
        for row in pending:
            self._db.delete(row)

        secret = pyotp.random_base32()
        encrypted = self._encryptor.encrypt(secret)
        method = UserMfaMethod(
            user_id=user_id,
            method_type=MfaType.TOTP,
            secret_ciphertext=encrypted,
            is_active=False,
        )
        self._db.add(method)
        self._db.commit()
        self._db.refresh(method)

        uri = pyotp.TOTP(secret, digits=6, interval=30).provisioning_uri(
            name=email,
            issuer_name="HAMZ Migration",
        )
        return MfaEnrollmentInit(method_id=method.id, provisioning_uri=uri, secret_base32=secret)

    def confirm_totp_enrollment(
        self,
        *,
        user_id: UUID,
        code: str,
        now: datetime | None = None,
    ) -> list[str]:
        pending = self._db.scalar(
            select(UserMfaMethod)
            .where(
                UserMfaMethod.user_id == user_id,
                UserMfaMethod.method_type == MfaType.TOTP,
                UserMfaMethod.is_active.is_(False),
            )
            .order_by(UserMfaMethod.created_at.desc())
        )
        if pending is None:
            raise AppError(
                code="MFA_ENROLLMENT_NOT_FOUND",
                message="No pending MFA enrollment found.",
                status_code=404,
            )

        current = now or datetime.now(UTC)
        secret = self._encryptor.decrypt(pending.secret_ciphertext)
        totp = pyotp.TOTP(secret, digits=6, interval=30)
        if not totp.verify(code.strip(), for_time=current, valid_window=1):
            raise AppError(
                code="INVALID_OTP", message="Invalid verification code.", status_code=400
            )

        # Deactivate any old active TOTP or backup code rows
        existing_active = self._db.scalars(
            select(UserMfaMethod).where(
                UserMfaMethod.user_id == user_id,
                UserMfaMethod.is_active.is_(True),
            )
        ).all()
        for item in existing_active:
            item.is_active = False

        pending.is_active = True
        pending.last_used_at = current

        recovery_codes = _generate_recovery_codes(8)
        hashed_payload = json.dumps(
            [{"hash": hash_token(rc), "used": False} for rc in recovery_codes]
        )
        backup_row = UserMfaMethod(
            user_id=user_id,
            method_type=MfaType.BACKUP_CODE,
            secret_ciphertext=hashed_payload,
            is_active=True,
        )
        self._db.add(backup_row)

        user = self._db.get(User, user_id)
        if user is not None:
            user.mfa_enabled = True

        self._db.commit()
        return recovery_codes

    def verify_totp(
        self,
        *,
        user_id: UUID,
        code: str,
        now: datetime | None = None,
    ) -> bool:
        method = self._db.scalar(
            select(UserMfaMethod).where(
                UserMfaMethod.user_id == user_id,
                UserMfaMethod.method_type == MfaType.TOTP,
                UserMfaMethod.is_active.is_(True),
            )
        )
        if method is None:
            return False

        current = now or datetime.now(UTC)
        current_step = int(current.timestamp()) // 30
        if method.last_used_at is not None:
            last_step = int(method.last_used_at.timestamp()) // 30
            if current_step <= last_step:
                # Prevent OTP replay within or before the already-consumed 30s time step
                return False

        secret = self._encryptor.decrypt(method.secret_ciphertext)
        totp = pyotp.TOTP(secret, digits=6, interval=30)
        if not totp.verify(code.strip(), for_time=current, valid_window=1):
            return False

        method.last_used_at = current
        self._db.commit()
        return True

    def verify_recovery_code(
        self,
        *,
        user_id: UUID,
        recovery_code: str,
        now: datetime | None = None,
    ) -> bool:
        backup_row = self._db.scalar(
            select(UserMfaMethod).where(
                UserMfaMethod.user_id == user_id,
                UserMfaMethod.method_type == MfaType.BACKUP_CODE,
                UserMfaMethod.is_active.is_(True),
            )
        )
        if backup_row is None:
            return False

        entries: list[dict[str, object]] = json.loads(backup_row.secret_ciphertext)
        candidate_hash = hash_token(recovery_code.strip().upper())
        matched = False
        for entry in entries:
            if entry.get("hash") == candidate_hash and entry.get("used") is False:
                entry["used"] = True
                matched = True
                break
        if not matched:
            return False

        backup_row.secret_ciphertext = json.dumps(entries)
        backup_row.last_used_at = now or datetime.now(UTC)
        if all(entry.get("used") is True for entry in entries):
            backup_row.is_active = False
        self._db.commit()
        return True

    def remove_mfa(self, *, user_id: UUID, reauthenticated: bool) -> None:
        if not reauthenticated:
            raise AppError(
                code="REAUTHENTICATION_REQUIRED",
                message="Recent password reauthentication is required to disable MFA.",
                status_code=403,
            )
        methods = self._db.scalars(
            select(UserMfaMethod).where(UserMfaMethod.user_id == user_id)
        ).all()
        for method in methods:
            method.is_active = False
        user = self._db.get(User, user_id)
        if user is not None:
            user.mfa_enabled = False
        self._db.commit()
