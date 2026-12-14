"""Current authenticated actor endpoint (`/api/v1/me`) and non-prod dev token helper (T035)."""

from __future__ import annotations

from typing import Annotated, cast

from fastapi import APIRouter, Depends, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import (
    get_audit_service,
    get_authorization_service,
    get_current_actor_allow_password_change,
    get_db_session,
)
from app.api.errors import AppHttpError
from app.api.v1.schemas_identity_groups import (
    CurrentUserGroupItem,
    CurrentUserResponse,
    DevTokenRequest,
    DevTokenResponse,
    UserResponse,
)
from app.application.audit_service import AuditService
from app.application.user_group_service import UserGroupService
from app.config import Settings
from app.domain.authorization import AuthorizationService
from app.domain.models import ActorContext
from app.infrastructure.auth.dev_issuer import DevLocalJwtIssuer

router = APIRouter(tags=["Identity"])


@router.get("/me", response_model=CurrentUserResponse)
async def get_me(
    actor: Annotated[ActorContext, Depends(get_current_actor_allow_password_change)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    audit_service: Annotated[AuditService, Depends(get_audit_service)],
    authz_service: Annotated[AuthorizationService, Depends(get_authorization_service)],
) -> CurrentUserResponse:
    """Return verified current actor profile, role flags, and active group memberships."""
    service = UserGroupService(audit_service=audit_service, authz_service=authz_service)
    user, group_rows = await service.get_current_user_profile(session, actor)

    groups = [
        CurrentUserGroupItem(
            id=row.group_id,
            name=row.name,
            is_group_admin=row.is_group_admin,
        )
        for row in group_rows
    ]
    administered_ids = sorted(actor.administered_group_ids, key=str)
    return CurrentUserResponse(
        user=UserResponse.model_validate(user),
        groups=groups,
        administered_group_ids=administered_ids,
    )


@router.post("/dev/token", response_model=DevTokenResponse, include_in_schema=False)
async def issue_dev_token(
    payload: DevTokenRequest,
    request: Request,
) -> DevTokenResponse:
    """Non-production-only RS256 token helper strictly disabled when APP_ENV=production."""
    settings = cast(Settings, request.app.state.settings)
    dev_issuer = cast(DevLocalJwtIssuer | None, getattr(request.app.state, "dev_jwt_issuer", None))
    if (
        settings.app_env == "production"
        or not settings.dev_jwt_issuer_enabled
        or dev_issuer is None
    ):
        raise AppHttpError(
            status_code=status.HTTP_404_NOT_FOUND,
            code="NOT_FOUND",
            message="Resource not found",
        )
    token = dev_issuer.issue_token(subject=payload.subject, ttl_seconds=payload.ttl_seconds)
    return DevTokenResponse(access_token=token)
