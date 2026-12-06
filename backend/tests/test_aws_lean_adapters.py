"""ODR-008 lean AWS adapters: S3 storage, GuardDuty async malware verdicts, settings.

Everything here is offline. S3 is emulated with moto; no AWS account is contacted.
Database lifecycle tests use the disposable ``hamz_test`` database.
"""

import os
from datetime import UTC, datetime, timedelta
from pathlib import Path
from uuid import uuid4

import boto3
import pytest
from moto import mock_aws
from pydantic import ValidationError
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.exceptions import AppError
from app.models.documents import Document, DocumentVersion
from app.models.enums import DocCategory, DocRequestStatus, DocScanStatus, DocStatus, UserStatus
from app.models.identity import Role, SessionRecord, User, UserRole
from app.models.intake import Applicant
from app.models.operations import AuditLog
from app.repositories.document_repo import DocumentRepository
from app.scanner.base import ScanOutcome
from app.scanner.guardduty import (
    GUARDDUTY_TAG,
    GuardDutyS3Scanner,
    GuardDutyVerdictReader,
    Verdict,
    VerdictResult,
)
from app.security.passwords import hash_password
from app.security.rbac import AuthenticatedPrincipal
from app.security.sessions import SessionService
from app.services.document_service import DocumentService
from app.storage.local import LocalFilesystemStorageProvider
from app.storage.s3 import S3StorageProvider

MIGRATION_URL = os.getenv("MIGRATION_DATABASE_URL")
REGION = "ap-southeast-2"
BUCKET = "hamz-synthetic-test-documents"
PDF = b"%PDF-1.4\n1 0 obj\n<<\n/Type /Catalog\n>>\nendobj\ntrailer\n<<\n>>\n%%EOF"
PNG = (
    b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"
    b"\x00\x00\x00\x01\x00\x00\x00\x01\x08\x06\x00\x00\x00\x1f\x15c4"
)


# ===========================================================================
# S3 storage provider (moto)
# ===========================================================================
@pytest.fixture
def s3_env(monkeypatch: pytest.MonkeyPatch):  # type: ignore[no-untyped-def]
    for var in ("AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY", "AWS_SESSION_TOKEN"):
        monkeypatch.setenv(var, "testing")
    monkeypatch.delenv("AWS_PROFILE", raising=False)
    with mock_aws():
        client = boto3.client("s3", region_name=REGION)
        client.create_bucket(
            Bucket=BUCKET, CreateBucketConfiguration={"LocationConstraint": REGION}
        )
        kms = boto3.client("kms", region_name=REGION)
        key_id = kms.create_key(Description="synthetic test key")["KeyMetadata"]["KeyId"]
        yield client, S3StorageProvider(bucket=BUCKET, client=client, kms_key_id=key_id), key_id


def test_s3_provider_contract(s3_env) -> None:  # type: ignore[no-untyped-def]
    client, storage, key_id = s3_env
    key = "quarantine/" + "a" * 32
    assert storage.save(key, PDF, "application/pdf") == len(PDF)
    assert storage.exists(key)
    assert storage.get_file_size(key) == len(PDF)
    assert storage.get(key).read() == PDF

    head = client.head_object(Bucket=BUCKET, Key=key)
    assert head["ServerSideEncryption"] == "aws:kms"
    assert key_id in head["SSEKMSKeyId"]

    client.put_object_tagging(
        Bucket=BUCKET, Key=key, Tagging={"TagSet": [{"Key": GUARDDUTY_TAG, "Value": "X"}]}
    )
    assert storage.get_tags(key) == {GUARDDUTY_TAG: "X"}

    clean = "clean/" + "a" * 32
    assert storage.move(key, clean) is True
    assert not storage.exists(key)
    assert storage.get(clean).read() == PDF
    assert client.head_object(Bucket=BUCKET, Key=clean)["ServerSideEncryption"] == "aws:kms"
    assert storage.move(key, clean) is False  # source gone

    assert storage.delete(clean) is True
    assert storage.delete(clean) is False
    with pytest.raises(FileNotFoundError):
        storage.get(clean)
    with pytest.raises(FileNotFoundError):
        storage.get_file_size(clean)


