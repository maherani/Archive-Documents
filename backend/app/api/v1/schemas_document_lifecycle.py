"""Strict Pydantic v2 schemas for Slice 7 Super-Admin document lifecycle routes (T010).

Matches `data-model.md` §5 and `contracts/document-lifecycle-admin-delta.yaml`.
"""

from __future__ import annotations

from datetime import date, datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, field_validator

from app.api.v1.schemas_documents import DocumentResponse
from app.api.v1.schemas_identity_groups import PaginationMeta
from app.domain.document_lifecycle import (
    DocumentLifecycleWarning,
    LifecycleValidationError,
    normalize_note,
    normalize_reason,
)
from app.domain.models import ClassificationLevel


class SoftDeleteRequest(BaseModel):
    """Stage 1 soft-delete payload (`extra="forbid"`)."""

    model_config = ConfigDict(extra="forbid")

    reason: str

    @field_validator("reason")
    @classmethod
    def _validate_reason(cls, value: str) -> str:
        try:
            return normalize_reason(value)
        except LifecycleValidationError as exc:
            raise ValueError(str(exc)) from exc


class RestoreRequest(BaseModel):
    """Recycle Bin document restore payload (`extra="forbid"`)."""

    model_config = ConfigDict(extra="forbid")

    note: str | None = None

    @field_validator("note")
    @classmethod
    def _validate_note(cls, value: str | None) -> str | None:
        try:
            return normalize_note(value)
        except LifecycleValidationError as exc:
            raise ValueError(str(exc)) from exc


class PermanentPurgeRequest(BaseModel):
    """Stage 2 permanent-purge payload (`extra="forbid"`, `Q1 = A`)."""

    model_config = ConfigDict(extra="forbid")

    reason: str
    confirm_document_number: str

    @field_validator("reason")
    @classmethod
    def _validate_reason(cls, value: str) -> str:
        try:
            return normalize_reason(value)
        except LifecycleValidationError as exc:
            raise ValueError(str(exc)) from exc


class RecycleBinItemResponse(BaseModel):
    """Soft-deleted document projection returned by Stage 1 soft-delete and Recycle Bin listing."""

    id: UUID
    folder_id: UUID
    folder_name: str
    folder_path: str | None
    document_number: str
    document_source: str
    classification_level: ClassificationLevel
    document_date: date
    document_date_jalali: str
    current_version_number: int
    version_count: int
    deleted_at: datetime
    deleted_by_user_id: UUID
    deleted_by_display_name: str | None
    deletion_reason: str


class PaginatedRecycleBin(BaseModel):
    """Paginated Super Admin Recycle Bin listing ordered `deleted_at DESC, id ASC`."""

    items: list[RecycleBinItemResponse]
    pagination: PaginationMeta


class RestoreDocumentResponse(BaseModel):
    """Result of restoring a soft-deleted document back to `ACTIVE` (`Q3 = A`)."""

    document: DocumentResponse
    warnings: list[DocumentLifecycleWarning]


class PurgeDocumentResponse(BaseModel):
    """Summary of Stage 2 permanent purge and post-commit physical blob cleanup (`D3`)."""

    document_id: UUID
    document_number: str
    purged_version_count: int
    blobs_removed: int
    blobs_retained_shared: int
    blobs_failed: int
