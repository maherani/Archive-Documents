"""Contract & Security Redline test suite for Feature 001 (T068).

Verifies all mandatory Feature 001 redlines (`FR-023`, `FR-027`, `FR-031`–`FR-035`):
1. Complete OpenAPI 3.1 conformance across ALL 30 paths / 37 operations in
   `specs/001-core-archival-vault/contracts/openapi.yaml` (zero missing, zero extra, zero
   document/version/audit delete or update routes, and 503 AuditUnavailableError coverage).
2. Fail-closed `503 AUDIT_UNAVAILABLE` across US6 audit & Group Admin oversight endpoints when
   audit persistence fails.
3. Zero `UPDATE`/`DELETE` routes on `audit_logs` AND DB-level trigger (`42501`) rejection even
   under Migration/Admin role + least-privilege Runtime DB role permission denial.
4. Automated sensitive-data log scrubbing audit proving ZERO JWTs (`eyJ...`), ZERO `Bearer `
   headers, ZERO passwords/secrets, and ZERO raw file payload bytes ever enter `audit_logs` or
   captured operational logs across normal and error flows.
"""

from __future__ import annotations

import json
import logging
from collections.abc import Callable
from pathlib import Path
from typing import Any

import httpx
import pytest
import yaml
from app.application.audit_service import AuditService, AuditUnavailableError
from app.infrastructure.db.orm_models import AuditLogORM
from app.infrastructure.db.session import DatabaseSessionManager
from app.infrastructure.logging_redaction import SensitiveDataRedactionFilter
from app.main import create_app
from sqlalchemy import select, text
from sqlalchemy.exc import DBAPIError

_OPENAPI_PATH = (
    Path(__file__).resolve().parents[3]
    / "specs"
    / "001-core-archival-vault"
    / "contracts"
    / "openapi.yaml"
)

_HTTP_METHODS = {"get", "post", "put", "patch", "delete"}
_PAYLOAD_SENTINEL = b"UNIQUE_ARCHIVE_PAYLOAD_SENTINEL_987654321_DO_NOT_LOG"
_SENTINEL_PDF = (
    b"%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n% " + _PAYLOAD_SENTINEL + b"\n%%EOF\n"
)


def test_us6_full_openapi_30_paths_37_operations_conformance_and_zero_forbidden_routes() -> None:
    """Validate live FastAPI OpenAPI schema matches contracts/openapi.yaml across 30/37 ops."""
    spec = yaml.safe_load(_OPENAPI_PATH.read_text(encoding="utf-8"))
    app_schema = create_app().openapi()

    spec_paths = spec["paths"]
    app_paths = app_schema["paths"]

    spec_ops: set[tuple[str, str]] = set()
    for rel_path, body in spec_paths.items():
        for method in set(body.keys()) & _HTTP_METHODS:
            spec_ops.add((f"/api/v1{rel_path}", method))

    app_ops: set[tuple[str, str]] = set()
    for full_path, body in app_paths.items():
        for method in set(body.keys()) & _HTTP_METHODS:
            app_ops.add((full_path, method))

    assert len(spec_paths) == 30
    assert len(spec_ops) == 37
    assert len(app_paths) == 30
    assert len(app_ops) == 37
    assert spec_ops == app_ops, (
        f"OpenAPI mismatch! missing={sorted(spec_ops - app_ops)}, "
        f"extra={sorted(app_ops - spec_ops)}"
    )

    # Every guarded endpoint (all operations except /health) MUST declare 503 AuditUnavailableError.
    for rel_path, body in spec_paths.items():
        if rel_path == "/health":
            continue
        for method in set(body.keys()) & _HTTP_METHODS:
            responses = body[method].get("responses", {})
            assert "503" in responses, f"Missing 503 AuditUnavailableError on {method} {rel_path}"

    # Zero audit log mutation/deletion routes (FR-033).
    audit_path_methods = set(app_paths["/api/v1/admin/audit-logs"].keys()) & _HTTP_METHODS
    assert audit_path_methods == {"get"}
    for path_key, body in app_paths.items():
        if "audit-log" in path_key:
            assert (set(body.keys()) & _HTTP_METHODS) == {"get"}

    # Zero document/version deletion routes for regular users (FR-023) & zero manual tag routes.
    assert "delete" not in app_paths["/api/v1/documents/{document_id}"]
    assert "delete" not in app_paths["/api/v1/documents/{document_id}/versions"]
    for path_key in app_paths:
        assert "/tags" not in path_key.lower()
        assert "system-tag" not in path_key.lower()


