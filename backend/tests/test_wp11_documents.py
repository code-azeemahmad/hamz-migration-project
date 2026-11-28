import hashlib
import io
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

from app.core.exceptions import AppError
from app.main import create_app
from app.models.cases import Case
from app.models.documents import (
    Document,
    DocumentAccessLog,
    DocumentRequest,
    DocumentScanResult,
    DocumentVersion,
)
from app.models.enums import (
    DocCategory,
    DocRequestStatus,
    DocScanStatus,
    DocStatus,
    UserStatus,
)
from app.models.identity import Role, SessionRecord, User, UserRole
from app.models.intake import Applicant
from app.models.operations import AuditLog
from app.repositories.case_repo import CaseRepository
from app.scanner.base import ScanOutcome
from app.scanner.clamav import ClamAVScannerProvider
from app.scanner.local_scanner import (
    EICAR_STANDARD_TEST_STRING,
    LocalSignatureAndHeuristicScanner,
)
from app.security.passwords import hash_password
from app.security.sessions import SessionService
from app.storage.local import LocalFilesystemStorageProvider

MIGRATION_URL = os.getenv("MIGRATION_DATABASE_URL")

# Synthetic test files
VALID_PDF_BYTES = b"%PDF-1.4\n1 0 obj\n<<\n/Type /Catalog\n>>\nendobj\ntrailer\n<<\n>>\n%%EOF"
VALID_PNG_BYTES = (
    b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"
    b"\x00\x00\x00\x01\x00\x00\x00\x01\x08\x06\x00\x00\x00\x1f\x15c4"
)
VALID_JPEG_BYTES = b"\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01\x01\x01\x00`\x00`\x00\x00\xff\xdb"
VALID_DOCX_BYTES = b"PK\x03\x04\x14\x00\x00\x00\x08\x00[Content_Types].xml"


def _create_test_user_with_session(
    db: Session,
    client: TestClient,
    *,
    email: str,
    role_code: str,
    applicant_id: UUID | None = None,
    mfa_verified: bool = True,
) -> tuple[UUID, str, str]:
    """Create test user, assign role, create session, and return tokens."""
    user = User(
        email=email,
        email_normalized=email.lower(),
        password_hash=hash_password("Valid!Passw0rd#2026"),
        full_name=f"User {role_code}",
        status=UserStatus.ACTIVE,
    )
    db.add(user)
    db.flush()
    user_id = user.id

    role = db.scalar(select(Role).where(Role.code == role_code))
    assert role is not None, f"Role {role_code} not found in database."
    db.add(UserRole(user_id=user_id, role_id=role.id))

    if role_code == "applicant" and applicant_id is not None:
        applicant = db.get(Applicant, applicant_id)
        if applicant:
            applicant.user_id = user_id
            db.flush()

    session_svc = SessionService(db)
    issued = session_svc.create_session(
        user_id=user_id,
        ip_hash="test-ip-hash",
        user_agent_hash="test-ua-hash",
    )
    if mfa_verified:
        issued.record.mfa_verified = True
    db.commit()

    return user_id, issued.raw_session_token, issued.raw_csrf_token


# ===========================================================================
# 1. Storage Provider Security & Isolation Tests
# ===========================================================================


def test_storage_provider_local_filesystem_security() -> None:
    """Verify LocalFilesystemStorageProvider isolation, atomic writes, and traversal defense."""
    with TemporaryDirectory() as tmp_dir:
        storage = LocalFilesystemStorageProvider(tmp_dir)

        # 1. Directory creation and partitions
        assert storage.quarantine_dir.exists()
        assert storage.clean_dir.exists()
        assert storage.rejected_dir.exists()

        # 2. Save and retrieve
        test_key = "quarantine/test-uuid-123"
        test_content = b"Synthetic test document content"
        bytes_written = storage.save(test_key, test_content, "application/pdf")
        assert bytes_written == len(test_content)
        assert storage.exists(test_key)
        assert storage.get_file_size(test_key) == len(test_content)

        with storage.get(test_key) as stream:
            assert stream.read() == test_content

        # 3. Atomic move between partitions
        clean_key = "clean/test-uuid-123"
        assert storage.move(test_key, clean_key) is True
        assert not storage.exists(test_key)
        assert storage.exists(clean_key)

        # 4. Deletion
        assert storage.delete(clean_key) is True
        assert not storage.exists(clean_key)
        assert storage.delete(clean_key) is False

        # 5. Path traversal defense
        with pytest.raises(AppError) as exc_info:
            storage.save("../escape.txt", b"malicious", "text/plain")
        assert exc_info.value.code == "PATH_TRAVERSAL_DETECTED"

        with pytest.raises(AppError) as exc_info:
            storage.get("clean/../../etc/passwd")
        assert exc_info.value.code == "PATH_TRAVERSAL_DETECTED"

        with pytest.raises(AppError) as exc_info:
            storage.save("clean/null\0byte.txt", b"malicious", "text/plain")
        assert exc_info.value.code == "PATH_TRAVERSAL_DETECTED"


# ===========================================================================
# 2. Scanner Provider Heuristics, Magic Bytes & Fail-Closed Tests
# ===========================================================================