@pytest.mark.parametrize(
    "bad",
    ["../etc/passwd", "clean/../quarantine/" + "a" * 32, "vault/" + "a" * 32, "clean/short", ""],
)
def test_s3_provider_rejects_unexpected_keys(s3_env, bad: str) -> None:  # type: ignore[no-untyped-def]
    _client, storage, _key = s3_env
    with pytest.raises(AppError) as exc:
        storage.save(bad, b"x", "text/plain")
    assert exc.value.code == "INVALID_STORAGE_KEY"


def test_s3_provider_requires_bucket() -> None:
    with pytest.raises(AppError):
        S3StorageProvider(bucket="", client=object())


# ===========================================================================
# GuardDuty verdict reader and scanner
# ===========================================================================
class _Tags:
    def __init__(self, tags: dict[str, str]) -> None:
        self.tags = tags

    def get_tags(self, key: str) -> dict[str, str]:
        return self.tags


@pytest.mark.parametrize(
    ("tags", "verdict"),
    [
        ({}, Verdict.PENDING),
        ({GUARDDUTY_TAG: "NO_THREATS_FOUND"}, Verdict.CLEAN),
        ({GUARDDUTY_TAG: "THREATS_FOUND"}, Verdict.INFECTED),
        ({GUARDDUTY_TAG: "UNSUPPORTED"}, Verdict.FAILED),
        ({GUARDDUTY_TAG: "ACCESS_DENIED"}, Verdict.FAILED),
        ({GUARDDUTY_TAG: "FAILED"}, Verdict.FAILED),
        ({GUARDDUTY_TAG: "SOMETHING_NEW"}, Verdict.FAILED),  # fail closed
        ({"other": "NO_THREATS_FOUND"}, Verdict.PENDING),
    ],
)
def test_guardduty_reader_maps_tags(tags: dict[str, str], verdict: Verdict) -> None:
    assert GuardDutyVerdictReader(_Tags(tags)).read("quarantine/x").verdict == verdict


def test_guardduty_scanner_pending_only_after_local_checks() -> None:
    import io

    scanner = GuardDutyS3Scanner(max_size_bytes=10_000)
    ok = scanner.scan_stream(io.BytesIO(PDF), "passport.pdf", "application/pdf")
    assert ok.outcome == ScanOutcome.PENDING
    assert ok.is_clean is False  # never treated as clean before the verdict
    assert ok.result_code == "PENDING_GUARDDUTY"

    bad = scanner.scan_stream(io.BytesIO(b"NOT A PDF AT ALL"), "x.pdf", "application/pdf")
    assert bad.outcome == ScanOutcome.REJECTED


# ===========================================================================
# Settings (ODR-008)
# ===========================================================================
def _prod(**overrides: object) -> Settings:
    from cryptography.fernet import Fernet

    values: dict[str, object] = {
        "environment": "production",
        "database_url": "postgresql+psycopg://app:strong-secret@db.internal:5432/hamz",
        "local_encryption_key": Fernet.generate_key().decode(),
        "cookie_secure": True,
        "public_base_url": "https://portal.example.com.au",
        "allowed_origins": ["https://portal.example.com.au"],
        "email_provider_mode": "ses",
        "storage_backend": "s3",
        "s3_document_bucket": "hamz-prod-documents",
        "s3_kms_key_id": (
            "arn:aws:kms:ap-southeast-2:111122223333:key/1234abcd-12ab-34cd-56ef-1234567890ab"
        ),
        "scanner_mode": "guardduty_s3",
    }
    values.update(overrides)
    return Settings(**values)  # type: ignore[arg-type]


