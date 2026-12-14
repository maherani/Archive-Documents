"""Pure unit tests for Slice 9 iterative stack-based DFS folder tree ordering (T008).

Executes with zero database I/O and verifies:
- Deterministic DFS pre-order with Persian/Arabic normalized sibling sorting.
- Arbitrary deep chain (`depth = 35`) with zero recursion / `RecursionError`.
- Identical folder names under different deep parents producing distinct `path_segments`.
- Disconnected Group Admin entry roots stripping unauthorized `parent_id` and ancestor names.
- Empty input handling and defensive cycle guard.
"""

from __future__ import annotations

from datetime import UTC, datetime
from uuid import UUID, uuid4

from app.domain.models import EffectivePermission
from app.domain.normalization import normalize_fa
from app.infrastructure.db.orm_models import FolderORM
from app.infrastructure.db.repositories.folder_permission_repo import _build_dfs_folder_tree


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


def test_build_dfs_folder_tree_empty_returns_empty() -> None:
    assert _build_dfs_folder_tree([], {}) == []


def test_build_dfs_folder_tree_deterministic_persian_sibling_ordering_and_duplicate_names() -> None:
    # Two root branches, each containing an identically named deep subfolder ("قراردادها")
    root_b = _make_folder("مالی")
    root_a = _make_folder("حقوقی")
    child_a1 = _make_folder("۱۴۰۴", parent_id=root_a.id)
    leaf_a1 = _make_folder("قراردادها", parent_id=child_a1.id)
    child_b2 = _make_folder("بودجه", parent_id=root_b.id)
    child_b1 = _make_folder("۱۴۰۴", parent_id=root_b.id)
    leaf_b1 = _make_folder("قراردادها", parent_id=child_b1.id)

    # Supply input in deliberately scrambled order
    inputs = [
        (leaf_b1, EffectivePermission.ADMIN),
        (root_b, EffectivePermission.ADMIN),
        (child_b2, EffectivePermission.ADMIN),
        (leaf_a1, EffectivePermission.ADMIN),
        (root_a, EffectivePermission.ADMIN),
        (child_b1, EffectivePermission.ADMIN),
        (child_a1, EffectivePermission.ADMIN),
    ]
    tags_map = {
        root_a.id: [],
        child_a1.id: ["حقوقی"],
        leaf_a1.id: ["حقوقی", "۱۴۰۴"],
        root_b.id: [],
        child_b1.id: ["مالی"],
        child_b2.id: ["مالی"],
        leaf_b1.id: ["مالی", "۱۴۰۴"],
    }

    rows = _build_dfs_folder_tree(inputs, tags_map, expose_unauthorized_parent_id=True)
    # Unicode order on `name_normalized`: "حقوقی" (U+062D) < "مالی" (U+0645),
    # and under "مالی": "بودجه" (U+0628) < "۱۴۰۴" (U+06F1).
    assert [(r.folder.name, r.depth, r.child_count, r.path_segments) for r in rows] == [
        ("حقوقی", 0, 1, ["حقوقی"]),
        ("۱۴۰۴", 1, 1, ["حقوقی", "۱۴۰۴"]),
        ("قراردادها", 2, 0, ["حقوقی", "۱۴۰۴", "قراردادها"]),
        ("مالی", 0, 2, ["مالی"]),
        ("بودجه", 1, 0, ["مالی", "بودجه"]),
        ("۱۴۰۴", 1, 1, ["مالی", "۱۴۰۴"]),
        ("قراردادها", 2, 0, ["مالی", "۱۴۰۴", "قراردادها"]),
    ]
    assert rows[2].parent_id == child_a1.id
    assert rows[6].parent_id == child_b1.id
    assert rows[6].system_tags == ["مالی", "۱۴۰۴"]

    # Arabic Kaf (ك U+0643 -> Persian ک U+06A9) sorts AFTER ل (U+0644) once normalized
    arabic_kaf = _make_folder("كتابخانه")
    persian_l = _make_folder("لیست")
    assert arabic_kaf.name_normalized.startswith("ک")
    norm_rows = _build_dfs_folder_tree(
        [(arabic_kaf, EffectivePermission.ADMIN), (persian_l, EffectivePermission.ADMIN)],
        {},
        expose_unauthorized_parent_id=True,
    )
    assert [r.folder.name for r in norm_rows] == ["لیست", "كتابخانه"]


