"""Group Admin view-only own-group oversight endpoints (T036, T070).

Exposes strictly view-only endpoints scoped to the caller's own administered group (`FR-006`, Q1):
- `GET /api/v1/group-admin/groups/{group_id}/members`
- `GET /api/v1/group-admin/groups/{group_id}/activity`
- `GET /api/v1/group-admin/groups/{group_id}/documents`

Strictly enforces uniform zero-existence-leakage (`404 NOT_FOUND`) whenever the caller is not the
dedicated Group Admin of the requested `group_id` (even if they are a regular member of that
group or a Group Admin of a different group).
"""

from __future__ import annotations

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import (
    get_audit_service,
    get_authorization_service,
    get_current_actor,
    get_db_session,
)
from app.api.v1.audit_logs import (
    AuditLogResponse,
    PaginatedAuditLogs,
    parse_audit_bound_datetime,
)
from app.api.v1.documents import _to_document_response
from app.api.v1.schemas_documents import PaginatedDocuments
from app.api.v1.schemas_identity_groups import (
    GroupMemberResponse,
    PaginatedGroupMembers,
    PaginationMeta,
)
from app.application.audit_query_service import AuditQueryService
from app.application.audit_service import AuditService
from app.application.user_group_service import UserGroupService
from app.domain.authorization import AuthorizationService
from app.domain.jalali import CalendarKind
from app.domain.models import ActorContext

router = APIRouter(prefix="/group-admin", tags=["GroupAdminOversight"])


@router.get("/groups/{group_id}/members", response_model=PaginatedGroupMembers)
async def list_own_group_members(
    group_id: UUID,
    actor: Annotated[ActorContext, Depends(get_current_actor)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    audit_service: Annotated[AuditService, Depends(get_audit_service)],
    authz_service: Annotated[AuthorizationService, Depends(get_authorization_service)],
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 20,
) -> PaginatedGroupMembers:
    """View-only member list for the Group Admin's own administered group (FR-006)."""
    service = UserGroupService(audit_service=audit_service, authz_service=authz_service)
    rows, total_items = await service.list_group_members_for_group_admin(
        session,
        actor,
        group_id=group_id,
        page=page,
        page_size=page_size,
    )
    items = [
        GroupMemberResponse(
            user_id=row.user_id,
            username=row.username,
            display_name=row.display_name,
            is_group_admin=row.is_group_admin,
            assigned_at=row.assigned_at,
        )
        for row in rows
    ]
    return PaginatedGroupMembers(
        items=items,
        pagination=PaginationMeta.build(page=page, page_size=page_size, total_items=total_items),
    )


@router.get("/groups/{group_id}/activity", response_model=PaginatedAuditLogs)
async def list_own_group_activity(
    group_id: UUID,
    actor: Annotated[ActorContext, Depends(get_current_actor)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    audit_service: Annotated[AuditService, Depends(get_audit_service)],
    authz_service: Annotated[AuthorizationService, Depends(get_authorization_service)],
    action_type: Annotated[str | None, Query()] = None,
    date_from: Annotated[str | None, Query()] = None,
    date_to: Annotated[str | None, Query()] = None,
    date_calendar: Annotated[CalendarKind, Query()] = "gregorian",
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 20,
) -> PaginatedAuditLogs:
    """View-only activity report scoped strictly to folders authorized for this group (FR-006)."""
    parsed_from = parse_audit_bound_datetime(date_from, calendar=date_calendar, end_of_day=False)
    parsed_to = parse_audit_bound_datetime(date_to, calendar=date_calendar, end_of_day=True)

    service = AuditQueryService(audit_service=audit_service, authz_service=authz_service)
    rows, total_items = await service.list_group_scoped_activity(
        session,
        actor,
        group_id=group_id,
        action_type=action_type,
        date_from=parsed_from,
        date_to=parsed_to,
        page=page,
        page_size=page_size,
    )
    return PaginatedAuditLogs(
        items=[AuditLogResponse.model_validate(r) for r in rows],
        pagination=PaginationMeta.build(page=page, page_size=page_size, total_items=total_items),
    )


@router.get("/groups/{group_id}/documents", response_model=PaginatedDocuments)
async def list_own_group_documents(
    group_id: UUID,
    actor: Annotated[ActorContext, Depends(get_current_actor)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    audit_service: Annotated[AuditService, Depends(get_audit_service)],
    authz_service: Annotated[AuthorizationService, Depends(get_authorization_service)],
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 20,
) -> PaginatedDocuments:
    """View-only document metadata listing scoped strictly to folders authorized for this group."""
    service = AuditQueryService(audit_service=audit_service, authz_service=authz_service)
    rows, total_items = await service.list_group_scoped_documents(
        session,
        actor,
        group_id=group_id,
        page=page,
        page_size=page_size,
    )
    return PaginatedDocuments(
        items=[_to_document_response(r) for r in rows],
        pagination=PaginationMeta.build(page=page, page_size=page_size, total_items=total_items),
    )
