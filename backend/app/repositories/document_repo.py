from collections.abc import Sequence
from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.documents import (
    Document,
    DocumentAccessLog,
    DocumentRequest,
    DocumentScanResult,
    DocumentVersion,
)
from app.models.enums import DocCategory, DocRequestStatus, DocScanStatus, DocStatus


class DocumentRepository:
    """Data-access repository for Documents, Versions, Scan Results, and Requests."""

    def __init__(self, db: Session) -> None:
        self._db = db

    def get_by_id(self, document_id: UUID) -> Document | None:
        return self._db.get(Document, document_id)

    def get_by_object_key(self, object_key: str) -> Document | None:
        return self._db.scalar(select(Document).where(Document.object_key == object_key))

    def create_document(
        self,
        *,
        applicant_id: UUID,
        uploaded_by: UUID,
        original_filename: str,
        storage_prefix: str,
        object_key: str,
        content_type: str,
        file_size: int,
        checksum: str,
        document_category: DocCategory,
        case_id: UUID | None = None,
        document_request_id: UUID | None = None,
        scan_status: DocScanStatus = DocScanStatus.PENDING_UPLOAD,
        document_status: DocStatus = DocStatus.QUARANTINED,
        is_client_visible: bool = True,
        legal_hold: bool = False,
        retention_until: datetime | None = None,
        commit: bool = True,
    ) -> Document:
        doc = Document(
            applicant_id=applicant_id,
            case_id=case_id,
            document_request_id=document_request_id,
            uploaded_by=uploaded_by,
            original_filename=original_filename,
            storage_prefix=storage_prefix,
            object_key=object_key,
            content_type=content_type,
            file_size=file_size,
            checksum=checksum,
            document_category=document_category,
            scan_status=scan_status,
            document_status=document_status,
            is_client_visible=is_client_visible,
            legal_hold=legal_hold,
            retention_until=retention_until,
        )
        self._db.add(doc)
        if commit:
            self._db.commit()
            self._db.refresh(doc)
        else:
            self._db.flush()
        return doc

    def update_document(
        self,
        document: Document,
        *,
        storage_prefix: str | None = None,
        scan_status: DocScanStatus | None = None,
        document_status: DocStatus | None = None,
        is_client_visible: bool | None = None,
        legal_hold: bool | None = None,
        retention_until: datetime | None = None,
        commit: bool = True,
    ) -> Document:
        if storage_prefix is not None:
            document.storage_prefix = storage_prefix
        if scan_status is not None:
            document.scan_status = scan_status
        if document_status is not None:
            document.document_status = document_status
        if is_client_visible is not None:
            document.is_client_visible = is_client_visible
        if legal_hold is not None:
            document.legal_hold = legal_hold
        if retention_until is not None:
            document.retention_until = retention_until
        document.updated_at = datetime.now(UTC)

        if commit:
            self._db.commit()
            self._db.refresh(document)
        else:
            self._db.flush()
        return document

    # Versions
    def create_version(
        self,
        *,
        document_id: UUID,
        version_number: int,
        storage_prefix: str,
        object_key: str,
        checksum: str,
        file_size: int,
        uploaded_by: UUID,
        scan_status: DocScanStatus = DocScanStatus.PENDING_UPLOAD,
        document_status: DocStatus = DocStatus.QUARANTINED,
        original_filename: str | None = None,
        content_type: str | None = None,
        commit: bool = True,
    ) -> DocumentVersion:
        version = DocumentVersion(
            document_id=document_id,
            version_number=version_number,
            storage_prefix=storage_prefix,
            object_key=object_key,
            checksum=checksum,
            file_size=file_size,
            original_filename=original_filename,
            content_type=content_type,
            scan_status=scan_status,
            document_status=document_status,
            uploaded_by=uploaded_by,
        )
        self._db.add(version)
        if commit:
            self._db.commit()
            self._db.refresh(version)
        else:
            self._db.flush()
        return version

    def get_latest_version_number(self, document_id: UUID) -> int:
        query = select(func.max(DocumentVersion.version_number)).where(
            DocumentVersion.document_id == document_id
        )
        return self._db.scalar(query) or 0

    def list_versions(self, document_id: UUID) -> list[DocumentVersion]:
        query = (
            select(DocumentVersion)
            .where(DocumentVersion.document_id == document_id)
            .order_by(DocumentVersion.version_number.desc())
        )
        return list(self._db.scalars(query).all())

    # Scan results
    def record_scan_result(
        self,
        *,
        document_id: UUID,
        scanner_name: str,
        scanner_version: str | None,
        signature_verified: bool,
        malware_detected: bool,
        result_code: str,
        commit: bool = True,
    ) -> DocumentScanResult:
        result = DocumentScanResult(
            document_id=document_id,
            scanner_name=scanner_name,
            scanner_version=scanner_version,
            signature_verified=signature_verified,
            malware_detected=malware_detected,
            result_code=result_code,
        )
        self._db.add(result)
        if commit:
            self._db.commit()
            self._db.refresh(result)
        else:
            self._db.flush()
        return result

    def list_scan_results(self, document_id: UUID) -> list[DocumentScanResult]:
        query = (
            select(DocumentScanResult)
            .where(DocumentScanResult.document_id == document_id)
            .order_by(DocumentScanResult.scanned_at.desc())
        )
        return list(self._db.scalars(query).all())

    # Access logs
    def record_access_log(
        self,
        *,
        document_id: UUID | None,
        document_id_snapshot: UUID,
        applicant_id_snapshot: UUID | None,
        actor_user_id: UUID,
        action: str,
        outcome: str,
        ip_hash: str | None = None,
        commit: bool = True,
    ) -> DocumentAccessLog:
        log = DocumentAccessLog(
            document_id=document_id,
            document_id_snapshot=document_id_snapshot,
            applicant_id_snapshot=applicant_id_snapshot,
            actor_user_id=actor_user_id,
            action=action,
            outcome=outcome,
            ip_hash=ip_hash,
        )
        self._db.add(log)
        if commit:
            self._db.commit()
            self._db.refresh(log)
        else:
            self._db.flush()
        return log

    # Document listing
    def list_documents(
        self,
        *,
        applicant_id: UUID | None = None,
        case_id: UUID | None = None,
        case_ids: Sequence[UUID] | None = None,
        client_visible_only: bool = False,
        category: DocCategory | None = None,
        status: DocStatus | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> list[Document]:
        query = select(Document).order_by(Document.created_at.desc())
        if applicant_id is not None:
            query = query.where(Document.applicant_id == applicant_id)
        if case_id is not None:
            query = query.where(Document.case_id == case_id)
        elif case_ids is not None:
            query = query.where(Document.case_id.in_(case_ids))
        if client_visible_only:
            query = query.where(Document.is_client_visible.is_(True))
        if category is not None:
            query = query.where(Document.document_category == category)
        if status is not None:
            query = query.where(Document.document_status == status)

        query = query.limit(limit).offset(offset)
        return list(self._db.scalars(query).all())

    # Document requests
    def create_document_request(
        self,
        *,
        applicant_id: UUID,
        requested_by_user_id: UUID,
        category: DocCategory,
        title: str,
        case_id: UUID | None = None,
        instructions: str | None = None,
        due_at: datetime | None = None,
        commit: bool = True,
    ) -> DocumentRequest:
        req = DocumentRequest(
            applicant_id=applicant_id,
            case_id=case_id,
            requested_by_user_id=requested_by_user_id,
            category=category,
            title=title,
            instructions=instructions,
            due_at=due_at,
            status=DocRequestStatus.REQUESTED,
        )
        self._db.add(req)
        if commit:
            self._db.commit()
            self._db.refresh(req)
        else:
            self._db.flush()
        return req

    def get_document_request(self, request_id: UUID) -> DocumentRequest | None:
        return self._db.get(DocumentRequest, request_id)

    def list_document_requests(
        self,
        *,
        applicant_id: UUID | None = None,
        case_id: UUID | None = None,
        status: DocRequestStatus | None = None,
    ) -> list[DocumentRequest]:
        query = select(DocumentRequest).order_by(DocumentRequest.created_at.desc())
        if applicant_id is not None:
            query = query.where(DocumentRequest.applicant_id == applicant_id)
        if case_id is not None:
            query = query.where(DocumentRequest.case_id == case_id)
        if status is not None:
            query = query.where(DocumentRequest.status == status)
        return list(self._db.scalars(query).all())

    def update_document_request_status(
        self,
        request: DocumentRequest,
        status: DocRequestStatus,
        rejection_reason: str | None = None,
        commit: bool = True,
    ) -> DocumentRequest:
        request.status = status
        if rejection_reason is not None:
            request.rejection_reason = rejection_reason
        request.updated_at = datetime.now(UTC)
        if commit:
            self._db.commit()
            self._db.refresh(request)
        else:
            self._db.flush()
        return request
