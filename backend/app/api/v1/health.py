"""Health check endpoint (`/api/v1/health`) verifying DB & isolated storage readiness (T035)."""

from __future__ import annotations

from typing import cast

from fastapi import APIRouter, Request, status
from sqlalchemy import text

from app.api.errors import AppHttpError
from app.api.v1.schemas_identity_groups import HealthResponse
from app.infrastructure.db.session import DatabaseSessionManager
from app.infrastructure.storage.local_isolated import LocalIsolatedStorageBackend

router = APIRouter(tags=["Health"])


@router.get("/health", response_model=HealthResponse)
async def get_health(request: Request) -> HealthResponse:
    """Service liveness and database/storage readiness check (unauthenticated)."""
    db_manager = cast(DatabaseSessionManager, request.app.state.db_manager)
    storage_backend = request.app.state.storage_backend

    try:
        async with db_manager.session() as session:
            await session.execute(text("SELECT 1"))
    except Exception as exc:
        raise AppHttpError(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            code="DEPENDENCY_UNAVAILABLE",
            message="Primary database is currently unavailable.",
        ) from exc

    if isinstance(storage_backend, LocalIsolatedStorageBackend):
        if not storage_backend.blobs_dir.is_dir() or not storage_backend.staging_dir.is_dir():
            raise AppHttpError(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                code="DEPENDENCY_UNAVAILABLE",
                message="Isolated archival storage is currently unavailable.",
            )

    return HealthResponse(status="ok")
