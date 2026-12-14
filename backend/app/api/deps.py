"""Shared authentication, ActorContext, DB session, and access_path dependencies (T024).

All access paths (`UI_API`, `PROGRAMMATIC_API`, and `BACKGROUND_WORKER`) authenticate through
the exact same `authenticate_and_resolve_actor(...)` pipeline verifying signed OIDC/JWT tokens
via `TokenVerifier`, dynamically resolving PostgreSQL group memberships on every call, and
recording fail-closed `AUTH_FAILURE` Audit Log entries on any authentication failure.
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from datetime import UTC, datetime
from typing import cast

from fastapi import Request
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.api.errors import PasswordChangeRequiredError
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
from app.infrastructure.db.repositories.auth_session_repo import (
    AuthSessionRepository,
    hash_session_token,
)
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
    idle_ttl_minutes: int = 480,
) -> ActorContext:
    """Verify opaque `avs_` session or OIDC/JWT token and resolve live ActorContext."""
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

    cleaned_token = token.strip()
    if cleaned_token.startswith("avs_"):
        session_repo = AuthSessionRepository()
        token_hash = hash_session_token(cleaned_token)
        async with session_factory() as session:
            found = await session_repo.get_by_token_hash_with_user(session, token_hash)
            if found is None:
                await audit_service.record_and_commit(
                    actor=ActorContext.unauthenticated(access_path=access_path),
                    action_type=AuditActionType.AUTH_FAILURE,
                    outcome=AuditOutcome.DENIED,
                    reason_code="INVALID_SESSION",
                    target_type=AuditTargetType.SYSTEM,
                    safe_details=AuditSafeDetails(http_status=401, auth_method="local_session"),
                )
                raise TokenVerificationError("Invalid session token", reason_code="INVALID_SESSION")

            auth_session, session_user = found
            now = datetime.now(tz=UTC)
            if auth_session.revoked_at is not None:
                await audit_service.record_and_commit(
                    actor=ActorContext.unauthenticated(
                        access_path=access_path,
                        external_subject=session_user.external_subject,
                    ),
                    action_type=AuditActionType.AUTH_FAILURE,
                    outcome=AuditOutcome.DENIED,
                    reason_code="SESSION_REVOKED",
                    target_type=AuditTargetType.USER,
                    target_id=session_user.id,
                    safe_details=AuditSafeDetails(http_status=401, auth_method="local_session"),
                )
                raise TokenVerificationError(
                    "Session has been revoked", reason_code="SESSION_REVOKED"
                )

            if now >= auth_session.expires_at or now >= auth_session.idle_expires_at:
                await audit_service.record_and_commit(
                    actor=ActorContext.unauthenticated(
                        access_path=access_path,
                        external_subject=session_user.external_subject,
                    ),
                    action_type=AuditActionType.AUTH_FAILURE,
                    outcome=AuditOutcome.DENIED,
                    reason_code="SESSION_EXPIRED",
                    target_type=AuditTargetType.USER,
                    target_id=session_user.id,
                    safe_details=AuditSafeDetails(http_status=401, auth_method="local_session"),
                )
                raise TokenVerificationError("Session has expired", reason_code="SESSION_EXPIRED")

            if not session_user.is_active:
                await audit_service.record_and_commit(
                    actor=ActorContext.unauthenticated(
                        access_path=access_path,
                        external_subject=session_user.external_subject,
                    ),
                    action_type=AuditActionType.AUTH_FAILURE,
                    outcome=AuditOutcome.DENIED,
                    reason_code="INACTIVE_USER",
                    target_type=AuditTargetType.USER,
                    target_id=session_user.id,
                    safe_details=AuditSafeDetails(http_status=401, auth_method="local_session"),
                )
                raise TokenVerificationError(
                    "User account is inactive", reason_code="INACTIVE_USER"
                )

            await session_repo.touch_last_seen_if_stale(
                session,
                auth_session_id=auth_session.id,
                now=now,
                idle_ttl_minutes=idle_ttl_minutes,
            )
            await session.commit()

            group_ids_rows = (
                await session.execute(
                    select(GroupMembershipORM.group_id).where(
                        GroupMembershipORM.user_id == session_user.id
                    )
                )
            ).scalars()
            admin_group_rows = (
                await session.execute(
                    select(GroupORM.id).where(GroupORM.group_admin_user_id == session_user.id)
                )
            ).scalars()

            return ActorContext(
                user_id=session_user.id,
                external_subject=session_user.external_subject,
                username=session_user.username,
                display_name=session_user.display_name,
                is_super_admin=session_user.is_super_admin,
                is_active=session_user.is_active,
                group_ids=frozenset(group_ids_rows.all()),
                administered_group_ids=frozenset(admin_group_rows.all()),
                access_path=access_path,
                auth_session_id=auth_session.id,
                must_change_password=session_user.must_change_password,
            )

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


async def get_current_actor_allow_password_change(request: Request) -> ActorContext:
    """Authenticate an HTTP request without blocking sessions with must_change_password=True."""
    token = extract_bearer_token(request.headers.get("Authorization"))
    access_path = resolve_http_access_path(request)
    token_verifier = cast(TokenVerifier, request.app.state.token_verifier)
    db_manager = cast(DatabaseSessionManager, request.app.state.db_manager)
    audit_service = cast(AuditService, request.app.state.audit_service)
    settings = getattr(request.app.state, "settings", None)
    idle_ttl = int(getattr(settings, "auth_session_idle_ttl_minutes", 480))
    return await authenticate_and_resolve_actor(
        token,
        access_path=access_path,
        token_verifier=token_verifier,
        session_factory=db_manager.session_factory,
        audit_service=audit_service,
        idle_ttl_minutes=idle_ttl,
    )


async def get_current_actor(request: Request) -> ActorContext:
    """Authenticate an HTTP request and enforce mandatory password rotation before operations."""
    actor = await get_current_actor_allow_password_change(request)
    if actor.must_change_password:
        audit_service = get_audit_service(request)
        await audit_service.record_and_commit(
            actor=actor,
            action_type=AuditActionType.AUTHZ_DENIED,
            outcome=AuditOutcome.DENIED,
            reason_code="PASSWORD_CHANGE_REQUIRED",
            target_type=AuditTargetType.USER,
            target_id=actor.user_id,
            safe_details=AuditSafeDetails(
                http_status=403,
                denied_action="PASSWORD_CHANGE_REQUIRED",
            ),
        )
        raise PasswordChangeRequiredError()
    return actor