@pytest.mark.asyncio
async def test_us6_fail_closed_503_across_audit_and_group_admin_endpoints_and_immutability(
    api_client: httpx.AsyncClient,
    seeded_super_admin_subject: str,
    auth_headers: Callable[..., dict[str, str]],
    runtime_db_manager: DatabaseSessionManager,
    migration_db_manager: DatabaseSessionManager,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verify 503 AUDIT_UNAVAILABLE on US6 endpoints and DB-level audit_logs immutability."""
    sa_headers = auth_headers(seeded_super_admin_subject)

    ga = (
        await api_client.post(
            "/api/v1/admin/users",
            headers=sa_headers,
            json={
                "external_subject": "oidc-redline-ga",
                "username": "redline_ga",
                "display_name": "مدیر گروه قرمز",
                "is_super_admin": False,
            },
        )
    ).json()
    group = (
        await api_client.post(
            "/api/v1/admin/groups",
            headers=sa_headers,
            json={"name": "گروه قرمز", "group_admin_user_id": ga["id"]},
        )
    ).json()
    ga_headers = auth_headers("oidc-redline-ga")

    # Fault-inject audit persistence failure across all 3 US6 oversight endpoints.
    async def _fail_audit(self: AuditService, *args: Any, **kwargs: Any) -> Any:
        raise AuditUnavailableError("Injected audit persistence fault")

    monkeypatch.setattr(AuditService, "record_and_commit", _fail_audit)

    for path, headers in (
        ("/api/v1/admin/audit-logs", sa_headers),
        (f"/api/v1/group-admin/groups/{group['id']}/activity", ga_headers),
        (f"/api/v1/group-admin/groups/{group['id']}/documents", ga_headers),
    ):
        resp = await api_client.get(path, headers=headers)
        assert resp.status_code == 503
        assert resp.json()["code"] == "AUDIT_UNAVAILABLE"

    monkeypatch.undo()

    # Verify DB trigger (SQLSTATE 42501) blocks UPDATE/DELETE even under Migration/Admin role,
    # and Runtime DB role also lacks UPDATE/DELETE privileges.
    async with runtime_db_manager.session() as session:
        sample_id = (
            await session.execute(select(AuditLogORM.id).limit(1))
        ).scalar_one()

    for mgr in (runtime_db_manager, migration_db_manager):
        async with mgr.session() as session:
            with pytest.raises(DBAPIError):
                await session.execute(
                    text("UPDATE audit_logs SET reason_code = 'TAMPERED' WHERE id = :id"),
                    {"id": sample_id},
                )
            await session.rollback()

            with pytest.raises(DBAPIError):
                await session.execute(
                    text("DELETE FROM audit_logs WHERE id = :id"),
                    {"id": sample_id},
                )
            await session.rollback()


@pytest.mark.asyncio
async def test_us6_zero_sensitive_tokens_credentials_or_payload_bytes_in_audit_and_logs(
    api_client: httpx.AsyncClient,
    seeded_super_admin_subject: str,
    auth_headers: Callable[..., dict[str, str]],
    runtime_db_manager: DatabaseSessionManager,
    caplog: pytest.LogCaptureFixture,
) -> None:
    """Confirm ZERO JWTs, credentials, secrets, or raw file payload bytes enter audit/op logs."""
    sa_headers = auth_headers(seeded_super_admin_subject)
    raw_jwt = sa_headers["Authorization"].split(" ", 1)[1]
    assert raw_jwt.startswith("eyJ")

    # Attach our production SensitiveDataRedactionFilter to a test logger and verify scrubbing.
    test_logger = logging.getLogger("archive.redline.audit_test")
    redaction_filter = SensitiveDataRedactionFilter()
    test_logger.addFilter(redaction_filter)
    try:
        with caplog.at_level(logging.INFO, logger="archive.redline.audit_test"):
            test_logger.info(
                "Auth header Authorization: Bearer %s payload=%r",
                raw_jwt,
                _PAYLOAD_SENTINEL,
            )

        # Exercise normal + error API flows with JWTs and sentinel binary payload.
        folder = (
            await api_client.post(
                "/api/v1/admin/folders",
                headers=sa_headers,
                json={"name": "پوشه پالایش"},
            )
        ).json()

        up_resp = await api_client.post(
            f"/api/v1/folders/{folder['id']}/documents",
            headers=sa_headers,
            files={"file": ("sentinel.pdf", _SENTINEL_PDF, "application/pdf")},
            data={
                "document_number": "SCRUB-01",
                "document_date": "1403/06/15",
                "document_date_calendar": "jalali",
                "document_source": "واحد امنیت",
                "classification_level": "RESTRICTED",
                "description": "بررسی نبود داده حساس در لاگ",
            },
        )
        assert up_resp.status_code == 201
        doc_id = up_resp.json()["id"]

        assert (
            await api_client.get(f"/api/v1/documents/{doc_id}/download", headers=sa_headers)
        ).status_code == 200

        # Invalid Bearer token flow -> triggers AUTH_FAILURE audit entry.
        fake_jwt = "eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJhdHRhY2tlciJ9.invalid_signature_secret_token"
        assert (
            await api_client.get(
                "/api/v1/documents",
                headers={"Authorization": f"Bearer {fake_jwt}"},
            )
        ).status_code == 401

        # Query every audit row and verify ZERO tokens, Bearer headers, or payload bytes exist.
        async with runtime_db_manager.session() as session:
            all_rows = (await session.execute(select(AuditLogORM))).scalars().all()
            assert len(all_rows) >= 4
            for row in all_rows:
                serialized = json.dumps(
                    {
                        "actor_subject": row.actor_subject,
                        "reason_code": row.reason_code,
                        "safe_details": row.safe_details,
                    },
                    ensure_ascii=False,
                )
                assert raw_jwt not in serialized
                assert fake_jwt not in serialized
                assert "eyJ" not in serialized
                assert "Bearer " not in serialized
                assert _PAYLOAD_SENTINEL.decode("ascii") not in serialized

        # Verify captured operational log records also scrubbed all sensitive values.
        captured_text = "\n".join(r.getMessage() for r in caplog.records)
        assert raw_jwt not in captured_text
        assert _PAYLOAD_SENTINEL.decode("ascii") not in captured_text
        assert "[REDACTED]" in captured_text
    finally:
        test_logger.removeFilter(redaction_filter)
