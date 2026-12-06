"""WP14D: fail-closed environment (SEC-41) and a rotatable encryption key ring (SEC-05).

Findings from the WP14C independent review (project-management/WP14C_INDEPENDENT_REVIEW.md).
"""

from __future__ import annotations

import os
import sys
import uuid
from pathlib import Path

import pytest
from cryptography.fernet import Fernet
from pydantic import ValidationError
from sqlalchemy import create_engine, delete, select
from sqlalchemy.orm import Session

from app.core.config import _LOCAL_DEV_DEFAULT_FERNET_KEY, Settings
from app.core.exceptions import AppError
from app.models.enums import DeliveryStatus
from app.models.operations import BackgroundJob
from app.security.encryption import KeyRingEncryptor, LocalFernetEncryptor
from app.services.notification_service import SEALED_CONTEXT_KEY

BACKEND_DIR = Path(__file__).resolve().parents[1]
KMS_ARN = "arn:aws:kms:ap-southeast-2:111122223333:key/1234abcd-12ab-34cd-56ef-1234567890ab"

requires_db = pytest.mark.skipif(
    not os.getenv("MIGRATION_DATABASE_URL"),
    reason="MIGRATION_DATABASE_URL not set (disposable *_test database required)",
)


def _prod(**overrides: object) -> Settings:
    values: dict[str, object] = {
        "environment": "production",
        "database_url": "postgresql+psycopg://app:strong-secret@db.internal:5432/hamz",
        "encryption_keys": Fernet.generate_key().decode(),
        "cookie_secure": True,
        "public_base_url": "https://portal.example.com.au",
        "allowed_origins": ["https://portal.example.com.au"],
        "email_provider_mode": "ses",
        "storage_backend": "s3",
        "s3_document_bucket": "hamz-prod-documents",
        "s3_kms_key_id": KMS_ARN,
        "scanner_mode": "guardduty_s3",
    }
    values.update(overrides)
    return Settings(_env_file=None, **values)  # type: ignore[arg-type, call-arg]


# --- SEC-41: fail closed -----------------------------------------------------------------
def test_runtime_image_defaults_to_production() -> None:
    dockerfile = (BACKEND_DIR / "Dockerfile").read_text()
    runtime_stage = dockerfile.split("AS runtime", 1)[1]
    assert "ENV ENVIRONMENT=production" in runtime_stage


def test_production_without_parameters_refuses_to_start(monkeypatch: pytest.MonkeyPatch) -> None:
    for name in list(os.environ):
        if name.upper() in {
            "PUBLIC_BASE_URL",
            "ALLOWED_ORIGINS",
            "LOCAL_ENCRYPTION_KEY",
            "ENCRYPTION_KEYS",
            "COOKIE_SECURE",
            "STORAGE_BACKEND",
            "S3_DOCUMENT_BUCKET",
            "S3_KMS_KEY_ID",
            "SCANNER_MODE",
            "EMAIL_PROVIDER_MODE",
        }:
            monkeypatch.delenv(name)
    monkeypatch.setenv("ENVIRONMENT", "production")
    with pytest.raises(ValidationError):
        Settings(_env_file=None)  # type: ignore[call-arg]


def test_complete_production_settings_are_a_deployed_environment() -> None:
    assert _prod().is_deployed_environment is True


def test_loopback_public_base_url_rejected_in_production() -> None:
    with pytest.raises(ValidationError, match="loopback"):
        _prod(public_base_url="https://localhost")


@pytest.mark.parametrize(
    "value",
    [
        "alias/hamz-prod",
        "1234abcd-12ab-34cd-56ef-1234567890ab",
        "arn:aws:kms:ap-southeast-2:111122223333:alias/x",
    ],
)
def test_kms_key_must_be_an_arn_in_production(value: str) -> None:
    with pytest.raises(ValidationError, match="KMS key ARN"):
        _prod(s3_kms_key_id=value)


def test_kms_alias_still_allowed_locally() -> None:
    assert Settings(_env_file=None, s3_kms_key_id="alias/local").s3_kms_key_id == "alias/local"  # type: ignore[call-arg]