def test_scanner_signature_and_heuristics() -> None:
    """Verify LocalSignatureAndHeuristicScanner magic bytes, MIME spoofing, and EICAR detection."""
    scanner = LocalSignatureAndHeuristicScanner(max_size_bytes=1000)

    # 1. Clean PDF
    res_pdf = scanner.scan_stream(io.BytesIO(VALID_PDF_BYTES), "passport.pdf", "application/pdf")
    assert res_pdf.is_clean is True
    assert res_pdf.outcome == ScanOutcome.CLEAN
    assert res_pdf.result_code == "CLEAN"

    # 2. Disallowed extension
    res_exe = scanner.scan_stream(
        io.BytesIO(VALID_PDF_BYTES), "malware.exe", "application/octet-stream"
    )
    assert res_exe.is_clean is False
    assert res_exe.outcome == ScanOutcome.REJECTED
    assert res_exe.result_code == "DISALLOWED_EXTENSION"

    # 3. Magic signature mismatch (PDF extension with invalid bytes)
    fake_pdf = b"NOT_A_PDF_HEADER_123456"
    res_fake = scanner.scan_stream(io.BytesIO(fake_pdf), "fake.pdf", "application/pdf")
    assert res_fake.is_clean is False
    assert res_fake.outcome == ScanOutcome.REJECTED
    assert res_fake.result_code == "SIGNATURE_MISMATCH"

    # 4. MIME spoofing detection (PDF extension with declared image/png)
    res_spoof = scanner.scan_stream(io.BytesIO(VALID_PDF_BYTES), "doc.pdf", "image/png")
    assert res_spoof.is_clean is False
    assert res_spoof.outcome == ScanOutcome.REJECTED
    assert res_spoof.result_code == "MIME_SPOOFING_DETECTED"

    # 5. Empty file rejection
    res_empty = scanner.scan_stream(io.BytesIO(b""), "empty.pdf", "application/pdf")
    assert res_empty.is_clean is False
    assert res_empty.outcome == ScanOutcome.REJECTED
    assert res_empty.result_code == "FILE_EMPTY"

    # 6. Oversized file rejection
    res_large = scanner.scan_stream(
        io.BytesIO(VALID_PDF_BYTES + b"A" * 2000), "big.pdf", "application/pdf"
    )
    assert res_large.is_clean is False
    assert res_large.outcome == ScanOutcome.REJECTED
    assert res_large.result_code == "FILE_TOO_LARGE"

    # 7. EICAR malware detection
    eicar_doc = VALID_PDF_BYTES + b"\n" + EICAR_STANDARD_TEST_STRING
    res_eicar = scanner.scan_stream(io.BytesIO(eicar_doc), "eicar_test.pdf", "application/pdf")
    assert res_eicar.is_clean is False
    assert res_eicar.outcome == ScanOutcome.INFECTED
    assert res_eicar.malware_detected is True
    assert res_eicar.result_code == "INFECTED_EICAR"
    assert res_eicar.detected_threat == "EICAR-Test-Signature"

    # 8. Disguised binary executable heuristic (MZ header)
    disguised_exe = b"MZ\x90\x00\x03\x00\x00\x00"
    res_disguised = scanner.scan_stream(io.BytesIO(disguised_exe), "doc.pdf", "application/pdf")
    assert res_disguised.is_clean is False
    assert res_disguised.outcome == ScanOutcome.REJECTED  # signature mismatch first or infected


def test_clamav_fail_closed_on_unreachable() -> None:
    """ClamAVScannerProvider must fail closed with SCAN_ERROR when daemon is unreachable."""
    # Port 33999 is intentionally unreachable
    clamav = ClamAVScannerProvider(host="127.0.0.1", port=33999, timeout=0.5)
    res = clamav.scan_stream(io.BytesIO(VALID_PDF_BYTES), "test.pdf", "application/pdf")
    assert res.is_clean is False
    assert res.outcome == ScanOutcome.SCAN_ERROR
    assert res.result_code == "SCANNER_UNAVAILABLE"


# ===========================================================================
# 3. End-to-End Database & API Lifecycle Tests
# ===========================================================================


@pytest.mark.skipif(not MIGRATION_URL, reason="MIGRATION_DATABASE_URL not set")
def test_wp11_document_upload_and_download_lifecycle(tmp_path: Path) -> None:
    """Full lifecycle: Upload -> Quarantine -> Clean Scan -> Available -> Download."""
    assert MIGRATION_URL is not None
    engine = create_engine(MIGRATION_URL, future=True)
    app = create_app()
    client = TestClient(app)

    uid = uuid4().hex[:8]
    app_email = f"wp11.applicant.{uid}@example.com"

    with Session(engine) as db:
        applicant = Applicant(
            full_name="WP11 Doc Applicant",
            email_normalized=app_email,
            preferred_timezone="Australia/Melbourne",
        )
        db.add(applicant)
        db.commit()
        app_id = applicant.id

        user_id, sess_token, csrf_token = _create_test_user_with_session(
            db, client, email=app_email, role_code="applicant", applicant_id=app_id
        )

    headers = {
        "Cookie": f"hamz_session={sess_token}",
        "X-CSRF-Token": csrf_token,
        "Origin": "http://localhost:3000",
    }

    # 1. Upload valid PDF document
    upload_res = client.post(
        "/api/v1/applicant/documents/upload",
        headers=headers,
        data={"category": "IDENTITY"},
        files={"file": ("passport.pdf", VALID_PDF_BYTES, "application/pdf")},
    )
    assert upload_res.status_code == 201
    doc_data = upload_res.json()
    doc_id = doc_data["id"]
    assert doc_data["original_filename"] == "passport.pdf"
    assert doc_data["document_category"] == "IDENTITY"
    assert doc_data["scan_status"] == "CLEAN"
    assert doc_data["document_status"] == "AVAILABLE"
    assert doc_data["file_size"] == len(VALID_PDF_BYTES)
    expected_checksum = hashlib.sha256(VALID_PDF_BYTES).hexdigest()
    assert doc_data["checksum"] == expected_checksum

    # Verify DB records
    with Session(engine) as db:
        doc = db.get(Document, UUID(doc_id))
        assert doc is not None
        assert doc.storage_prefix == "clean/"
        assert doc.scan_status == DocScanStatus.CLEAN
        assert doc.document_status == DocStatus.AVAILABLE

        # Verify DocumentVersion 1
        versions = db.scalars(
            select(DocumentVersion).where(DocumentVersion.document_id == UUID(doc_id))
        ).all()
        assert len(versions) == 1
        assert versions[0].version_number == 1
        assert versions[0].checksum == expected_checksum

        # Verify DocumentScanResult
        scan_results = db.scalars(
            select(DocumentScanResult).where(DocumentScanResult.document_id == UUID(doc_id))
        ).all()
        assert len(scan_results) == 1
        assert scan_results[0].signature_verified is True
        assert scan_results[0].malware_detected is False
        assert scan_results[0].result_code == "CLEAN"

        # Verify DocumentAccessLog (UPLOAD)
        access_logs = db.scalars(
            select(DocumentAccessLog).where(DocumentAccessLog.document_id == UUID(doc_id))
        ).all()
        assert any(log.action == "UPLOAD" and log.outcome == "SUCCESS" for log in access_logs)

        # Verify AuditLog (DOCUMENT_UPLOADED)
        audit_logs = db.scalars(
            select(AuditLog).where(
                AuditLog.resource_id == UUID(doc_id), AuditLog.action == "DOCUMENT_UPLOADED"
            )
        ).all()
        assert len(audit_logs) == 1

    # 2. Download the document
    download_res = client.get(
        f"/api/v1/applicant/documents/{doc_id}/download",
        headers=headers,
    )
    assert download_res.status_code == 200
    assert download_res.content == VALID_PDF_BYTES
    assert download_res.headers["Content-Disposition"] == 'attachment; filename="passport.pdf"'
    assert download_res.headers["X-Content-Type-Options"] == "nosniff"
    assert "no-store" in download_res.headers["Cache-Control"]

    # Verify download access log
    with Session(engine) as db:
        logs = db.scalars(
            select(DocumentAccessLog).where(
                DocumentAccessLog.document_id == UUID(doc_id),
                DocumentAccessLog.action == "DOWNLOAD",
            )
        ).all()
        assert len(logs) >= 1
        assert logs[0].outcome == "SUCCESS"


