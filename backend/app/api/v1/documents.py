from typing import Annotated
from uuid import UUID

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    Query,
    UploadFile,
    status,
)
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.filenames import content_disposition
from app.db.session import get_db
from app.models.enums import DocCategory, DocStatus
from app.schemas.documents import (
    DocumentDetailResponse,
    DocumentRequestCreateRequest,
    DocumentRequestResponse,
    DocumentRequestReviewRequest,
    DocumentResponse,
    DocumentScanResultResponse,
    DocumentVersionResponse,
)
from app.security.rate_limit import RateLimiter
from app.security.rbac import (
    AuthenticatedPrincipal,
    require_csrf,
    require_permission,
    require_staff_role,
)
from app.services.document_service import DocumentService

applicant_documents_router = APIRouter(prefix="/applicant/documents", tags=["Applicant Documents"])
admin_documents_router = APIRouter(
    prefix="/admin/documents",
    tags=["Admin Documents"],
    dependencies=[Depends(require_staff_role)],
)


async def _read_bounded_upload_file(file: UploadFile, max_bytes: int) -> bytes:
    """Read upload file stream in bounded chunks, aborting early if max_bytes is exceeded."""
    chunks: list[bytes] = []
    total_bytes = 0
    chunk_size = 64 * 1024  # 64 KB chunks
    while True:
        chunk = await file.read(chunk_size)
        if not chunk:
            break
        total_bytes += len(chunk)
        if total_bytes > max_bytes:
            from app.core.exceptions import AppError

            raise AppError(
                "FILE_TOO_LARGE",
                f"File exceeds maximum allowed size ({max_bytes} bytes).",
                413,
            )
        chunks.append(chunk)
    return b"".join(chunks)


# ---------------------------------------------------------------------------
# Applicant Document Endpoints
# ---------------------------------------------------------------------------


@applicant_documents_router.post(
    "/upload",
    response_model=DocumentResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Upload document (applicant)",
)
async def applicant_upload_document(
    file: Annotated[UploadFile, File(description="Document binary file to upload")],
    category: Annotated[DocCategory, Form()],
    principal: Annotated[AuthenticatedPrincipal, Depends(require_permission("document:upload"))],
    _: Annotated[AuthenticatedPrincipal, Depends(require_csrf)],
    db: Annotated[Session, Depends(get_db)],
    case_id: Annotated[UUID | None, Form()] = None,
    document_request_id: Annotated[UUID | None, Form()] = None,
) -> DocumentResponse:
    RateLimiter(db).hit(("document_upload:user", str(principal.user.id)))
    if principal.applicant_id is None:
        from app.core.exceptions import AppError

        raise AppError("APPLICANT_REQUIRED", "Only applicants can upload via this endpoint.", 403)

    settings = get_settings()
    file_bytes = await _read_bounded_upload_file(file, settings.max_upload_size_bytes)
    filename = file.filename or "upload.bin"
    mime_type = file.content_type or "application/octet-stream"

    service = DocumentService(db)
    doc = service.upload_document(
        file_bytes=file_bytes,
        filename=filename,
        declared_mime=mime_type,
        applicant_id=principal.applicant_id,
        category=category,
        principal=principal,
        case_id=case_id,
        document_request_id=document_request_id,
        is_client_visible=True,
    )
    return DocumentResponse.model_validate(doc)


@applicant_documents_router.post(
    "/{document_id}/versions",
    response_model=DocumentVersionResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Upload new document version (applicant)",
)
async def applicant_upload_new_version(
    document_id: UUID,
    file: Annotated[UploadFile, File(description="Replacement document version")],
    principal: Annotated[AuthenticatedPrincipal, Depends(require_permission("document:upload"))],
    _: Annotated[AuthenticatedPrincipal, Depends(require_csrf)],
    db: Annotated[Session, Depends(get_db)],
) -> DocumentVersionResponse:
    RateLimiter(db).hit(("document_upload:user", str(principal.user.id)))
    settings = get_settings()
    file_bytes = await _read_bounded_upload_file(file, settings.max_upload_size_bytes)
    filename = file.filename or "version.bin"
    mime_type = file.content_type or "application/octet-stream"

    service = DocumentService(db)
    version = service.upload_new_version(
        document_id=document_id,
        file_bytes=file_bytes,
        filename=filename,
        declared_mime=mime_type,
        principal=principal,
    )
    return DocumentVersionResponse.model_validate(version)


