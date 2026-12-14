"""Repositories for folders, folder_closure, folder_creation_requests, and permissions (T040).

Enforces canonical `data-model.md` constraints:
- `folders` (`parent_id`, `name`, `name_normalized`, `approved_by`, `source_request_id`,
  `deleted_at`)
- `folder_closure` (`ancestor_id`, `descendant_id`, `depth`) — O(1)-indexed downward inheritance,
  cycle prevention, and subtree relocation
- `folder_creation_requests` (`group_id`, `parent_folder_id`, `proposed_name`, `approved_name`,
  `status`, `decision_reason`, `created_folder_id`)
- `group_folder_permissions` (`group_id`, `folder_id`, `permission_level`)
"""

from __future__ import annotations

from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass
from uuid import UUID

from sqlalchemy import ColumnElement, case, delete, func, insert, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.models import EffectivePermission, PermissionLevel
from app.infrastructure.db.orm_models import (
    FolderClosureORM,
    FolderCreationRequestORM,
    FolderORM,
    FolderSystemTagORM,
    GroupFolderPermissionORM,
    GroupMembershipORM,
    SystemTagORM,
)


@dataclass(frozen=True, slots=True)
class AuthorizedFolderRow:
    """Folder record paired with its server-resolved effective permission and locked System Tags."""

    folder: FolderORM
    effective_permission: EffectivePermission
    system_tags: list[str]


@dataclass(frozen=True, slots=True)
class FolderTreeRow:
    """Folder record enriched with iterative DFS depth, child count, and authorized path."""

    folder: FolderORM
    parent_id: UUID | None
    depth: int
    child_count: int
    path_segments: list[str]
    effective_permission: EffectivePermission
    system_tags: list[str]


def _build_dfs_folder_tree(
    folder_permissions: Sequence[tuple[FolderORM, EffectivePermission]],
    tags_map: Mapping[UUID, list[str]],
    *,
    expose_unauthorized_parent_id: bool = False,
) -> list[FolderTreeRow]:
    """Assemble a deterministic pre-order DFS folder tree using an explicit iterative stack.

    Avoids Python recursion limits on arbitrarily deep folder chains (e.g. depth 30+).
    When `expose_unauthorized_parent_id=False` (Group Admin tree), any node whose parent is
    outside the authorized set becomes an entry root (`parent_id=None`, `depth=0`, and
    `path_segments=[folder.name]`) so unauthorized ancestor IDs and names never leak.
    """
    if not folder_permissions:
        return []

    perm_by_id: dict[UUID, EffectivePermission] = {
        folder.id: perm for folder, perm in folder_permissions
    }
    authorized_ids = set(perm_by_id.keys())

    children_by_parent: dict[UUID | None, list[FolderORM]] = {}
    for folder, _ in folder_permissions:
        in_tree_parent = (
            folder.parent_id
            if (folder.parent_id is not None and folder.parent_id in authorized_ids)
            else None
        )
        children_by_parent.setdefault(in_tree_parent, []).append(folder)

    for sibling_list in children_by_parent.values():
        sibling_list.sort(key=lambda f: (f.name_normalized, str(f.id)))

    roots = children_by_parent.get(None, [])
    # Explicit stack entries: (folder, effective_tree_parent_id, depth, ancestor_path_segments)
    stack: list[tuple[FolderORM, UUID | None, int, tuple[str, ...]]] = [
        (root, None, 0, ()) for root in reversed(roots)
    ]

    result: list[FolderTreeRow] = []
    visited: set[UUID] = set()

    while stack:
        folder, tree_parent_id, depth, ancestor_path = stack.pop()
        if folder.id in visited:
            continue
        visited.add(folder.id)

        children = children_by_parent.get(folder.id, [])
        path_segments = [*ancestor_path, folder.name]
        emitted_parent_id = (
            folder.parent_id if expose_unauthorized_parent_id else tree_parent_id
        )

        result.append(
            FolderTreeRow(
                folder=folder,
                parent_id=emitted_parent_id,
                depth=depth,
                child_count=len(children),
                path_segments=path_segments,
                effective_permission=perm_by_id[folder.id],
                system_tags=list(tags_map.get(folder.id, [])),
            )
        )

        next_ancestor_path = tuple(path_segments)
        for child in reversed(children):
            if child.id not in visited:
                stack.append((child, folder.id, depth + 1, next_ancestor_path))

    return result


