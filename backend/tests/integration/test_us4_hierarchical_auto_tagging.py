"""Unit, contract, and live PostgreSQL 16 integration tests for US4 (T053).

Covers Feature 001 User Story 4 (`FR-026`–`FR-028`, Q4, F1):
- OpenAPI 3.1 contract parity for `PATCH /api/v1/admin/documents/{document_id}/move` and zero
  manual tag mutation endpoints across the entire API.
- 100% deterministic, zero-AI ancestor-path System Tag assignment across 4+ folder depths on
  direct folder creation, approved folder requests (using final adjusted `approved_name`), and
  document uploads, with Persian/Arabic normalized `system_tags.label_normalized`.
- Empty tag set `[]` for root folders.
- Strict read-only System Tag lock rejecting non-Super-Admin and manual tag mutation attempts.
- Atomic descendant re-tagging on Super Admin folder rename and subtree move (including moving a
  subtree to root and fail-closed `503 AUDIT_UNAVAILABLE` rollback atomicity).
- Super Admin single-document move (`PATCH /api/v1/admin/documents/{document_id}/move`) updating
  `documents.folder_id`, recalculating `document_system_tags`, denying non-Super-Admin with `403`
  + `AUTHZ_DENIED`, recording both `DOCUMENT_MOVE` and `FOLDER_RETAG` with consistent
  `scope_folder_id`, and rolling back cleanly on fail-closed audit failure.
"""

from __future__ import annotations

from collections.abc import Callable
from pathlib import Path
from typing import Any
from uuid import UUID, uuid4

import httpx
import pytest
import yaml
from app.application.audit_service import AuditService, AuditUnavailableError
from app.domain.normalization import normalize_fa
from app.infrastructure.db.orm_models import AuditLogORM, SystemTagORM
from app.infrastructure.db.session import DatabaseSessionManager
from app.main import create_app
from sqlalchemy import select

_OPENAPI_PATH = (
    Path(__file__).resolve().parents[3]
    / "specs"
    / "001-core-archival-vault"
    / "contracts"
    / "openapi.yaml"
)

_PDF_SAMPLE = b"%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n%%EOF\n"


async def _upload_pdf(
    client: httpx.AsyncClient,
    *,
    folder_id: str,
    headers: dict[str, str],
    doc_number: str,
    extra_data: dict[str, str] | None = None,
) -> httpx.Response:
    data: dict[str, str] = {
        "document_number": doc_number,
        "document_date": "1403/06/15",
        "document_date_calendar": "jalali",
        "document_source": "واحد آرشیو",
        "classification_level": "INTERNAL",
        "description": "سند آزمایشی تگ‌گذاری خودکار",
    }
    if extra_data:
        data.update(extra_data)
    return await client.post(
        f"/api/v1/folders/{folder_id}/documents",
        headers=headers,
        files={"file": (f"{doc_number}.pdf", _PDF_SAMPLE, "application/pdf")},
        data=data,
    )


def test_us4_openapi_contract_document_move_and_zero_manual_tag_routes() -> None:
    """Verify Document Move OpenAPI 3.1 parity and zero manual tag routes (FR-027, F1)."""
    spec = yaml.safe_load(_OPENAPI_PATH.read_text(encoding="utf-8"))
    app_schema = create_app().openapi()

    rel_path = "/admin/documents/{document_id}/move"
    full_path = f"/api/v1{rel_path}"

    assert rel_path in spec["paths"]
    assert "patch" in spec["paths"][rel_path]
    assert full_path in app_schema["paths"]
    assert "patch" in app_schema["paths"][full_path]

    # Verify zero manual tag create/update/delete routes exist anywhere in the API (FR-027, Q4).
    for path_key in app_schema["paths"]:
        lowered = path_key.lower()
        assert "/tags" not in lowered, f"Unexpected manual tag endpoint: {path_key}"
        assert "system-tag" not in lowered, f"Unexpected system-tag endpoint: {path_key}"
        assert "system_tag" not in lowered, f"Unexpected system_tag endpoint: {path_key}"


