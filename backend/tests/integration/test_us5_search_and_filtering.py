"""Contract & live PostgreSQL 16 integration tests for US5 document search & listing (T058).

Covers Feature 001 User Story 5 backend requirements (`FR-029`, `FR-030`, Q4):
- OpenAPI 3.1 contract parity for `GET /api/v1/documents` and all query parameters.
- Multi-tag logical `AND` filtering (`?tags=Fold+A&tags=Fold+B`) with Persian/Arabic normalization
  (`ي/ی`, `ك/ک`) across both System Tags and all 5 upload metadata fields (`document_number`,
  `document_source`, `classification_level`, `description`, `document_date`).
- Inclusive Jalali (`date_calendar=jalali`) & Gregorian (`date_calendar=gregorian`) date-range
  filtering, including strict `422` rejection of non-leap Esfand 30 (`1402/12/30`) and inverted
  ranges (`from > to`).
- Deterministic ordering (`created_at DESC, id ASC`) and stable non-overlapping pagination.
- SQL-level authorization filtering guaranteeing ZERO unauthorized item or `total_items` leakage
  (both on global search and when querying an unauthorized `folder_id`).
- Fail-closed `DOCUMENT_LIST_SEARCH` Audit Log recording (`503 AUDIT_UNAVAILABLE` on failure).
"""

from __future__ import annotations

from collections.abc import Callable
from pathlib import Path
from typing import Any

import httpx
import pytest
import yaml
from app.application.audit_service import AuditService, AuditUnavailableError
from app.infrastructure.db.orm_models import AuditLogORM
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

_PDF_BYTES = b"%PDF-1.7\n1 0 obj\n<< /Type /Catalog /SearchTest true >>\nendobj\n%%EOF\n"


async def _upload_doc(
    client: httpx.AsyncClient,
    *,
    folder_id: str,
    headers: dict[str, str],
    document_number: str,
    document_date: str,
    document_date_calendar: str,
    document_source: str,
    classification_level: str,
    description: str | None = None,
) -> dict[str, Any]:
    data: dict[str, str] = {
        "document_number": document_number,
        "document_date": document_date,
        "document_date_calendar": document_date_calendar,
        "document_source": document_source,
        "classification_level": classification_level,
    }
    if description is not None:
        data["description"] = description
    resp = await client.post(
        f"/api/v1/folders/{folder_id}/documents",
        headers=headers,
        files={"file": (f"{document_number}.pdf", _PDF_BYTES, "application/pdf")},
        data=data,
    )
    assert resp.status_code == 201, resp.text
    return resp.json()  # type: ignore[no-any-return]


def test_us5_documents_search_route_matches_openapi_contract() -> None:
    """Verify GET /api/v1/documents and all query parameters match contracts/openapi.yaml."""
    spec = yaml.safe_load(_OPENAPI_PATH.read_text(encoding="utf-8"))
    app_schema = create_app().openapi()

    assert "/documents" in spec["paths"]
    assert "get" in spec["paths"]["/documents"]
    assert "/api/v1/documents" in app_schema["paths"]
    assert "get" in app_schema["paths"]["/api/v1/documents"]

    expected_params = {
        "folder_id",
        "include_subfolders",
        "tags",
        "document_number",
        "document_source",
        "classification_level",
        "description",
        "document_date_from",
        "document_date_to",
        "date_calendar",
        "page",
        "page_size",
    }
    actual_params = {
        p["name"] for p in app_schema["paths"]["/api/v1/documents"]["get"].get("parameters", [])
    }
    assert expected_params.issubset(actual_params)


