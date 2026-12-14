"""Live PostgreSQL 16 integration tests for Slice 7 two-stage document deletion (T014).

Verifies all 14 live-DB verification areas from `plan.md` & `quickstart.md` (`D1`–`D4`,
`Q1 = A`, `Q3 = A`, `FR-001`, `FR-003`–`FR-009`, `FR-012`, `FR-013`, `SC-001`–`SC-005`, `SC-007`):
1.  `D1` persona x endpoint matrix (`READ`, `WRITE` uploader, `GROUP_ADMIN`, malformed JSON/ID/query
    -> `403` + `AUTHZ_DENIED`; unauthenticated -> `401` + `AUTH_FAILURE`; zero DB/file mutation).
2.  Stage 1 isolation across every active surface (`404` on direct access, absent from lists/totals/
    unified search/advanced filters/Group Admin oversight; physical blobs intact; scrubbed audit).
3.  Stage 1 validation (`422`), double soft-delete conflict (`409`), unknown ID (`404`).
4.  Recycle Bin listing (`deleted_at DESC, id ASC`, pagination, joined fields, listing audit).
5.  Restore (`Q3 = A`) reactivation + SHA-256 download across all versions + post-rename/post-move
    System Tag rebuild (flush-before-rebuild) + `FOLDER_PATH_CHANGED` &
    `FOLDER_HAS_NO_GROUP_PERMISSIONS` warnings + `DOCUMENT_RESTORED` audit.
6.  Restore guards (`409 DOCUMENT_NOT_SOFT_DELETED`, `409 ORIGINAL_FOLDER_UNAVAILABLE`).
7.  Stage 2 purge preconditions (`ACTIVE` -> `409`, wrong confirmation -> `422` + audited `FAILED`,
    blank reason -> `422`, zero rows/files lost).
8.  Stage 2 immediate purge success (`Q1 = A`): `documents`, `document_versions`, and
    `document_system_tags` gone; owned blobs unlinked; separate byte-identical document & SHA-256
    download 100% intact; pre-existing + `DOCUMENT_PERMANENTLY_PURGED` audit rows 100% intact.
9.  Post-commit cleanup resilience (already-missing blob succeeds; injected unlink error counted
    in `blobs_failed` without rolling back committed purge/audit).
10. Fail-closed `503 AUDIT_UNAVAILABLE` fault-injection matrix across soft delete, Recycle Bin
    listing, restore, permanent purge, and non-admin `403` denial (zero DB/file mutation).
11. Database immutability preservation (`42501` for raw `UPDATE`/`DELETE` on active AND soft-deleted
    `document_versions` under both runtime and migration roles; routine refuses `ACTIVE` rows;
    `audit_logs` remains immutable after purge).
12. Migration `0003` schema & constraint assertions (5 nullable columns, CHECK enforcement, partial
    index `idx_documents_recycle_bin`, runtime EXECUTE grant only).
13. OpenAPI `30 paths / 37 operations` contract lock (hidden routes absent from schema yet
    registered; zero `DELETE` methods on `/documents/{id}` or `/versions`).
14. Concurrency races (`restore` vs `purge` and `upload_new_version` vs `soft-delete`).
"""

from __future__ import annotations

import asyncio
import hashlib
from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path
from typing import Any
from uuid import UUID, uuid4

import asyncpg
import httpx
import pytest
from app.application.audit_service import AuditService, AuditUnavailableError
from app.infrastructure.db.orm_models import (
    AuditLogORM,
    DocumentORM,
    DocumentSystemTagORM,
    DocumentVersionORM,
)
from app.infrastructure.db.session import DatabaseSessionManager
from app.infrastructure.storage.local_isolated import LocalIsolatedStorageBackend
from app.main import create_app
from sqlalchemy import func, select, text
from sqlalchemy.exc import DBAPIError, IntegrityError

_PDF_V1 = b"%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Slice7Version 1 >>\nendobj\n%%EOF\n"
_PDF_V2 = b"%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Slice7Version 2 >>\nendobj\n%%EOF\n"
_PDF_V1_SHA = hashlib.sha256(_PDF_V1).hexdigest()
_PDF_V2_SHA = hashlib.sha256(_PDF_V2).hexdigest()


def _blob_path(storage: LocalIsolatedStorageBackend, storage_key: str) -> Path:
    return storage.root_dir / storage_key


