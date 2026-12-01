"""Isolated pytest fixtures enforcing DB role separation, temp storage, and RS256 JWTs (T025).

Integration tests require a live PostgreSQL 16 instance configured via environment variables:
- `DATABASE_MIGRATION_URL`: Migration/Admin DB role (used strictly for Alembic + test teardown).
- `DATABASE_URL`: Least-privilege Runtime DB role (used exclusively for application sessions).
"""

from __future__ import annotations

import os
from collections.abc import AsyncIterator, Callable
from pathlib import Path

import httpx
import pytest
import pytest_asyncio
from app.application.audit_service import AuditService
from app.application.bootstrap_service import BootstrapService
from app.config import Settings
from app.domain.authorization import AuthorizationService
from app.infrastructure.auth.dev_issuer import DevLocalJwtIssuer
from app.infrastructure.auth.oidc_verifier import OidcJwtTokenVerifier
from app.infrastructure.db.session import DatabaseSessionManager
from app.infrastructure.storage.local_isolated import LocalIsolatedStorageBackend
from app.main import create_app
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

_ALL_APP_TABLES = (
    "audit_logs",
    "document_system_tags",
    "folder_system_tags",
    "system_tags",
    "document_versions",
    "documents",
    "group_folder_permissions",
    "folder_creation_requests",
    "folder_closure",
    "folders",
    "group_memberships",
    "groups",
    "users",
)


def _require_db_env(var_name: str) -> str:
    value = os.environ.get(var_name, "").strip()
    if not value:
        raise RuntimeError(
            f"{var_name} must be set to execute live PostgreSQL 16 integration tests."
        )
    return value


@pytest.fixture
def temp_storage_root(tmp_path: Path) -> Path:
    """Return an isolated temporary storage directory outside any webroot."""
    root = tmp_path / "vault-storage"
    root.mkdir(parents=True, exist_ok=True)
    return root


@pytest.fixture
def local_storage(temp_storage_root: Path) -> LocalIsolatedStorageBackend:
    """Return a LocalIsolatedStorageBackend rooted in an isolated temp directory."""
    return LocalIsolatedStorageBackend(temp_storage_root)


@pytest.fixture
def dev_jwt_issuer() -> DevLocalJwtIssuer:
    """Return an ephemeral RS256 DevLocalJwtIssuer strictly in APP_ENV=test."""
    return DevLocalJwtIssuer(
        app_env="test",
        issuer="http://test-local-issuer.internal",
        audience="archive-documents-test",
    )


@pytest.fixture
def token_verifier(dev_jwt_issuer: DevLocalJwtIssuer) -> OidcJwtTokenVerifier:
    """Return an OidcJwtTokenVerifier validating against dev_jwt_issuer's RS256 JWKS."""
    return dev_jwt_issuer.build_verifier()


@pytest.fixture
def test_settings(temp_storage_root: Path, dev_jwt_issuer: DevLocalJwtIssuer) -> Settings:
    """Construct validated non-production Settings bound to separate Migration & Runtime roles."""
    return Settings(
        APP_ENV="test",
        DATABASE_URL=_require_db_env("DATABASE_URL"),
        DATABASE_MIGRATION_URL=_require_db_env("DATABASE_MIGRATION_URL"),
        POSTGRES_RUNTIME_USER=os.environ.get("POSTGRES_RUNTIME_USER", "archive_runtime"),
        OIDC_ISSUER=dev_jwt_issuer.issuer,
        OIDC_AUDIENCE=dev_jwt_issuer.audience,
        OIDC_JWKS_URI="",
        DEV_JWT_ISSUER_ENABLED=True,
        BOOTSTRAP_SUPER_ADMIN_SUBJECT="oidc-sub-initial-superadmin",
        BOOTSTRAP_SUPER_ADMIN_USERNAME="superadmin",
        BOOTSTRAP_SUPER_ADMIN_DISPLAY_NAME="مدیر ارشد سامانه",
        LOCAL_STORAGE_ROOT=temp_storage_root,
    )