@applicant_documents_router.get(
    "",
    response_model=list[DocumentResponse],
    summary="List applicant documents",
)
def list_applicant_documents(
    principal: Annotated[AuthenticatedPrincipal, Depends(require_permission("document:read"))],
    db: Annotated[Session, Depends(get_db)],
    case_id: Annotated[UUID | None, Query()] = None,
    category: Annotated[DocCategory | None, Query()] = None,
) -> list[DocumentResponse]:
    service = DocumentService(db)
    docs = service.list_documents_for_applicant(
        principal=principal,
        case_id=case_id,
        category=category,
    )
    return [DocumentResponse.model_validate(d) for d in docs]


@applicant_documents_router.get(
    "/requests",
    response_model=list[DocumentRequestResponse],
    summary="List document requests for applicant",
)
def list_applicant_document_requests(
    principal: Annotated[AuthenticatedPrincipal, Depends(require_permission("document:read"))],
    db: Annotated[Session, Depends(get_db)],
    case_id: Annotated[UUID | None, Query()] = None,
) -> list[DocumentRequestResponse]:
    service = DocumentService(db)
    reqs = service.list_document_requests(principal=principal, case_id=case_id)
    return [DocumentRequestResponse.model_validate(r) for r in reqs]


@applicant_documents_router.get(
    "/{document_id}",
    response_model=DocumentResponse,
    summary="Get document metadata (applicant)",
)
def get_applicant_document_metadata(
    document_id: UUID,
    principal: Annotated[AuthenticatedPrincipal, Depends(require_permission("document:read"))],
    db: Annotated[Session, Depends(get_db)],
) -> DocumentResponse:
    service = DocumentService(db)
    doc = service.get_document(document_id, principal)
    return DocumentResponse.model_validate(doc)


@applicant_documents_router.get(
    "/{document_id}/download",
    summary="Download document (applicant)",
)
def download_applicant_document(
    document_id: UUID,
    principal: Annotated[AuthenticatedPrincipal, Depends(require_permission("document:download"))],
    db: Annotated[Session, Depends(get_db)],
    version: Annotated[int | None, Query()] = None,
) -> StreamingResponse:
    service = DocumentService(db)
    stream, filename, content_type, file_size = service.download_document(
        document_id=document_id,
        principal=principal,
        version_number=version,
    )

    headers = {
        "Content-Disposition": content_disposition(filename),
        "Content-Length": str(file_size),
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store, no-cache, must-revalidate",
        "Pragma": "no-cache",
    }
    return StreamingResponse(stream, media_type=content_type, headers=headers)


# ---------------------------------------------------------------------------
# Admin Document Endpoints
# ---------------------------------------------------------------------------


