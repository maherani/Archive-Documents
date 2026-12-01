"""Contract tests for US2 folders, requests, and permissions against openapi.yaml (T038).

Regression-Safety Guard (F2): Asserts ONLY structural type `isinstance(system_tags, list)`—
never `== []` and never specific tag contents—preventing Phase 6 false regressions.
"""

from __future__ import annotations

from collections.abc import Callable
from pathlib import Path
from uuid import uuid4

import httpx
import pytest
import yaml
from app.main import create_app

_OPENAPI_PATH = (
    Path(__file__).resolve().parents[3]
    / "specs"
    / "001-core-archival-vault"
    / "contracts"
    / "openapi.yaml"
)

_US2_OPERATIONS: dict[str, set[str]] = {
    "/folders": {"get"},
    "/folders/{folder_id}": {"get"},
    "/admin/folders": {"post"},
    "/admin/folders/{folder_id}": {"patch"},
    "/folder-requests": {"get", "post"},
    "/admin/folder-requests/{request_id}/approve": {"post"},
    "/admin/folder-requests/{request_id}/reject": {"post"},
    "/admin/folders/{folder_id}/permissions": {"get"},
    "/admin/folders/{folder_id}/permissions/{group_id}": {"put", "delete"},
}


def test_us2_routes_match_openapi_contract_paths_and_methods() -> None:
    spec = yaml.safe_load(_OPENAPI_PATH.read_text(encoding="utf-8"))
    app_schema = create_app().openapi()

    for rel_path, expected_methods in _US2_OPERATIONS.items():
        assert rel_path in spec["paths"], f"Missing {rel_path} in openapi.yaml"
        spec_methods = set(spec["paths"][rel_path].keys()) & {
            "get",
            "post",
            "put",
            "patch",
            "delete",
        }
        assert expected_methods.issubset(spec_methods)

        full_path = f"/api/v1{rel_path}"
        assert full_path in app_schema["paths"], f"Missing {full_path} in FastAPI app"
        app_methods = set(app_schema["paths"][full_path].keys()) & {
            "get",
            "post",
            "put",
            "patch",
            "delete",
        }
        assert expected_methods.issubset(app_methods)


