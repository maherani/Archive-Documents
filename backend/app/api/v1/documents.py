"""Document upload, metadata, immutable version, and verified download routers (T051).

Enforces Feature 001 User Story 3 invariants:
- No file or version deletion route exists for regular users (`FR-023`).
- Deterministic `404` (zero existence leakage) vs `403` (visible unauthorized action).
- Pre-flight SHA-256 verification before streaming `200 OK` download responses (`FR-025`).
- Fail-closed Audit Log persistence (`503 AUDIT_UNAVAILABLE` on audit failure).
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from typing import Annotated, Literal, cast
from uuid import UUID

from fastapi import APIRouter, Depends, File, Form, Request, UploadFile, status
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import (
    get_audit_service,
    get_authorization_service,
    get_current_actor,
    get_db_session,
    get_storage_backend,
)
from app.api.v1.schemas_documents import (
    DocumentMetadataUpdateRequest,
    DocumentMoveRequest,
    DocumentResponse,
    DocumentVersionListResponse,
    DocumentVersionResponse,
)
from app.application.audit_service import AuditService
from app.application.document_service import AuthorizedDocumentRow, DocumentService
from app.config import Settings
from app.domain.authorization import AuthorizationService
from app.domain.jalali import CalendarKind, format_jalali_date
from app.domain.models import ActorContext, ClassificationLevel
from app.domain.ports.storage import StorageBackend
from app.infrastructure.content_inspection import ContentInspector

router = APIRouter(tags=["Documents"])


async def _upload_file_chunks(
    upload: UploadFile,
    chunk_size: int = 65_536,
) -> AsyncIterator[bytes]:
    while True:
        chunk = await upload.read(chunk_size)
        if not chunk:
            break
        yield chunk


def _build_document_service(
    request: Request,
    *,
    audit_service: AuditService,
    authz_service: AuthorizationService,
    storage_backend: StorageBackend,
) -> DocumentService:
    settings = cast(Settings, request.app.state.settings)
    inspector = ContentInspector(settings.allowed_content_types)
    return DocumentService(
        audit_service=audit_service,
        authz_service=authz_service,
        storage_backend=storage_backend,
        content_inspector=inspector,
        max_upload_size_bytes=settings.max_upload_size_bytes,
    )


def _to_document_response(row: AuthorizedDocumentRow) -> DocumentResponse:
    doc = row.document
    if doc.latest_version_id is None:
        raise RuntimeError("Document is missing latest_version_id invariant")
    return DocumentResponse(
        id=doc.id,
        folder_id=doc.folder_id,
        document_number=doc.document_number,
        document_date=doc.document_date,
        document_date_jalali=format_jalali_date(doc.document_date),
        document_source=doc.document_source,
        classification_level=ClassificationLevel(doc.classification_level),
        description=doc.description,
        current_version_number=doc.current_version_number,
        latest_version_id=doc.latest_version_id,
        system_tags=list(row.system_tags),
        uploaded_by=doc.uploaded_by,
        effective_permission=cast(
            Literal["READ", "WRITE", "ADMIN"],
            row.effective_permission.value,
        ),
        created_at=doc.created_at,
        updated_at=doc.updated_at,
    )


@router.post(
    "/folders/{folder_id}/documents",
    response_model=DocumentResponse,
    status_code=status.HTTP_201_CREATED,
)
async def upload_document(
    folder_id: UUID,
    request: Request,
    actor: Annotated[ActorContext, Depends(get_current_actor)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    audit_service: Annotated[AuditService, Depends(get_audit_service)],
    authz_service: Annotated[AuthorizationService, Depends(get_authorization_service)],
    storage_backend: Annotated[StorageBackend, Depends(get_storage_backend)],
    file: Annotated[UploadFile, File()],
    document_number: Annotated[str, Form(min_length=1, max_length=150)],
    document_date: Annotated[str, Form(min_length=1)],
    document_source: Annotated[str, Form(min_length=1, max_length=255)],
    classification_level: Annotated[ClassificationLevel, Form()],
    document_date_calendar: Annotated[CalendarKind, Form()] = "gregorian",
    description: Annotated[str | None, Form(max_length=4000)] = None,
) -> DocumentResponse:
    """Atomically upload a document with mandatory metadata, libmagic validation, and SHA-256."""
    service = _build_document_service(
        request,
        audit_service=audit_service,
        authz_service=authz_service,
        storage_backend=storage_backend,
    )
    row = await service.upload_document(
        session,
        actor,
        folder_id=folder_id,
        stream=_upload_file_chunks(file),
        original_filename=file.filename,
        document_number=document_number,
        document_date_raw=document_date,
        document_date_calendar=document_date_calendar,
        document_source=document_source,
        classification_level=classification_level,
        description=description,
    )
    return _to_document_response(row)


@router.get("/documents/{document_id}", response_model=DocumentResponse)
async def get_document(
    document_id: UUID,
    request: Request,
    actor: Annotated[ActorContext, Depends(get_current_actor)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    audit_service: Annotated[AuditService, Depends(get_audit_service)],
    authz_service: Annotated[AuthorizationService, Depends(get_authorization_service)],
    storage_backend: Annotated[StorageBackend, Depends(get_storage_backend)],
) -> DocumentResponse:
    """Get authorized document metadata, locked System Tags, and latest version summary."""
    service = _build_document_service(
        request,
        audit_service=audit_service,
        authz_service=authz_service,
        storage_backend=storage_backend,
    )
    row = await service.get_document(session, actor, document_id=document_id)
    return _to_document_response(row)


@router.patch("/documents/{document_id}/metadata", response_model=DocumentResponse)
async def update_document_metadata(
    document_id: UUID,
    payload: DocumentMetadataUpdateRequest,
    request: Request,
    actor: Annotated[ActorContext, Depends(get_current_actor)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    audit_service: Annotated[AuditService, Depends(get_audit_service)],
    authz_service: Annotated[AuthorizationService, Depends(get_authorization_service)],
    storage_backend: Annotated[StorageBackend, Depends(get_storage_backend)],
) -> DocumentResponse:
    """Edit upload metadata (strictly original uploader with active WRITE or Super Admin)."""
    service = _build_document_service(
        request,
        audit_service=audit_service,
        authz_service=authz_service,
        storage_backend=storage_backend,
    )
    row = await service.update_metadata(
        session,
        actor,
        document_id=document_id,
        document_number=payload.document_number,
        document_date_raw=payload.document_date,
        document_date_calendar=payload.document_date_calendar,
        document_source=payload.document_source,
        classification_level=payload.classification_level,
        description=payload.description,
        description_provided=("description" in payload.model_fields_set),
    )
    return _to_document_response(row)


@router.get("/documents/{document_id}/versions", response_model=DocumentVersionListResponse)
async def list_document_versions(
    document_id: UUID,
    request: Request,
    actor: Annotated[ActorContext, Depends(get_current_actor)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    audit_service: Annotated[AuditService, Depends(get_audit_service)],
    authz_service: Annotated[AuthorizationService, Depends(get_authorization_service)],
    storage_backend: Annotated[StorageBackend, Depends(get_storage_backend)],
) -> DocumentVersionListResponse:
    """List complete ordered immutable version history (latest first)."""
    service = _build_document_service(
        request,
        audit_service=audit_service,
        authz_service=authz_service,
        storage_backend=storage_backend,
    )
    versions = await service.list_versions(session, actor, document_id=document_id)
    return DocumentVersionListResponse(
        items=[DocumentVersionResponse.model_validate(v) for v in versions]
    )


@router.post(
    "/documents/{document_id}/versions",
    response_model=DocumentVersionResponse,
    status_code=status.HTTP_201_CREATED,
)
async def upload_document_version(
    document_id: UUID,
    request: Request,
    actor: Annotated[ActorContext, Depends(get_current_actor)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    audit_service: Annotated[AuditService, Depends(get_audit_service)],
    authz_service: Annotated[AuthorizationService, Depends(get_authorization_service)],
    storage_backend: Annotated[StorageBackend, Depends(get_storage_backend)],
    file: Annotated[UploadFile, File()],
    expected_version: Annotated[int, Form(ge=1)],
) -> DocumentVersionResponse:
    """Register a new immutable version with mandatory optimistic concurrency check."""
    service = _build_document_service(
        request,
        audit_service=audit_service,
        authz_service=authz_service,
        storage_backend=storage_backend,
    )
    created = await service.upload_new_version(
        session,
        actor,
        document_id=document_id,
        expected_version=expected_version,
        stream=_upload_file_chunks(file),
        original_filename=file.filename,
    )
    return DocumentVersionResponse.model_validate(created)


@router.get("/documents/{document_id}/download")
async def download_latest_document(
    document_id: UUID,
    request: Request,
    actor: Annotated[ActorContext, Depends(get_current_actor)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    audit_service: Annotated[AuditService, Depends(get_audit_service)],
    authz_service: Annotated[AuthorizationService, Depends(get_authorization_service)],
    storage_backend: Annotated[StorageBackend, Depends(get_storage_backend)],
) -> StreamingResponse:
    """Download latest version after mandatory pre-flight SHA-256 verification."""
    service = _build_document_service(
        request,
        audit_service=audit_service,
        authz_service=authz_service,
        storage_backend=storage_backend,
    )
    verified = await service.prepare_verified_download(session, actor, document_id=document_id)
    return StreamingResponse(
        verified.stream,
        media_type=verified.version.detected_content_type,
        headers={
            "X-Content-SHA256": verified.version.sha256_digest,
            "Content-Disposition": verified.content_disposition,
            "Content-Length": str(verified.version.size_bytes),
        },
    )


@router.get("/documents/{document_id}/versions/{version_id}/download")
async def download_historical_version(
    document_id: UUID,
    version_id: UUID,
    request: Request,
    actor: Annotated[ActorContext, Depends(get_current_actor)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    audit_service: Annotated[AuditService, Depends(get_audit_service)],
    authz_service: Annotated[AuthorizationService, Depends(get_authorization_service)],
    storage_backend: Annotated[StorageBackend, Depends(get_storage_backend)],
) -> StreamingResponse:
    """Download a specific historical version after mandatory pre-flight SHA-256 verification."""
    service = _build_document_service(
        request,
        audit_service=audit_service,
        authz_service=authz_service,
        storage_backend=storage_backend,
    )
    verified = await service.prepare_verified_download(
        session,
        actor,
        document_id=document_id,
        version_id=version_id,
    )
    return StreamingResponse(
        verified.stream,
        media_type=verified.version.detected_content_type,
        headers={
            "X-Content-SHA256": verified.version.sha256_digest,
            "Content-Disposition": verified.content_disposition,
            "Content-Length": str(verified.version.size_bytes),
        },
    )


@router.patch("/admin/documents/{document_id}/move", response_model=DocumentResponse)
async def move_document(
    document_id: UUID,
    payload: DocumentMoveRequest,
    request: Request,
    actor: Annotated[ActorContext, Depends(get_current_actor)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    audit_service: Annotated[AuditService, Depends(get_audit_service)],
    authz_service: Annotated[AuthorizationService, Depends(get_authorization_service)],
    storage_backend: Annotated[StorageBackend, Depends(get_storage_backend)],
) -> DocumentResponse:
    """Move a document to another folder and recalculate System Tags (Super Admin only)."""
    service = _build_document_service(
        request,
        audit_service=audit_service,
        authz_service=authz_service,
        storage_backend=storage_backend,
    )
    row = await service.move_document(
        session,
        actor,
        document_id=document_id,
        target_folder_id=payload.target_folder_id,
    )
    return _to_document_response(row)
