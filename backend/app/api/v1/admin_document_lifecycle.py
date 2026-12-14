"""Hidden Super-Admin-only router for Slice 7 two-stage document deletion (T011).

Security & Contract Lock Guarantees (`D1`, `FR-001`, `FR-012`, `research.md` R-06 & R-07):
- Mounted strictly under `/api/v1/admin/documents/...` with `include_in_schema=False` and zero
  `DELETE` HTTP verbs, preserving the locked `30 paths / 37 operations` public OpenAPI schema.
- Declares ZERO typed body, path-UUID, or query parameters in route signatures so the guard
  dependency (`get_current_actor` -> `authz.require_super_admin`) ALWAYS executes BEFORE JSON body
  parsing, UUID validation, query parsing, or document lookup. Every non-Super-Admin caller receives
  deterministic HTTP `403 FORBIDDEN` + fail-closed `AUTHZ_DENIED` even with malformed payloads or
  identifiers; unauthenticated callers receive `401 UNAUTHORIZED`.
"""

from __future__ import annotations

import json
from collections.abc import Awaitable, Callable
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Request, status
from pydantic import BaseModel, ValidationError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import (
    get_audit_service,
    get_authorization_service,
    get_current_actor,
    get_db_session,
    get_storage_backend,
)
from app.api.errors import AppHttpError
from app.api.v1.schemas_document_lifecycle import (
    PaginatedRecycleBin,
    PermanentPurgeRequest,
    PurgeDocumentResponse,
    RecycleBinItemResponse,
    RestoreDocumentResponse,
    RestoreRequest,
    SoftDeleteRequest,
)
from app.api.v1.schemas_documents import DocumentResponse
from app.api.v1.schemas_identity_groups import PaginationMeta
from app.application.audit_service import AuditService
from app.application.document_lifecycle_service import DocumentLifecycleService
from app.domain.authorization import AuthorizationService
from app.domain.jalali import format_jalali_date
from app.domain.models import ActorContext, AuditTargetType, ClassificationLevel
from app.domain.ports.storage import StorageBackend
from app.infrastructure.db.repositories.document_lifecycle_repo import RecycleBinDocumentRow

router = APIRouter(
    prefix="/admin/documents",
    tags=["AdminDocumentLifecycle"],
    include_in_schema=False,
)


def _try_parse_uuid(raw: str | None) -> UUID | None:
    if not raw:
        return None
    try:
        return UUID(raw)
    except ValueError:
        return None


def _require_super_admin_guard(
    denied_action: str,
) -> Callable[..., Awaitable[ActorContext]]:
    """Build a guard dependency enforcing `SUPER_ADMIN` before any request validation."""

    async def _guard(
        request: Request,
        actor: Annotated[ActorContext, Depends(get_current_actor)],
        audit_service: Annotated[AuditService, Depends(get_audit_service)],
        authz_service: Annotated[AuthorizationService, Depends(get_authorization_service)],
    ) -> ActorContext:
        raw_doc_id = request.path_params.get("document_id")
        target_id = _try_parse_uuid(str(raw_doc_id)) if raw_doc_id is not None else None
        await authz_service.require_super_admin(
            actor,
            denied_action=denied_action,
            audit_service=audit_service,
            target_type=AuditTargetType.DOCUMENT,
            target_id=target_id,
        )
        return actor

    return _guard


def _parse_document_id_after_guard(request: Request) -> UUID:
    raw = request.path_params.get("document_id")
    parsed = _try_parse_uuid(str(raw) if raw is not None else None)
    if parsed is None:
        raise AppHttpError(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            code="VALIDATION_ERROR",
            message="Path parameter document_id must be a valid UUID.",
        )
    return parsed


def _parse_recycle_bin_pagination_after_guard(request: Request) -> tuple[int, int]:
    raw_page = request.query_params.get("page")
    raw_page_size = request.query_params.get("page_size")
    try:
        page = int(raw_page) if raw_page is not None else 1
        page_size = int(raw_page_size) if raw_page_size is not None else 20
    except ValueError as exc:
        raise AppHttpError(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            code="VALIDATION_ERROR",
            message="Pagination parameters page and page_size must be integers.",
        ) from exc

    if page < 1 or page_size < 1 or page_size > 100:
        raise AppHttpError(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            code="VALIDATION_ERROR",
            message="Pagination requires page >= 1 and 1 <= page_size <= 100.",
        )
    return page, page_size


