"""Application service orchestrating Slice 7 two-stage document deletion (T009).

Enforces `D1`–`D4`, `Q1 = A`, `Q3 = A`, and `data-model.md` §§2–5:
- Defense-in-depth `SUPER_ADMIN` verification (the router guard already enforces `403` +
  `AUTHZ_DENIED` before body/ID/query parsing).
- Single-transaction row-locked (`SELECT ... FOR UPDATE`) mutations with fail-closed
  in-transaction auditing (`record_in_transaction` → rollback & `503 AUDIT_UNAVAILABLE` on failure).
- Stage 1 Soft Delete: captures `deleted_folder_path_snapshot`, scrubs `deletion_reason`, leaves
  version rows and physical files intact.
- Recycle Bin: paginated `SOFT_DELETED` listing (`deleted_at DESC, id ASC`) with fail-closed
  commit-before-respond auditing.
- Restore (`Q3 = A`): reactivates and flushes the document BEFORE calling
  `rebuild_document_system_tags_for_document` (`research.md` R-04), computes non-blocking
  `FOLDER_PATH_CHANGED` and `FOLDER_HAS_NO_GROUP_PERMISSIONS` notices, and rejects unavailable
  original folders with `409 ORIGINAL_FOLDER_UNAVAILABLE`.
- Stage 2 Permanent Purge (`Q1 = A`): verifies `SOFT_DELETED` state and exact trimmed
  `confirm_document_number`, snapshots version blobs, calls `purge_soft_deleted_document(uuid)`
  and records `DOCUMENT_PERMANENTLY_PURGED` in one transaction, then strictly AFTER commit
  computes the reference-checked `plan_blob_deletion` and unlinks planned blobs with missing-file
  idempotency and per-blob error isolation.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from datetime import UTC, datetime
from uuid import UUID

from fastapi import status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.errors import AppHttpError
from app.application.audit_service import AuditSafeDetails, AuditService
from app.domain.authorization import ForbiddenAccessError
from app.domain.document_lifecycle import (
    BlobCandidate,
    DocumentLifecycleWarning,
    LifecycleValidationError,
    build_path_snapshot,
    confirmation_matches,
    derive_restore_warnings,
    normalize_note,
    normalize_reason,
    plan_blob_deletion,
)
from app.domain.models import (
    ActorContext,
    AuditActionType,
    AuditOutcome,
    AuditTargetType,
    DocumentLifecycleStatus,
)
from app.domain.ports.storage import StorageBackend
from app.infrastructure.db.orm_models import DocumentORM
from app.infrastructure.db.repositories.document_lifecycle_repo import (
    DocumentLifecycleRepository,
    RecycleBinDocumentRow,
)
from app.infrastructure.db.repositories.folder_permission_repo import FolderRepository
from app.infrastructure.db.repositories.system_tag_repo import SystemTagRepository
from app.infrastructure.logging_redaction import redact_string

logger = logging.getLogger(__name__)


@dataclass(frozen=True, slots=True)
class RestoreDocumentOutcome:
    """Service result for a successful document restore."""

    document: DocumentORM
    system_tags: list[str]
    warnings: list[DocumentLifecycleWarning]


@dataclass(frozen=True, slots=True)
class PurgeDocumentOutcome:
    """Service result for a committed Stage 2 permanent purge and post-commit blob cleanup."""

    document_id: UUID
    document_number: str
    purged_version_count: int
    blobs_removed: int
    blobs_retained_shared: int
    blobs_failed: int


class DocumentLifecycleService:
    """Super-Admin-only transactional lifecycle service for soft delete, restore, and purge."""

    def __init__(
        self,
        *,
        audit_service: AuditService,
        storage_backend: StorageBackend,
        lifecycle_repo: DocumentLifecycleRepository | None = None,
        folder_repo: FolderRepository | None = None,
        system_tag_repo: SystemTagRepository | None = None,
    ) -> None:
        self._audit_service = audit_service
        self._storage_backend = storage_backend
        self._lifecycle_repo = lifecycle_repo or DocumentLifecycleRepository()
        self._folder_repo = folder_repo or FolderRepository()
        self._system_tag_repo = system_tag_repo or SystemTagRepository()

    @staticmethod
    def _assert_super_admin(actor: ActorContext) -> UUID:
        """Defense-in-depth Super Admin check returning the authenticated actor's user UUID."""
        if not (actor.is_authenticated and actor.is_super_admin and actor.user_id is not None):
            raise ForbiddenAccessError(reason_code="SUPER_ADMIN_REQUIRED")
        return actor.user_id

    async def soft_delete(
        self,
        session: AsyncSession,
        actor: ActorContext,
        *,
        document_id: UUID,
        reason: str,
    ) -> RecycleBinDocumentRow:
        """Move an `ACTIVE` document to the Recycle Bin (`SOFT_DELETED`) atomically."""
        actor_user_id = self._assert_super_admin(actor)
        try:
            normalized_reason = normalize_reason(reason)
        except LifecycleValidationError as exc:
            raise AppHttpError(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                code="VALIDATION_ERROR",
                message=str(exc),
            ) from exc
        redacted_reason = redact_string(normalized_reason)

        doc = await self._lifecycle_repo.get_for_update_including_deleted(session, document_id)
        if doc is None:
            await session.rollback()
            await self._audit_service.record_and_commit(
                actor=actor,
                action_type=AuditActionType.DOCUMENT_SOFT_DELETED,
                outcome=AuditOutcome.FAILED,
                reason_code="DOCUMENT_NOT_FOUND",
                target_type=AuditTargetType.DOCUMENT,
                target_id=document_id,
                safe_details=AuditSafeDetails(http_status=status.HTTP_404_NOT_FOUND),
            )
            raise AppHttpError(
                status_code=status.HTTP_404_NOT_FOUND,
                code="NOT_FOUND",
                message="Document not found.",
            )

        if (
            doc.deleted_at is not None
            or doc.lifecycle_status == DocumentLifecycleStatus.SOFT_DELETED.value
        ):
            folder_id = doc.folder_id
            doc_number = doc.document_number
            await session.rollback()
            await self._audit_service.record_and_commit(
                actor=actor,
                action_type=AuditActionType.DOCUMENT_SOFT_DELETED,
                outcome=AuditOutcome.DENIED,
                reason_code="DOCUMENT_ALREADY_SOFT_DELETED",
                target_type=AuditTargetType.DOCUMENT,
                target_id=document_id,
                scope_folder_id=folder_id,
                safe_details=AuditSafeDetails(
                    http_status=status.HTTP_409_CONFLICT,
                    document_number=doc_number,
                ),
            )
            raise AppHttpError(
                status_code=status.HTTP_409_CONFLICT,
                code="DOCUMENT_ALREADY_SOFT_DELETED",
                message="Document is already in the Recycle Bin.",
            )

        tag_rows = await self._system_tag_repo.list_document_tag_rows(session, doc.id)
        path_labels = [row[0] for row in tag_rows]
        if not path_labels:
            path_labels = await self._lifecycle_repo.get_folder_path_labels(session, doc.folder_id)
        path_snapshot = build_path_snapshot(path_labels)

        now = datetime.now(tz=UTC)
        doc.lifecycle_status = DocumentLifecycleStatus.SOFT_DELETED.value
        doc.deleted_at = now
        doc.deleted_by_user_id = actor_user_id
        doc.deletion_reason = redacted_reason
        doc.deleted_folder_path_snapshot = path_snapshot
        doc.updated_at = now

        try:
            await session.flush()
            await self._audit_service.record_in_transaction(
                session,
                actor=actor,
                action_type=AuditActionType.DOCUMENT_SOFT_DELETED,
                outcome=AuditOutcome.SUCCESS,
                reason_code="OK",
                target_type=AuditTargetType.DOCUMENT,
                target_id=doc.id,
                scope_folder_id=doc.folder_id,
                safe_details=AuditSafeDetails(
                    document_number=doc.document_number,
                    operation_reason=redacted_reason,
                    version_number=doc.current_version_number,
                ),
            )
            row = await self._lifecycle_repo.get_recycle_bin_row(session, doc.id)
            if row is None:
                raise RuntimeError("Soft-deleted document missing immediately after flush")
            await session.commit()
        except Exception:
            await session.rollback()
            raise

        return row

    async def list_recycle_bin(
        self,
        session: AsyncSession,
        actor: ActorContext,
        *,
        page: int = 1,
        page_size: int = 20,
    ) -> tuple[list[RecycleBinDocumentRow], int]:
        """List paginated `SOFT_DELETED` documents ordered `deleted_at DESC, id ASC`."""
        self._assert_super_admin(actor)
        rows, total_items = await self._lifecycle_repo.list_soft_deleted_paginated(
            session,
            page=page,
            page_size=page_size,
        )
        await self._audit_service.record_and_commit(
            actor=actor,
            action_type=AuditActionType.DOCUMENT_LIST_SEARCH,
            outcome=AuditOutcome.SUCCESS,
            reason_code="OK",
            target_type=AuditTargetType.DOCUMENT,
            safe_details=AuditSafeDetails(
                result_count=len(rows),
                detail_note="Super Admin Recycle Bin listing",
            ),
        )
        return rows, total_items

    async def restore(
        self,
        session: AsyncSession,
        actor: ActorContext,
        *,
        document_id: UUID,
        note: str | None = None,
    ) -> RestoreDocumentOutcome:
        """Restore a `SOFT_DELETED` document to its original folder with atomic tag rebuild."""
        actor_user_id = self._assert_super_admin(actor)
        try:
            normalized_note = normalize_note(note)
        except LifecycleValidationError as exc:
            raise AppHttpError(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                code="VALIDATION_ERROR",
                message=str(exc),
            ) from exc
        redacted_note = redact_string(normalized_note) if normalized_note is not None else None

        doc = await self._lifecycle_repo.get_for_update_including_deleted(session, document_id)
        if doc is None:
            await session.rollback()
            await self._audit_service.record_and_commit(
                actor=actor,
                action_type=AuditActionType.DOCUMENT_RESTORED,
                outcome=AuditOutcome.FAILED,
                reason_code="DOCUMENT_NOT_FOUND",
                target_type=AuditTargetType.DOCUMENT,
                target_id=document_id,
                safe_details=AuditSafeDetails(http_status=status.HTTP_404_NOT_FOUND),
            )
            raise AppHttpError(
                status_code=status.HTTP_404_NOT_FOUND,
                code="NOT_FOUND",
                message="Document not found.",
            )

        if (
            doc.deleted_at is None
            or doc.lifecycle_status != DocumentLifecycleStatus.SOFT_DELETED.value
        ):
            folder_id = doc.folder_id
            doc_number = doc.document_number
            await session.rollback()
            await self._audit_service.record_and_commit(
                actor=actor,
                action_type=AuditActionType.DOCUMENT_RESTORED,
                outcome=AuditOutcome.DENIED,
                reason_code="DOCUMENT_NOT_SOFT_DELETED",
                target_type=AuditTargetType.DOCUMENT,
                target_id=document_id,
                scope_folder_id=folder_id,
                safe_details=AuditSafeDetails(
                    http_status=status.HTTP_409_CONFLICT,
                    document_number=doc_number,
                ),
            )
            raise AppHttpError(
                status_code=status.HTTP_409_CONFLICT,
                code="DOCUMENT_NOT_SOFT_DELETED",
                message="Only soft-deleted documents in the Recycle Bin can be restored.",
            )

        folder = await self._folder_repo.get_by_id(session, doc.folder_id)
        if folder is None:
            folder_id = doc.folder_id
            doc_number = doc.document_number
            await session.rollback()
            await self._audit_service.record_and_commit(
                actor=actor,
                action_type=AuditActionType.DOCUMENT_RESTORED,
                outcome=AuditOutcome.DENIED,
                reason_code="ORIGINAL_FOLDER_UNAVAILABLE",
                target_type=AuditTargetType.DOCUMENT,
                target_id=document_id,
                scope_folder_id=folder_id,
                safe_details=AuditSafeDetails(
                    http_status=status.HTTP_409_CONFLICT,
                    document_number=doc_number,
                ),
            )
            raise AppHttpError(
                status_code=status.HTTP_409_CONFLICT,
                code="ORIGINAL_FOLDER_UNAVAILABLE",
                message="Original folder is unavailable; restore aborted.",
            )

        previous_snapshot = doc.deleted_folder_path_snapshot
        now = datetime.now(tz=UTC)
        doc.lifecycle_status = DocumentLifecycleStatus.ACTIVE.value
        doc.deleted_at = None
        doc.deleted_by_user_id = None
        doc.deletion_reason = None
        doc.deleted_folder_path_snapshot = None
        doc.restored_at = now
        doc.restored_by_user_id = actor_user_id
        doc.updated_at = now

        try:
            # Mandatory ordering (research.md R-04): flush ACTIVE / deleted_at=NULL BEFORE
            # calling rebuild_document_system_tags_for_document, which filters deleted_at IS NULL.
            await session.flush()
            await self._system_tag_repo.rebuild_document_system_tags_for_document(
                session,
                document_id=doc.id,
            )
            rebuilt_rows = await self._system_tag_repo.list_document_tag_rows(session, doc.id)
            current_labels = [row[0] for row in rebuilt_rows]
            current_path = build_path_snapshot(current_labels)

            grant_count = await self._lifecycle_repo.count_group_grants_covering_folder(
                session,
                doc.folder_id,
            )
            warnings = derive_restore_warnings(
                deleted_folder_path_snapshot=previous_snapshot,
                current_folder_path=current_path,
                group_grant_count=grant_count,
            )
            await self._audit_service.record_in_transaction(
                session,
                actor=actor,
                action_type=AuditActionType.DOCUMENT_RESTORED,
                outcome=AuditOutcome.SUCCESS,
                reason_code="OK",
                target_type=AuditTargetType.DOCUMENT,
                target_id=doc.id,
                scope_folder_id=doc.folder_id,
                safe_details=AuditSafeDetails(
                    document_number=doc.document_number,
                    operation_reason=redacted_note,
                    folder_path_changed="FOLDER_PATH_CHANGED" in warnings,
                    folder_has_group_grants=grant_count > 0,
                ),
            )
            await session.commit()
        except Exception:
            await session.rollback()
            raise

        return RestoreDocumentOutcome(
            document=doc,
            system_tags=current_labels,
            warnings=warnings,
        )

    async def permanent_purge(
        self,
        session: AsyncSession,
        actor: ActorContext,
        *,
        document_id: UUID,
        reason: str,
        confirm_document_number: str,
    ) -> PurgeDocumentOutcome:
        """Permanently purge a `SOFT_DELETED` document (`Q1 = A`) and clean blobs post-commit."""
        self._assert_super_admin(actor)
        try:
            normalized_reason = normalize_reason(reason)
        except LifecycleValidationError as exc:
            raise AppHttpError(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                code="VALIDATION_ERROR",
                message=str(exc),
            ) from exc
        redacted_reason = redact_string(normalized_reason)

        doc = await self._lifecycle_repo.get_for_update_including_deleted(session, document_id)
        if doc is None:
            await session.rollback()
            await self._audit_service.record_and_commit(
                actor=actor,
                action_type=AuditActionType.DOCUMENT_PERMANENTLY_PURGED,
                outcome=AuditOutcome.FAILED,
                reason_code="DOCUMENT_NOT_FOUND",
                target_type=AuditTargetType.DOCUMENT,
                target_id=document_id,
                safe_details=AuditSafeDetails(http_status=status.HTTP_404_NOT_FOUND),
            )
            raise AppHttpError(
                status_code=status.HTTP_404_NOT_FOUND,
                code="NOT_FOUND",
                message="Document not found.",
            )

        if (
            doc.deleted_at is None
            or doc.lifecycle_status != DocumentLifecycleStatus.SOFT_DELETED.value
        ):
            folder_id = doc.folder_id
            doc_number = doc.document_number
            await session.rollback()
            await self._audit_service.record_and_commit(
                actor=actor,
                action_type=AuditActionType.DOCUMENT_PERMANENTLY_PURGED,
                outcome=AuditOutcome.DENIED,
                reason_code="DOCUMENT_NOT_SOFT_DELETED",
                target_type=AuditTargetType.DOCUMENT,
                target_id=document_id,
                scope_folder_id=folder_id,
                safe_details=AuditSafeDetails(
                    http_status=status.HTTP_409_CONFLICT,
                    document_number=doc_number,
                ),
            )
            raise AppHttpError(
                status_code=status.HTTP_409_CONFLICT,
                code="DOCUMENT_NOT_SOFT_DELETED",
                message="Document must be moved to the Recycle Bin before permanent purge.",
            )

        doc_number = doc.document_number
        folder_id = doc.folder_id
        if not confirmation_matches(confirm_document_number, doc_number):
            await session.rollback()
            await self._audit_service.record_and_commit(
                actor=actor,
                action_type=AuditActionType.DOCUMENT_PERMANENTLY_PURGED,
                outcome=AuditOutcome.FAILED,
                reason_code="CONFIRMATION_MISMATCH",
                target_type=AuditTargetType.DOCUMENT,
                target_id=document_id,
                scope_folder_id=folder_id,
                safe_details=AuditSafeDetails(
                    http_status=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    document_number=doc_number,
                ),
            )
            raise AppHttpError(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                code="VALIDATION_ERROR",
                message="Confirmation document number does not match the target document.",
            )

        versions = await self._lifecycle_repo.list_versions_for_purge(session, document_id)
        candidates = [
            BlobCandidate(storage_key=v.storage_key, sha256_digest=v.sha256_digest)
            for v in versions
        ]

        try:
            purged_count = await self._lifecycle_repo.call_purge_routine(session, document_id)
            if purged_count != len(versions):
                raise RuntimeError(
                    f"Purge routine deleted {purged_count} version rows; expected {len(versions)}"
                )
            await self._audit_service.record_in_transaction(
                session,
                actor=actor,
                action_type=AuditActionType.DOCUMENT_PERMANENTLY_PURGED,
                outcome=AuditOutcome.SUCCESS,
                reason_code="OK",
                target_type=AuditTargetType.DOCUMENT,
                target_id=document_id,
                scope_folder_id=folder_id,
                safe_details=AuditSafeDetails(
                    document_number=doc_number,
                    operation_reason=redacted_reason,
                    purged_version_count=purged_count,
                ),
            )
            await session.commit()
        except Exception:
            await session.rollback()
            raise

        # Strictly post-commit physical blob cleanup (`data-model.md` §3.3 & §4, R-05).
        # Any audit/DB failure above has already rolled back and exited without touching disk.
        deduplicates_by_digest = bool(
            getattr(self._storage_backend, "deduplicates_by_digest", False)
        )
        ref_keys = await self._lifecycle_repo.referenced_storage_keys(
            session,
            [c.storage_key for c in candidates],
        )
        ref_digests = (
            await self._lifecycle_repo.referenced_digests(
                session,
                [c.sha256_digest for c in candidates],
            )
            if deduplicates_by_digest
            else set()
        )
        await session.rollback()

        plan = plan_blob_deletion(
            candidates,
            referenced_keys=ref_keys,
            referenced_digests=ref_digests,
            deduplicates_by_digest=deduplicates_by_digest,
        )

        blobs_removed = 0
        blobs_failed = 0
        for storage_key in plan.delete:
            try:
                await self._storage_backend.delete_blob(storage_key)
                blobs_removed += 1
            except Exception as exc:
                blobs_failed += 1
                logger.error(
                    "Post-commit blob unlink failed for purged document %s: %s",
                    document_id,
                    redact_string(str(exc)),
                )

        return PurgeDocumentOutcome(
            document_id=document_id,
            document_number=doc_number,
            purged_version_count=purged_count,
            blobs_removed=blobs_removed,
            blobs_retained_shared=len(plan.retained_shared),
            blobs_failed=blobs_failed,
        )
