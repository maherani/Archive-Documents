"""Integration tests for US3 upload atomicity, concurrency, authz & integrity (T047).

Regression-Safety Guard (F2): Asserts ONLY structural type `isinstance(system_tags, list)`—
never `== []` and never specific tag contents—leaving exact ancestor tag assertions to Phase 6.
"""

from __future__ import annotations

import asyncio
import hashlib
from collections.abc import AsyncIterator, Callable
from pathlib import Path
from uuid import UUID, uuid4

import httpx
import pytest
from app.application.audit_service import AuditService, AuditUnavailableError
from app.application.document_service import DocumentService
from app.config import DEFAULT_ALLOWED_CONTENT_TYPES, Settings
from app.domain.authorization import AuthorizationService
from app.domain.models import (
    AccessPath,
    ActorContext,
    AuditActionType,
    ClassificationLevel,
)
from app.infrastructure.auth.dev_issuer import DevLocalJwtIssuer
from app.infrastructure.auth.oidc_verifier import OidcJwtTokenVerifier
from app.infrastructure.content_inspection import ContentInspector
from app.infrastructure.db.orm_models import (
    AuditLogORM,
    DocumentORM,
    DocumentVersionORM,
    FolderClosureORM,
    FolderORM,
    UserORM,
)
from app.infrastructure.db.session import DatabaseSessionManager
from app.infrastructure.storage.local_isolated import LocalIsolatedStorageBackend
from app.main import create_app
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

_PDF_A = b"%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Doc (Alpha) >>\nendobj\n%%EOF\n"
_PDF_B = b"%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Doc (Beta-v2) >>\nendobj\n%%EOF\n"
_PDF_C = b"%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Doc (Gamma-v2-race) >>\nendobj\n%%EOF\n"


def _count_files(directory: Path) -> int:
    return sum(1 for p in directory.rglob("*") if p.is_file())


@pytest.mark.asyncio
async def test_atomic_upload_rejections_leave_zero_db_rows_and_zero_orphaned_blobs(
    clean_db: None,
    test_settings: Settings,
    dev_jwt_issuer: DevLocalJwtIssuer,
    token_verifier: OidcJwtTokenVerifier,
    local_storage: LocalIsolatedStorageBackend,
    seeded_super_admin_subject: str,
    auth_headers: Callable[..., dict[str, str]],
    runtime_db_manager: DatabaseSessionManager,
) -> None:
    # Configure tight runtime max_upload_size_bytes (128 bytes) to test 413 without large memory.
    tight_settings = test_settings.model_copy(update={"max_upload_size_bytes": 128})
    app = create_app(
        settings=tight_settings,
        token_verifier=token_verifier,
        dev_jwt_issuer=dev_jwt_issuer,
        storage_backend=local_storage,
    )
    sa_headers = auth_headers(seeded_super_admin_subject)

    async with app.router.lifespan_context(app):
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            folder = (
                await client.post(
                    "/api/v1/admin/folders",
                    headers=sa_headers,
                    json={"name": "بایگانی اتمیک"},
                )
            ).json()
            url = f"/api/v1/folders/{folder['id']}/documents"
            valid_form = {
                "document_number": "DOC-1",
                "document_date": "2026-12-01",
                "document_source": "اداره کل",
                "classification_level": "INTERNAL",
            }

            # 1. Empty payload -> 422
            r_empty = await client.post(
                url,
                headers=sa_headers,
                files={"file": ("empty.pdf", b"", "application/pdf")},
                data=valid_form,
            )
            assert r_empty.status_code == 422

            # 2. Oversized payload (>128 bytes) -> 413 PAYLOAD_TOO_LARGE
            r_big = await client.post(
                url,
                headers=sa_headers,
                files={"file": ("big.pdf", _PDF_A + b"X" * 200, "application/pdf")},
                data=valid_form,
            )
            assert r_big.status_code == 413
            assert r_big.json()["code"] == "PAYLOAD_TOO_LARGE"

            # 3. Spoofed executable disguised as .pdf -> 415 UNSUPPORTED_MEDIA_TYPE
            r_elf = await client.post(
                url,
                headers=sa_headers,
                files={
                    "file": (
                        "invoice.pdf",
                        b"\x7fELF\x02\x01\x01\x00" + b"\x00" * 40,
                        "application/pdf",
                    )
                },
                data=valid_form,
            )
            assert r_elf.status_code == 415
            assert r_elf.json()["code"] == "UNSUPPORTED_MEDIA_TYPE"

            # 4. Non-leap Jalali Esfand 30 (1402/12/30) -> 422
            r_bad_jalali = await client.post(
                url,
                headers=sa_headers,
                files={"file": ("valid.pdf", _PDF_A, "application/pdf")},
                data={
                    **valid_form,
                    "document_date": "1402/12/30",
                    "document_date_calendar": "jalali",
                },
            )
            assert r_bad_jalali.status_code == 422

    # Confirm ZERO documents, ZERO versions, ZERO staging files, ZERO blob files persisted!
    async with runtime_db_manager.session() as sess:
        assert (await sess.execute(select(func.count(DocumentORM.id)))).scalar_one() == 0
        assert (await sess.execute(select(func.count(DocumentVersionORM.id)))).scalar_one() == 0
        failed_audits = (
            await sess.execute(
                select(func.count(AuditLogORM.id)).where(
                    AuditLogORM.action_type == AuditActionType.DOCUMENT_UPLOAD.value,
                    AuditLogORM.outcome == "FAILED",
                )
            )
        ).scalar_one()
    assert failed_audits >= 3
    assert _count_files(local_storage.staging_dir) == 0
    assert _count_files(local_storage.blobs_dir) == 0


