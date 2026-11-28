import os
from datetime import UTC, datetime, timedelta
from typing import Annotated
from uuid import UUID, uuid4

import pytest
from fastapi import APIRouter, Depends
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, delete, select, text
from sqlalchemy.exc import ProgrammingError
from sqlalchemy.orm import Session

from app.core.exceptions import AppError
from app.db.session import get_db
from app.main import create_app
from app.models.enums import UserStatus
from app.models.identity import Role, User, UserRole
from app.models.intake import Applicant
from app.models.operations import AuditLog
from app.security.audit import AuditService, sanitize_audit_metadata
from app.security.passwords import hash_password
from app.security.rbac import (
    AuthenticatedPrincipal,
    assert_applicant_access,
    get_current_user,
    require_permission,
    require_roles,
)
from app.security.sessions import SessionService

MIGRATION_URL = os.getenv("MIGRATION_DATABASE_URL")
APP_URL = os.getenv("DATABASE_URL")


def _build_test_app() -> TestClient:
    app = create_app()
    router = APIRouter(prefix="/_test-rbac")

    @router.get("/me")
    def me(
        principal: Annotated[AuthenticatedPrincipal, Depends(get_current_user)],
    ) -> dict[str, object]:
        return {
            "user_id": str(principal.user.id),
            "roles": sorted(principal.roles),
            "applicant_id": str(principal.applicant_id) if principal.applicant_id else None,
        }

    @router.get("/all-perms")
    def all_perms(
        principal: Annotated[
            AuthenticatedPrincipal,
            Depends(require_permission("case:read", "case:manage", mode="all")),
        ],
    ) -> dict[str, str]:
        return {"ok": str(principal.user.id)}

    @router.get("/any-perm")
    def any_perm(
        principal: Annotated[
            AuthenticatedPrincipal,
            Depends(require_permission("settings:manage", "applicant:read", mode="any")),
        ],
    ) -> dict[str, str]:
        return {"ok": str(principal.user.id)}

    @router.get("/admin-only")
    def admin_only(
        _: Annotated[AuthenticatedPrincipal, Depends(require_roles("super_admin"))],
    ) -> dict[str, bool]:
        return {"admin": True}

    @router.get("/applicants/{applicant_id}")
    def read_applicant(
        applicant_id: UUID,
        principal: Annotated[
            AuthenticatedPrincipal,
            Depends(require_permission("applicant:read")),
        ],
        db: Annotated[Session, Depends(get_db)],
    ) -> dict[str, str]:
        applicant = db.get(Applicant, applicant_id)
        assigned = applicant.assigned_consultant_id if applicant else None
        assert_applicant_access(
            db,
            principal,
            applicant_id,
            assigned_consultant_id=assigned,
        )
        return {"applicant_id": str(applicant_id)}

    app.include_router(router)
    return TestClient(app)


def _create_user_with_role(
    db: Session,
    *,
    role_code: str,
    status: UserStatus = UserStatus.ACTIVE,
    create_applicant: bool = False,
) -> tuple[User, UUID | None]:
    uid = uuid4()
    email = f"rbac.{role_code}.{uid.hex[:8]}@example.com"
    user = User(
        id=uid,
        email=email,
        email_normalized=email,
        password_hash=hash_password("Valid!Passw0rd#2026"),
        full_name=f"Synthetic {role_code}",
        status=status,
    )
    db.add(user)
    db.flush()

    role = db.scalar(select(Role).where(Role.code == role_code))
    assert role is not None
    db.add(UserRole(user_id=user.id, role_id=role.id))

    applicant_id: UUID | None = None
    if create_applicant:
        applicant = Applicant(
            user_id=user.id,
            full_name=user.full_name,
            email_normalized=user.email_normalized,
        )
        db.add(applicant)
        db.flush()
        applicant_id = applicant.id

    db.commit()
    db.refresh(user)
    return user, applicant_id


def test_audit_metadata_redaction() -> None:
    raw = {
        "password": "pw",
        "session_token": "tok",
        "csrf_token": "csrf",
        "mfa_secret": "sec",
        "recovery_code": "1234-5678",
        "reset_token": "rst",
        "encryption_key": "k",
        "passport_number": "PA123456",
        "nested": {"verification_token": "vt", "safe_action": "LOGIN"},
    }
    cleaned = sanitize_audit_metadata(raw)
    for k in (
        "password",
        "session_token",
        "csrf_token",
        "mfa_secret",
        "recovery_code",
        "reset_token",
        "encryption_key",
        "passport_number",
    ):
        assert cleaned[k] == "[REDACTED]"
    assert cleaned["nested"]["verification_token"] == "[REDACTED]"
    assert cleaned["nested"]["safe_action"] == "LOGIN"


