"""Contract tests for US3 document upload, metadata, versioning & downloads (T046).

Regression-Safety Guard (F2): Asserts ONLY structural type `isinstance(system_tags, list)`—
never `== []` and never specific tag contents—preventing Phase 6 false regressions.
"""

from __future__ import annotations

import hashlib
from collections.abc import Callable
from pathlib import Path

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

_US3_OPERATIONS: dict[str, set[str]] = {
    "/folders/{folder_id}/documents": {"post"},
    "/documents/{document_id}": {"get"},
    "/documents/{document_id}/metadata": {"patch"},
    "/documents/{document_id}/versions": {"get", "post"},
    "/documents/{document_id}/download": {"get"},
    "/documents/{document_id}/versions/{version_id}/download": {"get"},
}

_PDF_V1 = b"%PDF-1.7\n1 0 obj\n<< /Type /Catalog /V 1 >>\nendobj\n%%EOF\n"
_PDF_V2 = b"%PDF-1.7\n1 0 obj\n<< /Type /Catalog /V 2 >>\nendobj\n%%EOF\n"


def test_us3_routes_match_openapi_contract_and_expose_zero_delete_routes() -> None:
    spec = yaml.safe_load(_OPENAPI_PATH.read_text(encoding="utf-8"))
    app_schema = create_app().openapi()

    for rel_path, expected_methods in _US3_OPERATIONS.items():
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

    # FR-023: zero document or version deletion endpoints for regular users
    assert "delete" not in app_schema["paths"]["/api/v1/documents/{document_id}"]
    assert "delete" not in app_schema["paths"]["/api/v1/documents/{document_id}/versions"]


@pytest.mark.asyncio
async def test_us3_endpoints_conform_to_openapi_schemas_and_status_codes(
    api_client: httpx.AsyncClient,
    seeded_super_admin_subject: str,
    auth_headers: Callable[..., dict[str, str]],
) -> None:
    sa_headers = auth_headers(seeded_super_admin_subject)

    folder = (
        await api_client.post(
            "/api/v1/admin/folders",
            headers=sa_headers,
            json={"name": "بایگانی قراردادها"},
        )
    ).json()

    # 1. POST /api/v1/folders/{folder_id}/documents -> 201 DocumentResponse
    up_resp = await api_client.post(
        f"/api/v1/folders/{folder['id']}/documents",
        headers=sa_headers,
        files={"file": ("قرارداد-۱۴۰۳.pdf", _PDF_V1, "application/pdf")},
        data={
            "document_number": "DOC-1403-01",
            "document_date": "1403/12/30",
            "document_date_calendar": "jalali",
            "document_source": "واحد مالی",
            "classification_level": "CONFIDENTIAL",
            "description": "نسخه اولیه سند",
        },
    )
    assert up_resp.status_code == 201
    doc = up_resp.json()
    assert {
        "id",
        "folder_id",
        "document_number",
        "document_date",
        "document_date_jalali",
        "document_source",
        "classification_level",
        "description",
        "current_version_number",
        "latest_version_id",
        "system_tags",
        "uploaded_by",
        "effective_permission",
        "created_at",
        "updated_at",
    } == set(doc.keys())
    assert doc["document_date"] == "2025-03-20"
    assert doc["document_date_jalali"] == "1403/12/30"
    assert doc["current_version_number"] == 1
    assert isinstance(doc["system_tags"], list)

    # 2. GET /api/v1/documents/{document_id} -> 200 DocumentResponse
    get_doc = await api_client.get(f"/api/v1/documents/{doc['id']}", headers=sa_headers)
    assert get_doc.status_code == 200
    assert isinstance(get_doc.json()["system_tags"], list)

    # 3. PATCH /api/v1/documents/{document_id}/metadata -> 200 DocumentResponse
    patch_doc = await api_client.patch(
        f"/api/v1/documents/{doc['id']}/metadata",
        headers=sa_headers,
        json={
            "document_source": "واحد حقوقی",
            "classification_level": "RESTRICTED",
            "description": "اصلاح توضیح سند",
        },
    )
    assert patch_doc.status_code == 200
    patched = patch_doc.json()
    assert patched["document_source"] == "واحد حقوقی"
    assert patched["classification_level"] == "RESTRICTED"
    assert patched["uploaded_by"] == doc["uploaded_by"]
    assert isinstance(patched["system_tags"], list)

    # 4. POST /api/v1/documents/{document_id}/versions -> 201 DocumentVersionResponse
    v2_resp = await api_client.post(
        f"/api/v1/documents/{doc['id']}/versions",
        headers=sa_headers,
        files={"file": ("قرارداد-اصلاحی.pdf", _PDF_V2, "application/pdf")},
        data={"expected_version": "1"},
    )
    assert v2_resp.status_code == 201
    v2 = v2_resp.json()
    assert {
        "id",
        "document_id",
        "version_number",
        "original_filename",
        "detected_content_type",
        "size_bytes",
        "sha256_digest",
        "uploaded_by",
        "created_at",
    } == set(v2.keys())
    assert v2["version_number"] == 2
    assert v2["sha256_digest"] == hashlib.sha256(_PDF_V2).hexdigest()

    # Stale expected_version -> 409 VersionConflictErrorResponse
    stale_resp = await api_client.post(
        f"/api/v1/documents/{doc['id']}/versions",
        headers=sa_headers,
        files={"file": ("stale.pdf", _PDF_V2, "application/pdf")},
        data={"expected_version": "1"},
    )
    assert stale_resp.status_code == 409
    stale_body = stale_resp.json()
    assert stale_body["code"] == "VERSION_CONFLICT"
    assert stale_body["expected_version"] == 1
    assert stale_body["current_version"] == 2
    assert "request_id" in stale_body

    # 5. GET /api/v1/documents/{document_id}/versions -> 200 ordered latest-first
    list_v = await api_client.get(f"/api/v1/documents/{doc['id']}/versions", headers=sa_headers)
    assert list_v.status_code == 200
    versions = list_v.json()["items"]
    assert [v["version_number"] for v in versions] == [2, 1]

    # 6. GET /api/v1/documents/{document_id}/download (latest = v2)
    dl_latest = await api_client.get(
        f"/api/v1/documents/{doc['id']}/download", headers=sa_headers
    )
    assert dl_latest.status_code == 200
    assert dl_latest.content == _PDF_V2
    assert dl_latest.headers["X-Content-SHA256"] == hashlib.sha256(_PDF_V2).hexdigest()
    assert "attachment;" in dl_latest.headers["Content-Disposition"]

    # 7. GET /api/v1/documents/{document_id}/versions/{version_id}/download (historical = v1)
    v1_id = doc["latest_version_id"]
    dl_v1 = await api_client.get(
        f"/api/v1/documents/{doc['id']}/versions/{v1_id}/download",
        headers=sa_headers,
    )
    assert dl_v1.status_code == 200
    assert dl_v1.content == _PDF_V1
    assert dl_v1.headers["X-Content-SHA256"] == hashlib.sha256(_PDF_V1).hexdigest()
