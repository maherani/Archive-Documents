"""Strict Pydantic v2 schemas for hidden Slice 8 authentication routes (T015)."""

from __future__ import annotations

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.api.v1.schemas_identity_groups import CurrentUserResponse
from app.domain.password_policy import MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH


class LoginRequest(BaseModel):
    """Username & password login payload with pre-KDF upper length bound."""

    model_config = ConfigDict(extra="forbid")

    username: str = Field(min_length=1, max_length=150)
    password: str = Field(min_length=1, max_length=MAX_PASSWORD_LENGTH)
    remember_me: bool = False

    @field_validator("username", mode="after")
    @classmethod
    def _validate_non_blank_username(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Username must not be blank.")
        return cleaned


class LoginResponse(BaseModel):
    """Issued local session response with rotation flag and current user profile."""

    model_config = ConfigDict(extra="forbid")

    access_token: str
    token_type: Literal["bearer"] = "bearer"  # noqa: S105
    expires_at: datetime
    must_change_password: bool
    me: CurrentUserResponse


class AuthStatusResponse(BaseModel):
    """Authenticated session status for reload hydration without altering /me."""

    model_config = ConfigDict(extra="forbid")

    auth_method: Literal["local_session", "oidc_jwt"]
    must_change_password: bool
    session_expires_at: datetime | None
    me: CurrentUserResponse


class ChangePasswordRequest(BaseModel):
    """Self-service password rotation request."""

    model_config = ConfigDict(extra="forbid")

    current_password: str = Field(min_length=1, max_length=MAX_PASSWORD_LENGTH)
    new_password: str = Field(min_length=MIN_PASSWORD_LENGTH, max_length=MAX_PASSWORD_LENGTH)


class ChangePasswordResponse(BaseModel):
    """Fresh session token issued after revoking all prior user sessions."""

    model_config = ConfigDict(extra="forbid")

    access_token: str
    token_type: Literal["bearer"] = "bearer"  # noqa: S105
    expires_at: datetime
    must_change_password: Literal[False] = False
    sessions_revoked_count: int = Field(ge=0)


class AdminSetPasswordRequest(BaseModel):
    """Super-Admin-only initial password provisioning / reset request."""

    model_config = ConfigDict(extra="forbid")

    password: str = Field(min_length=MIN_PASSWORD_LENGTH, max_length=MAX_PASSWORD_LENGTH)
    must_change_password: bool = True


class AdminSetPasswordResponse(BaseModel):
    """Non-sensitive confirmation of Super Admin password provisioning/reset."""

    model_config = ConfigDict(extra="forbid")

    user_id: UUID
    must_change_password: bool
    password_updated_at: datetime
    sessions_revoked_count: int = Field(ge=0)
    lockout_cleared: bool
