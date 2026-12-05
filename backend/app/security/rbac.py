import hashlib
from collections.abc import Callable
from dataclasses import dataclass
from typing import Annotated, Literal
from uuid import UUID, uuid4

from fastapi import Cookie, Depends, Header, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.exceptions import AppError
from app.db.session import get_db
from app.models.enums import UserStatus
from app.models.identity import Permission, Role, RolePermission, SessionRecord, User, UserRole
from app.models.intake import Applicant
from app.security.audit import AuditService
from app.security.mfa import STAFF_MFA_ROLES
from app.security.sessions import SessionService


@dataclass(frozen=True)
class AuthenticatedPrincipal:
    user: User
    session: SessionRecord
    roles: frozenset[str]
    permissions: frozenset[str]
    applicant_id: UUID | None
    correlation_id: UUID
    ip_hash: str | None


def _hash_optional(value: str | None) -> str | None:
    if not value:
        return None
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def _load_roles_and_permissions(
    db: Session, user_id: UUID
) -> tuple[frozenset[str], frozenset[str]]:
    role_rows = db.scalars(
        select(Role.code)
        .join(UserRole, UserRole.role_id == Role.id)
        .where(UserRole.user_id == user_id)
    ).all()
    perm_rows = db.scalars(
        select(Permission.code)
        .join(RolePermission, RolePermission.permission_id == Permission.id)
        .join(UserRole, UserRole.role_id == RolePermission.role_id)
        .where(UserRole.user_id == user_id)
    ).all()
    return frozenset(role_rows), frozenset(perm_rows)


def _resolve_principal(
    request: Request,
    db: Session,
    raw_session_token: str | None,
    *,
    require_staff_mfa: bool = True,
) -> AuthenticatedPrincipal:
    if not raw_session_token:
        raise AppError(code="UNAUTHENTICATED", message="Authentication required.", status_code=401)

    session_svc = SessionService(db)
    session_record = session_svc.validate_session(raw_session_token=raw_session_token)

    user = db.get(User, session_record.user_id)
    if user is None:
        raise AppError(code="UNAUTHENTICATED", message="Authentication required.", status_code=401)
    if user.status != UserStatus.ACTIVE:
        raise AppError(
            code="ACCOUNT_INACTIVE",
            message="Account is not active.",
            status_code=403,
        )

    roles, permissions = _load_roles_and_permissions(db, user.id)
    correlation_id = uuid4()
    client_host = request.client.host if request.client else None
    ip_hash = _hash_optional(client_host)

    if require_staff_mfa and (roles & STAFF_MFA_ROLES) and not session_record.mfa_verified:
        AuditService(db).record(
            action="AUTHZ_DENIED",
            resource_type="SESSION",
            resource_id=session_record.id,
            outcome="DENY",
            actor_user_id=user.id,
            actor_role=",".join(sorted(roles)) or None,
            correlation_id=correlation_id,
            ip_hash=ip_hash,
            metadata={"reason": "staff_mfa_not_verified"},
            commit=True,
        )
        raise AppError(
            code="MFA_REQUIRED",
            message="Multi-factor authentication verification is required.",
            status_code=403,
        )

    applicant_id = db.scalar(select(Applicant.id).where(Applicant.user_id == user.id))
    return AuthenticatedPrincipal(
        user=user,
        session=session_record,
        roles=roles,
        permissions=permissions,
        applicant_id=applicant_id,
        correlation_id=correlation_id,
        ip_hash=ip_hash,
    )


def get_current_user(
    request: Request,
    db: Annotated[Session, Depends(get_db)],
    hamz_session: Annotated[str | None, Cookie()] = None,
) -> AuthenticatedPrincipal:
    """Resolve and validate the current authenticated principal from the opaque session cookie."""
    return _resolve_principal(request, db, hamz_session, require_staff_mfa=True)


def get_current_user_allow_pending_mfa(
    request: Request,
    db: Annotated[Session, Depends(get_db)],
    hamz_session: Annotated[str | None, Cookie()] = None,
) -> AuthenticatedPrincipal:
    """Resolve principal for MFA enrollment/challenge and logout prior to staff MFA completion."""
    return _resolve_principal(request, db, hamz_session, require_staff_mfa=False)


def validate_csrf_bootstrap_origin(request: Request) -> None:
    """Validate mandatory Origin and same-origin fetch metadata for CSRF bootstrap."""
    settings = get_settings()
    origin = request.headers.get("origin")
    if not origin:
        raise AppError(
            code="ORIGIN_REQUIRED",
            message="Origin header is required.",
            status_code=403,
        )
    if origin not in settings.allowed_origins:
        raise AppError(code="ORIGIN_FORBIDDEN", message="Origin not allowed.", status_code=403)
    sec_fetch_site = request.headers.get("sec-fetch-site")
    if sec_fetch_site and sec_fetch_site not in ("same-origin", "none"):
        raise AppError(
            code="CROSS_SITE_FORBIDDEN",
            message="Cross-site requests not allowed.",
            status_code=403,
        )