# --- SEC-05: key ring --------------------------------------------------------------------
def test_invalid_key_fails_at_startup_without_echoing_it() -> None:
    bad = "not-a-fernet-key-but-secret-looking-value"
    with pytest.raises(ValidationError) as excinfo:
        Settings(_env_file=None, encryption_keys=f"{Fernet.generate_key().decode()},{bad}")  # type: ignore[call-arg]
    assert "#2" in str(excinfo.value)
    assert bad not in str(excinfo.value)


def test_duplicate_keys_rejected() -> None:
    key = Fernet.generate_key().decode()
    with pytest.raises(ValidationError, match="duplicate"):
        Settings(_env_file=None, encryption_keys=f"{key},{key}")  # type: ignore[call-arg]


def test_dev_default_key_rejected_anywhere_in_production_ring() -> None:
    ring = f"{Fernet.generate_key().decode()},{_LOCAL_DEV_DEFAULT_FERNET_KEY}"
    with pytest.raises(ValidationError, match="Default local encryption key"):
        _prod(encryption_keys=ring)


def test_legacy_single_key_still_supported_and_is_secret() -> None:
    key = Fernet.generate_key().decode()
    settings = _prod(encryption_keys=None, local_encryption_key=key)
    assert settings.fernet_keys() == [key]
    assert key not in repr(settings)


def test_key_ring_order_is_newest_first_and_secret() -> None:
    new, old = Fernet.generate_key().decode(), Fernet.generate_key().decode()
    settings = _prod(encryption_keys=f" {new} , {old} ")
    assert settings.fernet_keys() == [new, old]
    assert new not in repr(settings) and old not in repr(settings)


def test_rotation_round_trip() -> None:
    old, new = Fernet.generate_key().decode(), Fernet.generate_key().decode()
    legacy = KeyRingEncryptor(keys=[old]).encrypt("JBSWY3DPEHPK3PXP")

    ring = KeyRingEncryptor(keys=[new, old])
    assert ring.decrypt(legacy) == "JBSWY3DPEHPK3PXP"  # old data still readable
    assert ring.is_current(legacy) is False
    assert ring.is_current(ring.encrypt("x")) is True  # new data uses the newest key

    rotated = ring.rotate(legacy)
    assert ring.is_current(rotated) is True
    # After rotation the old key can be dropped.
    assert KeyRingEncryptor(keys=[new]).decrypt(rotated) == "JBSWY3DPEHPK3PXP"
    with pytest.raises(AppError):
        KeyRingEncryptor(keys=[new]).decrypt(legacy)


def test_rotate_fails_closed_on_unknown_ciphertext() -> None:
    foreign = KeyRingEncryptor(keys=[Fernet.generate_key().decode()]).encrypt("x")
    with pytest.raises(AppError):
        KeyRingEncryptor(keys=[Fernet.generate_key().decode()]).rotate(foreign)


def test_backwards_compatible_name() -> None:
    assert LocalFernetEncryptor is KeyRingEncryptor


