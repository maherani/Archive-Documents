"""Application service for Super Admin group-to-folder permission grants (T042).

Enforces `FR-012`–`FR-016`:
- Super Admin exclusive management of `group_folder_permissions` (`403` for non-Super-Admins).
- Unified two-level model (`READ` / `WRITE`) with automatic downward inheritance via
  `folder_closure` and multi-group union (`WRITE` supersedes `READ`).
- Mandatory fail-closed Audit Log recording (`FOLDER_PERMISSION_SET`, `FOLDER_PERMISSION_REVOKE`).
"""

from __future__ import annotations

from datetime import UTC, datetime
from uuid import UUID, uuid4

from sqlalchemy.ext.asyncio import AsyncSession

from app.api.errors import AppHttpError
from app.application.audit_service import AuditSafeDetails, AuditService
from app.domain.authorization import AuthorizationService
from app.domain.models import (
    ActorContext,
    AuditActionType,
    AuditOutcome,
    AuditTargetType,
    PermissionLevel,
)
from app.infrastructure.db.orm_models import GroupFolderPermissionORM
from app.infrastructure.db.repositories.folder_permission_repo import (
    FolderRepository,
    PermissionRepository,
)
from app.infrastructure.db.repositories.user_group_repo import GroupRepository


def _not_found(message: str = "Resource not found") -> AppHttpError:
    return AppHttpError(status_code=404, code="NOT_FOUND", message=message)


class PermissionService:
    """Super Admin orchestration for explicit group-to-folder READ/WRITE grants."""

    def __init__(
        self,
        *,
        audit_service: AuditService,
        authz_service: AuthorizationService,
        perm_repo: PermissionRepository | None = None,
        folder_repo: FolderRepository | None = None,
        group_repo: GroupRepository | None = None,
    ) -> None:
        self._audit = audit_service
        self._authz = authz_service
        self._perms = perm_repo or PermissionRepository()
        self._folders = folder_repo or FolderRepository()
        self._groups = group_repo or GroupRepository()

    async def list_folder_permissions(
        self,
        session: AsyncSession,
        actor: ActorContext,
        *,
        folder_id: UUID,
    ) -> list[GroupFolderPermissionORM]:
        await self._authz.require_super_admin(
            actor,
            denied_action="ADMIN_FOLDER_PERMISSIONS_LIST",
            audit_service=self._audit,
            target_type=AuditTargetType.PERMISSION,
            target_id=folder_id,
        )

        folder = await self._folders.get_by_id(session, folder_id)
        if folder is None:
            raise _not_found("Folder not found")

        grants = await self._perms.list_for_folder(session, folder_id=folder.id)

        await self._audit.record_and_commit(
            actor=actor,
            action_type=AuditActionType.AUDIT_LOG_INSPECT,
            outcome=AuditOutcome.SUCCESS,
            reason_code="OK",
            target_type=AuditTargetType.PERMISSION,
            target_id=folder.id,
            scope_folder_id=folder.id,
            safe_details=AuditSafeDetails(
                result_count=len(grants),
                detail_note="Listed explicit folder permissions",
            ),
        )
        return grants

    async def set_folder_permission(
        self,
        session: AsyncSession,
        actor: ActorContext,
        *,
        folder_id: UUID,
        group_id: UUID,
        permission_level: PermissionLevel,
    ) -> GroupFolderPermissionORM:
        await self._authz.require_super_admin(
            actor,
            denied_action="ADMIN_FOLDER_PERMISSION_SET",
            audit_service=self._audit,
            target_type=AuditTargetType.PERMISSION,
            target_id=folder_id,
        )
        if actor.user_id is None:
            raise AppHttpError(status_code=401, code="UNAUTHORIZED", message="Unauthenticated")

        folder = await self._folders.get_by_id(session, folder_id)
        if folder is None:
            raise _not_found("Folder not found")

        group = await self._groups.get_by_id(session, group_id)
        if group is None:
            raise _not_found("Group not found")

        existing = await self._perms.get_grant(session, folder_id=folder.id, group_id=group.id)
        if existing is not None:
            existing.permission_level = permission_level.value
            existing.granted_by = actor.user_id
            existing.updated_at = datetime.now(tz=UTC)
            grant = existing
            await session.flush()
        else:
            grant = GroupFolderPermissionORM(
                id=uuid4(),
                group_id=group.id,
                folder_id=folder.id,
                permission_level=permission_level.value,
                granted_by=actor.user_id,
            )
            await self._perms.create_grant(session, grant)

        await self._audit.record_in_transaction(
            session,
            actor=actor,
            action_type=AuditActionType.FOLDER_PERMISSION_SET,
            outcome=AuditOutcome.SUCCESS,
            reason_code="OK",
            target_type=AuditTargetType.PERMISSION,
            target_id=grant.id,
            secondary_target_id=group.id,
            scope_folder_id=folder.id,
            safe_details=AuditSafeDetails(permission_level=permission_level.value),
        )
        await session.commit()
        await session.refresh(grant)
        return grant

    async def revoke_folder_permission(
        self,
        session: AsyncSession,
        actor: ActorContext,
        *,
        folder_id: UUID,
        group_id: UUID,
    ) -> None:
        await self._authz.require_super_admin(
            actor,
            denied_action="ADMIN_FOLDER_PERMISSION_REVOKE",
            audit_service=self._audit,
            target_type=AuditTargetType.PERMISSION,
            target_id=folder_id,
        )

        folder = await self._folders.get_by_id(session, folder_id)
        if folder is None:
            raise _not_found("Folder not found")

        existing = await self._perms.get_grant(session, folder_id=folder.id, group_id=group_id)
        if existing is None:
            raise _not_found("Folder permission grant not found")

        grant_id = existing.id
        old_level = existing.permission_level
        await self._perms.delete_grant(session, existing)

        await self._audit.record_in_transaction(
            session,
            actor=actor,
            action_type=AuditActionType.FOLDER_PERMISSION_REVOKE,
            outcome=AuditOutcome.SUCCESS,
            reason_code="OK",
            target_type=AuditTargetType.PERMISSION,
            target_id=grant_id,
            secondary_target_id=group_id,
            scope_folder_id=folder.id,
            safe_details=AuditSafeDetails(permission_level=old_level),
        )
        await session.commit()