@pytest.mark.skipif(not MIGRATION_URL, reason="MIGRATION_DATABASE_URL not set")
def test_wp11_document_validation_rejections() -> None:
    """Verify rejection of empty files, disallowed extensions, and MIME spoofing."""
    assert MIGRATION_URL is not None
    engine = create_engine(MIGRATION_URL, future=True)
    app = create_app()
    client = TestClient(app)

    uid = uuid4().hex[:8]
    app_email = f"wp11.reject.{uid}@example.com"

    with Session(engine) as db:
        applicant = Applicant(full_name="WP11 Reject Tester", email_normalized=app_email)
        db.add(applicant)
        db.commit()
        app_id = applicant.id
        _, sess_token, csrf_token = _create_test_user_with_session(
            db, client, email=app_email, role_code="applicant", applicant_id=app_id
        )

    headers = {
        "Cookie": f"hamz_session={sess_token}",
        "X-CSRF-Token": csrf_token,
        "Origin": "http://localhost:3000",
    }

    # 1. Empty file
    res_empty = client.post(
        "/api/v1/applicant/documents/upload",
        headers=headers,
        data={"category": "IDENTITY"},
        files={"file": ("empty.pdf", b"", "application/pdf")},
    )
    assert res_empty.status_code == 400
    assert res_empty.json()["error"]["code"] == "FILE_EMPTY"

    # 2. Disallowed extension (.exe)
    res_exe = client.post(
        "/api/v1/applicant/documents/upload",
        headers=headers,
        data={"category": "IDENTITY"},
        files={"file": ("payload.exe", VALID_PDF_BYTES, "application/octet-stream")},
    )
    assert res_exe.status_code == 422
    assert res_exe.json()["error"]["code"] == "DOCUMENT_VALIDATION_FAILED"

    # 3. Signature mismatch (claimed PDF but random bytes)
    res_mismatch = client.post(
        "/api/v1/applicant/documents/upload",
        headers=headers,
        data={"category": "IDENTITY"},
        files={"file": ("corrupt.pdf", b"NOT_VALID_PDF_MAGIC", "application/pdf")},
    )
    assert res_mismatch.status_code == 422
    assert res_mismatch.json()["error"]["code"] == "DOCUMENT_VALIDATION_FAILED"

    # 4. MIME spoofing (.pdf extension with declared image/png)
    res_spoof = client.post(
        "/api/v1/applicant/documents/upload",
        headers=headers,
        data={"category": "IDENTITY"},
        files={"file": ("spoof.pdf", VALID_PDF_BYTES, "image/png")},
    )
    assert res_spoof.status_code == 422
    assert res_spoof.json()["error"]["code"] == "DOCUMENT_VALIDATION_FAILED"

    # 5. Path traversal in filename
    res_traversal = client.post(
        "/api/v1/applicant/documents/upload",
        headers=headers,
        data={"category": "IDENTITY"},
        files={"file": ("../../etc/passwd.pdf", VALID_PDF_BYTES, "application/pdf")},
    )
    assert res_traversal.status_code in (400, 422)


