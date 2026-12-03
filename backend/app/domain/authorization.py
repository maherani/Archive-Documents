"""Server-side Default Deny authorization engine (T022).

Enforces Feature 001 access control and zero-existence-leakage invariants:
- Default Deny everywhere; ClassificationLevel is NEVER used for access restriction (FR-018).
- Super Admin full administrative authority (still obeying Audit Log immutability).
- Group Admin strict per-group scoping (zero authority in other groups; FR-005 to FR-007, Q1).
- Unified Read/Write downward inheritance via `folder_closure` + multi-group union (WRITE > READ).
- Post-upload metadata editability: Super Admin OR (original uploader AND active WRITE; FR-017, Q2).
- Deterministic 404 vs 403 error semantics:
  - 404 NOT_FOUND whenever caller has ZERO authorized visibility on a target resource/group
    (including non-Group-Admin calling `/group-admin/groups/{id}/*`).
  - 403 FORBIDDEN whenever caller already holds Read/Write visibility on the target resource
    but attempts a forbidden action, or when a non-Super-Admin calls `/admin/*`.
  - ALWAYS records exact internal `AUTHZ_DENIED` reason in `audit_logs` via
    fail-closed AuditService.
"""

from __future__ import annotations

from typing import Literal
from uuid import UUID

from sqlalchemy import case, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.application.audit_service import AuditSafeDetails, AuditService
from app.domain.models import (
    ActorContext,
    AuditActionType,
    AuditOutcome,
    AuditTargetType,
    EffectivePermission,
    PermissionLevel,
)
from app.infrastructure.db.orm_models import (
    FolderClosureORM,
    GroupFolderPermissionORM,
    GroupMembershipORM,
)


class AuthorizationDeniedError(Exception):
    """Base error for deterministic server-side authorization denials."""

    def __init__(
        self,
        *,
        http_status: Literal[403, 404],
        error_code: Literal["FORBIDDEN", "NOT_FOUND"],
        reason_code: str,
        public_message: str,
    ) -> None:
        super().__init__(public_message)
        self.http_status = http_status
        self.error_code = error_code
        self.reason_code = reason_code
        self.public_message = public_message


class ForbiddenAccessError(AuthorizationDeniedError):
    """Deterministic HTTP 403 FORBIDDEN for authorized-visibility action denials & `/admin/*`."""

    def __init__(self, *, reason_code: str, public_message: str = "Action is forbidden") -> None:
        super().__init__(
            http_status=403,
            error_code="FORBIDDEN",
            reason_code=reason_code,
            public_message=public_message,
        )


class InvisibleResourceError(AuthorizationDeniedError):
    """Deterministic HTTP 404 NOT_FOUND preventing resource/group existence leakage."""

    def __init__(
        self,
        *,
        reason_code: str,
        public_message: str = "Resource not found",
    ) -> None:
        super().__init__(
            http_status=404,
            error_code="NOT_FOUND",
            reason_code=reason_code,
            public_message=public_message,
        )


def _rank_to_effective_permission(rank: int | None) -> EffectivePermission:
    if rank is None or rank <= 0:
        return EffectivePermission.NONE
    if rank >= 2:
        return EffectivePermission.WRITE
    return EffectivePermission.READ