async def _setup_personas_and_two_version_doc(
    api_client: httpx.AsyncClient,
    auth_headers: Callable[..., dict[str, str]],
    seeded_super_admin_subject: str,
) -> dict[str, Any]:
    """Seed Super Admin, Group Admin, WRITE uploader, READ user, folder tree A/B, and 2-ver doc."""
    sa_headers = auth_headers(seeded_super_admin_subject)

    async def _create_user(sub: str, username: str, display: str) -> dict[str, Any]:
        resp = await api_client.post(
            "/api/v1/admin/users",
            headers=sa_headers,
            json={
                "external_subject": sub,
                "username": username,
                "display_name": display,
                "is_super_admin": False,
            },
        )
        assert resp.status_code == 201, resp.text
        return resp.json()  # type: ignore[no-any-return]

    ga_user = await _create_user("sub-s7-ga", "s7_ga", "مدیر گروه تست")
    writer_user = await _create_user("sub-s7-writer", "s7_writer", "کاربر بارگذار")
    reader_user = await _create_user("sub-s7-reader", "s7_reader", "کاربر خواننده")

    group_resp = await api_client.post(
        "/api/v1/admin/groups",
        headers=sa_headers,
        json={"name": "گروه مالی برش هفت", "group_admin_user_id": ga_user["id"]},
    )
    assert group_resp.status_code == 201, group_resp.text
    group = group_resp.json()

    read_group_resp = await api_client.post(
        "/api/v1/admin/groups",
        headers=sa_headers,
        json={"name": "گروه خواندن برش هفت"},
    )
    assert read_group_resp.status_code == 201, read_group_resp.text
    read_group = read_group_resp.json()

    for gid, uid in (
        (group["id"], writer_user["id"]),
        (read_group["id"], reader_user["id"]),
    ):
        mem = await api_client.post(
            f"/api/v1/admin/groups/{gid}/members",
            headers=sa_headers,
            json={"user_id": uid},
        )
        assert mem.status_code == 201, mem.text

    folder_a_resp = await api_client.post(
        "/api/v1/admin/folders",
        headers=sa_headers,
        json={"name": "آرشیو مالی", "parent_id": None},
    )
    assert folder_a_resp.status_code == 201, folder_a_resp.text
    folder_a = folder_a_resp.json()

    folder_b_resp = await api_client.post(
        "/api/v1/admin/folders",
        headers=sa_headers,
        json={"name": "قراردادهای ۱۴۰۳", "parent_id": folder_a["id"]},
    )
    assert folder_b_resp.status_code == 201, folder_b_resp.text
    folder_b = folder_b_resp.json()

    for gid, level in ((group["id"], "WRITE"), (read_group["id"], "READ")):
        perm = await api_client.put(
            f"/api/v1/admin/folders/{folder_a['id']}/permissions/{gid}",
            headers=sa_headers,
            json={"permission_level": level},
        )
        assert perm.status_code == 200, perm.text

    writer_headers = auth_headers("sub-s7-writer")
    ga_headers = auth_headers("sub-s7-ga")
    reader_headers = auth_headers("sub-s7-reader")

    upload_resp = await api_client.post(
        f"/api/v1/folders/{folder_b['id']}/documents",
        headers=writer_headers,
        files={"file": ("contract_v1.pdf", _PDF_V1, "application/pdf")},
        data={
            "document_number": "S7-DOC-100",
            "document_date": "1403/06/15",
            "document_date_calendar": "jalali",
            "document_source": "اداره کل مالی",
            "classification_level": "CONFIDENTIAL",
            "description": "سند آزمایشی برش هفت",
        },
    )
    assert upload_resp.status_code == 201, upload_resp.text
    doc = upload_resp.json()

    v2_resp = await api_client.post(
        f"/api/v1/documents/{doc['id']}/versions",
        headers=writer_headers,
        files={"file": ("contract_v2.pdf", _PDF_V2, "application/pdf")},
        data={"expected_version": "1"},
    )
    assert v2_resp.status_code == 201, v2_resp.text

    return {
        "sa_headers": sa_headers,
        "ga_headers": ga_headers,
        "writer_headers": writer_headers,
        "reader_headers": reader_headers,
        "group": group,
        "read_group": read_group,
        "folder_a": folder_a,
        "folder_b": folder_b,
        "doc": doc,
    }


def test_slice7_openapi_contract_lock_30_37_and_hidden_routes() -> None:
    """Area 13: Public OpenAPI stays 30/37; 4 hidden lifecycle routes registered; zero DELETE."""
    app = create_app()
    schema = app.openapi()
    paths = schema["paths"]
    http_methods = {"get", "post", "put", "patch", "delete"}
    op_count = sum(len(set(body.keys()) & http_methods) for body in paths.values())

    assert len(paths) == 30
    assert op_count == 37

    assert "delete" not in paths["/api/v1/documents/{document_id}"]
    assert "delete" not in paths["/api/v1/documents/{document_id}/versions"]

    hidden_paths = {
        "/api/v1/admin/documents/recycle-bin",
        "/api/v1/admin/documents/{document_id}/soft-delete",
        "/api/v1/admin/documents/{document_id}/restore",
        "/api/v1/admin/documents/{document_id}/permanent-purge",
    }
    for hidden_path in hidden_paths:
        assert hidden_path not in paths

    registered: set[tuple[str, tuple[str, ...], bool]] = set()
    for route in app.routes:
        if hasattr(route, "effective_route_contexts"):
            for ctx in route.effective_route_contexts():
                if ctx.path in hidden_paths:
                    registered.add(
                        (
                            ctx.path,
                            tuple(sorted(ctx.methods or set())),
                            bool(ctx.include_in_schema),
                        )
                    )
        elif getattr(route, "path", None) in hidden_paths:
            registered.add(
                (
                    str(getattr(route, "path", "")),
                    tuple(sorted(getattr(route, "methods", set()) or set())),
                    bool(getattr(route, "include_in_schema", True)),
                )
            )
    assert ("/api/v1/admin/documents/recycle-bin", ("GET",), False) in registered
    assert ("/api/v1/admin/documents/{document_id}/soft-delete", ("POST",), False) in registered
    assert ("/api/v1/admin/documents/{document_id}/restore", ("POST",), False) in registered
    assert ("/api/v1/admin/documents/{document_id}/permanent-purge", ("POST",), False) in registered