@pytest.mark.skipif(not MIGRATION_URL, reason="MIGRATION_DATABASE_URL not set")
def test_wp11_document_malware_detection_and_quarantine() -> None:
    """Verify that malware-infected files are quarantined and cannot be downloaded."""
    assert MIGRATION_URL is not None
    engine = create_engine(MIGRATION_URL, future=True)
    app = create_app()
    client = TestClient(app)

    uid = uuid4().hex[:8]
    app_email = f"wp11.malware.{uid}@example.com"

    with Session(engine) as db:
        applicant = Applicant(full_name="WP11 Malware Tester", email_normalized=app_email)
        db.add(applicant)
        db.commit()
        app_id = applicant.id
        _, sess_token, csrf_token = _create_test_user_with_session(
            db, client, email=app_email, role_code="applicant", applicant_id=app_id
        )

    headers = {
        "Cookie": f"hamz_session={sess_token}",
        "X-CSRF-Token": csrf_token,
        "Origin": "http://localhost:3000",
    }

    # Upload PDF containing EICAR test signature
    eicar_content = VALID_PDF_BYTES + b"\n" + EICAR_STANDARD_TEST_STRING
    upload_res = client.post(
        "/api/v1/applicant/documents/upload",
        headers=headers,
        data={"category": "IDENTITY"},
        files={"file": ("eicar_test.pdf", eicar_content, "application/pdf")},
    )
    # Must fail closed with 400 MALWARE_DETECTED
    assert upload_res.status_code == 400
    assert upload_res.json()["error"]["code"] == "MALWARE_DETECTED"

    # Verify DB records document in QUARANTINED state and rejected partition
    with Session(engine) as db:
        infected_docs = db.scalars(
            select(Document).where(
                Document.applicant_id == app_id,
                Document.scan_status == DocScanStatus.INFECTED,
            )
        ).all()
        assert len(infected_docs) == 1
        inf_doc = infected_docs[0]
        assert inf_doc.document_status == DocStatus.QUARANTINED
        assert inf_doc.storage_prefix == "rejected/"
        assert inf_doc.is_client_visible is False

        # Attempt download directly via service/endpoint
        download_res = client.get(
            f"/api/v1/applicant/documents/{inf_doc.id}/download",
            headers=headers,
        )
        # MUST return 404 or 403 (quarantined/invisible)
        assert download_res.status_code in (403, 404)


@pytest.mark.skipif(not MIGRATION_URL, reason="MIGRATION_DATABASE_URL not set")
def test_wp11_document_versioning() -> None:
    """Verify document version creation, master pointer update, and historical download."""
    assert MIGRATION_URL is not None
    engine = create_engine(MIGRATION_URL, future=True)
    app = create_app()
    client = TestClient(app)

    uid = uuid4().hex[:8]
    app_email = f"wp11.version.{uid}@example.com"

    with Session(engine) as db:
        applicant = Applicant(full_name="WP11 Version Tester", email_normalized=app_email)
        db.add(applicant)
        db.commit()
        app_id = applicant.id
        _, sess_token, csrf_token = _create_test_user_with_session(
            db, client, email=app_email, role_code="applicant", applicant_id=app_id
        )

    headers = {
        "Cookie": f"hamz_session={sess_token}",
        "X-CSRF-Token": csrf_token,
        "Origin": "http://localhost:3000",
    }

    # 1. Upload Version 1 (PNG)
    res_v1 = client.post(
        "/api/v1/applicant/documents/upload",
        headers=headers,
        data={"category": "EDUCATION"},
        files={"file": ("degree.png", VALID_PNG_BYTES, "image/png")},
    )
    assert res_v1.status_code == 201
    doc_id = res_v1.json()["id"]

    # 2. Upload Version 2 (replacement PNG)
    version_2_bytes = VALID_PNG_BYTES + b"_v2_data"
    res_v2 = client.post(
        f"/api/v1/applicant/documents/{doc_id}/versions",
        headers=headers,
        files={"file": ("degree_v2.png", version_2_bytes, "image/png")},
    )
    assert res_v2.status_code == 201
    v2_data = res_v2.json()
    assert v2_data["version_number"] == 2
    assert v2_data["checksum"] == hashlib.sha256(version_2_bytes).hexdigest()

    # 3. Download default (latest / version 2)
    dl_latest = client.get(f"/api/v1/applicant/documents/{doc_id}/download", headers=headers)
    assert dl_latest.status_code == 200
    assert dl_latest.content == version_2_bytes

    # 4. Download specific historical version 1
    dl_v1 = client.get(f"/api/v1/applicant/documents/{doc_id}/download?version=1", headers=headers)
    assert dl_v1.status_code == 200
    assert dl_v1.content == VALID_PNG_BYTES


