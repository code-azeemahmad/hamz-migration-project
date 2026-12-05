import contextlib
import hashlib
import io
import logging
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import BinaryIO
from uuid import UUID, uuid4

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.exceptions import AppError
from app.core.filenames import sanitize_filename
from app.core.urls import build_public_url
from app.models.cases import Case
from app.models.documents import Document, DocumentRequest, DocumentVersion
from app.models.enums import DocCategory, DocRequestStatus, DocScanStatus, DocStatus
from app.models.intake import Applicant
from app.repositories.document_repo import DocumentRepository
from app.scanner.base import ScannerProvider, ScanOutcome
from app.scanner.factory import get_scanner
from app.scanner.guardduty import SCANNER_NAME as GUARDDUTY_SCANNER_NAME
from app.scanner.guardduty import Verdict, VerdictReader
from app.security.audit import AuditService
from app.security.rbac import AuthenticatedPrincipal, assert_applicant_access
from app.services.notification_service import NotificationService
from app.storage.base import StorageProvider
from app.storage.factory import get_storage

logger = logging.getLogger("hamz.documents")


class DocumentService:
    """Business logic for Document Ingestion, Scanning, Quarantine, Versioning, and Download."""

    def __init__(
        self,
        db: Session,
        storage: StorageProvider | None = None,
        scanner: ScannerProvider | None = None,
        repo: DocumentRepository | None = None,
        notification_service: NotificationService | None = None,
    ) -> None:
        self._db = db
        self._storage = storage or get_storage()
        self._scanner = scanner or get_scanner()
        self._repo = repo or DocumentRepository(db)
        self._audit = AuditService(db)
        self._notification_service = notification_service or NotificationService(db)

    def _validate_filename(self, filename: str) -> str:
        """Sanitize and validate filename against path traversal and control chars."""
        raw = filename.strip() if filename else ""
        if not raw:
            raise AppError("INVALID_FILENAME", "Filename cannot be empty.", 400)

        if "/" in raw or "\\" in raw or "\0" in raw or ".." in raw:
            raise AppError("PATH_TRAVERSAL_DETECTED", "Disallowed filename pattern.", 400)

        cleaned = sanitize_filename(Path(raw).name)
        if not cleaned or cleaned.startswith(".") or len(cleaned) > 255:
            raise AppError("INVALID_FILENAME", "Invalid filename length.", 400)
        return cleaned

    def upload_document(
        self,
        *,
        file_bytes: bytes,
        filename: str,
        declared_mime: str,
        applicant_id: UUID,
        category: DocCategory,
        principal: AuthenticatedPrincipal,
        case_id: UUID | None = None,
        document_request_id: UUID | None = None,
        is_client_visible: bool = True,
    ) -> Document:
        """Securely ingest, quarantine, scan, and persist a new document."""
        # 1. Access authorization
        applicant = self._db.get(Applicant, applicant_id)
        if not applicant:
            raise AppError("APPLICANT_NOT_FOUND", "Applicant not found.", 404)

        assigned_consultant_id = None
        if case_id is not None:
            case = self._db.get(Case, case_id)
            if not case or case.applicant_id != applicant_id:
                raise AppError(
                    "INVALID_CASE_ASSOCIATION", "Case does not belong to applicant.", 400
                )
            assigned_consultant_id = case.assigned_consultant_id

        assert_applicant_access(
            self._db,
            principal,
            applicant_id,
            assigned_consultant_id=assigned_consultant_id,
        )

        if document_request_id is not None:
            doc_req = self._repo.get_document_request(document_request_id)
            if not doc_req or doc_req.applicant_id != applicant_id:
                raise AppError(
                    "INVALID_REQUEST_ASSOCIATION", "Document request does not match applicant.", 400
                )

        # 2. File and filename validation
        safe_filename = self._validate_filename(filename)
        file_size = len(file_bytes)
        settings = get_settings()

        if file_size == 0:
            raise AppError("FILE_EMPTY", "Uploaded file contains 0 bytes.", 400)
        if file_size > settings.max_upload_size_bytes:
            raise AppError(
                "FILE_TOO_LARGE",
                f"File exceeds maximum allowed size ({settings.max_upload_size_bytes} bytes).",
                413,
            )

        # 3. Cryptographic checksum and random object identifier
        checksum = hashlib.sha256(file_bytes).hexdigest()
        object_uuid = uuid4().hex
        quarantine_key = f"quarantine/{object_uuid}"

        # 4. Save to private quarantine partition
        self._storage.save(quarantine_key, file_bytes, declared_mime)

        # 5. Scan quarantined stream
        try:
            scan_result = self._scanner.scan_stream(
                io.BytesIO(file_bytes), safe_filename, declared_mime
            )
        except Exception as exc:
            # Compensating action: fail closed if scanner crashes
            self._repo.record_access_log(
                document_id=None,
                document_id_snapshot=uuid4(),
                applicant_id_snapshot=applicant_id,
                actor_user_id=principal.user.id,
                action="SCAN_FAILED",
                outcome="ERROR",
                ip_hash=principal.ip_hash,
                commit=True,
            )
            raise AppError(
                "SCANNER_ERROR", f"Scanning failed: {exc}; file quarantined.", 503
            ) from exc

        # 6. Branch on scan outcome
        if scan_result.outcome == ScanOutcome.INFECTED:
            rejected_key = f"rejected/{object_uuid}"
            self._storage.move(quarantine_key, rejected_key)

            try:
                doc = self._repo.create_document(
                    applicant_id=applicant_id,
                    case_id=case_id,
                    document_request_id=document_request_id,
                    uploaded_by=principal.user.id,
                    original_filename=safe_filename,
                    storage_prefix="rejected/",
                    object_key=object_uuid,
                    content_type=declared_mime,
                    file_size=file_size,
                    checksum=checksum,
                    document_category=category,
                    scan_status=DocScanStatus.INFECTED,
                    document_status=DocStatus.QUARANTINED,
                    is_client_visible=False,
                    commit=False,
                )
                self._repo.record_scan_result(
                    document_id=doc.id,
                    scanner_name=scan_result.scanner_name,
                    scanner_version=scan_result.scanner_version,
                    signature_verified=scan_result.signature_verified,
                    malware_detected=True,
                    result_code=scan_result.result_code,
                    commit=False,
                )
                self._repo.record_access_log(
                    document_id=doc.id,
                    document_id_snapshot=doc.id,
                    applicant_id_snapshot=applicant_id,
                    actor_user_id=principal.user.id,
                    action="UPLOAD",
                    outcome="REJECTED",
                    ip_hash=principal.ip_hash,
                    commit=False,
                )
                self._audit.record(
                    action="DOCUMENT_MALWARE_DETECTED",
                    resource_type="DOCUMENT",
                    resource_id=doc.id,
                    outcome="REJECTED",
                    actor_user_id=principal.user.id,
                    actor_role=",".join(sorted(principal.roles)) or None,
                    correlation_id=principal.correlation_id,
                    ip_hash=principal.ip_hash,
                    metadata={
                        "filename": safe_filename,
                        "threat": scan_result.detected_threat,
                        "result_code": scan_result.result_code,
                    },
                    commit=False,
                )
                self._db.commit()
            except Exception:
                self._db.rollback()
                raise

            raise AppError(
                code="MALWARE_DETECTED",
                message="Malware signature detected in uploaded file; upload rejected.",
                status_code=400,
            )

        elif scan_result.outcome == ScanOutcome.REJECTED:
            rejected_key = f"rejected/{object_uuid}"
            self._storage.move(quarantine_key, rejected_key)

            try:
                doc = self._repo.create_document(
                    applicant_id=applicant_id,
                    case_id=case_id,
                    document_request_id=document_request_id,
                    uploaded_by=principal.user.id,
                    original_filename=safe_filename,
                    storage_prefix="rejected/",
                    object_key=object_uuid,
                    content_type=declared_mime,
                    file_size=file_size,
                    checksum=checksum,
                    document_category=category,
                    scan_status=DocScanStatus.REJECTED,
                    document_status=DocStatus.QUARANTINED,
                    is_client_visible=False,
                    commit=False,
                )
                self._repo.record_scan_result(
                    document_id=doc.id,
                    scanner_name=scan_result.scanner_name,
                    scanner_version=scan_result.scanner_version,
                    signature_verified=scan_result.signature_verified,
                    malware_detected=False,
                    result_code=scan_result.result_code,
                    commit=False,
                )
                self._repo.record_access_log(
                    document_id=doc.id,
                    document_id_snapshot=doc.id,
                    applicant_id_snapshot=applicant_id,
                    actor_user_id=principal.user.id,
                    action="UPLOAD",
                    outcome="REJECTED",
                    ip_hash=principal.ip_hash,
                    commit=False,
                )
                self._audit.record(
                    action="DOCUMENT_VALIDATION_REJECTED",
                    resource_type="DOCUMENT",
                    resource_id=doc.id,
                    outcome="REJECTED",
                    actor_user_id=principal.user.id,
                    actor_role=",".join(sorted(principal.roles)) or None,
                    correlation_id=principal.correlation_id,
                    ip_hash=principal.ip_hash,
                    metadata={
                        "filename": safe_filename,
                        "details": scan_result.details,
                        "result_code": scan_result.result_code,
                    },
                    commit=False,
                )
                self._db.commit()
            except Exception:
                self._db.rollback()
                raise

            raise AppError(
                code="DOCUMENT_VALIDATION_FAILED",
                message=scan_result.details or "Document validation failed.",
                status_code=422,
            )

        elif scan_result.outcome == ScanOutcome.SCAN_ERROR:
            # Retain in quarantine, fail closed
            try:
                doc = self._repo.create_document(
                    applicant_id=applicant_id,
                    case_id=case_id,
                    document_request_id=document_request_id,
                    uploaded_by=principal.user.id,
                    original_filename=safe_filename,
                    storage_prefix="quarantine/",
                    object_key=object_uuid,
                    content_type=declared_mime,
                    file_size=file_size,
                    checksum=checksum,
                    document_category=category,
                    scan_status=DocScanStatus.SCAN_ERROR,
                    document_status=DocStatus.QUARANTINED,
                    is_client_visible=False,
                    commit=False,
                )
                self._repo.record_scan_result(
                    document_id=doc.id,
                    scanner_name=scan_result.scanner_name,
                    scanner_version=scan_result.scanner_version,
                    signature_verified=False,
                    malware_detected=False,
                    result_code=scan_result.result_code,
                    commit=False,
                )
                self._repo.record_access_log(
                    document_id=doc.id,
                    document_id_snapshot=doc.id,
                    applicant_id_snapshot=applicant_id,
                    actor_user_id=principal.user.id,
                    action="UPLOAD",
                    outcome="ERROR",
                    ip_hash=principal.ip_hash,
                    commit=False,
                )
                self._audit.record(
                    action="DOCUMENT_SCAN_ERROR",
                    resource_type="DOCUMENT",
                    resource_id=doc.id,
                    outcome="ERROR",
                    actor_user_id=principal.user.id,
                    actor_role=",".join(sorted(principal.roles)) or None,
                    correlation_id=principal.correlation_id,
                    ip_hash=principal.ip_hash,
                    metadata={"filename": safe_filename, "details": scan_result.details},
                    commit=False,
                )
                self._db.commit()
            except Exception:
                self._db.rollback()
                raise

            raise AppError(
                code="SCANNER_ERROR",
                message="Document scanner unavailable; file quarantined and unavailable.",
                status_code=503,
            )

        # 6b. Asynchronous malware verdict pending (GuardDuty, ODR-008): keep the file in
        # quarantine, unavailable and undownloadable, until the worker resolves the verdict.
        if scan_result.outcome == ScanOutcome.PENDING:
            try:
                doc = self._repo.create_document(
                    applicant_id=applicant_id,
                    case_id=case_id,
                    document_request_id=document_request_id,
                    uploaded_by=principal.user.id,
                    original_filename=safe_filename,
                    storage_prefix="quarantine/",
                    object_key=object_uuid,
                    content_type=declared_mime,
                    file_size=file_size,
                    checksum=checksum,
                    document_category=category,
                    scan_status=DocScanStatus.SCANNING,
                    document_status=DocStatus.QUARANTINED,
                    is_client_visible=is_client_visible,
                    commit=False,
                )
                self._repo.create_version(
                    document_id=doc.id,
                    version_number=1,
                    storage_prefix="quarantine/",
                    object_key=object_uuid,
                    checksum=checksum,
                    file_size=file_size,
                    uploaded_by=principal.user.id,
                    original_filename=safe_filename,
                    content_type=declared_mime,
                    scan_status=DocScanStatus.SCANNING,
                    document_status=DocStatus.QUARANTINED,
                    commit=False,
                )
                self._repo.record_access_log(
                    document_id=doc.id,
                    document_id_snapshot=doc.id,
                    applicant_id_snapshot=applicant_id,
                    actor_user_id=principal.user.id,
                    action="UPLOAD",
                    outcome="PENDING_SCAN",
                    ip_hash=principal.ip_hash,
                    commit=False,
                )
                self._audit.record(
                    action="DOCUMENT_UPLOADED",
                    resource_type="DOCUMENT",
                    resource_id=doc.id,
                    outcome="SUCCESS",
                    actor_user_id=principal.user.id,
                    actor_role=",".join(sorted(principal.roles)) or None,
                    correlation_id=principal.correlation_id,
                    ip_hash=principal.ip_hash,
                    metadata={
                        "filename": safe_filename,
                        "file_size": file_size,
                        "checksum": checksum,
                        "scan_status": "PENDING",
                        "case_id": str(case_id) if case_id else None,
                    },
                    commit=False,
                )
                self._db.commit()
                self._db.refresh(doc)
                return doc
            except Exception:
                self._storage.delete(quarantine_key)
                self._db.rollback()
                raise

        # 7. Clean scan: promote to clean partition and mark AVAILABLE
        clean_key = f"clean/{object_uuid}"
        self._storage.move(quarantine_key, clean_key)

        try:
            doc = self._repo.create_document(
                applicant_id=applicant_id,
                case_id=case_id,
                document_request_id=document_request_id,
                uploaded_by=principal.user.id,
                original_filename=safe_filename,
                storage_prefix="clean/",
                object_key=object_uuid,
                content_type=declared_mime,
                file_size=file_size,
                checksum=checksum,
                document_category=category,
                scan_status=DocScanStatus.CLEAN,
                document_status=DocStatus.AVAILABLE,
                is_client_visible=is_client_visible,
                commit=False,
            )

            self._repo.create_version(
                document_id=doc.id,
                version_number=1,
                storage_prefix="clean/",
                object_key=object_uuid,
                checksum=checksum,
                file_size=file_size,
                uploaded_by=principal.user.id,
                original_filename=safe_filename,
                content_type=declared_mime,
                scan_status=DocScanStatus.CLEAN,
                document_status=DocStatus.AVAILABLE,
                commit=False,
            )

            self._repo.record_scan_result(
                document_id=doc.id,
                scanner_name=scan_result.scanner_name,
                scanner_version=scan_result.scanner_version,
                signature_verified=True,
                malware_detected=False,
                result_code="CLEAN",
                commit=False,
            )

            self._repo.record_access_log(
                document_id=doc.id,
                document_id_snapshot=doc.id,
                applicant_id_snapshot=applicant_id,
                actor_user_id=principal.user.id,
                action="UPLOAD",
                outcome="SUCCESS",
                ip_hash=principal.ip_hash,
                commit=False,
            )

            # Update document request if applicable
            if document_request_id is not None:
                doc_req = self._repo.get_document_request(document_request_id)
                if doc_req:
                    self._repo.update_document_request_status(
                        doc_req,
                        status=DocRequestStatus.RECEIVED,
                        commit=False,
                    )

            self._audit.record(
                action="DOCUMENT_UPLOADED",
                resource_type="DOCUMENT",
                resource_id=doc.id,
                outcome="SUCCESS",
                actor_user_id=principal.user.id,
                actor_role=",".join(sorted(principal.roles)) or None,
                correlation_id=principal.correlation_id,
                ip_hash=principal.ip_hash,
                metadata={
                    "filename": safe_filename,
                    "file_size": file_size,
                    "checksum": checksum,
                    "category": category.value if hasattr(category, "value") else str(category),
                    "case_id": str(case_id) if case_id else None,
                },
                commit=False,
            )

            self._db.commit()
            self._db.refresh(doc)
            return doc
        except Exception:
            # Compensating filesystem cleanup
            self._storage.delete(clean_key)
            self._db.rollback()
            raise

    def upload_new_version(
        self,
        *,
        document_id: UUID,
        file_bytes: bytes,
        filename: str,
        declared_mime: str,
        principal: AuthenticatedPrincipal,
    ) -> DocumentVersion:
        """Upload a new version of an existing document with scanning and versioning."""
        doc = self._repo.get_by_id(document_id)
        if not doc:
            raise AppError("DOCUMENT_NOT_FOUND", "Document not found.", 404)

        assigned_consultant_id = None
        if doc.case_id is not None:
            case = self._db.get(Case, doc.case_id)
            if case:
                assigned_consultant_id = case.assigned_consultant_id

        assert_applicant_access(
            self._db,
            principal,
            doc.applicant_id,
            assigned_consultant_id=assigned_consultant_id,
        )

        safe_filename = self._validate_filename(filename)
        file_size = len(file_bytes)
        settings = get_settings()

        if file_size == 0:
            raise AppError("FILE_EMPTY", "Uploaded file contains 0 bytes.", 400)
        if file_size > settings.max_upload_size_bytes:
            raise AppError(
                "FILE_TOO_LARGE",
                f"File exceeds maximum allowed size ({settings.max_upload_size_bytes} bytes).",
                413,
            )

        checksum = hashlib.sha256(file_bytes).hexdigest()
        object_uuid = uuid4().hex
        quarantine_key = f"quarantine/{object_uuid}"

        self._storage.save(quarantine_key, file_bytes, declared_mime)

        scan_result = self._scanner.scan_stream(
            io.BytesIO(file_bytes), safe_filename, declared_mime
        )

        if scan_result.outcome == ScanOutcome.PENDING:
            return self._create_pending_version(
                document_id=document_id,
                object_uuid=object_uuid,
                checksum=checksum,
                file_size=file_size,
                safe_filename=safe_filename,
                declared_mime=declared_mime,
                principal=principal,
            )

        if not scan_result.is_clean:
            rejected_key = f"rejected/{object_uuid}"
            self._storage.move(quarantine_key, rejected_key)
            raise AppError(
                "DOCUMENT_VALIDATION_FAILED",
                scan_result.details or "Version failed malware/signature scan.",
                422,
            )

        clean_key = f"clean/{object_uuid}"
        self._storage.move(quarantine_key, clean_key)

        try:
            # Concurrency control: acquire row-level lock on the parent document
            # with_for_update() serializes version allocation for this document_id
            locked_doc = self._db.scalar(
                select(Document).where(Document.id == document_id).with_for_update()
            )
            if not locked_doc:
                raise AppError("DOCUMENT_NOT_FOUND", "Document not found.", 404)

            # In read committed isolation, MAX(version_number) sees the newly committed versions
            next_version = self._repo.get_latest_version_number(locked_doc.id) + 1
            version = self._repo.create_version(
                document_id=locked_doc.id,
                version_number=next_version,
                storage_prefix="clean/",
                object_key=object_uuid,
                checksum=checksum,
                file_size=file_size,
                uploaded_by=principal.user.id,
                original_filename=safe_filename,
                content_type=declared_mime,
                scan_status=DocScanStatus.CLEAN,
                document_status=DocStatus.AVAILABLE,
                commit=False,
            )

            # Update master document pointer
            locked_doc.storage_prefix = "clean/"
            locked_doc.object_key = object_uuid
            locked_doc.checksum = checksum
            locked_doc.file_size = file_size
            locked_doc.original_filename = safe_filename
            locked_doc.content_type = declared_mime
            locked_doc.updated_at = datetime.now(UTC)

            self._repo.record_access_log(
                document_id=locked_doc.id,
                document_id_snapshot=locked_doc.id,
                applicant_id_snapshot=locked_doc.applicant_id,
                actor_user_id=principal.user.id,
                action="NEW_VERSION",
                outcome="SUCCESS",
                ip_hash=principal.ip_hash,
                commit=False,
            )

            self._audit.record(
                action="DOCUMENT_VERSION_CREATED",
                resource_type="DOCUMENT",
                resource_id=locked_doc.id,
                outcome="SUCCESS",
                actor_user_id=principal.user.id,
                actor_role=",".join(sorted(principal.roles)) or None,
                correlation_id=principal.correlation_id,
                ip_hash=principal.ip_hash,
                metadata={
                    "version_number": next_version,
                    "checksum": checksum,
                    "file_size": file_size,
                },
                commit=False,
            )

            self._db.commit()
            self._db.refresh(version)
            return version
        except IntegrityError as exc:
            self._db.rollback()
            with contextlib.suppress(Exception):
                self._storage.delete(clean_key)
            msg = (
                f"Concurrent version allocation conflict for document {document_id}; please retry."
            )
            raise AppError(
                code="VERSION_CONFLICT",
                message=msg,
                status_code=409,
            ) from exc
        except Exception:
            self._storage.delete(clean_key)
            self._db.rollback()
            raise

    def _create_pending_version(
        self,
        *,
        document_id: UUID,
        object_uuid: str,
        checksum: str,
        file_size: int,
        safe_filename: str,
        declared_mime: str,
        principal: AuthenticatedPrincipal,
    ) -> DocumentVersion:
        """Record a quarantined version awaiting its GuardDuty verdict (ODR-008).

        The master document keeps pointing at its current clean version until the
        worker promotes this one in `resolve_pending_scan`.
        """
        quarantine_key = f"quarantine/{object_uuid}"
        try:
            locked_doc = self._db.scalar(
                select(Document).where(Document.id == document_id).with_for_update()
            )
            if not locked_doc:
                raise AppError("DOCUMENT_NOT_FOUND", "Document not found.", 404)
            next_version = self._repo.get_latest_version_number(locked_doc.id) + 1
            version = self._repo.create_version(
                document_id=locked_doc.id,
                version_number=next_version,
                storage_prefix="quarantine/",
                object_key=object_uuid,
                checksum=checksum,
                file_size=file_size,
                uploaded_by=principal.user.id,
                original_filename=safe_filename,
                content_type=declared_mime,
                scan_status=DocScanStatus.SCANNING,
                document_status=DocStatus.QUARANTINED,
                commit=False,
            )
            self._audit.record(
                action="DOCUMENT_VERSION_CREATED",
                resource_type="DOCUMENT",
                resource_id=locked_doc.id,
                outcome="SUCCESS",
                actor_user_id=principal.user.id,
                actor_role=",".join(sorted(principal.roles)) or None,
                correlation_id=principal.correlation_id,
                ip_hash=principal.ip_hash,
                metadata={
                    "version_number": next_version,
                    "checksum": checksum,
                    "file_size": file_size,
                    "scan_status": "PENDING",
                },
                commit=False,
            )
            self._db.commit()
            self._db.refresh(version)
            return version
        except IntegrityError as exc:
            self._db.rollback()
            with contextlib.suppress(Exception):
                self._storage.delete(quarantine_key)
            raise AppError(
                code="VERSION_CONFLICT",
                message=f"Concurrent version allocation conflict for document {document_id}.",
                status_code=409,
            ) from exc
        except Exception:
            with contextlib.suppress(Exception):
                self._storage.delete(quarantine_key)
            self._db.rollback()
            raise

    def resolve_pending_scan(
        self,
        version_id: UUID,
        verdict: Verdict,
        *,
        raw_status: str | None = None,
    ) -> DocScanStatus:
        """Finalise a quarantined version once its asynchronous malware verdict is known.

        Called by the worker (system actor). Only an explicit CLEAN verdict promotes the
        object to `clean/` and makes it available; INFECTED moves it to `rejected/`;
        FAILED (or timeout) keeps it quarantined as SCAN_ERROR. Idempotent: versions no
        longer in SCANNING are left untouched.
        """
        version = self._db.scalar(
            select(DocumentVersion).where(DocumentVersion.id == version_id).with_for_update()
        )
        if version is None or version.scan_status != DocScanStatus.SCANNING:
            return version.scan_status if version else DocScanStatus.SCAN_ERROR
        doc = self._db.scalar(
            select(Document).where(Document.id == version.document_id).with_for_update()
        )
        if doc is None:  # pragma: no cover - FK guarantees presence
            raise AppError("DOCUMENT_NOT_FOUND", "Document not found.", 404)

        key = version.object_key
        is_first_version = doc.object_key == key
        moved_to: str | None = None
        try:
            if verdict == Verdict.CLEAN:
                self._storage.move(f"quarantine/{key}", f"clean/{key}")
                moved_to = f"clean/{key}"
                version.storage_prefix = "clean/"
                version.scan_status = DocScanStatus.CLEAN
                version.document_status = DocStatus.AVAILABLE
                if is_first_version:
                    doc.storage_prefix = "clean/"
                    doc.scan_status = DocScanStatus.CLEAN
                    doc.document_status = DocStatus.AVAILABLE
                    if doc.document_request_id is not None:
                        doc_req = self._repo.get_document_request(doc.document_request_id)
                        if doc_req:
                            self._repo.update_document_request_status(
                                doc_req, status=DocRequestStatus.RECEIVED, commit=False
                            )
                else:
                    # Promote only if no newer version is already the master.
                    current = self._db.scalar(
                        select(DocumentVersion.version_number).where(
                            DocumentVersion.document_id == doc.id,
                            DocumentVersion.object_key == doc.object_key,
                        )
                    )
                    if current is None or version.version_number > current:
                        doc.storage_prefix = "clean/"
                        doc.object_key = key
                        doc.checksum = version.checksum
                        doc.file_size = version.file_size
                        if version.original_filename:
                            doc.original_filename = version.original_filename
                        if version.content_type:
                            doc.content_type = version.content_type
                doc.updated_at = datetime.now(UTC)
                new_status = DocScanStatus.CLEAN
                action, outcome = "DOCUMENT_SCAN_CLEAN", "SUCCESS"
            elif verdict == Verdict.INFECTED:
                self._storage.move(f"quarantine/{key}", f"rejected/{key}")
                moved_to = f"rejected/{key}"
                version.storage_prefix = "rejected/"
                version.scan_status = DocScanStatus.INFECTED
                version.document_status = DocStatus.QUARANTINED
                if is_first_version:
                    doc.storage_prefix = "rejected/"
                    doc.scan_status = DocScanStatus.INFECTED
                    doc.document_status = DocStatus.QUARANTINED
                    doc.is_client_visible = False
                new_status = DocScanStatus.INFECTED
                action, outcome = "DOCUMENT_MALWARE_DETECTED", "DENY"
            else:
                version.scan_status = DocScanStatus.SCAN_ERROR
                if is_first_version:
                    doc.scan_status = DocScanStatus.SCAN_ERROR
                    doc.is_client_visible = False
                new_status = DocScanStatus.SCAN_ERROR
                action, outcome = "DOCUMENT_SCAN_ERROR", "ERROR"

            self._repo.record_scan_result(
                document_id=doc.id,
                scanner_name=GUARDDUTY_SCANNER_NAME,
                scanner_version=None,
                signature_verified=True,
                malware_detected=verdict == Verdict.INFECTED,
                result_code=raw_status or verdict.value,
                commit=False,
            )
            self._audit.record(
                action=action,
                resource_type="DOCUMENT",
                resource_id=doc.id,
                outcome=outcome,
                metadata={
                    "version_number": version.version_number,
                    "verdict": verdict.value,
                    "guardduty_status": raw_status,
                },
                commit=False,
            )
            self._db.commit()
            return new_status
        except Exception:
            self._db.rollback()
            if moved_to is not None:
                # Put the object back so a retry sees a consistent state.
                with contextlib.suppress(Exception):
                    self._storage.move(moved_to, f"quarantine/{key}")
            raise

    def sweep_pending_scans(
        self,
        reader: VerdictReader,
        *,
        batch_size: int = 20,
        now: datetime | None = None,
    ) -> dict[str, int]:
        """Resolve quarantined versions whose GuardDuty verdict has arrived (worker)."""
        current = now or datetime.now(UTC)
        timeout = timedelta(minutes=get_settings().async_scan_timeout_minutes)
        pending = list(
            self._db.scalars(
                select(DocumentVersion)
                .where(DocumentVersion.scan_status == DocScanStatus.SCANNING)
                .order_by(DocumentVersion.created_at.asc())
                .limit(batch_size)
            )
        )
        stats = {"clean": 0, "infected": 0, "failed": 0, "waiting": 0, "errors": 0}
        for version in pending:
            try:
                result = reader.read(f"quarantine/{version.object_key}")
                verdict, raw = result.verdict, result.raw_status
            except FileNotFoundError:
                verdict, raw = Verdict.FAILED, "OBJECT_MISSING"
            if verdict == Verdict.PENDING:
                if current - version.created_at < timeout:
                    stats["waiting"] += 1
                    continue
                verdict, raw = Verdict.FAILED, "TIMEOUT"
            try:
                status = self.resolve_pending_scan(version.id, verdict, raw_status=raw)
            except Exception:  # one bad object must not stop the sweep; retried next run
                self._db.rollback()
                logger.exception("Pending scan resolution failed for version %s", version.id)
                stats["errors"] += 1
                continue
            key = {
                DocScanStatus.CLEAN: "clean",
                DocScanStatus.INFECTED: "infected",
            }.get(status, "failed")
            stats[key] += 1
        return stats

    def get_document(
        self,
        document_id: UUID,
        principal: AuthenticatedPrincipal,
    ) -> Document:
        """Retrieve authorized document metadata."""
        doc = self._repo.get_by_id(document_id)
        if not doc:
            raise AppError("DOCUMENT_NOT_FOUND", "Document not found.", 404)

        assigned_consultant_id = None
        if doc.case_id is not None:
            case = self._db.get(Case, doc.case_id)
            if case:
                assigned_consultant_id = case.assigned_consultant_id

        assert_applicant_access(
            self._db,
            principal,
            doc.applicant_id,
            assigned_consultant_id=assigned_consultant_id,
        )

        # Applicant cannot view internal-only documents
        if "applicant" in principal.roles and not doc.is_client_visible:
            raise AppError("DOCUMENT_NOT_FOUND", "Document not found.", 404)

        return doc

    def download_document(
        self,
        document_id: UUID,
        principal: AuthenticatedPrincipal,
        version_number: int | None = None,
    ) -> tuple[BinaryIO, str, str, int]:
        """Authorize and stream document bytes for download.

        Returns tuple: (stream, original_filename, content_type, file_size).
        """
        doc = self._repo.get_by_id(document_id)
        if not doc:
            raise AppError("DOCUMENT_NOT_FOUND", "Document not found.", 404)

        assigned_consultant_id = None
        if doc.case_id is not None:
            case = self._db.get(Case, doc.case_id)
            if case:
                assigned_consultant_id = case.assigned_consultant_id

        # 1. Authorization check
        try:
            assert_applicant_access(
                self._db,
                principal,
                doc.applicant_id,
                assigned_consultant_id=assigned_consultant_id,
            )
            if "applicant" in principal.roles and not doc.is_client_visible:
                raise AppError("FORBIDDEN", "Access denied.", 403)
        except AppError:
            self._repo.record_access_log(
                document_id=doc.id,
                document_id_snapshot=doc.id,
                applicant_id_snapshot=doc.applicant_id,
                actor_user_id=principal.user.id,
                action="DOWNLOAD_DENIED",
                outcome="DENIED",
                ip_hash=principal.ip_hash,
                commit=True,
            )
            raise

        # 2. Availability check: Non-AVAILABLE documents CANNOT be downloaded
        target_storage_prefix = doc.storage_prefix
        target_object_key = doc.object_key
        target_file_size = doc.file_size
        target_content_type = doc.content_type
        target_filename = doc.original_filename
        target_checksum = doc.checksum or ""
        target_version_number = self._repo.get_latest_version_number(doc.id) or 1

        if version_number is not None:
            v_match = None
            for v in self._repo.list_versions(doc.id):
                if v.version_number == version_number:
                    v_match = v
                    break
            if not v_match:
                raise AppError("VERSION_NOT_FOUND", f"Version {version_number} not found.", 404)
            if (
                v_match.document_status != DocStatus.AVAILABLE
                or v_match.scan_status != DocScanStatus.CLEAN
            ):
                raise AppError(
                    "DOCUMENT_UNAVAILABLE",
                    "Requested version is quarantined or failed validation.",
                    403,
                )
            target_storage_prefix = v_match.storage_prefix
            target_object_key = v_match.object_key
            target_file_size = v_match.file_size
            target_content_type = v_match.content_type or target_content_type
            target_filename = v_match.original_filename or target_filename
            target_checksum = v_match.checksum
            target_version_number = v_match.version_number
        else:
            if doc.document_status != DocStatus.AVAILABLE or doc.scan_status != DocScanStatus.CLEAN:
                self._repo.record_access_log(
                    document_id=doc.id,
                    document_id_snapshot=doc.id,
                    applicant_id_snapshot=doc.applicant_id,
                    actor_user_id=principal.user.id,
                    action="DOWNLOAD_REJECTED",
                    outcome="DENIED",
                    ip_hash=principal.ip_hash,
                    commit=True,
                )
                raise AppError(
                    "DOCUMENT_UNAVAILABLE",
                    "Document is quarantined or pending scan; download disallowed.",
                    403,
                )

        # 3. Retrieve stream from storage provider
        full_key = f"{target_storage_prefix}{target_object_key}"
        try:
            stream = self._storage.get(full_key)
        except FileNotFoundError as exc:
            raise AppError("STORAGE_OBJECT_MISSING", "Storage object missing.", 500) from exc

        # 4. Record successful access log and audit event
        try:
            self._repo.record_access_log(
                document_id=doc.id,
                document_id_snapshot=doc.id,
                applicant_id_snapshot=doc.applicant_id,
                actor_user_id=principal.user.id,
                action="DOWNLOAD",
                outcome="SUCCESS",
                ip_hash=principal.ip_hash,
                commit=False,
            )
            self._audit.record(
                action="DOCUMENT_DOWNLOADED",
                resource_type="DOCUMENT",
                resource_id=doc.id,
                outcome="SUCCESS",
                actor_user_id=principal.user.id,
                actor_role=",".join(sorted(principal.roles)) or None,
                correlation_id=principal.correlation_id,
                ip_hash=principal.ip_hash,
                metadata={
                    "filename": target_filename,
                    "version_number": target_version_number,
                    "checksum": target_checksum,
                },
                commit=False,
            )
            self._db.commit()
        except Exception:
            self._db.rollback()
            # If audit fails, close stream and fail closed
            stream.close()
            raise

        return stream, target_filename, target_content_type, target_file_size

    def list_documents_for_applicant(
        self,
        principal: AuthenticatedPrincipal,
        *,
        case_id: UUID | None = None,
        category: DocCategory | None = None,
    ) -> list[Document]:
        if principal.applicant_id is None:
            return []

        return self._repo.list_documents(
            applicant_id=principal.applicant_id,
            case_id=case_id,
            client_visible_only=True,
            category=category,
        )

    def list_documents_for_admin(
        self,
        principal: AuthenticatedPrincipal,
        *,
        applicant_id: UUID | None = None,
        case_id: UUID | None = None,
        category: DocCategory | None = None,
        status: DocStatus | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> list[Document]:
        target_case_id = case_id
        target_case_ids: list[UUID] | None = None

        # Consultant assignment filter
        if "consultant" in principal.roles and "super_admin" not in principal.roles:
            if case_id is not None:
                # 1. Load requested case
                case = self._db.get(Case, case_id)
                if not case:
                    raise AppError("CASE_NOT_FOUND", "Case not found.", 404)
                # 2. Verify assignment
                if case.assigned_consultant_id != principal.user.id:
                    raise AppError("FORBIDDEN", "You are not assigned to this case.", 403)
                # 3. If applicant_id was supplied, verify it matches the case's applicant_id
                if applicant_id is not None and case.applicant_id != applicant_id:
                    return []
                target_case_id = case.id
            else:
                # Consultant omitted case_id: retrieve complete set of case IDs
                # assigned to authenticated consultant
                assigned_cases_query = select(Case.id, Case.applicant_id).where(
                    Case.assigned_consultant_id == principal.user.id
                )
                assigned_rows = self._db.execute(assigned_cases_query).all()
                if not assigned_rows:
                    return []

                if applicant_id is not None:
                    applicant_case_ids = [row[0] for row in assigned_rows if row[1] == applicant_id]
                    if not applicant_case_ids:
                        return []
                    target_case_ids = applicant_case_ids
                else:
                    target_case_ids = [row[0] for row in assigned_rows]

        return self._repo.list_documents(
            applicant_id=applicant_id,
            case_id=target_case_id,
            case_ids=target_case_ids,
            client_visible_only=False,
            category=category,
            status=status,
            limit=limit,
            offset=offset,
        )

    # Document requests
    def create_document_request(
        self,
        *,
        applicant_id: UUID,
        category: DocCategory,
        title: str,
        principal: AuthenticatedPrincipal,
        case_id: UUID | None = None,
        instructions: str | None = None,
        due_at: datetime | None = None,
    ) -> DocumentRequest:
        applicant = self._db.get(Applicant, applicant_id)
        if not applicant:
            raise AppError("APPLICANT_NOT_FOUND", "Applicant not found.", 404)

        if case_id is not None:
            case = self._db.get(Case, case_id)
            if not case or case.applicant_id != applicant_id:
                raise AppError(
                    "INVALID_CASE_ASSOCIATION", "Case does not belong to applicant.", 400
                )

        # Consultants may only request documents for applicants on their assigned cases.
        self._assert_request_scope(principal, applicant_id=applicant_id, case_id=case_id)

        req = self._repo.create_document_request(
            applicant_id=applicant_id,
            requested_by_user_id=principal.user.id,
            category=category,
            title=title,
            case_id=case_id,
            instructions=instructions,
            due_at=due_at,
            commit=False,
        )

        self._audit.record(
            action="DOCUMENT_REQUEST_CREATED",
            resource_type="DOCUMENT_REQUEST",
            resource_id=req.id,
            outcome="SUCCESS",
            actor_user_id=principal.user.id,
            actor_role=",".join(sorted(principal.roles)) or None,
            correlation_id=principal.correlation_id,
            ip_hash=principal.ip_hash,
            metadata={
                "title": title,
                "category": category.value,
                "applicant_id": str(applicant_id),
            },
            commit=False,
        )

        # Enqueue transactional outbox notification
        self._notification_service.enqueue_email_notification(
            recipient_email=applicant.email_normalized,
            recipient_name=applicant.full_name,
            template_code="DOCUMENT_REQUESTED",
            template_context={
                "document_title": title,
                "applicant_name": applicant.full_name,
                "category": category.value,
                "instructions": instructions
                or "Please upload the requested document via the portal.",
                "portal_url": build_public_url("portal"),
            },
            user_id=applicant.user_id or principal.user.id,
            applicant_id=applicant.id,
        )

        self._db.commit()
        return req

    def _consultant_assigned_cases(
        self, principal: AuthenticatedPrincipal
    ) -> list[tuple[UUID, UUID]]:
        """Return (case_id, applicant_id) pairs assigned to a consultant principal."""
        rows = self._db.execute(
            select(Case.id, Case.applicant_id).where(
                Case.assigned_consultant_id == principal.user.id
            )
        ).all()
        return [(row[0], row[1]) for row in rows]

    @staticmethod
    def _is_scoped_consultant(principal: AuthenticatedPrincipal) -> bool:
        return "consultant" in principal.roles and "super_admin" not in principal.roles

    def _assert_request_scope(
        self,
        principal: AuthenticatedPrincipal,
        *,
        applicant_id: UUID,
        case_id: UUID | None,
    ) -> None:
        """Enforce applicant ownership / consultant case assignment for document requests."""
        assigned_consultant_id: UUID | None = None
        if self._is_scoped_consultant(principal):
            assigned = self._consultant_assigned_cases(principal)
            if case_id is not None:
                in_scope = any(cid == case_id for cid, _ in assigned)
            else:
                in_scope = any(aid == applicant_id for _, aid in assigned)
            if in_scope:
                assigned_consultant_id = principal.user.id
        elif case_id is not None:
            case = self._db.get(Case, case_id)
            assigned_consultant_id = case.assigned_consultant_id if case else None

        assert_applicant_access(
            self._db,
            principal,
            applicant_id,
            assigned_consultant_id=assigned_consultant_id,
        )

    def list_document_requests(
        self,
        principal: AuthenticatedPrincipal,
        *,
        applicant_id: UUID | None = None,
        case_id: UUID | None = None,
    ) -> list[DocumentRequest]:
        target_applicant_id = applicant_id
        if "applicant" in principal.roles:
            target_applicant_id = principal.applicant_id

        requests = self._repo.list_document_requests(
            applicant_id=target_applicant_id,
            case_id=case_id,
        )

        if self._is_scoped_consultant(principal):
            assigned = self._consultant_assigned_cases(principal)
            case_ids = {cid for cid, _ in assigned}
            applicant_ids = {aid for _, aid in assigned}
            requests = [
                r
                for r in requests
                if (r.case_id in case_ids)
                or (r.case_id is None and r.applicant_id in applicant_ids)
            ]
        return requests

    def review_document_request(
        self,
        request_id: UUID,
        *,
        decision: DocRequestStatus,
        principal: AuthenticatedPrincipal,
        rejection_reason: str | None = None,
    ) -> DocumentRequest:
        """Accept or reject a received document request (staff only, assignment-scoped)."""
        if decision not in (DocRequestStatus.ACCEPTED, DocRequestStatus.REJECTED):
            raise AppError("INVALID_DECISION", "Decision must be ACCEPTED or REJECTED.", 400)

        req = self._repo.get_document_request(request_id)
        if req is None:
            raise AppError("DOCUMENT_REQUEST_NOT_FOUND", "Document request not found.", 404)

        self._assert_request_scope(principal, applicant_id=req.applicant_id, case_id=req.case_id)

        if req.status != DocRequestStatus.RECEIVED:
            raise AppError(
                "INVALID_REQUEST_STATE",
                "Only requests with a received upload can be reviewed.",
                409,
            )

        reason = (rejection_reason or "").strip() or None
        if decision == DocRequestStatus.REJECTED and reason is None:
            raise AppError("REJECTION_REASON_REQUIRED", "A reason is required when rejecting.", 400)

        self._repo.update_document_request_status(
            req,
            status=decision,
            rejection_reason=reason if decision == DocRequestStatus.REJECTED else None,
            commit=False,
        )
        self._audit.record(
            action="DOCUMENT_REQUEST_REVIEWED",
            resource_type="DOCUMENT_REQUEST",
            resource_id=req.id,
            outcome="SUCCESS",
            actor_user_id=principal.user.id,
            actor_role=",".join(sorted(principal.roles)) or None,
            correlation_id=principal.correlation_id,
            ip_hash=principal.ip_hash,
            metadata={"decision": decision.value, "applicant_id": str(req.applicant_id)},
            commit=False,
        )
        self._db.commit()
        self._db.refresh(req)
        return req