@pytest.mark.asyncio
async def test_us4_deterministic_ancestor_tagging_depth4_approved_requests_and_persian_norm(
    api_client: httpx.AsyncClient,
    seeded_super_admin_subject: str,
    auth_headers: Callable[..., dict[str, str]],
    runtime_db_manager: DatabaseSessionManager,
) -> None:
    """Verify exact root-first ancestor tags across depth 4+ and approved folder requests."""
    sa_headers = auth_headers(seeded_super_admin_subject)

    # Create a Group Admin + group so level-4 folder is created via approved request workflow.
    ga_user = (
        await api_client.post(
            "/api/v1/admin/users",
            headers=sa_headers,
            json={
                "external_subject": "oidc-us4-ga",
                "username": "us4_ga",
                "display_name": "مدیر گروه برچسب",
                "is_super_admin": False,
            },
        )
    ).json()
    group = (
        await api_client.post(
            "/api/v1/admin/groups",
            headers=sa_headers,
            json={"name": "گروه فنی", "group_admin_user_id": ga_user["id"]},
        )
    ).json()
    ga_headers = auth_headers("oidc-us4-ga")

    # Build 3 levels via direct Super Admin creation.
    fold_a = (
        await api_client.post(
            "/api/v1/admin/folders",
            headers=sa_headers,
            json={"name": "Fold A"},
        )
    ).json()
    assert fold_a["system_tags"] == []

    fold_b = (
        await api_client.post(
            "/api/v1/admin/folders",
            headers=sa_headers,
            json={"name": "Fold B", "parent_id": fold_a["id"]},
        )
    ).json()
    assert fold_b["system_tags"] == ["Fold A"]

    fold_c = (
        await api_client.post(
            "/api/v1/admin/folders",
            headers=sa_headers,
            json={"name": "Fold C", "parent_id": fold_b["id"]},
        )
    ).json()
    assert fold_c["system_tags"] == ["Fold A", "Fold B"]

    # Grant group WRITE on Fold A (propagates down to Fold B & Fold C).
    perm_resp = await api_client.put(
        f"/api/v1/admin/folders/{fold_a['id']}/permissions/{group['id']}",
        headers=sa_headers,
        json={"permission_level": "WRITE"},
    )
    assert perm_resp.status_code == 200

    # Level 4 created via Group Admin request, approved by Super Admin with adjusted Arabic/Persian
    # name ("بایگاني كلي" -> normalized "بایگانی کلی").
    req_resp = await api_client.post(
        "/api/v1/folder-requests",
        headers=ga_headers,
        json={
            "group_id": group["id"],
            "parent_folder_id": fold_c["id"],
            "proposed_name": "پیشنهاد اولیه",
        },
    )
    assert req_resp.status_code == 201
    req_id = req_resp.json()["id"]

    adjusted_level4_name = "بایگاني كلي"
    approve_resp = await api_client.post(
        f"/api/v1/admin/folder-requests/{req_id}/approve",
        headers=sa_headers,
        json={"approved_name": adjusted_level4_name, "decision_reason": "تأیید ساختار سطح ۴"},
    )
    assert approve_resp.status_code == 200
    fold_d_id = approve_resp.json()["created_folder_id"]

    # Verify Fold D carries exact 3-ancestor tags via GET /folders/{id} and GET /folders listing.
    fold_d = (await api_client.get(f"/api/v1/folders/{fold_d_id}", headers=ga_headers)).json()
    assert fold_d["name"] == adjusted_level4_name
    assert fold_d["system_tags"] == ["Fold A", "Fold B", "Fold C"]

    list_under_c = (
        await api_client.get(
            "/api/v1/folders",
            headers=ga_headers,
            params={"parent_id": fold_c["id"]},
        )
    ).json()
    assert len(list_under_c["items"]) == 1
    assert list_under_c["items"][0]["id"] == fold_d_id
    assert list_under_c["items"][0]["system_tags"] == ["Fold A", "Fold B", "Fold C"]

    # Level 5 under approved Fold D to verify approved_name propagates into descendants.
    fold_e = (
        await api_client.post(
            "/api/v1/admin/folders",
            headers=sa_headers,
            json={"name": "Fold E", "parent_id": fold_d_id},
        )
    ).json()
    assert fold_e["system_tags"] == ["Fold A", "Fold B", "Fold C", adjusted_level4_name]

    # Verify Persian/Arabic normalization stored in system_tags.label_normalized.
    async with runtime_db_manager.session() as session:
        tag_row = (
            await session.execute(
                select(SystemTagORM).where(SystemTagORM.source_folder_id == UUID(fold_d_id))
            )
        ).scalar_one()
        assert tag_row.label == adjusted_level4_name
        assert tag_row.label_normalized == normalize_fa(adjusted_level4_name)
        assert tag_row.label_normalized == "بایگانی کلی"

    # Upload documents at each level and verify deterministic root-first ancestor tags.
    doc_a = (
        await _upload_pdf(api_client, folder_id=fold_a["id"], headers=ga_headers, doc_number="A-1")
    ).json()
    doc_b = (
        await _upload_pdf(api_client, folder_id=fold_b["id"], headers=ga_headers, doc_number="B-1")
    ).json()
    doc_c = (
        await _upload_pdf(api_client, folder_id=fold_c["id"], headers=ga_headers, doc_number="C-1")
    ).json()
    doc_d = (
        await _upload_pdf(api_client, folder_id=fold_d_id, headers=ga_headers, doc_number="D-1")
    ).json()
    doc_e = (
        await _upload_pdf(api_client, folder_id=fold_e["id"], headers=ga_headers, doc_number="E-1")
    ).json()

    assert doc_a["system_tags"] == ["Fold A"]
    assert doc_b["system_tags"] == ["Fold A", "Fold B"]
    assert doc_c["system_tags"] == ["Fold A", "Fold B", "Fold C"]
    assert doc_d["system_tags"] == ["Fold A", "Fold B", "Fold C", adjusted_level4_name]
    assert doc_e["system_tags"] == ["Fold A", "Fold B", "Fold C", adjusted_level4_name, "Fold E"]

    # Verify GET /api/v1/documents/{id} returns identical locked tags.
    fetched_e = (
        await api_client.get(f"/api/v1/documents/{doc_e['id']}", headers=ga_headers)
    ).json()
    assert fetched_e["system_tags"] == [
        "Fold A",
        "Fold B",
        "Fold C",
        adjusted_level4_name,
        "Fold E",
    ]


