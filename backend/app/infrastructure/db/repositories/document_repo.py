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
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.infrastructure.db.orm_models import (
    DocumentORM,
    DocumentSystemTagORM,
    DocumentVersionORM,
    SystemTagORM,
)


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