@pytest.mark.skipif(not MIGRATION_URL, reason="MIGRATION_DATABASE_URL not set")
def test_wp11_document_authorization_and_idor_protection() -> None:
    """Verify applicant IDOR protection, consultant case restrictions, and audit logging."""
    assert MIGRATION_URL is not None
    engine = create_engine(MIGRATION_URL, future=True)
    app = create_app()
    client = TestClient(app)

    uid = uuid4().hex[:8]
    app1_email = f"wp11.app1.{uid}@example.com"
    app2_email = f"wp11.app2.{uid}@example.com"
    consultant1_email = f"wp11.cons1.{uid}@example.com"
    consultant2_email = f"wp11.cons2.{uid}@example.com"

    with Session(engine) as db:
        app1 = Applicant(full_name="Applicant One", email_normalized=app1_email)
        app2 = Applicant(full_name="Applicant Two", email_normalized=app2_email)
        db.add_all([app1, app2])
        db.commit()

        _, sess1, csrf1 = _create_test_user_with_session(
            db, client, email=app1_email, role_code="applicant", applicant_id=app1.id
        )
        _, sess2, csrf2 = _create_test_user_with_session(
            db, client, email=app2_email, role_code="applicant", applicant_id=app2.id
        )
        cons1_id, sess_cons1, csrf_cons1 = _create_test_user_with_session(
            db, client, email=consultant1_email, role_code="consultant"
        )
        _, sess_cons2, csrf_cons2 = _create_test_user_with_session(
            db, client, email=consultant2_email, role_code="consultant"
        )

        # Case assigned to consultant 1
        case1 = Case(
            case_reference=CaseRepository(db).generate_case_reference(),
            applicant_id=app1.id,
            assigned_consultant_id=cons1_id,
            visa_subclass_code="189",
            title="App1 Case",
        )
        db.add(case1)
        db.commit()
        case1_id = case1.id

    headers_app1 = {
        "Cookie": f"hamz_session={sess1}",
        "X-CSRF-Token": csrf1,
        "Origin": "http://localhost:3000",
    }
    headers_app2 = {
        "Cookie": f"hamz_session={sess2}",
        "X-CSRF-Token": csrf2,
        "Origin": "http://localhost:3000",
    }
    headers_cons1 = {
        "Cookie": f"hamz_session={sess_cons1}",
        "X-CSRF-Token": csrf_cons1,
        "Origin": "http://localhost:3000",
    }
    headers_cons2 = {
        "Cookie": f"hamz_session={sess_cons2}",
        "X-CSRF-Token": csrf_cons2,
        "Origin": "http://localhost:3000",
    }

    # Applicant 1 uploads document attached to case 1
    upload_res = client.post(
        "/api/v1/applicant/documents/upload",
        headers=headers_app1,
        data={"category": "IDENTITY", "case_id": str(case1_id)},
        files={"file": ("app1_id.pdf", VALID_PDF_BYTES, "application/pdf")},
    )
    assert upload_res.status_code == 201
    doc_id = upload_res.json()["id"]

    # IDOR Test 1: Applicant 2 attempts to download Applicant 1's document
    res_idor = client.get(f"/api/v1/applicant/documents/{doc_id}/download", headers=headers_app2)
    assert res_idor.status_code in (403, 404)

    # Consultant Test 1: Consultant 1 (assigned) CAN download document
    res_cons1 = client.get(f"/api/v1/admin/documents/{doc_id}/download", headers=headers_cons1)
    assert res_cons1.status_code == 200

    # Consultant Test 2: Consultant 2 (NOT assigned) CANNOT list/download document
    res_cons2 = client.get(f"/api/v1/admin/documents?case_id={case1_id}", headers=headers_cons2)
    assert res_cons2.status_code == 403


@pytest.mark.skipif(not MIGRATION_URL, reason="MIGRATION_DATABASE_URL not set")
def test_wp11_document_requests_workflow() -> None:
    """Verify document request creation, applicant listing, and upload resolution."""
    assert MIGRATION_URL is not None
    engine = create_engine(MIGRATION_URL, future=True)
    app = create_app()
    client = TestClient(app)

    uid = uuid4().hex[:8]
    app_email = f"wp11.req.app.{uid}@example.com"
    admin_email = f"wp11.req.admin.{uid}@example.com"

    with Session(engine) as db:
        applicant = Applicant(full_name="WP11 Req Applicant", email_normalized=app_email)
        db.add(applicant)
        db.commit()
        app_id = applicant.id

        _, sess_app, csrf_app = _create_test_user_with_session(
            db, client, email=app_email, role_code="applicant", applicant_id=app_id
        )
        _, sess_admin, csrf_admin = _create_test_user_with_session(
            db, client, email=admin_email, role_code="super_admin"
        )

    headers_admin = {
        "Cookie": f"hamz_session={sess_admin}",
        "X-CSRF-Token": csrf_admin,
        "Origin": "http://localhost:3000",
    }
    headers_app = {
        "Cookie": f"hamz_session={sess_app}",
        "X-CSRF-Token": csrf_app,
        "Origin": "http://localhost:3000",
    }

    # 1. Admin creates document request
    create_req_res = client.post(
        "/api/v1/admin/documents/requests",
        headers=headers_admin,
        json={
            "applicant_id": str(app_id),
            "category": "ENGLISH",
            "title": "IELTS Academic Test Certificate",
            "instructions": "Overall band 7.0 or above required.",
        },
    )
    assert create_req_res.status_code == 201
    req_data = create_req_res.json()
    req_id = req_data["id"]
    assert req_data["status"] == "REQUESTED"

    # 2. Applicant lists document requests
    list_req_res = client.get("/api/v1/applicant/documents/requests", headers=headers_app)
    assert list_req_res.status_code == 200
    requests = list_req_res.json()
    assert any(r["id"] == req_id for r in requests)

    # 3. Applicant uploads document fulfilling request
    upload_res = client.post(
        "/api/v1/applicant/documents/upload",
        headers=headers_app,
        data={"category": "ENGLISH", "document_request_id": req_id},
        files={"file": ("ielts_result.pdf", VALID_PDF_BYTES, "application/pdf")},
    )
    assert upload_res.status_code == 201

    # 4. Request status is now RECEIVED
    with Session(engine) as db:
        updated_req = db.get(DocumentRequest, UUID(req_id))
        assert updated_req is not None
        assert updated_req.status == DocRequestStatus.RECEIVED


# ===========================================================================
# 8. WP11B Remediation Tests: Authorization, Concurrency & Checksum
# ===========================================================================