class AuthorizationService:
    """Server-side Default Deny authorization policy engine."""

    async def resolve_effective_folder_permission(
        self,
        session: AsyncSession,
        actor: ActorContext,
        folder_id: UUID,
    ) -> EffectivePermission:
        """Compute effective permission via downward `folder_closure` inheritance & group union."""
        if not actor.is_authenticated or actor.user_id is None:
            return EffectivePermission.NONE
        if actor.is_super_admin:
            return EffectivePermission.ADMIN

        rank_expr = func.max(
            case(
                (GroupFolderPermissionORM.permission_level == PermissionLevel.WRITE.value, 2),
                (GroupFolderPermissionORM.permission_level == PermissionLevel.READ.value, 1),
                else_=0,
            )
        )
        stmt = (
            select(rank_expr)
            .select_from(FolderClosureORM)
            .join(
                GroupFolderPermissionORM,
                GroupFolderPermissionORM.folder_id == FolderClosureORM.ancestor_id,
            )
            .join(
                GroupMembershipORM,
                GroupMembershipORM.group_id == GroupFolderPermissionORM.group_id,
            )
            .where(
                FolderClosureORM.descendant_id == folder_id,
                GroupMembershipORM.user_id == actor.user_id,
            )
        )
        result = await session.execute(stmt)
        return _rank_to_effective_permission(result.scalar_one_or_none())

    async def resolve_group_folder_permission(
        self,
        session: AsyncSession,
        *,
        group_id: UUID,
        folder_id: UUID,
    ) -> EffectivePermission:
        """Compute downward-inherited permission held by a specific group on `folder_id`."""
        rank_expr = func.max(
            case(
                (GroupFolderPermissionORM.permission_level == PermissionLevel.WRITE.value, 2),
                (GroupFolderPermissionORM.permission_level == PermissionLevel.READ.value, 1),
                else_=0,
            )
        )
        stmt = (
            select(rank_expr)
            .select_from(FolderClosureORM)
            .join(
                GroupFolderPermissionORM,
                GroupFolderPermissionORM.folder_id == FolderClosureORM.ancestor_id,
            )
            .where(
                FolderClosureORM.descendant_id == folder_id,
                GroupFolderPermissionORM.group_id == group_id,
            )
        )
        result = await session.execute(stmt)
        return _rank_to_effective_permission(result.scalar_one_or_none())

    async def _audit_denial(
        self,
        audit_service: AuditService | None,
        *,
        actor: ActorContext,
        reason_code: str,
        http_status: int,
        denied_action: str,
        target_type: AuditTargetType | None = None,
        target_id: UUID | None = None,
        scope_folder_id: UUID | None = None,
    ) -> None:
        if audit_service is None:
            return
        await audit_service.record_and_commit(
            actor=actor,
            action_type=AuditActionType.AUTHZ_DENIED,
            outcome=AuditOutcome.DENIED,
            reason_code=reason_code,
            target_type=target_type,
            target_id=target_id,
            scope_folder_id=scope_folder_id,
            safe_details=AuditSafeDetails(
                http_status=http_status,
                denied_action=denied_action,
            ),
        )

    async def require_super_admin(
        self,
        actor: ActorContext,
        *,
        denied_action: str,
        audit_service: AuditService | None = None,
        target_type: AuditTargetType | None = None,
        target_id: UUID | None = None,
        scope_folder_id: UUID | None = None,
    ) -> None:
        """Require Super Admin authority; denies non-Super-Admins with deterministic 403."""
        if actor.is_authenticated and actor.is_super_admin:
            return
        reason = "SUPER_ADMIN_REQUIRED"
        await self._audit_denial(
            audit_service,
            actor=actor,
            reason_code=reason,
            http_status=403,
            denied_action=denied_action,
            target_type=target_type,
            target_id=target_id,
            scope_folder_id=scope_folder_id,
        )
        raise ForbiddenAccessError(reason_code=reason)

    async def require_group_admin(
        self,
        actor: ActorContext,
        *,
        group_id: UUID,
        denied_action: str,
        audit_service: AuditService | None = None,
    ) -> None:
        """Require strict Group Admin authority for `group_id`; denies others with 404."""
        if actor.is_group_admin_for(group_id):
            return
        reason = "GROUP_ADMIN_SCOPE_DENIED"
        await self._audit_denial(
            audit_service,
            actor=actor,
            reason_code=reason,
            http_status=404,
            denied_action=denied_action,
            target_type=AuditTargetType.GROUP,
            target_id=group_id,
        )
        raise InvisibleResourceError(reason_code=reason)

    async def require_folder_permission(
        self,
        session: AsyncSession,
        actor: ActorContext,
        *,
        folder_id: UUID,
        required: PermissionLevel,
        denied_action: str,
        audit_service: AuditService | None = None,
        target_type: AuditTargetType = AuditTargetType.FOLDER,
        target_id: UUID | None = None,
    ) -> EffectivePermission:
        """Enforce folder READ/WRITE permission with deterministic 404 vs 403 semantics."""
        effective = await self.resolve_effective_folder_permission(session, actor, folder_id)
        resolved_target = target_id or folder_id

        if effective == EffectivePermission.NONE:
            reason = "DEFAULT_DENY_NO_VISIBILITY"
            await self._audit_denial(
                audit_service,
                actor=actor,
                reason_code=reason,
                http_status=404,
                denied_action=denied_action,
                target_type=target_type,
                target_id=resolved_target,
                scope_folder_id=folder_id,
            )
            raise InvisibleResourceError(reason_code=reason)

        if required == PermissionLevel.WRITE and not effective.allows_write():
            reason = "WRITE_PERMISSION_REQUIRED"
            await self._audit_denial(
                audit_service,
                actor=actor,
                reason_code=reason,
                http_status=403,
                denied_action=denied_action,
                target_type=target_type,
                target_id=resolved_target,
                scope_folder_id=folder_id,
            )
            raise ForbiddenAccessError(reason_code=reason)

        return effective

    async def require_document_metadata_edit_permission(
        self,
        session: AsyncSession,
        actor: ActorContext,
        *,
        document_id: UUID,
        folder_id: UUID,
        uploaded_by: UUID,
        audit_service: AuditService | None = None,
    ) -> EffectivePermission:
        """Enforce FR-017 (Q2): Super Admin OR (original uploader with active WRITE on folder)."""
        effective = await self.resolve_effective_folder_permission(session, actor, folder_id)

        if effective == EffectivePermission.NONE:
            reason = "DEFAULT_DENY_NO_VISIBILITY"
            await self._audit_denial(
                audit_service,
                actor=actor,
                reason_code=reason,
                http_status=404,
                denied_action="DOCUMENT_METADATA_UPDATE",
                target_type=AuditTargetType.DOCUMENT,
                target_id=document_id,
                scope_folder_id=folder_id,
            )
            raise InvisibleResourceError(reason_code=reason)

        if actor.is_super_admin:
            return EffectivePermission.ADMIN

        if actor.user_id == uploaded_by and effective.allows_write():
            return effective

        reason = (
            "METADATA_EDIT_ORIGINAL_UPLOADER_REQUIRED"
            if actor.user_id != uploaded_by
            else "METADATA_EDIT_WRITE_REQUIRED"
        )
        await self._audit_denial(
            audit_service,
            actor=actor,
            reason_code=reason,
            http_status=403,
            denied_action="DOCUMENT_METADATA_UPDATE",
            target_type=AuditTargetType.DOCUMENT,
            target_id=document_id,
            scope_folder_id=folder_id,
        )
        raise ForbiddenAccessError(reason_code=reason)
