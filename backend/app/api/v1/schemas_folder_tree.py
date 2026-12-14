"""Pydantic v2 response schemas for Slice 9 hierarchical folder trees (T003).

Kept strictly separate from locked `schemas_folders.py` so the 6-key `FolderResponse`
and 12-key `FolderRequestResponse` contracts remain 100% unmodified.
"""

from __future__ import annotations

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class FolderTreeNodeResponse(BaseModel):
    """Read-only folder node enriched with tree depth, child count, and authorized path."""

    model_config = ConfigDict(extra="forbid")

    id: UUID
    parent_id: UUID | None
    name: str = Field(min_length=1, max_length=255)
    depth: int = Field(ge=0)
    child_count: int = Field(ge=0)
    path_segments: list[str] = Field(min_length=1)
    system_tags: list[str]
    effective_permission: Literal["READ", "WRITE", "ADMIN"]
    created_at: datetime


class FolderTreeResponse(BaseModel):
    """Iterative DFS pre-order folder hierarchy tree returned by hidden tree endpoints."""

    model_config = ConfigDict(extra="forbid")

    items: list[FolderTreeNodeResponse]
    total_items: int = Field(ge=0)
