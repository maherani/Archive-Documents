"""Integration tests for US6 global Audit Log, Group Admin scoped isolation & E2E (T067, T072).

Covers:
- Super Admin global `GET /api/v1/admin/audit-logs` filtering, deterministic pagination,
  self-auditing (`AUDIT_LOG_INSPECT`), inverted date-range `422`, and `403` + `AUTHZ_DENIED`
  for non-Super-Admin callers.
- Group Admin `GET /api/v1/group-admin/groups/{group_id}/activity` & `/documents` strict
  single-group folder-scoped isolation (proving ZERO cross-group leakage of a shared member's
  activity or documents inside Group B when Group Admin A queries Group A) + uniform `404` on
  other groups or non-Group-Admin callers (`FR-006`, Q1).
- Full standalone offline `quickstart.md` E2E walkthrough across all 7 scenarios including the
  lightweight `< 5.0s` upload + integrity-verified download latency check (`SC-009`, F6).
"""

from __future__ import annotations

import asyncio
import hashlib
import time
from collections.abc import Callable
from pathlib import Path
from uuid import UUID

import httpx
import pytest
from app.infrastructure.db.orm_models import AuditLogORM, DocumentVersionORM
from app.infrastructure.db.session import DatabaseSessionManager
from sqlalchemy import select

_PDF_HEADER = b"%PDF-1.7\n1 0 obj\n<< /Type /Catalog /US6 true >>\nendobj\n"
_PDF_TRAILER = b"\n%%EOF\n"
_SMALL_PDF = _PDF_HEADER + b"% sample archive payload\n" + _PDF_TRAILER


async def _upload_pdf(
    client: httpx.AsyncClient,
    *,
    folder_id: str,
    headers: dict[str, str],
    doc_number: str,
    payload: bytes = _SMALL_PDF,
    classification: str = "INTERNAL",
    doc_date: str = "1403/06/15",
) -> httpx.Response:
    return await client.post(
        f"/api/v1/folders/{folder_id}/documents",
        headers=headers,
        files={"file": (f"{doc_number}.pdf", payload, "application/pdf")},
        data={
            "document_number": doc_number,
            "document_date": doc_date,
            "document_date_calendar": "jalali",
            "document_source": "واحد آرشیو مرکزی",
            "classification_level": classification,
            "description": f"سند آزمایشی {doc_number}",
        },
    )


@pytest.mark.asyncio
async def test_us6_super_admin_global_audit_filtering_self_audit_and_authz(
    api_client: httpx.AsyncClient,
    seeded_super_admin_subject: str,
    auth_headers: Callable[..., dict[str, str]],
    runtime_db_manager: DatabaseSessionManager,
) -> None:
    """Verify Super Admin global Audit Log filtering, self-audit, and 403 for non-Super-Admins."""
    sa_headers = auth_headers(seeded_super_admin_subject, access_path="PROGRAMMATIC_API")

    regular = (
        await api_client.post(
            "/api/v1/admin/users",
            headers=sa_headers,
            json={
                "external_subject": "oidc-us6-reg",
                "username": "us6_reg",
                "display_name": "کاربر عادی ممیزی",
                "is_super_admin": False,
            },
        )
    ).json()
    ga = (
        await api_client.post(
            "/api/v1/admin/users",
            headers=sa_headers,
            json={
                "external_subject": "oidc-us6-ga",
                "username": "us6_ga",
                "display_name": "مدیر گروه ممیزی",
                "is_super_admin": False,
            },
        )
    ).json()
    await api_client.post(
        "/api/v1/admin/groups",
        headers=sa_headers,
        json={"name": "گروه ممیزی", "group_admin_user_id": ga["id"]},
    )

    # Regular user & Group Admin denied with 403 FORBIDDEN (+ AUTHZ_DENIED audit record).
    for denied_sub in ("oidc-us6-reg", "oidc-us6-ga"):
        resp = await api_client.get("/api/v1/admin/audit-logs", headers=auth_headers(denied_sub))
        assert resp.status_code == 403

    # Inverted date range rejected with 422.
    bad_range = await api_client.get(
        "/api/v1/admin/audit-logs",
        headers=sa_headers,
        params={
            "date_from": "2026-12-31T00:00:00Z",
            "date_to": "2025-01-01T00:00:00Z",
        },
    )
    assert bad_range.status_code == 422

    # Filter by action_type=AUTHZ_DENIED & outcome=DENIED.
    denied_query = await api_client.get(
        "/api/v1/admin/audit-logs",
        headers=sa_headers,
        params={"action_type": "AUTHZ_DENIED", "outcome": "DENIED", "page": 1, "page_size": 10},
    )
    assert denied_query.status_code == 200
    denied_body = denied_query.json()
    assert denied_body["pagination"]["total_items"] >= 2
    assert {item["actor_user_id"] for item in denied_body["items"]} >= {regular["id"], ga["id"]}

    # Filter by access_path=PROGRAMMATIC_API & action_type=USER_CREATE.
    prog_query = await api_client.get(
        "/api/v1/admin/audit-logs",
        headers=sa_headers,
        params={"action_type": "USER_CREATE", "access_path": "PROGRAMMATIC_API"},
    )
    assert prog_query.status_code == 200
    assert prog_query.json()["pagination"]["total_items"] >= 2
    assert all(i["access_path"] == "PROGRAMMATIC_API" for i in prog_query.json()["items"])

    # Verify Jalali calendar filtering is accepted cleanly.
    jalali_query = await api_client.get(
        "/api/v1/admin/audit-logs",
        headers=sa_headers,
        params={
            "date_from": "1400/01/01",
            "date_to": "1410/12/29",
            "date_calendar": "jalali",
        },
    )
    assert jalali_query.status_code == 200
    assert jalali_query.json()["pagination"]["total_items"] >= 1

    # Verify self-auditing AUDIT_LOG_INSPECT entries were persisted in audit_logs.
    async with runtime_db_manager.session() as session:
        inspect_logs = (
            await session.execute(
                select(AuditLogORM).where(AuditLogORM.action_type == "AUDIT_LOG_INSPECT")
            )
        ).scalars().all()
        assert len(inspect_logs) >= 3
        assert all(log.outcome == "SUCCESS" for log in inspect_logs)