def filter_writable_folder_tree_rows(
    rows: Sequence[FolderTreeRow],
) -> list[FolderTreeRow]:
    """Filter an assembled DFS folder tree strictly to WRITE/ADMIN nodes (Slice 10).

    Preserves authorized `path_segments`, `depth`, and DFS pre-order computed from the
    caller's complete authorized folder set so nested writable subfolders beneath authorized
    READ-only ancestors retain full unambiguous path context with zero unauthorized leakage.
    """
    return [row for row in rows if row.effective_permission.allows_write()]


def _rank_to_effective(rank: int | None) -> EffectivePermission:
    if rank is None or rank <= 0:
        return EffectivePermission.NONE
    if rank >= 2:
        return EffectivePermission.WRITE
    return EffectivePermission.READ


class FolderRepository:
    """Persistence and closure-table operations for `folders` and `folder_creation_requests`."""

    async def get_by_id(self, session: AsyncSession, folder_id: UUID) -> FolderORM | None:
        stmt = select(FolderORM).where(
            FolderORM.id == folder_id,
            FolderORM.deleted_at.is_(None),
        )
        return (await session.execute(stmt)).scalar_one_or_none()

    async def get_by_parent_and_norm_name(
        self,
        session: AsyncSession,
        *,
        parent_id: UUID | None,
        name_normalized: str,
    ) -> FolderORM | None:
        parent_cond = (
            FolderORM.parent_id.is_(None)
            if parent_id is None
            else (FolderORM.parent_id == parent_id)
        )
        stmt = select(FolderORM).where(
            parent_cond,
            FolderORM.name_normalized == name_normalized,
            FolderORM.deleted_at.is_(None),
        )
        return (await session.execute(stmt)).scalar_one_or_none()

    async def create_folder_with_closure(
        self,
        session: AsyncSession,
        folder: FolderORM,
    ) -> FolderORM:
        """Insert a folder row and populate its transitive closure rows atomically."""
        session.add(folder)
        await session.flush()

        # Self-link (folder, folder, 0)
        closure_rows: list[dict[str, object]] = [
            {"ancestor_id": folder.id, "descendant_id": folder.id, "depth": 0}
        ]
        if folder.parent_id is not None:
            ancestors_stmt = select(
                FolderClosureORM.ancestor_id,
                FolderClosureORM.depth,
            ).where(FolderClosureORM.descendant_id == folder.parent_id)
            for ancestor_id, depth in (await session.execute(ancestors_stmt)).all():
                closure_rows.append(
                    {
                        "ancestor_id": ancestor_id,
                        "descendant_id": folder.id,
                        "depth": int(depth) + 1,
                    }
                )

        await session.execute(insert(FolderClosureORM), closure_rows)
        await session.flush()
        return folder

    async def is_ancestor_or_self(
        self,
        session: AsyncSession,
        *,
        ancestor_id: UUID,
        descendant_id: UUID,
    ) -> bool:
        """Return True iff `ancestor_id` is equal to or an ancestor of `descendant_id`."""
        stmt = select(func.count()).select_from(FolderClosureORM).where(
            FolderClosureORM.ancestor_id == ancestor_id,
            FolderClosureORM.descendant_id == descendant_id,
        )
        return int((await session.execute(stmt)).scalar_one()) > 0

    async def move_subtree_closure(
        self,
        session: AsyncSession,
        *,
        folder_id: UUID,
        new_parent_id: UUID | None,
    ) -> list[UUID]:
        """Atomically detach and reattach `folder_closure` rows for a moved subtree.

        Returns the list of all descendant folder IDs (including `folder_id` itself).
        """
        descendants_stmt = select(
            FolderClosureORM.descendant_id,
            FolderClosureORM.depth,
        ).where(FolderClosureORM.ancestor_id == folder_id)
        descendant_pairs = [
            (row.descendant_id, int(row.depth))
            for row in (await session.execute(descendants_stmt)).all()
        ]
        descendant_ids = [d_id for d_id, _ in descendant_pairs]

        # Delete all cross-boundary closure paths from old strict ancestors to the subtree.
        old_ancestors_stmt = select(FolderClosureORM.ancestor_id).where(
            FolderClosureORM.descendant_id == folder_id,
            FolderClosureORM.depth > 0,
        )
        old_ancestor_ids = list((await session.execute(old_ancestors_stmt)).scalars().all())
        if old_ancestor_ids:
            await session.execute(
                delete(FolderClosureORM).where(
                    FolderClosureORM.ancestor_id.in_(old_ancestor_ids),
                    FolderClosureORM.descendant_id.in_(descendant_ids),
                )
            )

        # Insert new closure paths from `new_parent_id` (and its ancestors) to all subtree nodes.
        if new_parent_id is not None:
            new_ancestors_stmt = select(
                FolderClosureORM.ancestor_id,
                FolderClosureORM.depth,
            ).where(FolderClosureORM.descendant_id == new_parent_id)
            new_ancestor_pairs = [
                (row.ancestor_id, int(row.depth))
                for row in (await session.execute(new_ancestors_stmt)).all()
            ]
            new_rows: list[dict[str, object]] = []
            for anc_id, anc_depth in new_ancestor_pairs:
                for desc_id, desc_depth in descendant_pairs:
                    new_rows.append(
                        {
                            "ancestor_id": anc_id,
                            "descendant_id": desc_id,
                            "depth": anc_depth + desc_depth + 1,
                        }
                    )
            if new_rows:
                await session.execute(insert(FolderClosureORM), new_rows)

        await session.flush()
        return descendant_ids

    async def get_system_tags_map(
        self,
        session: AsyncSession,
        folder_ids: Iterable[UUID],
    ) -> dict[UUID, list[str]]:
        """Fetch ordered ancestor System Tag labels for a batch of folder IDs (root first)."""
        ids = list(folder_ids)
        if not ids:
            return {}
        stmt = (
            select(
                FolderSystemTagORM.folder_id,
                SystemTagORM.label,
            )
            .join(SystemTagORM, SystemTagORM.id == FolderSystemTagORM.tag_id)
            .where(FolderSystemTagORM.folder_id.in_(ids))
            .order_by(FolderSystemTagORM.folder_id.asc(), FolderSystemTagORM.ancestor_depth.desc())
        )
        mapping: dict[UUID, list[str]] = {fid: [] for fid in ids}
        for folder_id, label in (await session.execute(stmt)).all():
            mapping[folder_id].append(label)
        return mapping

    async def list_folders_for_super_admin(
        self,
        session: AsyncSession,
        *,
        parent_id: UUID | None,
        page: int,
        page_size: int,
    ) -> tuple[list[AuthorizedFolderRow], int]:
        parent_cond = (
            FolderORM.parent_id.is_(None)
            if parent_id is None
            else (FolderORM.parent_id == parent_id)
        )
        base_filter = (parent_cond, FolderORM.deleted_at.is_(None))
        total_items = int(
            (await session.execute(select(func.count(FolderORM.id)).where(*base_filter)))
            .scalar_one()
        )
        offset = (page - 1) * page_size
        stmt = (
            select(FolderORM)
            .where(*base_filter)
            .order_by(FolderORM.name_normalized.asc(), FolderORM.id.asc())
            .offset(offset)
            .limit(page_size)
        )
        folders = list((await session.execute(stmt)).scalars().all())
        tags_map = await self.get_system_tags_map(session, [f.id for f in folders])
        return (
            [
                AuthorizedFolderRow(
                    folder=f,
                    effective_permission=EffectivePermission.ADMIN,
                    system_tags=tags_map.get(f.id, []),
                )
                for f in folders
            ],
            total_items,
        )

    async def list_authorized_folders_for_user(
        self,
        session: AsyncSession,
        *,
        user_id: UUID,
        parent_id: UUID | None,
        page: int,
        page_size: int,
    ) -> tuple[list[AuthorizedFolderRow], int]:
        """List authorized folders for a non-Super-Admin with zero existence leakage.

        - When `parent_id` is provided: returns authorized direct children of `parent_id`.
        - When `parent_id` is omitted: returns the actor's accessible top-level entry folders
          (authorized folders whose parent is either NULL or not authorized for this actor).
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
            .cte("authorized_folders")
        )

        if parent_id is not None:
            # Parent must also be authorized so hidden parent_id yields empty (zero leakage).
            parent_auth_subq = select(authorized_cte.c.folder_id).where(
                authorized_cte.c.folder_id == parent_id
            )
            scope_cond = (
                (FolderORM.parent_id == parent_id)
                & FolderORM.parent_id.in_(parent_auth_subq)
            )
        else:
            auth_ids_subq = select(authorized_cte.c.folder_id)
            scope_cond = FolderORM.parent_id.is_(None) | (~FolderORM.parent_id.in_(auth_ids_subq))

        base_join = (
            select(FolderORM, authorized_cte.c.effective_rank)
            .join(authorized_cte, authorized_cte.c.folder_id == FolderORM.id)
            .where(FolderORM.deleted_at.is_(None), scope_cond)
        )

        count_stmt = select(func.count()).select_from(base_join.subquery())
        total_items = int((await session.execute(count_stmt)).scalar_one())

        offset = (page - 1) * page_size
        paged_stmt = (
            base_join.order_by(FolderORM.name_normalized.asc(), FolderORM.id.asc())
            .offset(offset)
            .limit(page_size)
        )
        rows = (await session.execute(paged_stmt)).all()
        tags_map = await self.get_system_tags_map(session, [row[0].id for row in rows])
        items = [
            AuthorizedFolderRow(
                folder=row[0],
                effective_permission=_rank_to_effective(row[1]),
                system_tags=tags_map.get(row[0].id, []),
            )
            for row in rows
        ]
        return items, total_items

    async def list_full_folder_tree_for_super_admin(
        self,
        session: AsyncSession,
    ) -> list[FolderTreeRow]:
        """Return every active folder across arbitrary depths in iterative DFS pre-order."""
        stmt = (
            select(FolderORM)
            .where(FolderORM.deleted_at.is_(None))
            .order_by(FolderORM.name_normalized.asc(), FolderORM.id.asc())
        )
        folders = list((await session.execute(stmt)).scalars().all())
        tags_map = await self.get_system_tags_map(session, [f.id for f in folders])
        return _build_dfs_folder_tree(
            [(f, EffectivePermission.ADMIN) for f in folders],
            tags_map,
            expose_unauthorized_parent_id=True,
        )

    async def list_authorized_folder_tree_for_group(
        self,
        session: AsyncSession,
        *,
        group_id: UUID,
    ) -> list[FolderTreeRow]:
        """Return the complete folder tree authorized strictly for `group_id` via `folder_closure`.

        Isolates single-group scope (zero leakage from other groups a multi-group or dual-role
        user may belong to) and strips unauthorized parent IDs and ancestor path segments.
        """
        rank_expr = func.max(
            case(
                (GroupFolderPermissionORM.permission_level == PermissionLevel.WRITE.value, 2),
                (GroupFolderPermissionORM.permission_level == PermissionLevel.READ.value, 1),
                else_=0,
            )
        ).label("effective_rank")

        group_authorized_cte = (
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
            .cte("group_authorized_folders")
        )

        stmt = (
            select(FolderORM, group_authorized_cte.c.effective_rank)
            .join(group_authorized_cte, group_authorized_cte.c.folder_id == FolderORM.id)
            .where(FolderORM.deleted_at.is_(None))
            .order_by(FolderORM.name_normalized.asc(), FolderORM.id.asc())
        )
        rows = (await session.execute(stmt)).all()
        folder_perms: list[tuple[FolderORM, EffectivePermission]] = []
        for row in rows:
            effective = _rank_to_effective(row[1])
            if effective.allows_read():
                folder_perms.append((row[0], effective))

        tags_map = await self.get_system_tags_map(session, [f.id for f, _ in folder_perms])
        return _build_dfs_folder_tree(
            folder_perms,
            tags_map,
            expose_unauthorized_parent_id=False,
        )

    async def list_authorized_folder_tree_for_user(
        self,
        session: AsyncSession,
        *,
        user_id: UUID,
    ) -> list[FolderTreeRow]:
        """Return the complete folder tree authorized across all groups of `user_id`.

        Computes MAX effective permission (`WRITE` > `READ`) via downward `folder_closure`
        inheritance and multi-group union, matching `AuthorizationService`, and strips
        unauthorized parent IDs and ancestor path segments (`expose_unauthorized_parent_id=False`).
        """
        rank_expr = func.max(
            case(
                (GroupFolderPermissionORM.permission_level == PermissionLevel.WRITE.value, 2),
                (GroupFolderPermissionORM.permission_level == PermissionLevel.READ.value, 1),
                else_=0,
            )
        ).label("effective_rank")

        user_authorized_cte = (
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
            .cte("user_authorized_folders")
        )

        stmt = (
            select(FolderORM, user_authorized_cte.c.effective_rank)
            .join(user_authorized_cte, user_authorized_cte.c.folder_id == FolderORM.id)
            .where(FolderORM.deleted_at.is_(None))
            .order_by(FolderORM.name_normalized.asc(), FolderORM.id.asc())
        )
        rows = (await session.execute(stmt)).all()
        folder_perms: list[tuple[FolderORM, EffectivePermission]] = []
        for row in rows:
            effective = _rank_to_effective(row[1])
            if effective.allows_read():
                folder_perms.append((row[0], effective))

        tags_map = await self.get_system_tags_map(session, [f.id for f, _ in folder_perms])
        return _build_dfs_folder_tree(
            folder_perms,
            tags_map,
            expose_unauthorized_parent_id=False,
        )

    # ------------------------------------------------------------------
    # Folder Creation Requests
    # ------------------------------------------------------------------
    async def create_request(
        self,
        session: AsyncSession,
        request_row: FolderCreationRequestORM,
    ) -> FolderCreationRequestORM:
        session.add(request_row)
        await session.flush()
        return request_row

    async def get_request_by_id_for_update(
        self,
        session: AsyncSession,
        request_id: UUID,
    ) -> FolderCreationRequestORM | None:
        stmt = (
            select(FolderCreationRequestORM)
            .where(FolderCreationRequestORM.id == request_id)
            .with_for_update()
        )
        return (await session.execute(stmt)).scalar_one_or_none()

    async def list_requests_paginated(
        self,
        session: AsyncSession,
        *,
        group_ids: frozenset[UUID] | None,
        status_filter: str | None,
        page: int,
        page_size: int,
    ) -> tuple[list[FolderCreationRequestORM], int]:
        filters: list[ColumnElement[bool]] = []
        if group_ids is not None:
            filters.append(FolderCreationRequestORM.group_id.in_(group_ids))
        if status_filter is not None:
            filters.append(FolderCreationRequestORM.status == status_filter)

        count_stmt = select(func.count(FolderCreationRequestORM.id)).where(*filters)
        total_items = int((await session.execute(count_stmt)).scalar_one())

        offset = (page - 1) * page_size
        stmt = (
            select(FolderCreationRequestORM)
            .where(*filters)
            .order_by(
                FolderCreationRequestORM.created_at.desc(),
                FolderCreationRequestORM.id.asc(),
            )
            .offset(offset)
            .limit(page_size)
        )
        items = list((await session.execute(stmt)).scalars().all())
        return items, total_items


class PermissionRepository:
    """Persistence operations for `group_folder_permissions`."""

    async def list_for_folder(
        self,
        session: AsyncSession,
        *,
        folder_id: UUID,
    ) -> list[GroupFolderPermissionORM]:
        stmt = (
            select(GroupFolderPermissionORM)
            .where(GroupFolderPermissionORM.folder_id == folder_id)
            .order_by(GroupFolderPermissionORM.granted_at.desc(), GroupFolderPermissionORM.id.asc())
        )
        return list((await session.execute(stmt)).scalars().all())

    async def get_grant(
        self,
        session: AsyncSession,
        *,
        folder_id: UUID,
        group_id: UUID,
    ) -> GroupFolderPermissionORM | None:
        stmt = select(GroupFolderPermissionORM).where(
            GroupFolderPermissionORM.folder_id == folder_id,
            GroupFolderPermissionORM.group_id == group_id,
        )
        return (await session.execute(stmt)).scalar_one_or_none()

    async def create_grant(
        self,
        session: AsyncSession,
        grant: GroupFolderPermissionORM,
    ) -> GroupFolderPermissionORM:
        session.add(grant)
        await session.flush()
        return grant

    async def delete_grant(
        self,
        session: AsyncSession,
        grant: GroupFolderPermissionORM,
    ) -> None:
        await session.delete(grant)
        await session.flush()
