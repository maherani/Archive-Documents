"""Super Admin group-to-folder permission management routers (T043)."""

from __future__ import annotations

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import (
    get_audit_service,
    get_authorization_service,
    get_current_actor,
    get_db_session,
)
from app.api.v1.schemas_folders import (
    FolderPermissionListResponse,
    FolderPermissionResponse,
    FolderPermissionSetRequest,
)
from app.application.audit_service import AuditService
from app.application.permission_service import PermissionService
from app.domain.authorization import AuthorizationService
from app.domain.models import ActorContext

router = APIRouter(prefix="/admin/folders", tags=["FolderPermissions"])


@router.get("/{folder_id}/permissions", response_model=FolderPermissionListResponse)
async def list_folder_permissions(
    folder_id: UUID,
    actor: Annotated[ActorContext, Depends(get_current_actor)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    audit_service: Annotated[AuditService, Depends(get_audit_service)],
    authz_service: Annotated[AuthorizationService, Depends(get_authorization_service)],
) -> FolderPermissionListResponse:
    """List explicit group permissions assigned on a folder (Super Admin only)."""
    service = PermissionService(audit_service=audit_service, authz_service=authz_service)
    grants = await service.list_folder_permissions(session, actor, folder_id=folder_id)
    return FolderPermissionListResponse(
        items=[FolderPermissionResponse.model_validate(g) for g in grants]
    )


@router.put("/{folder_id}/permissions/{group_id}", response_model=FolderPermissionResponse)
async def set_folder_permission(
    folder_id: UUID,
    group_id: UUID,
    payload: FolderPermissionSetRequest,
    actor: Annotated[ActorContext, Depends(get_current_actor)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    audit_service: Annotated[AuditService, Depends(get_audit_service)],
    authz_service: Annotated[AuthorizationService, Depends(get_authorization_service)],
) -> FolderPermissionResponse:
    """Grant or update READ/WRITE permission for a group on a folder (Super Admin only)."""
    service = PermissionService(audit_service=audit_service, authz_service=authz_service)
    grant = await service.set_folder_permission(
        session,
        actor,
        folder_id=folder_id,
        group_id=group_id,
        permission_level=payload.permission_level,
    )
    return FolderPermissionResponse.model_validate(grant)


@router.delete(
    "/{folder_id}/permissions/{group_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def revoke_folder_permission(
    folder_id: UUID,
    group_id: UUID,
    actor: Annotated[ActorContext, Depends(get_current_actor)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    audit_service: Annotated[AuditService, Depends(get_audit_service)],
    authz_service: Annotated[AuthorizationService, Depends(get_authorization_service)],
) -> Response:
    """Revoke explicit group permission on a folder (Super Admin only)."""
    service = PermissionService(audit_service=audit_service, authz_service=authz_service)
    await service.revoke_folder_permission(
        session,
        actor,
        folder_id=folder_id,
        group_id=group_id,
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)