@pytest.mark.asyncio
async def test_us4_system_tags_strictly_read_only_for_all_non_super_admins(
    api_client: httpx.AsyncClient,
    seeded_super_admin_subject: str,
    auth_headers: Callable[..., dict[str, str]],
) -> None:
    """Verify System Tags are strictly read-only and manual tag payloads are rejected/ignored."""
    sa_headers = auth_headers(seeded_super_admin_subject)

    writer = (
        await api_client.post(
            "/api/v1/admin/users",
            headers=sa_headers,
            json={
                "external_subject": "oidc-us4-writer",
                "username": "us4_writer",
                "display_name": "کاربر نویسنده",
                "is_super_admin": False,
            },
        )
    ).json()
    ga = (
        await api_client.post(
            "/api/v1/admin/users",
            headers=sa_headers,
            json={
                "external_subject": "oidc-us4-ga-ro",
                "username": "us4_ga_ro",
                "display_name": "مدیر گروه قفل",
                "is_super_admin": False,
            },
        )
    ).json()
    group = (
        await api_client.post(
            "/api/v1/admin/groups",
            headers=sa_headers,
            json={"name": "گروه اسناد", "group_admin_user_id": ga["id"]},
        )
    ).json()
    await api_client.post(
        f"/api/v1/admin/groups/{group['id']}/members",
        headers=sa_headers,
        json={"user_id": writer["id"]},
    )

    fold_a = (
        await api_client.post("/api/v1/admin/folders", headers=sa_headers, json={"name": "مالی"})
    ).json()
    fold_b = (
        await api_client.post(
            "/api/v1/admin/folders",
            headers=sa_headers,
            json={"name": "اسناد ۱۴۰۳", "parent_id": fold_a["id"]},
        )
    ).json()
    await api_client.put(
        f"/api/v1/admin/folders/{fold_a['id']}/permissions/{group['id']}",
        headers=sa_headers,
        json={"permission_level": "WRITE"},
    )

    writer_headers = auth_headers("oidc-us4-writer")
    ga_headers = auth_headers("oidc-us4-ga-ro")

    # 1. Hostile extra multipart tag fields on upload are completely ignored server-side.
    up_resp = await _upload_pdf(
        api_client,
        folder_id=fold_b["id"],
        headers=writer_headers,
        doc_number="LOCK-01",
        extra_data={"system_tags": "FakeTag", "tags": "ManualTag"},
    )
    assert up_resp.status_code == 201
    doc = up_resp.json()
    assert doc["system_tags"] == ["مالی", "اسناد ۱۴۰۳"]

    # 2. Regular user attempting to mutate system_tags or tags in metadata PATCH -> 422 rejected.
    bad_meta_1 = await api_client.patch(
        f"/api/v1/documents/{doc['id']}/metadata",
        headers=writer_headers,
        json={"description": "تغییر", "system_tags": ["تگ جعلی"]},
    )
    assert bad_meta_1.status_code == 422

    bad_meta_2 = await api_client.patch(
        f"/api/v1/documents/{doc['id']}/metadata",
        headers=writer_headers,
        json={"tags": []},
    )
    assert bad_meta_2.status_code == 422

    # 3. Group Admin attempting to mutate system_tags via metadata PATCH -> 422 (schema) or 403.
    ga_bad_meta = await api_client.patch(
        f"/api/v1/documents/{doc['id']}/metadata",
        headers=ga_headers,
        json={"system_tags": ["تغییر غیرمجاز"]},
    )
    assert ga_bad_meta.status_code == 422

    # 4. Legitimate metadata update by original uploader preserves system_tags intact.
    ok_meta = await api_client.patch(
        f"/api/v1/documents/{doc['id']}/metadata",
        headers=writer_headers,
        json={"description": "توضیح جدید معتبر"},
    )
    assert ok_meta.status_code == 200
    assert ok_meta.json()["description"] == "توضیح جدید معتبر"
    assert ok_meta.json()["system_tags"] == ["مالی", "اسناد ۱۴۰۳"]

    # 5. Manual system_tags rejected on folder creation/update schemas as well.
    bad_folder_create = await api_client.post(
        "/api/v1/admin/folders",
        headers=sa_headers,
        json={"name": "تست", "system_tags": ["Fake"]},
    )
    assert bad_folder_create.status_code == 422

    bad_folder_update = await api_client.patch(
        f"/api/v1/admin/folders/{fold_b['id']}",
        headers=sa_headers,
        json={"name": "اسناد ۱۴۰۳", "system_tags": []},
    )
    assert bad_folder_update.status_code == 422


