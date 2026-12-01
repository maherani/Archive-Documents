"""Shared authentication, ActorContext, DB session, and access_path dependencies (T024).

All access paths (`UI_API`, `PROGRAMMATIC_API`, and `BACKGROUND_WORKER`) authenticate through
the exact same `authenticate_and_resolve_actor(...)` pipeline verifying signed OIDC/JWT tokens
via `TokenVerifier`, dynamically resolving PostgreSQL group memberships on every call, and
recording fail-closed `AUTH_FAILURE` Audit Log entries on any authentication failure.
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from typing import cast

from fastapi import Request
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.application.audit_service import AuditSafeDetails, AuditService
from app.domain.authorization import AuthorizationService
from app.domain.models import (
    AccessPath,
    ActorContext,
    AuditActionType,
    AuditOutcome,
    AuditTargetType,
)
from app.domain.ports.identity import TokenVerificationError, TokenVerifier
from app.domain.ports.storage import StorageBackend
from app.infrastructure.db.orm_models import GroupMembershipORM, GroupORM, UserORM
from app.infrastructure.db.session import DatabaseSessionManager


def resolve_http_access_path(request: Request) -> AccessPath:
    """Tag HTTP calls as UI_API or PROGRAMMATIC_API (never trusting unauthenticated bypasses)."""
    header_val = request.headers.get("X-Access-Path", "").strip().upper()
    if header_val == AccessPath.PROGRAMMATIC_API.value:
        return AccessPath.PROGRAMMATIC_API
    return AccessPath.UI_API


def extract_bearer_token(authorization_header: str | None) -> str | None:
    """Extract raw JWT from a standard `Authorization: Bearer <token>` header."""
    if not authorization_header:
        return None
    parts = authorization_header.strip().split(" ", 1)
    if len(parts) != 2 or parts[0].lower() != "bearer":
        return None
    token = parts[1].strip()
    return token if token else None


async def authenticate_and_resolve_actor(
    token: str | None,
    *,
    access_path: AccessPath,
    token_verifier: TokenVerifier,
    session_factory: async_sessionmaker[AsyncSession],
    audit_service: AuditService,
) -> ActorContext:
    """Verify OIDC/JWT token and resolve live ActorContext across ALL access paths.

    Used identically by FastAPI HTTP routes (`UI_API`, `PROGRAMMATIC_API`) and internal
    background workers (`BACKGROUND_WORKER`).
    """
    if not token or not token.strip():
        await audit_service.record_and_commit(
            actor=ActorContext.unauthenticated(access_path=access_path),
            action_type=AuditActionType.AUTH_FAILURE,
            outcome=AuditOutcome.DENIED,
            reason_code="MISSING_TOKEN",
            target_type=AuditTargetType.SYSTEM,
            safe_details=AuditSafeDetails(http_status=401),
        )
        raise TokenVerificationError("Missing bearer token", reason_code="MISSING_TOKEN")

    try:
        claims = await token_verifier.verify_token(token)
    except TokenVerificationError as exc:
        await audit_service.record_and_commit(
            actor=ActorContext.unauthenticated(access_path=access_path),
            action_type=AuditActionType.AUTH_FAILURE,
            outcome=AuditOutcome.DENIED,
            reason_code=exc.reason_code,
            target_type=AuditTargetType.SYSTEM,
            safe_details=AuditSafeDetails(http_status=401),
        )
        raise

    async with session_factory() as session:
        user_stmt = select(UserORM).where(UserORM.external_subject == claims.subject)
        user = (await session.execute(user_stmt)).scalar_one_or_none()

        if user is None:
            await audit_service.record_and_commit(
                actor=ActorContext.unauthenticated(
                    access_path=access_path,
                    external_subject=claims.subject,
                ),
                action_type=AuditActionType.AUTH_FAILURE,
                outcome=AuditOutcome.DENIED,
                reason_code="UNKNOWN_SUBJECT",
                target_type=AuditTargetType.USER,
                safe_details=AuditSafeDetails(http_status=401),
            )
            raise TokenVerificationError("Unknown user subject", reason_code="UNKNOWN_SUBJECT")

        if not user.is_active:
            await audit_service.record_and_commit(
                actor=ActorContext.unauthenticated(
                    access_path=access_path,
                    external_subject=claims.subject,
                ),
                action_type=AuditActionType.AUTH_FAILURE,
                outcome=AuditOutcome.DENIED,
                reason_code="INACTIVE_USER",
                target_type=AuditTargetType.USER,
                target_id=user.id,
                safe_details=AuditSafeDetails(http_status=401),
            )
            raise TokenVerificationError("User account is inactive", reason_code="INACTIVE_USER")

        group_ids_rows = (
            await session.execute(
                select(GroupMembershipORM.group_id).where(GroupMembershipORM.user_id == user.id)
            )
        ).scalars()
        admin_group_rows = (
            await session.execute(
                select(GroupORM.id).where(GroupORM.group_admin_user_id == user.id)
            )
        ).scalars()

        return ActorContext(
            user_id=user.id,
            external_subject=user.external_subject,
            username=user.username,
            display_name=user.display_name,
            is_super_admin=user.is_super_admin,
            is_active=user.is_active,
            group_ids=frozenset(group_ids_rows.all()),
            administered_group_ids=frozenset(admin_group_rows.all()),
            access_path=access_path,
        )


async def get_db_session(request: Request) -> AsyncIterator[AsyncSession]:
    """Yield a least-privilege Runtime DB AsyncSession per request."""
    db_manager = cast(DatabaseSessionManager, request.app.state.db_manager)
    async with db_manager.session() as session:
        yield session


def get_audit_service(request: Request) -> AuditService:
    """Return the app-scoped fail-closed AuditService."""
    return cast(AuditService, request.app.state.audit_service)


def get_authorization_service(request: Request) -> AuthorizationService:
    """Return the app-scoped Default Deny AuthorizationService."""
    return cast(AuthorizationService, request.app.state.authorization_service)


def get_storage_backend(request: Request) -> StorageBackend:
    """Return the app-scoped StorageBackend implementation."""
    return cast(StorageBackend, request.app.state.storage_backend)


async def get_current_actor(request: Request) -> ActorContext:
    """Authenticate an incoming HTTP request and return its live ActorContext."""
    token = extract_bearer_token(request.headers.get("Authorization"))
    access_path = resolve_http_access_path(request)
    token_verifier = cast(TokenVerifier, request.app.state.token_verifier)
    db_manager = cast(DatabaseSessionManager, request.app.state.db_manager)
    audit_service = cast(AuditService, request.app.state.audit_service)
    return await authenticate_and_resolve_actor(
        token,
        access_path=access_path,
        token_verifier=token_verifier,
        session_factory=db_manager.session_factory,
        audit_service=audit_service,
    )