@pytest.mark.skipif(not MIGRATION_URL, reason="MIGRATION_DATABASE_URL not set")
def test_wp11b_consultant_authorization_scoping() -> None:
    """DEF-WP11-01: Verify consultant document listing authorization scoping."""
    assert MIGRATION_URL is not None
    engine = create_engine(MIGRATION_URL, future=True)
    app = create_app()
    client = TestClient(app)

    uid = uuid4().hex[:8]
    email_cons1 = f"wp11b.cons1.{uid}@example.com"
    email_cons2 = f"wp11b.cons2.{uid}@example.com"
    email_cons3 = f"wp11b.cons3.{uid}@example.com"  # No cases assigned
    email_admin = f"wp11b.admin.{uid}@example.com"

    with Session(engine) as db:
        cons1_id, sess_cons1, csrf_cons1 = _create_test_user_with_session(
            db, client, email=email_cons1, role_code="consultant"
        )
        cons2_id, sess_cons2, csrf_cons2 = _create_test_user_with_session(
            db, client, email=email_cons2, role_code="consultant"
        )
        _, sess_cons3, csrf_cons3 = _create_test_user_with_session(
            db, client, email=email_cons3, role_code="consultant"
        )
        _, sess_admin, csrf_admin = _create_test_user_with_session(
            db, client, email=email_admin, role_code="super_admin"
        )

        # Applicant 1 & Case 1 assigned to Consultant 1
        app1 = Applicant(full_name="Applicant One", email_normalized=f"app1.{uid}@example.com")
        db.add(app1)
        db.flush()
        app1_id = app1.id

        case1 = Case(
            case_reference=CaseRepository(db).generate_case_reference(),
            applicant_id=app1_id,
            visa_subclass_code="189",
            title="Skilled Independent Case",
            assigned_consultant_id=cons1_id,
        )
        db.add(case1)
        db.flush()
        case1_id = case1.id

        # Applicant 2 & Case 2 assigned to Consultant 2
        app2 = Applicant(full_name="Applicant Two", email_normalized=f"app2.{uid}@example.com")
        db.add(app2)
        db.flush()
        app2_id = app2.id

        case2 = Case(
            case_reference=CaseRepository(db).generate_case_reference(),
            applicant_id=app2_id,
            visa_subclass_code="190",
            title="Skilled Nominated Case",
            assigned_consultant_id=cons2_id,
        )
        db.add(case2)
        db.flush()
        case2_id = case2.id

        # Create Document 1 in Case 1
        doc1 = Document(
            applicant_id=app1_id,
            case_id=case1_id,
            uploaded_by=cons1_id,
            original_filename="passport_app1.pdf",
            storage_prefix="clean/",
            object_key=f"clean-doc1-{uid}",
            content_type="application/pdf",
            file_size=len(VALID_PDF_BYTES),
            checksum=hashlib.sha256(VALID_PDF_BYTES).hexdigest(),
            document_category="IDENTITY",
            scan_status=DocScanStatus.CLEAN,
            document_status=DocStatus.AVAILABLE,
            is_client_visible=True,
        )
        # Create Document 2 in Case 2
        doc2 = Document(
            applicant_id=app2_id,
            case_id=case2_id,
            uploaded_by=cons2_id,
            original_filename="passport_app2.pdf",
            storage_prefix="clean/",
            object_key=f"clean-doc2-{uid}",
            content_type="application/pdf",
            file_size=len(VALID_PDF_BYTES),
            checksum=hashlib.sha256(VALID_PDF_BYTES).hexdigest(),
            document_category="IDENTITY",
            scan_status=DocScanStatus.CLEAN,
            document_status=DocStatus.AVAILABLE,
            is_client_visible=True,
        )
        db.add_all([doc1, doc2])
        db.commit()
        doc1_id = str(doc1.id)
        doc2_id = str(doc2.id)

    headers_c1 = {
        "Cookie": f"hamz_session={sess_cons1}",
        "X-CSRF-Token": csrf_cons1,
        "Origin": "http://localhost:3000",
    }
    headers_c2 = {
        "Cookie": f"hamz_session={sess_cons2}",
        "X-CSRF-Token": csrf_cons2,
        "Origin": "http://localhost:3000",
    }
    headers_c3 = {
        "Cookie": f"hamz_session={sess_cons3}",
        "X-CSRF-Token": csrf_cons3,
        "Origin": "http://localhost:3000",
    }
    headers_adm = {
        "Cookie": f"hamz_session={sess_admin}",
        "X-CSRF-Token": csrf_admin,
        "Origin": "http://localhost:3000",
    }

    # 1. Consultant 1 supplies assigned case_id -> 200, sees Document 1
    r1 = client.get(f"/api/v1/admin/documents?case_id={case1_id}", headers=headers_c1)
    assert r1.status_code == 200
    ids_r1 = [d["id"] for d in r1.json()]
    assert doc1_id in ids_r1
    assert doc2_id not in ids_r1

    # 2. Consultant 1 supplies unassigned case_id -> 403 Forbidden
    r2 = client.get(f"/api/v1/admin/documents?case_id={case2_id}", headers=headers_c1)
    assert r2.status_code == 403

    # 3. Consultant 1 supplies non-existent case_id -> 404 Not Found
    fake_case_id = uuid4()
    r3 = client.get(f"/api/v1/admin/documents?case_id={fake_case_id}", headers=headers_c1)
    assert r3.status_code == 404

    # 4. Consultant 1 OMITS case_id -> 200, scoped strictly to assigned cases (Doc 1 only)
    r4 = client.get("/api/v1/admin/documents", headers=headers_c1)
    assert r4.status_code == 200
    ids_r4 = [d["id"] for d in r4.json()]
    assert doc1_id in ids_r4
    assert doc2_id not in ids_r4  # Unassigned document must NOT be exposed

    # 5. Consultant 3 (NO assigned cases) omits case_id -> 200, returns empty list
    r5 = client.get("/api/v1/admin/documents", headers=headers_c3)
    assert r5.status_code == 200
    assert r5.json() == []

    # 6. Consultant 1 passes applicant_id=Applicant2 without case_id -> 200, returns empty list
    r6 = client.get(f"/api/v1/admin/documents?applicant_id={app2_id}", headers=headers_c1)
    assert r6.status_code == 200
    assert r6.json() == []

    # 7. Super Admin omits case_id -> 200, sees both documents
    r7 = client.get("/api/v1/admin/documents", headers=headers_adm)
    assert r7.status_code == 200
    ids_r7 = [d["id"] for d in r7.json()]
    assert doc1_id in ids_r7
    assert doc2_id in ids_r7

    # 8. Consultant 2 supplies assigned case_id -> 200, sees Document 2
    r8 = client.get(f"/api/v1/admin/documents?case_id={case2_id}", headers=headers_c2)
    assert r8.status_code == 200
    ids_r8 = [d["id"] for d in r8.json()]
    assert doc2_id in ids_r8
    assert doc1_id not in ids_r8


