"""Repository for revocable server-stored opaque auth_sessions (Slice 8, T012)."""

from __future__ import annotations

import hashlib
from datetime import datetime, timedelta
from typing import Any, cast
from uuid import UUID, uuid4

from sqlalchemy import func, select, update
from sqlalchemy.engine import CursorResult
from sqlalchemy.ext.asyncio import AsyncSession

from app.infrastructure.db.orm_models import AuthSessionORM, UserORM


def hash_session_token(raw_token: str) -> str:
    """Compute lowercase hex SHA-256 digest of an opaque bearer session token."""
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


class AuthSessionRepository:
    """Persistence operations for `auth_sessions`."""

    async def create_session(
        self,
        session: AsyncSession,
        *,
        user_id: UUID,
        token_hash: str,
        now: datetime,
        idle_expires_at: datetime,
        expires_at: datetime,
    ) -> AuthSessionORM:
        row = AuthSessionORM(
            id=uuid4(),
            user_id=user_id,
            token_hash=token_hash,
            created_at=now,
            last_seen_at=now,
            idle_expires_at=idle_expires_at,
            expires_at=expires_at,
            revoked_at=None,
            revoke_reason=None,
        )
        session.add(row)
        await session.flush()
        return row

    async def get_by_token_hash_with_user(
        self,
        session: AsyncSession,
        token_hash: str,
    ) -> tuple[AuthSessionORM, UserORM] | None:
        stmt = (
            select(AuthSessionORM, UserORM)
            .join(UserORM, UserORM.id == AuthSessionORM.user_id)
            .where(AuthSessionORM.token_hash == token_hash)
        )
        row = (await session.execute(stmt)).first()
        if row is None:
            return None
        return row[0], row[1]

    async def touch_last_seen_if_stale(
        self,
        session: AsyncSession,
        *,
        auth_session_id: UUID,
        now: datetime,
        idle_ttl_minutes: int,
        min_interval_seconds: int = 60,
    ) -> None:
        stale_cutoff = now - timedelta(seconds=min_interval_seconds)
        candidate_idle = now + timedelta(minutes=idle_ttl_minutes)
        stmt = (
            update(AuthSessionORM)
            .where(
                AuthSessionORM.id == auth_session_id,
                AuthSessionORM.revoked_at.is_(None),
                AuthSessionORM.last_seen_at <= stale_cutoff,
            )
            .values(
                last_seen_at=now,
                idle_expires_at=func.least(AuthSessionORM.expires_at, candidate_idle),
            )
        )
        await session.execute(stmt)

    async def revoke_session(
        self,
        session: AsyncSession,
        *,
        auth_session_id: UUID,
        now: datetime,
        reason: str,
    ) -> bool:
        stmt = (
            update(AuthSessionORM)
            .where(
                AuthSessionORM.id == auth_session_id,
                AuthSessionORM.revoked_at.is_(None),
            )
            .values(revoked_at=now, revoke_reason=reason)
        )
        result = cast(CursorResult[Any], await session.execute(stmt))
        return int(result.rowcount or 0) > 0

    async def revoke_all_for_user(
        self,
        session: AsyncSession,
        *,
        user_id: UUID,
        now: datetime,
        reason: str,
    ) -> int:
        stmt = (
            update(AuthSessionORM)
            .where(
                AuthSessionORM.user_id == user_id,
                AuthSessionORM.revoked_at.is_(None),
            )
            .values(revoked_at=now, revoke_reason=reason)
        )
        result = cast(CursorResult[Any], await session.execute(stmt))
        return int(result.rowcount or 0)
