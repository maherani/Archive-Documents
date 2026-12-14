"""Repositories for users, groups, and group memberships (T032).

Enforces canonical `data-model.md` constraints:
- `users`: `external_subject`, `username`, `display_name_normalized`, `email`,
  `is_super_admin`, `is_active`
- `groups`: `name_normalized`, `group_admin_user_id`, `created_by`
- `group_memberships`: composite `(group_id, user_id)`, `assigned_by`, `assigned_at`
"""

from __future__ import annotations

from collections.abc import Iterable
from dataclasses import dataclass
from datetime import datetime
from uuid import UUID

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.normalization import normalize_fa
from app.infrastructure.db.orm_models import GroupMembershipORM, GroupORM, UserORM


@dataclass(frozen=True, slots=True)
class GroupMemberRow:
    """Joined view of a group member with resolved Group Admin flag."""

    user_id: UUID
    username: str
    display_name: str
    is_group_admin: bool
    assigned_at: datetime


@dataclass(frozen=True, slots=True)
class ActorGroupMembershipRow:
    """Group membership summary returned by `/api/v1/me`."""

    group_id: UUID
    name: str
    is_group_admin: bool


class UserRepository:
    """Persistence operations for the `users` table."""

    async def get_by_id(self, session: AsyncSession, user_id: UUID) -> UserORM | None:
        stmt = select(UserORM).where(UserORM.id == user_id)
        return (await session.execute(stmt)).scalar_one_or_none()

    async def get_by_external_subject(
        self, session: AsyncSession, external_subject: str
    ) -> UserORM | None:
        stmt = select(UserORM).where(UserORM.external_subject == external_subject)
        return (await session.execute(stmt)).scalar_one_or_none()

    async def get_by_username(self, session: AsyncSession, username: str) -> UserORM | None:
        stmt = select(UserORM).where(UserORM.username == username)
        return (await session.execute(stmt)).scalar_one_or_none()

    async def get_by_username_ci(self, session: AsyncSession, username: str) -> UserORM | None:
        canonical = username.strip().lower()
        stmt = select(UserORM).where(func.lower(UserORM.username) == canonical)
        return (await session.execute(stmt)).scalar_one_or_none()

    async def get_by_id_for_update(self, session: AsyncSession, user_id: UUID) -> UserORM | None:
        stmt = select(UserORM).where(UserORM.id == user_id).with_for_update()
        return (await session.execute(stmt)).scalar_one_or_none()

    async def get_by_email(self, session: AsyncSession, email: str) -> UserORM | None:
        stmt = select(UserORM).where(UserORM.email == email)
        return (await session.execute(stmt)).scalar_one_or_none()

    async def list_paginated(
        self,
        session: AsyncSession,
        *,
        page: int,
        page_size: int,
        search: str | None = None,
    ) -> tuple[list[UserORM], int]:
        filters = []
        if search is not None and search.strip():
            norm_term = normalize_fa(search)
            raw_lower = search.strip().lower()
            pattern_norm = f"%{norm_term}%"
            pattern_raw = f"%{raw_lower}%"
            filters.append(
                or_(
                    UserORM.display_name_normalized.ilike(pattern_norm),
                    func.lower(UserORM.username).like(pattern_raw),
                    func.lower(UserORM.external_subject).like(pattern_raw),
                    func.lower(func.coalesce(UserORM.email, "")).like(pattern_raw),
                )
            )

        count_stmt = select(func.count(UserORM.id)).where(*filters)
        total_items = int((await session.execute(count_stmt)).scalar_one())

        offset = (page - 1) * page_size
        items_stmt = (
            select(UserORM)
            .where(*filters)
            .order_by(UserORM.created_at.desc(), UserORM.id.asc())
            .offset(offset)
            .limit(page_size)
        )
        items = list((await session.execute(items_stmt)).scalars().all())
        return items, total_items

    async def create(self, session: AsyncSession, user: UserORM) -> UserORM:
        session.add(user)
        await session.flush()
        return user

    async def list_user_groups(
        self, session: AsyncSession, user_id: UUID
    ) -> list[ActorGroupMembershipRow]:
        """Return all groups the user belongs to with accurate per-group admin flag."""
        stmt = (
            select(GroupORM.id, GroupORM.name, GroupORM.group_admin_user_id)
            .join(GroupMembershipORM, GroupMembershipORM.group_id == GroupORM.id)
            .where(GroupMembershipORM.user_id == user_id)
            .order_by(GroupORM.name_normalized.asc(), GroupORM.id.asc())
        )
        rows = (await session.execute(stmt)).all()
        return [
            ActorGroupMembershipRow(
                group_id=row.id,
                name=row.name,
                is_group_admin=(row.group_admin_user_id == user_id),
            )
            for row in rows
        ]

    async def list_users_groups_map(
        self, session: AsyncSession, user_ids: Iterable[UUID]
    ) -> dict[UUID, list[ActorGroupMembershipRow]]:
        """Fetch group memberships for a batch of users in a single SQL query (zero N+1)."""
        ids = list(user_ids)
        if not ids:
            return {}
        stmt = (
            select(
                GroupMembershipORM.user_id,
                GroupORM.id.label("group_id"),
                GroupORM.name,
                GroupORM.group_admin_user_id,
            )
            .join(GroupORM, GroupORM.id == GroupMembershipORM.group_id)
            .where(GroupMembershipORM.user_id.in_(ids))
            .order_by(GroupORM.name_normalized.asc(), GroupORM.id.asc())
        )
        mapping: dict[UUID, list[ActorGroupMembershipRow]] = {uid: [] for uid in ids}
        for row in (await session.execute(stmt)).all():
            mapping[row.user_id].append(
                ActorGroupMembershipRow(
                    group_id=row.group_id,
                    name=row.name,
                    is_group_admin=(row.group_admin_user_id == row.user_id),
                )
            )
        return mapping