# --- Rotation script against hamz_test ---------------------------------------------------
@requires_db
def test_rotation_script_reencrypts_sealed_jobs_and_is_idempotent() -> None:
    sys.path.insert(0, str(BACKEND_DIR / "scripts"))
    import rotate_encryption_keys as rotation  # noqa: PLC0415

    old, new = Fernet.generate_key().decode(), Fernet.generate_key().decode()
    sealed = KeyRingEncryptor(keys=[old]).encrypt('{"reset_url": "https://example.invalid/r?t=x"}')
    marker = f"wp14d-{uuid.uuid4()}"
    engine = create_engine(os.environ["MIGRATION_DATABASE_URL"], future=True)
    with Session(engine) as db:
        db.add(
            BackgroundJob(
                job_type="SEND_EMAIL",
                idempotency_key=marker,
                payload_json={"template": "x", SEALED_CONTEXT_KEY: sealed},
                status=DeliveryStatus.QUEUED,
            )
        )
        db.commit()
    try:
        ring = KeyRingEncryptor(keys=[new, old])
        with Session(engine) as db:
            dry = rotation.run(db, ring, dry_run=True)["background_jobs.sealed_context"]
        # Other tests may leave jobs sealed with other keys: those count as unreadable
        # for this ring and are left untouched. Only our row is asserted on.
        assert dry.rotated >= 1
        with Session(engine) as db:
            job = db.scalar(select(BackgroundJob).where(BackgroundJob.idempotency_key == marker))
            assert (
                job is not None and job.payload_json[SEALED_CONTEXT_KEY] == sealed
            )  # dry run changed nothing

        with Session(engine) as db:
            rotation.run(db, ring, dry_run=False)
        with Session(engine) as db:
            job = db.scalar(select(BackgroundJob).where(BackgroundJob.idempotency_key == marker))
            assert job is not None
            value = job.payload_json[SEALED_CONTEXT_KEY]
            assert value != sealed
            assert KeyRingEncryptor(keys=[new]).decrypt(value).startswith('{"reset_url"')
        with Session(engine) as db:
            rotation.run(db, ring, dry_run=False)  # idempotent: already-current rows skipped
        with Session(engine) as db:
            job = db.scalar(select(BackgroundJob).where(BackgroundJob.idempotency_key == marker))
            assert job is not None and job.payload_json[SEALED_CONTEXT_KEY] == value
    finally:
        with Session(engine) as db:
            db.execute(delete(BackgroundJob).where(BackgroundJob.idempotency_key == marker))
            db.commit()


# --- WP14E re-review conditions --------------------------------------------------------
def test_validation_errors_do_not_echo_setting_values() -> None:
    secret_db = "postgresql+psycopg://app:VERY-SECRET-PW@db.internal:5432/hamz"
    with pytest.raises(ValidationError) as excinfo:
        _prod(database_url=secret_db, public_base_url="http://portal.example.com.au")
    assert "VERY-SECRET-PW" not in str(excinfo.value)


@pytest.mark.parametrize(
    "wrapped",
    [f'"{_LOCAL_DEV_DEFAULT_FERNET_KEY}"', f" {_LOCAL_DEV_DEFAULT_FERNET_KEY}!"],
)
def test_obfuscated_dev_default_key_still_rejected(wrapped: str) -> None:
    with pytest.raises(ValidationError, match="Default local encryption key"):
        _prod(encryption_keys=f"{Fernet.generate_key().decode()},{wrapped}")


def test_duplicate_detection_uses_decoded_key_material() -> None:
    key = Fernet.generate_key().decode()
    with pytest.raises(ValidationError, match="duplicate"):
        Settings(_env_file=None, encryption_keys=f'{key},"{key}"')  # type: ignore[call-arg]


@pytest.mark.parametrize(
    "url",
    [
        "https://localhost.",
        "https://127.0.0.2",
        "https://127.1",
        "https://0.0.0.0",
        "https://[::ffff:127.0.0.1]",
        "https://app.localhost",
    ],
)
def test_loopback_variants_rejected_in_production(url: str) -> None:
    with pytest.raises(ValidationError):
        _prod(public_base_url=url, allowed_origins=["https://portal.example.com.au"])
    with pytest.raises(ValidationError):
        _prod(allowed_origins=[url])