@pytest.mark.skipif(not MIGRATION_URL, reason="MIGRATION_DATABASE_URL not set")
def test_rbac_session_resolution_permissions_ownership_and_revocation() -> None:
    assert MIGRATION_URL is not None
    engine = create_engine(MIGRATION_URL, future=True)
    client = _build_test_app()

    # 1. Unauthenticated request rejected (401)
    assert client.get("/_test-rbac/me").status_code == 401

    with Session(engine) as db:
        sessions = SessionService(db)
        applicant_user, own_app_id = _create_user_with_role(
            db, role_code="applicant", create_applicant=True
        )
        other_user, other_app_id = _create_user_with_role(
            db, role_code="applicant", create_applicant=True
        )
        inactive_user, _ = _create_user_with_role(
            db, role_code="applicant", status=UserStatus.DISABLED
        )
        admin_user, _ = _create_user_with_role(db, role_code="super_admin")

        assert own_app_id is not None and other_app_id is not None

        # 2. Expired and revoked sessions rejected
        expired_s = sessions.create_session(user_id=applicant_user.id)
        expired_s.record.expires_at = datetime.now(UTC) - timedelta(minutes=1)
        db.commit()
        client.cookies.set("hamz_session", expired_s.raw_session_token)
        assert client.get("/_test-rbac/me").status_code == 401

        revoked_s = sessions.create_session(user_id=applicant_user.id)
        sessions.revoke_session(raw_session_token=revoked_s.raw_session_token)
        client.cookies.set("hamz_session", revoked_s.raw_session_token)
        assert client.get("/_test-rbac/me").status_code == 401

        # 3. Inactive user rejected (403)
        inactive_s = sessions.create_session(user_id=inactive_user.id)
        client.cookies.set("hamz_session", inactive_s.raw_session_token)
        assert client.get("/_test-rbac/me").status_code == 403

        # 4. Valid applicant session: ownership, multi-permission AND/OR, spoofed headers ignored
        app_s = sessions.create_session(user_id=applicant_user.id)
        client.cookies.set("hamz_session", app_s.raw_session_token)
        me_resp = client.get(
            "/_test-rbac/me",
            headers={"X-User-Id": str(admin_user.id), "X-Roles": "super_admin"},
        )
        assert me_resp.status_code == 200
        assert me_resp.json()["roles"] == ["applicant"]
        assert me_resp.json()["applicant_id"] == str(own_app_id)

        # AND semantics fails (applicant has case:read but not case:manage)
        assert client.get("/_test-rbac/all-perms").status_code == 403
        # OR semantics succeeds (applicant has applicant:read)
        assert client.get("/_test-rbac/any-perm").status_code == 200
        # Admin boundary blocks applicant
        assert client.get("/_test-rbac/admin-only").status_code == 403

        # Applicant can access own record, denied on other applicant's record (IDOR + audited)
        assert client.get(f"/_test-rbac/applicants/{own_app_id}").status_code == 200
        idor_resp = client.get(f"/_test-rbac/applicants/{other_app_id}")
        assert idor_resp.status_code == 403

        # Verify RESOURCE_ACCESS_DENIED audit log was persisted
        idor_audit = db.scalar(
            select(AuditLog)
            .where(
                AuditLog.actor_user_id == applicant_user.id,
                AuditLog.action == "RESOURCE_ACCESS_DENIED",
                AuditLog.resource_id == other_app_id,
            )
            .order_by(AuditLog.occurred_at.desc())
        )
        assert idor_audit is not None
        assert idor_audit.outcome == "DENY"

        # 5. Staff MFA enforcement: unverified staff session denied, verified allowed
        admin_unverified = sessions.create_session(user_id=admin_user.id, mfa_verified=False)
        client.cookies.set("hamz_session", admin_unverified.raw_session_token)
        assert client.get("/_test-rbac/admin-only").status_code == 403

        admin_verified = sessions.create_session(user_id=admin_user.id, mfa_verified=True)
        client.cookies.set("hamz_session", admin_verified.raw_session_token)
        assert client.get("/_test-rbac/admin-only").status_code == 200
        assert client.get(f"/_test-rbac/applicants/{other_app_id}").status_code == 200

        # 6. Immediate role/permission revocation (no stale cache)
        db.execute(delete(UserRole).where(UserRole.user_id == admin_user.id))
        db.commit()
        assert client.get("/_test-rbac/admin-only").status_code == 403


@pytest.mark.skipif(not (MIGRATION_URL and APP_URL), reason="PostgreSQL URLs not configured")
def test_audit_service_transactional_consistency_failure_and_append_only() -> None:
    assert MIGRATION_URL is not None and APP_URL is not None
    admin_engine = create_engine(MIGRATION_URL, future=True)
    app_engine = create_engine(APP_URL, future=True)

    with Session(admin_engine) as db:
        actor, _ = _create_user_with_role(db, role_code="super_admin")

        # Transactional consistency: commit=False rolls back if business transaction rolls back
        audit = AuditService(db)
        cid = uuid4()
        audit.record(
            action="ADMIN_ACTION",
            resource_type="USER",
            resource_id=actor.id,
            outcome="ALLOW",
            actor_user_id=actor.id,
            correlation_id=cid,
            metadata={"password": "must-redact"},
            commit=False,
        )
        db.rollback()
        assert db.scalar(select(AuditLog).where(AuditLog.correlation_id == cid)) is None

        # Audit failure raises AppError(500) rather than silently succeeding
        with pytest.raises(AppError) as err:
            audit.record(
                action="ADMIN_ACTION",
                resource_type="USER",
                outcome="ALLOW",
                actor_user_id=uuid4(),  # non-existent FK triggers DB IntegrityError
                commit=True,
            )
        assert err.value.code == "AUDIT_WRITE_FAILED"
        assert err.value.status_code == 500

    # Verify hamz_app cannot UPDATE or DELETE audit records
    with Session(app_engine) as app_db:
        app_audit = AuditService(app_db)
        entry = app_audit.record(
            action="TEST_APPEND_ONLY",
            resource_type="SYSTEM",
            outcome="ALLOW",
            commit=True,
        )
        with pytest.raises(ProgrammingError):
            app_db.execute(
                text("UPDATE audit_logs SET outcome = 'DENY' WHERE id = :id"),
                {"id": entry.id},
            )
            app_db.commit()
        app_db.rollback()
