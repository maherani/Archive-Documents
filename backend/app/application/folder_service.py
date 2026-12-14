"""Application service for US2 folder hierarchy and folder creation request workflow (T041).

Enforces all Feature 001 User Story 2 folder invariants (`FR-008`–`FR-011`, `FR-016`, Q3):
- Super Admin direct folder creation at root and arbitrary nesting depths with `folder_closure`.
- Manual folder names only with deterministic Persian/Arabic normalization (`ي/ی`, `ك/ک`) and
  duplicate-sibling prevention at both root (`parent_id IS NULL`) and nested levels.
- Super Admin rename/move with strict cycle prevention via `folder_closure` and atomic subtree
  relocation (structural lock denies regular users and Group Admins via `403`).
- Group Admin folder creation request submission scoped strictly to existing parent folders where
  their administered group holds `READ` or `WRITE` access (never root; unauthorized parents -> 404).
- Super Admin approval (with optional adjusted name preserving both `proposed_name` and
  `approved_name` in DB and Audit Log) and rejection (recording reason, creating zero folders).
- Fail-closed Audit Log recording on every mutation, listing, inspection, and denial.
"""

from __future__ import annotations

from datetime import UTC, datetime
from uuid import UUID, uuid4

from sqlalchemy.ext.asyncio import AsyncSession

from app.api.errors import AppHttpError
from app.application.audit_service import AuditSafeDetails, AuditService
from app.application.system_tag_service import SystemTagService
from app.domain.authorization import (
    AuthorizationService,
    ForbiddenAccessError,
    InvisibleResourceError,
)
from app.domain.models import (
    ActorContext,
    AuditActionType,
    AuditOutcome,
    AuditTargetType,
    EffectivePermission,
    FolderRequestStatus,
    PermissionLevel,
)
from app.domain.normalization import normalize_fa
from app.infrastructure.db.orm_models import FolderCreationRequestORM, FolderORM
from app.infrastructure.db.repositories.folder_permission_repo import (
    AuthorizedFolderRow,
    FolderRepository,
    FolderTreeRow,
    filter_writable_folder_tree_rows,
)


def _conflict(code: str, message: str) -> AppHttpError:
    return AppHttpError(status_code=409, code=code, message=message)


def _not_found(message: str = "Resource not found") -> AppHttpError:
    return AppHttpError(status_code=404, code="NOT_FOUND", message=message)