@pytest.mark.asyncio
async def test_us6_group_admin_strict_folder_scoped_isolation_zero_cross_group_leakage(
    api_client: httpx.AsyncClient,
    seeded_super_admin_subject: str,
    auth_headers: Callable[..., dict[str, str]],
    runtime_db_manager: DatabaseSessionManager,
) -> None:
    """Prove ZERO cross-group leakage when a shared member acts in both Group A and Group B."""
    sa_headers = auth_headers(seeded_super_admin_subject)

    ga_a = (
        await api_client.post(
            "/api/v1/admin/users",
            headers=sa_headers,
            json={
                "external_subject": "oidc-ga-a",
                "username": "ga_a",
                "display_name": "مدیر گروه الف",
                "is_super_admin": False,
            },
        )
    ).json()
    ga_b = (
        await api_client.post(
            "/api/v1/admin/users",
            headers=sa_headers,
            json={
                "external_subject": "oidc-ga-b",
                "username": "ga_b",
                "display_name": "مدیر گروه ب",
                "is_super_admin": False,
            },
        )
    ).json()
    multi_user = (
        await api_client.post(
            "/api/v1/admin/users",
            headers=sa_headers,
            json={
                "external_subject": "oidc-multi-ab",
                "username": "multi_ab",
                "display_name": "کاربر مشترک دو گروه",
                "is_super_admin": False,
            },
        )
    ).json()

    group_a = (
        await api_client.post(
            "/api/v1/admin/groups",
            headers=sa_headers,
            json={"name": "گروه الف", "group_admin_user_id": ga_a["id"]},
        )
    ).json()
    group_b = (
        await api_client.post(
            "/api/v1/admin/groups",
            headers=sa_headers,
            json={"name": "گروه ب", "group_admin_user_id": ga_b["id"]},
        )
    ).json()

    # Shared member belongs to BOTH Group A and Group B; ga_a is ALSO a regular member of Group B.
    await api_client.post(
        f"/api/v1/admin/groups/{group_a['id']}/members",
        headers=sa_headers,
        json={"user_id": multi_user["id"]},
    )
    await api_client.post(
        f"/api/v1/admin/groups/{group_b['id']}/members",
        headers=sa_headers,
        json={"user_id": multi_user["id"]},
    )
    await api_client.post(
        f"/api/v1/admin/groups/{group_b['id']}/members",
        headers=sa_headers,
        json={"user_id": ga_a["id"]},
    )

    fold_a = (
        await api_client.post(
            "/api/v1/admin/folders",
            headers=sa_headers,
            json={"name": "پوشه الف"},
        )
    ).json()
    fold_a_child = (
        await api_client.post(
            "/api/v1/admin/folders",
            headers=sa_headers,
            json={"name": "زیرپوشه الف", "parent_id": fold_a["id"]},
        )
    ).json()
    fold_b = (
        await api_client.post("/api/v1/admin/folders", headers=sa_headers, json={"name": "پوشه ب"})
    ).json()

    await api_client.put(
        f"/api/v1/admin/folders/{fold_a['id']}/permissions/{group_a['id']}",
        headers=sa_headers,
        json={"permission_level": "WRITE"},
    )
    await api_client.put(
        f"/api/v1/admin/folders/{fold_b['id']}/permissions/{group_b['id']}",
        headers=sa_headers,
        json={"permission_level": "WRITE"},
    )

    multi_headers = auth_headers("oidc-multi-ab")
    ga_a_headers = auth_headers("oidc-ga-a")

    # Shared member uploads & downloads inside Group A's subfolder AND inside Group B's folder.
    doc_in_a = (
        await _upload_pdf(
            api_client,
            folder_id=fold_a_child["id"],
            headers=multi_headers,
            doc_number="DOC-GROUP-A",
        )
    ).json()
    assert (
        await api_client.get(f"/api/v1/documents/{doc_in_a['id']}/download", headers=multi_headers)
    ).status_code == 200

    doc_in_b = (
        await _upload_pdf(
            api_client,
            folder_id=fold_b["id"],
            headers=multi_headers,
            doc_number="DOC-GROUP-B-SECRET",
        )
    ).json()
    assert (
        await api_client.get(f"/api/v1/documents/{doc_in_b['id']}/download", headers=multi_headers)
    ).status_code == 200

    # Group Admin A inspects Group A's activity -> sees Group A events ONLY, ZERO from Group B!
    act_a_resp = await api_client.get(
        f"/api/v1/group-admin/groups/{group_a['id']}/activity",
        headers=ga_a_headers,
        params={"page": 1, "page_size": 50},
    )
    assert act_a_resp.status_code == 200
    act_a_items = act_a_resp.json()["items"]
    allowed_a_folders = {fold_a["id"], fold_a_child["id"]}
    assert len(act_a_items) >= 2
    assert all(item["scope_folder_id"] in allowed_a_folders for item in act_a_items)
    assert all(item["scope_folder_id"] != fold_b["id"] for item in act_a_items)
    assert any(
        item["action_type"] == "DOCUMENT_UPLOAD" and item["target_id"] == doc_in_a["id"]
        for item in act_a_items
    )
    assert not any(item["target_id"] == doc_in_b["id"] for item in act_a_items)

    # Group Admin A inspects Group A's document metadata -> sees ONLY doc_in_a (total_items == 1).
    docs_a_resp = await api_client.get(
        f"/api/v1/group-admin/groups/{group_a['id']}/documents",
        headers=ga_a_headers,
    )
    assert docs_a_resp.status_code == 200
    docs_a_body = docs_a_resp.json()
    assert docs_a_body["pagination"]["total_items"] == 1
    assert [d["id"] for d in docs_a_body["items"]] == [doc_in_a["id"]]
    assert docs_a_body["items"][0]["system_tags"] == ["پوشه الف", "زیرپوشه الف"]

    # Uniform 404 anti-leakage: ga_a querying Group B's /group-admin/* (even as member of Group B!)
    for suffix in ("members", "activity", "documents"):
        cross_resp = await api_client.get(
            f"/api/v1/group-admin/groups/{group_b['id']}/{suffix}",
            headers=ga_a_headers,
        )
        assert cross_resp.status_code == 404

        # Regular member calling Group A's /group-admin/* also receives uniform 404.
        reg_resp = await api_client.get(
            f"/api/v1/group-admin/groups/{group_a['id']}/{suffix}",
            headers=multi_headers,
        )
        assert reg_resp.status_code == 404

    # Verify GROUP_ACTIVITY_INSPECT self-auditing persisted.
    async with runtime_db_manager.session() as session:
        ga_inspects = (
            await session.execute(
                select(AuditLogORM).where(
                    AuditLogORM.action_type == "GROUP_ACTIVITY_INSPECT",
                    AuditLogORM.target_id == UUID(group_a["id"]),
                )
            )
        ).scalars().all()
        assert len(ga_inspects) >= 2