def require_csrf(
    request: Request,
    principal: Annotated[AuthenticatedPrincipal, Depends(get_current_user_allow_pending_mfa)],
    x_csrf_token: Annotated[str | None, Header(alias="X-CSRF-Token")] = None,
) -> AuthenticatedPrincipal:
    """Validate Origin/Referer (when present) and session-bound X-CSRF-Token."""
    settings = get_settings()
    origin = request.headers.get("origin")
    if origin and origin not in settings.allowed_origins:
        raise AppError(code="ORIGIN_FORBIDDEN", message="Origin not allowed.", status_code=403)
    SessionService.validate_csrf(principal.session, x_csrf_token)
    return principal


def require_sweep_endpoints_enabled() -> None:
    """Hide in-request sweep endpoints outside local/test (SEC-11); the worker owns sweeps."""
    if not get_settings().effective_admin_sweep_endpoints_enabled:
        raise AppError(code="NOT_FOUND", message="Not found.", status_code=404)


def require_permission(
    *required_permissions: str,
    mode: Literal["all", "any"] = "all",
) -> Callable[..., AuthenticatedPrincipal]:
    """Dependency factory enforcing one or more DB-backed permissions with AND/OR semantics."""
    if not required_permissions:
        raise ValueError("At least one permission must be specified.")

    def _dependency(
        principal: Annotated[AuthenticatedPrincipal, Depends(get_current_user)],
        db: Annotated[Session, Depends(get_db)],
    ) -> AuthenticatedPrincipal:
        required_set = set(required_permissions)
        if mode == "all":
            allowed = required_set.issubset(principal.permissions)
        else:
            allowed = bool(required_set & principal.permissions)

        if not allowed:
            AuditService(db).record(
                action="AUTHZ_DENIED",
                resource_type="PERMISSION",
                outcome="DENY",
                actor_user_id=principal.user.id,
                actor_role=",".join(sorted(principal.roles)) or None,
                correlation_id=principal.correlation_id,
                ip_hash=principal.ip_hash,
                metadata={"required": sorted(required_set), "mode": mode},
                commit=True,
            )
            raise AppError(
                code="FORBIDDEN",
                message="You do not have permission to perform this action.",
                status_code=403,
            )
        return principal

    return _dependency


def require_roles(
    *allowed_roles: str,
    mode: Literal["any", "all"] = "any",
) -> Callable[..., AuthenticatedPrincipal]:
    """Dependency factory enforcing role membership with ANY/ALL semantics."""
    if not allowed_roles:
        raise ValueError("At least one role must be specified.")

    def _dependency(
        principal: Annotated[AuthenticatedPrincipal, Depends(get_current_user)],
        db: Annotated[Session, Depends(get_db)],
    ) -> AuthenticatedPrincipal:
        target_set = set(allowed_roles)
        if mode == "all":
            allowed = target_set.issubset(principal.roles)
        else:
            allowed = bool(target_set & principal.roles)

        if not allowed:
            AuditService(db).record(
                action="AUTHZ_DENIED",
                resource_type="ROLE",
                outcome="DENY",
                actor_user_id=principal.user.id,
                actor_role=",".join(sorted(principal.roles)) or None,
                correlation_id=principal.correlation_id,
                ip_hash=principal.ip_hash,
                metadata={"required_roles": sorted(target_set), "mode": mode},
                commit=True,
            )
            raise AppError(
                code="FORBIDDEN",
                message="You do not have the required role for this action.",
                status_code=403,
            )
        return principal

    return _dependency


def assert_applicant_access(
    db: Session,
    principal: AuthenticatedPrincipal,
    target_applicant_id: UUID,
    *,
    assigned_consultant_id: UUID | None = None,
) -> None:
    """Enforce resource-level applicant ownership / consultant scope (IDOR protection)."""
    if "super_admin" in principal.roles:
        return

    if "consultant" in principal.roles:
        if assigned_consultant_id == principal.user.id:
            return
        # docs/06 §8.2: consultant scope is the case assignment OR the applicant-level
        # assignment (records such as case-less uploads carry no case consultant).
        applicant_consultant_id = db.scalar(
            select(Applicant.assigned_consultant_id).where(Applicant.id == target_applicant_id)
        )
        if applicant_consultant_id is not None and applicant_consultant_id == principal.user.id:
            return

    if (
        principal.roles & {"operations_staff", "document_manager"}
        and "applicant:read" in principal.permissions
    ):
        return

    if (
        "applicant" in principal.roles
        and principal.applicant_id is not None
        and principal.applicant_id == target_applicant_id
    ):
        return

    AuditService(db).record(
        action="RESOURCE_ACCESS_DENIED",
        resource_type="APPLICANT",
        resource_id=target_applicant_id,
        outcome="DENY",
        actor_user_id=principal.user.id,
        actor_role=",".join(sorted(principal.roles)) or None,
        correlation_id=principal.correlation_id,
        ip_hash=principal.ip_hash,
        metadata={"reason": "ownership_or_scope_mismatch"},
        commit=True,
    )
    raise AppError(
        code="FORBIDDEN",
        message="Access to this applicant resource is denied.",
        status_code=403,
    )


# Router-level gate for every staff-only surface (/admin/*, /consultant/*).
# Applicants legitimately hold permissions such as appointment:read and
# document:read for their own records, so permission checks alone must never be
# the only barrier on staff endpoints (SEC-24 / WP15).
STAFF_ROLE_CODES: tuple[str, ...] = tuple(sorted(STAFF_MFA_ROLES))
require_staff_role = require_roles(*STAFF_ROLE_CODES)
