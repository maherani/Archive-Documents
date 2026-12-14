"""Transactional authentication and password lifecycle service (Slice 8, T017)."""

from __future__ import annotations

import secrets
from datetime import UTC, datetime, timedelta
from uuid import UUID

from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.api.errors import AppHttpError
from app.api.v1.schemas_auth import (
    AdminSetPasswordResponse,
    AuthStatusResponse,
    ChangePasswordResponse,
    LoginResponse,
)
from app.api.v1.schemas_identity_groups import (
    CurrentUserGroupItem,
    CurrentUserResponse,
    UserResponse,
)
from app.application.audit_service import AuditSafeDetails, AuditService, AuditUnavailableError
from app.config import Settings
from app.domain.authorization import AuthorizationDeniedError
from app.domain.models import (
    AccessPath,
    ActorContext,
    AuditActionType,
    AuditOutcome,
    AuditTargetType,
)
from app.domain.password_policy import (
    PasswordPolicyViolationError,
    validate_login_password_bounds,
    validate_password_policy,
)
from app.domain.ports.identity import TokenVerificationError
from app.infrastructure.auth.password_hasher import (
    hash_password,
    verify_dummy_password,
    verify_password,
)
from app.infrastructure.db.orm_models import UserORM
from app.infrastructure.db.repositories.auth_session_repo import (
    AuthSessionRepository,
    hash_session_token,
)
from app.infrastructure.db.repositories.user_group_repo import (
    ActorGroupMembershipRow,
    UserRepository,
)


def _build_current_user_response(
    user: UserORM,
    group_rows: list[ActorGroupMembershipRow],
) -> CurrentUserResponse:
    groups = [
        CurrentUserGroupItem(
            id=row.group_id,
            name=row.name,
            is_group_admin=row.is_group_admin,
        )
        for row in group_rows
    ]
    administered_ids = sorted(
        (row.group_id for row in group_rows if row.is_group_admin),
        key=str,
    )
    return CurrentUserResponse(
        user=UserResponse.model_validate(user),
        groups=groups,
        administered_group_ids=administered_ids,
    )


async def _commit_fail_closed(session: AsyncSession) -> None:
    try:
        await session.commit()
    except SQLAlchemyError as exc:
        await session.rollback()
        raise AuditUnavailableError(
            "Mandatory audit log persistence failed; transaction rolled back."
        ) from exc


