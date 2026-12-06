import hashlib
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.exceptions import AppError
from app.models.enums import ApplicantStatus, UserStatus
from app.models.identity import Role, User, UserRole
from app.models.intake import Applicant, ConsentRecord
from app.schemas.auth import RegisterApplicantRequest
from app.security.audit import AuditService
from app.security.auth_tokens import AuthTokenService, MockEmailOutbox
from app.security.login_guard import LoginGuard
from app.security.mfa import MfaEnrollmentInit, MfaService, is_mfa_required_for_roles
from app.security.passwords import hash_password, verify_password
from app.security.rate_limit import RateLimiter
from app.security.rbac import AuthenticatedPrincipal, _load_roles_and_permissions
from app.security.sessions import IssuedSession, SessionService

# Shared module-level local outbox for local/test verification (zero live emails)
LOCAL_EMAIL_OUTBOX = MockEmailOutbox()


def _hash_ip(raw_ip: str | None) -> str:
    return hashlib.sha256((raw_ip or "unknown").encode("utf-8")).hexdigest()


class AuthService:
    """Orchestrates authentication, registration, MFA, and password flows via WP9.2/WP9.3."""

    def __init__(self, db: Session, outbox: MockEmailOutbox | None = None) -> None:
        self._db = db
        self._outbox = outbox or LOCAL_EMAIL_OUTBOX
        self._sessions = SessionService(db)
        self._tokens = AuthTokenService(db, outbox=self._outbox)
        self._mfa = MfaService(db)
        self._guard = LoginGuard(db)
        self._audit = AuditService(db)

    def register_applicant(
        self,
        payload: RegisterApplicantRequest,
        *,
        ip_raw: str | None,
    ) -> tuple[User, Applicant, str]:
        if not payload.consent_accepted:
            raise AppError(
                code="CONSENT_REQUIRED",
                message="Privacy collection consent is required.",
                status_code=400,
            )

        normalized_email = payload.email.strip().lower()
        existing = self._db.scalar(select(User).where(User.email_normalized == normalized_email))
        if existing is not None:
            raise AppError(
                code="REGISTRATION_UNAVAILABLE",
                message="Registration could not be completed with the provided details.",
                status_code=409,
            )

        applicant_role = self._db.scalar(select(Role).where(Role.code == "applicant"))
        if applicant_role is None:
            raise AppError(
                code="ROLE_NOT_CONFIGURED",
                message="Applicant role is not configured.",
                status_code=500,
            )

        pw_hash = hash_password(payload.password)
        ip_hash = _hash_ip(ip_raw)

        user = User(
            email=normalized_email,
            email_normalized=normalized_email,
            password_hash=pw_hash,
            full_name=payload.full_name.strip(),
            timezone=payload.preferred_timezone.strip(),
            status=UserStatus.PENDING_VERIFICATION,
        )
        self._db.add(user)
        self._db.flush()

        self._db.add(UserRole(user_id=user.id, role_id=applicant_role.id))

        applicant = Applicant(
            user_id=user.id,
            full_name=user.full_name,
            email_normalized=normalized_email,
            preferred_timezone=user.timezone,
            status=ApplicantStatus.PROSPECT,
        )
        self._db.add(applicant)
        self._db.flush()

        consent_hash = hashlib.sha256(b"hamz-draft-app5-v1").hexdigest()
        self._db.add(
            ConsentRecord(
                applicant_id=applicant.id,
                user_id=user.id,
                purpose="PRIVACY_COLLECTION",
                policy_version="draft-v1",
                consent_text_hash=consent_hash,
                granted=True,
                ip_hash=ip_hash,
            )
        )

        self._audit.record(
            action="USER_REGISTERED",
            resource_type="USER",
            resource_id=user.id,
            outcome="ALLOW",
            actor_user_id=user.id,
            actor_role="applicant",
            ip_hash=ip_hash,
            metadata={"applicant_id": str(applicant.id)},
            commit=False,
        )
        self._db.commit()
        self._db.refresh(user)
        self._db.refresh(applicant)

        raw_token = self._tokens.issue_verification_token(
            user_id=user.id,
            email=normalized_email,
        )
        return user, applicant, raw_token

    def verify_email(self, *, raw_token: str, ip_raw: str | None) -> UUID:
        user_id = self._tokens.consume_verification_token(raw_token=raw_token)
        self._audit.record(
            action="EMAIL_VERIFIED",
            resource_type="USER",
            resource_id=user_id,
            outcome="ALLOW",
            actor_user_id=user_id,
            ip_hash=_hash_ip(ip_raw),
            commit=True,
        )
        return user_id

    def login(
        self,
        *,
        email: str,
        password: str,
        ip_raw: str | None,
        user_agent: str | None,
    ) -> tuple[IssuedSession, bool]:
        ip_hash = _hash_ip(ip_raw)
        ua_hash = hashlib.sha256((user_agent or "unknown").encode("utf-8")).hexdigest()
        normalized = email.strip().lower()

        user = self._guard.check_allowed(email=normalized, ip_hash=ip_hash)
        if user is None or not verify_password(password, user.password_hash):
            self._guard.record_failure(
                email=normalized, ip_hash=ip_hash, user=user, reason="INVALID_CREDENTIALS"
            )
            self._audit.record(
                action="AUTH_LOGIN_FAILED",
                resource_type="USER",
                resource_id=user.id if user else None,
                outcome="DENY",
                actor_user_id=user.id if user else None,
                ip_hash=ip_hash,
                user_agent_hash=ua_hash,
                metadata={"reason": "invalid_credentials"},
                commit=True,
            )
            raise AppError(
                code="INVALID_CREDENTIALS",
                message="Invalid email or password.",
                status_code=401,
            )

        if user.status != UserStatus.ACTIVE:
            self._guard.record_failure(
                email=normalized, ip_hash=ip_hash, user=user, reason="ACCOUNT_INACTIVE"
            )
            self._audit.record(
                action="AUTH_LOGIN_FAILED",
                resource_type="USER",
                resource_id=user.id,
                outcome="DENY",
                actor_user_id=user.id,
                ip_hash=ip_hash,
                user_agent_hash=ua_hash,
                metadata={"reason": "account_inactive"},
                commit=True,
            )
            raise AppError(
                code="INVALID_CREDENTIALS",
                message="Invalid email or password.",
                status_code=401,
            )

        self._guard.record_success(email=normalized, ip_hash=ip_hash, user=user)
        roles, _ = _load_roles_and_permissions(self._db, user.id)
        mfa_required = is_mfa_required_for_roles(set(roles)) or user.mfa_enabled

        issued = self._sessions.create_session(
            user_id=user.id,
            ip_hash=ip_hash,
            user_agent_hash=ua_hash,
            mfa_verified=not mfa_required,
        )
        self._audit.record(
            action="AUTH_LOGIN_SUCCESS",
            resource_type="SESSION",
            resource_id=issued.record.id,
            outcome="ALLOW",
            actor_user_id=user.id,
            actor_role=",".join(sorted(roles)) or None,
            ip_hash=ip_hash,
            user_agent_hash=ua_hash,
            metadata={"mfa_required": mfa_required},
            commit=True,
        )
        return issued, mfa_required

    def verify_mfa_challenge(
        self,
        *,
        principal: AuthenticatedPrincipal,
        raw_session_token: str,
        code: str,
    ) -> IssuedSession:
        cleaned = code.strip()
        used_recovery = False
        # HM-031: failed second-factor attempts are throttled per user (TOTP brute force).
        limiter = RateLimiter(self._db)
        limiter.check("mfa_failure:user", str(principal.user.id))
        verified = self._mfa.verify_totp(user_id=principal.user.id, code=cleaned)
        if not verified:
            verified = self._mfa.verify_recovery_code(
                user_id=principal.user.id, recovery_code=cleaned
            )
            used_recovery = verified

        if not verified:
            limiter.record("mfa_failure:user", str(principal.user.id))
            self._audit.record(
                action="MFA_VERIFICATION_FAILED",
                resource_type="USER",
                resource_id=principal.user.id,
                outcome="DENY",
                actor_user_id=principal.user.id,
                actor_role=",".join(sorted(principal.roles)) or None,
                correlation_id=principal.correlation_id,
                ip_hash=principal.ip_hash,
                commit=True,
            )
            raise AppError(
                code="INVALID_MFA_CODE",
                message="Invalid multi-factor authentication code.",
                status_code=401,
            )

        rotated = self._sessions.rotate_session(
            raw_session_token=raw_session_token,
            mfa_verified=True,
        )
        self._audit.record(
            action="MFA_RECOVERY_CODE_USED" if used_recovery else "MFA_VERIFIED",
            resource_type="SESSION",
            resource_id=rotated.record.id,
            outcome="ALLOW",
            actor_user_id=principal.user.id,
            actor_role=",".join(sorted(principal.roles)) or None,
            correlation_id=principal.correlation_id,
            ip_hash=principal.ip_hash,
            commit=True,
        )
        return rotated

    def refresh_session(
        self,
        *,
        principal: AuthenticatedPrincipal,
        raw_session_token: str,
    ) -> IssuedSession:
        rotated = self._sessions.rotate_session(raw_session_token=raw_session_token)
        self._audit.record(
            action="AUTH_SESSION_ROTATED",
            resource_type="SESSION",
            resource_id=rotated.record.id,
            outcome="ALLOW",
            actor_user_id=principal.user.id,
            actor_role=",".join(sorted(principal.roles)) or None,
            correlation_id=principal.correlation_id,
            ip_hash=principal.ip_hash,
            commit=True,
        )
        return rotated

    def logout(
        self,
        *,
        principal: AuthenticatedPrincipal,
        raw_session_token: str,
    ) -> None:
        self._sessions.revoke_session(raw_session_token=raw_session_token)
        self._audit.record(
            action="AUTH_SESSION_REVOKED",
            resource_type="SESSION",
            resource_id=principal.session.id,
            outcome="ALLOW",
            actor_user_id=principal.user.id,
            actor_role=",".join(sorted(principal.roles)) or None,
            correlation_id=principal.correlation_id,
            ip_hash=principal.ip_hash,
            metadata={"scope": "single"},
            commit=True,
        )

    def revoke_all_sessions(self, *, principal: AuthenticatedPrincipal) -> None:
        count = self._sessions.revoke_all_user_sessions(user_id=principal.user.id)
        self._audit.record(
            action="AUTH_SESSION_REVOKED",
            resource_type="USER",
            resource_id=principal.user.id,
            outcome="ALLOW",
            actor_user_id=principal.user.id,
            actor_role=",".join(sorted(principal.roles)) or None,
            correlation_id=principal.correlation_id,
            ip_hash=principal.ip_hash,
            metadata={"scope": "all", "revoked_count": count},
            commit=True,
        )

    def request_password_reset(self, *, email: str, ip_raw: str | None) -> str | None:
        token = self._tokens.issue_password_reset_token(email=email)
        if token is not None:
            user = self._db.scalar(
                select(User).where(User.email_normalized == email.strip().lower())
            )
            self._audit.record(
                action="PASSWORD_RESET_REQUESTED",
                resource_type="USER",
                resource_id=user.id if user else None,
                outcome="ALLOW",
                actor_user_id=user.id if user else None,
                ip_hash=_hash_ip(ip_raw),
                commit=True,
            )
        return token

    def confirm_password_reset(
        self,
        *,
        raw_token: str,
        new_password: str,
        ip_raw: str | None,
    ) -> UUID:
        user_id = self._tokens.consume_password_reset_token(
            raw_token=raw_token,
            new_password=new_password,
        )
        self._audit.record(
            action="PASSWORD_RESET_COMPLETED",
            resource_type="USER",
            resource_id=user_id,
            outcome="ALLOW",
            actor_user_id=user_id,
            ip_hash=_hash_ip(ip_raw),
            commit=True,
        )
        return user_id

    def change_password(
        self,
        *,
        principal: AuthenticatedPrincipal,
        raw_session_token: str,
        current_password: str,
        new_password: str,
    ) -> IssuedSession:
        if not verify_password(current_password, principal.user.password_hash):
            raise AppError(
                code="INVALID_CREDENTIALS",
                message="Current password is incorrect.",
                status_code=401,
            )
        principal.user.password_hash = hash_password(new_password)
        self._db.commit()
        self._sessions.revoke_all_user_sessions(user_id=principal.user.id)
        new_session = self._sessions.create_session(
            user_id=principal.user.id,
            ip_hash=principal.ip_hash,
            user_agent_hash=principal.session.user_agent_hash,
            mfa_verified=principal.session.mfa_verified,
        )
        self._audit.record(
            action="PASSWORD_CHANGED",
            resource_type="USER",
            resource_id=principal.user.id,
            outcome="ALLOW",
            actor_user_id=principal.user.id,
            actor_role=",".join(sorted(principal.roles)) or None,
            correlation_id=principal.correlation_id,
            ip_hash=principal.ip_hash,
            commit=True,
        )
        return new_session

    def mfa_enrollment_required(self, *, user_id: UUID) -> bool:
        """True when MFA applies to the user but no authenticator is confirmed yet."""
        return not self._mfa.has_active_totp(user_id=user_id)

    def _guard_mfa_enrollment(self, *, principal: AuthenticatedPrincipal, step: str) -> None:
        """Enrolment replaces the active authenticator, so it needs a second factor first.

        A session that has passed only the password step may enrol when the user has no
        authenticator yet (first sign-in). Once one exists, enrolling again requires an
        MFA-verified session; otherwise a password alone could swap the authenticator and
        obtain a verified session, defeating staff MFA.
        """
        if principal.session.mfa_verified or not self._mfa.has_active_totp(
            user_id=principal.user.id
        ):
            return
        self._audit.record(
            action="MFA_ENROLLMENT_DENIED",
            resource_type="USER",
            resource_id=principal.user.id,
            outcome="DENY",
            actor_user_id=principal.user.id,
            actor_role=",".join(sorted(principal.roles)) or None,
            correlation_id=principal.correlation_id,
            ip_hash=principal.ip_hash,
            metadata={"reason": "authenticator_exists_session_not_mfa_verified", "step": step},
            commit=True,
        )
        raise AppError(
            code="MFA_REQUIRED",
            message="Verify with your current authenticator before replacing it.",
            status_code=403,
        )

    def enroll_mfa_begin(self, *, principal: AuthenticatedPrincipal) -> MfaEnrollmentInit:
        self._guard_mfa_enrollment(principal=principal, step="begin")
        init = self._mfa.begin_totp_enrollment(
            user_id=principal.user.id,
            email=principal.user.email_normalized,
        )
        self._audit.record(
            action="MFA_ENROLLMENT_STARTED",
            resource_type="USER",
            resource_id=principal.user.id,
            outcome="ALLOW",
            actor_user_id=principal.user.id,
            actor_role=",".join(sorted(principal.roles)) or None,
            correlation_id=principal.correlation_id,
            ip_hash=principal.ip_hash,
            commit=True,
        )
        return init

    def enroll_mfa_confirm(
        self,
        *,
        principal: AuthenticatedPrincipal,
        raw_session_token: str,
        code: str,
    ) -> tuple[list[str], IssuedSession]:
        self._guard_mfa_enrollment(principal=principal, step="confirm")
        recovery_codes = self._mfa.confirm_totp_enrollment(
            user_id=principal.user.id,
            code=code,
        )
        rotated = self._sessions.rotate_session(
            raw_session_token=raw_session_token,
            mfa_verified=True,
        )
        self._audit.record(
            action="MFA_ENROLLMENT_CONFIRMED",
            resource_type="USER",
            resource_id=principal.user.id,
            outcome="ALLOW",
            actor_user_id=principal.user.id,
            actor_role=",".join(sorted(principal.roles)) or None,
            correlation_id=principal.correlation_id,
            ip_hash=principal.ip_hash,
            commit=True,
        )
        return recovery_codes, rotated

    def remove_mfa(
        self,
        *,
        principal: AuthenticatedPrincipal,
        current_password: str,
    ) -> None:
        reauthenticated = verify_password(current_password, principal.user.password_hash)
        if not reauthenticated:
            raise AppError(
                code="REAUTHENTICATION_REQUIRED",
                message="Current password is incorrect.",
                status_code=403,
            )
        self._mfa.remove_mfa(user_id=principal.user.id, reauthenticated=True)
        self._audit.record(
            action="MFA_REMOVED",
            resource_type="USER",
            resource_id=principal.user.id,
            outcome="ALLOW",
            actor_user_id=principal.user.id,
            actor_role=",".join(sorted(principal.roles)) or None,
            correlation_id=principal.correlation_id,
            ip_hash=principal.ip_hash,
            commit=True,
        )
