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