async def _parse_json_model_after_guard[ModelT: BaseModel](
    request: Request,
    model_cls: type[ModelT],
    *,
    allow_empty: bool = False,
) -> ModelT:
    raw_bytes = await request.body()
    if not raw_bytes or not raw_bytes.strip():
        if allow_empty:
            return model_cls.model_validate({})
        raise AppHttpError(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            code="VALIDATION_ERROR",
            message="Request JSON payload is required.",
        )
    try:
        decoded = json.loads(raw_bytes.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise AppHttpError(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            code="VALIDATION_ERROR",
            message="Request body must be valid JSON.",
        ) from exc

    if not isinstance(decoded, dict):
        raise AppHttpError(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            code="VALIDATION_ERROR",
            message="Request body must be a JSON object.",
        )

    try:
        return model_cls.model_validate(decoded)
    except ValidationError as exc:
        raise AppHttpError(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            code="VALIDATION_ERROR",
            message="Request payload failed strict lifecycle validation.",
        ) from exc


def _to_recycle_bin_item(row: RecycleBinDocumentRow) -> RecycleBinItemResponse:
    doc = row.document
    if (
        doc.deleted_at is None
        or doc.deleted_by_user_id is None
        or doc.deletion_reason is None
    ):
        raise RuntimeError("Soft-deleted document is missing lifecycle metadata invariants")
    return RecycleBinItemResponse(
        id=doc.id,
        folder_id=doc.folder_id,
        folder_name=row.folder_name,
        folder_path=doc.deleted_folder_path_snapshot,
        document_number=doc.document_number,
        document_source=doc.document_source,
        classification_level=ClassificationLevel(doc.classification_level),
        document_date=doc.document_date,
        document_date_jalali=format_jalali_date(doc.document_date),
        current_version_number=doc.current_version_number,
        version_count=row.version_count,
        deleted_at=doc.deleted_at,
        deleted_by_user_id=doc.deleted_by_user_id,
        deleted_by_display_name=row.deleted_by_display_name,
        deletion_reason=doc.deletion_reason,
    )


@router.get(
    "/recycle-bin",
    response_model=PaginatedRecycleBin,
    include_in_schema=False,
)
async def list_recycle_bin(
    request: Request,
    actor: Annotated[
        ActorContext,
        Depends(_require_super_admin_guard("ADMIN_DOCUMENT_RECYCLE_BIN_LIST")),
    ],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    audit_service: Annotated[AuditService, Depends(get_audit_service)],
    storage_backend: Annotated[StorageBackend, Depends(get_storage_backend)],
) -> PaginatedRecycleBin:
    """List soft-deleted documents in the Super-Admin-only Recycle Bin (`Q2 = A`)."""
    page, page_size = _parse_recycle_bin_pagination_after_guard(request)
    service = DocumentLifecycleService(
        audit_service=audit_service,
        storage_backend=storage_backend,
    )
    rows, total_items = await service.list_recycle_bin(
        session,
        actor,
        page=page,
        page_size=page_size,
    )
    return PaginatedRecycleBin(
        items=[_to_recycle_bin_item(row) for row in rows],
        pagination=PaginationMeta.build(
            page=page,
            page_size=page_size,
            total_items=total_items,
        ),
    )


@router.post(
    "/{document_id}/soft-delete",
    response_model=RecycleBinItemResponse,
    include_in_schema=False,
)
async def soft_delete_document(
    request: Request,
    actor: Annotated[
        ActorContext,
        Depends(_require_super_admin_guard("ADMIN_DOCUMENT_SOFT_DELETE")),
    ],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    audit_service: Annotated[AuditService, Depends(get_audit_service)],
    storage_backend: Annotated[StorageBackend, Depends(get_storage_backend)],
) -> RecycleBinItemResponse:
    """Move an active document to the Recycle Bin with a mandatory reason (Stage 1)."""
    document_id = _parse_document_id_after_guard(request)
    payload = await _parse_json_model_after_guard(request, SoftDeleteRequest)
    service = DocumentLifecycleService(
        audit_service=audit_service,
        storage_backend=storage_backend,
    )
    row = await service.soft_delete(
        session,
        actor,
        document_id=document_id,
        reason=payload.reason,
    )
    return _to_recycle_bin_item(row)


@router.post(
    "/{document_id}/restore",
    response_model=RestoreDocumentResponse,
    include_in_schema=False,
)
async def restore_document(
    request: Request,
    actor: Annotated[
        ActorContext,
        Depends(_require_super_admin_guard("ADMIN_DOCUMENT_RESTORE")),
    ],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    audit_service: Annotated[AuditService, Depends(get_audit_service)],
    storage_backend: Annotated[StorageBackend, Depends(get_storage_backend)],
) -> RestoreDocumentResponse:
    """Restore a soft-deleted document directly to its original folder (`Q3 = A`)."""
    document_id = _parse_document_id_after_guard(request)
    payload = await _parse_json_model_after_guard(request, RestoreRequest, allow_empty=True)
    service = DocumentLifecycleService(
        audit_service=audit_service,
        storage_backend=storage_backend,
    )
    outcome = await service.restore(
        session,
        actor,
        document_id=document_id,
        note=payload.note,
    )
    doc = outcome.document
    if doc.latest_version_id is None:
        raise RuntimeError("Restored document is missing latest_version_id invariant")
    return RestoreDocumentResponse(
        document=DocumentResponse(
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
            system_tags=list(outcome.system_tags),
            uploaded_by=doc.uploaded_by,
            effective_permission="ADMIN",
            created_at=doc.created_at,
            updated_at=doc.updated_at,
        ),
        warnings=list(outcome.warnings),
    )


@router.post(
    "/{document_id}/permanent-purge",
    response_model=PurgeDocumentResponse,
    include_in_schema=False,
)
async def permanent_purge_document(
    request: Request,
    actor: Annotated[
        ActorContext,
        Depends(_require_super_admin_guard("ADMIN_DOCUMENT_PERMANENT_PURGE")),
    ],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    audit_service: Annotated[AuditService, Depends(get_audit_service)],
    storage_backend: Annotated[StorageBackend, Depends(get_storage_backend)],
) -> PurgeDocumentResponse:
    """Permanently purge a `SOFT_DELETED` document with dual confirmation (Stage 2, `Q1 = A`)."""
    document_id = _parse_document_id_after_guard(request)
    payload = await _parse_json_model_after_guard(request, PermanentPurgeRequest)
    service = DocumentLifecycleService(
        audit_service=audit_service,
        storage_backend=storage_backend,
    )
    outcome = await service.permanent_purge(
        session,
        actor,
        document_id=document_id,
        reason=payload.reason,
        confirm_document_number=payload.confirm_document_number,
    )
    return PurgeDocumentResponse(
        document_id=outcome.document_id,
        document_number=outcome.document_number,
        purged_version_count=outcome.purged_version_count,
        blobs_removed=outcome.blobs_removed,
        blobs_retained_shared=outcome.blobs_retained_shared,
        blobs_failed=outcome.blobs_failed,
    )
