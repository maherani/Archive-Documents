"""Repository for archival documents and immutable document versions (T049).

Enforces canonical `data-model.md` constraints:
- `documents`: upload metadata + normalized search mirrors, `current_version_number`,
  `latest_version_id`, `uploaded_by`, `lifecycle_status`, `deleted_at`
- `document_versions`: strictly append-only (`version_number`, `original_filename`,
  `detected_content_type`, `size_bytes`, `sha256_digest`, `storage_key`, `uploaded_by`)
- Row-level locking (`SELECT ... FOR UPDATE`) for optimistic concurrency (`FR-022`, Q6).
"""

from __future__ import annotations

from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date
from uuid import UUID

from sqlalchemy import ColumnElement, case, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.models import EffectivePermission, PermissionLevel
from app.infrastructure.db.orm_models import (
    DocumentORM,
    DocumentSystemTagORM,
    DocumentVersionORM,
    FolderClosureORM,
    GroupFolderPermissionORM,
    GroupMembershipORM,
    SystemTagORM,
)


@dataclass(frozen=True, slots=True)
class DocumentSearchFilter:
    """Normalized filter criteria for authorized document listing & search (`FR-029`, `FR-030`)."""

    folder_id: UUID | None = None
    include_subfolders: bool = True
    normalized_tags: tuple[str, ...] = ()
    document_number_norm: str | None = None
    document_source_norm: str | None = None
    classification_level: str | None = None
    description_norm: str | None = None
    date_from: date | None = None
    date_to: date | None = None


def _escape_like(value: str) -> str:
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def _rank_to_effective(rank: int | None) -> EffectivePermission:
    if rank is None or rank <= 0:
        return EffectivePermission.NONE
    if rank >= 2:
        return EffectivePermission.WRITE
    return EffectivePermission.READ


def _build_metadata_and_tag_filters(criteria: DocumentSearchFilter) -> list[ColumnElement[bool]]:
    """Build deterministic SQL filters for upload metadata and multi-tag logical AND."""
    filters: list[ColumnElement[bool]] = [DocumentORM.deleted_at.is_(None)]

    if criteria.document_number_norm:
        pattern = f"%{_escape_like(criteria.document_number_norm)}%"
        filters.append(DocumentORM.document_number_normalized.ilike(pattern, escape="\\"))

    if criteria.document_source_norm:
        pattern = f"%{_escape_like(criteria.document_source_norm)}%"
        filters.append(DocumentORM.document_source_normalized.ilike(pattern, escape="\\"))

    if criteria.classification_level:
        filters.append(DocumentORM.classification_level == criteria.classification_level)

    if criteria.description_norm:
        pattern = f"%{_escape_like(criteria.description_norm)}%"
        filters.append(DocumentORM.description_normalized.is_not(None))
        filters.append(DocumentORM.description_normalized.ilike(pattern, escape="\\"))

    if criteria.date_from is not None:
        filters.append(DocumentORM.document_date >= criteria.date_from)

    if criteria.date_to is not None:
        filters.append(DocumentORM.document_date <= criteria.date_to)

    if criteria.normalized_tags:
        tag_subq = (
            select(DocumentSystemTagORM.document_id)
            .join(SystemTagORM, SystemTagORM.id == DocumentSystemTagORM.tag_id)
            .where(SystemTagORM.label_normalized.in_(criteria.normalized_tags))
            .group_by(DocumentSystemTagORM.document_id)
            .having(
                func.count(func.distinct(SystemTagORM.label_normalized))
                == len(criteria.normalized_tags)
            )
        )
        filters.append(DocumentORM.id.in_(tag_subq))

    return filters


