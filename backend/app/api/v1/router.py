"""Top-level `/api/v1` router assembly (T024, T035, T036)."""

from __future__ import annotations

from fastapi import APIRouter

from app.api.v1 import admin_groups, admin_users, group_admin, health, identity

api_v1_router = APIRouter(prefix="/api/v1")
api_v1_router.include_router(health.router)
api_v1_router.include_router(identity.router)
api_v1_router.include_router(admin_users.router)
api_v1_router.include_router(admin_groups.router)
api_v1_router.include_router(group_admin.router)
