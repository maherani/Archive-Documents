"""Pydantic v2 request/response schemas for US1 endpoints matching contracts/openapi.yaml (T034)."""

from __future__ import annotations

import math
import re
from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def _require_non_blank(value: str, field_name: str) -> str:
    cleaned = value.strip()
    if not cleaned:
        raise ValueError(f"{field_name} must not be blank")
    return cleaned


def _validate_optional_email(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    if not cleaned:
        return None
    if len(cleaned) > 255 or not _EMAIL_RE.match(cleaned):
        raise ValueError("Invalid email address format")
    return cleaned.lower()


class HealthResponse(BaseModel):
    status: Literal["ok"] = "ok"


class PaginationMeta(BaseModel):
    page: int
    page_size: int
    total_items: int
    total_pages: int

    @classmethod
    def build(cls, *, page: int, page_size: int, total_items: int) -> PaginationMeta:
        total_pages = math.ceil(total_items / page_size) if total_items > 0 else 0
        return cls(
            page=page,
            page_size=page_size,
            total_items=total_items,
            total_pages=total_pages,
        )


class UserCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    external_subject: str = Field(min_length=1, max_length=255)
    username: str = Field(min_length=1, max_length=150)
    display_name: str = Field(min_length=1, max_length=255)
    email: str | None = None
    is_super_admin: bool = False

    @field_validator("external_subject")
    @classmethod
    def _val_sub(cls, value: str) -> str:
        return _require_non_blank(value, "external_subject")

    @field_validator("username")
    @classmethod
    def _val_username(cls, value: str) -> str:
        return _require_non_blank(value, "username")

    @field_validator("display_name")
    @classmethod
    def _val_display(cls, value: str) -> str:
        return _require_non_blank(value, "display_name")

    @field_validator("email")
    @classmethod
    def _val_email(cls, value: str | None) -> str | None:
        return _validate_optional_email(value)


class UserUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    display_name: str | None = Field(default=None, min_length=1, max_length=255)
    email: str | None = None
    is_active: bool | None = None
    is_super_admin: bool | None = None

    @field_validator("display_name")
    @classmethod
    def _val_display(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return _require_non_blank(value, "display_name")

    @field_validator("email")
    @classmethod
    def _val_email(cls, value: str | None) -> str | None:
        return _validate_optional_email(value)


class UserResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    external_subject: str
    username: str
    display_name: str
    email: str | None
    is_super_admin: bool
    is_active: bool
    created_at: datetime


class CurrentUserGroupItem(BaseModel):
    id: UUID
    name: str
    is_group_admin: bool


class CurrentUserResponse(BaseModel):
    user: UserResponse
    groups: list[CurrentUserGroupItem]
    administered_group_ids: list[UUID]


class GroupCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=200)
    group_admin_user_id: UUID | None = None

    @field_validator("name")
    @classmethod
    def _val_name(cls, value: str) -> str:
        return _require_non_blank(value, "name")


class GroupUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=200)

    @field_validator("name")
    @classmethod
    def _val_name(cls, value: str) -> str:
        return _require_non_blank(value, "name")


class GroupAdminAssignRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    user_id: UUID | None


class GroupMemberAddRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    user_id: UUID


class GroupResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    group_admin_user_id: UUID | None
    created_at: datetime


class GroupMemberResponse(BaseModel):
    user_id: UUID
    username: str
    display_name: str
    is_group_admin: bool
    assigned_at: datetime


class PaginatedUsers(BaseModel):
    items: list[UserResponse]
    pagination: PaginationMeta


class AdminUserListItemResponse(UserResponse):
    """Additive user list item returned solely by GET /api/v1/admin/users with batched groups."""

    groups: list[CurrentUserGroupItem] = Field(default_factory=list)


class PaginatedAdminUsers(BaseModel):
    items: list[AdminUserListItemResponse]
    pagination: PaginationMeta


class PaginatedGroups(BaseModel):
    items: list[GroupResponse]
    pagination: PaginationMeta


class PaginatedGroupMembers(BaseModel):
    items: list[GroupMemberResponse]
    pagination: PaginationMeta


class DevTokenRequest(BaseModel):
    """Non-production-only helper payload for issuing RS256 dev/test JWTs."""

    model_config = ConfigDict(extra="forbid")

    subject: str = Field(min_length=1, max_length=255)
    ttl_seconds: int = Field(default=3600, ge=60, le=86400)

    @field_validator("subject")
    @classmethod
    def _val_sub(cls, value: str) -> str:
        return _require_non_blank(value, "subject")


class DevTokenResponse(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = Field(default="bearer")
