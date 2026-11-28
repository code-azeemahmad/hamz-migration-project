import os
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.exc import IntegrityError, ProgrammingError
from sqlalchemy.orm import Session

MIGRATION_URL = os.getenv("MIGRATION_DATABASE_URL")
APP_URL = os.getenv("DATABASE_URL")

pytestmark = pytest.mark.skipif(
    not MIGRATION_URL,
    reason="MIGRATION_DATABASE_URL not configured; skipping live PostgreSQL WP9.1 tests.",
)


def test_permissions_and_role_mappings_match_docs_06() -> None:
    assert MIGRATION_URL is not None
    engine = create_engine(MIGRATION_URL, future=True)

    with Session(engine) as db:
        perm_count = db.execute(text("SELECT count(*) FROM permissions")).scalar_one()
        assert perm_count == 32

        rows = db.execute(
            text(
                """
                SELECT r.code AS role_code, p.code AS perm_code
                FROM role_permissions rp
                JOIN roles r ON r.id = rp.role_id
                JOIN permissions p ON p.id = rp.permission_id
                """
            )
        ).all()

        by_role: dict[str, set[str]] = {}
        for role_code, perm_code in rows:
            by_role.setdefault(role_code, set()).add(perm_code)

        assert len(by_role["super_admin"]) == 32
        assert len(by_role["consultant"]) == 25
        assert "settings:manage" not in by_role["consultant"]
        assert "audit:read" not in by_role["consultant"]
        assert "user:manage" not in by_role["consultant"]

        assert len(by_role["operations_staff"]) == 16
        assert "internal_note:manage" not in by_role["operations_staff"]
        assert "document:download" not in by_role["operations_staff"]

        assert len(by_role["document_manager"]) == 9
        assert "appointment:manage" not in by_role["document_manager"]
        assert "internal_note:read" not in by_role["document_manager"]

        assert len(by_role["applicant"]) == 11
        assert "internal_note:read" not in by_role["applicant"]
        assert "audit:read" not in by_role["applicant"]
        assert "enquiry:manage" not in by_role["applicant"]


def test_user_lockout_fields_and_constraints() -> None:
    assert MIGRATION_URL is not None
    engine = create_engine(MIGRATION_URL, future=True)

    with Session(engine) as db:
        user_id = uuid4()
        email = f"lockout.{user_id.hex[:8]}@example.com"
        db.execute(
            text(
                """
                INSERT INTO users (id, email, email_normalized, password_hash, full_name)
                VALUES (:id, :email, :email, 'argon2id$mock', 'Lockout Synthetic')
                """
            ),
            {"id": user_id, "email": email},
        )
        db.commit()

        row = db.execute(
            text("SELECT failed_login_count, locked_until FROM users WHERE id = :id"),
            {"id": user_id},
        ).one()
        assert row.failed_login_count == 0
        assert row.locked_until is None

        lock_time = datetime.now(UTC) + timedelta(minutes=15)
        db.execute(
            text(
                """
                UPDATE users
                SET failed_login_count = 5, locked_until = :locked_until
                WHERE id = :id
                """
            ),
            {"id": user_id, "locked_until": lock_time},
        )
        db.commit()

        with pytest.raises(IntegrityError):
            db.execute(
                text("UPDATE users SET failed_login_count = -1 WHERE id = :id"),
                {"id": user_id},
            )
            db.commit()
        db.rollback()


def test_hamz_app_append_only_privileges_on_all_three_tables() -> None:
    assert MIGRATION_URL is not None
    assert APP_URL is not None and "hamz_app" in APP_URL

    admin_engine = create_engine(MIGRATION_URL, future=True)
    app_engine = create_engine(APP_URL, future=True)

    actor_id = uuid4()
    doc_id = uuid4()
    audit_id = uuid4()
    access_id = uuid4()
    consent_id = uuid4()

    with Session(admin_engine) as admin_db:
        email = f"priv.{actor_id.hex[:8]}@example.com"
        admin_db.execute(
            text(
                """
                INSERT INTO users (id, email, email_normalized, password_hash, full_name, status)
                VALUES (:id, :email, :email, 'argon2id$mock', 'Priv Test', 'ACTIVE')
                """
            ),
            {"id": actor_id, "email": email},
        )
        admin_db.commit()

    with Session(app_engine) as app_db:
        # App role can INSERT and SELECT on all three append-only tables
        app_db.execute(
            text(
                """
                INSERT INTO audit_logs (id, actor_user_id, action, resource_type, outcome)
                VALUES (:id, :actor, 'TEST_EVENT', 'SYSTEM', 'ALLOW')
                """
            ),
            {"id": audit_id, "actor": actor_id},
        )
        app_db.execute(
            text(
                """
                INSERT INTO document_access_logs (
                    id, document_id_snapshot, actor_user_id, action, outcome
                )
                VALUES (:id, :doc_id, :actor, 'PRESIGN_DOWNLOAD', 'ALLOW')
                """
            ),
            {"id": access_id, "doc_id": doc_id, "actor": actor_id},
        )
        app_db.execute(
            text(
                """
                INSERT INTO consent_records (
                    id, user_id, purpose, policy_version, consent_text_hash, granted
                )
                VALUES (:id, :actor, 'PRIVACY_COLLECTION', 'v1', 'hash', true)
                """
            ),
            {"id": consent_id, "actor": actor_id},
        )
        app_db.commit()

        # App role CANNOT UPDATE or DELETE on any of the three append-only tables
        for stmt in (
            f"UPDATE audit_logs SET outcome = 'DENY' WHERE id = '{audit_id}'",
            f"DELETE FROM audit_logs WHERE id = '{audit_id}'",
            f"UPDATE document_access_logs SET outcome = 'DENY' WHERE id = '{access_id}'",
            f"DELETE FROM document_access_logs WHERE id = '{access_id}'",
            f"UPDATE consent_records SET granted = false WHERE id = '{consent_id}'",
            f"DELETE FROM consent_records WHERE id = '{consent_id}'",
        ):
            with pytest.raises(ProgrammingError):
                app_db.execute(text(stmt))
                app_db.commit()
            app_db.rollback()
