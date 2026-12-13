"""Live PostgreSQL 16 integration tests for Slice 9 deep folder hierarchy (T009).

Verifies end-to-end `F1`–`F3` requirements against PostgreSQL 16:
1. `SUPER_ADMIN` full tree (`GET /api/v1/admin/folders/tree`) across depths 0..6, direct deep
   subfolder creation at intermediate and leaf layers, transitive `folder_closure` & ordered
   ancestor `system_tags`, Persian/Arabic sibling uniqueness, deep move, and cycle prevention.
2. `GROUP_ADMIN` single-group isolated tree (`GET /api/v1/group-admin/groups/{id}/folders/tree`)
   across depths 0..6 (direct `READ`, downward-inherited `READ`, nested `WRITE` upgrade), zero
   cross-group leakage for multi-group and Dual-Role accounts, and disconnected non-root entry
   stripping unauthorized ancestor IDs and names.
3. `GROUP_ADMIN` deep subfolder creation requests (`POST /api/v1/folder-requests`) at intermediate
   and deepest leaf layers -> `SUPER_ADMIN` approval -> immediate appearance in group tree ->
   follow-up request at depth `N + 2`, plus root `422` and cross-group `404` blocks.
4. Strict RBAC & forced-rotation guards (`401`, `403`, `404`, `403 PASSWORD_CHANGE_REQUIRED`).
5. Fail-closed `503 AUDIT_UNAVAILABLE` across both tree endpoints and deep create/request/approve.
6. Locked `30 paths / 37 operations` OpenAPI parity and locked 6-key / 12-key schemas.
"""

from __future__ import annotations

from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path
from typing import Any
from uuid import UUID, uuid4

import httpx
import pytest
import yaml
from app.application.audit_service import AuditService, AuditUnavailableError
from app.domain.models import AuditActionType
from app.domain.normalization import normalize_fa
from app.infrastructure.auth import password_hasher
from app.infrastructure.db.orm_models import (
    AuditLogORM,
    FolderCreationRequestORM,
    FolderORM,
    UserORM,
)
from app.infrastructure.db.session import DatabaseSessionManager
from app.main import create_app
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

_OPENAPI_PATH = (
    Path(__file__).resolve().parents[3]
    / "specs"
    / "001-core-archival-vault"
    / "contracts"
    / "openapi.yaml"
)


async def _create_local_user(
    session: AsyncSession,
    *,
    username: str,
    password: str,
    is_super_admin: bool = False,
    must_change_password: bool = False,
) -> UserORM:
    pw_hash = await password_hasher.hash_password(password)
    user = UserORM(
        id=uuid4(),
        external_subject=f"oidc-sub-{username}-{uuid4().hex[:6]}",
        username=username,
        display_name=f"کاربر {username}",
        display_name_normalized=normalize_fa(f"کاربر {username}"),
        email=f"{username}@vault.internal",
        is_super_admin=is_super_admin,
        is_active=True,
        password_hash=pw_hash,
        must_change_password=must_change_password,
        password_updated_at=datetime.now(tz=UTC),
    )
    session.add(user)
    await session.commit()
    await session.refresh(user)
    return user