@pytest.mark.asyncio
async def test_us4_atomic_folder_rename_and_subtree_move_retagging_with_rollback(
    api_client: httpx.AsyncClient,
    seeded_super_admin_subject: str,
    auth_headers: Callable[..., dict[str, str]],
    runtime_db_manager: DatabaseSessionManager,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verify atomic descendant re-tagging on rename, subtree move, and fail-closed rollback."""
    sa_headers = auth_headers(seeded_super_admin_subject)

    # Build 4-level tree: Fold A -> Fold B -> Fold C -> Fold D, plus alternative root Fold X.
    fold_a = (
        await api_client.post("/api/v1/admin/folders", headers=sa_headers, json={"name": "Fold A"})
    ).json()
    fold_b = (
        await api_client.post(
            "/api/v1/admin/folders",
            headers=sa_headers,
            json={"name": "Fold B", "parent_id": fold_a["id"]},
        )
    ).json()
    fold_c = (
        await api_client.post(
            "/api/v1/admin/folders",
            headers=sa_headers,
            json={"name": "Fold C", "parent_id": fold_b["id"]},
        )
    ).json()
    fold_d = (
        await api_client.post(
            "/api/v1/admin/folders",
            headers=sa_headers,
            json={"name": "Fold D", "parent_id": fold_c["id"]},
        )
    ).json()
    fold_x = (
        await api_client.post("/api/v1/admin/folders", headers=sa_headers, json={"name": "Fold X"})
    ).json()

    doc_a = (
        await _upload_pdf(api_client, folder_id=fold_a["id"], headers=sa_headers, doc_number="RA-1")
    ).json()
    doc_b = (
        await _upload_pdf(api_client, folder_id=fold_b["id"], headers=sa_headers, doc_number="RB-1")
    ).json()
    doc_c = (
        await _upload_pdf(api_client, folder_id=fold_c["id"], headers=sa_headers, doc_number="RC-1")
    ).json()
    doc_d = (
        await _upload_pdf(api_client, folder_id=fold_d["id"], headers=sa_headers, doc_number="RD-1")
    ).json()

    # 1. Super Admin renames Fold A -> Fold A Renamed: all descendants & documents re-tagged.
    rename_resp = await api_client.patch(
        f"/api/v1/admin/folders/{fold_a['id']}",
        headers=sa_headers,
        json={"name": "Fold A Renamed"},
    )
    assert rename_resp.status_code == 200
    assert rename_resp.json()["system_tags"] == []

    assert (
        await api_client.get(f"/api/v1/folders/{fold_b['id']}", headers=sa_headers)
    ).json()["system_tags"] == ["Fold A Renamed"]
    assert (
        await api_client.get(f"/api/v1/folders/{fold_c['id']}", headers=sa_headers)
    ).json()["system_tags"] == ["Fold A Renamed", "Fold B"]
    assert (
        await api_client.get(f"/api/v1/folders/{fold_d['id']}", headers=sa_headers)
    ).json()["system_tags"] == ["Fold A Renamed", "Fold B", "Fold C"]

    assert (
        await api_client.get(f"/api/v1/documents/{doc_a['id']}", headers=sa_headers)
    ).json()["system_tags"] == ["Fold A Renamed"]
    assert (
        await api_client.get(f"/api/v1/documents/{doc_b['id']}", headers=sa_headers)
    ).json()["system_tags"] == ["Fold A Renamed", "Fold B"]
    assert (
        await api_client.get(f"/api/v1/documents/{doc_c['id']}", headers=sa_headers)
    ).json()["system_tags"] == ["Fold A Renamed", "Fold B", "Fold C"]
    assert (
        await api_client.get(f"/api/v1/documents/{doc_d['id']}", headers=sa_headers)
    ).json()["system_tags"] == ["Fold A Renamed", "Fold B", "Fold C", "Fold D"]

    # Verify FOLDER_RETAG audit entry recorded for rename (3 descendant folders + 4 docs = 7).
    async with runtime_db_manager.session() as session:
        rename_retags = (
            await session.execute(
                select(AuditLogORM).where(
                    AuditLogORM.action_type == "FOLDER_RETAG",
                    AuditLogORM.target_id == UUID(fold_a["id"]),
                )
            )
        ).scalars().all()
        assert len(rename_retags) == 1
        assert rename_retags[0].safe_details["old_name"] == "Fold A"
        assert rename_retags[0].safe_details["new_name"] == "Fold A Renamed"
        assert rename_retags[0].safe_details["retagged_count"] == 7

    # 2. Super Admin moves subtree Fold B (Fold B -> Fold C -> Fold D) under Fold X.
    move_resp = await api_client.patch(
        f"/api/v1/admin/folders/{fold_b['id']}",
        headers=sa_headers,
        json={"parent_id": fold_x["id"]},
    )
    assert move_resp.status_code == 200
    assert move_resp.json()["system_tags"] == ["Fold X"]

    assert (
        await api_client.get(f"/api/v1/folders/{fold_c['id']}", headers=sa_headers)
    ).json()["system_tags"] == ["Fold X", "Fold B"]
    assert (
        await api_client.get(f"/api/v1/folders/{fold_d['id']}", headers=sa_headers)
    ).json()["system_tags"] == ["Fold X", "Fold B", "Fold C"]

    # Documents inside moved subtree receive new ancestor chain; doc_a stays unaffected.
    assert (
        await api_client.get(f"/api/v1/documents/{doc_a['id']}", headers=sa_headers)
    ).json()["system_tags"] == ["Fold A Renamed"]
    assert (
        await api_client.get(f"/api/v1/documents/{doc_b['id']}", headers=sa_headers)
    ).json()["system_tags"] == ["Fold X", "Fold B"]
    assert (
        await api_client.get(f"/api/v1/documents/{doc_c['id']}", headers=sa_headers)
    ).json()["system_tags"] == ["Fold X", "Fold B", "Fold C"]
    assert (
        await api_client.get(f"/api/v1/documents/{doc_d['id']}", headers=sa_headers)
    ).json()["system_tags"] == ["Fold X", "Fold B", "Fold C", "Fold D"]

    async with runtime_db_manager.session() as session:
        move_retags = (
            await session.execute(
                select(AuditLogORM).where(
                    AuditLogORM.action_type == "FOLDER_RETAG",
                    AuditLogORM.target_id == UUID(fold_b["id"]),
                )
            )
        ).scalars().all()
        assert len(move_retags) == 1
        # Subtree folders (B, C, D) = 3 + documents (doc_b, doc_c, doc_d) = 3 -> 6
        assert move_retags[0].safe_details["retagged_count"] == 6
        assert move_retags[0].safe_details["source_folder_id"] == fold_a["id"]
        assert move_retags[0].safe_details["target_folder_id"] == fold_x["id"]

    # 3. Rollback atomicity check: inject fail-closed audit failure on folder move + rename.
    original_record_in_tx = AuditService.record_in_transaction

    async def _fail_on_retag(self: AuditService, *args: Any, **kwargs: Any) -> Any:
        if kwargs.get("action_type") == "FOLDER_RETAG":
            raise AuditUnavailableError("Injected audit failure during FOLDER_RETAG")
        return await original_record_in_tx(self, *args, **kwargs)

    monkeypatch.setattr(AuditService, "record_in_transaction", _fail_on_retag)
    failed_move = await api_client.patch(
        f"/api/v1/admin/folders/{fold_b['id']}",
        headers=sa_headers,
        json={"name": "Fold B Broken", "parent_id": None},
    )
    assert failed_move.status_code == 503
    assert failed_move.json()["code"] == "AUDIT_UNAVAILABLE"

    monkeypatch.undo()

    # Confirm complete transaction rollback: name, parent, and all descendant tags untouched.
    fb_after = (
        await api_client.get(f"/api/v1/folders/{fold_b['id']}", headers=sa_headers)
    ).json()
    assert fb_after["name"] == "Fold B"
    assert fb_after["parent_id"] == fold_x["id"]
    assert fb_after["system_tags"] == ["Fold X"]

    doc_d_after = (
        await api_client.get(f"/api/v1/documents/{doc_d['id']}", headers=sa_headers)
    ).json()
    assert doc_d_after["system_tags"] == ["Fold X", "Fold B", "Fold C", "Fold D"]

    # 4. Promote Fold B to root (`parent_id: null`) and verify root gets `[]` and children update.
    to_root = await api_client.patch(
        f"/api/v1/admin/folders/{fold_b['id']}",
        headers=sa_headers,
        json={"parent_id": None},
    )
    assert to_root.status_code == 200
    assert to_root.json()["parent_id"] is None
    assert to_root.json()["system_tags"] == []
    assert (
        await api_client.get(f"/api/v1/folders/{fold_c['id']}", headers=sa_headers)
    ).json()["system_tags"] == ["Fold B"]
    assert (
        await api_client.get(f"/api/v1/documents/{doc_d['id']}", headers=sa_headers)
    ).json()["system_tags"] == ["Fold B", "Fold C", "Fold D"]


@pytest.mark.asyncio
async def test_us4_super_admin_single_document_move_and_retagging(
    api_client: httpx.AsyncClient,
    seeded_super_admin_subject: str,
    auth_headers: Callable[..., dict[str, str]],
    runtime_db_manager: DatabaseSessionManager,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verify PATCH /api/v1/admin/documents/{id}/move (FR-028, F1) authz, retag, audit, rollback."""
    sa_headers = auth_headers(seeded_super_admin_subject)

    # Set up regular user & Group Admin with WRITE access on source and target trees.
    regular = (
        await api_client.post(
            "/api/v1/admin/users",
            headers=sa_headers,
            json={
                "external_subject": "oidc-us4-docmove-user",
                "username": "us4_docmove_user",
                "display_name": "کاربر عادی",
                "is_super_admin": False,
            },
        )
    ).json()
    ga = (
        await api_client.post(
            "/api/v1/admin/users",
            headers=sa_headers,
            json={
                "external_subject": "oidc-us4-docmove-ga",
                "username": "us4_docmove_ga",
                "display_name": "مدیر گروه",
                "is_super_admin": False,
            },
        )
    ).json()
    group = (
        await api_client.post(
            "/api/v1/admin/groups",
            headers=sa_headers,
            json={"name": "گروه انتقال", "group_admin_user_id": ga["id"]},
        )
    ).json()
    await api_client.post(
        f"/api/v1/admin/groups/{group['id']}/members",
        headers=sa_headers,
        json={"user_id": regular["id"]},
    )

    fold_a = (
        await api_client.post("/api/v1/admin/folders", headers=sa_headers, json={"name": "بخش الف"})
    ).json()
    fold_b = (
        await api_client.post(
            "/api/v1/admin/folders",
            headers=sa_headers,
            json={"name": "زیربخش ب", "parent_id": fold_a["id"]},
        )
    ).json()
    fold_x = (
        await api_client.post("/api/v1/admin/folders", headers=sa_headers, json={"name": "بخش دوم"})
    ).json()
    fold_y = (
        await api_client.post(
            "/api/v1/admin/folders",
            headers=sa_headers,
            json={"name": "مقصد نهایی", "parent_id": fold_x["id"]},
        )
    ).json()

    await api_client.put(
        f"/api/v1/admin/folders/{fold_a['id']}/permissions/{group['id']}",
        headers=sa_headers,
        json={"permission_level": "WRITE"},
    )
    await api_client.put(
        f"/api/v1/admin/folders/{fold_x['id']}/permissions/{group['id']}",
        headers=sa_headers,
        json={"permission_level": "WRITE"},
    )

    user_headers = auth_headers("oidc-us4-docmove-user")
    ga_headers = auth_headers("oidc-us4-docmove-ga")

    doc = (
        await _upload_pdf(api_client, folder_id=fold_b["id"], headers=user_headers, doc_number="M1")
    ).json()
    assert doc["folder_id"] == fold_b["id"]
    assert doc["system_tags"] == ["بخش الف", "زیربخش ب"]

    # 1. Non-Super-Admin (both regular user and Group Admin) denied with 403 + AUTHZ_DENIED audit.
    for denied_headers in (user_headers, ga_headers):
        denied_resp = await api_client.patch(
            f"/api/v1/admin/documents/{doc['id']}/move",
            headers=denied_headers,
            json={"target_folder_id": fold_y["id"]},
        )
        assert denied_resp.status_code == 403

    async with runtime_db_manager.session() as session:
        denials = (
            await session.execute(
                select(AuditLogORM).where(
                    AuditLogORM.action_type == "AUTHZ_DENIED",
                    AuditLogORM.target_id == UUID(doc["id"]),
                )
            )
        ).scalars().all()
        assert len(denials) == 2
        assert all(d.safe_details.get("denied_action") == "ADMIN_DOCUMENT_MOVE" for d in denials)

    # 2. Validation & 404 checks for Super Admin.
    assert (
        await api_client.patch(
            f"/api/v1/admin/documents/{doc['id']}/move",
            headers=sa_headers,
            json={"target_folder_id": fold_y["id"], "system_tags": ["Fake"]},
        )
    ).status_code == 422

    assert (
        await api_client.patch(
            f"/api/v1/admin/documents/{uuid4()}/move",
            headers=sa_headers,
            json={"target_folder_id": fold_y["id"]},
        )
    ).status_code == 404

    assert (
        await api_client.patch(
            f"/api/v1/admin/documents/{doc['id']}/move",
            headers=sa_headers,
            json={"target_folder_id": str(uuid4())},
        )
    ).status_code == 404

    # 3. Super Admin moves document to fold_y -> 200 OK with updated folder_id & system_tags.
    moved_resp = await api_client.patch(
        f"/api/v1/admin/documents/{doc['id']}/move",
        headers=sa_headers,
        json={"target_folder_id": fold_y["id"]},
    )
    assert moved_resp.status_code == 200
    moved = moved_resp.json()
    assert moved["id"] == doc["id"]
    assert moved["folder_id"] == fold_y["id"]
    assert moved["system_tags"] == ["بخش دوم", "مقصد نهایی"]
    assert moved["effective_permission"] == "ADMIN"

    # Verify via GET /documents/{id} as both Super Admin and regular user.
    fetched = (await api_client.get(f"/api/v1/documents/{doc['id']}", headers=user_headers)).json()
    assert fetched["folder_id"] == fold_y["id"]
    assert fetched["system_tags"] == ["بخش دوم", "مقصد نهایی"]

    # Verify both DOCUMENT_MOVE and FOLDER_RETAG recorded with consistent scope_folder_id.
    async with runtime_db_manager.session() as session:
        move_logs = (
            await session.execute(
                select(AuditLogORM).where(
                    AuditLogORM.action_type == "DOCUMENT_MOVE",
                    AuditLogORM.target_id == UUID(doc["id"]),
                )
            )
        ).scalars().all()
        assert len(move_logs) == 1
        assert move_logs[0].scope_folder_id == UUID(fold_y["id"])
        assert move_logs[0].safe_details["source_folder_id"] == fold_b["id"]
        assert move_logs[0].safe_details["target_folder_id"] == fold_y["id"]

        retag_logs = (
            await session.execute(
                select(AuditLogORM).where(
                    AuditLogORM.action_type == "FOLDER_RETAG",
                    AuditLogORM.target_id == UUID(doc["id"]),
                )
            )
        ).scalars().all()
        assert len(retag_logs) == 1
        assert retag_logs[0].scope_folder_id == UUID(fold_y["id"])
        assert retag_logs[0].safe_details["retagged_count"] == 1

    # 4. Fail-closed audit failure rolls back both documents.folder_id and document_system_tags.
    original_record_in_tx = AuditService.record_in_transaction

    async def _fail_doc_retag(self: AuditService, *args: Any, **kwargs: Any) -> Any:
        if kwargs.get("action_type") == "FOLDER_RETAG":
            raise AuditUnavailableError("Injected audit failure during document move retag")
        return await original_record_in_tx(self, *args, **kwargs)

    monkeypatch.setattr(AuditService, "record_in_transaction", _fail_doc_retag)
    failed_doc_move = await api_client.patch(
        f"/api/v1/admin/documents/{doc['id']}/move",
        headers=sa_headers,
        json={"target_folder_id": fold_a["id"]},
    )
    assert failed_doc_move.status_code == 503
    assert failed_doc_move.json()["code"] == "AUDIT_UNAVAILABLE"

    monkeypatch.undo()

    still_in_y = (
        await api_client.get(f"/api/v1/documents/{doc['id']}", headers=sa_headers)
    ).json()
    assert still_in_y["folder_id"] == fold_y["id"]
    assert still_in_y["system_tags"] == ["بخش دوم", "مقصد نهایی"]