class DocumentRepository:
    """Persistence operations for `documents` and append-only `document_versions`."""

    async def get_by_id(self, session: AsyncSession, document_id: UUID) -> DocumentORM | None:
        stmt = select(DocumentORM).where(
            DocumentORM.id == document_id,
            DocumentORM.deleted_at.is_(None),
        )
        return (await session.execute(stmt)).scalar_one_or_none()

    async def get_by_id_for_update(
        self,
        session: AsyncSession,
        document_id: UUID,
    ) -> DocumentORM | None:
        """Acquire a row-level lock (`FOR UPDATE`) for optimistic version concurrency."""
        stmt = (
            select(DocumentORM)
            .where(
                DocumentORM.id == document_id,
                DocumentORM.deleted_at.is_(None),
            )
            .with_for_update()
            .execution_options(populate_existing=True)
        )
        return (await session.execute(stmt)).scalar_one_or_none()

    async def create_document_and_initial_version(
        self,
        session: AsyncSession,
        *,
        document: DocumentORM,
        version: DocumentVersionORM,
    ) -> tuple[DocumentORM, DocumentVersionORM]:
        """Insert document + version 1 atomically (using deferred `latest_version_id` FK)."""
        session.add(document)
        session.add(version)
        await session.flush()
        return document, version

    async def add_version(
        self,
        session: AsyncSession,
        version: DocumentVersionORM,
    ) -> DocumentVersionORM:
        """Insert a new immutable `document_versions` row."""
        session.add(version)
        await session.flush()
        return version

    async def list_versions(
        self,
        session: AsyncSession,
        *,
        document_id: UUID,
    ) -> list[DocumentVersionORM]:
        """Return complete ordered version history (latest version first)."""
        stmt = (
            select(DocumentVersionORM)
            .where(DocumentVersionORM.document_id == document_id)
            .order_by(DocumentVersionORM.version_number.desc())
        )
        return list((await session.execute(stmt)).scalars().all())

    async def get_version(
        self,
        session: AsyncSession,
        *,
        document_id: UUID,
        version_id: UUID,
    ) -> DocumentVersionORM | None:
        stmt = select(DocumentVersionORM).where(
            DocumentVersionORM.id == version_id,
            DocumentVersionORM.document_id == document_id,
        )
        return (await session.execute(stmt)).scalar_one_or_none()

    async def get_latest_version(
        self,
        session: AsyncSession,
        *,
        document: DocumentORM,
    ) -> DocumentVersionORM | None:
        if document.latest_version_id is not None:
            return await self.get_version(
                session,
                document_id=document.id,
                version_id=document.latest_version_id,
            )
        stmt = (
            select(DocumentVersionORM)
            .where(DocumentVersionORM.document_id == document.id)
            .order_by(DocumentVersionORM.version_number.desc())
            .limit(1)
        )
        return (await session.execute(stmt)).scalar_one_or_none()

    async def get_system_tags_map(
        self,
        session: AsyncSession,
        document_ids: Iterable[UUID],
    ) -> dict[UUID, list[str]]:
        """Fetch ordered ancestor System Tag labels for documents (root ancestor first)."""
        ids = list(document_ids)
        if not ids:
            return {}
        stmt = (
            select(
                DocumentSystemTagORM.document_id,
                SystemTagORM.label,
            )
            .join(SystemTagORM, SystemTagORM.id == DocumentSystemTagORM.tag_id)
            .where(DocumentSystemTagORM.document_id.in_(ids))
            .order_by(
                DocumentSystemTagORM.document_id.asc(),
                DocumentSystemTagORM.ancestor_depth.desc(),
            )
        )
        mapping: dict[UUID, list[str]] = {did: [] for did in ids}
        for doc_id, label in (await session.execute(stmt)).all():
            mapping[doc_id].append(label)
        return mapping

    async def search_for_super_admin(
        self,
        session: AsyncSession,
        *,
        criteria: DocumentSearchFilter,
        page: int,
        page_size: int,
    ) -> tuple[list[tuple[DocumentORM, EffectivePermission, list[str]]], int]:
        """Search all active documents for Super Admin with deterministic ordering & pagination."""
        filters = _build_metadata_and_tag_filters(criteria)
        if criteria.folder_id is not None:
            if criteria.include_subfolders:
                subtree_subq = select(FolderClosureORM.descendant_id).where(
                    FolderClosureORM.ancestor_id == criteria.folder_id
                )
                filters.append(DocumentORM.folder_id.in_(subtree_subq))
            else:
                filters.append(DocumentORM.folder_id == criteria.folder_id)

        count_stmt = select(func.count(DocumentORM.id)).where(*filters)
        total_items = int((await session.execute(count_stmt)).scalar_one())

        offset = (page - 1) * page_size
        stmt = (
            select(DocumentORM)
            .where(*filters)
            .order_by(DocumentORM.created_at.desc(), DocumentORM.id.asc())
            .offset(offset)
            .limit(page_size)
        )
        docs = list((await session.execute(stmt)).scalars().all())
        tags_map = await self.get_system_tags_map(session, [d.id for d in docs])
        items = [
            (doc, EffectivePermission.ADMIN, tags_map.get(doc.id, []))
            for doc in docs
        ]
        return items, total_items

    async def search_authorized_for_user(
        self,
        session: AsyncSession,
        *,
        user_id: UUID,
        criteria: DocumentSearchFilter,
        page: int,
        page_size: int,
    ) -> tuple[list[tuple[DocumentORM, EffectivePermission, list[str]]], int]:
        """Search strictly authorized documents for a non-Super-Admin with zero total-count leakage.

        Joins `folder_closure` -> `group_folder_permissions` -> `group_memberships` BEFORE
        `COUNT(*)` and pagination so unauthorized documents or folders never affect results or
        totals.
        """
        rank_expr = func.max(
            case(
                (GroupFolderPermissionORM.permission_level == PermissionLevel.WRITE.value, 2),
                (GroupFolderPermissionORM.permission_level == PermissionLevel.READ.value, 1),
                else_=0,
            )
        ).label("effective_rank")

        authorized_cte = (
            select(
                FolderClosureORM.descendant_id.label("folder_id"),
                rank_expr,
            )
            .select_from(FolderClosureORM)
            .join(
                GroupFolderPermissionORM,
                GroupFolderPermissionORM.folder_id == FolderClosureORM.ancestor_id,
            )
            .join(
                GroupMembershipORM,
                GroupMembershipORM.group_id == GroupFolderPermissionORM.group_id,
            )
            .where(GroupMembershipORM.user_id == user_id)
            .group_by(FolderClosureORM.descendant_id)
            .cte("authorized_doc_folders")
        )

        filters = _build_metadata_and_tag_filters(criteria)
        if criteria.folder_id is not None:
            # Target folder itself must be authorized so hidden folder_ids yield 0 (zero leakage).
            target_auth_subq = select(authorized_cte.c.folder_id).where(
                authorized_cte.c.folder_id == criteria.folder_id
            )
            if criteria.include_subfolders:
                subtree_subq = select(FolderClosureORM.descendant_id).where(
                    FolderClosureORM.ancestor_id == criteria.folder_id,
                    FolderClosureORM.ancestor_id.in_(target_auth_subq),
                )
                filters.append(DocumentORM.folder_id.in_(subtree_subq))
            else:
                filters.append(DocumentORM.folder_id == criteria.folder_id)
                filters.append(DocumentORM.folder_id.in_(target_auth_subq))

        base_join = (
            select(DocumentORM, authorized_cte.c.effective_rank)
            .join(authorized_cte, authorized_cte.c.folder_id == DocumentORM.folder_id)
            .where(*filters)
        )

        count_stmt = select(func.count()).select_from(base_join.subquery())
        total_items = int((await session.execute(count_stmt)).scalar_one())

        offset = (page - 1) * page_size
        paged_stmt = (
            base_join.order_by(DocumentORM.created_at.desc(), DocumentORM.id.asc())
            .offset(offset)
            .limit(page_size)
        )
        rows = (await session.execute(paged_stmt)).all()
        tags_map = await self.get_system_tags_map(session, [row[0].id for row in rows])
        items = [
            (row[0], _rank_to_effective(row[1]), tags_map.get(row[0].id, []))
            for row in rows
        ]
        return items, total_items
