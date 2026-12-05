import os
from datetime import UTC, datetime, timedelta
from pathlib import Path
from uuid import uuid4

import pytest
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.exc import IntegrityError, ProgrammingError
from sqlalchemy.orm import Session

from alembic import command
from app.main import create_app

MIGRATION_URL = os.getenv("MIGRATION_DATABASE_URL")
APP_URL = os.getenv("DATABASE_URL")

pytestmark = pytest.mark.skipif(
    not MIGRATION_URL,
    reason="MIGRATION_DATABASE_URL not configured; skipping live PostgreSQL migration tests.",
)


def _alembic_config() -> Config:
    backend_dir = Path(__file__).resolve().parents[1]
    cfg = Config(str(backend_dir / "alembic.ini"))
    cfg.set_main_option("script_location", str(backend_dir / "alembic"))
    return cfg


def test_alembic_upgrade_downgrade_cycle() -> None:
    cfg = _alembic_config()
    command.upgrade(cfg, "head")
    command.downgrade(cfg, "base")
    command.upgrade(cfg, "head")


def test_hm004_constraints_and_roles() -> None:
    assert MIGRATION_URL is not None
    engine = create_engine(MIGRATION_URL, future=True)

    with Session(engine) as db:
        consultant_id = uuid4()
        db.execute(
            text(
                """
                INSERT INTO users (id, email, email_normalized, password_hash, full_name, status)
                VALUES (
                    :id,
                    'consultant.test@example.invalid',
                    'consultant.test@example.invalid',
                    'argon2id$mock',
                    'Synthetic Consultant',
                    'ACTIVE'
                )
                """
            ),
            {"id": consultant_id},
        )
        ctype_id = db.execute(
            text("SELECT id FROM consultation_types WHERE code = 'INITIAL_30'")
        ).scalar_one()

        t0 = datetime(2026, 12, 10, 9, 0, tzinfo=UTC)
        db.execute(
            text(
                """
                INSERT INTO appointments (
                    id, consultant_user_id, consultation_type_id, status,
                    starts_at, ends_at, buffer_before_minutes, buffer_after_minutes,
                    applicant_timezone
                )
                VALUES (
                    :id, :cid, :ctype, 'CONFIRMED',
                    :s, :e, 0, 15, 'Asia/Karachi'
                )
                """
            ),
            {
                "id": uuid4(),
                "cid": consultant_id,
                "ctype": ctype_id,
                "s": t0,
                "e": t0 + timedelta(minutes=30),
            },
        )
        db.commit()

        # Overlapping inside the 15-minute post-buffer must fail the GiST exclusion constraint
        with pytest.raises(IntegrityError):
            db.execute(
                text(
                    """
                    INSERT INTO appointments (
                        id, consultant_user_id, consultation_type_id, status,
                        starts_at, ends_at, buffer_before_minutes, buffer_after_minutes,
                        applicant_timezone
                    )
                    VALUES (
                        :id, :cid, :ctype, 'PENDING',
                        :s, :e, 0, 0, 'Asia/Karachi'
                    )
                    """
                ),
                {
                    "id": uuid4(),
                    "cid": consultant_id,
                    "ctype": ctype_id,
                    "s": t0 + timedelta(minutes=35),
                    "e": t0 + timedelta(minutes=65),
                },
            )
            db.commit()
        db.rollback()

        # Null-subject consent must fail ck_consent_records_subject_present
        with pytest.raises(IntegrityError):
            db.execute(
                text(
                    """
                    INSERT INTO consent_records (
                        purpose, policy_version, consent_text_hash, granted
                    )
                    VALUES ('PRIVACY_COLLECTION', 'v1', 'hash', true)
                    """
                )
            )
            db.commit()
        db.rollback()

        # Single primary write calendar per consultant partial unique index
        db.execute(
            text(
                """
                INSERT INTO external_calendar_connections (
                    consultant_user_id, provider, external_account_id, external_calendar_id,
                    is_conflict_source, is_write_target, access_token_ciphertext,
                    refresh_token_ciphertext, kms_key_id, token_expires_at
                )
                VALUES (
                    :cid, 'GOOGLE_CALENDAR', 'acct-1', 'primary',
                    true, true, 'enc', 'enc', 'local-mock', :exp
                )
                """
            ),
            {"cid": consultant_id, "exp": t0 + timedelta(hours=1)},
        )
        db.commit()

        with pytest.raises(IntegrityError):
            db.execute(
                text(
                    """
                    INSERT INTO external_calendar_connections (
                        consultant_user_id, provider, external_account_id, external_calendar_id,
                        is_conflict_source, is_write_target, access_token_ciphertext,
                        refresh_token_ciphertext, kms_key_id, token_expires_at
                    )
                    VALUES (
                        :cid, 'GOOGLE_CALENDAR', 'acct-2', 'secondary',
                        true, true, 'enc', 'enc', 'local-mock', :exp
                    )
                    """
                ),
                {"cid": consultant_id, "exp": t0 + timedelta(hours=1)},
            )
            db.commit()
        db.rollback()

    # Verify least-privilege app_user cannot UPDATE or DELETE audit_logs
    if APP_URL and "hamz_app" in APP_URL:
        app_engine = create_engine(APP_URL, future=True)
        with Session(app_engine) as app_db:
            with pytest.raises(ProgrammingError):
                app_db.execute(text("DELETE FROM audit_logs"))
                app_db.commit()
            app_db.rollback()


def test_public_endpoints_with_postgres() -> None:
    app = create_app()
    client = TestClient(app)

    ready = client.get("/api/v1/ready")
    assert ready.status_code == 200
    assert ready.json() == {"status": "ready", "database": "ok"}

    ctypes = client.get("/api/v1/public/consultation-types")
    assert ctypes.status_code == 200
    codes = {row["code"] for row in ctypes.json()}
    assert {"INITIAL_30", "STRATEGY_60"}.issubset(codes)

    enquiry = client.post(
        "/api/v1/public/enquiries",
        json={
            "full_name": "Synthetic Applicant",
            "email": "Synthetic.Applicant@Example.com",
            "phone": "+61 400 000 000",
            "preferred_contact_method": "EMAIL",
            "category": "482 Skills in Demand",
            "message": "Synthetic local integration test enquiry message.",
            "source_page": "/contact",
            "consent_accepted": True,
        },
    )
    assert enquiry.status_code == 201
    assert enquiry.json()["status"] == "NEW"


def test_latest_migration_rolls_back_one_step_and_reapplies() -> None:
    """Phase 7 rollback drill (HM-019): undo exactly the newest revision, then re-apply."""
    cfg = _alembic_config()
    command.upgrade(cfg, "head")
    command.downgrade(cfg, "-1")
    command.upgrade(cfg, "head")


def test_rate_limit_events_is_insert_delete_only_for_app_role() -> None:
    """HM-031: the runtime role may count, insert and prune rows but never rewrite them."""
    assert APP_URL is not None
    engine = create_engine(APP_URL, future=True)
    with engine.connect() as conn:
        conn.execute(
            text("INSERT INTO rate_limit_events (bucket, key_hash) VALUES ('test:bucket', :h)"),
            {"h": "0" * 64},
        )
        with pytest.raises(ProgrammingError):
            conn.execute(text("UPDATE rate_limit_events SET bucket = 'x'"))
        conn.rollback()
