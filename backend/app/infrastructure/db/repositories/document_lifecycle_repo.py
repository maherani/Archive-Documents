"""Repository queries for Slice 7 Super-Admin-only two-stage document deletion (T008).

Provides lifecycle-specific queries without modifying existing active-only repositories
(`document_repo.py`, `system_tag_repo.py`, `folder_permission_repo.py`, `audit_repo.py`):
- Row-locked document fetch including `SOFT_DELETED` rows (`SELECT ... FOR UPDATE`).
- Paginated Recycle Bin listing backed by partial index `idx_documents_recycle_bin`.
- Version snapshotting prior to Stage 2 permanent purge.
- Invocation of guarded database routine `public.purge_soft_deleted_document(uuid)`.
- Folder closure group-grant counting for Restore non-blocking warnings (`Q3 = A`).
- Post-commit surviving `storage_key` and `sha256_digest` reference checks (`data-model.md` §4).
"""

from __future__ import annotations

from collections.abc import Iterable
from dataclasses import dataclass
from uuid import UUID

from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.infrastructure.db.orm_models import (
    DocumentORM,
    DocumentVersionORM,
    FolderClosureORM,
    FolderORM,
    GroupFolderPermissionORM,
    UserORM,
)


@dataclass(frozen=True, slots=True)
class RecycleBinDocumentRow:
    """Soft-deleted document joined with folder name, deleting user display name, and counts."""

    document: DocumentORM
    folder_name: str
    deleted_by_display_name: str | None
    version_count: int


@dataclass(frozen=True, slots=True)
class VersionPurgeRecord:
    """Immutable version storage attributes snapshotted prior to Stage 2 purge."""

    version_id: UUID
    storage_key: str
    sha256_digest: str


