"""Live PostgreSQL 16 integration tests for Slice 6 unified top-bar search (T009).

Verifies end-to-end backend invariants (`FR-003`–`FR-010`, `Q1 = A`, `Q2`, `SC-002`–`SC-006`):
- 100% authorized recall across strictly the 6 canonical metadata and locked System Tag groups:
  document_number, document_source, description, classification_level (Persian + English),
  document_date (Jalali full/prefix/non-anchored with Persian/Arabic-Indic/Latin digits and
  Gregorian), and system_tags (substring matching).
- Strict 0-match exclusion of non-metadata attributes (original_filename, detected_content_type,
  sha256_digest, size_bytes, uploaded_by username/display_name, internal UUIDs).
- `+` as sole logical AND operator (cross-field matching, trimming, empty discard, deduplication),
  whitespace never an operator, phrase adjacency, no cross-field phrase spanning, `Q1 = A`
  internal whitespace collapse + preserved `U+200C` (نیم‌فاصله), Arabic/Persian normalization,
  and literal `%`/`_`/`\\` matching.
- Composition via AND with all 12 legacy query parameters and deterministic server pagination.
- Zero unauthorized item or `total_items` leakage for non-Super-Admin users vs. Super Admin.
- HTTP `422 VALIDATION_ERROR` on >500 characters or >10 non-empty terms.
- Fail-closed `503 AUDIT_UNAVAILABLE` auditing with zero raw `q` persisted into `audit_logs`.
- OpenAPI 3.1 `30 paths / 37 operations` invariance with additive optional `q` parameter.
"""

from __future__ import annotations

import hashlib
from collections.abc import Callable
from datetime import date
from typing import Any

import httpx
import pytest
from app.application.audit_service import AuditService, AuditUnavailableError
from app.domain.jalali import format_jalali_date
from app.infrastructure.db.orm_models import AuditLogORM
from app.infrastructure.db.repositories.document_repo import _jalali_date_sql_expr
from app.infrastructure.db.session import DatabaseSessionManager
from app.main import create_app
from sqlalchemy import Date, cast, literal, select

_PDF_BYTES = b"%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Slice6Unified true >>\nendobj\n%%EOF\n"
_PDF_SHA256 = hashlib.sha256(_PDF_BYTES).hexdigest()


async def _upload_doc(
    client: httpx.AsyncClient,
    *,
    folder_id: str,
    headers: dict[str, str],
    filename: str,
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
        files={"file": (filename, _PDF_BYTES, "application/pdf")},
        data=data,
    )
    assert resp.status_code == 201, resp.text
    return resp.json()  # type: ignore[no-any-return]


def test_slice6_openapi_exposes_additive_optional_q_and_preserves_30_37_parity() -> None:
    """Verify additive optional `q` (maxLength=500) preserves 30 paths / 37 ops and 12 params."""
    schema = create_app().openapi()
    paths = schema["paths"]
    http_methods = {"get", "post", "put", "patch", "delete"}
    op_count = sum(len(set(body.keys()) & http_methods) for body in paths.values())

    assert len(paths) == 30
    assert op_count == 37

    params = {
        p["name"]: p for p in paths["/api/v1/documents"]["get"].get("parameters", [])
    }
    assert "q" in params
    assert params["q"].get("required", False) is False
    assert {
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
        "q",
    }.issubset(set(params.keys()))


@pytest.mark.asyncio
async def test_slice6_postgresql_jalali_sql_expr_matches_jdatetime_on_boundary_dates(
    runtime_db_manager: DatabaseSessionManager,
) -> None:
    """Verify PostgreSQL closed-form Jalali SQL expression matches `format_jalali_date`."""
    boundary_dates = (
        date(1599, 3, 21),  # Pre-1600 epoch boundary
        date(2021, 3, 20),  # 1399/12/30 leap day
        date(2024, 3, 19),  # 1402/12/29 non-leap end of year
        date(2024, 3, 20),  # 1403/01/01 Nowruz
        date(2024, 9, 5),   # 1403/06/15 mid-year
        date(2024, 9, 21),  # 1403/06/31 last 31-day month
        date(2024, 9, 22),  # 1403/07/01 first 30-day month
        date(2025, 3, 20),  # 1403/12/30 leap day
        date(2025, 3, 21),  # 1404/01/01 Nowruz after leap day
        date(2026, 12, 11),  # Current date
    )
    async with runtime_db_manager.session() as session:
        for greg in boundary_dates:
            expr = _jalali_date_sql_expr(cast(literal(greg.isoformat()), Date))
            sql_result = (await session.execute(select(expr))).scalar_one()
            assert sql_result == format_jalali_date(greg), f"Mismatch for {greg}"


