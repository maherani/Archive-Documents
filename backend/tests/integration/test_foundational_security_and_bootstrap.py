"""Foundational security, DB-trigger, bootstrap, and BACKGROUND_WORKER integration tests (T028)."""

from __future__ import annotations

import datetime
from collections.abc import AsyncIterator
from pathlib import Path
from uuid import uuid4

import asyncpg
import httpx
import pytest
from app.api.deps import authenticate_and_resolve_actor
from app.api.errors import register_exception_handlers
from app.application.audit_service import AuditSafeDetails, AuditService, AuditUnavailableError
from app.application.bootstrap_service import BootstrapService
from app.config import SecurityConfigurationError, Settings
from app.domain.authorization import (
    AuthorizationService,
    ForbiddenAccessError,
    InvisibleResourceError,
)
from app.domain.models import (
    AccessPath,
    ActorContext,
    AuditActionType,
    AuditOutcome,
    AuditTargetType,
    ClassificationLevel,
    PermissionLevel,
)
from app.domain.normalization import normalize_fa
from app.domain.ports.identity import TokenVerificationError
from app.infrastructure.auth.dev_issuer import DevLocalJwtIssuer
from app.infrastructure.auth.oidc_verifier import OidcJwtTokenVerifier
from app.infrastructure.db.orm_models import (
    AuditLogORM,
    DocumentORM,
    DocumentVersionORM,
    FolderClosureORM,
    FolderORM,
    GroupFolderPermissionORM,
    GroupMembershipORM,
    GroupORM,
    UserORM,
)
from app.infrastructure.db.session import DatabaseSessionManager
from app.main import create_app
from fastapi import FastAPI
from sqlalchemy import func, select, text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncSession


class TestFailClosedProductionGuard:
    def test_production_refuses_dev_jwt_issuer_at_settings_and_constructor(
        self, temp_storage_root: Path
    ) -> None:
        with pytest.raises(SecurityConfigurationError, match="DEV_JWT_ISSUER_ENABLED"):
            Settings(
                APP_ENV="production",
                DATABASE_URL="postgresql+asyncpg://u:p@localhost:5432/archive_documents",
                OIDC_ISSUER="https://idp.enterprise.local",
                OIDC_AUDIENCE="archive-documents",
                OIDC_JWKS_URI="https://idp.enterprise.local/.well-known/jwks.json",
                DEV_JWT_ISSUER_ENABLED=True,
                LOCAL_STORAGE_ROOT=temp_storage_root,
            )

        with pytest.raises(SecurityConfigurationError, match="APP_ENV=production"):
            DevLocalJwtIssuer(
                app_env="production",
                issuer="https://idp.enterprise.local",
                audience="archive-documents",
            )

    @pytest.mark.asyncio
    async def test_fastapi_lifespan_refuses_production_startup_with_dev_issuer(
        self, monkeypatch: pytest.MonkeyPatch, temp_storage_root: Path
    ) -> None:
        monkeypatch.setenv("APP_ENV", "production")
        monkeypatch.setenv(
            "DATABASE_URL", "postgresql+asyncpg://u:p@localhost:5432/archive_documents"
        )
        monkeypatch.setenv("DEV_JWT_ISSUER_ENABLED", "true")
        monkeypatch.setenv("OIDC_ISSUER", "https://idp.enterprise.local")
        monkeypatch.setenv("OIDC_AUDIENCE", "archive-documents")
        monkeypatch.setenv("OIDC_JWKS_URI", "https://idp.enterprise.local/.well-known/jwks.json")
        monkeypatch.setenv("LOCAL_STORAGE_ROOT", str(temp_storage_root))

        app = create_app()
        with pytest.raises(SecurityConfigurationError, match="DEV_JWT_ISSUER_ENABLED"):
            async with app.router.lifespan_context(app):
                pass


