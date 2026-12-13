"""Fail-closed AuditService with strict allowlisted safe_details validation (T021).

Guarantees (FR-031 to FR-034, Constitution Principle IV):
- Mutating operations record audit entries INSIDE the same ACID transaction
  (`record_in_transaction`).
- Read, download, search, denial, and auth-failure operations commit audit entries BEFORE returning
  any response (`record_and_commit`).
- Any audit persistence failure raises `AuditUnavailableError` -> HTTP `503 AUDIT_UNAVAILABLE`.
- `AuditSafeDetails` strictly forbids unknown keys (`extra="forbid"`) and scrubs string values
  so zero tokens, credentials, secrets, or raw file payloads ever enter `audit_logs`.
"""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any
from uuid import UUID, uuid4

from pydantic import BaseModel, ConfigDict, model_validator
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.domain.models import (
    ActorContext,
    AuditActionType,
    AuditOutcome,
    AuditTargetType,
)
from app.infrastructure.db.orm_models import AuditLogORM
from app.infrastructure.db.repositories.audit_repo import AuditRepository
from app.infrastructure.logging_redaction import redact_string


class AuditUnavailableError(RuntimeError):
    """Raised when fail-closed Audit Log persistence fails (maps to HTTP 503)."""


class AuditSafeDetails(BaseModel):
    """Strictly allowlisted non-sensitive metadata persisted in `audit_logs.safe_details`."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    changed_fields: list[str] | None = None
    proposed_name: str | None = None
    approved_name: str | None = None
    decision_reason: str | None = None
    old_name: str | None = None
    new_name: str | None = None
    source_folder_id: str | None = None
    target_folder_id: str | None = None
    permission_level: str | None = None
    version_number: int | None = None
    expected_version: int | None = None
    current_version: int | None = None
    retagged_count: int | None = None
    classification_level: str | None = None
    detected_content_type: str | None = None
    size_bytes: int | None = None
    result_count: int | None = None
    filter_tags: list[str] | None = None
    http_status: int | None = None
    denied_action: str | None = None
    bootstrap: bool | None = None
    worker_job: str | None = None
    detail_note: str | None = None
    document_number: str | None = None
    operation_reason: str | None = None
    purged_version_count: int | None = None
    folder_path_changed: bool | None = None
    folder_has_group_grants: bool | None = None
    must_change_password: bool | None = None
    sessions_revoked_count: int | None = None
    failed_attempts_count: int | None = None
    lockout_minutes: int | None = None
    auth_method: str | None = None

    @model_validator(mode="before")
    @classmethod
    def _scrub_string_fields(cls, data: Any) -> Any:
        if not isinstance(data, Mapping):
            return data
        cleaned: dict[str, Any] = {}
        for key, value in data.items():
            if isinstance(value, str):
                cleaned[key] = redact_string(value)
            elif isinstance(value, list):
                cleaned[key] = [
                    redact_string(item) if isinstance(item, str) else item for item in value
                ]
            else:
                cleaned[key] = value
        return cleaned

    def to_json_dict(self) -> dict[str, Any]:
        """Serialize non-null allowlisted fields for JSONB storage."""
        return self.model_dump(exclude_none=True)


def _coerce_safe_details(
    safe_details: AuditSafeDetails | Mapping[str, Any] | None,
) -> dict[str, Any]:
    if safe_details is None:
        return {}
    if isinstance(safe_details, AuditSafeDetails):
        return safe_details.to_json_dict()
    validated = AuditSafeDetails.model_validate(dict(safe_details))
    return validated.to_json_dict()


class AuditService:
    """Fail-closed service persisting immutable Audit Log entries via the Runtime DB role."""

    def __init__(
        self,
        session_factory: async_sessionmaker[AsyncSession],
        *,
        repository: AuditRepository | None = None,
    ) -> None:
        self._session_factory = session_factory
        self._repository = repository or AuditRepository()

    def _build_entry(
        self,
        *,
        actor: ActorContext,
        action_type: AuditActionType,
        outcome: AuditOutcome,
        reason_code: str,
        target_type: AuditTargetType | None = None,
        target_id: UUID | None = None,
        secondary_target_id: UUID | None = None,
        scope_folder_id: UUID | None = None,
        safe_details: AuditSafeDetails | Mapping[str, Any] | None = None,
    ) -> AuditLogORM:
        safe_payload = _coerce_safe_details(safe_details)
        return AuditLogORM(
            id=uuid4(),
            actor_user_id=actor.user_id,
            actor_subject=redact_string(actor.external_subject),
            actor_role_context=actor.role_context.value,
            action_type=action_type.value,
            target_type=target_type.value if target_type is not None else None,
            target_id=target_id,
            secondary_target_id=secondary_target_id,
            scope_folder_id=scope_folder_id,
            access_path=actor.access_path.value,
            outcome=outcome.value,
            reason_code=redact_string(reason_code.strip() or "OK"),
            safe_details=safe_payload,
        )

    async def record_in_transaction(
        self,
        session: AsyncSession,
        *,
        actor: ActorContext,
        action_type: AuditActionType,
        outcome: AuditOutcome,
        reason_code: str,
        target_type: AuditTargetType | None = None,
        target_id: UUID | None = None,
        secondary_target_id: UUID | None = None,
        scope_folder_id: UUID | None = None,
        safe_details: AuditSafeDetails | Mapping[str, Any] | None = None,
    ) -> AuditLogORM:
        """Persist an audit entry inside an active domain mutation transaction (fail-closed)."""
        entry = self._build_entry(
            actor=actor,
            action_type=action_type,
            outcome=outcome,
            reason_code=reason_code,
            target_type=target_type,
            target_id=target_id,
            secondary_target_id=secondary_target_id,
            scope_folder_id=scope_folder_id,
            safe_details=safe_details,
        )
        try:
            return await self._repository.insert(session, entry)
        except Exception as exc:
            raise AuditUnavailableError(
                "Mandatory fail-closed Audit Log write failed inside transaction"
            ) from exc

    async def record_and_commit(
        self,
        *,
        actor: ActorContext,
        action_type: AuditActionType,
        outcome: AuditOutcome,
        reason_code: str,
        target_type: AuditTargetType | None = None,
        target_id: UUID | None = None,
        secondary_target_id: UUID | None = None,
        scope_folder_id: UUID | None = None,
        safe_details: AuditSafeDetails | Mapping[str, Any] | None = None,
    ) -> AuditLogORM:
        """Commit an audit entry in an isolated transaction prior to returning a response."""
        entry = self._build_entry(
            actor=actor,
            action_type=action_type,
            outcome=outcome,
            reason_code=reason_code,
            target_type=target_type,
            target_id=target_id,
            secondary_target_id=secondary_target_id,
            scope_folder_id=scope_folder_id,
            safe_details=safe_details,
        )
        try:
            async with self._session_factory() as audit_session:
                inserted = await self._repository.insert(audit_session, entry)
                await audit_session.commit()
                return inserted
        except Exception as exc:
            raise AuditUnavailableError(
                "Mandatory fail-closed Audit Log persistence failed"
            ) from exc
