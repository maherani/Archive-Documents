"""Pydantic v2 request/response schemas for US2 folders, requests, and permissions (T043)."""

from __future__ import annotations

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.api.v1.schemas_identity_groups import PaginationMeta
from app.domain.models import FolderRequestStatus, PermissionLevel


def _require_non_blank(value: str, field_name: str) -> str:
    cleaned = value.strip()
    if not cleaned:
        raise ValueError(f"{field_name} must not be blank")
    return cleaned


class FolderCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=255)
    parent_id: UUID | None = None

    @field_validator("name")
    @classmethod
    def _val_name(cls, value: str) -> str:
        return _require_non_blank(value, "name")


class FolderUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=1, max_length=255)
    parent_id: UUID | None = None

    @field_validator("name")
    @classmethod
    def _val_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return _require_non_blank(value, "name")


class FolderResponse(BaseModel):
    id: UUID
    parent_id: UUID | None
    name: str
    system_tags: list[str]
    effective_permission: Literal["READ", "WRITE", "ADMIN"]
    created_at: datetime


class PaginatedFolders(BaseModel):
    items: list[FolderResponse]
    pagination: PaginationMeta


class FolderRequestCreatePayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    group_id: UUID
    parent_folder_id: UUID
    proposed_name: str = Field(min_length=1, max_length=255)

    @field_validator("proposed_name")
    @classmethod
    def _val_proposed(cls, value: str) -> str:
        return _require_non_blank(value, "proposed_name")


class FolderRequestApprovePayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    approved_name: str | None = Field(default=None, min_length=1, max_length=255)
    decision_reason: str | None = Field(default=None, max_length=1000)

    @field_validator("approved_name")
    @classmethod
    def _val_approved(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return _require_non_blank(value, "approved_name")


class FolderRequestRejectPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    decision_reason: str = Field(min_length=1, max_length=1000)

    @field_validator("decision_reason")
    @classmethod
    def _val_reason(cls, value: str) -> str:
        return _require_non_blank(value, "decision_reason")


class FolderRequestResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    group_id: UUID
    requested_by: UUID
    parent_folder_id: UUID
    proposed_name: str
    approved_name: str | None
    status: FolderRequestStatus
    reviewed_by: UUID | None
    reviewed_at: datetime | None
    decision_reason: str | None
    created_folder_id: UUID | None
    created_at: datetime


class PaginatedFolderRequests(BaseModel):
    items: list[FolderRequestResponse]
    pagination: PaginationMeta


class FolderPermissionSetRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    permission_level: PermissionLevel


class FolderPermissionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    group_id: UUID
    folder_id: UUID
    permission_level: PermissionLevel
    granted_by: UUID
    granted_at: datetime


class FolderPermissionListResponse(BaseModel):
    items: list[FolderPermissionResponse]
