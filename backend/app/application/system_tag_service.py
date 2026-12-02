"""Deterministic hierarchical auto-tagging & atomic re-tagging service (T055).

Enforces Feature 001 User Story 4 invariants (`FR-026`–`FR-028`, Q4, F1):
- 100% deterministic, rule-based, zero-AI ancestor-path System Tagging derived strictly from
  materialized `folder_closure` and Persian/Arabic normalized folder names (`ي/ی`, `ك/ک`).
- Root folders receive an empty ancestor tag set `[]`; nested folders receive all strict ancestor
  folder names ordered root-first; documents receive their immediate containing folder plus all
  ancestor folders ordered root-first.
- Locked read-only System Tags: zero manual tag mutation operations exist in this service.
- Atomic descendant re-tagging on Super Admin folder rename, folder subtree move, and single
  document move, always emitting fail-closed `FOLDER_RETAG` audit records inside the same ACID
  transaction so any failure rolls back both structural changes and tag updates together.
"""

from __future__ import annotations

from collections.abc import Iterable
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.application.audit_service import AuditSafeDetails, AuditService
from app.domain.models import (
    ActorContext,
    AuditActionType,
    AuditOutcome,
    AuditTargetType,
)
from app.infrastructure.db.orm_models import FolderORM
from app.infrastructure.db.repositories.system_tag_repo import SystemTagRepository


class SystemTagService:
    """Transactional coordinator for automatic ancestor tagging and atomic re-tagging."""

    def __init__(
        self,
        *,
        audit_service: AuditService,
        tag_repo: SystemTagRepository | None = None,
    ) -> None:
        self._audit = audit_service
        self._tags = tag_repo or SystemTagRepository()

    async def tag_new_folder(
        self,
        session: AsyncSession,
        *,
        folder: FolderORM,
    ) -> None:
        """Create the folder's 1-to-1 System Tag and attach all strict ancestor tags.

        Must run inside the same ACID transaction as direct creation or request approval,
        immediately after `FolderRepository.create_folder_with_closure`.
        """
        await self._tags.upsert_folder_tag(
            session,
            source_folder_id=folder.id,
            label=folder.name,
            label_normalized=folder.name_normalized,
        )
        await self._tags.rebuild_folder_system_tags(session, [folder.id])

    async def tag_new_document(
        self,
        session: AsyncSession,
        *,
        document_id: UUID,
    ) -> int:
        """Attach deterministic ancestor-path System Tags to a newly flushed document.

        Must run inside the same ACID transaction as document upload so rollback cleans up tags.
        """
        return await self._tags.rebuild_document_system_tags_for_document(
            session,
            document_id=document_id,
        )

    async def sync_after_folder_update(
        self,
        session: AsyncSession,
        *,
        actor: ActorContext,
        folder: FolderORM,
        is_renaming: bool,
        is_moving: bool,
        old_name: str,
        old_parent_id: UUID | None,
        moved_descendant_ids: Iterable[UUID] = (),
    ) -> int:
        """Atomically synchronize System Tags after a Super Admin folder rename and/or move.

        Records a fail-closed `FOLDER_RETAG` audit entry inside the active transaction whenever
        a rename or move occurred. Returns total affected entity count (folders + documents).
        """
        if not is_renaming and not is_moving:
            return 0

        retagged_folders = 0
        retagged_docs = 0

        if is_renaming:
            tag = await self._tags.upsert_folder_tag(
                session,
                source_folder_id=folder.id,
                label=folder.name,
                label_normalized=folder.name_normalized,
            )
            if not is_moving:
                retagged_folders, retagged_docs = (
                    await self._tags.count_entities_referencing_tag(session, tag_id=tag.id)
                )

        if is_moving:
            subtree_ids = list(dict.fromkeys(moved_descendant_ids)) or [folder.id]
            retagged_folders = await self._tags.rebuild_folder_system_tags(
                session,
                subtree_ids,
            )
            retagged_docs = await self._tags.rebuild_document_system_tags_for_folders(
                session,
                subtree_ids,
            )

        retagged_total = retagged_folders + retagged_docs

        if is_renaming and is_moving:
            note = "Atomic subtree re-tagging on folder rename and move"
        elif is_moving:
            note = "Atomic subtree re-tagging on folder move"
        else:
            note = "Atomic descendant re-tagging on folder rename"

        await self._audit.record_in_transaction(
            session,
            actor=actor,
            action_type=AuditActionType.FOLDER_RETAG,
            outcome=AuditOutcome.SUCCESS,
            reason_code="OK",
            target_type=AuditTargetType.FOLDER,
            target_id=folder.id,
            secondary_target_id=folder.parent_id,
            scope_folder_id=folder.id,
            safe_details=AuditSafeDetails(
                old_name=old_name if is_renaming else None,
                new_name=folder.name if is_renaming else None,
                source_folder_id=(
                    str(old_parent_id) if is_moving and old_parent_id is not None else None
                ),
                target_folder_id=(
                    str(folder.parent_id) if is_moving and folder.parent_id is not None else None
                ),
                retagged_count=retagged_total,
                detail_note=note,
            ),
        )
        return retagged_total

    async def sync_after_document_move(
        self,
        session: AsyncSession,
        *,
        actor: ActorContext,
        document_id: UUID,
        source_folder_id: UUID,
        target_folder_id: UUID,
    ) -> int:
        """Atomically recalculate `document_system_tags` after a Super Admin document move.

        Records `FOLDER_RETAG` inside the same ACID transaction with `scope_folder_id` set to
        `target_folder_id` consistently alongside `DOCUMENT_MOVE`.
        """
        tag_count = await self._tags.rebuild_document_system_tags_for_document(
            session,
            document_id=document_id,
        )
        await self._audit.record_in_transaction(
            session,
            actor=actor,
            action_type=AuditActionType.FOLDER_RETAG,
            outcome=AuditOutcome.SUCCESS,
            reason_code="OK",
            target_type=AuditTargetType.DOCUMENT,
            target_id=document_id,
            secondary_target_id=target_folder_id,
            scope_folder_id=target_folder_id,
            safe_details=AuditSafeDetails(
                source_folder_id=str(source_folder_id),
                target_folder_id=str(target_folder_id),
                retagged_count=1,
                detail_note="Atomic document re-tagging on document move",
            ),
        )
        return tag_count