class TestSlice7DocumentLifecycleIntegration:
    @pytest.mark.asyncio
    async def test_d1_non_super_admin_and_unauthenticated_matrix(
        self,
        api_client: httpx.AsyncClient,
        auth_headers: Callable[..., dict[str, str]],
        seeded_super_admin_subject: str,
        runtime_db_manager: DatabaseSessionManager,
        local_storage: LocalIsolatedStorageBackend,
    ) -> None:
        """Area 1: READ, WRITE uploader, GROUP_ADMIN always get 403+AUTHZ_DENIED; unauth -> 401."""
        env = await _setup_personas_and_two_version_doc(
            api_client, auth_headers, seeded_super_admin_subject
        )
        doc_id = env["doc"]["id"]

        async with runtime_db_manager.session() as sess:
            before_keys = list(
                (
                    await sess.execute(
                        select(DocumentVersionORM.storage_key).where(
                            DocumentVersionORM.document_id == UUID(doc_id)
                        )
                    )
                )
                .scalars()
                .all()
            )
        assert len(before_keys) == 2

        # Unauthenticated calls -> 401 UNAUTHORIZED
        for method, url in (
            ("POST", f"/api/v1/admin/documents/{doc_id}/soft-delete"),
            ("GET", "/api/v1/admin/documents/recycle-bin"),
            ("POST", f"/api/v1/admin/documents/{doc_id}/restore"),
            ("POST", f"/api/v1/admin/documents/{doc_id}/permanent-purge"),
        ):
            resp = await api_client.request(method, url)
            assert resp.status_code == 401
            assert resp.json()["code"] == "UNAUTHORIZED"

        # Non-Super-Admin personas x all 4 endpoints + malformed JSON / malformed UUID / bad query
        for headers in (env["reader_headers"], env["writer_headers"], env["ga_headers"]):
            r1 = await api_client.post(
                f"/api/v1/admin/documents/{doc_id}/soft-delete",
                headers=headers,
                json={"reason": "تلاش غیرمجاز"},
            )
            assert r1.status_code == 403 and r1.json()["code"] == "FORBIDDEN"

            r2 = await api_client.get(
                "/api/v1/admin/documents/recycle-bin?page=abc&page_size=999",
                headers=headers,
            )
            assert r2.status_code == 403 and r2.json()["code"] == "FORBIDDEN"

            r3 = await api_client.post(
                "/api/v1/admin/documents/not-a-uuid/restore",
                headers={**headers, "Content-Type": "application/json"},
                content=b"{malformed-json",
            )
            assert r3.status_code == 403 and r3.json()["code"] == "FORBIDDEN"

            r4 = await api_client.post(
                f"/api/v1/admin/documents/{doc_id}/permanent-purge",
                headers={**headers, "Content-Type": "application/json"},
                content=b"not even json",
            )
            assert r4.status_code == 403 and r4.json()["code"] == "FORBIDDEN"

        # Verify AUTHZ_DENIED audit entries and zero state/blob changes
        async with runtime_db_manager.session() as sess:
            denied_rows = (
                await sess.execute(
                    select(AuditLogORM).where(AuditLogORM.action_type == "AUTHZ_DENIED")
                )
            ).scalars().all()
            denied_actions = {r.safe_details.get("denied_action") for r in denied_rows}
            assert {
                "ADMIN_DOCUMENT_SOFT_DELETE",
                "ADMIN_DOCUMENT_RECYCLE_BIN_LIST",
                "ADMIN_DOCUMENT_RESTORE",
                "ADMIN_DOCUMENT_PERMANENT_PURGE",
            }.issubset(denied_actions)
            assert len(denied_rows) >= 12
            assert all(
                r.outcome == "DENIED" and r.safe_details.get("http_status") == 403
                for r in denied_rows
            )

            doc_row = (
                await sess.execute(select(DocumentORM).where(DocumentORM.id == UUID(doc_id)))
            ).scalar_one()
            assert doc_row.lifecycle_status == "ACTIVE"
            assert doc_row.deleted_at is None

        for key in before_keys:
            assert _blob_path(local_storage, key).exists()

    @pytest.mark.asyncio
    async def test_stage1_soft_delete_isolation_validation_and_recycle_bin(
        self,
        api_client: httpx.AsyncClient,
        auth_headers: Callable[..., dict[str, str]],
        seeded_super_admin_subject: str,
        runtime_db_manager: DatabaseSessionManager,
        local_storage: LocalIsolatedStorageBackend,
    ) -> None:
        """Areas 2, 3 & 4: Stage 1 isolation, validation/conflicts, Recycle Bin order & audit."""
        env = await _setup_personas_and_two_version_doc(
            api_client, auth_headers, seeded_super_admin_subject
        )
        sa = env["sa_headers"]
        writer = env["writer_headers"]
        ga = env["ga_headers"]
        doc_id = env["doc"]["id"]
        group_id = env["group"]["id"]
        folder_a_id = env["folder_a"]["id"]

        # Validation failures -> 422
        for bad_body in ({"reason": ""}, {"reason": "   "}, {"reason": "ا" * 501}, {"extra": 1}):
            resp = await api_client.post(
                f"/api/v1/admin/documents/{doc_id}/soft-delete",
                headers=sa,
                json=bad_body,
            )
            assert resp.status_code == 422
            assert resp.json()["code"] == "VALIDATION_ERROR"

        # Unknown UUID -> 404 (Super Admin only)
        missing = await api_client.post(
            f"/api/v1/admin/documents/{uuid4()}/soft-delete",
            headers=sa,
            json={"reason": "بررسی وجود سند"},
        )
        assert missing.status_code == 404
        assert missing.json()["code"] == "NOT_FOUND"

        # Capture blob keys before Stage 1
        async with runtime_db_manager.session() as sess:
            keys = list(
                (
                    await sess.execute(
                        select(DocumentVersionORM.storage_key).where(
                            DocumentVersionORM.document_id == UUID(doc_id)
                        )
                    )
                )
                .scalars()
                .all()
            )
        assert len(keys) == 2

        # Execute valid Stage 1 soft delete with accidental secret in reason -> scrubbed
        secret_reason = "حذف اشتباهی Bearer eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJ0ZXN0In0.sig123456"
        sd_resp = await api_client.post(
            f"/api/v1/admin/documents/{doc_id}/soft-delete",
            headers=sa,
            json={"reason": secret_reason},
        )
        assert sd_resp.status_code == 200, sd_resp.text
        sd_body = sd_resp.json()
        assert sd_body["id"] == doc_id
        assert sd_body["version_count"] == 2
        assert sd_body["folder_path"] == "آرشیو مالی / قراردادهای ۱۴۰۳"
        assert "eyJhbGci" not in sd_body["deletion_reason"]
        assert "[REDACTED]" in sd_body["deletion_reason"]
        original_deleted_at = sd_body["deleted_at"]

        # Double soft delete -> 409 DOCUMENT_ALREADY_SOFT_DELETED, preserves deleted_at
        dup = await api_client.post(
            f"/api/v1/admin/documents/{doc_id}/soft-delete",
            headers=sa,
            json={"reason": "دوباره"},
        )
        assert dup.status_code == 409
        assert dup.json()["code"] == "DOCUMENT_ALREADY_SOFT_DELETED"

        # Complete isolation from all active listings, search, Group Admin, and direct endpoints
        for h in (sa, writer):
            listed = await api_client.get("/api/v1/documents", headers=h)
            assert listed.status_code == 200
            assert listed.json()["items"] == []
            assert listed.json()["pagination"]["total_items"] == 0

            searched = await api_client.get("/api/v1/documents?q=S7-DOC-100", headers=h)
            assert searched.status_code == 200
            assert searched.json()["items"] == []

            filtered = await api_client.get(
                "/api/v1/documents?document_number=S7-DOC-100&classification_level=CONFIDENTIAL",
                headers=h,
            )
            assert filtered.status_code == 200
            assert filtered.json()["items"] == []

        ga_docs = await api_client.get(
            f"/api/v1/group-admin/groups/{group_id}/documents", headers=ga
        )
        assert ga_docs.status_code == 200
        assert ga_docs.json()["items"] == []

        for method, url, kwargs in (
            ("GET", f"/api/v1/documents/{doc_id}", {"headers": sa}),
            ("GET", f"/api/v1/documents/{doc_id}/versions", {"headers": sa}),
            ("GET", f"/api/v1/documents/{doc_id}/download", {"headers": sa}),
            (
                "GET",
                f"/api/v1/documents/{doc_id}/versions/{env['doc']['latest_version_id']}/download",
                {"headers": sa},
            ),
            (
                "PATCH",
                f"/api/v1/documents/{doc_id}/metadata",
                {"headers": sa, "json": {"description": "جدید"}},
            ),
            (
                "PATCH",
                f"/api/v1/admin/documents/{doc_id}/move",
                {"headers": sa, "json": {"target_folder_id": folder_a_id}},
            ),
            (
                "POST",
                f"/api/v1/documents/{doc_id}/versions",
                {
                    "headers": sa,
                    "files": {"file": ("v3.pdf", _PDF_V1, "application/pdf")},
                    "data": {"expected_version": "2"},
                },
            ),
        ):
            r = await api_client.request(method, url, **kwargs)
            assert r.status_code == 404, f"{method} {url} -> {r.status_code} {r.text}"

        # Physical blobs remain intact on disk
        for key in keys:
            assert _blob_path(local_storage, key).exists()

        # Recycle Bin listing & pagination validation
        bad_page = await api_client.get(
            "/api/v1/admin/documents/recycle-bin?page=0&page_size=200", headers=sa
        )
        assert bad_page.status_code == 422

        rb = await api_client.get(
            "/api/v1/admin/documents/recycle-bin?page=1&page_size=20", headers=sa
        )
        assert rb.status_code == 200, rb.text
        rb_data = rb.json()
        assert rb_data["pagination"]["total_items"] == 1
        assert rb_data["items"][0]["id"] == doc_id
        assert rb_data["items"][0]["deleted_at"] == original_deleted_at
        assert rb_data["items"][0]["deleted_by_display_name"] == "مدیر ارشد سامانه"

        # Add and soft-delete a second document to verify newest-first order & pagination
        doc2_resp = await api_client.post(
            f"/api/v1/folders/{env['folder_b']['id']}/documents",
            headers=writer,
            files={"file": ("second_doc.pdf", _PDF_V1, "application/pdf")},
            data={
                "document_number": "S7-DOC-101",
                "document_date": "1403/06/17",
                "document_date_calendar": "jalali",
                "document_source": "اداره کل مالی",
                "classification_level": "PUBLIC",
            },
        )
        assert doc2_resp.status_code == 201
        doc2_id = doc2_resp.json()["id"]
        sd2 = await api_client.post(
            f"/api/v1/admin/documents/{doc2_id}/soft-delete",
            headers=sa,
            json={"reason": "دومین سند سطل بازیافت"},
        )
        assert sd2.status_code == 200

        rb_p1 = await api_client.get(
            "/api/v1/admin/documents/recycle-bin?page=1&page_size=1", headers=sa
        )
        rb_p2 = await api_client.get(
            "/api/v1/admin/documents/recycle-bin?page=2&page_size=1", headers=sa
        )
        assert rb_p1.status_code == 200 and rb_p2.status_code == 200
        assert rb_p1.json()["pagination"]["total_items"] == 2
        assert rb_p1.json()["pagination"]["total_pages"] == 2
        assert rb_p1.json()["items"][0]["id"] == doc2_id
        assert rb_p2.json()["items"][0]["id"] == doc_id

        async with runtime_db_manager.session() as sess:
            sd_audits = (
                await sess.execute(
                    select(AuditLogORM).where(
                        AuditLogORM.action_type == "DOCUMENT_SOFT_DELETED",
                        AuditLogORM.outcome == "SUCCESS",
                    )
                )
            ).scalars().all()
            assert len(sd_audits) == 2
            doc1_audit = next(a for a in sd_audits if a.target_id == UUID(doc_id))
            assert doc1_audit.safe_details["document_number"] == "S7-DOC-100"
            assert "eyJhbGci" not in doc1_audit.safe_details["operation_reason"]

            rb_audits = (
                await sess.execute(
                    select(AuditLogORM).where(
                        AuditLogORM.action_type == "DOCUMENT_LIST_SEARCH",
                    )
                )
            ).scalars().all()
            assert any(
                a.safe_details.get("detail_note") == "Super Admin Recycle Bin listing"
                for a in rb_audits
            )

    @pytest.mark.asyncio
    async def test_restore_with_rename_move_retag_warnings_and_guards(
        self,
        api_client: httpx.AsyncClient,
        auth_headers: Callable[..., dict[str, str]],
        seeded_super_admin_subject: str,
        runtime_db_manager: DatabaseSessionManager,
        migration_db_manager: DatabaseSessionManager,
    ) -> None:
        """Areas 5 & 6: Q3=A Restore flush-before-retag, warnings, SHA-256 download, and 409s."""
        env = await _setup_personas_and_two_version_doc(
            api_client, auth_headers, seeded_super_admin_subject
        )
        sa = env["sa_headers"]
        doc_id = env["doc"]["id"]
        folder_a_id = env["folder_a"]["id"]
        folder_b_id = env["folder_b"]["id"]

        # Restore on ACTIVE document -> 409 DOCUMENT_NOT_SOFT_DELETED
        active_restore = await api_client.post(
            f"/api/v1/admin/documents/{doc_id}/restore", headers=sa
        )
        assert active_restore.status_code == 409
        assert active_restore.json()["code"] == "DOCUMENT_NOT_SOFT_DELETED"

        # Soft delete first
        sd = await api_client.post(
            f"/api/v1/admin/documents/{doc_id}/soft-delete",
            headers=sa,
            json={"reason": "آزمون بازیابی"},
        )
        assert sd.status_code == 200

        # Defensive guard: if original folder has deleted_at set -> 409 ORIGINAL_FOLDER_UNAVAILABLE
        async with migration_db_manager.session() as mig:
            await mig.execute(
                text("UPDATE folders SET deleted_at = :ts WHERE id = :fid"),
                {"ts": datetime.now(tz=UTC), "fid": UUID(folder_b_id)},
            )
            await mig.commit()

        unavail = await api_client.post(
            f"/api/v1/admin/documents/{doc_id}/restore", headers=sa, json={"note": "تلاش"}
        )
        assert unavail.status_code == 409
        assert unavail.json()["code"] == "ORIGINAL_FOLDER_UNAVAILABLE"

        # Re-enable folder_b, then rename folder_a, move folder_b under new root, and revoke grants
        async with migration_db_manager.session() as mig:
            await mig.execute(
                text("UPDATE folders SET deleted_at = NULL WHERE id = :fid"),
                {"fid": UUID(folder_b_id)},
            )
            await mig.commit()

        new_root_resp = await api_client.post(
            "/api/v1/admin/folders",
            headers=sa,
            json={"name": "بایگانی کلان", "parent_id": None},
        )
        assert new_root_resp.status_code == 201
        new_root_id = new_root_resp.json()["id"]

        rename_resp = await api_client.patch(
            f"/api/v1/admin/folders/{folder_b_id}",
            headers=sa,
            json={"name": "قراردادهای بازنگری‌شده", "parent_id": new_root_id},
        )
        assert rename_resp.status_code == 200, rename_resp.text

        # Revoke both group permissions on folder_a (new_root has zero grants too)
        for gid in (env["group"]["id"], env["read_group"]["id"]):
            rev = await api_client.delete(
                f"/api/v1/admin/folders/{folder_a_id}/permissions/{gid}", headers=sa
            )
            assert rev.status_code == 204

        # Restore with omitted body works too; let's test with a note
        restored = await api_client.post(
            f"/api/v1/admin/documents/{doc_id}/restore",
            headers=sa,
            json={"note": "تأیید مدیر ارشد برای بازگردانی"},
        )
        assert restored.status_code == 200, restored.text
        r_body = restored.json()
        assert r_body["document"]["id"] == doc_id
        assert r_body["document"]["effective_permission"] == "ADMIN"
        assert r_body["document"]["system_tags"] == ["بایگانی کلان", "قراردادهای بازنگری‌شده"]
        assert set(r_body["warnings"]) == {
            "FOLDER_PATH_CHANGED",
            "FOLDER_HAS_NO_GROUP_PERMISSIONS",
        }

        # Verify Recycle Bin empty, doc searchable, and both versions pass SHA-256 download
        rb = await api_client.get("/api/v1/admin/documents/recycle-bin", headers=sa)
        assert rb.status_code == 200 and rb.json()["pagination"]["total_items"] == 0

        search = await api_client.get(
            "/api/v1/documents?q=قراردادهای بازنگری‌شده", headers=sa
        )
        assert search.status_code == 200
        assert [i["id"] for i in search.json()["items"]] == [doc_id]

        dl_v1 = await api_client.get(
            f"/api/v1/documents/{doc_id}/versions/{env['doc']['latest_version_id']}/download",
            headers=sa,
        )
        dl_v2 = await api_client.get(f"/api/v1/documents/{doc_id}/download", headers=sa)
        assert dl_v1.status_code == 200 and hashlib.sha256(dl_v1.content).hexdigest() == _PDF_V1_SHA
        assert dl_v2.status_code == 200 and hashlib.sha256(dl_v2.content).hexdigest() == _PDF_V2_SHA

        async with runtime_db_manager.session() as sess:
            doc_row = (
                await sess.execute(select(DocumentORM).where(DocumentORM.id == UUID(doc_id)))
            ).scalar_one()
            assert doc_row.lifecycle_status == "ACTIVE"
            assert doc_row.deleted_at is None
            assert doc_row.deleted_by_user_id is None
            assert doc_row.deletion_reason is None
            assert doc_row.deleted_folder_path_snapshot is None
            assert doc_row.restored_at is not None
            assert doc_row.restored_by_user_id is not None

            rest_audit = (
                await sess.execute(
                    select(AuditLogORM).where(
                        AuditLogORM.action_type == "DOCUMENT_RESTORED",
                        AuditLogORM.outcome == "SUCCESS",
                    )
                )
            ).scalar_one()
            assert rest_audit.safe_details["folder_path_changed"] is True
            assert rest_audit.safe_details["folder_has_group_grants"] is False

    @pytest.mark.asyncio
    async def test_stage2_purge_preconditions_immediate_execution_sibling_and_audit_retention(
        self,
        api_client: httpx.AsyncClient,
        auth_headers: Callable[..., dict[str, str]],
        seeded_super_admin_subject: str,
        runtime_db_manager: DatabaseSessionManager,
        local_storage: LocalIsolatedStorageBackend,
    ) -> None:
        """Areas 7 & 8: Stage 2 preconditions, Q1=A immediate purge, sibling & audit intact."""
        env = await _setup_personas_and_two_version_doc(
            api_client, auth_headers, seeded_super_admin_subject
        )
        sa = env["sa_headers"]
        writer = env["writer_headers"]
        doc1_id = env["doc"]["id"]
        folder_b_id = env["folder_b"]["id"]

        # Upload a byte-identical sibling document DOC-2 (same SHA-256 as DOC-1 v2)
        sib_resp = await api_client.post(
            f"/api/v1/folders/{folder_b_id}/documents",
            headers=writer,
            files={"file": ("sibling_same_bytes.pdf", _PDF_V2, "application/pdf")},
            data={
                "document_number": "S7-DOC-200",
                "document_date": "1403/06/16",
                "document_date_calendar": "jalali",
                "document_source": "اداره کل مالی",
                "classification_level": "INTERNAL",
            },
        )
        assert sib_resp.status_code == 201
        doc2_id = sib_resp.json()["id"]

        # Purge on ACTIVE document -> 409 DOCUMENT_NOT_SOFT_DELETED
        active_purge = await api_client.post(
            f"/api/v1/admin/documents/{doc1_id}/permanent-purge",
            headers=sa,
            json={"reason": "امحا", "confirm_document_number": "S7-DOC-100"},
        )
        assert active_purge.status_code == 409
        assert active_purge.json()["code"] == "DOCUMENT_NOT_SOFT_DELETED"

        # Stage 1 soft delete
        sd = await api_client.post(
            f"/api/v1/admin/documents/{doc1_id}/soft-delete",
            headers=sa,
            json={"reason": "انتقال برای امحای آزمایشی"},
        )
        assert sd.status_code == 200

        # Snapshot blob keys for DOC-1 and DOC-2
        async with runtime_db_manager.session() as sess:
            doc1_keys = list(
                (
                    await sess.execute(
                        select(DocumentVersionORM.storage_key).where(
                            DocumentVersionORM.document_id == UUID(doc1_id)
                        )
                    )
                )
                .scalars()
                .all()
            )
            doc2_keys = list(
                (
                    await sess.execute(
                        select(DocumentVersionORM.storage_key).where(
                            DocumentVersionORM.document_id == UUID(doc2_id)
                        )
                    )
                )
                .scalars()
                .all()
            )
        assert len(doc1_keys) == 2 and len(doc2_keys) == 1

        # Wrong confirmation (case diff, substring) and blank reason -> 422, zero data loss
        for bad_payload in (
            {"reason": "امحا", "confirm_document_number": "s7-doc-100"},
            {"reason": "امحا", "confirm_document_number": "S7-DOC"},
            {"reason": "   ", "confirm_document_number": "S7-DOC-100"},
        ):
            bad = await api_client.post(
                f"/api/v1/admin/documents/{doc1_id}/permanent-purge",
                headers=sa,
                json=bad_payload,
            )
            assert bad.status_code == 422
            assert bad.json()["code"] == "VALIDATION_ERROR"

        for key in doc1_keys:
            assert _blob_path(local_storage, key).exists()

        # Immediate valid Stage 2 permanent purge (Q1 = A, zero waiting period)
        purge = await api_client.post(
            f"/api/v1/admin/documents/{doc1_id}/permanent-purge",
            headers=sa,
            json={
                "reason": "پایان دوره نگهداری طبق دستور کتبی",
                "confirm_document_number": "  S7-DOC-100  ",
            },
        )
        assert purge.status_code == 200, purge.text
        p_body = purge.json()
        assert p_body == {
            "document_id": doc1_id,
            "document_number": "S7-DOC-100",
            "purged_version_count": 2,
            "blobs_removed": 2,
            "blobs_retained_shared": 0,
            "blobs_failed": 0,
        }

        # DB rows for DOC-1 completely gone; audit trail 100% intact
        async with runtime_db_manager.session() as sess:
            assert (
                await sess.execute(select(DocumentORM).where(DocumentORM.id == UUID(doc1_id)))
            ).scalar_one_or_none() is None
            assert (
                await sess.execute(
                    select(func.count())
                    .select_from(DocumentVersionORM)
                    .where(DocumentVersionORM.document_id == UUID(doc1_id))
                )
            ).scalar_one() == 0
            assert (
                await sess.execute(
                    select(func.count())
                    .select_from(DocumentSystemTagORM)
                    .where(DocumentSystemTagORM.document_id == UUID(doc1_id))
                )
            ).scalar_one() == 0

            audit_actions = list(
                (
                    await sess.execute(
                        select(AuditLogORM.action_type).where(
                            AuditLogORM.target_id == UUID(doc1_id)
                        )
                    )
                )
                .scalars()
                .all()
            )
            assert "DOCUMENT_UPLOAD" in audit_actions
            assert "DOCUMENT_SOFT_DELETED" in audit_actions
            assert "DOCUMENT_PERMANENTLY_PURGED" in audit_actions

        # DOC-1 blobs unlinked; DOC-2 blob & verified SHA-256 download 100% intact
        for key in doc1_keys:
            assert not _blob_path(local_storage, key).exists()
        assert _blob_path(local_storage, doc2_keys[0]).exists()

        dl_sib = await api_client.get(f"/api/v1/documents/{doc2_id}/download", headers=sa)
        assert dl_sib.status_code == 200
        assert hashlib.sha256(dl_sib.content).hexdigest() == _PDF_V2_SHA

        # Subsequent calls on purged UUID -> 404 for Super Admin
        again = await api_client.post(
            f"/api/v1/admin/documents/{doc1_id}/permanent-purge",
            headers=sa,
            json={"reason": "تکرار", "confirm_document_number": "S7-DOC-100"},
        )
        assert again.status_code == 404

    @pytest.mark.asyncio
    async def test_post_commit_cleanup_missing_file_and_io_failure_isolation(
        self,
        api_client: httpx.AsyncClient,
        auth_headers: Callable[..., dict[str, str]],
        seeded_super_admin_subject: str,
        runtime_db_manager: DatabaseSessionManager,
        local_storage: LocalIsolatedStorageBackend,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        """Area 9: Missing blob succeeds; single-blob I/O failure is isolated after DB commit."""
        env = await _setup_personas_and_two_version_doc(
            api_client, auth_headers, seeded_super_admin_subject
        )
        sa = env["sa_headers"]
        doc_id = env["doc"]["id"]

        sd = await api_client.post(
            f"/api/v1/admin/documents/{doc_id}/soft-delete",
            headers=sa,
            json={"reason": "آزمون تاب‌آوری پاک‌سازی فایل"},
        )
        assert sd.status_code == 200

        async with runtime_db_manager.session() as sess:
            keys = list(
                (
                    await sess.execute(
                        select(DocumentVersionORM.storage_key)
                        .where(DocumentVersionORM.document_id == UUID(doc_id))
                        .order_by(DocumentVersionORM.version_number.asc())
                    )
                )
                .scalars()
                .all()
            )
        assert len(keys) == 2

        # Pre-remove v1 on disk (missing file) and inject OSError on v2 unlink
        _blob_path(local_storage, keys[0]).unlink()
        original_delete = local_storage.delete_blob

        async def _flaky_delete(storage_key: str) -> None:
            if storage_key == keys[1]:
                raise OSError("Simulated disk permission glitch")
            await original_delete(storage_key)

        monkeypatch.setattr(local_storage, "delete_blob", _flaky_delete)

        purge = await api_client.post(
            f"/api/v1/admin/documents/{doc_id}/permanent-purge",
            headers=sa,
            json={"reason": "امحا با خطای دیسک", "confirm_document_number": "S7-DOC-100"},
        )
        assert purge.status_code == 200, purge.text
        body = purge.json()
        assert body["purged_version_count"] == 2
        assert body["blobs_removed"] == 1
        assert body["blobs_failed"] == 1

        # Purge & audit remain durably committed
        async with runtime_db_manager.session() as sess:
            assert (
                await sess.execute(select(DocumentORM).where(DocumentORM.id == UUID(doc_id)))
            ).scalar_one_or_none() is None
            assert (
                await sess.execute(
                    select(AuditLogORM).where(
                        AuditLogORM.target_id == UUID(doc_id),
                        AuditLogORM.action_type == "DOCUMENT_PERMANENTLY_PURGED",
                        AuditLogORM.outcome == "SUCCESS",
                    )
                )
            ).scalar_one_or_none() is not None

    @pytest.mark.asyncio
    async def test_fail_closed_503_audit_unavailable_matrix(
        self,
        api_client: httpx.AsyncClient,
        auth_headers: Callable[..., dict[str, str]],
        seeded_super_admin_subject: str,
        runtime_db_manager: DatabaseSessionManager,
        local_storage: LocalIsolatedStorageBackend,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        """Area 10: Every Slice 7 endpoint fails closed with 503 and zero DB/blob mutation."""
        env = await _setup_personas_and_two_version_doc(
            api_client, auth_headers, seeded_super_admin_subject
        )
        sa = env["sa_headers"]
        reader = env["reader_headers"]
        doc_id = env["doc"]["id"]

        async with runtime_db_manager.session() as sess:
            keys = list(
                (
                    await sess.execute(
                        select(DocumentVersionORM.storage_key).where(
                            DocumentVersionORM.document_id == UUID(doc_id)
                        )
                    )
                )
                .scalars()
                .all()
            )

        async def _boom(*_args: Any, **_kwargs: Any) -> Any:
            raise AuditUnavailableError("Injected audit outage")

        # 1) Soft delete fails closed -> 503, doc stays ACTIVE
        with monkeypatch.context() as mp:
            mp.setattr(AuditService, "record_in_transaction", _boom)
            r = await api_client.post(
                f"/api/v1/admin/documents/{doc_id}/soft-delete",
                headers=sa,
                json={"reason": "خرابی ممیزی"},
            )
            assert r.status_code == 503 and r.json()["code"] == "AUDIT_UNAVAILABLE"

        async with runtime_db_manager.session() as sess:
            doc_row = (
                await sess.execute(select(DocumentORM).where(DocumentORM.id == UUID(doc_id)))
            ).scalar_one()
            assert doc_row.lifecycle_status == "ACTIVE" and doc_row.deleted_at is None

        # Perform legitimate Stage 1 soft delete so we can test Recycle Bin, Restore, Purge, 403
        ok_sd = await api_client.post(
            f"/api/v1/admin/documents/{doc_id}/soft-delete",
            headers=sa,
            json={"reason": "انتقال عادی"},
        )
        assert ok_sd.status_code == 200

        # 2) Recycle Bin listing + non-admin 403 denial fail closed -> 503
        with monkeypatch.context() as mp:
            mp.setattr(AuditService, "record_and_commit", _boom)
            r_rb = await api_client.get("/api/v1/admin/documents/recycle-bin", headers=sa)
            assert r_rb.status_code == 503 and r_rb.json()["code"] == "AUDIT_UNAVAILABLE"

            r_deny = await api_client.get("/api/v1/admin/documents/recycle-bin", headers=reader)
            assert r_deny.status_code == 503 and r_deny.json()["code"] == "AUDIT_UNAVAILABLE"

        # 3) Restore + Purge fail closed -> 503, doc & versions stay SOFT_DELETED, 0 blobs lost
        with monkeypatch.context() as mp:
            mp.setattr(AuditService, "record_in_transaction", _boom)
            r_rest = await api_client.post(
                f"/api/v1/admin/documents/{doc_id}/restore", headers=sa
            )
            assert r_rest.status_code == 503 and r_rest.json()["code"] == "AUDIT_UNAVAILABLE"

            r_purge = await api_client.post(
                f"/api/v1/admin/documents/{doc_id}/permanent-purge",
                headers=sa,
                json={"reason": "خرابی ممیزی امحا", "confirm_document_number": "S7-DOC-100"},
            )
            assert r_purge.status_code == 503 and r_purge.json()["code"] == "AUDIT_UNAVAILABLE"

        async with runtime_db_manager.session() as sess:
            doc_row = (
                await sess.execute(select(DocumentORM).where(DocumentORM.id == UUID(doc_id)))
            ).scalar_one()
            assert doc_row.lifecycle_status == "SOFT_DELETED"
            v_count = (
                await sess.execute(
                    select(func.count())
                    .select_from(DocumentVersionORM)
                    .where(DocumentVersionORM.document_id == UUID(doc_id))
                )
            ).scalar_one()
            assert v_count == 2
        for key in keys:
            assert _blob_path(local_storage, key).exists()

    @pytest.mark.asyncio
    async def test_immutability_42501_and_schema_0003_invariants(
        self,
        api_client: httpx.AsyncClient,
        auth_headers: Callable[..., dict[str, str]],
        seeded_super_admin_subject: str,
        runtime_db_manager: DatabaseSessionManager,
        migration_db_manager: DatabaseSessionManager,
    ) -> None:
        """Areas 11 & 12: 42501 preserved on active & soft-deleted rows; 0003 schema verified."""
        env = await _setup_personas_and_two_version_doc(
            api_client, auth_headers, seeded_super_admin_subject
        )
        sa = env["sa_headers"]
        doc_id = UUID(env["doc"]["id"])

        async with runtime_db_manager.session() as sess:
            ver_id = (
                await sess.execute(
                    select(DocumentVersionORM.id)
                    .where(DocumentVersionORM.document_id == doc_id)
                    .limit(1)
                )
            ).scalar_one()

        # Routine refuses ACTIVE document with P0001
        async with runtime_db_manager.session() as sess:
            with pytest.raises(DBAPIError) as exc_info:
                await sess.execute(
                    text("SELECT public.purge_soft_deleted_document(:id)"), {"id": doc_id}
                )
            assert getattr(exc_info.value.orig.__cause__, "sqlstate", None) == "P0001"
            await sess.rollback()

        # Soft-delete the document, then verify raw UPDATE/DELETE still raises 42501 for both roles
        sd = await api_client.post(
            f"/api/v1/admin/documents/{doc_id}/soft-delete",
            headers=sa,
            json={"reason": "تست تغییرناپذیری نسخه‌ها"},
        )
        assert sd.status_code == 200

        for manager in (runtime_db_manager, migration_db_manager):
            for stmt in (
                text("UPDATE document_versions SET size_bytes = 123 WHERE id = :id"),
                text("DELETE FROM document_versions WHERE id = :id"),
            ):
                async with manager.session() as sess:
                    with pytest.raises(DBAPIError) as exc_info:
                        await sess.execute(stmt, {"id": ver_id})
                    assert isinstance(
                        exc_info.value.orig.__cause__, asyncpg.InsufficientPrivilegeError
                    )
                    assert exc_info.value.orig.__cause__.sqlstate == "42501"
                    await sess.rollback()

        # Verify CHECK constraint rejects inconsistent (ACTIVE, deleted_at NOT NULL)
        async with runtime_db_manager.session() as sess:
            with pytest.raises(IntegrityError):
                await sess.execute(
                    text("UPDATE documents SET lifecycle_status = 'ACTIVE' WHERE id = :id"),
                    {"id": doc_id},
                )
            await sess.rollback()

        # Verify partial index, nullable columns, and function privileges in pg_catalog
        async with migration_db_manager.session() as mig:
            cols = (
                await mig.execute(
                    text(
                        """
                        SELECT column_name, is_nullable, column_default
                        FROM information_schema.columns
                        WHERE table_schema = 'public'
                          AND table_name = 'documents'
                          AND column_name IN (
                              'deleted_by_user_id',
                              'deletion_reason',
                              'deleted_folder_path_snapshot',
                              'restored_at',
                              'restored_by_user_id'
                          )
                        """
                    )
                )
            ).all()
            assert len(cols) == 5
            assert all(c[1] == "YES" and c[2] is None for c in cols)

            idx_def = (
                await mig.execute(
                    text(
                        "SELECT indexdef FROM pg_indexes "
                        "WHERE schemaname = 'public' AND indexname = 'idx_documents_recycle_bin'"
                    )
                )
            ).scalar_one()
            assert "WHERE (deleted_at IS NOT NULL)" in idx_def

            public_exec = (
                await mig.execute(
                    text(
                        "SELECT has_function_privilege("
                        "'public', 'public.purge_soft_deleted_document(uuid)', 'EXECUTE')"
                    )
                )
            ).scalar_one()
            assert public_exec is False

        # Purge document, then confirm audit_logs remains immutable (42501)
        purge = await api_client.post(
            f"/api/v1/admin/documents/{doc_id}/permanent-purge",
            headers=sa,
            json={"reason": "امحا برای تست audit_logs", "confirm_document_number": "S7-DOC-100"},
        )
        assert purge.status_code == 200

        for manager in (runtime_db_manager, migration_db_manager):
            async with manager.session() as sess:
                with pytest.raises(DBAPIError) as exc_info:
                    await sess.execute(
                        text("DELETE FROM audit_logs WHERE target_id = :id"), {"id": doc_id}
                    )
                assert getattr(exc_info.value.orig.__cause__, "sqlstate", None) == "42501"
                await sess.rollback()

    @pytest.mark.asyncio
    async def test_concurrency_restore_vs_purge_and_upload_vs_soft_delete(
        self,
        api_client: httpx.AsyncClient,
        auth_headers: Callable[..., dict[str, str]],
        seeded_super_admin_subject: str,
        local_storage: LocalIsolatedStorageBackend,
    ) -> None:
        """Area 14: Concurrent restore vs purge and new-version upload vs soft delete serialize."""
        env = await _setup_personas_and_two_version_doc(
            api_client, auth_headers, seeded_super_admin_subject
        )
        sa = env["sa_headers"]
        writer = env["writer_headers"]
        doc_id = env["doc"]["id"]

        # Race 1: soft-delete vs concurrent new-version upload
        sd_resp, ver_resp = await asyncio.gather(
            api_client.post(
                f"/api/v1/admin/documents/{doc_id}/soft-delete",
                headers=sa,
                json={"reason": "تست هم‌زمانی با بارگذاری نسخه"},
            ),
            api_client.post(
                f"/api/v1/documents/{doc_id}/versions",
                headers=writer,
                files={"file": ("race_v3.pdf", _PDF_V1, "application/pdf")},
                data={"expected_version": "2"},
            ),
        )
        assert sd_resp.status_code == 200
        assert ver_resp.status_code in (201, 404)

        # Ensure no staging leftovers remain in local_storage
        staging_dir = local_storage.staging_dir
        if staging_dir.exists():
            assert list(staging_dir.iterdir()) == []

        # Race 2: concurrent restore vs permanent purge on the same SOFT_DELETED document
        restore_resp, purge_resp = await asyncio.gather(
            api_client.post(f"/api/v1/admin/documents/{doc_id}/restore", headers=sa),
            api_client.post(
                f"/api/v1/admin/documents/{doc_id}/permanent-purge",
                headers=sa,
                json={"reason": "تست هم‌زمانی امحا", "confirm_document_number": "S7-DOC-100"},
            ),
        )
        outcomes = (restore_resp.status_code, purge_resp.status_code)
        assert outcomes in ((200, 409), (404, 200)), f"Unexpected concurrent outcomes: {outcomes}"
