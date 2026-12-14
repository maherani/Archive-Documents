"""Idempotent, conditional, audited Super Admin bootstrap service (T023).

Uses ONLY `BOOTSTRAP_SUPER_ADMIN_SUBJECT` (external OIDC `sub` claim — zero passwords or secrets).
Creates the initial Super Admin strictly when no active Super Admin exists in `users`, and records
an immutable Audit Log entry inside the same ACID transaction. Subsequent runs are safe no-ops
that never duplicate or overwrite existing Super Admins.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, datetime
from uuid import UUID, uuid4

from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.application.audit_service import AuditSafeDetails, AuditService
from app.domain.models import (
    AccessPath,
    ActorContext,
    AuditActionType,
    AuditOutcome,
    AuditTargetType,
)
from app.domain.normalization import normalize_fa
from app.domain.password_policy import validate_password_policy
from app.infrastructure.auth.password_hasher import hash_password
from app.infrastructure.db.orm_models import UserORM

_BOOTSTRAP_ADVISORY_LOCK_KEY = 420_001_001


@dataclass(frozen=True, slots=True)
class BootstrapResult:
    """Outcome summary of an idempotent Super Admin bootstrap invocation."""

    created: bool
    user_id: UUID
    external_subject: str
    reason: str


class BootstrapService:
    """Safely provisions the initial Super Admin actor using an external OIDC `sub`."""

    def __init__(self, audit_service: AuditService) -> None:
        self._audit_service = audit_service

    async def ensure_initial_super_admin(
        self,
        session: AsyncSession,
        *,
        external_subject: str,
        username: str = "superadmin",
        display_name: str = "System Administrator",
        access_path: AccessPath = AccessPath.BACKGROUND_WORKER,
        initial_password: str | None = None,
    ) -> BootstrapResult:
        """Idempotently create the initial Super Admin if none exists, auditing atomically."""
        cleaned_subject = external_subject.strip()
        if not cleaned_subject or cleaned_subject.upper().startswith("CHANGE_ME"):
            raise ValueError(
                "BOOTSTRAP_SUPER_ADMIN_SUBJECT must be set to a valid external OIDC subject "
                "(not empty or a CHANGE_ME placeholder)."
            )

        cleaned_username = username.strip()
        cleaned_display = display_name.strip()
        if not cleaned_username or not cleaned_display:
            raise ValueError("Bootstrap username and display_name must be non-empty.")

        # Serialize concurrent bootstrap runs inside the transaction.
        await session.execute(
            text("SELECT pg_advisory_xact_lock(:lock_key)"),
            {"lock_key": _BOOTSTRAP_ADVISORY_LOCK_KEY},
        )

        existing_super_admin_stmt = (
            select(UserORM)
            .where(UserORM.is_super_admin.is_(True), UserORM.is_active.is_(True))
            .order_by(UserORM.created_at.asc())
            .limit(1)
        )
        existing_admin = (await session.execute(existing_super_admin_stmt)).scalar_one_or_none()
        cleaned_initial_pw = (
            initial_password if initial_password is not None and initial_password != "" else None
        )
        if existing_admin is not None:
            if cleaned_initial_pw is not None and existing_admin.password_hash is None:
                validate_password_policy(cleaned_initial_pw, username=existing_admin.username)
                pw_hash = await hash_password(cleaned_initial_pw)
                now = datetime.now(tz=UTC)
                existing_admin.password_hash = pw_hash
                existing_admin.must_change_password = True
                existing_admin.password_updated_at = now
                existing_admin.updated_at = now
                bootstrap_actor = ActorContext.unauthenticated(
                    access_path=access_path,
                    external_subject="SYSTEM_BOOTSTRAP",
                )
                await self._audit_service.record_in_transaction(
                    session,
                    actor=bootstrap_actor,
                    action_type=AuditActionType.ADMIN_PASSWORD_RESET,
                    outcome=AuditOutcome.SUCCESS,
                    reason_code="SUPER_ADMIN_INITIAL_PASSWORD_PROVISIONED",
                    target_type=AuditTargetType.USER,
                    target_id=existing_admin.id,
                    safe_details=AuditSafeDetails(
                        bootstrap=True,
                        must_change_password=True,
                    ),
                )
                await session.commit()
                return BootstrapResult(
                    created=False,
                    user_id=existing_admin.id,
                    external_subject=existing_admin.external_subject,
                    reason="SUPER_ADMIN_INITIAL_PASSWORD_PROVISIONED",
                )
            return BootstrapResult(
                created=False,
                user_id=existing_admin.id,
                external_subject=existing_admin.external_subject,
                reason="SUPER_ADMIN_ALREADY_EXISTS",
            )

        pw_hash_new: str | None = None
        pw_updated_at: datetime | None = None
        must_change = False
        if cleaned_initial_pw is not None:
            validate_password_policy(cleaned_initial_pw, username=cleaned_username)
            pw_hash_new = await hash_password(cleaned_initial_pw)
            pw_updated_at = datetime.now(tz=UTC)
            must_change = True

        user_id = uuid4()
        new_admin = UserORM(
            id=user_id,
            external_subject=cleaned_subject,
            username=cleaned_username,
            display_name=cleaned_display,
            display_name_normalized=normalize_fa(cleaned_display),
            email=None,
            is_super_admin=True,
            is_active=True,
            password_hash=pw_hash_new,
            must_change_password=must_change,
            password_updated_at=pw_updated_at,
        )
        session.add(new_admin)
        await session.flush()

        bootstrap_actor = ActorContext.unauthenticated(
            access_path=access_path,
            external_subject="SYSTEM_BOOTSTRAP",
        )
        await self._audit_service.record_in_transaction(
            session,
            actor=bootstrap_actor,
            action_type=AuditActionType.USER_CREATE,
            outcome=AuditOutcome.SUCCESS,
            reason_code="SUPER_ADMIN_BOOTSTRAPPED",
            target_type=AuditTargetType.USER,
            target_id=user_id,
            safe_details=AuditSafeDetails(
                bootstrap=True,
                detail_note="Initial Super Admin provisioned via BOOTSTRAP_SUPER_ADMIN_SUBJECT",
            ),
        )
        await session.commit()

        return BootstrapResult(
            created=True,
            user_id=user_id,
            external_subject=cleaned_subject,
            reason="SUPER_ADMIN_CREATED",
        )