def test_production_settings_require_lean_aws_adapters() -> None:
    assert _prod().storage_backend == "s3"
    cases = [
        ({"storage_backend": "local"}, "storage_backend"),
        ({"s3_document_bucket": None}, "storage_backend"),
        ({"s3_kms_key_id": None}, "s3_kms_key_id"),
        ({"s3_endpoint_url": "http://minio:9000"}, "s3_endpoint_url"),
        ({"scanner_mode": "local_signature"}, "scanner_mode"),
        ({"scanner_mode": "clamav_with_fallback"}, "scanner_mode"),
        ({"aws_region": "us-east-1"}, "aws_region"),
    ]
    for override, match in cases:
        with pytest.raises(ValidationError, match=match):
            _prod(**override)


def test_local_settings_default_to_local_adapters() -> None:
    s = Settings()
    assert s.storage_backend == "local"
    assert s.scanner_mode != "guardduty_s3"


# ===========================================================================
# Asynchronous verdict lifecycle (hamz_test)
# ===========================================================================
class _FakeReader:
    """Stands in for GuardDuty: verdicts keyed by quarantine object key."""

    def __init__(self) -> None:
        self.verdicts: dict[str, VerdictResult] = {}

    def set(self, key: str, verdict: Verdict, raw: str) -> None:
        self.verdicts[f"quarantine/{key}"] = VerdictResult(verdict, raw)

    def read(self, key: str) -> VerdictResult:
        return self.verdicts.get(key, VerdictResult(Verdict.PENDING, None))


def _principal(db: Session, applicant_id) -> AuthenticatedPrincipal:  # type: ignore[no-untyped-def]
    email = f"aws.lean.{uuid4().hex[:10]}@example.com"
    user = User(
        email=email,
        email_normalized=email,
        password_hash=hash_password("Valid!Passw0rd#2026"),
        full_name="Synthetic Applicant",
        status=UserStatus.ACTIVE,
    )
    db.add(user)
    db.flush()
    role = db.scalar(select(Role).where(Role.code == "applicant"))
    assert role is not None
    db.add(UserRole(user_id=user.id, role_id=role.id))
    applicant = db.get(Applicant, applicant_id)
    assert applicant is not None
    applicant.user_id = user.id
    issued = SessionService(db).create_session(
        user_id=user.id, ip_hash="test-ip", user_agent_hash="test-ua"
    )
    issued.record.mfa_verified = True
    db.commit()
    sess = db.scalar(select(SessionRecord).where(SessionRecord.user_id == user.id))
    assert sess is not None
    return AuthenticatedPrincipal(
        user=user,
        session=sess,
        roles=frozenset({"applicant"}),
        permissions=frozenset({"document:upload", "document:read", "document:download"}),
        applicant_id=applicant_id,
        correlation_id=uuid4(),
        ip_hash="test-ip",
    )


@pytest.fixture
def lifecycle(tmp_path: Path):  # type: ignore[no-untyped-def]
    if not MIGRATION_URL:
        pytest.skip("MIGRATION_DATABASE_URL not set")
    engine = create_engine(MIGRATION_URL, future=True)
    with Session(engine) as db:
        applicant = Applicant(
            full_name="Synthetic Lean Applicant",
            email_normalized=f"aws.lean.app.{uuid4().hex[:10]}@example.com",
        )
        db.add(applicant)
        db.commit()
        principal = _principal(db, applicant.id)
        storage = LocalFilesystemStorageProvider(str(tmp_path))
        svc = DocumentService(db, storage=storage, scanner=GuardDutyS3Scanner(10_000_000))
        yield db, svc, storage, principal, applicant.id


def _clear_other_pending(db: Session, keep: set) -> None:  # type: ignore[type-arg]
    """Other tests' leftovers must not be swept here: mark them failed first."""
    for v in db.scalars(
        select(DocumentVersion).where(DocumentVersion.scan_status == DocScanStatus.SCANNING)
    ):
        if v.id not in keep:
            v.scan_status = DocScanStatus.SCAN_ERROR
    db.commit()