@admin_documents_router.get(
    "",
    response_model=list[DocumentResponse],
    summary="List documents (admin)",
)
def list_admin_documents(
    principal: Annotated[AuthenticatedPrincipal, Depends(require_permission("document:read"))],
    db: Annotated[Session, Depends(get_db)],
    applicant_id: Annotated[UUID | None, Query()] = None,
    case_id: Annotated[UUID | None, Query()] = None,
    category: Annotated[DocCategory | None, Query()] = None,
    doc_status: Annotated[DocStatus | None, Query(alias="status")] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> list[DocumentResponse]:
    service = DocumentService(db)
    docs = service.list_documents_for_admin(
        principal=principal,
        applicant_id=applicant_id,
        case_id=case_id,
        category=category,
        status=doc_status,
        limit=limit,
        offset=offset,
    )
    return [DocumentResponse.model_validate(d) for d in docs]


@admin_documents_router.get(
    "/requests",
    response_model=list[DocumentRequestResponse],
    summary="List document requests (admin)",
)
def list_admin_document_requests(
    principal: Annotated[AuthenticatedPrincipal, Depends(require_permission("document:read"))],
    db: Annotated[Session, Depends(get_db)],
    applicant_id: Annotated[UUID | None, Query()] = None,
    case_id: Annotated[UUID | None, Query()] = None,
) -> list[DocumentRequestResponse]:
    service = DocumentService(db)
    reqs = service.list_document_requests(
        principal=principal,
        applicant_id=applicant_id,
        case_id=case_id,
    )
    return [DocumentRequestResponse.model_validate(r) for r in reqs]


# Static '/requests' routes must be registered before '/{document_id}'.
@admin_documents_router.get(
    "/{document_id}",
    response_model=DocumentDetailResponse,
    summary="Get internal document details (admin)",
)
def get_admin_document_detail(
    document_id: UUID,
    principal: Annotated[AuthenticatedPrincipal, Depends(require_permission("document:read"))],
    db: Annotated[Session, Depends(get_db)],
) -> DocumentDetailResponse:
    service = DocumentService(db)
    doc = service.get_document(document_id, principal)

    repo = service._repo
    versions = repo.list_versions(doc.id)
    scan_results = repo.list_scan_results(doc.id)

    res = DocumentDetailResponse.model_validate(doc)
    res.versions = [DocumentVersionResponse.model_validate(v) for v in versions]
    res.scan_results = [DocumentScanResultResponse.model_validate(s) for s in scan_results]
    return res


@admin_documents_router.get(
    "/{document_id}/download",
    summary="Download document (admin)",
)
def download_admin_document(
    document_id: UUID,
    principal: Annotated[AuthenticatedPrincipal, Depends(require_permission("document:download"))],
    db: Annotated[Session, Depends(get_db)],
    version: Annotated[int | None, Query()] = None,
) -> StreamingResponse:
    service = DocumentService(db)
    stream, filename, content_type, file_size = service.download_document(
        document_id=document_id,
        principal=principal,
        version_number=version,
    )

    headers = {
        "Content-Disposition": content_disposition(filename),
        "Content-Length": str(file_size),
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store, no-cache, must-revalidate",
        "Pragma": "no-cache",
    }
    return StreamingResponse(stream, media_type=content_type, headers=headers)


@admin_documents_router.post(
    "/requests",
    response_model=DocumentRequestResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create document request (admin)",
)
def create_admin_document_request(
    payload: DocumentRequestCreateRequest,
    principal: Annotated[AuthenticatedPrincipal, Depends(require_permission("document:request"))],
    _: Annotated[AuthenticatedPrincipal, Depends(require_csrf)],
    db: Annotated[Session, Depends(get_db)],
) -> DocumentRequestResponse:
    service = DocumentService(db)
    req = service.create_document_request(
        applicant_id=payload.applicant_id,
        case_id=payload.case_id,
        category=payload.category,
        title=payload.title,
        instructions=payload.instructions,
        due_at=payload.due_at,
        principal=principal,
    )
    return DocumentRequestResponse.model_validate(req)


@admin_documents_router.post(
    "/requests/{request_id}/review",
    response_model=DocumentRequestResponse,
    summary="Accept or reject a received document request (admin)",
)
def review_admin_document_request(
    request_id: UUID,
    payload: DocumentRequestReviewRequest,
    principal: Annotated[AuthenticatedPrincipal, Depends(require_permission("document:review"))],
    _: Annotated[AuthenticatedPrincipal, Depends(require_csrf)],
    db: Annotated[Session, Depends(get_db)],
) -> DocumentRequestResponse:
    service = DocumentService(db)
    req = service.review_document_request(
        request_id,
        decision=payload.decision,
        rejection_reason=payload.rejection_reason,
        principal=principal,
    )
    return DocumentRequestResponse.model_validate(req)