@pytest.mark.asyncio
async def test_super_admin_full_tree_deep_creation_normalization_and_cycle_safe_move(
    api_client: httpx.AsyncClient,
    seeded_super_admin_subject: str,
    auth_headers: Callable[..., dict[str, str]],
    runtime_db_manager: DatabaseSessionManager,
) -> None:
    sa_headers = auth_headers(seeded_super_admin_subject)

    # Create a 6-level deep chain: L1 (depth 0) -> L2 -> L3 -> L4 -> L5 -> L6 (depth 5)
    names = ["بایگانی کل", "امور مالی", "قراردادها", "سال ۱۴۰۴", "فصل اول", "پیوست‌های فنی"]
    chain: list[dict[str, Any]] = []
    parent_id: str | None = None
    for name in names:
        resp = await api_client.post(
            "/api/v1/admin/folders",
            headers=sa_headers,
            json={"name": name, "parent_id": parent_id},
        )
        assert resp.status_code == 201
        created = resp.json()
        # Locked 6-key FolderResponse contract
        assert set(created.keys()) == {
            "id",
            "parent_id",
            "name",
            "system_tags",
            "effective_permission",
            "created_at",
        }
        chain.append(created)
        parent_id = created["id"]

    # Create intermediate sibling under L2 and verify same name allowed under L4
    mid_branch = (
        await api_client.post(
            "/api/v1/admin/folders",
            headers=sa_headers,
            json={"name": "صورت‌جلسات", "parent_id": chain[1]["id"]},
        )
    ).json()

    # Create depth-6 leaf under deepest leaf L6 (total 7 levels, depth 0..6)
    deepest_resp = await api_client.post(
        "/api/v1/admin/folders",
        headers=sa_headers,
        json={"name": "ضمائم نهایی", "parent_id": chain[5]["id"]},
    )
    assert deepest_resp.status_code == 201
    deepest = deepest_resp.json()
    assert deepest["parent_id"] == chain[5]["id"]
    assert deepest["system_tags"] == names

    # Normalized Persian/Arabic duplicate sibling at deepest level -> 409 DUPLICATE_FOLDER_NAME
    dup_deep = await api_client.post(
        "/api/v1/admin/folders",
        headers=sa_headers,
        json={"name": "  ضمائم   نهايي  ", "parent_id": chain[5]["id"]},
    )
    assert dup_deep.status_code == 409
    assert dup_deep.json()["code"] == "DUPLICATE_FOLDER_NAME"

    # Same name under a DIFFERENT deep parent (L3) -> 201 CREATED
    cross_branch_same = await api_client.post(
        "/api/v1/admin/folders",
        headers=sa_headers,
        json={"name": "ضمائم نهایی", "parent_id": chain[2]["id"]},
    )
    assert cross_branch_same.status_code == 201

    # Query Super Admin full tree -> returns ALL 9 folders in deterministic DFS pre-order
    tree_resp = await api_client.get("/api/v1/admin/folders/tree", headers=sa_headers)
    assert tree_resp.status_code == 200
    tree_body = tree_resp.json()
    assert tree_body["total_items"] == 9
    items = tree_body["items"]
    assert len(items) == 9

    by_id = {item["id"]: item for item in items}
    assert by_id[chain[0]["id"]]["depth"] == 0
    assert by_id[chain[0]["id"]]["parent_id"] is None
    assert by_id[chain[0]["id"]]["child_count"] == 1
    assert by_id[chain[0]["id"]]["path_segments"] == ["بایگانی کل"]

    assert by_id[chain[1]["id"]]["depth"] == 1
    assert by_id[chain[1]["id"]]["child_count"] == 2  # قراردادها + صورت‌جلسات

    assert by_id[deepest["id"]]["depth"] == 6
    assert by_id[deepest["id"]]["child_count"] == 0
    assert by_id[deepest["id"]]["parent_id"] == chain[5]["id"]
    assert by_id[deepest["id"]]["path_segments"] == [*names, "ضمائم نهایی"]
    assert by_id[deepest["id"]]["system_tags"] == names
    assert by_id[deepest["id"]]["effective_permission"] == "ADMIN"

    # Verify DFS ordering: parent always precedes every direct child
    pos = {item["id"]: idx for idx, item in enumerate(items)}
    for item in items:
        if item["parent_id"] is not None:
            assert pos[item["parent_id"]] < pos[item["id"]]

    # Deep move cycle prevention (moving L2 under its depth-6 descendant -> 409)
    cycle_resp = await api_client.patch(
        f"/api/v1/admin/folders/{chain[1]['id']}",
        headers=sa_headers,
        json={"parent_id": deepest["id"]},
    )
    assert cycle_resp.status_code == 409
    assert cycle_resp.json()["code"] == "FOLDER_CYCLE_CONFLICT"

    # Valid deep move: relocate deepest leaf under mid_branch -> re-tagged & tree updated
    move_resp = await api_client.patch(
        f"/api/v1/admin/folders/{deepest['id']}",
        headers=sa_headers,
        json={"parent_id": mid_branch["id"]},
    )
    assert move_resp.status_code == 200
    assert move_resp.json()["system_tags"] == ["بایگانی کل", "امور مالی", "صورت‌جلسات"]

    tree_after = (await api_client.get("/api/v1/admin/folders/tree", headers=sa_headers)).json()
    moved_node = next(n for n in tree_after["items"] if n["id"] == deepest["id"])
    assert moved_node["depth"] == 3
    assert moved_node["parent_id"] == mid_branch["id"]
    assert moved_node["path_segments"] == ["بایگانی کل", "امور مالی", "صورت‌جلسات", "ضمائم نهایی"]

    # Verify fail-closed audit row was committed for Super Admin tree listing
    async with runtime_db_manager.session() as sess:
        audit_rows = (
            await sess.execute(
                select(AuditLogORM).where(
                    AuditLogORM.action_type == AuditActionType.DOCUMENT_LIST_SEARCH.value,
                )
            )
        ).scalars().all()
    assert any(
        r.safe_details.get("detail_note") == "Super Admin full folder hierarchy tree listed"
        and r.safe_details.get("result_count") == 9
        for r in audit_rows
    )


