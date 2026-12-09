"""Super Admin group, Group Admin, and membership endpoints (`/api/v1/admin/groups*`) (T036)."""

from __future__ import annotations

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import (
    get_audit_service,
    get_authorization_service,
    get_current_actor,
    get_db_session,
)
from app.api.v1.schemas_identity_groups import (
    GroupAdminAssignRequest,
    GroupCreateRequest,
    GroupMemberAddRequest,
    GroupMemberResponse,
    GroupResponse,
    GroupUpdateRequest,
    PaginatedGroupMembers,
    PaginatedGroups,
    PaginationMeta,
)
from app.application.audit_service import AuditService
from app.application.user_group_service import UserGroupService
from app.domain.authorization import AuthorizationService
from app.domain.models import ActorContext

router = APIRouter(prefix="/admin/groups", tags=["AdminUsersAndGroups"])


@router.get("", response_model=PaginatedGroups)
async def list_groups(
    actor: Annotated[ActorContext, Depends(get_current_actor)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    audit_service: Annotated[AuditService, Depends(get_audit_service)],
    authz_service: Annotated[AuthorizationService, Depends(get_authorization_service)],
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 20,
) -> PaginatedGroups:
    """List user groups (Super Admin only)."""
    service = UserGroupService(audit_service=audit_service, authz_service=authz_service)
    groups, total_items = await service.list_groups(
        session, actor, page=page, page_size=page_size
    )
    return PaginatedGroups(
        items=[GroupResponse.model_validate(g) for g in groups],
        pagination=PaginationMeta.build(page=page, page_size=page_size, total_items=total_items),
    )


@router.post("", response_model=GroupResponse, status_code=status.HTTP_201_CREATED)
async def create_group(
    payload: GroupCreateRequest,
    actor: Annotated[ActorContext, Depends(get_current_actor)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    audit_service: Annotated[AuditService, Depends(get_audit_service)],
    authz_service: Annotated[AuthorizationService, Depends(get_authorization_service)],
) -> GroupResponse:
    """Create a user group, auto-enrolling optional Group Admin (Super Admin only)."""
    service = UserGroupService(audit_service=audit_service, authz_service=authz_service)
    created = await service.create_group(
        session,
        actor,
        name=payload.name,
        group_admin_user_id=payload.group_admin_user_id,
    )
    return GroupResponse.model_validate(created)


@router.get("/{group_id}", response_model=GroupResponse)
async def get_group(
    group_id: UUID,
    actor: Annotated[ActorContext, Depends(get_current_actor)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    audit_service: Annotated[AuditService, Depends(get_audit_service)],
    authz_service: Annotated[AuthorizationService, Depends(get_authorization_service)],
) -> GroupResponse:
    """Get group details (Super Admin only)."""
    service = UserGroupService(audit_service=audit_service, authz_service=authz_service)
    group = await service.get_group(session, actor, group_id=group_id)
    return GroupResponse.model_validate(group)


@router.patch("/{group_id}", response_model=GroupResponse)
async def update_group(
    group_id: UUID,
    payload: GroupUpdateRequest,
    actor: Annotated[ActorContext, Depends(get_current_actor)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    audit_service: Annotated[AuditService, Depends(get_audit_service)],
    authz_service: Annotated[AuthorizationService, Depends(get_authorization_service)],
) -> GroupResponse:
    """Rename a user group (Super Admin only)."""
    service = UserGroupService(audit_service=audit_service, authz_service=authz_service)
    updated = await service.update_group(session, actor, group_id=group_id, name=payload.name)
    return GroupResponse.model_validate(updated)


@router.put("/{group_id}/admin", response_model=GroupResponse)
async def assign_group_admin(
    group_id: UUID,
    payload: GroupAdminAssignRequest,
    actor: Annotated[ActorContext, Depends(get_current_actor)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    audit_service: Annotated[AuditService, Depends(get_audit_service)],
    authz_service: Annotated[AuthorizationService, Depends(get_authorization_service)],
) -> GroupResponse:
    """Assign or clear the single dedicated Group Admin for a group (Super Admin only)."""
    service = UserGroupService(audit_service=audit_service, authz_service=authz_service)
    updated = await service.assign_group_admin(
        session,
        actor,
        group_id=group_id,
        user_id=payload.user_id,
    )
    return GroupResponse.model_validate(updated)


@router.get(
    "/{group_id}/members",
    response_model=PaginatedGroupMembers,
    include_in_schema=False,
)
async def list_group_members(
    group_id: UUID,
    actor: Annotated[ActorContext, Depends(get_current_actor)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    audit_service: Annotated[AuditService, Depends(get_audit_service)],
    authz_service: Annotated[AuthorizationService, Depends(get_authorization_service)],
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 20,
) -> PaginatedGroupMembers:
    """List members of a group (Super Admin only; hidden from locked v0.1.0 OpenAPI schema)."""
    service = UserGroupService(audit_service=audit_service, authz_service=authz_service)
    rows, total_items = await service.list_group_members_for_super_admin(
        session,
        actor,
        group_id=group_id,
        page=page,
        page_size=page_size,
    )
    return PaginatedGroupMembers(
        items=[
            GroupMemberResponse(
                user_id=row.user_id,
                username=row.username,
                display_name=row.display_name,
                is_group_admin=row.is_group_admin,
                assigned_at=row.assigned_at,
            )
            for row in rows
        ],
        pagination=PaginationMeta.build(page=page, page_size=page_size, total_items=total_items),
    )


@router.post(
    "/{group_id}/members",
    response_model=GroupMemberResponse,
    status_code=status.HTTP_201_CREATED,
)
async def add_group_member(
    group_id: UUID,
    payload: GroupMemberAddRequest,
    actor: Annotated[ActorContext, Depends(get_current_actor)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    audit_service: Annotated[AuditService, Depends(get_audit_service)],
    authz_service: Annotated[AuthorizationService, Depends(get_authorization_service)],
) -> GroupMemberResponse:
    """Add a user to a group (Super Admin only; dynamic inheritance applies immediately)."""
    service = UserGroupService(audit_service=audit_service, authz_service=authz_service)
    row = await service.add_group_member(
        session,
        actor,
        group_id=group_id,
        user_id=payload.user_id,
    )
    return GroupMemberResponse(
        user_id=row.user_id,
        username=row.username,
        display_name=row.display_name,
        is_group_admin=row.is_group_admin,
        assigned_at=row.assigned_at,
    )


@router.delete("/{group_id}/members/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_group_member(
    group_id: UUID,
    user_id: UUID,
    actor: Annotated[ActorContext, Depends(get_current_actor)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    audit_service: Annotated[AuditService, Depends(get_audit_service)],
    authz_service: Annotated[AuthorizationService, Depends(get_authorization_service)],
) -> Response:
    """Remove a user from a group (Super Admin only; 409 if still Group Admin)."""
    service = UserGroupService(audit_service=audit_service, authz_service=authz_service)
    await service.remove_group_member(
        session,
        actor,
        group_id=group_id,
        user_id=user_id,
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)