class AuthService:
    """Orchestrates login, anti-enumeration, lockout, session issuance/revocation, and rotation."""

    def __init__(
        self,
        *,
        session_factory: async_sessionmaker[AsyncSession],
        settings: Settings,
        audit_service: AuditService,
        user_repo: UserRepository | None = None,
        session_repo: AuthSessionRepository | None = None,
    ) -> None:
        self._session_factory = session_factory
        self._settings = settings
        self._audit = audit_service
        self._users = user_repo or UserRepository()
        self._sessions = session_repo or AuthSessionRepository()

    async def login(
        self,
        *,
        username: str,
        password: str,
        remember_me: bool,
        access_path: AccessPath,
    ) -> LoginResponse:
        """Authenticate username/password with dummy-KDF timing parity and FOR UPDATE lockout."""
        validate_login_password_bounds(password)
        now = datetime.now(tz=UTC)

        async with self._session_factory() as read_session:
            candidate = await self._users.get_by_username_ci(read_session, username)

        ineligible_reason: str | None = None
        if candidate is None:
            ineligible_reason = "UNKNOWN_USER"
        elif not candidate.is_active:
            ineligible_reason = "INACTIVE_USER"
        elif not candidate.password_hash:
            ineligible_reason = "PASSWORD_NOT_SET"
        elif candidate.locked_until is not None and candidate.locked_until > now:
            ineligible_reason = "ACCOUNT_LOCKED"

        if ineligible_reason is not None:
            await verify_dummy_password(password)
            await self._audit.record_and_commit(
                actor=ActorContext.unauthenticated(
                    access_path=access_path,
                    external_subject=candidate.external_subject
                    if candidate is not None
                    else "UNAUTHENTICATED",
                ),
                action_type=AuditActionType.AUTH_FAILURE,
                outcome=AuditOutcome.DENIED,
                reason_code=ineligible_reason,
                target_type=AuditTargetType.USER
                if candidate is not None
                else AuditTargetType.SYSTEM,
                target_id=candidate.id if candidate is not None else None,
                safe_details=AuditSafeDetails(http_status=401, auth_method="local_password"),
            )
            raise TokenVerificationError(
                "Invalid username or password.",
                reason_code=ineligible_reason,
            )

        if candidate is None or candidate.password_hash is None:
            raise TokenVerificationError(
                "Invalid username or password.",
                reason_code="PASSWORD_NOT_SET",
            )
        password_ok = await verify_password(password, candidate.password_hash)

        async with self._session_factory() as session:
            locked_user = await self._users.get_by_id_for_update(session, candidate.id)
            now_tx = datetime.now(tz=UTC)

            if locked_user is None or not locked_user.is_active or not locked_user.password_hash:
                reason = "INACTIVE_USER" if locked_user is not None else "UNKNOWN_USER"
                await self._audit.record_in_transaction(
                    session,
                    actor=ActorContext.unauthenticated(
                        access_path=access_path,
                        external_subject=locked_user.external_subject
                        if locked_user is not None
                        else "UNAUTHENTICATED",
                    ),
                    action_type=AuditActionType.AUTH_FAILURE,
                    outcome=AuditOutcome.DENIED,
                    reason_code=reason,
                    target_type=AuditTargetType.USER
                    if locked_user is not None
                    else AuditTargetType.SYSTEM,
                    target_id=locked_user.id if locked_user is not None else None,
                    safe_details=AuditSafeDetails(http_status=401, auth_method="local_password"),
                )
                await _commit_fail_closed(session)
                raise TokenVerificationError("Invalid username or password.", reason_code=reason)

            if locked_user.locked_until is not None and locked_user.locked_until > now_tx:
                await self._audit.record_in_transaction(
                    session,
                    actor=ActorContext.unauthenticated(
                        access_path=access_path,
                        external_subject=locked_user.external_subject,
                    ),
                    action_type=AuditActionType.AUTH_FAILURE,
                    outcome=AuditOutcome.DENIED,
                    reason_code="ACCOUNT_LOCKED",
                    target_type=AuditTargetType.USER,
                    target_id=locked_user.id,
                    safe_details=AuditSafeDetails(http_status=401, auth_method="local_password"),
                )
                await _commit_fail_closed(session)
                raise TokenVerificationError(
                    "Invalid username or password.",
                    reason_code="ACCOUNT_LOCKED",
                )

            if locked_user.locked_until is not None and locked_user.locked_until <= now_tx:
                locked_user.failed_login_attempts = 0
                locked_user.locked_until = None

            if not password_ok:
                locked_user.failed_login_attempts += 1
                locked_user.updated_at = now_tx
                fail_actor = ActorContext.unauthenticated(
                    access_path=access_path,
                    external_subject=locked_user.external_subject,
                )
                await self._audit.record_in_transaction(
                    session,
                    actor=fail_actor,
                    action_type=AuditActionType.AUTH_FAILURE,
                    outcome=AuditOutcome.DENIED,
                    reason_code="INVALID_CREDENTIALS",
                    target_type=AuditTargetType.USER,
                    target_id=locked_user.id,
                    safe_details=AuditSafeDetails(
                        http_status=401,
                        failed_attempts_count=locked_user.failed_login_attempts,
                        auth_method="local_password",
                    ),
                )
                if locked_user.failed_login_attempts >= self._settings.auth_lockout_max_attempts:
                    locked_user.locked_until = now_tx + timedelta(
                        minutes=self._settings.auth_lockout_duration_minutes
                    )
                    await self._audit.record_in_transaction(
                        session,
                        actor=fail_actor,
                        action_type=AuditActionType.AUTH_ACCOUNT_LOCKED,
                        outcome=AuditOutcome.DENIED,
                        reason_code="LOCKOUT_THRESHOLD_REACHED",
                        target_type=AuditTargetType.USER,
                        target_id=locked_user.id,
                        safe_details=AuditSafeDetails(
                            http_status=401,
                            failed_attempts_count=locked_user.failed_login_attempts,
                            lockout_minutes=self._settings.auth_lockout_duration_minutes,
                            auth_method="local_password",
                        ),
                    )
                await _commit_fail_closed(session)
                raise TokenVerificationError(
                    "Invalid username or password.",
                    reason_code="INVALID_CREDENTIALS",
                )

            locked_user.failed_login_attempts = 0
            locked_user.locked_until = None
            locked_user.updated_at = now_tx

            raw_token = f"avs_{secrets.token_urlsafe(32)}"
            abs_hours = (
                self._settings.auth_session_remember_ttl_hours
                if remember_me
                else self._settings.auth_session_absolute_ttl_hours
            )
            expires_at = now_tx + timedelta(hours=abs_hours)
            idle_expires_at = min(
                expires_at,
                now_tx + timedelta(minutes=self._settings.auth_session_idle_ttl_minutes),
            )
            await self._sessions.create_session(
                session,
                user_id=locked_user.id,
                token_hash=hash_session_token(raw_token),
                now=now_tx,
                idle_expires_at=idle_expires_at,
                expires_at=expires_at,
            )

            group_rows = await self._users.list_user_groups(session, locked_user.id)
            admin_group_ids = frozenset(g.group_id for g in group_rows if g.is_group_admin)
            group_ids = frozenset(g.group_id for g in group_rows)
            success_actor = ActorContext(
                user_id=locked_user.id,
                external_subject=locked_user.external_subject,
                username=locked_user.username,
                display_name=locked_user.display_name,
                is_super_admin=locked_user.is_super_admin,
                is_active=locked_user.is_active,
                group_ids=group_ids,
                administered_group_ids=admin_group_ids,
                access_path=access_path,
                must_change_password=locked_user.must_change_password,
            )
            await self._audit.record_in_transaction(
                session,
                actor=success_actor,
                action_type=AuditActionType.AUTH_LOGIN_SUCCESS,
                outcome=AuditOutcome.SUCCESS,
                reason_code="OK",
                target_type=AuditTargetType.USER,
                target_id=locked_user.id,
                safe_details=AuditSafeDetails(
                    must_change_password=locked_user.must_change_password,
                    auth_method="local_password",
                ),
            )
            await _commit_fail_closed(session)
            return LoginResponse(
                access_token=raw_token,
                expires_at=expires_at,
                must_change_password=locked_user.must_change_password,
                me=_build_current_user_response(locked_user, group_rows),
            )

    async def get_auth_status(
        self,
        session: AsyncSession,
        actor: ActorContext,
        *,
        session_expires_at: datetime | None,
    ) -> AuthStatusResponse:
        """Hydrate current auth status including must_change_password without modifying /me."""
        if not actor.is_authenticated or actor.user_id is None:
            raise TokenVerificationError("Unauthenticated actor", reason_code="MISSING_TOKEN")
        user = await self._users.get_by_id(session, actor.user_id)
        if user is None or not user.is_active:
            raise TokenVerificationError("User not active", reason_code="INACTIVE_USER")
        group_rows = await self._users.list_user_groups(session, user.id)
        auth_method = "local_session" if actor.auth_session_id is not None else "oidc_jwt"
        return AuthStatusResponse(
            auth_method=auth_method,
            must_change_password=actor.must_change_password,
            session_expires_at=session_expires_at,
            me=_build_current_user_response(user, group_rows),
        )

    async def logout(
        self,
        session: AsyncSession,
        actor: ActorContext,
    ) -> None:
        """Revoke the caller's active local session and record fail-closed AUTH_LOGOUT."""
        if not actor.is_authenticated or actor.user_id is None:
            raise TokenVerificationError("Unauthenticated actor", reason_code="MISSING_TOKEN")
        now = datetime.now(tz=UTC)
        if actor.auth_session_id is not None:
            await self._sessions.revoke_session(
                session,
                auth_session_id=actor.auth_session_id,
                now=now,
                reason="LOGOUT",
            )
        await self._audit.record_in_transaction(
            session,
            actor=actor,
            action_type=AuditActionType.AUTH_LOGOUT,
            outcome=AuditOutcome.SUCCESS,
            reason_code="OK",
            target_type=AuditTargetType.USER,
            target_id=actor.user_id,
            safe_details=AuditSafeDetails(
                auth_method="local_session" if actor.auth_session_id is not None else "oidc_jwt"
            ),
        )
        await _commit_fail_closed(session)

    async def change_password(
        self,
        session: AsyncSession,
        actor: ActorContext,
        *,
        current_password: str,
        new_password: str,
    ) -> ChangePasswordResponse:
        """Verify current password, rotate to new scrypt hash, and revoke all prior sessions."""
        if not actor.is_authenticated or actor.user_id is None:
            raise TokenVerificationError("Unauthenticated actor", reason_code="MISSING_TOKEN")

        user = await self._users.get_by_id(session, actor.user_id)
        if user is None or not user.is_active:
            raise TokenVerificationError("User not active", reason_code="INACTIVE_USER")

        if not user.password_hash:
            await verify_dummy_password(current_password)
            await self._audit.record_and_commit(
                actor=actor,
                action_type=AuditActionType.AUTH_FAILURE,
                outcome=AuditOutcome.DENIED,
                reason_code="INVALID_CURRENT_PASSWORD",
                target_type=AuditTargetType.USER,
                target_id=user.id,
                safe_details=AuditSafeDetails(http_status=422, auth_method="local_password"),
            )
            raise PasswordPolicyViolationError(
                "Current password is incorrect.",
                reason_code="INVALID_CURRENT_PASSWORD",
            )

        current_ok = await verify_password(current_password, user.password_hash)
        if not current_ok:
            await self._audit.record_and_commit(
                actor=actor,
                action_type=AuditActionType.AUTH_FAILURE,
                outcome=AuditOutcome.DENIED,
                reason_code="INVALID_CURRENT_PASSWORD",
                target_type=AuditTargetType.USER,
                target_id=user.id,
                safe_details=AuditSafeDetails(http_status=422, auth_method="local_password"),
            )
            raise PasswordPolicyViolationError(
                "Current password is incorrect.",
                reason_code="INVALID_CURRENT_PASSWORD",
            )

        try:
            validate_password_policy(
                new_password,
                username=user.username,
                current_password=current_password,
            )
        except PasswordPolicyViolationError:
            await self._audit.record_and_commit(
                actor=actor,
                action_type=AuditActionType.AUTH_FAILURE,
                outcome=AuditOutcome.DENIED,
                reason_code="PASSWORD_POLICY_VIOLATION",
                target_type=AuditTargetType.USER,
                target_id=user.id,
                safe_details=AuditSafeDetails(http_status=422, auth_method="local_password"),
            )
            raise

        new_hash = await hash_password(new_password)

        locked_user = await self._users.get_by_id_for_update(session, user.id)
        if locked_user is None or not locked_user.is_active:
            raise TokenVerificationError("User not active", reason_code="INACTIVE_USER")

        now = datetime.now(tz=UTC)
        remember_horizon = False
        if actor.auth_session_id is not None:
            prior_threshold = timedelta(hours=self._settings.auth_session_absolute_ttl_hours)
            # Preserve extended remember-me horizon when the active session used remember_me.
            from sqlalchemy import select

            from app.infrastructure.db.orm_models import AuthSessionORM

            prior_row = (
                await session.execute(
                    select(AuthSessionORM).where(AuthSessionORM.id == actor.auth_session_id)
                )
            ).scalar_one_or_none()
            if (
                prior_row is not None
                and (prior_row.expires_at - prior_row.created_at) > prior_threshold
            ):
                remember_horizon = True

        revoked_count = await self._sessions.revoke_all_for_user(
            session,
            user_id=locked_user.id,
            now=now,
            reason="PASSWORD_CHANGED",
        )

        locked_user.password_hash = new_hash
        locked_user.must_change_password = False
        locked_user.password_updated_at = now
        locked_user.failed_login_attempts = 0
        locked_user.locked_until = None
        locked_user.updated_at = now

        raw_token = f"avs_{secrets.token_urlsafe(32)}"
        abs_hours = (
            self._settings.auth_session_remember_ttl_hours
            if remember_horizon
            else self._settings.auth_session_absolute_ttl_hours
        )
        expires_at = now + timedelta(hours=abs_hours)
        idle_expires_at = min(
            expires_at,
            now + timedelta(minutes=self._settings.auth_session_idle_ttl_minutes),
        )
        await self._sessions.create_session(
            session,
            user_id=locked_user.id,
            token_hash=hash_session_token(raw_token),
            now=now,
            idle_expires_at=idle_expires_at,
            expires_at=expires_at,
        )

        await self._audit.record_in_transaction(
            session,
            actor=actor,
            action_type=AuditActionType.AUTH_PASSWORD_CHANGED,
            outcome=AuditOutcome.SUCCESS,
            reason_code="OK",
            target_type=AuditTargetType.USER,
            target_id=locked_user.id,
            safe_details=AuditSafeDetails(
                must_change_password=False,
                sessions_revoked_count=revoked_count,
                auth_method="local_session" if actor.auth_session_id is not None else "oidc_jwt",
            ),
        )
        await _commit_fail_closed(session)
        return ChangePasswordResponse(
            access_token=raw_token,
            expires_at=expires_at,
            must_change_password=False,
            sessions_revoked_count=revoked_count,
        )

    async def admin_set_password(
        self,
        session: AsyncSession,
        actor: ActorContext,
        *,
        target_user_id: UUID,
        new_password: str,
        must_change_password: bool = True,
    ) -> AdminSetPasswordResponse:
        """Super-Admin-only password provisioning/reset with full target session revocation."""
        if not actor.is_authenticated or not actor.is_super_admin:
            await self._audit.record_and_commit(
                actor=actor,
                action_type=AuditActionType.AUTHZ_DENIED,
                outcome=AuditOutcome.DENIED,
                reason_code="SUPER_ADMIN_REQUIRED",
                target_type=AuditTargetType.USER,
                target_id=target_user_id,
                safe_details=AuditSafeDetails(
                    http_status=403,
                    denied_action="ADMIN_USER_PASSWORD_SET",
                ),
            )
            raise AuthorizationDeniedError(
                http_status=403,
                error_code="FORBIDDEN",
                reason_code="SUPER_ADMIN_REQUIRED",
                public_message="Super Admin authority is required.",
            )

        target = await self._users.get_by_id_for_update(session, target_user_id)
        if target is None:
            raise AppHttpError(status_code=404, code="NOT_FOUND", message="User not found")

        validate_password_policy(new_password, username=target.username)
        new_hash = await hash_password(new_password)

        now = datetime.now(tz=UTC)
        lockout_cleared = target.failed_login_attempts > 0 or target.locked_until is not None
        target.password_hash = new_hash
        target.must_change_password = must_change_password
        target.password_updated_at = now
        target.failed_login_attempts = 0
        target.locked_until = None
        target.updated_at = now

        revoked_count = await self._sessions.revoke_all_for_user(
            session,
            user_id=target.id,
            now=now,
            reason="ADMIN_PASSWORD_RESET",
        )
        await self._audit.record_in_transaction(
            session,
            actor=actor,
            action_type=AuditActionType.ADMIN_PASSWORD_RESET,
            outcome=AuditOutcome.SUCCESS,
            reason_code="OK",
            target_type=AuditTargetType.USER,
            target_id=target.id,
            safe_details=AuditSafeDetails(
                must_change_password=must_change_password,
                sessions_revoked_count=revoked_count,
            ),
        )
        await _commit_fail_closed(session)
        return AdminSetPasswordResponse(
            user_id=target.id,
            must_change_password=must_change_password,
            password_updated_at=now,
            sessions_revoked_count=revoked_count,
            lockout_cleared=lockout_cleared,
        )
