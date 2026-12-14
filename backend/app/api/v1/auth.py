"""Hidden authentication router for Slice 8 username/password login & session lifecycle (T023)."""

from __future__ import annotations

from typing import Annotated, cast

from fastapi import APIRouter, Depends, Request, Response, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import (
    get_audit_service,
    get_current_actor_allow_password_change,
    get_db_session,
    resolve_http_access_path,
)
from app.api.errors import RateLimitExceededError
from app.api.v1.schemas_auth import (
    AuthStatusResponse,
    ChangePasswordRequest,
    ChangePasswordResponse,
    LoginRequest,
    LoginResponse,
)
from app.application.audit_service import AuditSafeDetails, AuditService
from app.application.auth_service import AuthService
from app.config import Settings
from app.domain.models import (
    ActorContext,
    AuditActionType,
    AuditOutcome,
    AuditTargetType,
)
from app.infrastructure.auth.rate_limiter import LoginRateLimiter
from app.infrastructure.db.orm_models import AuthSessionORM
from app.infrastructure.db.session import DatabaseSessionManager

router = APIRouter(
    prefix="/auth",
    tags=["Auth"],
    include_in_schema=False,
)


def _extract_client_ip(request: Request) -> str:
    real_ip = request.headers.get("X-Real-IP", "").strip()
    if real_ip:
        return real_ip
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


def _build_auth_service(request: Request) -> AuthService:
    db_manager = cast(DatabaseSessionManager, request.app.state.db_manager)
    settings = cast(Settings, request.app.state.settings)
    audit_service = cast(AuditService, request.app.state.audit_service)
    return AuthService(
        session_factory=db_manager.session_factory,
        settings=settings,
        audit_service=audit_service,
    )


@router.post("/login", response_model=LoginResponse)
async def login(
    payload: LoginRequest,
    request: Request,
    audit_service: Annotated[AuditService, Depends(get_audit_service)],
) -> LoginResponse:
    """Authenticate an active user with username and password (anti-enumeration + rate limit)."""
    access_path = resolve_http_access_path(request)
    rate_limiter = cast(LoginRateLimiter, request.app.state.login_rate_limiter)
    client_ip = _extract_client_ip(request)
    allowed, retry_after = rate_limiter.check_and_record(client_ip, payload.username)
    if not allowed:
        await audit_service.record_and_commit(
            actor=ActorContext.unauthenticated(access_path=access_path),
            action_type=AuditActionType.AUTH_FAILURE,
            outcome=AuditOutcome.DENIED,
            reason_code="RATE_LIMITED",
            target_type=AuditTargetType.SYSTEM,
            safe_details=AuditSafeDetails(http_status=429, auth_method="local_password"),
        )
        raise RateLimitExceededError(retry_after_seconds=retry_after)

    service = _build_auth_service(request)
    return await service.login(
        username=payload.username,
        password=payload.password,
        remember_me=payload.remember_me,
        access_path=access_path,
    )


@router.get("/status", response_model=AuthStatusResponse)
async def get_auth_status(
    request: Request,
    actor: Annotated[ActorContext, Depends(get_current_actor_allow_password_change)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> AuthStatusResponse:
    """Hydrate authenticated session status including must_change_password."""
    session_expires_at = None
    if actor.auth_session_id is not None:
        row = (
            await session.execute(
                select(AuthSessionORM.expires_at).where(
                    AuthSessionORM.id == actor.auth_session_id
                )
            )
        ).scalar_one_or_none()
        session_expires_at = row

    service = _build_auth_service(request)
    return await service.get_auth_status(
        session,
        actor,
        session_expires_at=session_expires_at,
    )


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(
    request: Request,
    actor: Annotated[ActorContext, Depends(get_current_actor_allow_password_change)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> Response:
    """Revoke the current local session and record fail-closed AUTH_LOGOUT."""
    service = _build_auth_service(request)
    await service.logout(session, actor)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/change-password", response_model=ChangePasswordResponse)
async def change_password(
    payload: ChangePasswordRequest,
    request: Request,
    actor: Annotated[ActorContext, Depends(get_current_actor_allow_password_change)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> ChangePasswordResponse:
    """Self-service password rotation revoking all prior sessions and issuing a fresh token."""
    service = _build_auth_service(request)
    return await service.change_password(
        session,
        actor,
        current_password=payload.current_password,
        new_password=payload.new_password,
    )