@pytest.mark.asyncio
async def test_us6_standalone_quickstart_e2e_walkthrough_and_latency_budget(
    api_client: httpx.AsyncClient,
    seeded_super_admin_subject: str,
    auth_headers: Callable[..., dict[str, str]],
    runtime_db_manager: DatabaseSessionManager,
    temp_storage_root: Path,
) -> None:
    """Execute complete standalone offline quickstart.md E2E scenarios + < 5s latency check (F6)."""
    sa_headers = auth_headers(seeded_super_admin_subject)

    # Scenario 1: Unauthenticated request -> 401 + AUTH_FAILURE audit record.
    unauth = await api_client.get("/api/v1/documents")
    assert unauth.status_code == 401

    # Scenario 2: Create Group A, Group B, Group Admin A, reader A, writer B.
    ga_a = (
        await api_client.post(
            "/api/v1/admin/users",
            headers=sa_headers,
            json={
                "external_subject": "oidc-e2e-ga-a",
                "username": "e2e_ga_a",
                "display_name": "مدیر گروه الف",
                "is_super_admin": False,
            },
        )
    ).json()
    reader_a = (
        await api_client.post(
            "/api/v1/admin/users",
            headers=sa_headers,
            json={
                "external_subject": "oidc-e2e-reader-a",
                "username": "e2e_reader_a",
                "display_name": "خواننده الف",
                "is_super_admin": False,
            },
        )
    ).json()
    writer_b = (
        await api_client.post(
            "/api/v1/admin/users",
            headers=sa_headers,
            json={
                "external_subject": "oidc-e2e-writer-b",
                "username": "e2e_writer_b",
                "display_name": "نویسنده ب",
                "is_super_admin": False,
            },
        )
    ).json()
    group_a = (
        await api_client.post(
            "/api/v1/admin/groups",
            headers=sa_headers,
            json={"name": "گروه الف E2E", "group_admin_user_id": ga_a["id"]},
        )
    ).json()
    group_b = (
        await api_client.post(
            "/api/v1/admin/groups",
            headers=sa_headers,
            json={"name": "گروه ب E2E"},
        )
    ).json()
    await api_client.post(
        f"/api/v1/admin/groups/{group_a['id']}/members",
        headers=sa_headers,
        json={"user_id": reader_a["id"]},
    )
    await api_client.post(
        f"/api/v1/admin/groups/{group_b['id']}/members",
        headers=sa_headers,
        json={"user_id": writer_b["id"]},
    )

    # Scenario 3: Folder hierarchy, permissions, Group Admin request + Arabic/Persian collision.
    fold_a = (
        await api_client.post("/api/v1/admin/folders", headers=sa_headers, json={"name": "Fold A"})
    ).json()
    fold_dest = (
        await api_client.post(
            "/api/v1/admin/folders", headers=sa_headers, json={"name": "مقصد نهایی"}
        )
    ).json()
    await api_client.put(
        f"/api/v1/admin/folders/{fold_a['id']}/permissions/{group_a['id']}",
        headers=sa_headers,
        json={"permission_level": "READ"},
    )
    await api_client.put(
        f"/api/v1/admin/folders/{fold_a['id']}/permissions/{group_b['id']}",
        headers=sa_headers,
        json={"permission_level": "WRITE"},
    )

    req_1 = (
        await api_client.post(
            "/api/v1/folder-requests",
            headers=auth_headers("oidc-e2e-ga-a"),
            json={
                "group_id": group_a["id"],
                "parent_folder_id": fold_a["id"],
                "proposed_name": "بخش كلي",
            },
        )
    ).json()
    approved = (
        await api_client.post(
            f"/api/v1/admin/folder-requests/{req_1['id']}/approve",
            headers=sa_headers,
            json={"approved_name": "بخش کلی"},
        )
    ).json()
    fold_b_id = approved["created_folder_id"]

    # Duplicate differing only in Arabic ك/ي rejected with 409.
    dup_req = await api_client.post(
        "/api/v1/folder-requests",
        headers=auth_headers("oidc-e2e-ga-a"),
        json={
            "group_id": group_a["id"],
            "parent_folder_id": fold_a["id"],
            "proposed_name": "بخش كلي",
        },
    )
    assert dup_req.status_code == 409

    # Scenario 4 + F6 Latency Check (< 5.0s for office-sized 256 KB PDF upload + verified download).
    office_pdf = (
        _PDF_HEADER
        + (b"% office document content line 0123456789abcdef\n" * 5500)
        + _PDF_TRAILER
    )
    expected_sha256 = hashlib.sha256(office_pdf).hexdigest()
    writer_headers = auth_headers("oidc-e2e-writer-b")
    reader_headers = auth_headers("oidc-e2e-reader-a")

    t0 = time.perf_counter()
    up_resp = await _upload_pdf(
        api_client,
        folder_id=fold_b_id,
        headers=writer_headers,
        doc_number="E2E-1403-01",
        payload=office_pdf,
        classification="RESTRICTED",
    )
    assert up_resp.status_code == 201
    doc = up_resp.json()
    assert doc["system_tags"] == ["Fold A", "بخش کلی"]

    dl_resp = await api_client.get(
        f"/api/v1/documents/{doc['id']}/download",
        headers=reader_headers,  # READ-only downloads RESTRICTED (informational only!)
    )
    elapsed_seconds = time.perf_counter() - t0
    assert dl_resp.status_code == 200
    assert dl_resp.content == office_pdf
    assert dl_resp.headers["X-Content-SHA256"] == expected_sha256
    assert elapsed_seconds < 5.0, f"Upload + verified download took {elapsed_seconds:.2f}s (>= 5s)"

    # READ-only actor attempting upload -> 403; accessing hidden folder -> 404.
    assert (
        await _upload_pdf(
            api_client, folder_id=fold_b_id, headers=reader_headers, doc_number="DENIED"
        )
    ).status_code == 403
    assert (
        await api_client.get(f"/api/v1/folders/{fold_dest['id']}", headers=reader_headers)
    ).status_code == 404

    # Scenario 5: Concurrent version upload -> [201, 409 VERSION_CONFLICT].
    v2_a, v2_b = await asyncio.gather(
        api_client.post(
            f"/api/v1/documents/{doc['id']}/versions",
            headers=writer_headers,
            files={"file": ("v2a.pdf", _SMALL_PDF, "application/pdf")},
            data={"expected_version": "1"},
        ),
        api_client.post(
            f"/api/v1/documents/{doc['id']}/versions",
            headers=writer_headers,
            files={"file": ("v2b.pdf", _SMALL_PDF, "application/pdf")},
            data={"expected_version": "1"},
        ),
    )
    assert sorted([v2_a.status_code, v2_b.status_code]) == [201, 409]

    # Scenario 6: Multi-tag AND search + Super Admin single-document move re-tagging.
    search_res = (
        await api_client.get(
            "/api/v1/documents",
            headers=reader_headers,
            params=[("tags", "Fold A"), ("tags", "بخش كلي")],
        )
    ).json()
    assert [i["id"] for i in search_res["items"]] == [doc["id"]]

    moved = (
        await api_client.patch(
            f"/api/v1/admin/documents/{doc['id']}/move",
            headers=sa_headers,
            json={"target_folder_id": fold_dest["id"]},
        )
    ).json()
    assert moved["folder_id"] == fold_dest["id"]
    assert moved["system_tags"] == ["مقصد نهایی"]

    # Bit-rot tamper check on latest version -> 500 INTEGRITY_VERIFICATION_FAILED.
    async with runtime_db_manager.session() as session:
        latest_ver = (
            await session.execute(
                select(DocumentVersionORM).where(
                    DocumentVersionORM.id == UUID(moved["latest_version_id"])
                )
            )
        ).scalar_one()
        blob_path = temp_storage_root / latest_ver.storage_key
    blob_bytes = bytearray(blob_path.read_bytes())
    blob_bytes[0] ^= 0xFF
    blob_path.write_bytes(bytes(blob_bytes))

    tampered_dl = await api_client.get(
        f"/api/v1/documents/{doc['id']}/download",
        headers=sa_headers,
    )
    assert tampered_dl.status_code == 500
    assert tampered_dl.json()["code"] == "INTEGRITY_VERIFICATION_FAILED"

    # Scenario 7: Super Admin global audit log captures full lifecycle.
    audit_res = await api_client.get(
        "/api/v1/admin/audit-logs",
        headers=sa_headers,
        params={"page": 1, "page_size": 100},
    )
    assert audit_res.status_code == 200
    action_types = {item["action_type"] for item in audit_res.json()["items"]}
    assert {
        "AUTH_FAILURE",
        "DOCUMENT_UPLOAD",
        "DOCUMENT_DOWNLOAD",
        "DOCUMENT_MOVE",
        "FOLDER_RETAG",
        "INTEGRITY_VERIFICATION_FAILURE",
    }.issubset(action_types)
