"""Pydantic v2 schemas for US3 documents, metadata updates, and immutable versions (T051)."""

from __future__ import annotations

from datetime import date, datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.api.v1.schemas_identity_groups import PaginationMeta
from app.domain.jalali import CalendarKind
from app.domain.models import ClassificationLevel


def _require_non_blank(value: str, field_name: str) -> str:
    cleaned = value.strip()
    if not cleaned:
        raise ValueError(f"{field_name} must not be blank")
    return cleaned


class DocumentMetadataUpdateRequest(BaseModel):
    """Strictly allowlisted mutable upload metadata fields (`extra="forbid"`)."""

    model_config = ConfigDict(extra="forbid")

    document_number: str | None = Field(default=None, min_length=1, max_length=150)
    document_date: str | None = None
    document_date_calendar: CalendarKind = "gregorian"
    document_source: str | None = Field(default=None, min_length=1, max_length=255)
    classification_level: ClassificationLevel | None = None
    description: str | None = Field(default=None, max_length=4000)

    @field_validator("document_number")
    @classmethod
    def _val_number(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return _require_non_blank(value, "document_number")

    @field_validator("document_source")
    @classmethod
    def _val_source(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return _require_non_blank(value, "document_source")


class DocumentMoveRequest(BaseModel):
    """Super Admin single-document move payload (`extra="forbid"`)."""

    model_config = ConfigDict(extra="forbid")

    target_folder_id: UUID


class DocumentVersionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    document_id: UUID
    version_number: int
    original_filename: str
    detected_content_type: str
    size_bytes: int
    sha256_digest: str
    uploaded_by: UUID
    created_at: datetime


class DocumentVersionListResponse(BaseModel):
    items: list[DocumentVersionResponse]


class DocumentResponse(BaseModel):
    id: UUID
    folder_id: UUID
    document_number: str
    document_date: date
    document_date_jalali: str
    document_source: str
    classification_level: ClassificationLevel
    description: str | None
    current_version_number: int
    latest_version_id: UUID
    system_tags: list[str]
    uploaded_by: UUID
    effective_permission: Literal["READ", "WRITE", "ADMIN"]
    created_at: datetime
    updated_at: datetime


class PaginatedDocuments(BaseModel):
    items: list[DocumentResponse]
    pagination: PaginationMeta
