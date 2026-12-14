"""Pure unit tests for Slice 10 user authorized folder tree & writable filtering (T006).

Executes with zero database I/O and verifies:
- Iterative user tree assembly with mixed READ/WRITE permissions across branches.
- Disconnected non-root READ/WRITE entry roots strip unauthorized `parent_id` and ancestor names.
- `filter_writable_folder_tree_rows` retains strictly WRITE/ADMIN nodes while preserving
  authorized `path_segments` and `depth` beneath authorized READ ancestors.
- Arbitrary deep chain (`depth = 35`) iterative stack safety with zero recursion.
"""

from __future__ import annotations

from datetime import UTC, datetime
from uuid import UUID, uuid4

from app.domain.models import EffectivePermission
from app.domain.normalization import normalize_fa
from app.infrastructure.db.orm_models import FolderORM
from app.infrastructure.db.repositories.folder_permission_repo import (
    _build_dfs_folder_tree,
    filter_writable_folder_tree_rows,
)


def _make_folder(
    name: str,
    *,
    parent_id: UUID | None = None,
    folder_id: UUID | None = None,
) -> FolderORM:
    now = datetime.now(tz=UTC)
    return FolderORM(
        id=folder_id or uuid4(),
        parent_id=parent_id,
        name=name,
        name_normalized=normalize_fa(name),
        created_by=uuid4(),
        approved_by=None,
        source_request_id=None,
        created_at=now,
        updated_at=now,
        deleted_at=None,
    )


def test_user_tree_mixed_read_ancestor_to_nested_write_writable_only_preserves_paths() -> None:
    root_fin = _make_folder("امور مالی")
    branch_contracts = _make_folder("قراردادها", parent_id=root_fin.id)
    year_1404 = _make_folder("سال ۱۴۰۴", parent_id=branch_contracts.id)
    leaf_spring = _make_folder("فصل بهار", parent_id=year_1404.id)
    root_public = _make_folder("بایگانی عمومی")
    public_child = _make_folder("اطلاعیه‌ها", parent_id=root_public.id)

    rows = _build_dfs_folder_tree(
        [
            (leaf_spring, EffectivePermission.WRITE),
            (root_public, EffectivePermission.READ),
            (year_1404, EffectivePermission.WRITE),
            (root_fin, EffectivePermission.READ),
            (public_child, EffectivePermission.READ),
            (branch_contracts, EffectivePermission.READ),
        ],
        {},
        expose_unauthorized_parent_id=False,
    )

    assert len(rows) == 6
    writable = filter_writable_folder_tree_rows(rows)
    assert [(r.folder.name, r.depth, r.child_count, r.path_segments) for r in writable] == [
        ("سال ۱۴۰۴", 2, 1, ["امور مالی", "قراردادها", "سال ۱۴۰۴"]),
        ("فصل بهار", 3, 0, ["امور مالی", "قراردادها", "سال ۱۴۰۴", "فصل بهار"]),
    ]
    assert all(r.effective_permission == EffectivePermission.WRITE for r in writable)


def test_user_tree_disconnected_entry_root_strips_unauthorized_ancestor() -> None:
    secret_root_id = uuid4()
    dept = _make_folder("بخش فنی", parent_id=secret_root_id)
    team = _make_folder("تیم نگهداری", parent_id=dept.id)
    leaf = _make_folder("مستندات ۱۴۰۴", parent_id=team.id)

    rows = _build_dfs_folder_tree(
        [
            (leaf, EffectivePermission.WRITE),
            (team, EffectivePermission.WRITE),
            (dept, EffectivePermission.READ),
        ],
        {},
        expose_unauthorized_parent_id=False,
    )

    assert rows[0].folder.id == dept.id
    assert rows[0].parent_id is None
    assert rows[0].depth == 0
    assert rows[0].path_segments == ["بخش فنی"]

    writable = filter_writable_folder_tree_rows(rows)
    assert [(r.folder.id, r.parent_id, r.depth, r.path_segments) for r in writable] == [
        (team.id, dept.id, 1, ["بخش فنی", "تیم نگهداری"]),
        (leaf.id, team.id, 2, ["بخش فنی", "تیم نگهداری", "مستندات ۱۴۰۴"]),
    ]


def test_user_tree_read_only_returns_empty_on_writable_filter() -> None:
    root = _make_folder("عمومی")
    child = _make_folder("اخبار", parent_id=root.id)
    rows = _build_dfs_folder_tree(
        [(root, EffectivePermission.READ), (child, EffectivePermission.READ)],
        {},
        expose_unauthorized_parent_id=False,
    )
    assert len(rows) == 2
    assert filter_writable_folder_tree_rows(rows) == []


def test_user_tree_depth_35_iterative_safe_and_writable_tail_preserved() -> None:
    chain: list[FolderORM] = []
    parent_id: UUID | None = None
    for idx in range(35):
        node = _make_folder(f"عمق-{idx + 1:02d}", parent_id=parent_id)
        chain.append(node)
        parent_id = node.id

    # First 30 layers are READ; deepest 5 layers (30..34) are WRITE
    inputs = [
        (
            node,
            EffectivePermission.WRITE if idx >= 30 else EffectivePermission.READ,
        )
        for idx, node in enumerate(chain)
    ]
    rows = _build_dfs_folder_tree(
        list(reversed(inputs)),
        {},
        expose_unauthorized_parent_id=False,
    )
    assert len(rows) == 35

    writable = filter_writable_folder_tree_rows(rows)
    assert len(writable) == 5
    assert writable[0].depth == 30
    assert writable[-1].depth == 34
    assert writable[-1].child_count == 0
    assert len(writable[-1].path_segments) == 35
    assert writable[-1].path_segments[0] == "عمق-01"
    assert writable[-1].path_segments[-1] == "عمق-35"
