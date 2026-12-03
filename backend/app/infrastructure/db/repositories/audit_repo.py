"""Append-only AuditRepository bound to the audit_logs table (T021, T069).

Exposes strictly INSERT and read/query operations — ZERO update or delete methods exist
at the repository layer, reinforcing the PostgreSQL immutability trigger and least-privilege
Runtime DB role grants (FR-002, FR-033).
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from uuid import UUID

from sqlalchemy import ColumnElement, case, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.models import EffectivePermission, PermissionLevel
from app.infrastructure.db.orm_models import (
    AuditLogORM,
    DocumentORM,
    FolderClosureORM,
    GroupFolderPermissionORM,
)
from app.infrastructure.db.repositories.document_repo import DocumentRepository


@dataclass(frozen=True, slots=True)
class AuditLogFilter:
    """Read-only filter criteria for Super Admin global Audit Log inspection."""

    actor_user_id: UUID | None = None
    action_type: str | None = None
    target_type: str | None = None
    target_id: UUID | None = None
    scope_folder_id: UUID | None = None
    access_path: str | None = None
    outcome: str | None = None
    date_from: datetime | None = None
    date_to: datetime | None = None


def _rank_to_effective(rank: int | None) -> EffectivePermission:
    if rank is None or rank <= 0:
        return EffectivePermission.NONE
    if rank >= 2:
        return EffectivePermission.WRITE
    return EffectivePermission.READ


class AuditRepository:
    """Strictly append-only repository for `audit_logs` and group-scoped oversight queries."""

    async def insert(self, session: AsyncSession, entry: AuditLogORM) -> AuditLogORM:
        """Stage a new immutable audit record and flush within the active transaction."""
        session.add(entry)
        await session.flush()
        return entry

    async def get_by_id(self, session: AsyncSession, audit_id: UUID) -> AuditLogORM | None:
        """Fetch an audit record by primary key."""
        stmt = select(AuditLogORM).where(AuditLogORM.id == audit_id)
        result = await session.execute(stmt)
        return result.scalar_one_or_none()

    async def count_by_action(self, session: AsyncSession, action_type: str) -> int:
        """Return total audit entries matching a canonical action_type."""
        stmt = select(func.count(AuditLogORM.id)).where(AuditLogORM.action_type == action_type)
        result = await session.execute(stmt)
        return int(result.scalar_one())

    async def query_global_paginated(
        self,
        session: AsyncSession,
        *,
        criteria: AuditLogFilter,
        page: int,
        page_size: int,
    ) -> tuple[list[AuditLogORM], int]:
        """Query immutable audit records globally for Super Admin with deterministic ordering."""
        filters: list[ColumnElement[bool]] = []
        if criteria.actor_user_id is not None:
            filters.append(AuditLogORM.actor_user_id == criteria.actor_user_id)
        if criteria.action_type is not None:
            filters.append(AuditLogORM.action_type == criteria.action_type)
        if criteria.target_type is not None:
            filters.append(AuditLogORM.target_type == criteria.target_type)
        if criteria.target_id is not None:
            filters.append(AuditLogORM.target_id == criteria.target_id)
        if criteria.scope_folder_id is not None:
            filters.append(AuditLogORM.scope_folder_id == criteria.scope_folder_id)
        if criteria.access_path is not None:
            filters.append(AuditLogORM.access_path == criteria.access_path)
        if criteria.outcome is not None:
            filters.append(AuditLogORM.outcome == criteria.outcome)
        if criteria.date_from is not None:
            filters.append(AuditLogORM.occurred_at >= criteria.date_from)
        if criteria.date_to is not None:
            filters.append(AuditLogORM.occurred_at <= criteria.date_to)

        count_stmt = select(func.count(AuditLogORM.id)).where(*filters)
        total_items = int((await session.execute(count_stmt)).scalar_one())

        offset = (page - 1) * page_size
        stmt = (
            select(AuditLogORM)
            .where(*filters)
            .order_by(AuditLogORM.occurred_at.desc(), AuditLogORM.id.asc())
            .offset(offset)
            .limit(page_size)
        )
        items = list((await session.execute(stmt)).scalars().all())
        return items, total_items

    async def query_group_scoped_activity(
        self,
        session: AsyncSession,
        *,
        group_id: UUID,
        action_type: str | None = None,
        date_from: datetime | None = None,
        date_to: datetime | None = None,
        page: int,
        page_size: int,
    ) -> tuple[list[AuditLogORM], int]:
        """Query audit activity strictly inside folders authorized for `group_id` ONLY (FR-006).

        Joins `folder_closure` and `group_folder_permissions` exclusively for the administered
        `group_id`, guaranteeing zero cross-group leakage even for multi-group members.
        """
        authorized_folders_subq = (
            select(FolderClosureORM.descendant_id)
            .select_from(FolderClosureORM)
            .join(
                GroupFolderPermissionORM,
                GroupFolderPermissionORM.folder_id == FolderClosureORM.ancestor_id,
            )
            .where(GroupFolderPermissionORM.group_id == group_id)
            .distinct()
        )

        filters: list[ColumnElement[bool]] = [
            AuditLogORM.scope_folder_id.is_not(None),
            AuditLogORM.scope_folder_id.in_(authorized_folders_subq),
        ]
        if action_type is not None:
            filters.append(AuditLogORM.action_type == action_type)
        if date_from is not None:
            filters.append(AuditLogORM.occurred_at >= date_from)
        if date_to is not None:
            filters.append(AuditLogORM.occurred_at <= date_to)

        count_stmt = select(func.count(AuditLogORM.id)).where(*filters)
        total_items = int((await session.execute(count_stmt)).scalar_one())

        offset = (page - 1) * page_size
        stmt = (
            select(AuditLogORM)
            .where(*filters)
            .order_by(AuditLogORM.occurred_at.desc(), AuditLogORM.id.asc())
            .offset(offset)
            .limit(page_size)
        )
        items = list((await session.execute(stmt)).scalars().all())
        return items, total_items

    async def query_group_scoped_documents(
        self,
        session: AsyncSession,
        *,
        group_id: UUID,
        page: int,
        page_size: int,
        doc_repo: DocumentRepository | None = None,
    ) -> tuple[list[tuple[DocumentORM, EffectivePermission, list[str]]], int]:
        """List document metadata strictly inside folders authorized for `group_id` (FR-006)."""
        rank_expr = func.max(
            case(
                (GroupFolderPermissionORM.permission_level == PermissionLevel.WRITE.value, 2),
                (GroupFolderPermissionORM.permission_level == PermissionLevel.READ.value, 1),
                else_=0,
            )
        ).label("effective_rank")

        group_folders_cte = (
            select(
                FolderClosureORM.descendant_id.label("folder_id"),
                rank_expr,
            )
            .select_from(FolderClosureORM)
            .join(
                GroupFolderPermissionORM,
                GroupFolderPermissionORM.folder_id == FolderClosureORM.ancestor_id,
            )
            .where(GroupFolderPermissionORM.group_id == group_id)
            .group_by(FolderClosureORM.descendant_id)
            .cte("group_admin_authorized_folders")
        )

        base_join = (
            select(DocumentORM, group_folders_cte.c.effective_rank)
            .join(group_folders_cte, group_folders_cte.c.folder_id == DocumentORM.folder_id)
            .where(DocumentORM.deleted_at.is_(None))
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
        docs_repo = doc_repo or DocumentRepository()
        tags_map = await docs_repo.get_system_tags_map(session, [row[0].id for row in rows])
        items = [
            (row[0], _rank_to_effective(row[1]), tags_map.get(row[0].id, []))
            for row in rows
        ]
        return items, total_items