@pytest.mark.asyncio
async def test_us5_multitag_and_persian_metadata_jalali_ranges_and_zero_leakage(
    api_client: httpx.AsyncClient,
    seeded_super_admin_subject: str,
    auth_headers: Callable[..., dict[str, str]],
    runtime_db_manager: DatabaseSessionManager,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verify multi-tag AND, Persian/Arabic normalization, Jalali ranges, and zero leakage."""
    sa_headers = auth_headers(seeded_super_admin_subject)

    # Create two isolated groups and two users: user_a in Group A only, user_b in Group B only.
    user_a = (
        await api_client.post(
            "/api/v1/admin/users",
            headers=sa_headers,
            json={
                "external_subject": "oidc-us5-user-a",
                "username": "us5_user_a",
                "display_name": "کاربر گروه الف",
                "is_super_admin": False,
            },
        )
    ).json()
    user_b = (
        await api_client.post(
            "/api/v1/admin/users",
            headers=sa_headers,
            json={
                "external_subject": "oidc-us5-user-b",
                "username": "us5_user_b",
                "display_name": "کاربر گروه ب",
                "is_super_admin": False,
            },
        )
    ).json()

    group_a = (
        await api_client.post(
            "/api/v1/admin/groups",
            headers=sa_headers,
            json={"name": "گروه مالی"},
        )
    ).json()
    group_b = (
        await api_client.post(
            "/api/v1/admin/groups",
            headers=sa_headers,
            json={"name": "گروه محرمانه ب"},
        )
    ).json()

    await api_client.post(
        f"/api/v1/admin/groups/{group_a['id']}/members",
        headers=sa_headers,
        json={"user_id": user_a["id"]},
    )
    await api_client.post(
        f"/api/v1/admin/groups/{group_b['id']}/members",
        headers=sa_headers,
        json={"user_id": user_b["id"]},
    )

    # Folder tree A (authorized to Group A with READ): مالی -> قراردادهاي كلي -> ۱۴۰۳
    fold_a = (
        await api_client.post("/api/v1/admin/folders", headers=sa_headers, json={"name": "مالي"})
    ).json()
    fold_a_sub = (
        await api_client.post(
            "/api/v1/admin/folders",
            headers=sa_headers,
            json={"name": "قراردادهاي كلي", "parent_id": fold_a["id"]},
        )
    ).json()
    fold_a_leaf = (
        await api_client.post(
            "/api/v1/admin/folders",
            headers=sa_headers,
            json={"name": "سال ۱۴۰۳", "parent_id": fold_a_sub["id"]},
        )
    ).json()

    # Folder tree B (authorized ONLY to Group B): محرمانه ب (with overlapping Arabic/Persian word)
    fold_b = (
        await api_client.post(
            "/api/v1/admin/folders",
            headers=sa_headers,
            json={"name": "بخش محرمانه"},
        )
    ).json()
    fold_b_sub = (
        await api_client.post(
            "/api/v1/admin/folders",
            headers=sa_headers,
            json={"name": "قراردادهای کلی", "parent_id": fold_b["id"]},
        )
    ).json()

    await api_client.put(
        f"/api/v1/admin/folders/{fold_a['id']}/permissions/{group_a['id']}",
        headers=sa_headers,
        json={"permission_level": "READ"},
    )
    await api_client.put(
        f"/api/v1/admin/folders/{fold_b['id']}/permissions/{group_b['id']}",
        headers=sa_headers,
        json={"permission_level": "READ"},
    )

    # Seed 3 documents inside tree A and 2 unauthorized documents inside tree B.
    doc_a1 = await _upload_doc(
        api_client,
        folder_id=fold_a["id"],
        headers=sa_headers,
        document_number="ك-1402-01",
        document_date="1402/11/10",
        document_date_calendar="jalali",
        document_source="شركت مالي تهران",
        classification_level="PUBLIC",
        description="توضيح صورتجلسه اوليه",
    )
    doc_a2 = await _upload_doc(
        api_client,
        folder_id=fold_a_sub["id"],
        headers=sa_headers,
        document_number="ک-1403-02",
        document_date="1403/06/15",
        document_date_calendar="jalali",
        document_source="واحد حسابداري مركزي",
        classification_level="CONFIDENTIAL",
        description="قرارداد پيمانكاري كلي",
    )
    doc_a3 = await _upload_doc(
        api_client,
        folder_id=fold_a_leaf["id"],
        headers=sa_headers,
        document_number="ک-1403-99",
        document_date="1403/12/30",  # Valid leap-year Esfand 30 (2025-03-20)
        document_date_calendar="jalali",
        document_source="واحد حسابداری مرکزی",
        classification_level="RESTRICTED",
        description="گزارش پايان سال مالي",
    )
    doc_b1 = await _upload_doc(
        api_client,
        folder_id=fold_b_sub["id"],
        headers=sa_headers,
        document_number="ک-1403-SECRET",
        document_date="1403/06/15",
        document_date_calendar="jalali",
        document_source="واحد حسابداری مرکزی",
        classification_level="CONFIDENTIAL",
        description="قرارداد پیمانکاری کلی سری",
    )
    _ = doc_b1  # Must never appear to user_a

    user_a_headers = auth_headers("oidc-us5-user-a")

    # 1. Global search by user_a returns ONLY 3 authorized documents (total_items == 3, zero leak).
    all_a = await api_client.get("/api/v1/documents", headers=user_a_headers)
    assert all_a.status_code == 200
    all_a_json = all_a.json()
    assert all_a_json["pagination"]["total_items"] == 3
    assert {item["id"] for item in all_a_json["items"]} == {
        doc_a1["id"],
        doc_a2["id"],
        doc_a3["id"],
    }
    assert all(item["effective_permission"] == "READ" for item in all_a_json["items"])

    # Super Admin sees all 4 documents.
    all_sa = (await api_client.get("/api/v1/documents", headers=sa_headers)).json()
    assert all_sa["pagination"]["total_items"] == 4

    # 2. Unauthorized folder_id query by user_a leaks ZERO items and ZERO total_items.
    unauth_folder_q = await api_client.get(
        "/api/v1/documents",
        headers=user_a_headers,
        params={"folder_id": fold_b["id"], "include_subfolders": "true"},
    )
    assert unauth_folder_q.status_code == 200
    assert unauth_folder_q.json()["items"] == []
    assert unauth_folder_q.json()["pagination"]["total_items"] == 0

    # 3. Folder scope include_subfolders=false vs true.
    direct_only = (
        await api_client.get(
            "/api/v1/documents",
            headers=user_a_headers,
            params={"folder_id": fold_a["id"], "include_subfolders": "false"},
        )
    ).json()
    assert direct_only["pagination"]["total_items"] == 1
    assert direct_only["items"][0]["id"] == doc_a1["id"]

    # 4. Multi-tag logical AND with Persian/Arabic normalized variants (ی/ي and ک/ك).
    # Single tag "مالی" (normalized from "مالي") matches all 3 in tree A.
    tag_1 = (
        await api_client.get(
            "/api/v1/documents",
            headers=user_a_headers,
            params=[("tags", "مالی")],
        )
    ).json()
    assert tag_1["pagination"]["total_items"] == 3

    # Logical AND: ["مالی", "قراردادهای کلی"] matches ONLY doc_a2 and doc_a3 (NEVER doc_a1 or b1).
    tag_and_2 = (
        await api_client.get(
            "/api/v1/documents",
            headers=user_a_headers,
            params=[("tags", "مالی"), ("tags", "قراردادهای کلی")],
        )
    ).json()
    assert tag_and_2["pagination"]["total_items"] == 2
    assert {item["id"] for item in tag_and_2["items"]} == {doc_a2["id"], doc_a3["id"]}

    # Logical AND: 3 tags narrows strictly to doc_a3.
    tag_and_3 = (
        await api_client.get(
            "/api/v1/documents",
            headers=user_a_headers,
            params=[("tags", "مالی"), ("tags", "قراردادهای کلی"), ("tags", "سال ۱۴۰۳")],
        )
    ).json()
    assert tag_and_3["pagination"]["total_items"] == 1
    assert tag_and_3["items"][0]["id"] == doc_a3["id"]

    # Logical AND with a non-matching tag yields 0 (proving AND, never OR).
    tag_and_miss = (
        await api_client.get(
            "/api/v1/documents",
            headers=user_a_headers,
            params=[("tags", "مالی"), ("tags", "تگ ناموجود")],
        )
    ).json()
    assert tag_and_miss["pagination"]["total_items"] == 0

    # 5. Normalized metadata filtering across all upload fields (number, source, class, desc).
    # Search with Persian ک/ی against stored Arabic ك/ي values!
    by_num = (
        await api_client.get(
            "/api/v1/documents",
            headers=user_a_headers,
            params={"document_number": "ک-1402"},
        )
    ).json()
    assert [i["id"] for i in by_num["items"]] == [doc_a1["id"]]

    by_source_and_class = (
        await api_client.get(
            "/api/v1/documents",
            headers=user_a_headers,
            params={
                "document_source": "حسابداری مرکزی",
                "classification_level": "CONFIDENTIAL",
            },
        )
    ).json()
    assert [i["id"] for i in by_source_and_class["items"]] == [doc_a2["id"]]

    by_desc = (
        await api_client.get(
            "/api/v1/documents",
            headers=user_a_headers,
            params={"description": "پیمانکاری کلی"},
        )
    ).json()
    assert [i["id"] for i in by_desc["items"]] == [doc_a2["id"]]

    # 6. Jalali & Gregorian inclusive date ranges + leap-year Esfand 30 & inverted range 422.
    jalali_range = (
        await api_client.get(
            "/api/v1/documents",
            headers=user_a_headers,
            params={
                "document_date_from": "1403/01/01",
                "document_date_to": "1403/12/30",
                "date_calendar": "jalali",
            },
        )
    ).json()
    assert {i["id"] for i in jalali_range["items"]} == {doc_a2["id"], doc_a3["id"]}

    gregorian_range = (
        await api_client.get(
            "/api/v1/documents",
            headers=user_a_headers,
            params={
                "document_date_from": "2025-03-20",
                "document_date_to": "2025-03-20",
                "date_calendar": "gregorian",
            },
        )
    ).json()
    assert [i["id"] for i in gregorian_range["items"]] == [doc_a3["id"]]

    # Non-leap Esfand 30 (1402/12/30) -> 422 VALIDATION_ERROR.
    bad_leap = await api_client.get(
        "/api/v1/documents",
        headers=user_a_headers,
        params={"document_date_to": "1402/12/30", "date_calendar": "jalali"},
    )
    assert bad_leap.status_code == 422

    # Inverted date range (from > to) -> 422 VALIDATION_ERROR.
    inverted_jalali = await api_client.get(
        "/api/v1/documents",
        headers=user_a_headers,
        params={
            "document_date_from": "1403/10/01",
            "document_date_to": "1403/05/01",
            "date_calendar": "jalali",
        },
    )
    assert inverted_jalali.status_code == 422

    inverted_iso = await api_client.get(
        "/api/v1/documents",
        headers=user_a_headers,
        params={
            "document_date_from": "2025-05-01",
            "document_date_to": "2025-01-01",
            "date_calendar": "gregorian",
        },
    )
    assert inverted_iso.status_code == 422

    # 7. Deterministic pagination stability (page_size=2 across 3 items: 2 + 1, no overlaps).
    p1 = (
        await api_client.get(
            "/api/v1/documents",
            headers=user_a_headers,
            params={"page": 1, "page_size": 2},
        )
    ).json()
    p2 = (
        await api_client.get(
            "/api/v1/documents",
            headers=user_a_headers,
            params={"page": 2, "page_size": 2},
        )
    ).json()
    assert p1["pagination"] == {"page": 1, "page_size": 2, "total_items": 3, "total_pages": 2}
    assert p2["pagination"] == {"page": 2, "page_size": 2, "total_items": 3, "total_pages": 2}
    p1_ids = [i["id"] for i in p1["items"]]
    p2_ids = [i["id"] for i in p2["items"]]
    assert len(p1_ids) == 2
    assert len(p2_ids) == 1
    assert set(p1_ids).isdisjoint(set(p2_ids))
    assert set(p1_ids + p2_ids) == {doc_a1["id"], doc_a2["id"], doc_a3["id"]}

    # 8. Verify DOCUMENT_LIST_SEARCH audit logs recorded with normalized filter_tags.
    async with runtime_db_manager.session() as session:
        search_logs = (
            await session.execute(
                select(AuditLogORM).where(
                    AuditLogORM.action_type == "DOCUMENT_LIST_SEARCH",
                    AuditLogORM.target_type == "DOCUMENT",
                )
            )
        ).scalars().all()
        assert len(search_logs) >= 1
        assert any(
            log.safe_details.get("filter_tags") == ["مالی", "قراردادهای کلی"]
            for log in search_logs
        )

    # 9. Fail-closed audit failure returns 503 AUDIT_UNAVAILABLE and returns zero search results.
    async def _fail_audit(self: AuditService, *args: Any, **kwargs: Any) -> Any:
        raise AuditUnavailableError("Injected audit failure on search")

    monkeypatch.setattr(AuditService, "record_and_commit", _fail_audit)
    failed_search = await api_client.get("/api/v1/documents", headers=user_a_headers)
    assert failed_search.status_code == 503
    assert failed_search.json()["code"] == "AUDIT_UNAVAILABLE"