@requires_db
def test_rotation_covers_mfa_secrets_across_batches(monkeypatch: pytest.MonkeyPatch) -> None:
    sys.path.insert(0, str(BACKEND_DIR / "scripts"))
    import rotate_encryption_keys as rotation  # noqa: PLC0415

    from app.models.enums import MfaType  # noqa: PLC0415
    from app.models.identity import User, UserMfaMethod  # noqa: PLC0415

    monkeypatch.setattr(rotation, "BATCH", 1)  # force several batches
    old, new = Fernet.generate_key().decode(), Fernet.generate_key().decode()
    engine = create_engine(os.environ["MIGRATION_DATABASE_URL"], future=True)
    uid = uuid.uuid4()
    email = f"wp14e.{uid.hex[:8]}@example.com"
    with Session(engine) as db:
        db.add(
            User(
                id=uid,
                email=email,
                email_normalized=email,
                password_hash="x",
                full_name="Synthetic Rotation User",
            )
        )
        db.flush()
        for _ in range(3):
            db.add(
                UserMfaMethod(
                    user_id=uid,
                    method_type=MfaType.TOTP,
                    secret_ciphertext=KeyRingEncryptor(keys=[old]).encrypt("JBSWY3DPEHPK3PXP"),
                )
            )
        db.commit()
    try:
        ring = KeyRingEncryptor(keys=[new, old])
        with Session(engine) as db:
            rotation.run(db, ring, dry_run=False)
        with Session(engine) as db:
            values = db.scalars(
                select(UserMfaMethod.secret_ciphertext).where(UserMfaMethod.user_id == uid)
            ).all()
        assert len(values) == 3
        assert all(KeyRingEncryptor(keys=[new]).decrypt(v) == "JBSWY3DPEHPK3PXP" for v in values)
    finally:
        with Session(engine) as db:
            db.execute(delete(User).where(User.id == uid))
            db.commit()


@requires_db
def test_rotation_waits_for_locked_rows_instead_of_skipping_them() -> None:
    """WP14E C1: a row held by the worker must be rotated once released, never skipped."""
    import threading  # noqa: PLC0415

    sys.path.insert(0, str(BACKEND_DIR / "scripts"))
    import rotate_encryption_keys as rotation  # noqa: PLC0415

    old, new = Fernet.generate_key().decode(), Fernet.generate_key().decode()
    sealed = KeyRingEncryptor(keys=[old]).encrypt('{"reset_url": "https://example.invalid/r"}')
    marker = f"wp14e-lock-{uuid.uuid4()}"
    engine = create_engine(os.environ["MIGRATION_DATABASE_URL"], future=True)
    with Session(engine) as db:
        db.add(
            BackgroundJob(
                job_type="SEND_EMAIL",
                idempotency_key=marker,
                payload_json={"template": "x", SEALED_CONTEXT_KEY: sealed},
                status=DeliveryStatus.SENDING,
            )
        )
        db.commit()
    holder = Session(engine)
    try:
        holder.scalar(
            select(BackgroundJob).where(BackgroundJob.idempotency_key == marker).with_for_update()
        )
        ring = KeyRingEncryptor(keys=[new, old])
        results: dict[str, object] = {}

        def _run() -> None:
            with Session(engine) as db:
                results.update(rotation.run(db, ring, dry_run=False))

        worker = threading.Thread(target=_run)
        worker.start()
        worker.join(timeout=1.5)
        assert worker.is_alive(), "rotation must wait for the locked row, not skip it"
        holder.rollback()  # release the lock
        worker.join(timeout=30)
        assert not worker.is_alive()
        with Session(engine) as db:
            job = db.scalar(select(BackgroundJob).where(BackgroundJob.idempotency_key == marker))
            assert job is not None
            assert ring.is_current(job.payload_json[SEALED_CONTEXT_KEY])
    finally:
        holder.rollback()
        holder.close()
        with Session(engine) as db:
            db.execute(delete(BackgroundJob).where(BackgroundJob.idempotency_key == marker))
            db.commit()


# --- Email sender is configurable (domain moves) -----------------------------------------
def test_email_sender_is_configurable_and_validated() -> None:
    s = Settings(_env_file=None, email_sender="HAMZ Migration <no-reply@hamz.example.org>")  # type: ignore[call-arg]
    assert s.email_sender.endswith("@hamz.example.org>")
    assert Settings(_env_file=None).email_sender.endswith("@hamzmigration.com>")  # type: ignore[call-arg]
    for bad in ["not-an-address", "a@b", "X <a@b.com>\r\nBcc: c@d.com"]:
        with pytest.raises(ValidationError):
            Settings(_env_file=None, email_sender=bad)  # type: ignore[call-arg]