class TestDatabaseImmutabilityAndFailClosedAudit:
    @pytest.mark.asyncio
    async def test_audit_logs_blocks_update_delete_truncate_for_runtime_and_trigger_for_migration(
        self,
        clean_db: None,
        runtime_db_manager: DatabaseSessionManager,
        migration_db_manager: DatabaseSessionManager,
        audit_service: AuditService,
    ) -> None:
        entry = await audit_service.record_and_commit(
            actor=ActorContext.unauthenticated(
                access_path=AccessPath.UI_API,
                external_subject="sub-immutability-probe",
            ),
            action_type=AuditActionType.AUTH_FAILURE,
            outcome=AuditOutcome.DENIED,
            reason_code="INVALID_TOKEN",
            target_type=AuditTargetType.SYSTEM,
            safe_details=AuditSafeDetails(http_status=401),
        )

        # (1) Runtime DB role MUST be blocked on UPDATE, DELETE, and TRUNCATE with SQLSTATE 42501.
        for stmt in (
            text("UPDATE audit_logs SET reason_code = 'TAMPERED' WHERE id = :id"),
            text("DELETE FROM audit_logs WHERE id = :id"),
            text("TRUNCATE TABLE audit_logs"),
        ):
            async with runtime_db_manager.session() as run_sess:
                with pytest.raises(DBAPIError) as exc_info:
                    await run_sess.execute(stmt, {"id": entry.id})
                assert isinstance(exc_info.value.orig.__cause__, asyncpg.InsufficientPrivilegeError)
                assert exc_info.value.orig.__cause__.sqlstate == "42501"
                await run_sess.rollback()

        # (2) Even Migration/Admin DB role MUST be blocked by trg_audit_logs_immutable (42501).
        for stmt in (
            text("UPDATE audit_logs SET reason_code = 'ADMIN_TAMPER' WHERE id = :id"),
            text("DELETE FROM audit_logs WHERE id = :id"),
        ):
            async with migration_db_manager.session() as mig_sess:
                with pytest.raises(DBAPIError) as exc_info:
                    await mig_sess.execute(stmt, {"id": entry.id})
                assert isinstance(exc_info.value.orig.__cause__, asyncpg.InsufficientPrivilegeError)
                assert exc_info.value.orig.__cause__.sqlstate == "42501"
                assert "append-only" in str(exc_info.value.orig.__cause__)
                await mig_sess.rollback()

    @pytest.mark.asyncio
    async def test_document_versions_immutability_trigger_blocks_update_and_delete(
        self,
        clean_db: None,
        runtime_db_manager: DatabaseSessionManager,
        migration_db_manager: DatabaseSessionManager,
    ) -> None:
        user_id, folder_id, doc_id, ver_id = uuid4(), uuid4(), uuid4(), uuid4()
        async with runtime_db_manager.session() as run_sess:
            run_sess.add(
                UserORM(
                    id=user_id,
                    external_subject="sub-doc-owner",
                    username="doc_owner",
                    display_name="دارنده سند",
                    display_name_normalized=normalize_fa("دارنده سند"),
                    is_super_admin=False,
                    is_active=True,
                )
            )
            await run_sess.flush()
            run_sess.add(
                FolderORM(
                    id=folder_id,
                    parent_id=None,
                    name="پوشه آرشیو",
                    name_normalized=normalize_fa("پوشه آرشیو"),
                    created_by=user_id,
                )
            )
            await run_sess.flush()
            run_sess.add(
                DocumentORM(
                    id=doc_id,
                    folder_id=folder_id,
                    document_number="DOC-100",
                    document_number_normalized="doc-100",
                    document_date=datetime.date(2026, 12, 1),
                    document_source="واحد مالی",
                    document_source_normalized=normalize_fa("واحد مالی"),
                    classification_level=ClassificationLevel.INTERNAL.value,
                    current_version_number=1,
                    latest_version_id=ver_id,
                    uploaded_by=user_id,
                )
            )
            run_sess.add(
                DocumentVersionORM(
                    id=ver_id,
                    document_id=doc_id,
                    version_number=1,
                    original_filename="contract.pdf",
                    detected_content_type="application/pdf",
                    size_bytes=512,
                    sha256_digest="b" * 64,
                    storage_key=f"blobs/{ver_id.hex[0:2]}/{ver_id.hex[2:4]}/{ver_id}",
                    uploaded_by=user_id,
                )
            )
            await run_sess.commit()

        for manager in (runtime_db_manager, migration_db_manager):
            for stmt in (
                text("UPDATE document_versions SET size_bytes = 999 WHERE id = :id"),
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

    @pytest.mark.asyncio
    async def test_audit_service_fails_closed_with_503_audit_unavailable(self) -> None:
        class _BrokenSessionFactory:
            def __call__(self) -> AsyncIterator[AsyncSession]:
                raise RuntimeError("Simulated database outage")

        broken_service = AuditService(_BrokenSessionFactory())  # type: ignore[arg-type]
        with pytest.raises(AuditUnavailableError):
            await broken_service.record_and_commit(
                actor=ActorContext.unauthenticated(access_path=AccessPath.UI_API),
                action_type=AuditActionType.DOCUMENT_VIEW,
                outcome=AuditOutcome.SUCCESS,
                reason_code="OK",
            )

        probe_app = FastAPI()
        register_exception_handlers(probe_app)

        @probe_app.get("/probe-audit-fail")
        async def _probe_route() -> dict[str, str]:
            await broken_service.record_and_commit(
                actor=ActorContext.unauthenticated(access_path=AccessPath.UI_API),
                action_type=AuditActionType.DOCUMENT_VIEW,
                outcome=AuditOutcome.SUCCESS,
                reason_code="OK",
            )
            return {"status": "unreachable"}

        transport = httpx.ASGITransport(app=probe_app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            resp = await client.get("/probe-audit-fail")
        assert resp.status_code == 503
        body = resp.json()
        assert body["code"] == "AUDIT_UNAVAILABLE"
        assert "request_id" in body


class TestIdempotentAuditedBootstrap:
    @pytest.mark.asyncio
    async def test_bootstrap_creates_once_audits_and_second_run_is_safe_noop(
        self,
        clean_db: None,
        runtime_db_manager: DatabaseSessionManager,
        audit_service: AuditService,
    ) -> None:
        bootstrap = BootstrapService(audit_service)

        # Reject placeholder subject
        async with runtime_db_manager.session() as sess:
            with pytest.raises(ValueError, match="BOOTSTRAP_SUPER_ADMIN_SUBJECT"):
                await bootstrap.ensure_initial_super_admin(
                    sess,
                    external_subject="CHANGE_ME_INITIAL_SUPER_ADMIN_SUB",
                )

        # First valid run: creates Super Admin + writes immutable Audit Log atomically
        async with runtime_db_manager.session() as sess:
            first = await bootstrap.ensure_initial_super_admin(
                sess,
                external_subject="oidc-sub-root-admin",
                username="superadmin",
                display_name="مدیر ارشد سامانه",
            )
        assert first.created is True
        assert first.reason == "SUPER_ADMIN_CREATED"
        assert first.external_subject == "oidc-sub-root-admin"

        # Second run (even with a different subject): safe no-op without duplicating/overwriting
        async with runtime_db_manager.session() as sess:
            second = await bootstrap.ensure_initial_super_admin(
                sess,
                external_subject="oidc-sub-other-admin",
                username="otheradmin",
                display_name="Another Admin",
            )
        assert second.created is False
        assert second.reason == "SUPER_ADMIN_ALREADY_EXISTS"
        assert second.user_id == first.user_id
        assert second.external_subject == "oidc-sub-root-admin"

        async with runtime_db_manager.session() as sess:
            admin_count = (
                await sess.execute(
                    select(func.count(UserORM.id)).where(UserORM.is_super_admin.is_(True))
                )
            ).scalar_one()
            audit_rows = (
                await sess.execute(
                    select(AuditLogORM).where(
                        AuditLogORM.action_type == AuditActionType.USER_CREATE.value,
                        AuditLogORM.reason_code == "SUPER_ADMIN_BOOTSTRAPPED",
                    )
                )
            ).scalars().all()
        assert admin_count == 1
        assert len(audit_rows) == 1
        assert audit_rows[0].target_id == first.user_id
        assert audit_rows[0].safe_details.get("bootstrap") is True


class TestBackgroundWorkerAndAuthorizationPipeline:
    @pytest.mark.asyncio
    async def test_background_worker_uses_identical_token_verifier_and_authz_pipeline(
        self,
        clean_db: None,
        runtime_db_manager: DatabaseSessionManager,
        dev_jwt_issuer: DevLocalJwtIssuer,
        token_verifier: OidcJwtTokenVerifier,
        audit_service: AuditService,
        authz_service: AuthorizationService,
    ) -> None:
        # 1. Unauthenticated / missing / expired BACKGROUND_WORKER calls fail with AUTH_FAILURE
        with pytest.raises(TokenVerificationError) as missing_exc:
            await authenticate_and_resolve_actor(
                None,
                access_path=AccessPath.BACKGROUND_WORKER,
                token_verifier=token_verifier,
                session_factory=runtime_db_manager.session_factory,
                audit_service=audit_service,
            )
        assert missing_exc.value.reason_code == "MISSING_TOKEN"

        expired_token = dev_jwt_issuer.issue_token(subject="sub-worker-1", ttl_seconds=-120)
        with pytest.raises(TokenVerificationError) as exp_exc:
            await authenticate_and_resolve_actor(
                expired_token,
                access_path=AccessPath.BACKGROUND_WORKER,
                token_verifier=token_verifier,
                session_factory=runtime_db_manager.session_factory,
                audit_service=audit_service,
            )
        assert exp_exc.value.reason_code == "EXPIRED_TOKEN"

        # 2. Provision worker user, group, folder hierarchy (depth 2), and READ-only grant on root
        admin_id, worker_id, other_user_id = uuid4(), uuid4(), uuid4()
        group_id, root_folder_id, child_folder_id, isolated_folder_id = (
            uuid4(),
            uuid4(),
            uuid4(),
            uuid4(),
        )
        async with runtime_db_manager.session() as sess:
            sess.add_all(
                [
                    UserORM(
                        id=admin_id,
                        external_subject="sub-sa-bg",
                        username="sa_bg",
                        display_name="SA",
                        display_name_normalized="sa",
                        is_super_admin=True,
                        is_active=True,
                    ),
                    UserORM(
                        id=worker_id,
                        external_subject="sub-worker-1",
                        username="worker_svc",
                        display_name="سرویس پس‌زمینه",
                        display_name_normalized=normalize_fa("سرویس پس‌زمینه"),
                        is_super_admin=False,
                        is_active=True,
                    ),
                    UserORM(
                        id=other_user_id,
                        external_subject="sub-other-user",
                        username="other_user",
                        display_name="کاربر دیگر",
                        display_name_normalized=normalize_fa("کاربر دیگر"),
                        is_super_admin=False,
                        is_active=True,
                    ),
                ]
            )
            await sess.flush()
            sess.add(
                GroupORM(
                    id=group_id,
                    name="گروه عملیات",
                    name_normalized=normalize_fa("گروه عملیات"),
                    group_admin_user_id=other_user_id,
                    created_by=admin_id,
                )
            )
            await sess.flush()
            sess.add(
                GroupMembershipORM(
                    group_id=group_id,
                    user_id=worker_id,
                    assigned_by=admin_id,
                )
            )
            sess.add_all(
                [
                    FolderORM(
                        id=root_folder_id,
                        parent_id=None,
                        name="ریشه عملیات",
                        name_normalized=normalize_fa("ریشه عملیات"),
                        created_by=admin_id,
                    ),
                    FolderORM(
                        id=child_folder_id,
                        parent_id=root_folder_id,
                        name="زیرپوشه گزارش",
                        name_normalized=normalize_fa("زیرپوشه گزارش"),
                        created_by=admin_id,
                    ),
                    FolderORM(
                        id=isolated_folder_id,
                        parent_id=None,
                        name="پوشه محرمانه دیگر",
                        name_normalized=normalize_fa("پوشه محرمانه دیگر"),
                        created_by=admin_id,
                    ),
                ]
            )
            await sess.flush()
            sess.add_all(
                [
                    FolderClosureORM(
                        ancestor_id=root_folder_id, descendant_id=root_folder_id, depth=0
                    ),
                    FolderClosureORM(
                        ancestor_id=child_folder_id, descendant_id=child_folder_id, depth=0
                    ),
                    FolderClosureORM(
                        ancestor_id=root_folder_id, descendant_id=child_folder_id, depth=1
                    ),
                    FolderClosureORM(
                        ancestor_id=isolated_folder_id, descendant_id=isolated_folder_id, depth=0
                    ),
                ]
            )
            sess.add(
                GroupFolderPermissionORM(
                    id=uuid4(),
                    group_id=group_id,
                    folder_id=root_folder_id,
                    permission_level=PermissionLevel.READ.value,
                    granted_by=admin_id,
                )
            )
            await sess.commit()

        # 3. Verified BACKGROUND_WORKER token succeeds through identical TokenVerifier + Authz
        valid_token = dev_jwt_issuer.issue_token(subject="sub-worker-1", ttl_seconds=600)
        worker_actor = await authenticate_and_resolve_actor(
            valid_token,
            access_path=AccessPath.BACKGROUND_WORKER,
            token_verifier=token_verifier,
            session_factory=runtime_db_manager.session_factory,
            audit_service=audit_service,
        )
        assert worker_actor.is_authenticated is True
        assert worker_actor.access_path == AccessPath.BACKGROUND_WORKER
        assert worker_actor.user_id == worker_id
        assert group_id in worker_actor.group_ids
        assert not worker_actor.is_group_admin_for(group_id)

        async with runtime_db_manager.session() as sess:
            # Downward inherited READ on child_folder_id succeeds
            eff = await authz_service.require_folder_permission(
                sess,
                worker_actor,
                folder_id=child_folder_id,
                required=PermissionLevel.READ,
                denied_action="DOCUMENT_VIEW",
                audit_service=audit_service,
            )
            assert eff.value == "READ"

            # Existing READ visibility attempting WRITE -> deterministic 403 FORBIDDEN + audit
            with pytest.raises(ForbiddenAccessError) as write_exc:
                await authz_service.require_folder_permission(
                    sess,
                    worker_actor,
                    folder_id=child_folder_id,
                    required=PermissionLevel.WRITE,
                    denied_action="DOCUMENT_UPLOAD",
                    audit_service=audit_service,
                )
            assert write_exc.value.http_status == 403

            # Zero visibility on isolated_folder_id -> deterministic 404 NOT_FOUND + audit
            with pytest.raises(InvisibleResourceError) as invis_exc:
                await authz_service.require_folder_permission(
                    sess,
                    worker_actor,
                    folder_id=isolated_folder_id,
                    required=PermissionLevel.READ,
                    denied_action="DOCUMENT_VIEW",
                    audit_service=audit_service,
                )
            assert invis_exc.value.http_status == 404

            # Regular member calling Group Admin endpoint -> deterministic 404 NOT_FOUND + audit
            with pytest.raises(InvisibleResourceError) as ga_exc:
                await authz_service.require_group_admin(
                    worker_actor,
                    group_id=group_id,
                    denied_action="GROUP_MEMBERS_VIEW",
                    audit_service=audit_service,
                )
            assert ga_exc.value.http_status == 404

            # Non-Super-Admin calling /admin/* -> deterministic 403 FORBIDDEN + audit
            with pytest.raises(ForbiddenAccessError) as sa_exc:
                await authz_service.require_super_admin(
                    worker_actor,
                    denied_action="ADMIN_USER_CREATE",
                    audit_service=audit_service,
                )
            assert sa_exc.value.http_status == 403

        # Confirm every BACKGROUND_WORKER auth failure & authz denial was persisted with access_path
        async with runtime_db_manager.session() as sess:
            bg_audits = (
                await sess.execute(
                    select(AuditLogORM).where(
                        AuditLogORM.access_path == AccessPath.BACKGROUND_WORKER.value
                    )
                )
            ).scalars().all()
        action_counts = {a.action_type for a in bg_audits}
        assert AuditActionType.AUTH_FAILURE.value in action_counts
        assert AuditActionType.AUTHZ_DENIED.value in action_counts
        assert len(bg_audits) >= 6
