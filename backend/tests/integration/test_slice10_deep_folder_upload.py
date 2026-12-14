"""Live PostgreSQL 16 integration tests for Slice 10 deep folder upload (T007).

Verifies end-to-end `U1`–`U4` backend requirements against PostgreSQL 16:
1. `GET /api/v1/folders/tree` (`writable_only=false` & `writable_only=true`) for `SUPER_ADMIN`,
   multi-group `REGULAR_USER` (READ root -> nested WRITE leaf + disconnected entry root stripping
   unauthorized ancestor + exclusion of non-member groups + MAX permission union), and
   `GROUP_ADMIN`.
2. Deep `POST /api/v1/folders/{deep_leaf_id}/documents` at depth 5+ for `REGULAR_USER` (inherited
   WRITE & nested WRITE under READ ancestor), `GROUP_ADMIN` (WRITE), and `SUPER_ADMIN` verifying
   `201 Created`, all `depth + 1` root-first ancestor System Tags, search discoverability, and
   `DOCUMENT_UPLOAD` audit persistence.
3. Authoritative `403 FORBIDDEN` on READ-only deep folders and `404 NOT_FOUND` on invisible deep
   folders (`AUTHZ_DENIED`).
4. `401 UNAUTHORIZED` unauthenticated & `403 PASSWORD_CHANGE_REQUIRED` (`must_change_password`)
   guards on `GET /api/v1/folders/tree`.
5. Fail-closed `503 AUDIT_UNAVAILABLE` across `GET /api/v1/folders/tree` and deep upload
   (zero leaked nodes, zero DB mutations committed, zero orphaned blobs on disk).
6. Locked `30 paths / 37 operations` OpenAPI parity and preserved `GET /api/v1/folders/{id}` UUID
   routing alongside the 1-line `router.py` ordering swap.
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
from app.infrastructure.db.orm_models import AuditLogORM, DocumentORM, UserORM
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

_SAMPLE_PDF = b"%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Title (Slice10) >>\nendobj\n%%EOF\n"


def _count_files(directory: Path) -> int:
    return sum(1 for p in directory.rglob("*") if p.is_file())


async def _create_local_user(
    session: AsyncSession,
    *,
    username: str,
    password: str,
    is_super_admin: bool = False,
    must_change_password: bool = False,
) -> UserORM:
    now = datetime.now(tz=UTC)
    user = UserORM(
        id=uuid4(),
        external_subject=f"local-s10-{username}",
        username=username,
        display_name=username,
        display_name_normalized=normalize_fa(username),
        email=f"{username}@archive.local",
        is_super_admin=is_super_admin,
        is_active=True,
        password_hash=await password_hasher.hash_password(password),
        must_change_password=must_change_password,
        password_updated_at=now,
        failed_login_attempts=0,
        locked_until=None,
    )
    session.add(user)
    await session.commit()
    await session.refresh(user)
    return user


async def _upload_pdf(
    api_client: httpx.AsyncClient,
    *,
    folder_id: str,
    headers: dict[str, str],
    doc_number: str,
) -> httpx.Response:
    return await api_client.post(
        f"/api/v1/folders/{folder_id}/documents",
        headers=headers,
        files={"file": ("deep-doc.pdf", _SAMPLE_PDF, "application/pdf")},
        data={
            "document_number": doc_number,
            "document_date": "1404/02/15",
            "document_date_calendar": "jalali",
            "document_source": "واحد آرشیو عمیق",
            "classification_level": "INTERNAL",
            "description": f"بارگذاری عمیق {doc_number}",
        },
    )


@pytest.mark.asyncio
async def test_user_folder_tree_multi_group_union_disconnected_entry_and_deep_uploads(
    api_client: httpx.AsyncClient,
    seeded_super_admin_subject: str,
    auth_headers: Callable[..., dict[str, str]],
    runtime_db_manager: DatabaseSessionManager,
) -> None:
    sa_headers = auth_headers(seeded_super_admin_subject)

    # Create regular user (member of G1 & G2), group admin of G1, and unrelated G3
    reg_user = (
        await api_client.post(
            "/api/v1/admin/users",
            headers=sa_headers,
            json={
                "external_subject": "oidc-s10-reg",
                "username": "s10_reg",
                "display_name": "کاربر عادی ۱۰",
            },
        )
    ).json()
    ga_user = (
        await api_client.post(
            "/api/v1/admin/users",
            headers=sa_headers,
            json={
                "external_subject": "oidc-s10-ga",
                "username": "s10_ga",
                "display_name": "مدیر گروه ۱۰",
            },
        )
    ).json()

    g1 = (
        await api_client.post(
            "/api/v1/admin/groups",
            headers=sa_headers,
            json={"name": "گروه مالی ۱۰", "group_admin_user_id": ga_user["id"]},
        )
    ).json()
    g2 = (
        await api_client.post(
            "/api/v1/admin/groups",
            headers=sa_headers,
            json={"name": "گروه فنی ۱۰"},
        )
    ).json()
    g3 = (
        await api_client.post(
            "/api/v1/admin/groups",
            headers=sa_headers,
            json={"name": "گروه محرمانه ۱۰"},
        )
    ).json()

    for grp in (g1, g2):
        assert (
            await api_client.post(
                f"/api/v1/admin/groups/{grp['id']}/members",
                headers=sa_headers,
                json={"user_id": reg_user["id"]},
            )
        ).status_code == 201

    # Branch A (6 levels, L0..L5): G1 has READ on L0 and WRITE on L3 (inheriting down to L5)
    branch_a: list[dict[str, Any]] = []
    parent_id: str | None = None
    for name in ["حوزه مالی", "اداره قراردادها", "پروژه‌ها", "سال ۱۴۰۴", "فصل بهار", "برگ نهایی"]:
        created = (
            await api_client.post(
                "/api/v1/admin/folders",
                headers=sa_headers,
                json={"name": name, "parent_id": parent_id},
            )
        ).json()
        branch_a.append(created)
        parent_id = created["id"]

    # Branch B (disconnected entry): SecretRoot (NO access) -> Dept -> Team -> Leaf (G2 WRITE)
    secret_root = (
        await api_client.post(
            "/api/v1/admin/folders",
            headers=sa_headers,
            json={"name": "ریشه محرمانه غیرمجاز"},
        )
    ).json()
    branch_b: list[dict[str, Any]] = []
    cur_b = secret_root["id"]
    for name in ["واحد فنی", "تیم زیرساخت", "لایه آخر فنی"]:
        created = (
            await api_client.post(
                "/api/v1/admin/folders",
                headers=sa_headers,
                json={"name": name, "parent_id": cur_b},
            )
        ).json()
        branch_b.append(created)
        cur_b = created["id"]

    # Branch C (strictly G3 — invisible to reg_user and ga_user)
    g3_folder = (
        await api_client.post(
            "/api/v1/admin/folders",
            headers=sa_headers,
            json={"name": "اسناد غیرمجاز گروه ۳"},
        )
    ).json()

    # Grant permissions
    await api_client.put(
        f"/api/v1/admin/folders/{branch_a[0]['id']}/permissions/{g1['id']}",
        headers=sa_headers,
        json={"permission_level": "READ"},
    )
    await api_client.put(
        f"/api/v1/admin/folders/{branch_a[3]['id']}/permissions/{g1['id']}",
        headers=sa_headers,
        json={"permission_level": "WRITE"},
    )
    await api_client.put(
        f"/api/v1/admin/folders/{branch_b[0]['id']}/permissions/{g2['id']}",
        headers=sa_headers,
        json={"permission_level": "WRITE"},
    )
    await api_client.put(
        f"/api/v1/admin/folders/{g3_folder['id']}/permissions/{g3['id']}",
        headers=sa_headers,
        json={"permission_level": "WRITE"},
    )

    reg_headers = auth_headers("oidc-s10-reg")
    ga_headers = auth_headers("oidc-s10-ga")

    # 1. SUPER_ADMIN gets complete active tree (6 + 1 + 3 + 1 = 11 nodes), all ADMIN
    sa_tree_resp = await api_client.get("/api/v1/folders/tree", headers=sa_headers)
    assert sa_tree_resp.status_code == 200
    sa_tree = sa_tree_resp.json()
    assert sa_tree["total_items"] == 11
    assert all(n["effective_permission"] == "ADMIN" for n in sa_tree["items"])

    # Confirm GET /api/v1/folders/{folder_id} UUID route still resolves cleanly after router swap
    uuid_get = await api_client.get(f"/api/v1/folders/{branch_a[5]['id']}", headers=sa_headers)
    assert uuid_get.status_code == 200
    assert uuid_get.json()["id"] == branch_a[5]["id"]

    # 2. Regular user (G1 + G2) gets union of Branch A (6 nodes) + Branch B (3 nodes) = 9 nodes
    reg_tree_resp = await api_client.get("/api/v1/folders/tree", headers=reg_headers)
    assert reg_tree_resp.status_code == 200
    reg_tree = reg_tree_resp.json()
    assert reg_tree["total_items"] == 9
    reg_ids = {n["id"] for n in reg_tree["items"]}
    assert secret_root["id"] not in reg_ids
    assert g3_folder["id"] not in reg_ids

    by_id = {n["id"]: n for n in reg_tree["items"]}
    # Branch A: L0..L2 are READ, L3..L5 are WRITE
    assert by_id[branch_a[0]["id"]]["effective_permission"] == "READ"
    assert by_id[branch_a[2]["id"]]["effective_permission"] == "READ"
    assert by_id[branch_a[3]["id"]]["effective_permission"] == "WRITE"
    assert by_id[branch_a[5]["id"]]["effective_permission"] == "WRITE"
    assert by_id[branch_a[5]["id"]]["depth"] == 5
    assert by_id[branch_a[5]["id"]]["child_count"] == 0
    assert by_id[branch_a[5]["id"]]["path_segments"] == [
        "حوزه مالی",
        "اداره قراردادها",
        "پروژه‌ها",
        "سال ۱۴۰۴",
        "فصل بهار",
        "برگ نهایی",
    ]

    # Disconnected Branch B entry strips SecretRoot UUID and name completely
    entry_b = by_id[branch_b[0]["id"]]
    assert entry_b["parent_id"] is None
    assert entry_b["depth"] == 0
    assert entry_b["path_segments"] == ["واحد فنی"]
    assert by_id[branch_b[2]["id"]]["depth"] == 2
    assert by_id[branch_b[2]["id"]]["path_segments"] == [
        "واحد فنی",
        "تیم زیرساخت",
        "لایه آخر فنی",
    ]

    # 3. `writable_only=true` returns strictly the 6 WRITE nodes preserving authorized paths
    reg_writable_resp = await api_client.get(
        "/api/v1/folders/tree?writable_only=true",
        headers=reg_headers,
    )
    assert reg_writable_resp.status_code == 200
    reg_writable = reg_writable_resp.json()
    assert reg_writable["total_items"] == 6
    assert all(n["effective_permission"] == "WRITE" for n in reg_writable["items"])
    writable_by_id = {n["id"]: n for n in reg_writable["items"]}
    assert branch_a[0]["id"] not in writable_by_id
    assert branch_a[2]["id"] not in writable_by_id
    assert writable_by_id[branch_a[5]["id"]]["path_segments"] == [
        "حوزه مالی",
        "اداره قراردادها",
        "پروژه‌ها",
        "سال ۱۴۰۴",
        "فصل بهار",
        "برگ نهایی",
    ]

    # 4. GROUP_ADMIN (member of G1 only) gets strictly Branch A (6 nodes; 3 writable)
    ga_tree = (
        await api_client.get("/api/v1/folders/tree?writable_only=true", headers=ga_headers)
    ).json()
    assert ga_tree["total_items"] == 3
    assert {n["id"] for n in ga_tree["items"]} == {
        branch_a[3]["id"],
        branch_a[4]["id"],
        branch_a[5]["id"],
    }

    # 5. Deep uploads at depth 5 (nested WRITE under READ ancestor) & disconnected leaf & SA/GA
    up_reg_nested = await _upload_pdf(
        api_client,
        folder_id=branch_a[5]["id"],
        headers=reg_headers,
        doc_number="S10-REG-L5",
    )
    assert up_reg_nested.status_code == 201
    doc_nested = up_reg_nested.json()
    assert doc_nested["folder_id"] == branch_a[5]["id"]
    assert doc_nested["system_tags"] == [
        "حوزه مالی",
        "اداره قراردادها",
        "پروژه‌ها",
        "سال ۱۴۰۴",
        "فصل بهار",
        "برگ نهایی",
    ]

    up_reg_disc = await _upload_pdf(
        api_client,
        folder_id=branch_b[2]["id"],
        headers=reg_headers,
        doc_number="S10-REG-DISC",
    )
    assert up_reg_disc.status_code == 201
    assert up_reg_disc.json()["folder_id"] == branch_b[2]["id"]

    up_ga_leaf = await _upload_pdf(
        api_client,
        folder_id=branch_a[5]["id"],
        headers=ga_headers,
        doc_number="S10-GA-L5",
    )
    assert up_ga_leaf.status_code == 201

    up_sa_leaf = await _upload_pdf(
        api_client,
        folder_id=branch_a[5]["id"],
        headers=sa_headers,
        doc_number="S10-SA-L5",
    )
    assert up_sa_leaf.status_code == 201

    # Uploaded deep document is immediately searchable under its deepest leaf folder
    search_leaf = await api_client.get(
        f"/api/v1/documents?folder_id={branch_a[5]['id']}",
        headers=reg_headers,
    )
    assert search_leaf.status_code == 200
    found_numbers = {d["document_number"] for d in search_leaf.json()["items"]}
    assert {"S10-REG-L5", "S10-GA-L5", "S10-SA-L5"}.issubset(found_numbers)

    # 6. Authoritative RBAC blocks: READ-only ancestor -> 403; invisible folder -> 404
    upload_read_only = await _upload_pdf(
        api_client,
        folder_id=branch_a[1]["id"],
        headers=reg_headers,
        doc_number="S10-DENY-403",
    )
    assert upload_read_only.status_code == 403

    upload_invisible = await _upload_pdf(
        api_client,
        folder_id=g3_folder["id"],
        headers=reg_headers,
        doc_number="S10-DENY-404",
    )
    assert upload_invisible.status_code == 404

    # Verify DOCUMENT_LIST_SEARCH and DOCUMENT_UPLOAD audit logs recorded
    async with runtime_db_manager.session() as sess:
        tree_audits = (
            await sess.execute(
                select(AuditLogORM).where(
                    AuditLogORM.action_type == AuditActionType.DOCUMENT_LIST_SEARCH.value,
                )
            )
        ).scalars().all()
        upload_audits = (
            await sess.execute(
                select(AuditLogORM).where(
                    AuditLogORM.action_type == AuditActionType.DOCUMENT_UPLOAD.value,
                    AuditLogORM.scope_folder_id == UUID(branch_a[5]["id"]),
                )
            )
        ).scalars().all()
    assert any(
        r.safe_details.get("detail_note") == "User authorized folder hierarchy tree listed"
        and r.safe_details.get("result_count") == 9
        for r in tree_audits
    )
    assert any(
        r.safe_details.get("detail_note")
        == "User authorized writable folder hierarchy tree listed"
        and r.safe_details.get("result_count") == 6
        for r in tree_audits
    )
    assert len(upload_audits) >= 3


@pytest.mark.asyncio
async def test_user_folder_tree_auth_guards_and_fail_closed_503_with_zero_orphan_blobs(
    api_client: httpx.AsyncClient,
    seeded_super_admin_subject: str,
    auth_headers: Callable[..., dict[str, str]],
    runtime_session: AsyncSession,
    runtime_db_manager: DatabaseSessionManager,
    temp_storage_root: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    sa_headers = auth_headers(seeded_super_admin_subject)

    # Seed a 3-level folder chain for fail-closed deep upload test
    root = (
        await api_client.post("/api/v1/admin/folders", headers=sa_headers, json={"name": "ریشه ۱۰"})
    ).json()
    mid = (
        await api_client.post(
            "/api/v1/admin/folders",
            headers=sa_headers,
            json={"name": "میانی ۱۰", "parent_id": root["id"]},
        )
    ).json()
    leaf = (
        await api_client.post(
            "/api/v1/admin/folders",
            headers=sa_headers,
            json={"name": "برگ ۱۰", "parent_id": mid["id"]},
        )
    ).json()

    # 1. Unauthenticated -> 401
    unauth = await api_client.get("/api/v1/folders/tree")
    assert unauth.status_code == 401

    # 2. Local session with must_change_password=True -> 403 PASSWORD_CHANGE_REQUIRED
    must_rotate = await _create_local_user(
        runtime_session,
        username="s10_must_rotate",
        password="V@ult-Rotate-10!",
        is_super_admin=False,
        must_change_password=True,
    )
    login_resp = await api_client.post(
        "/api/v1/auth/login",
        json={"username": must_rotate.username, "password": "V@ult-Rotate-10!"},
    )
    assert login_resp.status_code == 200
    forced_headers = {"Authorization": f"Bearer {login_resp.json()['access_token']}"}
    blocked = await api_client.get("/api/v1/folders/tree", headers=forced_headers)
    assert blocked.status_code == 403
    assert blocked.json()["code"] == "PASSWORD_CHANGE_REQUIRED"

    # 3. Fail-closed 503 AUDIT_UNAVAILABLE on /folders/tree & deep upload (zero DB rows / blobs)
    async def _fail_audit_commit(self: AuditService, *args: Any, **kwargs: Any) -> Any:
        raise AuditUnavailableError("Injected audit commit fault")

    async def _fail_audit_tx(self: AuditService, *args: Any, **kwargs: Any) -> Any:
        raise AuditUnavailableError("Injected audit tx fault")

    blobs_before = _count_files(temp_storage_root)
    async with runtime_db_manager.session() as sess:
        docs_before = int((await sess.execute(select(func.count(DocumentORM.id)))).scalar_one())

    monkeypatch.setattr(AuditService, "record_and_commit", _fail_audit_commit)
    monkeypatch.setattr(AuditService, "record_in_transaction", _fail_audit_tx)

    tree_503 = await api_client.get("/api/v1/folders/tree", headers=sa_headers)
    assert tree_503.status_code == 503
    assert tree_503.json()["code"] == "AUDIT_UNAVAILABLE"
    assert "items" not in tree_503.json()

    upload_503 = await _upload_pdf(
        api_client,
        folder_id=leaf["id"],
        headers=sa_headers,
        doc_number="S10-ROLLBACK-503",
    )
    assert upload_503.status_code == 503
    assert upload_503.json()["code"] == "AUDIT_UNAVAILABLE"

    monkeypatch.undo()

    assert _count_files(temp_storage_root) == blobs_before
    async with runtime_db_manager.session() as sess:
        docs_after = int((await sess.execute(select(func.count(DocumentORM.id)))).scalar_one())
    assert docs_after == docs_before


def test_slice10_hidden_user_tree_route_preserves_locked_30_paths_37_operations_openapi() -> None:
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
    assert "/api/v1/folders/tree" not in app_schema["paths"]
