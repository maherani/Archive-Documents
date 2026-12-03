"""Repository for deterministic hierarchical System Tags (T054).

Manages the three canonical tagging tables defined in `data-model.md` Section 3.10:
- `system_tags`: 1-to-1 tag record per folder (`source_folder_id`, `label`, `label_normalized`,
  `updated_at`), with Persian/Arabic normalization (`ي/ی`, `ك/ک`).
- `folder_system_tags`: strict ancestor tags (`ancestor_depth >= 1`) derived deterministically
  from `folder_closure` (root folders have zero rows -> `[]`).
- `document_system_tags`: containing folder + ancestor tags (`ancestor_depth = depth + 1 >= 1`)
  derived deterministically from `folder_closure`.
"""

from __future__ import annotations

from collections.abc import Iterable
from datetime import UTC, datetime
from uuid import UUID, uuid4

from sqlalchemy import delete, func, insert, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.infrastructure.db.orm_models import (
    DocumentORM,
    DocumentSystemTagORM,
    FolderClosureORM,
    FolderSystemTagORM,
    SystemTagORM,
)


class SystemTagRepository:
    """Set-based SQL persistence and closure-driven rebuild queries for System Tags."""

    async def get_by_source_folder_id(
        self,
        session: AsyncSession,
        source_folder_id: UUID,
    ) -> SystemTagORM | None:
        stmt = select(SystemTagORM).where(SystemTagORM.source_folder_id == source_folder_id)
        return (await session.execute(stmt)).scalar_one_or_none()

    async def upsert_folder_tag(
        self,
        session: AsyncSession,
        *,
        source_folder_id: UUID,
        label: str,
        label_normalized: str,
    ) -> SystemTagORM:
        """Create or atomically synchronize the 1-to-1 `system_tags` row for a folder."""
        existing = await self.get_by_source_folder_id(session, source_folder_id)
        now = datetime.now(tz=UTC)
        if existing is not None:
            existing.label = label
            existing.label_normalized = label_normalized
            existing.updated_at = now
            await session.flush()
            return existing

        tag = SystemTagORM(
            id=uuid4(),
            source_folder_id=source_folder_id,
            label=label,
            label_normalized=label_normalized,
            updated_at=now,
        )
        session.add(tag)
        await session.flush()
        return tag

    async def rebuild_folder_system_tags(
        self,
        session: AsyncSession,
        folder_ids: Iterable[UUID],
    ) -> int:
        """Rebuild `folder_system_tags` from `folder_closure` for the given folder IDs.

        Root folders have no `depth >= 1` closure rows and therefore receive an empty tag set.
        Returns the count of rebuilt folder IDs.
        """
        ids = list(dict.fromkeys(folder_ids))
        if not ids:
            return 0

        await session.execute(
            delete(FolderSystemTagORM).where(FolderSystemTagORM.folder_id.in_(ids))
        )

        select_stmt = (
            select(
                FolderClosureORM.descendant_id,
                SystemTagORM.id,
                FolderClosureORM.depth,
            )
            .select_from(FolderClosureORM)
            .join(SystemTagORM, SystemTagORM.source_folder_id == FolderClosureORM.ancestor_id)
            .where(
                FolderClosureORM.descendant_id.in_(ids),
                FolderClosureORM.depth >= 1,
            )
        )
        await session.execute(
            insert(FolderSystemTagORM).from_select(
                [
                    FolderSystemTagORM.folder_id,
                    FolderSystemTagORM.tag_id,
                    FolderSystemTagORM.ancestor_depth,
                ],
                select_stmt,
            )
        )
        await session.flush()
        return len(ids)

    async def rebuild_document_system_tags_for_folders(
        self,
        session: AsyncSession,
        folder_ids: Iterable[UUID],
    ) -> int:
        """Rebuild `document_system_tags` for all active documents inside `folder_ids`.

        Returns the number of active documents re-tagged.
        """
        ids = list(dict.fromkeys(folder_ids))
        if not ids:
            return 0

        doc_ids_stmt = select(DocumentORM.id).where(
            DocumentORM.folder_id.in_(ids),
            DocumentORM.deleted_at.is_(None),
        )
        doc_ids = list((await session.execute(doc_ids_stmt)).scalars().all())
        if not doc_ids:
            return 0

        await session.execute(
            delete(DocumentSystemTagORM).where(DocumentSystemTagORM.document_id.in_(doc_ids))
        )

        select_stmt = (
            select(
                DocumentORM.id,
                SystemTagORM.id,
                FolderClosureORM.depth + 1,
            )
            .select_from(DocumentORM)
            .join(FolderClosureORM, FolderClosureORM.descendant_id == DocumentORM.folder_id)
            .join(SystemTagORM, SystemTagORM.source_folder_id == FolderClosureORM.ancestor_id)
            .where(DocumentORM.id.in_(doc_ids))
        )
        await session.execute(
            insert(DocumentSystemTagORM).from_select(
                [
                    DocumentSystemTagORM.document_id,
                    DocumentSystemTagORM.tag_id,
                    DocumentSystemTagORM.ancestor_depth,
                ],
                select_stmt,
            )
        )
        await session.flush()
        return len(doc_ids)

    async def rebuild_document_system_tags_for_document(
        self,
        session: AsyncSession,
        *,
        document_id: UUID,
    ) -> int:
        """Atomically rebuild `document_system_tags` for a single flushed document.

        Returns the number of ancestor System Tags attached to the document.
        """
        await session.execute(
            delete(DocumentSystemTagORM).where(DocumentSystemTagORM.document_id == document_id)
        )

        select_stmt = (
            select(
                DocumentORM.id,
                SystemTagORM.id,
                FolderClosureORM.depth + 1,
            )
            .select_from(DocumentORM)
            .join(FolderClosureORM, FolderClosureORM.descendant_id == DocumentORM.folder_id)
            .join(SystemTagORM, SystemTagORM.source_folder_id == FolderClosureORM.ancestor_id)
            .where(
                DocumentORM.id == document_id,
                DocumentORM.deleted_at.is_(None),
            )
        )
        await session.execute(
            insert(DocumentSystemTagORM).from_select(
                [
                    DocumentSystemTagORM.document_id,
                    DocumentSystemTagORM.tag_id,
                    DocumentSystemTagORM.ancestor_depth,
                ],
                select_stmt,
            )
        )
        await session.flush()

        count_stmt = select(func.count()).select_from(DocumentSystemTagORM).where(
            DocumentSystemTagORM.document_id == document_id
        )
        return int((await session.execute(count_stmt)).scalar_one())

    async def count_entities_referencing_tag(
        self,
        session: AsyncSession,
        *,
        tag_id: UUID,
    ) -> tuple[int, int]:
        """Return `(folder_count, document_count)` currently tagged with `tag_id`."""
        folder_count_stmt = select(func.count()).select_from(FolderSystemTagORM).where(
            FolderSystemTagORM.tag_id == tag_id
        )
        doc_count_stmt = select(func.count()).select_from(DocumentSystemTagORM).where(
            DocumentSystemTagORM.tag_id == tag_id
        )
        folder_count = int((await session.execute(folder_count_stmt)).scalar_one())
        doc_count = int((await session.execute(doc_count_stmt)).scalar_one())
        return folder_count, doc_count

    async def list_folder_tag_rows(
        self,
        session: AsyncSession,
        folder_id: UUID,
    ) -> list[tuple[str, str, int]]:
        """Return `(label, label_normalized, ancestor_depth)` ordered root-first for a folder."""
        stmt = (
            select(
                SystemTagORM.label,
                SystemTagORM.label_normalized,
                FolderSystemTagORM.ancestor_depth,
            )
            .join(SystemTagORM, SystemTagORM.id == FolderSystemTagORM.tag_id)
            .where(FolderSystemTagORM.folder_id == folder_id)
            .order_by(FolderSystemTagORM.ancestor_depth.desc())
        )
        return [(str(r[0]), str(r[1]), int(r[2])) for r in (await session.execute(stmt)).all()]

    async def list_document_tag_rows(
        self,
        session: AsyncSession,
        document_id: UUID,
    ) -> list[tuple[str, str, int]]:
        """Return `(label, label_normalized, ancestor_depth)` ordered root-first for a document."""
        stmt = (
            select(
                SystemTagORM.label,
                SystemTagORM.label_normalized,
                DocumentSystemTagORM.ancestor_depth,
            )
            .join(SystemTagORM, SystemTagORM.id == DocumentSystemTagORM.tag_id)
            .where(DocumentSystemTagORM.document_id == document_id)
            .order_by(DocumentSystemTagORM.ancestor_depth.desc())
        )
        return [(str(r[0]), str(r[1]), int(r[2])) for r in (await session.execute(stmt)).all()]
