"""WP14B: Pre-cloud security remediation regression tests.

Covers:
- SEC-01 / DEF-WP14A-04: bearer secrets never persisted in plaintext in background jobs.
- SEC-02 / DEF-WP14A-01: public link base URL, HTTPS enforcement, frontend route parity.
- SEC-20 / DEF-WP14A-08: API docs disabled outside local/test.
- Production settings guards (email provider mode, https origin).
- Migration 0010 data scrub of legacy plaintext payloads.
"""

import importlib.util
import json
import os
from pathlib import Path
from types import SimpleNamespace
from uuid import UUID, uuid4

import pytest
from cryptography.fernet import Fernet
from fastapi.testclient import TestClient
from pydantic import ValidationError
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

import app.communications.templates as templates_module
import app.main as main_module
from app.communications.base import EmailDeliveryResult, EmailMessage
from app.communications.templates import EmailTemplateEngine, validate_email_url
from app.core.config import Settings
from app.core.exceptions import AppError
from app.core.urls import PUBLIC_ROUTES, build_public_url
from app.jobs.worker import BackgroundJobRunner
from app.models.enums import DeliveryStatus, UserStatus
from app.models.identity import Role, User, UserRole
from app.models.operations import BackgroundJob
from app.security.auth_tokens import AuthTokenService
from app.security.encryption import LocalFernetEncryptor
from app.security.passwords import hash_password
from app.services.notification_service import (
    SEALED_CONTEXT_KEY,
    SENSITIVE_TEMPLATE_KEYS,
    NotificationService,
)

REPO_ROOT = Path(__file__).resolve().parents[2]
FRONTEND_APP_DIR = REPO_ROOT / "frontend" / "app"
DB_URL = os.getenv("MIGRATION_DATABASE_URL") or os.environ["DATABASE_URL"]
requires_db = pytest.mark.skipif(
    not os.getenv("MIGRATION_DATABASE_URL"),
    reason="MIGRATION_DATABASE_URL not set (disposable *_test database required)",
)


def _production_settings(**overrides: object) -> Settings:
    values: dict[str, object] = {
        "environment": "production",
        "database_url": "postgresql+psycopg://app:strong-secret@db.internal:5432/hamz",
        "local_encryption_key": Fernet.generate_key().decode(),
        "cookie_secure": True,
        "public_base_url": "https://portal.example.com.au",
        "allowed_origins": ["https://portal.example.com.au"],
        "email_provider_mode": "ses",
        # ODR-008 lean AWS requirements
        "storage_backend": "s3",
        "s3_document_bucket": "hamz-prod-documents",
        "s3_kms_key_id": (
            "arn:aws:kms:ap-southeast-2:111122223333:key/1234abcd-12ab-34cd-56ef-1234567890ab"
        ),
        "scanner_mode": "guardduty_s3",
    }
    values.update(overrides)
    return Settings(**values)  # type: ignore[arg-type]


# ===========================================================================
# SEC-02: Public base URL, HTTPS enforcement & route parity
# ===========================================================================
def test_public_base_url_validation_rejects_paths_and_bad_schemes() -> None:
    assert Settings(public_base_url="https://example.com/").public_base_url == (
        "https://example.com"
    )
    for bad in ["ftp://example.com", "example.com", "https://example.com/app", "https://x.com?a=1"]:
        with pytest.raises(ValidationError):
            Settings(public_base_url=bad)


def test_production_settings_require_https_ses_and_no_docs() -> None:
    settings = _production_settings()
    assert settings.is_deployed_environment is True
    assert settings.effective_api_docs_enabled is False

    with pytest.raises(ValidationError, match="https"):
        _production_settings(public_base_url="http://portal.example.com.au")
    with pytest.raises(ValidationError, match="email_provider_mode"):
        _production_settings(email_provider_mode="local")
    with pytest.raises(ValidationError, match="API docs"):
        _production_settings(api_docs_enabled=True)


def test_local_settings_enable_docs_by_default() -> None:
    assert Settings().effective_api_docs_enabled is True


def _frontend_route_exists(route_path: str) -> bool:
    """Resolve an App Router path, ignoring route groups such as `(public)`."""
    target = [seg for seg in route_path.strip("/").split("/") if seg]
    for page in FRONTEND_APP_DIR.rglob("page.tsx"):
        rel = page.relative_to(FRONTEND_APP_DIR).parent.parts
        segments = [p for p in rel if not (p.startswith("(") and p.endswith(")"))]
        if segments == target:
            return True
    return False


@pytest.mark.skipif(not FRONTEND_APP_DIR.exists(), reason="frontend/app not present")
def test_public_routes_exist_in_frontend() -> None:
    missing = [path for path in PUBLIC_ROUTES.values() if not _frontend_route_exists(path)]
    assert not missing, f"Email link routes missing from frontend/app: {missing}"