def test_pending_upload_is_quarantined_then_promoted_on_clean(lifecycle) -> None:  # type: ignore[no-untyped-def]
    db, svc, storage, principal, applicant_id = lifecycle
    req = DocumentRepository(db).create_document_request(
        applicant_id=applicant_id,
        requested_by_user_id=principal.user.id,
        category=DocCategory.IDENTITY,
        title="Passport",
    )
    doc = svc.upload_document(
        file_bytes=PDF,
        filename="passport.pdf",
        declared_mime="application/pdf",
        applicant_id=applicant_id,
        category=DocCategory.IDENTITY,
        principal=principal,
        document_request_id=req.id,
    )
    assert doc.scan_status == DocScanStatus.SCANNING
    assert doc.document_status == DocStatus.QUARANTINED
    assert doc.storage_prefix == "quarantine/"
    assert storage.exists(f"quarantine/{doc.object_key}")
    db.refresh(req)
    assert req.status != DocRequestStatus.RECEIVED

    # Not downloadable while the verdict is pending (fail closed).
    with pytest.raises(AppError) as exc:
        svc.download_document(doc.id, principal)
    assert exc.value.status_code in (403, 409, 423)

    (v1,) = db.scalars(select(DocumentVersion).where(DocumentVersion.document_id == doc.id))
    _clear_other_pending(db, {v1.id})
    reader = _FakeReader()
    assert svc.sweep_pending_scans(reader)["waiting"] == 1

    reader.set(doc.object_key, Verdict.CLEAN, "NO_THREATS_FOUND")
    assert svc.sweep_pending_scans(reader)["clean"] == 1
    db.refresh(doc)
    db.refresh(req)
    assert doc.scan_status == DocScanStatus.CLEAN
    assert doc.document_status == DocStatus.AVAILABLE
    assert doc.storage_prefix == "clean/"
    assert storage.exists(f"clean/{doc.object_key}")
    assert not storage.exists(f"quarantine/{doc.object_key}")
    assert req.status == DocRequestStatus.RECEIVED
    stream, *_ = svc.download_document(doc.id, principal)
    assert stream.read() == PDF

    # Idempotent: a second resolution does nothing.
    assert svc.resolve_pending_scan(v1.id, Verdict.INFECTED) == DocScanStatus.CLEAN
    assert svc.sweep_pending_scans(reader) == {
        "clean": 0,
        "infected": 0,
        "failed": 0,
        "waiting": 0,
        "errors": 0,
    }


def test_pending_upload_infected_is_rejected_and_hidden(lifecycle) -> None:  # type: ignore[no-untyped-def]
    db, svc, storage, principal, applicant_id = lifecycle
    doc = svc.upload_document(
        file_bytes=PDF,
        filename="payslip.pdf",
        declared_mime="application/pdf",
        applicant_id=applicant_id,
        category=DocCategory.IDENTITY,
        principal=principal,
    )
    (v1,) = db.scalars(select(DocumentVersion).where(DocumentVersion.document_id == doc.id))
    _clear_other_pending(db, {v1.id})
    reader = _FakeReader()
    reader.set(doc.object_key, Verdict.INFECTED, "THREATS_FOUND")
    assert svc.sweep_pending_scans(reader)["infected"] == 1
    db.refresh(doc)
    assert doc.scan_status == DocScanStatus.INFECTED
    assert doc.is_client_visible is False
    assert storage.exists(f"rejected/{doc.object_key}")
    assert not storage.exists(f"clean/{doc.object_key}")
    with pytest.raises(AppError):
        svc.download_document(doc.id, principal)
    audit = db.scalar(
        select(AuditLog).where(
            AuditLog.resource_id == doc.id, AuditLog.action == "DOCUMENT_MALWARE_DETECTED"
        )
    )
    assert audit is not None
    assert audit.metadata_json.get("guardduty_status") == "THREATS_FOUND"


