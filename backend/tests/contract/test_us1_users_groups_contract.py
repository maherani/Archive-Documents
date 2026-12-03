"""Contract tests for US1 endpoints against contracts/openapi.yaml (T030)."""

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

_US1_OPERATIONS: dict[str, set[str]] = {
    "/health": {"get"},
    "/me": {"get"},
    "/admin/users": {"get", "post"},
    "/admin/users/{user_id}": {"get", "patch"},
    "/admin/groups": {"get", "post"},
    "/admin/groups/{group_id}": {"get", "patch"},
    "/admin/groups/{group_id}/admin": {"put"},
    "/admin/groups/{group_id}/members": {"post"},
    "/admin/groups/{group_id}/members/{user_id}": {"delete"},
    "/group-admin/groups/{group_id}/members": {"get"},
}


def test_us1_routes_match_openapi_contract_paths_and_methods() -> None:
    spec = yaml.safe_load(_OPENAPI_PATH.read_text(encoding="utf-8"))
    app_schema = create_app().openapi()

    for rel_path, expected_methods in _US1_OPERATIONS.items():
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
async def test_us1_endpoints_conform_to_openapi_schemas_and_status_codes(
    api_client: httpx.AsyncClient,
    seeded_super_admin_subject: str,
    auth_headers: Callable[..., dict[str, str]],
) -> None:
    sa_headers = auth_headers(seeded_super_admin_subject)

    # 1. GET /api/v1/health (unauthenticated -> 200 {"status": "ok"})
    health_resp = await api_client.get("/api/v1/health")
    assert health_resp.status_code == 200
    assert health_resp.json() == {"status": "ok"}
    assert "X-Request-ID" in health_resp.headers

    # 2. GET /api/v1/me (unauthenticated -> 401 ErrorResponse; authenticated -> 200)
    me_unauth = await api_client.get("/api/v1/me")
    assert me_unauth.status_code == 401
    assert {"code", "message", "request_id"} <= set(me_unauth.json().keys())

    me_resp = await api_client.get("/api/v1/me", headers=sa_headers)
    assert me_resp.status_code == 200
    me_body = me_resp.json()
    assert {"user", "groups", "administered_group_ids"} == set(me_body.keys())
    assert me_body["user"]["external_subject"] == seeded_super_admin_subject
    assert me_body["user"]["is_super_admin"] is True

    # 3. POST /api/v1/admin/users -> 201 UserResponse; 422 on invalid email or password field
    bad_user = await api_client.post(
        "/api/v1/admin/users",
        headers=sa_headers,
        json={
            "external_subject": "sub-bad",
            "username": "baduser",
            "display_name": "Bad",
            "password": "forbidden-local-password",
        },
    )
    assert bad_user.status_code == 422
    assert bad_user.json()["code"] == "VALIDATION_ERROR"

    create_u1 = await api_client.post(
        "/api/v1/admin/users",
        headers=sa_headers,
        json={
            "external_subject": "oidc-sub-alice",
            "username": "alice",
            "display_name": "آليس مالي",
            "email": "alice@example.org",
            "is_super_admin": False,
        },
    )
    assert create_u1.status_code == 201
    u1 = create_u1.json()
    assert {
        "id",
        "external_subject",
        "username",
        "display_name",
        "email",
        "is_super_admin",
        "is_active",
        "created_at",
    } == set(u1.keys())

    # Duplicate subject -> 409 ConflictError
    dup_u1 = await api_client.post(
        "/api/v1/admin/users",
        headers=sa_headers,
        json={
            "external_subject": "oidc-sub-alice",
            "username": "alice2",
            "display_name": "Duplicate",
        },
    )
    assert dup_u1.status_code == 409

    # 4. GET /api/v1/admin/users (with Persian/Arabic normalized search) -> 200 PaginatedUsers
    list_u = await api_client.get(
        "/api/v1/admin/users",
        headers=sa_headers,
        params={"page": 1, "page_size": 10, "search": "آلیس مالی"},
    )
    assert list_u.status_code == 200
    list_u_body = list_u.json()
    assert {"items", "pagination"} == set(list_u_body.keys())
    assert list_u_body["pagination"]["total_items"] == 1
    assert list_u_body["items"][0]["id"] == u1["id"]

    # 5. GET & PATCH /api/v1/admin/users/{user_id}
    get_u = await api_client.get(f"/api/v1/admin/users/{u1['id']}", headers=sa_headers)
    assert get_u.status_code == 200
    assert get_u.json()["username"] == "alice"

    missing_u = await api_client.get(f"/api/v1/admin/users/{uuid4()}", headers=sa_headers)
    assert missing_u.status_code == 404

    patch_u = await api_client.patch(
        f"/api/v1/admin/users/{u1['id']}",
        headers=sa_headers,
        json={"display_name": "آلیس مالی ویرایش‌شده", "email": None},
    )
    assert patch_u.status_code == 200
    assert patch_u.json()["display_name"] == "آلیس مالی ویرایش‌شده"
    assert patch_u.json()["email"] is None

    # 6. POST/GET/PATCH /api/v1/admin/groups*
    create_g = await api_client.post(
        "/api/v1/admin/groups",
        headers=sa_headers,
        json={"name": "گروه مالي"},
    )
    assert create_g.status_code == 201
    g1 = create_g.json()
    assert {"id", "name", "group_admin_user_id", "created_at"} == set(g1.keys())

    # Duplicate Arabic/Persian normalized group name -> 409
    dup_g = await api_client.post(
        "/api/v1/admin/groups",
        headers=sa_headers,
        json={"name": "گروه مالی"},
    )
    assert dup_g.status_code == 409

    list_g = await api_client.get("/api/v1/admin/groups", headers=sa_headers)
    assert list_g.status_code == 200
    assert list_g.json()["pagination"]["total_items"] == 1

    get_g = await api_client.get(f"/api/v1/admin/groups/{g1['id']}", headers=sa_headers)
    assert get_g.status_code == 200

    patch_g = await api_client.patch(
        f"/api/v1/admin/groups/{g1['id']}",
        headers=sa_headers,
        json={"name": "گروه مالی مرکزی"},
    )
    assert patch_g.status_code == 200
    assert patch_g.json()["name"] == "گروه مالی مرکزی"

    # 7. PUT /api/v1/admin/groups/{group_id}/admin -> 200 GroupResponse (auto-enrolls member)
    assign_ga = await api_client.put(
        f"/api/v1/admin/groups/{g1['id']}/admin",
        headers=sa_headers,
        json={"user_id": u1["id"]},
    )
    assert assign_ga.status_code == 200
    assert assign_ga.json()["group_admin_user_id"] == u1["id"]

    # 8. POST /api/v1/admin/groups/{group_id}/members -> 201 GroupMemberResponse
    create_u2 = await api_client.post(
        "/api/v1/admin/users",
        headers=sa_headers,
        json={
            "external_subject": "oidc-sub-bob",
            "username": "bob",
            "display_name": "باب",
        },
    )
    assert create_u2.status_code == 201
    u2 = create_u2.json()

    add_m = await api_client.post(
        f"/api/v1/admin/groups/{g1['id']}/members",
        headers=sa_headers,
        json={"user_id": u2["id"]},
    )
    assert add_m.status_code == 201
    m_body = add_m.json()
    assert {"user_id", "username", "display_name", "is_group_admin", "assigned_at"} == set(
        m_body.keys()
    )
    assert m_body["is_group_admin"] is False

    # 9. GET /api/v1/group-admin/groups/{group_id}/members -> 200 PaginatedGroupMembers
    ga_headers = auth_headers("oidc-sub-alice")
    ga_members = await api_client.get(
        f"/api/v1/group-admin/groups/{g1['id']}/members",
        headers=ga_headers,
    )
    assert ga_members.status_code == 200
    ga_body = ga_members.json()
    assert {"items", "pagination"} == set(ga_body.keys())
    assert ga_body["pagination"]["total_items"] == 2

    # 10. DELETE /api/v1/admin/groups/{group_id}/members/{user_id} -> 204
    del_m = await api_client.delete(
        f"/api/v1/admin/groups/{g1['id']}/members/{u2['id']}",
        headers=sa_headers,
    )
    assert del_m.status_code == 204
    assert del_m.content == b""

    # 11. Non-production dev token helper works and integrates with /api/v1/me
    dev_tok = await api_client.post(
        "/api/v1/dev/token",
        json={"subject": "oidc-sub-alice", "ttl_seconds": 300},
    )
    assert dev_tok.status_code == 200
    token_str = dev_tok.json()["access_token"]
    me_via_dev = await api_client.get(
        "/api/v1/me", headers={"Authorization": f"Bearer {token_str}"}
    )
    assert me_via_dev.status_code == 200
    assert me_via_dev.json()["user"]["id"] == u1["id"]