@pytest_asyncio.fixture
async def migration_db_manager(test_settings: Settings) -> AsyncIterator[DatabaseSessionManager]:
    """DatabaseSessionManager connected strictly as the Migration/Admin DB role."""
    manager = DatabaseSessionManager.from_migration_settings(test_settings)
    try:
        yield manager
    finally:
        await manager.dispose()


@pytest_asyncio.fixture
async def runtime_db_manager(test_settings: Settings) -> AsyncIterator[DatabaseSessionManager]:
    """DatabaseSessionManager connected strictly as the least-privilege Runtime DB role."""
    manager = DatabaseSessionManager.from_runtime_settings(test_settings)
    try:
        yield manager
    finally:
        await manager.dispose()


@pytest_asyncio.fixture
async def clean_db(migration_db_manager: DatabaseSessionManager) -> AsyncIterator[None]:
    """Clean all application tables before each integration test via Migration/Admin role only."""
    table_list = ", ".join(f"public.{t}" for t in _ALL_APP_TABLES)
    async with migration_db_manager.session() as mig_session:
        await mig_session.execute(text(f"TRUNCATE TABLE {table_list} CASCADE"))
        await mig_session.commit()
    yield


@pytest_asyncio.fixture
async def runtime_session(
    clean_db: None,
    runtime_db_manager: DatabaseSessionManager,
) -> AsyncIterator[AsyncSession]:
    """Yield a clean AsyncSession bound to the least-privilege Runtime DB role."""
    async with runtime_db_manager.session() as session:
        yield session


@pytest.fixture
def audit_service(runtime_db_manager: DatabaseSessionManager) -> AuditService:
    """Return a fail-closed AuditService writing strictly through the Runtime DB role."""
    return AuditService(runtime_db_manager.session_factory)


@pytest.fixture
def authz_service() -> AuthorizationService:
    """Return a server-side Default Deny AuthorizationService."""
    return AuthorizationService()


@pytest.fixture
def auth_headers(dev_jwt_issuer: DevLocalJwtIssuer) -> Callable[..., dict[str, str]]:
    """Build Authorization Bearer headers signed by the isolated test RS256 issuer."""

    def _make(
        subject: str,
        *,
        ttl_seconds: int = 3600,
        access_path: str | None = None,
    ) -> dict[str, str]:
        token = dev_jwt_issuer.issue_token(subject=subject, ttl_seconds=ttl_seconds)
        headers = {"Authorization": f"Bearer {token}"}
        if access_path is not None:
            headers["X-Access-Path"] = access_path
        return headers

    return _make


@pytest_asyncio.fixture
async def seeded_super_admin_subject(
    clean_db: None,
    runtime_db_manager: DatabaseSessionManager,
    audit_service: AuditService,
    test_settings: Settings,
) -> str:
    """Bootstrap an initial Super Admin via BootstrapService and return its OIDC `sub`."""
    bootstrap = BootstrapService(audit_service)
    async with runtime_db_manager.session() as session:
        result = await bootstrap.ensure_initial_super_admin(
            session,
            external_subject=test_settings.bootstrap_super_admin_subject,
            username=test_settings.bootstrap_super_admin_username,
            display_name=test_settings.bootstrap_super_admin_display_name,
        )
    return result.external_subject


@pytest_asyncio.fixture
async def api_client(
    clean_db: None,
    test_settings: Settings,
    dev_jwt_issuer: DevLocalJwtIssuer,
    token_verifier: OidcJwtTokenVerifier,
    local_storage: LocalIsolatedStorageBackend,
) -> AsyncIterator[httpx.AsyncClient]:
    """Provide an HTTPX AsyncClient wired to the full FastAPI lifespan and Runtime DB role."""
    application = create_app(
        settings=test_settings,
        token_verifier=token_verifier,
        dev_jwt_issuer=dev_jwt_issuer,
        storage_backend=local_storage,
    )
    async with application.router.lifespan_context(application):
        transport = httpx.ASGITransport(app=application)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            yield client