@pytest.mark.asyncio
async def test_group_admin_isolated_deep_tree_disconnected_entry_and_iterative_deep_requests(
    api_client: httpx.AsyncClient,
    seeded_super_admin_subject: str,
    auth_headers: Callable[..., dict[str, str]],
    runtime_db_manager: DatabaseSessionManager,
) -> None:
    sa_headers = auth_headers(seeded_super_admin_subject)

    # Users: ga_multi (Group Admin of G1 + member of G2) and dual_role (SA + GA of G3)
    ga_multi = (
        await api_client.post(
            "/api/v1/admin/users",
            headers=sa_headers,
            json={
                "external_subject": "oidc-s9-ga-multi",
                "username": "s9_ga_multi",
                "display_name": "مدیر گروه مالی",
            },
        )
    ).json()
    dual_role = (
        await api_client.post(
            "/api/v1/admin/users",
            headers=sa_headers,
            json={
                "external_subject": "oidc-s9-dual",
                "username": "s9_dual",
                "display_name": "مدیر ارشد و گروه فنی",
                "is_super_admin": True,
            },
        )
    ).json()

    g1 = (
        await api_client.post(
            "/api/v1/admin/groups",
            headers=sa_headers,
            json={"name": "گروه مالی ۹", "group_admin_user_id": ga_multi["id"]},
        )
    ).json()
    g2 = (
        await api_client.post(
            "/api/v1/admin/groups",
            headers=sa_headers,
            json={"name": "گروه حقوقی ۹"},
        )
    ).json()
    g3 = (
        await api_client.post(
            "/api/v1/admin/groups",
            headers=sa_headers,
            json={"name": "گروه فنی ۹", "group_admin_user_id": dual_role["id"]},
        )
    ).json()

    # Enroll ga_multi as regular member of G2 as well
    assert (
        await api_client.post(
            f"/api/v1/admin/groups/{g2['id']}/members",
            headers=sa_headers,
            json={"user_id": ga_multi["id"]},
        )
    ).status_code == 201

    # Hierarchy 1 (disconnected non-root grant for G1):
    # SecretRoot (UNAUTHORIZED for G1) -> Dept (G1 READ) -> L2 -> L3 (G1 WRITE) -> L4 -> L5
    secret_root = (
        await api_client.post(
            "/api/v1/admin/folders", headers=sa_headers, json={"name": "ریشه محرمانه ارشد"}
        )
    ).json()
    g1_chain: list[dict[str, Any]] = []
    cur_parent = secret_root["id"]
    for label in ["بخش مالی", "قراردادها", "سال ۱۴۰۴", "فصل اول", "برگ نهایی"]:
        f = (
            await api_client.post(
                "/api/v1/admin/folders",
                headers=sa_headers,
                json={"name": label, "parent_id": cur_parent},
            )
        ).json()
        g1_chain.append(f)
        cur_parent = f["id"]

    # Hierarchy 2 (strictly G2 — MUST NOT appear in G1's tree!)
    g2_root = (
        await api_client.post(
            "/api/v1/admin/folders", headers=sa_headers, json={"name": "پوشه حقوقی ۹"}
        )
    ).json()
    g2_leaf = (
        await api_client.post(
            "/api/v1/admin/folders",
            headers=sa_headers,
            json={"name": "دعاوی ۱۴۰۴", "parent_id": g2_root["id"]},
        )
    ).json()

    # Hierarchy 3 (strictly G3 — for dual_role isolation test)
    g3_root = (
        await api_client.post(
            "/api/v1/admin/folders", headers=sa_headers, json={"name": "پوشه فنی ۹"}
        )
    ).json()

    # Permissions: G1 gets READ on Dept (g1_chain[0]) and WRITE on سال ۱۴۰۴ (g1_chain[2])
    await api_client.put(
        f"/api/v1/admin/folders/{g1_chain[0]['id']}/permissions/{g1['id']}",
        headers=sa_headers,
        json={"permission_level": "READ"},
    )
    await api_client.put(
        f"/api/v1/admin/folders/{g1_chain[2]['id']}/permissions/{g1['id']}",
        headers=sa_headers,
        json={"permission_level": "WRITE"},
    )
    await api_client.put(
        f"/api/v1/admin/folders/{g2_root['id']}/permissions/{g2['id']}",
        headers=sa_headers,
        json={"permission_level": "WRITE"},
    )
    await api_client.put(
        f"/api/v1/admin/folders/{g3_root['id']}/permissions/{g3['id']}",
        headers=sa_headers,
        json={"permission_level": "READ"},
    )

    ga_headers = auth_headers("oidc-s9-ga-multi")
    dual_headers = auth_headers("oidc-s9-dual")

    # 1. G1 tree: contains strictly all 5 authorized nodes, ZERO SecretRoot, ZERO G2, ZERO G3
    g1_tree_resp = await api_client.get(
        f"/api/v1/group-admin/groups/{g1['id']}/folders/tree",
        headers=ga_headers,
    )
    assert g1_tree_resp.status_code == 200
    g1_tree = g1_tree_resp.json()
    assert g1_tree["total_items"] == 5
    returned_ids = [item["id"] for item in g1_tree["items"]]
    assert returned_ids == [f["id"] for f in g1_chain]
    assert secret_root["id"] not in returned_ids
    assert g2_root["id"] not in returned_ids
    assert g2_leaf["id"] not in returned_ids
    assert g3_root["id"] not in returned_ids

    # Disconnected entry root strips unauthorized parent_id and SecretRoot from path_segments
    entry_node = g1_tree["items"][0]
    assert entry_node["parent_id"] is None
    assert entry_node["depth"] == 0
    assert entry_node["child_count"] == 1
    assert entry_node["path_segments"] == ["بخش مالی"]
    assert entry_node["effective_permission"] == "READ"

    # Mixed permission inheritance: depth 1 is READ, depths 2..4 are WRITE
    assert g1_tree["items"][1]["effective_permission"] == "READ"
    assert g1_tree["items"][2]["effective_permission"] == "WRITE"
    assert g1_tree["items"][4]["depth"] == 4
    assert g1_tree["items"][4]["child_count"] == 0
    assert g1_tree["items"][4]["effective_permission"] == "WRITE"
    assert g1_tree["items"][4]["path_segments"] == [
        "بخش مالی",
        "قراردادها",
        "سال ۱۴۰۴",
        "فصل اول",
        "برگ نهایی",
    ]

    # 2. Dual-Role (SUPER_ADMIN + GROUP_ADMIN of G3) gets strictly G3's READ scope (not ADMIN)
    g3_tree_resp = await api_client.get(
        f"/api/v1/group-admin/groups/{g3['id']}/folders/tree",
        headers=dual_headers,
    )
    assert g3_tree_resp.status_code == 200
    g3_tree = g3_tree_resp.json()
    assert g3_tree["total_items"] == 1
    assert g3_tree["items"][0]["id"] == g3_root["id"]
    assert g3_tree["items"][0]["effective_permission"] == "READ"

    # 3. Group Admin cannot request root (422) or another group's deep folder (404)
    root_req = await api_client.post(
        "/api/v1/folder-requests",
        headers=ga_headers,
        json={"group_id": g1["id"], "parent_folder_id": None, "proposed_name": "ریشه غیرمجاز"},
    )
    assert root_req.status_code == 422

    cross_group_req = await api_client.post(
        "/api/v1/folder-requests",
        headers=ga_headers,
        json={"group_id": g1["id"], "parent_folder_id": g2_leaf["id"], "proposed_name": "تجاوز"},
    )
    assert cross_group_req.status_code == 404

    # 4. Group Admin submits deep requests on READ intermediate node (L1) and deepest leaf (L5)
    req_mid = await api_client.post(
        "/api/v1/folder-requests",
        headers=ga_headers,
        json={
            "group_id": g1["id"],
            "parent_folder_id": g1_chain[1]["id"],
            "proposed_name": "مناقصات میانی",
        },
    )
    assert req_mid.status_code == 201
    # Locked 12-key FolderRequestResponse contract
    assert set(req_mid.json().keys()) == {
        "id",
        "group_id",
        "requested_by",
        "parent_folder_id",
        "proposed_name",
        "approved_name",
        "status",
        "reviewed_by",
        "reviewed_at",
        "decision_reason",
        "created_folder_id",
        "created_at",
    }

    req_leaf = await api_client.post(
        "/api/v1/folder-requests",
        headers=ga_headers,
        json={
            "group_id": g1["id"],
            "parent_folder_id": g1_chain[4]["id"],
            "proposed_name": "لایه عمیق ششم",
        },
    )
    assert req_leaf.status_code == 201
    req_leaf_body = req_leaf.json()

    # 5. Super Admin approves deepest leaf request with adjusted approved_name -> creates depth N+1
    approve_resp = await api_client.post(
        f"/api/v1/admin/folder-requests/{req_leaf_body['id']}/approve",
        headers=sa_headers,
        json={"approved_name": "لایه عمیق مصوب ششم", "decision_reason": "تأیید ساختار عمیق"},
    )
    assert approve_resp.status_code == 200
    created_deep_id = approve_resp.json()["created_folder_id"]
    assert created_deep_id is not None

    # 6. Group Admin sees approved depth N+1 folder and requests depth N+2 beneath it
    g1_tree_after = (
        await api_client.get(
            f"/api/v1/group-admin/groups/{g1['id']}/folders/tree",
            headers=ga_headers,
        )
    ).json()
    assert g1_tree_after["total_items"] == 6
    new_leaf_node = next(n for n in g1_tree_after["items"] if n["id"] == created_deep_id)
    assert new_leaf_node["depth"] == 5
    assert new_leaf_node["parent_id"] == g1_chain[4]["id"]
    assert new_leaf_node["child_count"] == 0
    assert new_leaf_node["effective_permission"] == "WRITE"
    assert new_leaf_node["path_segments"][-2:] == ["برگ نهایی", "لایه عمیق مصوب ششم"]

    req_depth_next = await api_client.post(
        "/api/v1/folder-requests",
        headers=ga_headers,
        json={
            "group_id": g1["id"],
            "parent_folder_id": created_deep_id,
            "proposed_name": "لایه عمیق هفتم",
        },
    )
    assert req_depth_next.status_code == 201
    assert req_depth_next.json()["parent_folder_id"] == created_deep_id

    # Verify GROUP_ACTIVITY_INSPECT audit record persisted for group tree listing
    async with runtime_db_manager.session() as sess:
        ga_audits = (
            await sess.execute(
                select(AuditLogORM).where(
                    AuditLogORM.action_type == AuditActionType.GROUP_ACTIVITY_INSPECT.value,
                    AuditLogORM.target_id == UUID(g1["id"]),
                )
            )
        ).scalars().all()
    assert any(
        r.safe_details.get("detail_note") == "Group Admin authorized folder hierarchy tree listed"
        and r.safe_details.get("result_count") == 6
        for r in ga_audits
    )


