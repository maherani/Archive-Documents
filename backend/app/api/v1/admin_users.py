"""Super Admin user administration endpoints (`/api/v1/admin/users*`) (T036)."""

from __future__ import annotations

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import (
    get_audit_service,
    get_authorization_service,
    get_current_actor,
    get_db_session,
)
from app.api.v1.schemas_identity_groups import (
    AdminUserListItemResponse,
    CurrentUserGroupItem,
    PaginatedAdminUsers,
    PaginationMeta,
    UserCreateRequest,
    UserResponse,
    UserUpdateRequest,
)
from app.application.audit_service import AuditService
from app.application.user_group_service import UserGroupService
from app.domain.authorization import AuthorizationService
from app.domain.models import ActorContext

router = APIRouter(prefix="/admin/users", tags=["AdminUsersAndGroups"])


@router.get("", response_model=PaginatedAdminUsers)
async def list_users(
    actor: Annotated[ActorContext, Depends(get_current_actor)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    audit_service: Annotated[AuditService, Depends(get_audit_service)],
    authz_service: Annotated[AuthorizationService, Depends(get_authorization_service)],
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 20,
    search: Annotated[str | None, Query(max_length=150)] = None,
) -> PaginatedAdminUsers:
    """List user accounts with batched 0..N group membership summaries (Super Admin only)."""
    service = UserGroupService(audit_service=audit_service, authz_service=authz_service)
    users, groups_map, total_items = await service.list_users_with_groups(
        session,
        actor,
        page=page,
        page_size=page_size,
        search=search,
    )
    items = [
        AdminUserListItemResponse(
            id=u.id,
            external_subject=u.external_subject,
            username=u.username,
            display_name=u.display_name,
            email=u.email,
            is_super_admin=u.is_super_admin,
            is_active=u.is_active,
            created_at=u.created_at,
            groups=[
                CurrentUserGroupItem(
                    id=g.group_id,
                    name=g.name,
                    is_group_admin=g.is_group_admin,
                )
                for g in groups_map.get(u.id, [])
            ],
        )
        for u in users
    ]
    return PaginatedAdminUsers(
        items=items,
        pagination=PaginationMeta.build(page=page, page_size=page_size, total_items=total_items),
    )


@router.post("", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
async def create_user(
    payload: UserCreateRequest,
    actor: Annotated[ActorContext, Depends(get_current_actor)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    audit_service: Annotated[AuditService, Depends(get_audit_service)],
    authz_service: Annotated[AuthorizationService, Depends(get_authorization_service)],
) -> UserResponse:
    """Register an enterprise user identity mapping (Super Admin only; zero passwords)."""
    service = UserGroupService(audit_service=audit_service, authz_service=authz_service)
    created = await service.create_user(
        session,
        actor,
        external_subject=payload.external_subject,
        username=payload.username,
        display_name=payload.display_name,
        email=payload.email,
        is_super_admin=payload.is_super_admin,
    )
    return UserResponse.model_validate(created)


@router.get("/{user_id}", response_model=UserResponse)
async def get_user(
    user_id: UUID,
    actor: Annotated[ActorContext, Depends(get_current_actor)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    audit_service: Annotated[AuditService, Depends(get_audit_service)],
    authz_service: Annotated[AuthorizationService, Depends(get_authorization_service)],
) -> UserResponse:
    """Get user details (Super Admin only)."""
    service = UserGroupService(audit_service=audit_service, authz_service=authz_service)
    user = await service.get_user(session, actor, user_id=user_id)
    return UserResponse.model_validate(user)


@router.patch("/{user_id}", response_model=UserResponse)
async def update_user(
    user_id: UUID,
    payload: UserUpdateRequest,
    actor: Annotated[ActorContext, Depends(get_current_actor)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    audit_service: Annotated[AuditService, Depends(get_audit_service)],
    authz_service: Annotated[AuthorizationService, Depends(get_authorization_service)],
) -> UserResponse:
    """Update user display metadata, active flag, or Super Admin status (Super Admin only)."""
    service = UserGroupService(audit_service=audit_service, authz_service=authz_service)
    updated = await service.update_user(
        session,
        actor,
        user_id=user_id,
        display_name=payload.display_name,
        email=payload.email,
        email_provided=("email" in payload.model_fields_set),
        is_active=payload.is_active,
        is_super_admin=payload.is_super_admin,
    )
    return UserResponse.model_validate(updated)
