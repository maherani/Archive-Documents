"""Top-level `/api/v1` router assembly (T024, T035, T036, T043, T051, T070)."""

from __future__ import annotations

from fastapi import APIRouter

from app.api.v1 import (
    admin_document_lifecycle,
    admin_groups,
    admin_user_password,
    admin_users,
    audit_logs,
    auth,
    documents,
    folder_requests,
    folder_trees,
    folders,
    group_admin,
    health,
    identity,
    permissions,
)

api_v1_router = APIRouter(prefix="/api/v1")
api_v1_router.include_router(health.router)
api_v1_router.include_router(identity.router)
api_v1_router.include_router(auth.router)
api_v1_router.include_router(admin_users.router)
api_v1_router.include_router(admin_user_password.router)
api_v1_router.include_router(admin_groups.router)
api_v1_router.include_router(group_admin.router)
api_v1_router.include_router(folders.router)
api_v1_router.include_router(folder_trees.router)
api_v1_router.include_router(folder_requests.router)
api_v1_router.include_router(permissions.router)
api_v1_router.include_router(documents.router)
api_v1_router.include_router(admin_document_lifecycle.router)
api_v1_router.include_router(audit_logs.router)