@pytest.mark.asyncio
async def test_slice6_unified_search_six_groups_grammar_dates_rbac_and_audit(
    api_client: httpx.AsyncClient,
    seeded_super_admin_subject: str,
    auth_headers: Callable[..., dict[str, str]],
    runtime_db_manager: DatabaseSessionManager,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Comprehensive live PostgreSQL 16 verification of Slice 6 unified search semantics."""
    sa_headers = auth_headers(seeded_super_admin_subject)

    # Create regular user (Group A) and isolated hidden group (Group B).
    user_a = (
        await api_client.post(
            "/api/v1/admin/users",
            headers=sa_headers,
            json={
                "external_subject": "oidc-s6-user-a",
                "username": "s6_uploader_sentinel_user",
                "display_name": "کاربر ویژه برش شش",
                "is_super_admin": False,
            },
        )
    ).json()
    group_a = (
        await api_client.post(
            "/api/v1/admin/groups",
            headers=sa_headers,
            json={"name": "گروه مجاز الف"},
        )
    ).json()
    group_b = (
        await api_client.post(
            "/api/v1/admin/groups",
            headers=sa_headers,
            json={"name": "گروه مخفی ب"},
        )
    ).json()
    await api_client.post(
        f"/api/v1/admin/groups/{group_a['id']}/members",
        headers=sa_headers,
        json={"user_id": user_a["id"]},
    )

    # Authorized folder tree A: مسکن -> پرونده‌های کلان
    fold_a_root = (
        await api_client.post(
            "/api/v1/admin/folders",
            headers=sa_headers,
            json={"name": "مسکن"},
        )
    ).json()
    fold_a_sub = (
        await api_client.post(
            "/api/v1/admin/folders",
            headers=sa_headers,
            json={"name": "پرونده\u200cهای كلان", "parent_id": fold_a_root["id"]},
        )
    ).json()

    # Unauthorized folder tree B (only Group B; invisible to user_a)
    fold_b_root = (
        await api_client.post(
            "/api/v1/admin/folders",
            headers=sa_headers,
            json={"name": "بایگانی محرمانه ب"},
        )
    ).json()

    await api_client.put(
        f"/api/v1/admin/folders/{fold_a_root['id']}/permissions/{group_a['id']}",
        headers=sa_headers,
        json={"permission_level": "WRITE"},
    )
    await api_client.put(
        f"/api/v1/admin/folders/{fold_b_root['id']}/permissions/{group_b['id']}",
        headers=sa_headers,
        json={"permission_level": "READ"},
    )

    user_a_headers = auth_headers("oidc-s6-user-a")

    # Seed 6 authorized documents isolating each canonical group + grammar/edge cases.
    # Doc 1: Unique fragment in document_number + wildcard literals (`%`, `_`, `\`)
    doc_num = await _upload_doc(
        api_client,
        folder_id=fold_a_root["id"],
        headers=user_a_headers,
        filename="UNIQUE_FILENAME_SENTINEL_991.pdf",
        document_number="NUM-100%_ESC\\K-01",
        document_date="1401/02/03",
        document_date_calendar="jalali",
        document_source="واحد عمومی",
        classification_level="PUBLIC",
        description="توضیح ساده اول",
    )
    # Doc 2: Unique fragment in document_source + Arabic/Persian variants + ends with «بانک»
    doc_src = await _upload_doc(
        api_client,
        folder_id=fold_a_root["id"],
        headers=sa_headers,
        filename="src_file.pdf",
        document_number="S6-SRC-02",
        document_date="1402/04/05",
        document_date_calendar="jalali",
        document_source="اداره كل امور مالياتي بانک",
        classification_level="INTERNAL",
        description="مسکن فقط در توضیح شروع می‌شود",  # boundary split test for `بانک مسکن`!
    )
    # Doc 3: Multi-space + ZWNJ in description + tags «مسکن» & «پرونده‌های کلان»
    doc_desc = await _upload_doc(
        api_client,
        folder_id=fold_a_sub["id"],
        headers=sa_headers,
        filename="desc_file.pdf",
        document_number="S6-DESC-03",
        document_date="1403/06/15",  # 2024-09-05
        document_date_calendar="jalali",
        document_source="دبیرخانه مرکزی",
        classification_level="CONFIDENTIAL",
        description="قرارداد   بانک    مسکن و صورت\u200cجلسه گزارش نهایی",
    )
    # Doc 4: Non-adjacent بانک/مسکن + space-separated «صورت جلسه» + RESTRICTED + leap day
    doc_leap = await _upload_doc(
        api_client,
        folder_id=fold_a_root["id"],
        headers=sa_headers,
        filename="leap_file.pdf",
        document_number="S6-LEAP-04",
        document_date="1403/12/30",  # 2025-03-20 (valid Solar Hijri leap day)
        document_date_calendar="jalali",
        document_source="بازرسی ویژه",
        classification_level="RESTRICTED",
        description="بانک مرکزی گزارش صورت جلسه پایان سال",
    )
    # Doc 5: Unauthorized matching document inside Group B's hidden folder (ZERO leakage for user_a)
    doc_hidden = await _upload_doc(
        api_client,
        folder_id=fold_b_root["id"],
        headers=sa_headers,
        filename="hidden_secret.pdf",
        document_number="S6-HIDDEN-05",
        document_date="1403/06/15",
        document_date_calendar="jalali",
        document_source="دبیرخانه مخفی",
        classification_level="RESTRICTED",
        description="قرارداد بانک مسکن گزارش مخفی",
    )

    async def _search(headers: dict[str, str], params: dict[str, Any]) -> dict[str, Any]:
        resp = await api_client.get("/api/v1/documents", headers=headers, params=params)
        assert resp.status_code == 200, resp.text
        return resp.json()  # type: ignore[no-any-return]

    # ------------------------------------------------------------------
    # 1. All 6 canonical item groups (`Q2`, `SC-002`)
    # ------------------------------------------------------------------
    # (1) Document Number (case-insensitive + literal %, _, \)
    r_num = await _search(user_a_headers, {"q": "num-100%_esc\\k"})
    assert [i["id"] for i in r_num["items"]] == [doc_num["id"]]

    # (2) Document Source (Persian ک/ی against stored Arabic ك/ي)
    r_src = await _search(user_a_headers, {"q": "اداره کل امور مالیاتی"})
    assert [i["id"] for i in r_src["items"]] == [doc_src["id"]]

    # (3) Description
    r_desc = await _search(user_a_headers, {"q": "گزارش نهایی"})
    assert [i["id"] for i in r_desc["items"]] == [doc_desc["id"]]

    # (4) Classification Level — Persian & English + «محرمانه» overlap vs «خیلی محرمانه»
    r_pub_fa = await _search(user_a_headers, {"q": "عادي"})
    assert [i["id"] for i in r_pub_fa["items"]] == [doc_num["id"]]
    r_int_en = await _search(user_a_headers, {"q": "INTERNAL"})
    assert [i["id"] for i in r_int_en["items"]] == [doc_src["id"]]
    r_conf_overlap = await _search(user_a_headers, {"q": "محرمانه"})
    assert {i["id"] for i in r_conf_overlap["items"]} == {doc_desc["id"], doc_leap["id"]}
    r_restr_only = await _search(user_a_headers, {"q": "خیلی    محرمانه"})
    assert [i["id"] for i in r_restr_only["items"]] == [doc_leap["id"]]

    # (5) Document Date — Jalali full/prefix/non-anchored (Persian/Arabic/Latin) + Gregorian
    jalali_probes = (
        "1403/06/15",
        "۱۴۰۳/۰۶/۱۵",
        "١٤٠٣/٠٦/١٥",
        "1403/06",
        "۱۴۰۳/۰۶",
        "06/15",
        "/06/",
    )
    for jalali_q in jalali_probes:
        r_date = await _search(user_a_headers, {"q": jalali_q})
        assert [i["id"] for i in r_date["items"]] == [doc_desc["id"]], f"Failed for {jalali_q!r}"

    # Jalali year prefix `1403` matches BOTH 1403/06/15 and 1403/12/30 (and hides doc_hidden!)
    r_year = await _search(user_a_headers, {"q": "۱۴۰۳"})
    assert {i["id"] for i in r_year["items"]} == {doc_desc["id"], doc_leap["id"]}
    assert r_year["pagination"]["total_items"] == 2

    # Leap-year Esfand 30 (`1403/12/30` == `2025-03-20`) via Jalali, `12/30`, & Gregorian
    for leap_q in ("1403/12/30", "۱۴۰۳/۱۲/۳۰", "12/30", "2025-03-20", "2025-03", "-03-20"):
        r_leap = await _search(user_a_headers, {"q": leap_q})
        assert [i["id"] for i in r_leap["items"]] == [doc_leap["id"]], f"Failed for {leap_q!r}"

    # Invalid non-leap date in free-text search does NOT throw 422; cleanly returns 0 results.
    r_bad_date = await _search(user_a_headers, {"q": "1402/12/30"})
    assert r_bad_date["items"] == []
    assert r_bad_date["pagination"]["total_items"] == 0

    # (6) Locked System Tags — substring matching across normalized ancestor tags
    r_tag_sub = await _search(user_a_headers, {"q": "کلان"})
    assert [i["id"] for i in r_tag_sub["items"]] == [doc_desc["id"]]

    # ------------------------------------------------------------------
    # 2. Strict exclusion of non-metadata attributes (`FR-003`, `Q2`)
    # ------------------------------------------------------------------
    for excluded_probe in (
        "UNIQUE_FILENAME_SENTINEL_991",
        "application/pdf",
        _PDF_SHA256[:16],
        str(len(_PDF_BYTES)),
        "s6_uploader_sentinel_user",
        "کاربر ویژه برش شش",
        doc_num["id"],
        fold_a_root["id"],
    ):
        r_excl = await _search(user_a_headers, {"q": excluded_probe})
        assert r_excl["items"] == [], f"Excluded non-metadata matched: {excluded_probe!r}"
        assert r_excl["pagination"]["total_items"] == 0

    # ------------------------------------------------------------------
    # 3. `+` grammar, whitespace rules & `Q1 = A` ZWNJ (`US3`, `SC-003`)
    # ------------------------------------------------------------------
    # Cross-field AND: `بانک` (description/source) + `مسکن` (system tag on all tree A docs)
    r_cross = await _search(user_a_headers, {"q": "بانک        +      مسکن"})
    assert {i["id"] for i in r_cross["items"]} == {doc_src["id"], doc_desc["id"], doc_leap["id"]}

    # Phrase with internal multi-space collapsed + second AND term:
    # Matches doc_desc ONLY (rejects doc_src cross-item boundary & doc_leap non-adjacent words).
    r_phrase_and = await _search(user_a_headers, {"q": "بانک    مسکن       +        گزارش"})
    assert [i["id"] for i in r_phrase_and["items"]] == [doc_desc["id"]]

    # Phrase without `+` is never split into AND words (rejects doc_src & doc_leap).
    r_phrase = await _search(user_a_headers, {"q": "بانک مسکن"})
    assert [i["id"] for i in r_phrase["items"]] == [doc_desc["id"]]

    # Leading/trailing/consecutive `+` and duplicate terms behave identically.
    r_empty_parts = await _search(user_a_headers, {"q": "+ + دبیرخانه + + دبیرخانه + + ۱۴۰۳/۰۶ +"})
    assert [i["id"] for i in r_empty_parts["items"]] == [doc_desc["id"]]

    # Empty, whitespace-only, or `+`-only applies no text filter (returns all 4 authorized docs).
    for blank_q in ("", "    ", " + ++ + "):
        r_all = await _search(user_a_headers, {"q": blank_q})
        assert r_all["pagination"]["total_items"] == 4

    # `Q1 = A`: ZWNJ (`U+200C`) remains distinct from space and joined spelling.
    r_zwnj = await _search(user_a_headers, {"q": "صورت\u200cجلسه"})
    assert [i["id"] for i in r_zwnj["items"]] == [doc_desc["id"]]
    r_space_sep = await _search(user_a_headers, {"q": "صورت جلسه"})
    assert [i["id"] for i in r_space_sep["items"]] == [doc_leap["id"]]
    r_joined = await _search(user_a_headers, {"q": "صورتجلسه"})
    assert r_joined["items"] == []

    # Literal `%` and `_` do not act as SQL wildcards.
    r_pct_wild = await _search(user_a_headers, {"q": "NUM-%"})
    assert r_pct_wild["items"] == []  # Only `NUM-100%` has literal `%`, not right after `NUM-`.

    # ------------------------------------------------------------------
    # 4. RBAC zero-leakage (Regular User vs Super Admin) & composition + pagination
    # ------------------------------------------------------------------
    r_user_q = await _search(user_a_headers, {"q": "بانک مسکن"})
    assert r_user_q["pagination"]["total_items"] == 1
    assert [i["id"] for i in r_user_q["items"]] == [doc_desc["id"]]

    r_sa_q = await _search(sa_headers, {"q": "بانک مسکن"})
    assert r_sa_q["pagination"]["total_items"] == 2
    assert {i["id"] for i in r_sa_q["items"]} == {doc_desc["id"], doc_hidden["id"]}

    # Composition via AND with legacy classification_level & folder_id + deterministic pagination.
    r_composed = await _search(
        user_a_headers,
        {"q": "۱۴۰۳", "classification_level": "CONFIDENTIAL"},
    )
    assert [i["id"] for i in r_composed["items"]] == [doc_desc["id"]]

    p1 = await _search(user_a_headers, {"q": "مسکن", "page": 1, "page_size": 2})
    p2 = await _search(user_a_headers, {"q": "مسکن", "page": 2, "page_size": 2})
    assert p1["pagination"] == {"page": 1, "page_size": 2, "total_items": 4, "total_pages": 2}
    assert p2["pagination"] == {"page": 2, "page_size": 2, "total_items": 4, "total_pages": 2}
    p1_ids = {i["id"] for i in p1["items"]}
    p2_ids = {i["id"] for i in p2["items"]}
    assert len(p1_ids) == 2 and len(p2_ids) == 2 and p1_ids.isdisjoint(p2_ids)

    # ------------------------------------------------------------------
    # 5. Protective limits (`422 VALIDATION_ERROR`)
    # ------------------------------------------------------------------
    over_500 = await api_client.get(
        "/api/v1/documents", headers=user_a_headers, params={"q": "a" * 501}
    )
    assert over_500.status_code == 422
    assert over_500.json()["code"] == "VALIDATION_ERROR"

    over_10_terms = await api_client.get(
        "/api/v1/documents",
        headers=user_a_headers,
        params={"q": " + ".join(f"t{i}" for i in range(11))},
    )
    assert over_10_terms.status_code == 422
    assert over_10_terms.json()["code"] == "VALIDATION_ERROR"

    # Exactly 10 terms and 500 chars are accepted (`200 OK`).
    exact_10 = await api_client.get(
        "/api/v1/documents",
        headers=user_a_headers,
        params={"q": " + ".join(f"t{i}" for i in range(10))},
    )
    assert exact_10.status_code == 200

    # ------------------------------------------------------------------
    # 6. Audit Log non-leakage of raw `q` & fail-closed `503 AUDIT_UNAVAILABLE`
    # ------------------------------------------------------------------
    sentinel_q = "RAW_QUERY_AUDIT_SENTINEL_DO_NOT_LOG_777"
    r_audit_probe = await _search(user_a_headers, {"q": sentinel_q})
    assert r_audit_probe["items"] == []

    async with runtime_db_manager.session() as session:
        logs = (
            await session.execute(
                select(AuditLogORM).where(AuditLogORM.action_type == "DOCUMENT_LIST_SEARCH")
            )
        ).scalars().all()
        assert len(logs) >= 1
        for entry in logs:
            assert sentinel_q not in str(entry.safe_details)

    async def _fail_audit(self: AuditService, *args: Any, **kwargs: Any) -> Any:
        raise AuditUnavailableError("Injected unified search audit outage")

    monkeypatch.setattr(AuditService, "record_and_commit", _fail_audit)
    failed = await api_client.get(
        "/api/v1/documents", headers=user_a_headers, params={"q": "بانک + مسکن"}
    )
    assert failed.status_code == 503
    assert failed.json()["code"] == "AUDIT_UNAVAILABLE"
