"""Folder creation request submission, listing, approval, and rejection routers (T043)."""

from __future__ import annotations

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Body, Depends, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import (
    get_audit_service,
    get_authorization_service,
    get_current_actor,
    get_db_session,
)
from app.api.v1.schemas_folders import (
    FolderRequestApprovePayload,
    FolderRequestCreatePayload,
    FolderRequestRejectPayload,
    FolderRequestResponse,
    PaginatedFolderRequests,
)
from app.api.v1.schemas_identity_groups import PaginationMeta
from app.application.audit_service import AuditService
from app.application.folder_service import FolderService
from app.domain.authorization import AuthorizationService
from app.domain.models import ActorContext, FolderRequestStatus

router = APIRouter(tags=["FolderRequests"])


@router.get("/folder-requests", response_model=PaginatedFolderRequests)
async def list_folder_requests(
    actor: Annotated[ActorContext, Depends(get_current_actor)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    audit_service: Annotated[AuditService, Depends(get_audit_service)],
    authz_service: Annotated[AuthorizationService, Depends(get_authorization_service)],
    status_filter: Annotated[FolderRequestStatus | None, Query(alias="status")] = None,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 20,
) -> PaginatedFolderRequests:
    """List folder creation requests (Super Admin: all; Group Admin: own group only)."""
    service = FolderService(audit_service=audit_service, authz_service=authz_service)
    rows, total_items = await service.list_folder_requests(
        session,
        actor,
        status_filter=status_filter,
        page=page,
        page_size=page_size,
    )
    return PaginatedFolderRequests(
        items=[FolderRequestResponse.model_validate(r) for r in rows],
        pagination=PaginationMeta.build(page=page, page_size=page_size, total_items=total_items),
    )


@router.post(
    "/folder-requests",
    response_model=FolderRequestResponse,
    status_code=status.HTTP_201_CREATED,
)
async def submit_folder_request(
    payload: FolderRequestCreatePayload,
    actor: Annotated[ActorContext, Depends(get_current_actor)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    audit_service: Annotated[AuditService, Depends(get_audit_service)],
    authz_service: Annotated[AuthorizationService, Depends(get_authorization_service)],
) -> FolderRequestResponse:
    """Submit a folder creation request (Group Admin only; never root; parent authorized)."""
    service = FolderService(audit_service=audit_service, authz_service=authz_service)
    created = await service.submit_folder_request(
        session,
        actor,
        group_id=payload.group_id,
        parent_folder_id=payload.parent_folder_id,
        proposed_name=payload.proposed_name,
    )
    return FolderRequestResponse.model_validate(created)


@router.post(
    "/admin/folder-requests/{request_id}/approve",
    response_model=FolderRequestResponse,
)
async def approve_folder_request(
    request_id: UUID,
    actor: Annotated[ActorContext, Depends(get_current_actor)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    audit_service: Annotated[AuditService, Depends(get_audit_service)],
    authz_service: Annotated[AuthorizationService, Depends(get_authorization_service)],
    payload: Annotated[FolderRequestApprovePayload | None, Body()] = None,
) -> FolderRequestResponse:
    """Approve a pending folder creation request with optional name adjustment (Super Admin)."""
    service = FolderService(audit_service=audit_service, authz_service=authz_service)
    approved = await service.approve_folder_request(
        session,
        actor,
        request_id=request_id,
        approved_name=payload.approved_name if payload is not None else None,
        decision_reason=payload.decision_reason if payload is not None else None,
    )
    return FolderRequestResponse.model_validate(approved)


@router.post(
    "/admin/folder-requests/{request_id}/reject",
    response_model=FolderRequestResponse,
)
async def reject_folder_request(
    request_id: UUID,
    payload: FolderRequestRejectPayload,
    actor: Annotated[ActorContext, Depends(get_current_actor)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    audit_service: Annotated[AuditService, Depends(get_audit_service)],
    authz_service: Annotated[AuthorizationService, Depends(get_authorization_service)],
) -> FolderRequestResponse:
    """Reject a pending folder creation request without creating any folder (Super Admin)."""
    service = FolderService(audit_service=audit_service, authz_service=authz_service)
    rejected = await service.reject_folder_request(
        session,
        actor,
        request_id=request_id,
        decision_reason=payload.decision_reason,
    )
    return FolderRequestResponse.model_validate(rejected)