class GroupRepository:
    """Persistence operations for `groups` and `group_memberships`."""

    async def get_by_id(self, session: AsyncSession, group_id: UUID) -> GroupORM | None:
        stmt = select(GroupORM).where(GroupORM.id == group_id)
        return (await session.execute(stmt)).scalar_one_or_none()

    async def get_by_name_normalized(
        self, session: AsyncSession, name_normalized: str
    ) -> GroupORM | None:
        stmt = select(GroupORM).where(GroupORM.name_normalized == name_normalized)
        return (await session.execute(stmt)).scalar_one_or_none()

    async def get_by_admin_user_id(
        self, session: AsyncSession, user_id: UUID
    ) -> GroupORM | None:
        """Return the single group administered by `user_id`, if any (R4)."""
        stmt = select(GroupORM).where(GroupORM.group_admin_user_id == user_id)
        return (await session.execute(stmt)).scalar_one_or_none()

    async def list_paginated(
        self,
        session: AsyncSession,
        *,
        page: int,
        page_size: int,
    ) -> tuple[list[GroupORM], int]:
        total_items = int((await session.execute(select(func.count(GroupORM.id)))).scalar_one())
        offset = (page - 1) * page_size
        stmt = (
            select(GroupORM)
            .order_by(GroupORM.created_at.desc(), GroupORM.id.asc())
            .offset(offset)
            .limit(page_size)
        )
        items = list((await session.execute(stmt)).scalars().all())
        return items, total_items

    async def create(self, session: AsyncSession, group: GroupORM) -> GroupORM:
        session.add(group)
        await session.flush()
        return group

    async def get_membership(
        self,
        session: AsyncSession,
        *,
        group_id: UUID,
        user_id: UUID,
    ) -> GroupMembershipORM | None:
        stmt = select(GroupMembershipORM).where(
            GroupMembershipORM.group_id == group_id,
            GroupMembershipORM.user_id == user_id,
        )
        return (await session.execute(stmt)).scalar_one_or_none()

    async def add_membership(
        self, session: AsyncSession, membership: GroupMembershipORM
    ) -> GroupMembershipORM:
        session.add(membership)
        await session.flush()
        return membership

    async def remove_membership(
        self, session: AsyncSession, membership: GroupMembershipORM
    ) -> None:
        await session.delete(membership)
        await session.flush()

    async def list_members_paginated(
        self,
        session: AsyncSession,
        *,
        group_id: UUID,
        page: int,
        page_size: int,
    ) -> tuple[list[GroupMemberRow], int]:
        count_stmt = select(func.count(GroupMembershipORM.user_id)).where(
            GroupMembershipORM.group_id == group_id
        )
        total_items = int((await session.execute(count_stmt)).scalar_one())

        offset = (page - 1) * page_size
        stmt = (
            select(
                UserORM.id.label("user_id"),
                UserORM.username,
                UserORM.display_name,
                GroupORM.group_admin_user_id,
                GroupMembershipORM.assigned_at,
            )
            .join(GroupMembershipORM, GroupMembershipORM.user_id == UserORM.id)
            .join(GroupORM, GroupORM.id == GroupMembershipORM.group_id)
            .where(GroupMembershipORM.group_id == group_id)
            .order_by(GroupMembershipORM.assigned_at.desc(), UserORM.id.asc())
            .offset(offset)
            .limit(page_size)
        )
        rows = (await session.execute(stmt)).all()
        items = [
            GroupMemberRow(
                user_id=row.user_id,
                username=row.username,
                display_name=row.display_name,
                is_group_admin=(row.group_admin_user_id == row.user_id),
                assigned_at=row.assigned_at,
            )
            for row in rows
        ]
        return items, total_items