class FolderService:
    """Transactional orchestration for folders, closure maintenance, and folder requests."""

    def __init__(
        self,
        *,
        audit_service: AuditService,
        authz_service: AuthorizationService,
        folder_repo: FolderRepository | None = None,
        system_tag_service: SystemTagService | None = None,
    ) -> None:
        self._audit = audit_service
        self._authz = authz_service
        self._folders = folder_repo or FolderRepository()
        self._system_tags = system_tag_service or SystemTagService(audit_service=audit_service)

    # ------------------------------------------------------------------
    # Authorized Folder Listing & Inspection (Zero Existence Leakage)
    # ------------------------------------------------------------------
    async def list_folders(
        self,
        session: AsyncSession,
        actor: ActorContext,
        *,
        parent_id: UUID | None,
        page: int,
        page_size: int,
    ) -> tuple[list[AuthorizedFolderRow], int]:
        if not actor.is_authenticated or actor.user_id is None:
            raise AppHttpError(status_code=401, code="UNAUTHORIZED", message="Unauthenticated")

        if actor.is_super_admin:
            items, total_items = await self._folders.list_folders_for_super_admin(
                session,
                parent_id=parent_id,
                page=page,
                page_size=page_size,
            )
        else:
            items, total_items = await self._folders.list_authorized_folders_for_user(
                session,
                user_id=actor.user_id,
                parent_id=parent_id,
                page=page,
                page_size=page_size,
            )

        # Only attach scope_folder_id when the referenced parent actually exists (FK safety).
        scope_folder_id: UUID | None = None
        if parent_id is not None and await self._folders.get_by_id(session, parent_id) is not None:
            scope_folder_id = parent_id

        await self._audit.record_and_commit(
            actor=actor,
            action_type=AuditActionType.DOCUMENT_LIST_SEARCH,
            outcome=AuditOutcome.SUCCESS,
            reason_code="OK",
            target_type=AuditTargetType.FOLDER,
            target_id=scope_folder_id,
            scope_folder_id=scope_folder_id,
            safe_details=AuditSafeDetails(
                result_count=len(items),
                detail_note="Authorized folder listing",
            ),
        )
        return items, total_items

    async def get_folder(
        self,
        session: AsyncSession,
        actor: ActorContext,
        *,
        folder_id: UUID,
    ) -> AuthorizedFolderRow:
        folder = await self._folders.get_by_id(session, folder_id)
        if folder is None:
            if not actor.is_super_admin:
                await self._audit.record_and_commit(
                    actor=actor,
                    action_type=AuditActionType.AUTHZ_DENIED,
                    outcome=AuditOutcome.DENIED,
                    reason_code="DEFAULT_DENY_NO_VISIBILITY",
                    target_type=AuditTargetType.FOLDER,
                    target_id=folder_id,
                    safe_details=AuditSafeDetails(http_status=404, denied_action="FOLDER_VIEW"),
                )
            raise InvisibleResourceError(reason_code="DEFAULT_DENY_NO_VISIBILITY")

        effective = await self._authz.require_folder_permission(
            session,
            actor,
            folder_id=folder.id,
            required=PermissionLevel.READ,
            denied_action="FOLDER_VIEW",
            audit_service=self._audit,
            target_type=AuditTargetType.FOLDER,
            target_id=folder.id,
        )

        tags_map = await self._folders.get_system_tags_map(session, [folder.id])
        await self._audit.record_and_commit(
            actor=actor,
            action_type=AuditActionType.DOCUMENT_VIEW,
            outcome=AuditOutcome.SUCCESS,
            reason_code="OK",
            target_type=AuditTargetType.FOLDER,
            target_id=folder.id,
            scope_folder_id=folder.id,
            safe_details=AuditSafeDetails(detail_note="Folder metadata inspected"),
        )
        return AuthorizedFolderRow(
            folder=folder,
            effective_permission=effective,
            system_tags=tags_map.get(folder.id, []),
        )

    async def list_admin_folder_tree(
        self,
        session: AsyncSession,
        actor: ActorContext,
    ) -> list[FolderTreeRow]:
        """Return full active folder hierarchy across all depths (Super Admin only, fail-closed)."""
        await self._authz.require_super_admin(
            actor,
            denied_action="ADMIN_FOLDER_TREE_LIST",
            audit_service=self._audit,
            target_type=AuditTargetType.FOLDER,
        )
        items = await self._folders.list_full_folder_tree_for_super_admin(session)

        await self._audit.record_and_commit(
            actor=actor,
            action_type=AuditActionType.DOCUMENT_LIST_SEARCH,
            outcome=AuditOutcome.SUCCESS,
            reason_code="OK",
            target_type=AuditTargetType.FOLDER,
            safe_details=AuditSafeDetails(
                result_count=len(items),
                detail_note="Super Admin full folder hierarchy tree listed",
            ),
        )
        return items

    async def list_group_admin_folder_tree(
        self,
        session: AsyncSession,
        actor: ActorContext,
        *,
        group_id: UUID,
    ) -> list[FolderTreeRow]:
        """Return single-group authorized folder tree across all depths (Group Admin only)."""
        await self._authz.require_group_admin(
            actor,
            group_id=group_id,
            denied_action="GROUP_ADMIN_FOLDER_TREE_LIST",
            audit_service=self._audit,
        )
        items = await self._folders.list_authorized_folder_tree_for_group(
            session,
            group_id=group_id,
        )

        await self._audit.record_and_commit(
            actor=actor,
            action_type=AuditActionType.GROUP_ACTIVITY_INSPECT,
            outcome=AuditOutcome.SUCCESS,
            reason_code="OK",
            target_type=AuditTargetType.GROUP,
            target_id=group_id,
            safe_details=AuditSafeDetails(
                result_count=len(items),
                detail_note="Group Admin authorized folder hierarchy tree listed",
            ),
        )
        return items

    async def list_user_folder_tree(
        self,
        session: AsyncSession,
        actor: ActorContext,
        *,
        writable_only: bool = False,
    ) -> list[FolderTreeRow]:
        """Return complete authorized folder hierarchy for the authenticated caller (Slice 10)."""
        if not actor.is_authenticated or actor.user_id is None:
            raise AppHttpError(status_code=401, code="UNAUTHORIZED", message="Unauthenticated")

        if actor.is_super_admin:
            items = await self._folders.list_full_folder_tree_for_super_admin(session)
        else:
            items = await self._folders.list_authorized_folder_tree_for_user(
                session,
                user_id=actor.user_id,
            )

        if writable_only:
            items = filter_writable_folder_tree_rows(items)

        await self._audit.record_and_commit(
            actor=actor,
            action_type=AuditActionType.DOCUMENT_LIST_SEARCH,
            outcome=AuditOutcome.SUCCESS,
            reason_code="OK",
            target_type=AuditTargetType.FOLDER,
            safe_details=AuditSafeDetails(
                result_count=len(items),
                detail_note=(
                    "User authorized writable folder hierarchy tree listed"
                    if writable_only
                    else "User authorized folder hierarchy tree listed"
                ),
            ),
        )
        return items

    # ------------------------------------------------------------------
    # Super Admin — Direct Folder Create, Rename & Cycle-Safe Move
    # ------------------------------------------------------------------
    async def create_folder_direct(
        self,
        session: AsyncSession,
        actor: ActorContext,
        *,
        name: str,
        parent_id: UUID | None = None,
    ) -> AuthorizedFolderRow:
        await self._authz.require_super_admin(
            actor,
            denied_action="ADMIN_FOLDER_CREATE",
            audit_service=self._audit,
            target_type=AuditTargetType.FOLDER,
        )
        if actor.user_id is None:
            raise AppHttpError(status_code=401, code="UNAUTHORIZED", message="Unauthenticated")

        if parent_id is not None:
            parent = await self._folders.get_by_id(session, parent_id)
            if parent is None:
                raise _not_found("Parent folder not found")

        cleaned_name = name.strip()
        name_norm = normalize_fa(cleaned_name)
        if not name_norm:
            raise AppHttpError(
                status_code=422,
                code="VALIDATION_ERROR",
                message="Folder name must not be blank.",
            )

        existing = await self._folders.get_by_parent_and_norm_name(
            session, parent_id=parent_id, name_normalized=name_norm
        )
        if existing is not None:
            raise _conflict(
                "DUPLICATE_FOLDER_NAME",
                "A sibling folder with this normalized name already exists under the same parent.",
            )

        folder = FolderORM(
            id=uuid4(),
            parent_id=parent_id,
            name=cleaned_name,
            name_normalized=name_norm,
            created_by=actor.user_id,
            approved_by=None,
            source_request_id=None,
        )
        await self._folders.create_folder_with_closure(session, folder)
        await self._system_tags.tag_new_folder(session, folder=folder)

        await self._audit.record_in_transaction(
            session,
            actor=actor,
            action_type=AuditActionType.FOLDER_CREATE_DIRECT,
            outcome=AuditOutcome.SUCCESS,
            reason_code="OK",
            target_type=AuditTargetType.FOLDER,
            target_id=folder.id,
            secondary_target_id=parent_id,
            scope_folder_id=folder.id,
            safe_details=AuditSafeDetails(new_name=cleaned_name),
        )
        await session.commit()
        await session.refresh(folder)

        tags_map = await self._folders.get_system_tags_map(session, [folder.id])
        return AuthorizedFolderRow(
            folder=folder,
            effective_permission=EffectivePermission.ADMIN,
            system_tags=tags_map.get(folder.id, []),
        )

    async def update_folder(
        self,
        session: AsyncSession,
        actor: ActorContext,
        *,
        folder_id: UUID,
        name: str | None = None,
        parent_id: UUID | None = None,
        parent_id_provided: bool = False,
    ) -> AuthorizedFolderRow:
        await self._authz.require_super_admin(
            actor,
            denied_action="ADMIN_FOLDER_UPDATE",
            audit_service=self._audit,
            target_type=AuditTargetType.FOLDER,
            target_id=folder_id,
        )

        folder = await self._folders.get_by_id(session, folder_id)
        if folder is None:
            raise _not_found("Folder not found")

        old_name = folder.name
        old_parent_id = folder.parent_id
        new_name = name.strip() if name is not None else folder.name
        new_name_norm = normalize_fa(new_name)
        if not new_name_norm:
            raise AppHttpError(
                status_code=422,
                code="VALIDATION_ERROR",
                message="Folder name must not be blank.",
            )

        new_parent_id = parent_id if parent_id_provided else folder.parent_id
        is_moving = new_parent_id != old_parent_id
        is_renaming = new_name != old_name

        if is_moving and new_parent_id is not None:
            target_parent = await self._folders.get_by_id(session, new_parent_id)
            if target_parent is None:
                raise _not_found("Target parent folder not found")

            # Strict cycle prevention via materialized folder_closure (FR-008)
            if await self._folders.is_ancestor_or_self(
                session, ancestor_id=folder.id, descendant_id=new_parent_id
            ):
                raise _conflict(
                    "FOLDER_CYCLE_CONFLICT",
                    "Cannot move a folder into itself or one of its descendants.",
                )

        # Duplicate-sibling check at target parent
        colliding = await self._folders.get_by_parent_and_norm_name(
            session, parent_id=new_parent_id, name_normalized=new_name_norm
        )
        if colliding is not None and colliding.id != folder.id:
            raise _conflict(
                "DUPLICATE_FOLDER_NAME",
                "A sibling folder with this normalized name already exists at the target parent.",
            )

        folder.name = new_name
        folder.name_normalized = new_name_norm
        folder.parent_id = new_parent_id
        folder.updated_at = datetime.now(tz=UTC)
        await session.flush()

        moved_descendant_ids: list[UUID] = []
        if is_moving:
            moved_descendant_ids = await self._folders.move_subtree_closure(
                session,
                folder_id=folder.id,
                new_parent_id=new_parent_id,
            )

        if is_renaming:
            await self._audit.record_in_transaction(
                session,
                actor=actor,
                action_type=AuditActionType.FOLDER_RENAME,
                outcome=AuditOutcome.SUCCESS,
                reason_code="OK",
                target_type=AuditTargetType.FOLDER,
                target_id=folder.id,
                scope_folder_id=folder.id,
                safe_details=AuditSafeDetails(old_name=old_name, new_name=new_name),
            )

        if is_moving:
            await self._audit.record_in_transaction(
                session,
                actor=actor,
                action_type=AuditActionType.FOLDER_MOVE,
                outcome=AuditOutcome.SUCCESS,
                reason_code="OK",
                target_type=AuditTargetType.FOLDER,
                target_id=folder.id,
                secondary_target_id=new_parent_id,
                scope_folder_id=folder.id,
                safe_details=AuditSafeDetails(
                    source_folder_id=str(old_parent_id) if old_parent_id else None,
                    target_folder_id=str(new_parent_id) if new_parent_id else None,
                ),
            )

        if is_renaming or is_moving:
            await self._system_tags.sync_after_folder_update(
                session,
                actor=actor,
                folder=folder,
                is_renaming=is_renaming,
                is_moving=is_moving,
                old_name=old_name,
                old_parent_id=old_parent_id,
                moved_descendant_ids=moved_descendant_ids,
            )

        await session.commit()
        await session.refresh(folder)

        tags_map = await self._folders.get_system_tags_map(session, [folder.id])
        return AuthorizedFolderRow(
            folder=folder,
            effective_permission=EffectivePermission.ADMIN,
            system_tags=tags_map.get(folder.id, []),
        )

    # ------------------------------------------------------------------
    # Group Admin Folder Creation Request Workflow (FR-009, Q3)
    # ------------------------------------------------------------------
    async def list_folder_requests(
        self,
        session: AsyncSession,
        actor: ActorContext,
        *,
        status_filter: FolderRequestStatus | None,
        page: int,
        page_size: int,
    ) -> tuple[list[FolderCreationRequestORM], int]:
        if actor.is_super_admin:
            group_scope: frozenset[UUID] | None = None
        elif actor.administered_group_ids:
            group_scope = actor.administered_group_ids
        else:
            await self._audit.record_and_commit(
                actor=actor,
                action_type=AuditActionType.AUTHZ_DENIED,
                outcome=AuditOutcome.DENIED,
                reason_code="GROUP_ADMIN_OR_SUPER_ADMIN_REQUIRED",
                target_type=AuditTargetType.FOLDER_REQUEST,
                safe_details=AuditSafeDetails(
                    http_status=403, denied_action="FOLDER_REQUEST_LIST"
                ),
            )
            raise ForbiddenAccessError(reason_code="GROUP_ADMIN_OR_SUPER_ADMIN_REQUIRED")

        items, total_items = await self._folders.list_requests_paginated(
            session,
            group_ids=group_scope,
            status_filter=status_filter.value if status_filter is not None else None,
            page=page,
            page_size=page_size,
        )

        await self._audit.record_and_commit(
            actor=actor,
            action_type=AuditActionType.GROUP_ACTIVITY_INSPECT,
            outcome=AuditOutcome.SUCCESS,
            reason_code="OK",
            target_type=AuditTargetType.FOLDER_REQUEST,
            safe_details=AuditSafeDetails(
                result_count=len(items),
                detail_note="Folder creation requests listed",
            ),
        )
        return items, total_items

    async def submit_folder_request(
        self,
        session: AsyncSession,
        actor: ActorContext,
        *,
        group_id: UUID,
        parent_folder_id: UUID,
        proposed_name: str,
    ) -> FolderCreationRequestORM:
        if not actor.is_authenticated or actor.user_id is None:
            raise AppHttpError(status_code=401, code="UNAUTHORIZED", message="Unauthenticated")

        # Regular users (not Group Admin of any group) get 403 without leaking existence.
        if not actor.administered_group_ids:
            await self._audit.record_and_commit(
                actor=actor,
                action_type=AuditActionType.AUTHZ_DENIED,
                outcome=AuditOutcome.DENIED,
                reason_code="GROUP_ADMIN_REQUIRED",
                target_type=AuditTargetType.FOLDER_REQUEST,
                safe_details=AuditSafeDetails(
                    http_status=403, denied_action="FOLDER_REQUEST_SUBMIT"
                ),
            )
            raise ForbiddenAccessError(reason_code="GROUP_ADMIN_REQUIRED")

        # Group Admin targeting a group they do NOT administer -> uniform 404 anti-leakage.
        await self._authz.require_group_admin(
            actor,
            group_id=group_id,
            denied_action="FOLDER_REQUEST_SUBMIT",
            audit_service=self._audit,
        )

        # Parent folder MUST exist AND the administered group MUST currently hold READ or WRITE.
        parent = await self._folders.get_by_id(session, parent_folder_id)
        group_perm = (
            await self._authz.resolve_group_folder_permission(
                session, group_id=group_id, folder_id=parent_folder_id
            )
            if parent is not None
            else EffectivePermission.NONE
        )
        if parent is None or not group_perm.allows_read():
            await self._audit.record_and_commit(
                actor=actor,
                action_type=AuditActionType.AUTHZ_DENIED,
                outcome=AuditOutcome.DENIED,
                reason_code="GROUP_PARENT_FOLDER_UNAUTHORIZED",
                target_type=AuditTargetType.FOLDER,
                target_id=parent_folder_id,
                secondary_target_id=group_id,
                scope_folder_id=parent.id if parent is not None else None,
                safe_details=AuditSafeDetails(
                    http_status=404, denied_action="FOLDER_REQUEST_SUBMIT"
                ),
            )
            raise InvisibleResourceError(reason_code="GROUP_PARENT_FOLDER_UNAUTHORIZED")

        cleaned_name = proposed_name.strip()
        norm_name = normalize_fa(cleaned_name)
        if not norm_name:
            raise AppHttpError(
                status_code=422,
                code="VALIDATION_ERROR",
                message="Proposed folder name must not be blank.",
            )

        existing = await self._folders.get_by_parent_and_norm_name(
            session, parent_id=parent.id, name_normalized=norm_name
        )
        if existing is not None:
            raise _conflict(
                "DUPLICATE_FOLDER_NAME",
                "A sibling folder with this normalized name already exists under this parent.",
            )

        request_row = FolderCreationRequestORM(
            id=uuid4(),
            group_id=group_id,
            requested_by=actor.user_id,
            parent_folder_id=parent.id,
            proposed_name=cleaned_name,
            proposed_name_normalized=norm_name,
            status=FolderRequestStatus.PENDING.value,
        )
        await self._folders.create_request(session, request_row)

        await self._audit.record_in_transaction(
            session,
            actor=actor,
            action_type=AuditActionType.FOLDER_REQUEST_SUBMIT,
            outcome=AuditOutcome.SUCCESS,
            reason_code="OK",
            target_type=AuditTargetType.FOLDER_REQUEST,
            target_id=request_row.id,
            secondary_target_id=group_id,
            scope_folder_id=parent.id,
            safe_details=AuditSafeDetails(proposed_name=cleaned_name),
        )
        await session.commit()
        await session.refresh(request_row)
        return request_row

    async def approve_folder_request(
        self,
        session: AsyncSession,
        actor: ActorContext,
        *,
        request_id: UUID,
        approved_name: str | None = None,
        decision_reason: str | None = None,
    ) -> FolderCreationRequestORM:
        await self._authz.require_super_admin(
            actor,
            denied_action="ADMIN_FOLDER_REQUEST_APPROVE",
            audit_service=self._audit,
            target_type=AuditTargetType.FOLDER_REQUEST,
            target_id=request_id,
        )
        if actor.user_id is None:
            raise AppHttpError(status_code=401, code="UNAUTHORIZED", message="Unauthenticated")

        req = await self._folders.get_request_by_id_for_update(session, request_id)
        if req is None:
            raise _not_found("Folder creation request not found")

        if req.status != FolderRequestStatus.PENDING.value:
            raise _conflict(
                "INVALID_REQUEST_STATE",
                f"Folder creation request is already in terminal status {req.status}.",
            )

        final_name = (
            approved_name.strip()
            if approved_name is not None and approved_name.strip()
            else req.proposed_name
        )
        final_norm = normalize_fa(final_name)
        if not final_norm:
            raise AppHttpError(
                status_code=422,
                code="VALIDATION_ERROR",
                message="Approved folder name must not be blank.",
            )

        # Re-validate sibling uniqueness atomically at approval time (handles pending collisions).
        existing = await self._folders.get_by_parent_and_norm_name(
            session, parent_id=req.parent_folder_id, name_normalized=final_norm
        )
        if existing is not None:
            raise _conflict(
                "DUPLICATE_FOLDER_NAME",
                "Cannot approve request: a sibling folder with this normalized name exists.",
            )

        folder = FolderORM(
            id=uuid4(),
            parent_id=req.parent_folder_id,
            name=final_name,
            name_normalized=final_norm,
            created_by=req.requested_by,
            approved_by=actor.user_id,
            source_request_id=req.id,
        )
        await self._folders.create_folder_with_closure(session, folder)
        await self._system_tags.tag_new_folder(session, folder=folder)

        req.approved_name = final_name
        req.approved_name_normalized = final_norm
        req.status = FolderRequestStatus.APPROVED.value
        req.reviewed_by = actor.user_id
        req.reviewed_at = datetime.now(tz=UTC)
        req.decision_reason = decision_reason.strip() if decision_reason else None
        req.created_folder_id = folder.id
        await session.flush()

        await self._audit.record_in_transaction(
            session,
            actor=actor,
            action_type=AuditActionType.FOLDER_REQUEST_APPROVE,
            outcome=AuditOutcome.SUCCESS,
            reason_code="OK",
            target_type=AuditTargetType.FOLDER_REQUEST,
            target_id=req.id,
            secondary_target_id=folder.id,
            scope_folder_id=folder.id,
            safe_details=AuditSafeDetails(
                proposed_name=req.proposed_name,
                approved_name=final_name,
                decision_reason=req.decision_reason,
            ),
        )
        await session.commit()
        await session.refresh(req)
        return req

    async def reject_folder_request(
        self,
        session: AsyncSession,
        actor: ActorContext,
        *,
        request_id: UUID,
        decision_reason: str,
    ) -> FolderCreationRequestORM:
        await self._authz.require_super_admin(
            actor,
            denied_action="ADMIN_FOLDER_REQUEST_REJECT",
            audit_service=self._audit,
            target_type=AuditTargetType.FOLDER_REQUEST,
            target_id=request_id,
        )
        if actor.user_id is None:
            raise AppHttpError(status_code=401, code="UNAUTHORIZED", message="Unauthenticated")

        req = await self._folders.get_request_by_id_for_update(session, request_id)
        if req is None:
            raise _not_found("Folder creation request not found")

        if req.status != FolderRequestStatus.PENDING.value:
            raise _conflict(
                "INVALID_REQUEST_STATE",
                f"Folder creation request is already in terminal status {req.status}.",
            )

        cleaned_reason = decision_reason.strip()
        req.status = FolderRequestStatus.REJECTED.value
        req.reviewed_by = actor.user_id
        req.reviewed_at = datetime.now(tz=UTC)
        req.decision_reason = cleaned_reason
        await session.flush()

        await self._audit.record_in_transaction(
            session,
            actor=actor,
            action_type=AuditActionType.FOLDER_REQUEST_REJECT,
            outcome=AuditOutcome.SUCCESS,
            reason_code="OK",
            target_type=AuditTargetType.FOLDER_REQUEST,
            target_id=req.id,
            scope_folder_id=req.parent_folder_id,
            safe_details=AuditSafeDetails(
                proposed_name=req.proposed_name,
                decision_reason=cleaned_reason,
            ),
        )
        await session.commit()
        await session.refresh(req)
        return req