def test_pending_upload_times_out_to_scan_error(lifecycle) -> None:  # type: ignore[no-untyped-def]
    db, svc, storage, principal, applicant_id = lifecycle
    doc = svc.upload_document(
        file_bytes=PDF,
        filename="visa.pdf",
        declared_mime="application/pdf",
        applicant_id=applicant_id,
        category=DocCategory.IDENTITY,
        principal=principal,
    )
    (v1,) = db.scalars(select(DocumentVersion).where(DocumentVersion.document_id == doc.id))
    _clear_other_pending(db, {v1.id})
    later = datetime.now(UTC) + timedelta(hours=2)
    assert svc.sweep_pending_scans(_FakeReader(), now=later)["failed"] == 1
    db.refresh(doc)
    assert doc.scan_status == DocScanStatus.SCAN_ERROR
    assert doc.document_status == DocStatus.QUARANTINED
    assert storage.exists(f"quarantine/{doc.object_key}")  # kept for investigation


def test_pending_new_version_promotes_pointer_only_when_clean(lifecycle, tmp_path: Path) -> None:  # type: ignore[no-untyped-def]
    db, svc, storage, principal, applicant_id = lifecycle
    from app.scanner.local_scanner import LocalSignatureAndHeuristicScanner

    sync_svc = DocumentService(db, storage=storage, scanner=LocalSignatureAndHeuristicScanner())
    doc = sync_svc.upload_document(
        file_bytes=PDF,
        filename="v1.pdf",
        declared_mime="application/pdf",
        applicant_id=applicant_id,
        category=DocCategory.IDENTITY,
        principal=principal,
    )
    v1_key = doc.object_key

    v2 = svc.upload_new_version(
        document_id=doc.id,
        file_bytes=PNG,
        filename="v2.png",
        declared_mime="image/png",
        principal=principal,
    )
    assert v2.scan_status == DocScanStatus.SCANNING
    assert v2.original_filename == "v2.png"
    db.refresh(doc)
    assert doc.object_key == v1_key  # master still on the clean v1
    with pytest.raises(AppError):
        svc.download_document(doc.id, principal, version_number=2)

    _clear_other_pending(db, {v2.id})
    reader = _FakeReader()
    reader.set(v2.object_key, Verdict.CLEAN, "NO_THREATS_FOUND")
    assert svc.sweep_pending_scans(reader)["clean"] == 1
    db.refresh(doc)
    assert doc.object_key == v2.object_key
    assert doc.original_filename == "v2.png"
    assert doc.content_type == "image/png"
    _stream, name, ctype, _size = svc.download_document(doc.id, principal)
    assert (name, ctype) == ("v2.png", "image/png")
    # Historical v1 keeps its own type.
    _s, name1, ctype1, _ = svc.download_document(doc.id, principal, version_number=1)
    assert (name1, ctype1) == ("v1.pdf", "application/pdf")
    assert db.get(Document, doc.id) is not None


def test_worker_skips_scan_sweep_outside_guardduty_mode() -> None:
    from app.jobs.worker import BackgroundJobRunner

    class _NoEmail:
        def send(self, *_a: object, **_k: object) -> None:  # pragma: no cover
            raise AssertionError("not used")

    with Session(create_engine(os.environ["DATABASE_URL"], future=True)) as db:
        runner = BackgroundJobRunner(db, email_provider=_NoEmail())  # type: ignore[arg-type]
        assert runner.process_pending_scans() == 0


# ===========================================================================
# Amazon SES v2 provider (botocore Stubber; no live sends)
# ===========================================================================
def _ses_stubbed():  # type: ignore[no-untyped-def]
    from botocore.stub import Stubber

    client = boto3.client(
        "sesv2",
        region_name=REGION,
        aws_access_key_id="testing",
        aws_secret_access_key="testing",
    )
    return client, Stubber(client)