@pytest.mark.asyncio
async def test_classification_non_interference_and_metadata_edit_403_vs_404_matrix(
    api_client: httpx.AsyncClient,
    seeded_super_admin_subject: str,
    auth_headers: Callable[..., dict[str, str]],
    runtime_db_manager: DatabaseSessionManager,
) -> None:
    sa_headers = auth_headers(seeded_super_admin_subject)

    # Create 4 users: uploader (WRITE), peer_writer (WRITE), reader (READ), outsider (NONE)
    async def _mk_user(sub: str, uname: str) -> dict[str, str]:
        return (
            await api_client.post(
                "/api/v1/admin/users",
                headers=sa_headers,
                json={"external_subject": sub, "username": uname, "display_name": uname},
            )
        ).json()

    u_uploader = await _mk_user("sub-up", "uploader")
    u_peer = await _mk_user("sub-peer", "peer_writer")
    u_reader = await _mk_user("sub-read", "reader_only")
    await _mk_user("sub-out", "outsider")

    g_write = (
        await api_client.post(
            "/api/v1/admin/groups",
            headers=sa_headers,
            json={"name": "گروه نویسندگان", "group_admin_user_id": u_peer["id"]},
        )
    ).json()
    g_read = (
        await api_client.post(
            "/api/v1/admin/groups",
            headers=sa_headers,
            json={"name": "گروه خوانندگان"},
        )
    ).json()

    await api_client.post(
        f"/api/v1/admin/groups/{g_write['id']}/members",
        headers=sa_headers,
        json={"user_id": u_uploader["id"]},
    )
    await api_client.post(
        f"/api/v1/admin/groups/{g_read['id']}/members",
        headers=sa_headers,
        json={"user_id": u_reader["id"]},
    )

    folder = (
        await api_client.post(
            "/api/v1/admin/folders", headers=sa_headers, json={"name": "اسناد محرمانه"}
        )
    ).json()
    await api_client.put(
        f"/api/v1/admin/folders/{folder['id']}/permissions/{g_write['id']}",
        headers=sa_headers,
        json={"permission_level": "WRITE"},
    )
    await api_client.put(
        f"/api/v1/admin/folders/{folder['id']}/permissions/{g_read['id']}",
        headers=sa_headers,
        json={"permission_level": "READ"},
    )

    up_hdrs = auth_headers("sub-up")
    peer_hdrs = auth_headers("sub-peer")
    read_hdrs = auth_headers("sub-read")
    out_hdrs = auth_headers("sub-out")

    # READ-only actor attempting upload -> deterministic 403 FORBIDDEN (holds folder visibility)
    r_read_up = await api_client.post(
        f"/api/v1/folders/{folder['id']}/documents",
        headers=read_hdrs,
        files={"file": ("denied.pdf", _PDF_A, "application/pdf")},
        data={
            "document_number": "DENIED-1",
            "document_date": "2026-12-01",
            "document_source": "واحد",
            "classification_level": "PUBLIC",
        },
    )
    assert r_read_up.status_code == 403

    # Outsider (zero visibility) attempting upload -> deterministic 404 NOT_FOUND
    r_out_up = await api_client.post(
        f"/api/v1/folders/{folder['id']}/documents",
        headers=out_hdrs,
        files={"file": ("hidden.pdf", _PDF_A, "application/pdf")},
        data={
            "document_number": "HIDDEN-1",
            "document_date": "2026-12-01",
            "document_source": "واحد",
            "classification_level": "PUBLIC",
        },
    )
    assert r_out_up.status_code == 404

    # Uploader creates a RESTRICTED document
    up_resp = await api_client.post(
        f"/api/v1/folders/{folder['id']}/documents",
        headers=up_hdrs,
        files={"file": ("top-secret.pdf", _PDF_A, "application/pdf")},
        data={
            "document_number": "RES-100",
            "document_date": "2026-12-01",
            "document_source": "مدیریت",
            "classification_level": "RESTRICTED",
        },
    )
    assert up_resp.status_code == 201
    doc = up_resp.json()
    assert isinstance(doc["system_tags"], list)

    # FR-018 proof: READ-only user downloads RESTRICTED document -> 200 OK (informational only!)
    dl_restricted = await api_client.get(
        f"/api/v1/documents/{doc['id']}/download",
        headers=read_hdrs,
    )
    assert dl_restricted.status_code == 200
    assert dl_restricted.content == _PDF_A

    # FR-017 (Q2) Metadata Editability Matrix:
    # (a) Original uploader with active WRITE -> 200 OK
    edit_self = await api_client.patch(
        f"/api/v1/documents/{doc['id']}/metadata",
        headers=up_hdrs,
        json={"description": "ویرایش توسط بارگذار اصلی"},
    )
    assert edit_self.status_code == 200
    assert edit_self.json()["description"] == "ویرایش توسط بارگذار اصلی"
    assert isinstance(edit_self.json()["system_tags"], list)

    # (b) Peer WRITE user (even Group Admin!) on someone else's document -> 403 FORBIDDEN
    edit_peer = await api_client.patch(
        f"/api/v1/documents/{doc['id']}/metadata",
        headers=peer_hdrs,
        json={"description": "تلاش همکار"},
    )
    assert edit_peer.status_code == 403

    # (c) READ-only user attempting metadata edit or new version -> 403 FORBIDDEN
    assert (
        await api_client.patch(
            f"/api/v1/documents/{doc['id']}/metadata",
            headers=read_hdrs,
            json={"description": "تلاش خواننده"},
        )
    ).status_code == 403
    assert (
        await api_client.post(
            f"/api/v1/documents/{doc['id']}/versions",
            headers=read_hdrs,
            files={"file": ("v2.pdf", _PDF_B, "application/pdf")},
            data={"expected_version": "1"},
        )
    ).status_code == 403

    # (d) Outsider (zero visibility) -> uniform 404 NOT_FOUND on view, metadata, download, versions
    out_view = await api_client.get(f"/api/v1/documents/{doc['id']}", headers=out_hdrs)
    assert out_view.status_code == 404
    assert (
        await api_client.patch(
            f"/api/v1/documents/{doc['id']}/metadata",
            headers=out_hdrs,
            json={"description": "پنهان"},
        )
    ).status_code == 404
    assert (
        await api_client.get(f"/api/v1/documents/{doc['id']}/download", headers=out_hdrs)
    ).status_code == 404

    # (e) Downgrade g_write to READ -> original uploader loses metadata edit right (403)!
    await api_client.put(
        f"/api/v1/admin/folders/{folder['id']}/permissions/{g_write['id']}",
        headers=sa_headers,
        json={"permission_level": "READ"},
    )
    edit_after_downgrade = await api_client.patch(
        f"/api/v1/documents/{doc['id']}/metadata",
        headers=up_hdrs,
        json={"description": "پس از کاهش دسترسی"},
    )
    assert edit_after_downgrade.status_code == 403

    # (f) Super Admin can always edit metadata -> 200 OK
    edit_sa = await api_client.patch(
        f"/api/v1/documents/{doc['id']}/metadata",
        headers=sa_headers,
        json={"description": "اصلاح توسط مدیر ارشد"},
    )
    assert edit_sa.status_code == 200
    assert edit_sa.json()["uploaded_by"] == u_uploader["id"]

    # Confirm AUTHZ_DENIED recorded in audit_logs for both 403 and 404 denials
    async with runtime_db_manager.session() as sess:
        denied_count = (
            await sess.execute(
                select(func.count(AuditLogORM.id)).where(
                    AuditLogORM.action_type == AuditActionType.AUTHZ_DENIED.value
                )
            )
        ).scalar_one()
    assert denied_count >= 9


