"""Hidden Super-Admin-only password provisioning and reset router (Slice 8, T024).

Uses the Slice 7 guard-before-parse pattern (zero typed path/body params in the route signature)
so non-Super-Admin callers always receive deterministic 403 FORBIDDEN + fail-closed AUTHZ_DENIED
before JSON body parsing, UUID validation, or target user lookup.
"""

from __future__ import annotations

import json
from collections.abc import Awaitable, Callable
from typing import Annotated, cast
from uuid import UUID

from fastapi import APIRouter, Depends, Request, status
from pydantic import ValidationError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import (
    get_audit_service,
    get_authorization_service,
    get_current_actor,
    get_db_session,
)
from app.api.errors import AppHttpError
from app.api.v1.schemas_auth import AdminSetPasswordRequest, AdminSetPasswordResponse
from app.application.audit_service import AuditService
from app.application.auth_service import AuthService
from app.config import Settings
from app.domain.authorization import AuthorizationService
from app.domain.models import ActorContext, AuditTargetType
from app.infrastructure.db.session import DatabaseSessionManager

router = APIRouter(
    prefix="/admin/users",
    tags=["AdminUserPassword"],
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
    async def _guard(
        request: Request,
        actor: Annotated[ActorContext, Depends(get_current_actor)],
        audit_service: Annotated[AuditService, Depends(get_audit_service)],
        authz_service: Annotated[AuthorizationService, Depends(get_authorization_service)],
    ) -> ActorContext:
        raw_user_id = request.path_params.get("user_id")
        target_id = _try_parse_uuid(str(raw_user_id)) if raw_user_id is not None else None
        await authz_service.require_super_admin(
            actor,
            denied_action=denied_action,
            audit_service=audit_service,
            target_type=AuditTargetType.USER,
            target_id=target_id,
        )
        return actor

    return _guard


def _parse_user_id_after_guard(request: Request) -> UUID:
    raw = request.path_params.get("user_id")
    parsed = _try_parse_uuid(str(raw) if raw is not None else None)
    if parsed is None:
        raise AppHttpError(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            code="VALIDATION_ERROR",
            message="Path parameter user_id must be a valid UUID.",
        )
    return parsed


async def _parse_payload_after_guard(request: Request) -> AdminSetPasswordRequest:
    raw_bytes = await request.body()
    try:
        raw_json = json.loads(raw_bytes)
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise AppHttpError(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            code="VALIDATION_ERROR",
            message="Request payload must be valid JSON.",
        ) from exc

    try:
        return AdminSetPasswordRequest.model_validate(raw_json)
    except ValidationError as exc:
        raise AppHttpError(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            code="VALIDATION_ERROR",
            message="Request payload failed strict validation.",
        ) from exc


@router.post("/{user_id}/password", response_model=AdminSetPasswordResponse)
async def admin_set_user_password(
    request: Request,
    actor: Annotated[
        ActorContext,
        Depends(_require_super_admin_guard("ADMIN_USER_PASSWORD_SET")),
    ],
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> AdminSetPasswordResponse:
    """Super-Admin-only initial password provisioning or password reset."""
    target_user_id = _parse_user_id_after_guard(request)
    payload = await _parse_payload_after_guard(request)

    db_manager = cast(DatabaseSessionManager, request.app.state.db_manager)
    settings = cast(Settings, request.app.state.settings)
    audit_service = cast(AuditService, request.app.state.audit_service)
    service = AuthService(
        session_factory=db_manager.session_factory,
        settings=settings,
        audit_service=audit_service,
    )
    return await service.admin_set_password(
        session,
        actor,
        target_user_id=target_user_id,
        new_password=payload.password,
        must_change_password=payload.must_change_password,
    )