def test_ses_provider_sends_with_configuration_set() -> None:
    from app.communications.base import EmailMessage
    from app.communications.ses_email import AmazonSESEmailProvider

    client, stub = _ses_stubbed()
    stub.add_response(
        "send_email",
        {"MessageId": "synthetic-message-id"},
        {
            "FromEmailAddress": "HAMZ Migration <no-reply@hamzmigration.com>",
            "Destination": {"ToAddresses": ["synthetic.user@example.com"]},
            "Content": {
                "Simple": {
                    "Subject": {"Data": "Hello", "Charset": "UTF-8"},
                    "Body": {
                        "Text": {"Data": "Body", "Charset": "UTF-8"},
                        "Html": {"Data": "<p>Body</p>", "Charset": "UTF-8"},
                    },
                }
            },
            "ConfigurationSetName": "hamz-prod",
            "EmailTags": [{"Name": "template", "Value": "NEW_MESSAGE"}],
        },
    )
    with stub:
        provider = AmazonSESEmailProvider(client=client, configuration_set="hamz-prod")
        result = provider.send_email(
            EmailMessage(
                recipient="synthetic.user@example.com",
                subject="Hello",
                body_text="Body",
                body_html="<p>Body</p>",
                metadata={"template_code": "NEW_MESSAGE"},
            )
        )
    stub.assert_no_pending_responses()
    assert result.success is True
    assert result.provider_message_id == "synthetic-message-id"


@pytest.mark.parametrize(
    ("code", "prefix"),
    [("MessageRejected", "SES_PERMANENT"), ("TooManyRequestsException", "SES_ERROR")],
)
def test_ses_provider_failure_is_retryable_result_without_pii(code: str, prefix: str) -> None:
    from app.communications.base import EmailMessage
    from app.communications.ses_email import AmazonSESEmailProvider

    client, stub = _ses_stubbed()
    stub.add_client_error("send_email", service_error_code=code, http_status_code=400)
    with stub:
        result = AmazonSESEmailProvider(client=client).send_email(
            EmailMessage(recipient="synthetic.user@example.com", subject="S", body_text="B")
        )
    assert result.success is False
    assert result.error_message == f"{prefix}:{code}"
    assert "example.com" not in (result.error_message or "")


def test_ses_provider_health_check() -> None:
    from app.communications.ses_email import AmazonSESEmailProvider

    client, stub = _ses_stubbed()
    stub.add_response("get_account", {"SendingEnabled": True, "ProductionAccessEnabled": False})
    with stub:
        assert AmazonSESEmailProvider(client=client).health_check() is True
    assert AmazonSESEmailProvider().health_check() is False  # local: no client


def test_sweep_isolates_a_failing_object(lifecycle, monkeypatch: pytest.MonkeyPatch) -> None:  # type: ignore[no-untyped-def]
    db, svc, storage, principal, applicant_id = lifecycle
    doc = svc.upload_document(
        file_bytes=PDF,
        filename="broken.pdf",
        declared_mime="application/pdf",
        applicant_id=applicant_id,
        category=DocCategory.IDENTITY,
        principal=principal,
    )
    (v1,) = db.scalars(select(DocumentVersion).where(DocumentVersion.document_id == doc.id))
    _clear_other_pending(db, {v1.id})
    reader = _FakeReader()
    reader.set(doc.object_key, Verdict.CLEAN, "NO_THREATS_FOUND")

    def _boom(*_a: object) -> bool:
        raise OSError("storage unavailable")

    monkeypatch.setattr(storage, "move", _boom)
    assert svc.sweep_pending_scans(reader)["errors"] == 1
    db.refresh(doc)
    assert doc.scan_status == DocScanStatus.SCANNING  # unchanged; retried next sweep
    monkeypatch.undo()
    assert svc.sweep_pending_scans(reader)["clean"] == 1