@pytest.mark.asyncio
async def test_us2_endpoints_conform_to_openapi_schemas_and_status_codes(
    api_client: httpx.AsyncClient,
    seeded_super_admin_subject: str,
    auth_headers: Callable[..., dict[str, str]],
) -> None:
    sa_headers = auth_headers(seeded_super_admin_subject)

    # Seed a Group Admin user & group
    ga_user = (
        await api_client.post(
            "/api/v1/admin/users",
            headers=sa_headers,
            json={
                "external_subject": "oidc-sub-ga-c2",
                "username": "ga_c2",
                "display_name": "مدیر گروه قرارداد",
            },
        )
    ).json()
    group = (
        await api_client.post(
            "/api/v1/admin/groups",
            headers=sa_headers,
            json={"name": "گروه قراردادها", "group_admin_user_id": ga_user["id"]},
        )
    ).json()

    # 1. POST /api/v1/admin/folders -> 201 FolderResponse
    root_resp = await api_client.post(
        "/api/v1/admin/folders",
        headers=sa_headers,
        json={"name": "اسناد رسمی"},
    )
    assert root_resp.status_code == 201
    root = root_resp.json()
    assert {"id", "parent_id", "name", "system_tags", "effective_permission", "created_at"} == set(
        root.keys()
    )
    assert isinstance(root["system_tags"], list)
    assert root["effective_permission"] == "ADMIN"

    # 2. PATCH /api/v1/admin/folders/{folder_id} -> 200 FolderResponse
    patch_resp = await api_client.patch(
        f"/api/v1/admin/folders/{root['id']}",
        headers=sa_headers,
        json={"name": "اسناد رسمی و مالی"},
    )
    assert patch_resp.status_code == 200
    assert isinstance(patch_resp.json()["system_tags"], list)

    # 3. PUT & GET /api/v1/admin/folders/{folder_id}/permissions/{group_id}
    put_perm = await api_client.put(
        f"/api/v1/admin/folders/{root['id']}/permissions/{group['id']}",
        headers=sa_headers,
        json={"permission_level": "READ"},
    )
    assert put_perm.status_code == 200
    perm_body = put_perm.json()
    assert {
        "id",
        "group_id",
        "folder_id",
        "permission_level",
        "granted_by",
        "granted_at",
    } == set(perm_body.keys())
    assert perm_body["permission_level"] == "READ"

    list_perms = await api_client.get(
        f"/api/v1/admin/folders/{root['id']}/permissions",
        headers=sa_headers,
    )
    assert list_perms.status_code == 200
    assert len(list_perms.json()["items"]) == 1

    # 4. GET /api/v1/folders and GET /api/v1/folders/{folder_id}
    ga_headers = auth_headers("oidc-sub-ga-c2")
    list_f = await api_client.get("/api/v1/folders", headers=ga_headers)
    assert list_f.status_code == 200
    list_f_body = list_f.json()
    assert {"items", "pagination"} == set(list_f_body.keys())
    assert list_f_body["pagination"]["total_items"] == 1
    assert isinstance(list_f_body["items"][0]["system_tags"], list)
    assert list_f_body["items"][0]["effective_permission"] == "READ"

    get_f = await api_client.get(f"/api/v1/folders/{root['id']}", headers=ga_headers)
    assert get_f.status_code == 200
    assert isinstance(get_f.json()["system_tags"], list)

    missing_f = await api_client.get(f"/api/v1/folders/{uuid4()}", headers=ga_headers)
    assert missing_f.status_code == 404

    # 5. POST & GET /api/v1/folder-requests -> 201 / 200
    req1_resp = await api_client.post(
        "/api/v1/folder-requests",
        headers=ga_headers,
        json={
            "group_id": group["id"],
            "parent_folder_id": root["id"],
            "proposed_name": "قراردادهای ۱۴۰۳",
        },
    )
    assert req1_resp.status_code == 201
    req1 = req1_resp.json()
    assert {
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
    } == set(req1.keys())
    assert req1["status"] == "PENDING"

    list_reqs = await api_client.get(
        "/api/v1/folder-requests",
        headers=ga_headers,
        params={"status": "PENDING"},
    )
    assert list_reqs.status_code == 200
    assert list_reqs.json()["pagination"]["total_items"] == 1

    # 6. POST /api/v1/admin/folder-requests/{request_id}/approve -> 200
    approve_resp = await api_client.post(
        f"/api/v1/admin/folder-requests/{req1['id']}/approve",
        headers=sa_headers,
        json={"approved_name": "قراردادهای سال ۱۴۰۳", "decision_reason": "تأیید شد"},
    )
    assert approve_resp.status_code == 200
    approved = approve_resp.json()
    assert approved["status"] == "APPROVED"
    assert approved["proposed_name"] == "قراردادهای ۱۴۰۳"
    assert approved["approved_name"] == "قراردادهای سال ۱۴۰۳"
    assert approved["created_folder_id"] is not None

    # 7. POST /api/v1/admin/folder-requests/{request_id}/reject -> 200
    req2 = (
        await api_client.post(
            "/api/v1/folder-requests",
            headers=ga_headers,
            json={
                "group_id": group["id"],
                "parent_folder_id": root["id"],
                "proposed_name": "پوشه آزمایشی",
            },
        )
    ).json()
    reject_resp = await api_client.post(
        f"/api/v1/admin/folder-requests/{req2['id']}/reject",
        headers=sa_headers,
        json={"decision_reason": "نیاز به ادغام با ساختار موجود"},
    )
    assert reject_resp.status_code == 200
    assert reject_resp.json()["status"] == "REJECTED"
    assert reject_resp.json()["created_folder_id"] is None

    # 8. DELETE /api/v1/admin/folders/{folder_id}/permissions/{group_id} -> 204
    del_perm = await api_client.delete(
        f"/api/v1/admin/folders/{root['id']}/permissions/{group['id']}",
        headers=sa_headers,
    )
    assert del_perm.status_code == 204
    assert del_perm.content == b""
