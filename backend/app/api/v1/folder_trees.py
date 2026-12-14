"""Hidden hierarchical folder-tree endpoints for Slice 9 (T006).

All routes are mounted with `include_in_schema=False` so the frozen Feature 001 OpenAPI
schema (`30 paths / 37 operations`) and locked `FolderResponse` / `FolderRequestResponse`
contracts remain 100% unmodified. See `contracts/folder-tree-delta.yaml`.
"""

from __future__ import annotations

from typing import Annotated, Literal, cast
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import (
    get_audit_service,
    get_authorization_service,
    get_current_actor,
    get_db_session,
)
from app.api.v1.schemas_folder_tree import FolderTreeNodeResponse, FolderTreeResponse
from app.application.audit_service import AuditService
from app.application.folder_service import FolderService
from app.domain.authorization import AuthorizationService
from app.domain.models import ActorContext
from app.infrastructure.db.repositories.folder_permission_repo import FolderTreeRow

router = APIRouter(tags=["Folders"])


def _to_tree_node_response(row: FolderTreeRow) -> FolderTreeNodeResponse:
    return FolderTreeNodeResponse(
        id=row.folder.id,
        parent_id=row.parent_id,
        name=row.folder.name,
        depth=row.depth,
        child_count=row.child_count,
        path_segments=list(row.path_segments),
        system_tags=list(row.system_tags),
        effective_permission=cast(
            Literal["READ", "WRITE", "ADMIN"],
            row.effective_permission.value,
        ),
        created_at=row.folder.created_at,
    )


@router.get(
    "/folders/tree",
    response_model=FolderTreeResponse,
    include_in_schema=False,
)
async def list_user_folder_tree(
    actor: Annotated[ActorContext, Depends(get_current_actor)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    audit_service: Annotated[AuditService, Depends(get_audit_service)],
    authz_service: Annotated[AuthorizationService, Depends(get_authorization_service)],
    writable_only: Annotated[bool, Query()] = False,
) -> FolderTreeResponse:
    """List complete authorized folder hierarchy tree for the authenticated caller."""
    service = FolderService(audit_service=audit_service, authz_service=authz_service)
    rows = await service.list_user_folder_tree(
        session,
        actor,
        writable_only=writable_only,
    )
    items = [_to_tree_node_response(row) for row in rows]
    return FolderTreeResponse(items=items, total_items=len(items))


@router.get(
    "/admin/folders/tree",
    response_model=FolderTreeResponse,
    include_in_schema=False,
)
async def list_admin_folder_tree(
    actor: Annotated[ActorContext, Depends(get_current_actor)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    audit_service: Annotated[AuditService, Depends(get_audit_service)],
    authz_service: Annotated[AuthorizationService, Depends(get_authorization_service)],
) -> FolderTreeResponse:
    """List complete active folder hierarchy across all depths (Super Admin only)."""
    service = FolderService(audit_service=audit_service, authz_service=authz_service)
    rows = await service.list_admin_folder_tree(session, actor)
    items = [_to_tree_node_response(row) for row in rows]
    return FolderTreeResponse(items=items, total_items=len(items))


@router.get(
    "/group-admin/groups/{group_id}/folders/tree",
    response_model=FolderTreeResponse,
    include_in_schema=False,
)
async def list_group_admin_folder_tree(
    group_id: UUID,
    actor: Annotated[ActorContext, Depends(get_current_actor)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    audit_service: Annotated[AuditService, Depends(get_audit_service)],
    authz_service: Annotated[AuthorizationService, Depends(get_authorization_service)],
) -> FolderTreeResponse:
    """List strictly single-group authorized folder hierarchy across all depths."""
    service = FolderService(audit_service=audit_service, authz_service=authz_service)
    rows = await service.list_group_admin_folder_tree(session, actor, group_id=group_id)
    items = [_to_tree_node_response(row) for row in rows]
    return FolderTreeResponse(items=items, total_items=len(items))