@pytest.mark.asyncio
async def test_concurrent_version_uploads_optimistic_concurrency_and_disk_tamper_detection(
    api_client: httpx.AsyncClient,
    local_storage: LocalIsolatedStorageBackend,
    seeded_super_admin_subject: str,
    auth_headers: Callable[..., dict[str, str]],
    runtime_db_manager: DatabaseSessionManager,
) -> None:
    sa_headers = auth_headers(seeded_super_admin_subject)
    folder = (
        await api_client.post(
            "/api/v1/admin/folders", headers=sa_headers, json={"name": "بایگانی نسخه‌ها"}
        )
    ).json()

    doc = (
        await api_client.post(
            f"/api/v1/folders/{folder['id']}/documents",
            headers=sa_headers,
            files={"file": ("v1.pdf", _PDF_A, "application/pdf")},
            data={
                "document_number": "CONC-1",
                "document_date": "2026-12-01",
                "document_source": "فنی",
                "classification_level": "INTERNAL",
            },
        )
    ).json()
    doc_id = doc["id"]
    v1_id = doc["latest_version_id"]

    # 1. Simultaneous version uploads both expecting version 1 -> exactly ONE 201 and ONE 409!
    async def _post_ver(filename: str, payload: bytes) -> httpx.Response:
        return await api_client.post(
            f"/api/v1/documents/{doc_id}/versions",
            headers=sa_headers,
            files={"file": (filename, payload, "application/pdf")},
            data={"expected_version": "1"},
        )

    res1, res2 = await asyncio.gather(_post_ver("v2a.pdf", _PDF_B), _post_ver("v2b.pdf", _PDF_C))
    statuses = sorted([res1.status_code, res2.status_code])
    assert statuses == [201, 409]

    winner = res1 if res1.status_code == 201 else res2
    loser = res2 if res1.status_code == 201 else res1
    assert winner.json()["version_number"] == 2
    assert loser.json()["code"] == "VERSION_CONFLICT"
    assert loser.json()["expected_version"] == 1
    assert loser.json()["current_version"] == 2

    # Exactly 2 blobs on disk (v1 + winning v2) and ZERO orphaned blobs or staging files!
    assert _count_files(local_storage.staging_dir) == 0
    assert _count_files(local_storage.blobs_dir) == 2

    # Historical v1 download remains bit-for-bit identical to _PDF_A
    dl_v1 = await api_client.get(
        f"/api/v1/documents/{doc_id}/versions/{v1_id}/download",
        headers=sa_headers,
    )
    assert dl_v1.status_code == 200
    assert dl_v1.content == _PDF_A
    assert dl_v1.headers["X-Content-SHA256"] == hashlib.sha256(_PDF_A).hexdigest()

    # 2. Simulate bit-rot / unauthorized byte flip on latest version's stored disk blob (FR-025)
    v2_id = winner.json()["id"]
    async with runtime_db_manager.session() as sess:
        v2_row = (
            await sess.execute(
                select(DocumentVersionORM).where(DocumentVersionORM.id == UUID(v2_id))
            )
        ).scalar_one()
    blob_path = local_storage.resolve_blob_path(v2_row.storage_key)
    corrupted = bytearray(blob_path.read_bytes())
    corrupted[5] ^= 0xFF
    blob_path.write_bytes(bytes(corrupted))

    # Pre-flight SHA-256 verification blocks delivery with 500 INTEGRITY_VERIFICATION_FAILED
    dl_corrupt = await api_client.get(f"/api/v1/documents/{doc_id}/download", headers=sa_headers)
    assert dl_corrupt.status_code == 500
    corrupt_body = dl_corrupt.json()
    assert corrupt_body["code"] == "INTEGRITY_VERIFICATION_FAILED"
    assert b"%PDF" not in dl_corrupt.content

    # High-priority INTEGRITY_VERIFICATION_FAILURE and VERSION_CONFLICT recorded in audit_logs
    async with runtime_db_manager.session() as sess:
        integrity_audits = (
            await sess.execute(
                select(AuditLogORM).where(
                    AuditLogORM.action_type
                    == AuditActionType.INTEGRITY_VERIFICATION_FAILURE.value
                )
            )
        ).scalars().all()
        conflict_audits = (
            await sess.execute(
                select(AuditLogORM).where(AuditLogORM.reason_code == "VERSION_CONFLICT")
            )
        ).scalars().all()
    assert len(integrity_audits) == 1
    assert integrity_audits[0].target_id == UUID(v2_id)
    assert len(conflict_audits) == 1


