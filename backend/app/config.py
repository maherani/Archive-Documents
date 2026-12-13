"""Runtime-only Pydantic settings loader with fail-closed production security guard (T010).

All credentials, connection DSNs, identity provider URLs, storage roots, and upload
policies are loaded strictly from runtime environment variables (Constitution Principle IV).
Zero hardcoded secrets exist anywhere in this module.
"""

from __future__ import annotations

from pathlib import Path
from typing import Annotated, Literal
from urllib.parse import urlparse

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

AppEnvironment = Literal["development", "test", "staging", "production"]
StorageBackendKind = Literal["local_isolated"]

DEFAULT_ALLOWED_CONTENT_TYPES: tuple[str, ...] = (
    "application/pdf",
    "application/msword",
    "application/vnd.ms-excel",
    "application/vnd.ms-powerpoint",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "application/vnd.oasis.opendocument.text",
    "application/vnd.oasis.opendocument.spreadsheet",
    "application/vnd.oasis.opendocument.presentation",
    "image/jpeg",
    "image/png",
    "image/tiff",
    "text/plain",
)


class SecurityConfigurationError(RuntimeError):
    """Raised when runtime configuration violates mandatory fail-closed security invariants."""


class Settings(BaseSettings):
    """Validated runtime settings for the Archive-Documents core service."""

    model_config = SettingsConfigDict(
        env_file=None,
        case_sensitive=False,
        extra="ignore",
        frozen=True,
    )

    # --- Application Environment ---
    app_env: AppEnvironment = Field(default="development", alias="APP_ENV")

    # --- Database Connections (Role Separation) ---
    database_url: str = Field(alias="DATABASE_URL")
    database_migration_url: str | None = Field(default=None, alias="DATABASE_MIGRATION_URL")
    postgres_runtime_user: str = Field(default="archive_runtime", alias="POSTGRES_RUNTIME_USER")

    # --- Centralized Enterprise Identity Boundary (OIDC / JWT) ---
    oidc_issuer: str = Field(default="", alias="OIDC_ISSUER")
    oidc_audience: str = Field(default="", alias="OIDC_AUDIENCE")
    oidc_jwks_uri: str = Field(default="", alias="OIDC_JWKS_URI")
    dev_jwt_issuer_enabled: bool = Field(default=False, alias="DEV_JWT_ISSUER_ENABLED")

    # --- Idempotent, Audited Super Admin Bootstrap (External OIDC `sub` ONLY) ---
    bootstrap_super_admin_subject: str = Field(
        default="",
        alias="BOOTSTRAP_SUPER_ADMIN_SUBJECT",
    )
    bootstrap_super_admin_username: str = Field(
        default="superadmin",
        alias="BOOTSTRAP_SUPER_ADMIN_USERNAME",
    )
    bootstrap_super_admin_display_name: str = Field(
        default="System Administrator",
        alias="BOOTSTRAP_SUPER_ADMIN_DISPLAY_NAME",
    )
    bootstrap_super_admin_password: str = Field(
        default="",
        alias="BOOTSTRAP_SUPER_ADMIN_PASSWORD",
    )

    # --- Local Username/Password Authentication & Session Policies (Slice 8) ---
    auth_lockout_max_attempts: int = Field(
        default=5,
        ge=1,
        le=50,
        alias="AUTH_LOCKOUT_MAX_ATTEMPTS",
    )
    auth_lockout_duration_minutes: int = Field(
        default=15,
        ge=1,
        le=1440,
        alias="AUTH_LOCKOUT_DURATION_MINUTES",
    )
    auth_session_idle_ttl_minutes: int = Field(
        default=480,
        ge=5,
        le=43200,
        alias="AUTH_SESSION_IDLE_TTL_MINUTES",
    )
    auth_session_absolute_ttl_hours: int = Field(
        default=24,
        ge=1,
        le=720,
        alias="AUTH_SESSION_ABSOLUTE_TTL_HOURS",
    )
    auth_session_remember_ttl_hours: int = Field(
        default=168,
        ge=1,
        le=2160,
        alias="AUTH_SESSION_REMEMBER_TTL_HOURS",
    )
    auth_rate_limit_window_seconds: int = Field(
        default=60,
        ge=1,
        le=3600,
        alias="AUTH_RATE_LIMIT_WINDOW_SECONDS",
    )
    auth_rate_limit_ip_max_requests: int = Field(
        default=20,
        ge=1,
        le=1000,
        alias="AUTH_RATE_LIMIT_IP_MAX_REQUESTS",
    )
    auth_rate_limit_username_max_requests: int = Field(
        default=10,
        ge=1,
        le=1000,
        alias="AUTH_RATE_LIMIT_USERNAME_MAX_REQUESTS",
    )

    # --- Isolated Archival File Storage ---
    storage_backend: StorageBackendKind = Field(
        default="local_isolated",
        alias="STORAGE_BACKEND",
    )
    local_storage_root: Path = Field(
        default=Path("/var/lib/archive-vault"),
        alias="LOCAL_STORAGE_ROOT",
    )

    # --- Runtime-Configurable Upload Policies ---
    max_upload_size_bytes: int = Field(
        default=52_428_800,
        gt=0,
        alias="MAX_UPLOAD_SIZE_BYTES",
    )
    allowed_content_types: Annotated[tuple[str, ...], NoDecode] = Field(
        default=DEFAULT_ALLOWED_CONTENT_TYPES,
        alias="ALLOWED_CONTENT_TYPES",
    )

    @field_validator("app_env", mode="before")
    @classmethod
    def _normalize_app_env(cls, value: object) -> object:
        if isinstance(value, str):
            return value.strip().lower()
        return value

    @field_validator("database_url", mode="after")
    @classmethod
    def _validate_database_url(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("DATABASE_URL must be non-empty")
        if not (
            cleaned.startswith("postgresql+asyncpg://")
            or cleaned.startswith("postgresql://")
        ):
            raise ValueError(
                "DATABASE_URL must use a PostgreSQL scheme (postgresql+asyncpg:// or postgresql://)"
            )
        return cleaned

    @field_validator("database_migration_url", mode="after")
    @classmethod
    def _validate_database_migration_url(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            return None
        if not (
            cleaned.startswith("postgresql+asyncpg://")
            or cleaned.startswith("postgresql://")
        ):
            raise ValueError(
                "DATABASE_MIGRATION_URL must use a PostgreSQL scheme "
                "(postgresql+asyncpg:// or postgresql://)"
            )
        return cleaned

    @field_validator("allowed_content_types", mode="before")
    @classmethod
    def _parse_allowed_content_types(cls, value: object) -> tuple[str, ...]:
        if isinstance(value, str):
            items = tuple(item.strip().lower() for item in value.split(",") if item.strip())
        elif isinstance(value, (list, tuple, set, frozenset)):
            items = tuple(str(item).strip().lower() for item in value if str(item).strip())
        else:
            raise ValueError("ALLOWED_CONTENT_TYPES must be a comma-separated string or sequence")
        if not items:
            raise ValueError("ALLOWED_CONTENT_TYPES must contain at least one MIME type")
        return items

    @field_validator("postgres_runtime_user", mode="after")
    @classmethod
    def _validate_runtime_user(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("POSTGRES_RUNTIME_USER must be non-empty")
        return cleaned

    @model_validator(mode="after")
    def _enforce_security_posture(self) -> Settings:
        self.validate_security_posture()
        return self

    def validate_security_posture(self) -> None:
        """Fail-closed startup guard enforcing production OIDC/JWT invariants.

        Refuses startup whenever APP_ENV=production has DEV_JWT_ISSUER_ENABLED=true
        or is missing required enterprise OIDC_ISSUER, OIDC_AUDIENCE, or OIDC_JWKS_URI.
        """
        if self.app_env == "production":
            if self.dev_jwt_issuer_enabled:
                raise SecurityConfigurationError(
                    "FATAL: DEV_JWT_ISSUER_ENABLED=true is strictly prohibited when "
                    "APP_ENV=production; refusing startup."
                )

            missing: list[str] = []
            if not self.oidc_issuer.strip():
                missing.append("OIDC_ISSUER")
            if not self.oidc_audience.strip():
                missing.append("OIDC_AUDIENCE")
            if not self.oidc_jwks_uri.strip():
                missing.append("OIDC_JWKS_URI")
            if missing:
                raise SecurityConfigurationError(
                    "FATAL: Production startup requires enterprise OIDC configuration; "
                    f"missing: {', '.join(missing)}"
                )

            parsed_jwks = urlparse(self.oidc_jwks_uri.strip())
            if parsed_jwks.scheme not in {"https", "http"} or not parsed_jwks.netloc:
                raise SecurityConfigurationError(
                    "FATAL: OIDC_JWKS_URI must be a valid absolute URL in production."
                )
        elif not self.dev_jwt_issuer_enabled:
            missing_non_prod: list[str] = []
            if not self.oidc_issuer.strip():
                missing_non_prod.append("OIDC_ISSUER")
            if not self.oidc_audience.strip():
                missing_non_prod.append("OIDC_AUDIENCE")
            if not self.oidc_jwks_uri.strip():
                missing_non_prod.append("OIDC_JWKS_URI")
            if missing_non_prod:
                raise SecurityConfigurationError(
                    "OIDC_ISSUER, OIDC_AUDIENCE, and OIDC_JWKS_URI are required when "
                    f"DEV_JWT_ISSUER_ENABLED=false; missing: {', '.join(missing_non_prod)}"
                )


def load_settings() -> Settings:
    """Instantiate and validate runtime settings from process environment variables."""
    return Settings()
