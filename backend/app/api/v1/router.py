"""Top-level `/api/v1` router assembly (T024).

Domain resource routers (US1–US6) are mounted incrementally starting in Phase 3.
"""

from __future__ import annotations

from fastapi import APIRouter

api_v1_router = APIRouter(prefix="/api/v1")