class DocumentLifecycleRepository:
    """Persistence helpers for Stage 1 Soft Delete, Recycle Bin, Restore, and Stage 2 Purge."""

    async def get_for_update_including_deleted(
        self,
        session: AsyncSession,
        document_id: UUID,
    ) -> DocumentORM | None:
        """Lock a document row (`ACTIVE` or `SOFT_DELETED`) for transactional mutation."""
        stmt = select(DocumentORM).where(DocumentORM.id == document_id).with_for_update()
        return (await session.execute(stmt)).scalar_one_or_none()

    async def get_recycle_bin_row(
        self,
        session: AsyncSession,
        document_id: UUID,
    ) -> RecycleBinDocumentRow | None:
        """Fetch a single soft-deleted document enriched for `RecycleBinItemResponse`."""
        version_count_subq = (
            select(func.count())
            .select_from(DocumentVersionORM)
            .where(DocumentVersionORM.document_id == DocumentORM.id)
            .correlate(DocumentORM)
            .scalar_subquery()
        )
        stmt = (
            select(
                DocumentORM,
                FolderORM.name,
                UserORM.display_name,
                version_count_subq,
            )
            .join(FolderORM, FolderORM.id == DocumentORM.folder_id)
            .outerjoin(UserORM, UserORM.id == DocumentORM.deleted_by_user_id)
            .where(
                DocumentORM.id == document_id,
                DocumentORM.deleted_at.is_not(None),
            )
        )
        row = (await session.execute(stmt)).one_or_none()
        if row is None:
            return None
        return RecycleBinDocumentRow(
            document=row[0],
            folder_name=str(row[1]),
            deleted_by_display_name=str(row[2]) if row[2] is not None else None,
            version_count=int(row[3] or 0),
        )

    async def list_soft_deleted_paginated(
        self,
        session: AsyncSession,
        *,
        page: int,
        page_size: int,
    ) -> tuple[list[RecycleBinDocumentRow], int]:
        """List `SOFT_DELETED` documents ordered `deleted_at DESC, id ASC` (`data-model.md` §5)."""
        total_stmt = (
            select(func.count())
            .select_from(DocumentORM)
            .where(DocumentORM.deleted_at.is_not(None))
        )
        total_items = int((await session.execute(total_stmt)).scalar_one())
        if total_items == 0:
            return [], 0

        version_count_subq = (
            select(func.count())
            .select_from(DocumentVersionORM)
            .where(DocumentVersionORM.document_id == DocumentORM.id)
            .correlate(DocumentORM)
            .scalar_subquery()
        )
        offset = (page - 1) * page_size
        items_stmt = (
            select(
                DocumentORM,
                FolderORM.name,
                UserORM.display_name,
                version_count_subq,
            )
            .join(FolderORM, FolderORM.id == DocumentORM.folder_id)
            .outerjoin(UserORM, UserORM.id == DocumentORM.deleted_by_user_id)
            .where(DocumentORM.deleted_at.is_not(None))
            .order_by(DocumentORM.deleted_at.desc(), DocumentORM.id.asc())
            .offset(offset)
            .limit(page_size)
        )
        raw_rows = (await session.execute(items_stmt)).all()
        items = [
            RecycleBinDocumentRow(
                document=r[0],
                folder_name=str(r[1]),
                deleted_by_display_name=str(r[2]) if r[2] is not None else None,
                version_count=int(r[3] or 0),
            )
            for r in raw_rows
        ]
        return items, total_items

    async def get_folder_path_labels(
        self,
        session: AsyncSession,
        folder_id: UUID,
    ) -> list[str]:
        """Return root-first folder names from `folder_closure` (fallback if tags were absent)."""
        stmt = (
            select(FolderORM.name)
            .select_from(FolderClosureORM)
            .join(FolderORM, FolderORM.id == FolderClosureORM.ancestor_id)
            .where(FolderClosureORM.descendant_id == folder_id)
            .order_by(FolderClosureORM.depth.desc())
        )
        return [str(name) for name in (await session.execute(stmt)).scalars().all()]

    async def list_versions_for_purge(
        self,
        session: AsyncSession,
        document_id: UUID,
    ) -> list[VersionPurgeRecord]:
        """Snapshot all version records belonging to `document_id` prior to Stage 2 purge."""
        stmt = (
            select(
                DocumentVersionORM.id,
                DocumentVersionORM.storage_key,
                DocumentVersionORM.sha256_digest,
            )
            .where(DocumentVersionORM.document_id == document_id)
            .order_by(DocumentVersionORM.version_number.asc())
        )
        rows = (await session.execute(stmt)).all()
        return [
            VersionPurgeRecord(
                version_id=r[0],
                storage_key=str(r[1]),
                sha256_digest=str(r[2]),
            )
            for r in rows
        ]

    async def call_purge_routine(
        self,
        session: AsyncSession,
        document_id: UUID,
    ) -> int:
        """Invoke guarded `public.purge_soft_deleted_document(uuid)` inside the active tx."""
        stmt = text("SELECT public.purge_soft_deleted_document(:document_id)")
        result = await session.execute(stmt, {"document_id": document_id})
        return int(result.scalar_one())

    async def count_group_grants_covering_folder(
        self,
        session: AsyncSession,
        folder_id: UUID,
    ) -> int:
        """Count `group_folder_permissions` covering `folder_id` or any ancestor in closure."""
        stmt = (
            select(func.count())
            .select_from(FolderClosureORM)
            .join(
                GroupFolderPermissionORM,
                GroupFolderPermissionORM.folder_id == FolderClosureORM.ancestor_id,
            )
            .where(FolderClosureORM.descendant_id == folder_id)
        )
        return int((await session.execute(stmt)).scalar_one())

    async def referenced_storage_keys(
        self,
        session: AsyncSession,
        candidate_keys: Iterable[str],
    ) -> set[str]:
        """Return candidate `storage_key` values still referenced by surviving version rows."""
        keys = list(dict.fromkeys(k for k in candidate_keys if k))
        if not keys:
            return set()
        stmt = select(DocumentVersionORM.storage_key).where(
            DocumentVersionORM.storage_key.in_(keys)
        )
        return {str(k) for k in (await session.execute(stmt)).scalars().all()}

    async def referenced_digests(
        self,
        session: AsyncSession,
        candidate_digests: Iterable[str],
    ) -> set[str]:
        """Return candidate `sha256_digest` values still referenced by surviving version rows."""
        digests = list(dict.fromkeys(d for d in candidate_digests if d))
        if not digests:
            return set()
        stmt = select(DocumentVersionORM.sha256_digest).where(
            DocumentVersionORM.sha256_digest.in_(digests)
        )
        return {str(d) for d in (await session.execute(stmt)).scalars().all()}
