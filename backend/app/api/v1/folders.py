"""Folder listing, inspection, and Super Admin hierarchy management routers (T043)."""

from __future__ import annotations

from typing import Annotated, Literal, cast
from uuid import UUID

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import (
    get_audit_service,
    get_authorization_service,
    get_current_actor,
    get_db_session,
)
from app.api.v1.schemas_folders import (
    FolderCreateRequest,
    FolderResponse,
    FolderUpdateRequest,
    PaginatedFolders,
)
from app.api.v1.schemas_identity_groups import PaginationMeta
from app.application.audit_service import AuditService
from app.application.folder_service import FolderService
from app.domain.authorization import AuthorizationService
from app.domain.models import ActorContext
from app.infrastructure.db.repositories.folder_permission_repo import AuthorizedFolderRow

router = APIRouter(tags=["Folders"])


def _to_folder_response(row: AuthorizedFolderRow) -> FolderResponse:
    return FolderResponse(
        id=row.folder.id,
        parent_id=row.folder.parent_id,
        name=row.folder.name,
        system_tags=list(row.system_tags),
        effective_permission=cast(
            Literal["READ", "WRITE", "ADMIN"],
            row.effective_permission.value,
        ),
        created_at=row.folder.created_at,
    )


@router.get("/folders", response_model=PaginatedFolders)
async def list_folders(
    actor: Annotated[ActorContext, Depends(get_current_actor)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    audit_service: Annotated[AuditService, Depends(get_audit_service)],
    authz_service: Annotated[AuthorizationService, Depends(get_authorization_service)],
    parent_id: Annotated[UUID | None, Query()] = None,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 20,
) -> PaginatedFolders:
    """List authorized folders with effective permission and zero existence leakage."""
    service = FolderService(audit_service=audit_service, authz_service=authz_service)
    rows, total_items = await service.list_folders(
        session,
        actor,
        parent_id=parent_id,
        page=page,
        page_size=page_size,
    )
    return PaginatedFolders(
        items=[_to_folder_response(r) for r in rows],
        pagination=PaginationMeta.build(page=page, page_size=page_size, total_items=total_items),
    )


@router.get("/folders/{folder_id}", response_model=FolderResponse)
async def get_folder(
    folder_id: UUID,
    actor: Annotated[ActorContext, Depends(get_current_actor)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    audit_service: Annotated[AuditService, Depends(get_audit_service)],
    authz_service: Annotated[AuthorizationService, Depends(get_authorization_service)],
) -> FolderResponse:
    """Get authorized folder metadata, effective permission, and System Tags (404 if hidden)."""
    service = FolderService(audit_service=audit_service, authz_service=authz_service)
    row = await service.get_folder(session, actor, folder_id=folder_id)
    return _to_folder_response(row)


@router.post("/admin/folders", response_model=FolderResponse, status_code=status.HTTP_201_CREATED)
async def create_folder_direct(
    payload: FolderCreateRequest,
    actor: Annotated[ActorContext, Depends(get_current_actor)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    audit_service: Annotated[AuditService, Depends(get_audit_service)],
    authz_service: Annotated[AuthorizationService, Depends(get_authorization_service)],
) -> FolderResponse:
    """Direct folder creation at any depth including root (Super Admin only)."""
    service = FolderService(audit_service=audit_service, authz_service=authz_service)
    row = await service.create_folder_direct(
        session,
        actor,
        name=payload.name,
        parent_id=payload.parent_id,
    )
    return _to_folder_response(row)


@router.patch("/admin/folders/{folder_id}", response_model=FolderResponse)
async def update_folder(
    folder_id: UUID,
    payload: FolderUpdateRequest,
    actor: Annotated[ActorContext, Depends(get_current_actor)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    audit_service: Annotated[AuditService, Depends(get_audit_service)],
    authz_service: Annotated[AuthorizationService, Depends(get_authorization_service)],
) -> FolderResponse:
    """Rename or move a folder with strict cycle prevention (Super Admin only)."""
    service = FolderService(audit_service=audit_service, authz_service=authz_service)
    row = await service.update_folder(
        session,
        actor,
        folder_id=folder_id,
        name=payload.name,
        parent_id=payload.parent_id,
        parent_id_provided=("parent_id" in payload.model_fields_set),
    )
    return _to_folder_response(row)