@pytest.mark.asyncio
async def test_folder_tree_rbac_denials_forced_rotation_and_fail_closed_503_matrix(
    api_client: httpx.AsyncClient,
    seeded_super_admin_subject: str,
    auth_headers: Callable[..., dict[str, str]],
    runtime_session: AsyncSession,
    runtime_db_manager: DatabaseSessionManager,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    sa_headers = auth_headers(seeded_super_admin_subject)

    # Seed regular user, Group Admin A (for G1), Group Admin B (for G2), and a 2-level folder
    reg = (
        await api_client.post(
            "/api/v1/admin/users",
            headers=sa_headers,
            json={
                "external_subject": "oidc-s9-reg",
                "username": "s9_reg",
                "display_name": "کاربر عادی ۹",
            },
        )
    ).json()
    ga1 = (
        await api_client.post(
            "/api/v1/admin/users",
            headers=sa_headers,
            json={
                "external_subject": "oidc-s9-ga1",
                "username": "s9_ga1",
                "display_name": "مدیر گروه الف",
            },
        )
    ).json()
    ga2 = (
        await api_client.post(
            "/api/v1/admin/users",
            headers=sa_headers,
            json={
                "external_subject": "oidc-s9-ga2",
                "username": "s9_ga2",
                "display_name": "مدیر گروه ب",
            },
        )
    ).json()
    g1 = (
        await api_client.post(
            "/api/v1/admin/groups",
            headers=sa_headers,
            json={"name": "گروه الف ۹", "group_admin_user_id": ga1["id"]},
        )
    ).json()
    g2 = (
        await api_client.post(
            "/api/v1/admin/groups",
            headers=sa_headers,
            json={"name": "گروه ب ۹", "group_admin_user_id": ga2["id"]},
        )
    ).json()
    root = (
        await api_client.post("/api/v1/admin/folders", headers=sa_headers, json={"name": "ریشه ۹"})
    ).json()
    child = (
        await api_client.post(
            "/api/v1/admin/folders",
            headers=sa_headers,
            json={"name": "زیرپوشه ۹", "parent_id": root["id"]},
        )
    ).json()
    await api_client.put(
        f"/api/v1/admin/folders/{root['id']}/permissions/{g1['id']}",
        headers=sa_headers,
        json={"permission_level": "READ"},
    )

    reg_headers = auth_headers("oidc-s9-reg")
    ga1_headers = auth_headers("oidc-s9-ga1")
    ga2_headers = auth_headers("oidc-s9-ga2")

    # 1. Unauthenticated -> 401 on both hidden tree endpoints
    assert (await api_client.get("/api/v1/admin/folders/tree")).status_code == 401
    assert (
        await api_client.get(f"/api/v1/group-admin/groups/{g1['id']}/folders/tree")
    ).status_code == 401

    # 2. Non-Super-Admin on /admin/folders/tree -> 403 FORBIDDEN + AUTHZ_DENIED
    reg_admin_tree = await api_client.get("/api/v1/admin/folders/tree", headers=reg_headers)
    assert reg_admin_tree.status_code == 403
    ga1_admin_tree = await api_client.get("/api/v1/admin/folders/tree", headers=ga1_headers)
    assert ga1_admin_tree.status_code == 403

    # 3. Non-Group-Admin / other-group GA / non-admin Super Admin on group tree -> uniform 404
    for caller_headers in (reg_headers, ga2_headers, sa_headers):
        resp = await api_client.get(
            f"/api/v1/group-admin/groups/{g1['id']}/folders/tree",
            headers=caller_headers,
        )
        assert resp.status_code == 404

    # Verify AUTHZ_DENIED audit records for both endpoints
    async with runtime_db_manager.session() as sess:
        denied_rows = (
            await sess.execute(
                select(AuditLogORM).where(
                    AuditLogORM.action_type == AuditActionType.AUTHZ_DENIED.value,
                )
            )
        ).scalars().all()
    denied_actions = {r.safe_details.get("denied_action") for r in denied_rows}
    assert "ADMIN_FOLDER_TREE_LIST" in denied_actions
    assert "GROUP_ADMIN_FOLDER_TREE_LIST" in denied_actions

    # 4. Forced password rotation (`must_change_password = True`) -> 403 PASSWORD_CHANGE_REQUIRED
    rotated_sa = await _create_local_user(
        runtime_session,
        username="s9_sa_must_rotate",
        password="V@ult-Rotate-2026!",
        is_super_admin=True,
        must_change_password=True,
    )
    login_resp = await api_client.post(
        "/api/v1/auth/login",
        json={"username": rotated_sa.username, "password": "V@ult-Rotate-2026!"},
    )
    assert login_resp.status_code == 200
    assert login_resp.json()["must_change_password"] is True
    forced_headers = {"Authorization": f"Bearer {login_resp.json()['access_token']}"}

    for blocked_url in (
        "/api/v1/admin/folders/tree",
        f"/api/v1/group-admin/groups/{g1['id']}/folders/tree",
    ):
        blocked = await api_client.get(blocked_url, headers=forced_headers)
        assert blocked.status_code == 403
        assert blocked.json()["code"] == "PASSWORD_CHANGE_REQUIRED"

    # Prepare one pending deep request for fail-closed approve test
    pending_req = (
        await api_client.post(
            "/api/v1/folder-requests",
            headers=ga1_headers,
            json={
                "group_id": g1["id"],
                "parent_folder_id": child["id"],
                "proposed_name": "درخواست برگشت‌پذیر",
            },
        )
    ).json()

    # 5. Fail-closed 503 AUDIT_UNAVAILABLE across both tree routes & deep create/request/approve
    async def _fail_audit_commit(self: AuditService, *args: Any, **kwargs: Any) -> Any:
        raise AuditUnavailableError("Injected audit commit fault")

    async def _fail_audit_tx(self: AuditService, *args: Any, **kwargs: Any) -> Any:
        raise AuditUnavailableError("Injected audit transactional fault")

    async with runtime_db_manager.session() as sess:
        folders_before = int((await sess.execute(select(func.count(FolderORM.id)))).scalar_one())
        reqs_before = int(
            (await sess.execute(select(func.count(FolderCreationRequestORM.id)))).scalar_one()
        )

    monkeypatch.setattr(AuditService, "record_and_commit", _fail_audit_commit)
    monkeypatch.setattr(AuditService, "record_in_transaction", _fail_audit_tx)

    sa_tree_503 = await api_client.get("/api/v1/admin/folders/tree", headers=sa_headers)
    assert sa_tree_503.status_code == 503
    assert sa_tree_503.json()["code"] == "AUDIT_UNAVAILABLE"
    assert "items" not in sa_tree_503.json()

    ga_tree_503 = await api_client.get(
        f"/api/v1/group-admin/groups/{g1['id']}/folders/tree",
        headers=ga1_headers,
    )
    assert ga_tree_503.status_code == 503
    assert ga_tree_503.json()["code"] == "AUDIT_UNAVAILABLE"
    assert "items" not in ga_tree_503.json()

    deep_create_503 = await api_client.post(
        "/api/v1/admin/folders",
        headers=sa_headers,
        json={"name": "نباید ذخیره شود", "parent_id": child["id"]},
    )
    assert deep_create_503.status_code == 503
    assert deep_create_503.json()["code"] == "AUDIT_UNAVAILABLE"

    deep_req_503 = await api_client.post(
        "/api/v1/folder-requests",
        headers=ga1_headers,
        json={
            "group_id": g1["id"],
            "parent_folder_id": child["id"],
            "proposed_name": "درخواست ذخیره نشود",
        },
    )
    assert deep_req_503.status_code == 503
    assert deep_req_503.json()["code"] == "AUDIT_UNAVAILABLE"

    deep_approve_503 = await api_client.post(
        f"/api/v1/admin/folder-requests/{pending_req['id']}/approve",
        headers=sa_headers,
        json={},
    )
    assert deep_approve_503.status_code == 503
    assert deep_approve_503.json()["code"] == "AUDIT_UNAVAILABLE"

    monkeypatch.undo()

    # Confirm zero DB mutations leaked on 503 rollback
    async with runtime_db_manager.session() as sess:
        folders_after = int((await sess.execute(select(func.count(FolderORM.id)))).scalar_one())
        reqs_after = int(
            (await sess.execute(select(func.count(FolderCreationRequestORM.id)))).scalar_one()
        )
        req_status = (
            await sess.execute(
                select(FolderCreationRequestORM.status).where(
                    FolderCreationRequestORM.id == UUID(pending_req["id"])
                )
            )
        ).scalar_one()
    assert folders_after == folders_before
    assert reqs_after == reqs_before
    assert req_status == "PENDING"
    assert reg["id"] != g2["id"]


def test_slice9_hidden_tree_routes_preserve_locked_30_paths_37_operations_openapi() -> None:
    spec = yaml.safe_load(_OPENAPI_PATH.read_text(encoding="utf-8"))
    app_schema = create_app().openapi()
    methods = {"get", "post", "put", "patch", "delete"}

    spec_ops = {
        (f"/api/v1{path}", m)
        for path, body in spec["paths"].items()
        for m in set(body.keys()) & methods
    }
    app_ops = {
        (path, m)
        for path, body in app_schema["paths"].items()
        for m in set(body.keys()) & methods
    }

    assert len(app_schema["paths"]) == 30
    assert len(app_ops) == 37
    assert app_ops == spec_ops
    assert "/api/v1/admin/folders/tree" not in app_schema["paths"]
    assert "/api/v1/group-admin/groups/{group_id}/folders/tree" not in app_schema["paths"]