def test_build_public_url_uses_configured_origin_and_encodes_query() -> None:
    url = build_public_url("reset_password", {"token": "a b&c"})
    assert url == "http://localhost:3000/reset-password?token=a+b%26c"
    assert build_public_url("verify_email").endswith("/verify-email")
    with pytest.raises(KeyError):
        build_public_url("does_not_exist")


def test_template_defaults_never_use_hardcoded_localhost_paths() -> None:
    source = Path(templates_module.__file__).read_text(encoding="utf-8")
    assert "localhost:3000" not in source
    _, text_body, _ = EmailTemplateEngine.render("DOCUMENT_REQUESTED", {})
    assert "/portal" in text_body and "/portal/documents" not in text_body


def test_validate_email_url_requires_https_in_deployed_environments(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    assert validate_email_url("http://localhost:3000/portal") == "http://localhost:3000/portal"
    monkeypatch.setattr(
        templates_module, "get_settings", lambda: SimpleNamespace(is_deployed_environment=True)
    )
    with pytest.raises(AppError) as exc:
        validate_email_url("http://portal.example.com/portal", "portal_url")
    assert exc.value.code == "INVALID_URL_SCHEME"
    assert validate_email_url("https://portal.example.com/portal") == (
        "https://portal.example.com/portal"
    )


# ===========================================================================
# SEC-20: API documentation exposure
# ===========================================================================
def test_api_docs_disabled_when_settings_disable_them(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(main_module, "get_settings", lambda: Settings(api_docs_enabled=False))
    client = TestClient(main_module.create_app())
    assert client.get("/api/docs").status_code == 404
    assert client.get("/api/openapi.json").status_code == 404


def test_api_docs_enabled_locally(client: TestClient) -> None:
    assert client.get("/api/openapi.json").status_code == 200


# ===========================================================================
# SEC-01: Sealed template context (unit level, no database)
# ===========================================================================
def test_seal_unseal_and_scrub_roundtrip() -> None:
    service = NotificationService(db=None, encryptor=LocalFernetEncryptor())  # type: ignore[arg-type]
    secret_link = "https://portal.example.com/reset-password?token=SUPER-SECRET-TOKEN"
    context = {"applicant_name": "Jane", "reset_url": secret_link, "join_url": None}

    public, sealed = service.seal_template_context(context)
    assert public == {"applicant_name": "Jane"}
    assert sealed is not None and "SUPER-SECRET-TOKEN" not in sealed

    payload = {"template_context": public, SEALED_CONTEXT_KEY: sealed}
    assert service.unseal_template_context(payload)["reset_url"] == secret_link

    job = BackgroundJob(
        job_type="EMAIL_NOTIFICATION",
        payload_json={
            **payload,
            "context": {"reset_url": secret_link},
            "template_context": {"applicant_name": "Jane", "verification_url": secret_link},
        },
    )
    NotificationService.scrub_job_payload(job)
    dumped = json.dumps(job.payload_json)
    assert "SUPER-SECRET-TOKEN" not in dumped
    assert SEALED_CONTEXT_KEY not in job.payload_json
    assert "context" not in job.payload_json
    assert job.payload_json["template_context"] == {"applicant_name": "Jane"}


def test_context_without_secrets_is_not_sealed() -> None:
    service = NotificationService(db=None, encryptor=LocalFernetEncryptor())  # type: ignore[arg-type]
    public, sealed = service.seal_template_context({"applicant_name": "Jane"})
    assert sealed is None and public == {"applicant_name": "Jane"}
    assert {"verification_url", "reset_url", "join_url"} <= SENSITIVE_TEMPLATE_KEYS


# ===========================================================================
# SEC-01: End-to-end against the disposable test database
# ===========================================================================
class _CapturingProvider:
    def __init__(self, succeed: bool = True) -> None:
        self.messages: list[EmailMessage] = []
        self._succeed = succeed

    def send_email(self, message: EmailMessage) -> EmailDeliveryResult:
        self.messages.append(message)
        if self._succeed:
            return EmailDeliveryResult(success=True, provider_message_id=f"test-{uuid4().hex}")
        return EmailDeliveryResult(success=False, error_message="simulated outage")

    def health_check(self) -> bool:
        return True


def _create_applicant_user(db: Session) -> tuple[UUID, str]:
    email = f"wp14b.{uuid4().hex[:10]}@example.com"
    user = User(
        email=email,
        email_normalized=email.lower(),
        password_hash=hash_password("Valid!Passw0rd#2026"),
        full_name="WP14B Applicant",
        status=UserStatus.PENDING_VERIFICATION,
    )
    db.add(user)
    db.flush()
    role = db.scalar(select(Role).where(Role.code == "applicant"))
    assert role is not None
    db.add(UserRole(user_id=user.id, role_id=role.id))
    db.commit()
    return user.id, email


def _jobs_for(db: Session, email: str) -> list[BackgroundJob]:
    jobs = db.scalars(select(BackgroundJob)).all()
    return [j for j in jobs if (j.payload_json or {}).get("recipient_email") == email.lower()]


def _drain_other_jobs(db: Session) -> None:
    runner = BackgroundJobRunner(db=db, email_provider=_CapturingProvider())
    for _ in range(20):
        if runner.process_batch(max_jobs=50) == 0:
            break


@requires_db
def test_verification_token_never_stored_in_plaintext_and_link_is_correct() -> None:
    engine = create_engine(DB_URL, future=True)
    with Session(engine) as db:
        _drain_other_jobs(db)
        user_id, email = _create_applicant_user(db)
        raw_token = AuthTokenService(db).issue_verification_token(user_id=user_id, email=email)

        jobs = _jobs_for(db, email)
        assert len(jobs) == 1
        job = jobs[0]
        assert raw_token not in json.dumps(job.payload_json)
        assert SEALED_CONTEXT_KEY in job.payload_json
        assert "context" not in job.payload_json

        provider = _CapturingProvider()
        BackgroundJobRunner(db=db, email_provider=provider).process_batch(max_jobs=50)
        sent = [m for m in provider.messages if m.recipient == email.lower()]
        assert len(sent) == 1
        expected_link = f"http://localhost:3000/verify-email?token={raw_token}"
        assert expected_link in sent[0].body_text

        db.refresh(job)
        assert job.status == DeliveryStatus.SENT
        assert raw_token not in json.dumps(job.payload_json)
        assert SEALED_CONTEXT_KEY not in job.payload_json


@requires_db
def test_reset_token_scrubbed_after_dead_letter() -> None:
    engine = create_engine(DB_URL, future=True)
    with Session(engine) as db:
        _drain_other_jobs(db)
        user_id, email = _create_applicant_user(db)
        raw_token = AuthTokenService(db).issue_password_reset_token(email=email)
        assert raw_token is not None

        job = _jobs_for(db, email)[0]
        failing = BackgroundJobRunner(
            db=db, email_provider=_CapturingProvider(succeed=False), max_attempts=1
        )
        failing.process_batch(max_jobs=50)

        db.refresh(job)
        assert job.status == DeliveryStatus.DEAD_LETTER
        dumped = json.dumps(job.payload_json)
        assert raw_token not in dumped
        assert SEALED_CONTEXT_KEY not in job.payload_json


def _load_migration_0010():
    path = (
        Path(__file__).resolve().parents[1]
        / "alembic"
        / "versions"
        / "0010_scrub_job_payload_secrets.py"
    )
    spec = importlib.util.spec_from_file_location("migration_0010", path)
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


@requires_db
def test_migration_0010_scrubs_legacy_plaintext_payloads() -> None:
    migration = _load_migration_0010()
    engine = create_engine(DB_URL, future=True)
    secret = "https://x.example/verify-email?token=LEGACY-SECRET"
    with Session(engine) as db:
        legacy_sent = BackgroundJob(
            job_type="EMAIL_NOTIFICATION",
            payload_json={
                "recipient_email": "legacy.sent@example.com",
                "recipient": "legacy.sent@example.com",
                "template_code": "AUTH_VERIFICATION",
                "template_context": {"applicant_name": "L", "verification_url": secret},
                "context": {"applicant_name": "L", "verification_url": secret},
            },
            status=DeliveryStatus.SENT,
            attempts=1,
        )
        legacy_queued = BackgroundJob(
            job_type="EMAIL_NOTIFICATION",
            payload_json={
                "recipient_email": "legacy.queued@example.com",
                "template_code": "AUTH_VERIFICATION",
                "template_context": {"applicant_name": "Q", "verification_url": secret},
                "context": {"applicant_name": "Q", "verification_url": secret},
            },
            status=DeliveryStatus.CANCELLED,
            attempts=0,
        )
        db.add_all([legacy_sent, legacy_queued])
        db.commit()

        conn = db.connection()
        conn.exec_driver_sql(migration.STRIP_DUPLICATE_KEYS_SQL)
        conn.exec_driver_sql(migration.SCRUB_TERMINAL_JOB_SECRETS_SQL)
        db.commit()

        for job in (legacy_sent, legacy_queued):
            db.refresh(job)
            dumped = json.dumps(job.payload_json)
            assert "LEGACY-SECRET" not in dumped
            assert "context" not in job.payload_json
            assert "recipient" not in job.payload_json
            assert job.payload_json["template_context"]["applicant_name"] in {"L", "Q"}

        db.delete(legacy_sent)
        db.delete(legacy_queued)
        db.commit()