def test_build_dfs_folder_tree_arbitrary_deep_chain_depth_35_iterative_safe() -> None:
    chain: list[FolderORM] = []
    parent_id: UUID | None = None
    for idx in range(35):
        node = _make_folder(f"لایه-{idx + 1:02d}", parent_id=parent_id)
        chain.append(node)
        parent_id = node.id

    # Reverse input order to confirm ordering does not rely on insertion order
    rows = _build_dfs_folder_tree(
        [(node, EffectivePermission.ADMIN) for node in reversed(chain)],
        {},
        expose_unauthorized_parent_id=True,
    )

    assert len(rows) == 35
    for idx, row in enumerate(rows):
        assert row.folder.id == chain[idx].id
        assert row.depth == idx
        assert row.child_count == (0 if idx == 34 else 1)
        assert len(row.path_segments) == idx + 1
        assert row.path_segments[0] == "لایه-01"
        assert row.path_segments[-1] == f"لایه-{idx + 1:02d}"


def test_build_dfs_folder_tree_disconnected_group_entry_strips_unauthorized_parent() -> None:
    # SecretRoot is NOT in the authorized set; Dept has SecretRoot as its DB parent_id.
    secret_root_id = uuid4()
    dept = _make_folder("بخش اداری", parent_id=secret_root_id)
    team = _make_folder("تیم تدارکات", parent_id=dept.id)
    leaf = _make_folder("فاکتورهای ۱۴۰۴", parent_id=team.id)

    tags_map = {
        dept.id: ["پوشه محرمانه ریشه"],
        team.id: ["پوشه محرمانه ریشه", "بخش اداری"],
        leaf.id: ["پوشه محرمانه ریشه", "بخش اداری", "تیم تدارکات"],
    }

    rows = _build_dfs_folder_tree(
        [
            (leaf, EffectivePermission.WRITE),
            (dept, EffectivePermission.READ),
            (team, EffectivePermission.READ),
        ],
        tags_map,
        expose_unauthorized_parent_id=False,
    )

    assert len(rows) == 3
    # Entry root strips unauthorized parent_id & ancestor name from path_segments
    assert rows[0].folder.id == dept.id
    assert rows[0].parent_id is None
    assert rows[0].depth == 0
    assert rows[0].child_count == 1
    assert rows[0].path_segments == ["بخش اداری"]
    assert rows[0].effective_permission == EffectivePermission.READ
    assert rows[0].system_tags == ["پوشه محرمانه ریشه"]

    assert rows[1].folder.id == team.id
    assert rows[1].parent_id == dept.id
    assert rows[1].depth == 1
    assert rows[1].child_count == 1
    assert rows[1].path_segments == ["بخش اداری", "تیم تدارکات"]

    assert rows[2].folder.id == leaf.id
    assert rows[2].parent_id == team.id
    assert rows[2].depth == 2
    assert rows[2].child_count == 0
    assert rows[2].path_segments == ["بخش اداری", "تیم تدارکات", "فاکتورهای ۱۴۰۴"]
    assert rows[2].effective_permission == EffectivePermission.WRITE


def test_build_dfs_folder_tree_defensive_cycle_guard_terminates() -> None:
    id_a = uuid4()
    id_b = uuid4()
    root = _make_folder("ریشه سالم")
    node_a = _make_folder("الف", parent_id=id_b, folder_id=id_a)
    node_b = _make_folder("ب", parent_id=id_a, folder_id=id_b)

    rows = _build_dfs_folder_tree(
        [
            (root, EffectivePermission.ADMIN),
            (node_a, EffectivePermission.ADMIN),
            (node_b, EffectivePermission.ADMIN),
        ],
        {},
        expose_unauthorized_parent_id=True,
    )
    # Healthy root is emitted without hanging; corrupted cyclic pair has no root entry.
    assert [r.folder.id for r in rows] == [root.id]
