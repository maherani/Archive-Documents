"""Append-only AuditRepository bound to the audit_logs table (T021).

Exposes strictly INSERT and read/query operations — ZERO update or delete methods exist
at the repository layer, reinforcing the PostgreSQL immutability trigger and least-privilege
Runtime DB role grants (FR-002, FR-033).
"""

from __future__ import annotations

from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.infrastructure.db.orm_models import AuditLogORM


class AuditRepository:
    """Strictly append-only repository for `audit_logs`."""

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
