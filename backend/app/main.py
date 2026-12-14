"""FastAPI application entrypoint with fail-closed security lifespan (T024).

Security Guarantees (Constitution Principle IV):
- Installs `SensitiveDataRedactionFilter` before serving any request.
- Validates runtime security posture during lifespan startup (`validate_security_posture`),
  refusing startup immediately when `APP_ENV=production` enables `DEV_JWT_ISSUER_ENABLED`
  or omits required enterprise OIDC settings.
- Connects application sessions exclusively via the least-privilege Runtime DB role.
- Registers zero-leakage error handlers
  (`401`, `403`, `404`, `409`, `413`, `415`, `422`, `500`, `503`).
"""

from __future__ import annotations

from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from uuid import uuid4

from fastapi import FastAPI, Request, Response

from app.api.errors import register_exception_handlers
from app.api.v1.router import api_v1_router
from app.application.audit_service import AuditService
from app.config import Settings, load_settings
from app.domain.authorization import AuthorizationService
from app.domain.ports.identity import TokenVerifier
from app.domain.ports.storage import StorageBackend
from app.infrastructure.auth.dev_issuer import DevLocalJwtIssuer
from app.infrastructure.auth.oidc_verifier import OidcJwtTokenVerifier
from app.infrastructure.auth.rate_limiter import LoginRateLimiter
from app.infrastructure.db.session import DatabaseSessionManager
from app.infrastructure.logging_redaction import install_redaction_filter
from app.infrastructure.storage.local_isolated import LocalIsolatedStorageBackend


def create_app(
    settings: Settings | None = None,
    *,
    token_verifier: TokenVerifier | None = None,
    dev_jwt_issuer: DevLocalJwtIssuer | None = None,
    storage_backend: StorageBackend | None = None,
) -> FastAPI:
    """Create and configure the Archive-Documents FastAPI application."""

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        active_settings = settings if settings is not None else load_settings()
        # Mandatory fail-closed production security check on startup.
        active_settings.validate_security_posture()

        install_redaction_filter(
            extra_secrets=(
                active_settings.database_url,
                active_settings.database_migration_url or "",
                active_settings.bootstrap_super_admin_password,
            )
        )

        db_manager = DatabaseSessionManager.from_runtime_settings(active_settings)
        active_storage: StorageBackend = (
            storage_backend
            if storage_backend is not None
            else LocalIsolatedStorageBackend(active_settings.local_storage_root)
        )

        active_dev_issuer: DevLocalJwtIssuer | None = dev_jwt_issuer
        active_verifier: TokenVerifier
        if token_verifier is not None:
            active_verifier = token_verifier
        elif active_settings.dev_jwt_issuer_enabled:
            active_dev_issuer = active_dev_issuer or DevLocalJwtIssuer.from_settings(
                active_settings
            )
            active_verifier = active_dev_issuer.build_verifier()
        else:
            active_verifier = OidcJwtTokenVerifier.from_jwks_uri(
                issuer=active_settings.oidc_issuer,
                audience=active_settings.oidc_audience,
                jwks_uri=active_settings.oidc_jwks_uri,
            )

        app.state.settings = active_settings
        app.state.db_manager = db_manager
        app.state.storage_backend = active_storage
        app.state.dev_jwt_issuer = active_dev_issuer
        app.state.token_verifier = active_verifier
        app.state.audit_service = AuditService(db_manager.session_factory)
        app.state.authorization_service = AuthorizationService()
        app.state.login_rate_limiter = LoginRateLimiter(
            window_seconds=active_settings.auth_rate_limit_window_seconds,
            ip_max_requests=active_settings.auth_rate_limit_ip_max_requests,
            username_max_requests=active_settings.auth_rate_limit_username_max_requests,
        )

        try:
            yield
        finally:
            await db_manager.dispose()

    application = FastAPI(
        title="Archive-Documents Core Vault API",
        version="1.0.0",
        lifespan=lifespan,
    )

    @application.middleware("http")
    async def _attach_request_id(
        request: Request,
        call_next: Callable[[Request], Awaitable[Response]],
    ) -> Response:
        request_id = request.headers.get("X-Request-ID") or str(uuid4())
        request.state.request_id = request_id
        response = await call_next(request)
        response.headers["X-Request-ID"] = request_id
        return response

    register_exception_handlers(application)
    application.include_router(api_v1_router)
    return application


app = create_app()
