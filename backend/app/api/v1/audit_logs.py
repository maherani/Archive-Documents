"""Super Admin global immutable Audit Log query router and schemas (T070).

Security redlines (`FR-031`–`FR-035`):
- Exposes strictly read-only `GET /api/v1/admin/audit-logs` — ZERO `POST`, `PUT`, `PATCH`, or
  `DELETE` routes exist on `audit_logs`.
- Strictly Super Admin only (`403 FORBIDDEN` + `AUTHZ_DENIED` audit log for non-Super-Admin).
- Self-audits every inspection via fail-closed `AUDIT_LOG_INSPECT` (`503 AUDIT_UNAVAILABLE`).
"""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Annotated, Any, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, ConfigDict
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import (
    get_audit_service,
    get_authorization_service,
    get_current_actor,
    get_db_session,
)
from app.api.errors import AppHttpError
from app.api.v1.schemas_identity_groups import PaginationMeta
from app.application.audit_query_service import AuditQueryService
from app.application.audit_service import AuditService
from app.domain.authorization import AuthorizationService
from app.domain.jalali import CalendarKind, parse_jalali_date
from app.domain.models import AccessPath, ActorContext, AuditOutcome

router = APIRouter(tags=["AuditLogs"])


class AuditLogResponse(BaseModel):
    """Canonical immutable Audit Log response matching `contracts/openapi.yaml`."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    occurred_at: datetime
    actor_user_id: UUID | None
    actor_subject: str
    actor_role_context: str
    action_type: str
    target_type: str | None
    target_id: UUID | None
    secondary_target_id: UUID | None
    scope_folder_id: UUID | None
    access_path: Literal["UI_API", "PROGRAMMATIC_API", "BACKGROUND_WORKER"]
    outcome: Literal["SUCCESS", "DENIED", "FAILED"]
    reason_code: str
    safe_details: dict[str, Any]


class PaginatedAuditLogs(BaseModel):
    """Paginated immutable Audit Log listing."""

    items: list[AuditLogResponse]
    pagination: PaginationMeta


def parse_audit_bound_datetime(
    raw: str | None,
    *,
    calendar: CalendarKind = "gregorian",
    end_of_day: bool = False,
) -> datetime | None:
    """Parse an ISO-8601 datetime or Jalali date query bound into a timezone-aware UTC datetime."""
    if raw is None or not raw.strip():
        return None
    cleaned = raw.strip()
    if calendar == "jalali":
        parsed_date = parse_jalali_date(cleaned)
        if end_of_day:
            return datetime(
                parsed_date.year, parsed_date.month, parsed_date.day, 23, 59, 59, 999999, tzinfo=UTC
            )
        return datetime(parsed_date.year, parsed_date.month, parsed_date.day, 0, 0, 0, tzinfo=UTC)

    normalized_iso = cleaned[:-1] + "+00:00" if cleaned.endswith("Z") else cleaned
    try:
        dt = datetime.fromisoformat(normalized_iso)
    except ValueError as exc:
        raise AppHttpError(
            status_code=422,
            code="VALIDATION_ERROR",
            message=f"Invalid ISO-8601 date-time parameter: {raw!r}",
        ) from exc
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


@router.get("/admin/audit-logs", response_model=PaginatedAuditLogs)
async def list_admin_audit_logs(
    actor: Annotated[ActorContext, Depends(get_current_actor)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    audit_service: Annotated[AuditService, Depends(get_audit_service)],
    authz_service: Annotated[AuthorizationService, Depends(get_authorization_service)],
    actor_user_id: Annotated[UUID | None, Query()] = None,
    action_type: Annotated[str | None, Query()] = None,
    target_type: Annotated[str | None, Query()] = None,
    target_id: Annotated[UUID | None, Query()] = None,
    scope_folder_id: Annotated[UUID | None, Query()] = None,
    access_path: Annotated[AccessPath | None, Query()] = None,
    outcome: Annotated[AuditOutcome | None, Query()] = None,
    date_from: Annotated[str | None, Query()] = None,
    date_to: Annotated[str | None, Query()] = None,
    date_calendar: Annotated[CalendarKind, Query()] = "gregorian",
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 20,
) -> PaginatedAuditLogs:
    """Query immutable Audit Log records across the vault (Super Admin only; self-audited)."""
    parsed_from = parse_audit_bound_datetime(date_from, calendar=date_calendar, end_of_day=False)
    parsed_to = parse_audit_bound_datetime(date_to, calendar=date_calendar, end_of_day=True)

    service = AuditQueryService(audit_service=audit_service, authz_service=authz_service)
    rows, total_items = await service.list_global_audit_logs(
        session,
        actor,
        actor_user_id=actor_user_id,
        action_type=action_type,
        target_type=target_type,
        target_id=target_id,
        scope_folder_id=scope_folder_id,
        access_path=access_path,
        outcome=outcome,
        date_from=parsed_from,
        date_to=parsed_to,
        page=page,
        page_size=page_size,
    )
    return PaginatedAuditLogs(
        items=[AuditLogResponse.model_validate(r) for r in rows],
        pagination=PaginationMeta.build(page=page, page_size=page_size, total_items=total_items),
    )
