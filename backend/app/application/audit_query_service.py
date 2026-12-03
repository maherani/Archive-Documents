"""Application service for US6 global Audit Log and Group Admin scoped oversight queries (T069).

Enforces Feature 001 User Story 6 invariants (`FR-006`, `FR-031`–`FR-035`, Q1):
- Super Admin global Audit Log inspection emits a fail-closed self-audit (`AUDIT_LOG_INSPECT`)
  and denies non-Super-Admin callers with `403 FORBIDDEN` + `AUTHZ_DENIED`.
- Group Admin activity & document metadata queries enforce dedicated single-group isolation via
  `AuthorizationService.require_group_admin` (uniform `404 NOT_FOUND` anti-leakage on any other
  group or non-Group-Admin caller) and join `folder_closure` + `group_folder_permissions` ONLY for
  that single administered `group_id` (zero cross-group leakage for multi-group members).
- Every oversight query commits a fail-closed audit record (`GROUP_ACTIVITY_INSPECT` /
  `AUDIT_LOG_INSPECT`) before returning any response (`503 AUDIT_UNAVAILABLE` on audit failure).
"""

from __future__ import annotations

from datetime import datetime
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.api.errors import AppHttpError
from app.application.audit_service import AuditSafeDetails, AuditService
from app.application.document_service import AuthorizedDocumentRow
from app.domain.authorization import AuthorizationService
from app.domain.models import (
    AccessPath,
    ActorContext,
    AuditActionType,
    AuditOutcome,
    AuditTargetType,
)
from app.infrastructure.db.orm_models import AuditLogORM
from app.infrastructure.db.repositories.audit_repo import AuditLogFilter, AuditRepository


def _validate_datetime_range(
    date_from: datetime | None,
    date_to: datetime | None,
) -> None:
    if date_from is not None and date_to is not None and date_from > date_to:
        raise AppHttpError(
            status_code=422,
            code="VALIDATION_ERROR",
            message="Inverted date range: date_from must not exceed date_to.",
        )


class AuditQueryService:
    """Read-only, fail-closed oversight query service for Super Admins and Group Admins."""

    def __init__(
        self,
        *,
        audit_service: AuditService,
        authz_service: AuthorizationService,
        audit_repo: AuditRepository | None = None,
    ) -> None:
        self._audit = audit_service
        self._authz = authz_service
        self._repo = audit_repo or AuditRepository()

    async def list_global_audit_logs(
        self,
        session: AsyncSession,
        actor: ActorContext,
        *,
        actor_user_id: UUID | None = None,
        action_type: str | None = None,
        target_type: str | None = None,
        target_id: UUID | None = None,
        scope_folder_id: UUID | None = None,
        access_path: AccessPath | None = None,
        outcome: AuditOutcome | None = None,
        date_from: datetime | None = None,
        date_to: datetime | None = None,
        page: int = 1,
        page_size: int = 20,
    ) -> tuple[list[AuditLogORM], int]:
        """Query immutable Audit Log records across the entire vault (Super Admin only)."""
        await self._authz.require_super_admin(
            actor,
            denied_action="AUDIT_LOG_INSPECT",
            audit_service=self._audit,
            target_type=AuditTargetType.AUDIT_LOG,
        )
        _validate_datetime_range(date_from, date_to)

        criteria = AuditLogFilter(
            actor_user_id=actor_user_id,
            action_type=action_type.strip() if action_type and action_type.strip() else None,
            target_type=target_type.strip() if target_type and target_type.strip() else None,
            target_id=target_id,
            scope_folder_id=scope_folder_id,
            access_path=access_path.value if access_path is not None else None,
            outcome=outcome.value if outcome is not None else None,
            date_from=date_from,
            date_to=date_to,
        )
        items, total_items = await self._repo.query_global_paginated(
            session,
            criteria=criteria,
            page=page,
            page_size=page_size,
        )

        # Mandatory fail-closed self-audit BEFORE returning any audit rows.
        await self._audit.record_and_commit(
            actor=actor,
            action_type=AuditActionType.AUDIT_LOG_INSPECT,
            outcome=AuditOutcome.SUCCESS,
            reason_code="OK",
            target_type=AuditTargetType.AUDIT_LOG,
            scope_folder_id=scope_folder_id,
            safe_details=AuditSafeDetails(
                result_count=len(items),
                detail_note="Super Admin global audit log inspection",
            ),
        )
        return items, total_items

    async def list_group_scoped_activity(
        self,
        session: AsyncSession,
        actor: ActorContext,
        *,
        group_id: UUID,
        action_type: str | None = None,
        date_from: datetime | None = None,
        date_to: datetime | None = None,
        page: int = 1,
        page_size: int = 20,
    ) -> tuple[list[AuditLogORM], int]:
        """Query folder-scoped audit activity strictly for the Group Admin's own group (FR-006)."""
        await self._authz.require_group_admin(
            actor,
            group_id=group_id,
            denied_action="GROUP_ACTIVITY_INSPECT",
            audit_service=self._audit,
        )
        _validate_datetime_range(date_from, date_to)

        cleaned_action = action_type.strip() if action_type and action_type.strip() else None
        items, total_items = await self._repo.query_group_scoped_activity(
            session,
            group_id=group_id,
            action_type=cleaned_action,
            date_from=date_from,
            date_to=date_to,
            page=page,
            page_size=page_size,
        )

        await self._audit.record_and_commit(
            actor=actor,
            action_type=AuditActionType.GROUP_ACTIVITY_INSPECT,
            outcome=AuditOutcome.SUCCESS,
            reason_code="OK",
            target_type=AuditTargetType.GROUP,
            target_id=group_id,
            safe_details=AuditSafeDetails(
                result_count=len(items),
                detail_note="Group Admin scoped activity report inspected",
            ),
        )
        return items, total_items

    async def list_group_scoped_documents(
        self,
        session: AsyncSession,
        actor: ActorContext,
        *,
        group_id: UUID,
        page: int = 1,
        page_size: int = 20,
    ) -> tuple[list[AuthorizedDocumentRow], int]:
        """List document metadata strictly inside folders authorized for `group_id` (FR-006)."""
        await self._authz.require_group_admin(
            actor,
            group_id=group_id,
            denied_action="GROUP_DOCUMENTS_INSPECT",
            audit_service=self._audit,
        )

        raw_rows, total_items = await self._repo.query_group_scoped_documents(
            session,
            group_id=group_id,
            page=page,
            page_size=page_size,
        )

        await self._audit.record_and_commit(
            actor=actor,
            action_type=AuditActionType.GROUP_ACTIVITY_INSPECT,
            outcome=AuditOutcome.SUCCESS,
            reason_code="OK",
            target_type=AuditTargetType.GROUP,
            target_id=group_id,
            safe_details=AuditSafeDetails(
                result_count=len(raw_rows),
                detail_note="Group Admin scoped document metadata inspected",
            ),
        )

        return (
            [
                AuthorizedDocumentRow(
                    document=doc,
                    effective_permission=eff,
                    system_tags=doc_tags,
                )
                for doc, eff, doc_tags in raw_rows
            ],
            total_items,
        )