@pytest.mark.skipif(not MIGRATION_URL, reason="MIGRATION_DATABASE_URL not set")
def test_wp11b_concurrent_version_uploads() -> None:
    """DEF-WP11-02: Verify concurrent version upload allocation with row locking."""
    from concurrent.futures import ThreadPoolExecutor

    assert MIGRATION_URL is not None
    engine = create_engine(MIGRATION_URL, future=True)

    uid = uuid4().hex[:8]
    email_app = f"wp11b.concur.app.{uid}@example.com"

    with TemporaryDirectory() as tmp_vault:
        storage = LocalFilesystemStorageProvider(tmp_vault)
        scanner = LocalSignatureAndHeuristicScanner()

        with Session(engine) as db:
            applicant = Applicant(
                full_name="WP11B Concurrency Applicant", email_normalized=email_app
            )
            db.add(applicant)
            db.flush()
            app_id = applicant.id

            user_id, _, _ = _create_test_user_with_session(
                db,
                TestClient(create_app()),
                email=email_app,
                role_code="applicant",
                applicant_id=app_id,
            )

            # Create base document v1
            from app.security.rbac import AuthenticatedPrincipal
            from app.services.document_service import DocumentService

            user = db.get(User, user_id)
            assert user is not None
            sess_rec = db.scalar(select(SessionRecord).where(SessionRecord.user_id == user_id))
            assert sess_rec is not None
            principal = AuthenticatedPrincipal(
                user=user,
                session=sess_rec,
                roles=frozenset({"applicant"}),
                permissions=frozenset({"document:upload", "document:read", "document:download"}),
                applicant_id=app_id,
                correlation_id=uuid4(),
                ip_hash="test-ip",
            )

            doc_svc = DocumentService(db, storage=storage, scanner=scanner)
            doc = doc_svc.upload_document(
                file_bytes=VALID_PDF_BYTES,
                filename="initial.pdf",
                declared_mime="application/pdf",
                applicant_id=app_id,
                category=DocCategory.IDENTITY,
                principal=principal,
            )
            doc_id = doc.id

        # Phase 1: Test 2 simultaneous concurrent version uploads
        def _upload_version_worker(worker_idx: int) -> tuple[int, int | None, str | None]:
            # Each worker uses its own database session and transaction
            with Session(engine) as worker_db:
                worker_user = worker_db.get(User, user_id)
                assert worker_user is not None
                w_sess = worker_db.scalar(
                    select(SessionRecord).where(SessionRecord.user_id == user_id)
                )
                assert w_sess is not None
                w_principal = AuthenticatedPrincipal(
                    user=worker_user,
                    session=w_sess,
                    roles=frozenset({"applicant"}),
                    permissions=frozenset(
                        {"document:upload", "document:read", "document:download"}
                    ),
                    applicant_id=app_id,
                    correlation_id=uuid4(),
                    ip_hash=f"worker-ip-{worker_idx}",
                )
                w_svc = DocumentService(worker_db, storage=storage, scanner=scanner)
                payload = VALID_PDF_BYTES + f"\n% worker {worker_idx}".encode()
                try:
                    ver = w_svc.upload_new_version(
                        document_id=doc_id,
                        file_bytes=payload,
                        filename=f"version_{worker_idx}.pdf",
                        declared_mime="application/pdf",
                        principal=w_principal,
                    )
                    return worker_idx, ver.version_number, None
                except AppError as ae:
                    return worker_idx, None, ae.code
                except Exception as ex:
                    return worker_idx, None, str(ex)

        with ThreadPoolExecutor(max_workers=2) as executor:
            f1 = executor.submit(_upload_version_worker, 101)
            f2 = executor.submit(_upload_version_worker, 102)
            results_two = [f1.result(), f2.result()]

        # Both succeeded or conflict was handled cleanly as 409
        for w_idx, ver_num, err in results_two:
            if err is not None:
                assert err == "VERSION_CONFLICT", f"Worker {w_idx} failed unexpectedly with {err}"
            else:
                assert ver_num in (2, 3)

        # Phase 2: Test 5 simultaneous concurrent version uploads
        with ThreadPoolExecutor(max_workers=5) as executor:
            futures = [executor.submit(_upload_version_worker, i) for i in range(1, 6)]
            results_five = [f.result() for f in futures]

        for w_idx, _ver_num, err in results_five:
            if err is not None:
                assert err == "VERSION_CONFLICT", f"Worker {w_idx} had uncontrolled error: {err}"

        # Verify database integrity: all versions for doc_id are strictly unique and sequential
        with Session(engine) as verify_db:
            versions = verify_db.scalars(
                select(DocumentVersion)
                .where(DocumentVersion.document_id == doc_id)
                .order_by(DocumentVersion.version_number.asc())
            ).all()

            version_numbers = [v.version_number for v in versions]
            assert len(version_numbers) == len(set(version_numbers)), (
                "Duplicate version numbers detected!"
            )
            # Ensure consecutive sequence starting at 1
            for idx, num in enumerate(version_numbers, start=1):
                assert num == idx, f"Expected version {idx}, got {num}"

            # Verify master document pointer matches highest version
            master_doc = verify_db.get(Document, doc_id)
            assert master_doc is not None
            assert master_doc.object_key == versions[-1].object_key
            assert master_doc.checksum == versions[-1].checksum