@pytest.mark.asyncio
async def test_upload_rollback_unlinks_committed_blob_when_audit_fails_closed(
    clean_db: None,
    runtime_db_manager: DatabaseSessionManager,
    local_storage: LocalIsolatedStorageBackend,
    authz_service: AuthorizationService,
) -> None:
    class _BrokenSessionFactory:
        def __call__(self) -> AsyncIterator[AsyncSession]:
            raise RuntimeError("Audit DB unavailable")

    class _FailingAuditService(AuditService):
        async def record_in_transaction(self, *args: object, **kwargs: object) -> AuditLogORM:
            raise AuditUnavailableError("Simulated fail-closed audit write failure")

    sa_id, folder_id = uuid4(), uuid4()
    async with runtime_db_manager.session() as sess:
        sess.add(
            UserORM(
                id=sa_id,
                external_subject="sub-doc-fc",
                username="doc_fc",
                display_name="SA",
                display_name_normalized="sa",
                is_super_admin=True,
                is_active=True,
            )
        )
        await sess.flush()
        sess.add(
            FolderORM(
                id=folder_id,
                parent_id=None,
                name="پوشه آزمایشی",
                name_normalized="پوشه آزمایشی",
                created_by=sa_id,
            )
        )
        await sess.flush()
        sess.add(FolderClosureORM(ancestor_id=folder_id, descendant_id=folder_id, depth=0))
        await sess.commit()

    broken_audit = _FailingAuditService(_BrokenSessionFactory())  # type: ignore[arg-type]
    svc = DocumentService(
        audit_service=broken_audit,
        authz_service=authz_service,
        storage_backend=local_storage,
        content_inspector=ContentInspector(DEFAULT_ALLOWED_CONTENT_TYPES),
        max_upload_size_bytes=52_428_800,
    )
    sa_actor = ActorContext(
        user_id=sa_id,
        external_subject="sub-doc-fc",
        username="doc_fc",
        display_name="SA",
        is_super_admin=True,
        is_active=True,
        group_ids=frozenset(),
        administered_group_ids=frozenset(),
        access_path=AccessPath.UI_API,
    )

    async def _pdf_stream() -> AsyncIterator[bytes]:
        yield _PDF_A

    async with runtime_db_manager.session() as sess:
        with pytest.raises(AuditUnavailableError):
            await svc.upload_document(
                sess,
                sa_actor,
                folder_id=folder_id,
                stream=_pdf_stream(),
                original_filename="rollback.pdf",
                document_number="RB-1",
                document_date_raw="2026-12-01",
                document_date_calendar="gregorian",
                document_source="فنی",
                classification_level=ClassificationLevel.PUBLIC,
            )

    # Zero DB rows AND zero orphaned blobs on disk!
    async with runtime_db_manager.session() as sess:
        assert (await sess.execute(select(func.count(DocumentORM.id)))).scalar_one() == 0
        assert (await sess.execute(select(func.count(DocumentVersionORM.id)))).scalar_one() == 0
    assert _count_files(local_storage.staging_dir) == 0
    assert _count_files(local_storage.blobs_dir) == 0