@pytest.mark.skipif(not MIGRATION_URL, reason="MIGRATION_DATABASE_URL not set")
def test_wp11b_historical_version_download_checksum() -> None:
    """DEF-WP11-05: Verify historical version download audit metadata uses version checksum."""
    assert MIGRATION_URL is not None
    engine = create_engine(MIGRATION_URL, future=True)
    app = create_app()
    client = TestClient(app)

    uid = uuid4().hex[:8]
    email_app = f"wp11b.hist.{uid}@example.com"

    v1_bytes = VALID_PDF_BYTES + b"\n% version 1 content"
    v2_bytes = VALID_PDF_BYTES + b"\n% version 2 content"
    cs_v1 = hashlib.sha256(v1_bytes).hexdigest()
    cs_v2 = hashlib.sha256(v2_bytes).hexdigest()
    assert cs_v1 != cs_v2

    with Session(engine) as db:
        applicant = Applicant(full_name="WP11B Historical Applicant", email_normalized=email_app)
        db.add(applicant)
        db.commit()
        app_id = applicant.id

        _, sess_token, csrf_token = _create_test_user_with_session(
            db, client, email=email_app, role_code="applicant", applicant_id=app_id
        )

    headers = {
        "Cookie": f"hamz_session={sess_token}",
        "X-CSRF-Token": csrf_token,
        "Origin": "http://localhost:3000",
    }

    # 1. Upload initial version (v1)
    up1 = client.post(
        "/api/v1/applicant/documents/upload",
        headers=headers,
        data={"category": "IDENTITY"},
        files={"file": ("passport.pdf", v1_bytes, "application/pdf")},
    )
    assert up1.status_code == 201
    doc_id = up1.json()["id"]

    # 2. Upload replacement version (v2)
    up2 = client.post(
        f"/api/v1/applicant/documents/{doc_id}/versions",
        headers=headers,
        files={"file": ("passport_renewed.pdf", v2_bytes, "application/pdf")},
    )
    assert up2.status_code == 201
    assert up2.json()["version_number"] == 2

    # 3. Download historical version 1
    dl_v1 = client.get(
        f"/api/v1/applicant/documents/{doc_id}/download?version=1",
        headers=headers,
    )
    assert dl_v1.status_code == 200
    assert hashlib.sha256(dl_v1.content).hexdigest() == cs_v1

    # Verify audit log for historical download records v1 checksum
    with Session(engine) as db:
        logs_v1 = db.scalars(
            select(AuditLog)
            .where(
                AuditLog.resource_id == UUID(doc_id),
                AuditLog.action == "DOCUMENT_DOWNLOADED",
            )
            .order_by(AuditLog.occurred_at.desc())
        ).all()
        assert len(logs_v1) >= 1
        latest_audit = logs_v1[0]
        assert latest_audit.metadata_json is not None
        assert latest_audit.metadata_json["version_number"] == 1
        assert latest_audit.metadata_json["checksum"] == cs_v1  # Must match historical v1 checksum

    # 4. Download latest version (omitting version query parameter)
    dl_v2 = client.get(
        f"/api/v1/applicant/documents/{doc_id}/download",
        headers=headers,
    )
    assert dl_v2.status_code == 200
    assert hashlib.sha256(dl_v2.content).hexdigest() == cs_v2

    # Verify audit log for latest download records v2 checksum
    with Session(engine) as db:
        logs_v2 = db.scalars(
            select(AuditLog)
            .where(
                AuditLog.resource_id == UUID(doc_id),
                AuditLog.action == "DOCUMENT_DOWNLOADED",
            )
            .order_by(AuditLog.occurred_at.desc())
        ).all()
        assert len(logs_v2) >= 2
        latest_audit2 = logs_v2[0]
        assert latest_audit2.metadata_json is not None
        assert latest_audit2.metadata_json["version_number"] == 2
        assert latest_audit2.metadata_json["checksum"] == cs_v2


@pytest.mark.skipif(not MIGRATION_URL, reason="MIGRATION_DATABASE_URL not set")
def test_wp11b_bounded_upload_size_enforcement() -> None:
    """DEF-WP11-04: Verify bounded upload size enforcement rejects oversized files early."""
    assert MIGRATION_URL is not None
    engine = create_engine(MIGRATION_URL, future=True)
    app = create_app()
    client = TestClient(app)

    uid = uuid4().hex[:8]
    email_app = f"wp11b.oversize.{uid}@example.com"

    with Session(engine) as db:
        applicant = Applicant(full_name="WP11B Oversize Applicant", email_normalized=email_app)
        db.add(applicant)
        db.commit()
        app_id = applicant.id

        _, sess_token, csrf_token = _create_test_user_with_session(
            db, client, email=email_app, role_code="applicant", applicant_id=app_id
        )

    headers = {
        "Cookie": f"hamz_session={sess_token}",
        "X-CSRF-Token": csrf_token,
        "Origin": "http://localhost:3000",
    }

    # Generate a payload larger than 25 MB (25 * 1024 * 1024 + 1024 bytes)
    # Start with valid PDF magic bytes
    oversized_bytes = VALID_PDF_BYTES + (b"0" * (25 * 1024 * 1024 + 1024))

    res = client.post(
        "/api/v1/applicant/documents/upload",
        headers=headers,
        data={"category": "IDENTITY"},
        files={"file": ("large_document.pdf", oversized_bytes, "application/pdf")},
    )
    assert res.status_code == 413
    assert res.json()["error"]["code"] == "FILE_TOO_LARGE"

    # Verify no document was persisted in the database
    with Session(engine) as db:
        docs = db.scalars(select(Document).where(Document.applicant_id == app_id)).all()
        assert len(docs) == 0
