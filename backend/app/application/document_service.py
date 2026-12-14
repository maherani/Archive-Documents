"""Application service for US3 atomic upload, metadata edit, versioning & verified download (T050).

Enforces all Feature 001 User Story 3 invariants (`FR-017`–`FR-025`, Q2, Q5, Q6):
- Streaming upload staging + real-payload `libmagic`/manifest inspection + runtime size ceiling
  (default 50 MB) with zero partial DB rows and zero orphaned blobs on any rejection/rollback.
- Dual ISO / Jalali `document_date` parsing with strict leap-year validation.
- Informational-only `classification_level` (never restricting `READ`/`WRITE` access).
- Post-upload metadata editing strictly for original uploader with active `WRITE` or Super Admin,
  preserving immutable fields and locked System Tags (`403` vs `404` deterministic semantics).
- Immutable versioning with row-locked optimistic concurrency (`expected_version` -> `409
  VERSION_CONFLICT`, zero orphaned blobs, audited conflict).
- Pre-flight SHA-256 integrity-verified downloads (`500 INTEGRITY_VERIFICATION_FAILED` +
  high-priority `INTEGRITY_VERIFICATION_FAILURE` Audit Log on tamper with zero bytes streamed).
- Zero file/version deletion operations for regular users (`FR-023`).
- Fail-closed Audit Log recording on every operation, denial, and failure (`503 AUDIT_UNAVAILABLE`).
"""

from __future__ import annotations

import re
from collections.abc import AsyncIterator
from dataclasses import dataclass
from datetime import UTC, datetime
from urllib.parse import quote
from uuid import UUID, uuid4

from sqlalchemy.ext.asyncio import AsyncSession

from app.api.errors import (
    AppHttpError,
    UnsupportedMediaTypeHttpError,
    VersionConflictError,
)
from app.application.audit_service import AuditSafeDetails, AuditService
from app.application.system_tag_service import SystemTagService
from app.domain.authorization import AuthorizationService, InvisibleResourceError
from app.domain.jalali import CalendarKind, parse_date_range, parse_document_date
from app.domain.models import (
    ActorContext,
    AuditActionType,
    AuditOutcome,
    AuditTargetType,
    ClassificationLevel,
    DocumentLifecycleStatus,
    EffectivePermission,
    PermissionLevel,
)
from app.domain.normalization import normalize_fa, normalize_optional_fa, normalize_tag_list
from app.domain.ports.storage import (
    BlobNotFoundError,
    IntegrityVerificationError,
    PayloadEmptyError,
    PayloadTooLargeError,
    StorageBackend,
)
from app.domain.unified_search import parse_unified_search_query
from app.infrastructure.content_inspection import ContentInspector, DisallowedContentTypeError
from app.infrastructure.db.orm_models import DocumentORM, DocumentVersionORM
from app.infrastructure.db.repositories.document_repo import (
    DocumentRepository,
    DocumentSearchFilter,
)
from app.infrastructure.db.repositories.folder_permission_repo import FolderRepository

_CTRL_CHARS_RE = re.compile(r"[\x00-\x1f\x7f]")


@dataclass(frozen=True, slots=True)
class AuthorizedDocumentRow:
    """Document record paired with effective permission and locked System Tags."""

    document: DocumentORM
    effective_permission: EffectivePermission
    system_tags: list[str]


@dataclass(frozen=True, slots=True)
class VerifiedDownload:
    """Pre-flight SHA-256 verified download stream and safe HTTP response metadata."""

    stream: AsyncIterator[bytes]
    version: DocumentVersionORM
    content_disposition: str


def sanitize_original_filename(raw_filename: str | None) -> str:
    """Sanitize display filename metadata (never used in disk storage paths)."""
    if not raw_filename:
        return "document.bin"
    # Strip any directory components supplied by hostile clients.
    leaf = raw_filename.replace("\\", "/").split("/")[-1]
    cleaned = _CTRL_CHARS_RE.sub("", leaf).strip()
    if not cleaned:
        return "document.bin"
    return cleaned[:255]


def build_content_disposition(filename: str) -> str:
    """Build RFC 5987 safe Content-Disposition header supporting Persian/Unicode filenames."""
    safe_name = sanitize_original_filename(filename)
    ascii_fallback = "".join(
        ch if 32 <= ord(ch) < 127 and ch not in {'"', "\\", ";"} else "_" for ch in safe_name
    ).strip("_")
    if not ascii_fallback:
        ascii_fallback = "document"
    encoded_utf8 = quote(safe_name, safe="")
    return f"attachment; filename=\"{ascii_fallback}\"; filename*=UTF-8''{encoded_utf8}"


class DocumentService:
    """Transactional orchestration for archival documents, versions, and verified downloads."""

    def __init__(
        self,
        *,
        audit_service: AuditService,
        authz_service: AuthorizationService,
        storage_backend: StorageBackend,
        content_inspector: ContentInspector,
        max_upload_size_bytes: int,
        doc_repo: DocumentRepository | None = None,
        folder_repo: FolderRepository | None = None,
        system_tag_service: SystemTagService | None = None,
    ) -> None:
        self._audit = audit_service
        self._authz = authz_service
        self._storage = storage_backend
        self._inspector = content_inspector
        self._max_upload_size_bytes = max_upload_size_bytes
        self._docs = doc_repo or DocumentRepository()
        self._folders = folder_repo or FolderRepository()
        self._system_tags = system_tag_service or SystemTagService(audit_service=audit_service)

    # ------------------------------------------------------------------
    # Atomic Document Upload (Version 1)
    # ------------------------------------------------------------------
    async def upload_document(
        self,
        session: AsyncSession,
        actor: ActorContext,
        *,
        folder_id: UUID,
        stream: AsyncIterator[bytes],
        original_filename: str | None,
        document_number: str,
        document_date_raw: str,
        document_date_calendar: CalendarKind,
        document_source: str,
        classification_level: ClassificationLevel,
        description: str | None = None,
    ) -> AuthorizedDocumentRow:
        if not actor.is_authenticated or actor.user_id is None:
            raise AppHttpError(status_code=401, code="UNAUTHORIZED", message="Unauthenticated")

        folder = await self._folders.get_by_id(session, folder_id)
        if folder is None:
            await self._audit.record_and_commit(
                actor=actor,
                action_type=AuditActionType.AUTHZ_DENIED,
                outcome=AuditOutcome.DENIED,
                reason_code="DEFAULT_DENY_NO_VISIBILITY",
                target_type=AuditTargetType.FOLDER,
                target_id=folder_id,
                safe_details=AuditSafeDetails(http_status=404, denied_action="DOCUMENT_UPLOAD"),
            )
            raise InvisibleResourceError(reason_code="DEFAULT_DENY_NO_VISIBILITY")

        effective = await self._authz.require_folder_permission(
            session,
            actor,
            folder_id=folder.id,
            required=PermissionLevel.WRITE,
            denied_action="DOCUMENT_UPLOAD",
            audit_service=self._audit,
            target_type=AuditTargetType.FOLDER,
            target_id=folder.id,
        )

        # Strict metadata validation prior to touching storage.
        cleaned_number = document_number.strip()
        cleaned_source = document_source.strip()
        cleaned_desc = (
            description.strip() if description is not None and description.strip() else None
        )
        if not cleaned_number or not cleaned_source:
            await self._audit.record_and_commit(
                actor=actor,
                action_type=AuditActionType.DOCUMENT_UPLOAD,
                outcome=AuditOutcome.FAILED,
                reason_code="INCOMPLETE_METADATA",
                target_type=AuditTargetType.DOCUMENT,
                scope_folder_id=folder.id,
                safe_details=AuditSafeDetails(http_status=422),
            )
            raise AppHttpError(
                status_code=422,
                code="VALIDATION_ERROR",
                message="Mandatory upload metadata fields must not be blank.",
            )

        parsed_date = parse_document_date(document_date_raw, calendar=document_date_calendar)

        # Stream into isolated staging while enforcing size ceiling and hashing SHA-256.
        try:
            staged = await self._storage.stage_and_hash(
                stream,
                max_size_bytes=self._max_upload_size_bytes,
            )
        except PayloadEmptyError:
            await self._audit.record_and_commit(
                actor=actor,
                action_type=AuditActionType.DOCUMENT_UPLOAD,
                outcome=AuditOutcome.FAILED,
                reason_code="EMPTY_PAYLOAD",
                target_type=AuditTargetType.DOCUMENT,
                scope_folder_id=folder.id,
                safe_details=AuditSafeDetails(http_status=422),
            )
            raise
        except PayloadTooLargeError:
            await self._audit.record_and_commit(
                actor=actor,
                action_type=AuditActionType.DOCUMENT_UPLOAD,
                outcome=AuditOutcome.FAILED,
                reason_code="PAYLOAD_TOO_LARGE",
                target_type=AuditTargetType.DOCUMENT,
                scope_folder_id=folder.id,
                safe_details=AuditSafeDetails(http_status=413),
            )
            raise

        # Real-payload content inspection via libmagic + OOXML/ODF manifest verification.
        try:
            detected_mime = await self._inspector.inspect_file(staged.staging_path)
        except DisallowedContentTypeError as exc:
            await self._storage.discard_staged(staged)
            await self._audit.record_and_commit(
                actor=actor,
                action_type=AuditActionType.DOCUMENT_UPLOAD,
                outcome=AuditOutcome.FAILED,
                reason_code="DISALLOWED_CONTENT_TYPE",
                target_type=AuditTargetType.DOCUMENT,
                scope_folder_id=folder.id,
                safe_details=AuditSafeDetails(
                    http_status=415,
                    detected_content_type=exc.detected_mime,
                ),
            )
            raise UnsupportedMediaTypeHttpError(str(exc)) from exc

        doc_id = uuid4()
        version_id = uuid4()
        safe_filename = sanitize_original_filename(original_filename)

        committed = await self._storage.commit_staged(staged, version_id=version_id)
        try:
            document = DocumentORM(
                id=doc_id,
                folder_id=folder.id,
                document_number=cleaned_number,
                document_number_normalized=normalize_fa(cleaned_number),
                document_date=parsed_date,
                document_source=cleaned_source,
                document_source_normalized=normalize_fa(cleaned_source),
                classification_level=classification_level.value,
                description=cleaned_desc,
                description_normalized=normalize_optional_fa(cleaned_desc),
                current_version_number=1,
                latest_version_id=version_id,
                uploaded_by=actor.user_id,
                lifecycle_status=DocumentLifecycleStatus.ACTIVE.value,
            )
            version = DocumentVersionORM(
                id=version_id,
                document_id=doc_id,
                version_number=1,
                original_filename=safe_filename,
                detected_content_type=detected_mime,
                size_bytes=committed.size_bytes,
                sha256_digest=committed.sha256_digest,
                storage_key=committed.storage_key,
                uploaded_by=actor.user_id,
            )
            await self._docs.create_document_and_initial_version(
                session, document=document, version=version
            )
            await self._system_tags.tag_new_document(session, document_id=doc_id)
            await self._audit.record_in_transaction(
                session,
                actor=actor,
                action_type=AuditActionType.DOCUMENT_UPLOAD,
                outcome=AuditOutcome.SUCCESS,
                reason_code="OK",
                target_type=AuditTargetType.DOCUMENT,
                target_id=doc_id,
                secondary_target_id=version_id,
                scope_folder_id=folder.id,
                safe_details=AuditSafeDetails(
                    version_number=1,
                    classification_level=classification_level.value,
                    detected_content_type=detected_mime,
                    size_bytes=committed.size_bytes,
                ),
            )
            await session.commit()
            await session.refresh(document)
        except Exception:
            await session.rollback()
            await self._storage.delete_blob(committed.storage_key)
            raise

        tags_map = await self._docs.get_system_tags_map(session, [document.id])
        return AuthorizedDocumentRow(
            document=document,
            effective_permission=effective,
            system_tags=tags_map.get(document.id, []),
        )

    # ------------------------------------------------------------------
    # Authorized Document Metadata Inspection
    # ------------------------------------------------------------------
    async def get_document(
        self,
        session: AsyncSession,
        actor: ActorContext,
        *,
        document_id: UUID,
    ) -> AuthorizedDocumentRow:
        doc = await self._docs.get_by_id(session, document_id)
        if doc is None:
            await self._audit.record_and_commit(
                actor=actor,
                action_type=AuditActionType.AUTHZ_DENIED,
                outcome=AuditOutcome.DENIED,
                reason_code="DEFAULT_DENY_NO_VISIBILITY",
                target_type=AuditTargetType.DOCUMENT,
                target_id=document_id,
                safe_details=AuditSafeDetails(http_status=404, denied_action="DOCUMENT_VIEW"),
            )
            raise InvisibleResourceError(reason_code="DEFAULT_DENY_NO_VISIBILITY")

        effective = await self._authz.require_folder_permission(
            session,
            actor,
            folder_id=doc.folder_id,
            required=PermissionLevel.READ,
            denied_action="DOCUMENT_VIEW",
            audit_service=self._audit,
            target_type=AuditTargetType.DOCUMENT,
            target_id=doc.id,
        )

        tags_map = await self._docs.get_system_tags_map(session, [doc.id])
        await self._audit.record_and_commit(
            actor=actor,
            action_type=AuditActionType.DOCUMENT_VIEW,
            outcome=AuditOutcome.SUCCESS,
            reason_code="OK",
            target_type=AuditTargetType.DOCUMENT,
            target_id=doc.id,
            scope_folder_id=doc.folder_id,
        )
        return AuthorizedDocumentRow(
            document=doc,
            effective_permission=effective,
            system_tags=tags_map.get(doc.id, []),
        )

    # ------------------------------------------------------------------
    # Post-Upload Metadata Editability (FR-017, Q2)
    # ------------------------------------------------------------------
    async def update_metadata(
        self,
        session: AsyncSession,
        actor: ActorContext,
        *,
        document_id: UUID,
        document_number: str | None = None,
        document_date_raw: str | None = None,
        document_date_calendar: CalendarKind = "gregorian",
        document_source: str | None = None,
        classification_level: ClassificationLevel | None = None,
        description: str | None = None,
        description_provided: bool = False,
    ) -> AuthorizedDocumentRow:
        doc = await self._docs.get_by_id(session, document_id)
        if doc is None:
            await self._audit.record_and_commit(
                actor=actor,
                action_type=AuditActionType.AUTHZ_DENIED,
                outcome=AuditOutcome.DENIED,
                reason_code="DEFAULT_DENY_NO_VISIBILITY",
                target_type=AuditTargetType.DOCUMENT,
                target_id=document_id,
                safe_details=AuditSafeDetails(
                    http_status=404, denied_action="DOCUMENT_METADATA_UPDATE"
                ),
            )
            raise InvisibleResourceError(reason_code="DEFAULT_DENY_NO_VISIBILITY")

        effective = await self._authz.require_document_metadata_edit_permission(
            session,
            actor,
            document_id=doc.id,
            folder_id=doc.folder_id,
            uploaded_by=doc.uploaded_by,
            audit_service=self._audit,
        )

        changed_fields: list[str] = []
        if document_number is not None:
            cleaned_num = document_number.strip()
            doc.document_number = cleaned_num
            doc.document_number_normalized = normalize_fa(cleaned_num)
            changed_fields.append("document_number")

        if document_date_raw is not None:
            doc.document_date = parse_document_date(
                document_date_raw, calendar=document_date_calendar
            )
            changed_fields.append("document_date")

        if document_source is not None:
            cleaned_src = document_source.strip()
            doc.document_source = cleaned_src
            doc.document_source_normalized = normalize_fa(cleaned_src)
            changed_fields.append("document_source")

        if classification_level is not None:
            doc.classification_level = classification_level.value
            changed_fields.append("classification_level")

        if description_provided:
            cleaned_desc = (
                description.strip() if description is not None and description.strip() else None
            )
            doc.description = cleaned_desc
            doc.description_normalized = normalize_optional_fa(cleaned_desc)
            changed_fields.append("description")

        doc.updated_at = datetime.now(tz=UTC)
        await session.flush()

        await self._audit.record_in_transaction(
            session,
            actor=actor,
            action_type=AuditActionType.DOCUMENT_METADATA_UPDATE,
            outcome=AuditOutcome.SUCCESS,
            reason_code="OK",
            target_type=AuditTargetType.DOCUMENT,
            target_id=doc.id,
            scope_folder_id=doc.folder_id,
            safe_details=AuditSafeDetails(
                changed_fields=changed_fields,
                classification_level=doc.classification_level,
            ),
        )
        await session.commit()
        await session.refresh(doc)

        tags_map = await self._docs.get_system_tags_map(session, [doc.id])
        return AuthorizedDocumentRow(
            document=doc,
            effective_permission=effective,
            system_tags=tags_map.get(doc.id, []),
        )

    # ------------------------------------------------------------------
    # Ordered Version History & Optimistic Concurrency New Version (FR-022)
    # ------------------------------------------------------------------
    async def list_versions(
        self,
        session: AsyncSession,
        actor: ActorContext,
        *,
        document_id: UUID,
    ) -> list[DocumentVersionORM]:
        doc = await self._docs.get_by_id(session, document_id)
        if doc is None:
            await self._audit.record_and_commit(
                actor=actor,
                action_type=AuditActionType.AUTHZ_DENIED,
                outcome=AuditOutcome.DENIED,
                reason_code="DEFAULT_DENY_NO_VISIBILITY",
                target_type=AuditTargetType.DOCUMENT,
                target_id=document_id,
                safe_details=AuditSafeDetails(
                    http_status=404, denied_action="DOCUMENT_VERSIONS_LIST"
                ),
            )
            raise InvisibleResourceError(reason_code="DEFAULT_DENY_NO_VISIBILITY")

        await self._authz.require_folder_permission(
            session,
            actor,
            folder_id=doc.folder_id,
            required=PermissionLevel.READ,
            denied_action="DOCUMENT_VERSIONS_LIST",
            audit_service=self._audit,
            target_type=AuditTargetType.DOCUMENT,
            target_id=doc.id,
        )

        versions = await self._docs.list_versions(session, document_id=doc.id)
        await self._audit.record_and_commit(
            actor=actor,
            action_type=AuditActionType.DOCUMENT_VIEW,
            outcome=AuditOutcome.SUCCESS,
            reason_code="OK",
            target_type=AuditTargetType.DOCUMENT,
            target_id=doc.id,
            scope_folder_id=doc.folder_id,
            safe_details=AuditSafeDetails(
                result_count=len(versions),
                detail_note="Document version history listed",
            ),
        )
        return versions

    async def upload_new_version(
        self,
        session: AsyncSession,
        actor: ActorContext,
        *,
        document_id: UUID,
        expected_version: int,
        stream: AsyncIterator[bytes],
        original_filename: str | None,
    ) -> DocumentVersionORM:
        if not actor.is_authenticated or actor.user_id is None:
            raise AppHttpError(status_code=401, code="UNAUTHORIZED", message="Unauthenticated")

        doc_probe = await self._docs.get_by_id(session, document_id)
        if doc_probe is None:
            await self._audit.record_and_commit(
                actor=actor,
                action_type=AuditActionType.AUTHZ_DENIED,
                outcome=AuditOutcome.DENIED,
                reason_code="DEFAULT_DENY_NO_VISIBILITY",
                target_type=AuditTargetType.DOCUMENT,
                target_id=document_id,
                safe_details=AuditSafeDetails(
                    http_status=404, denied_action="DOCUMENT_VERSION_ADD"
                ),
            )
            raise InvisibleResourceError(reason_code="DEFAULT_DENY_NO_VISIBILITY")

        await self._authz.require_folder_permission(
            session,
            actor,
            folder_id=doc_probe.folder_id,
            required=PermissionLevel.WRITE,
            denied_action="DOCUMENT_VERSION_ADD",
            audit_service=self._audit,
            target_type=AuditTargetType.DOCUMENT,
            target_id=doc_probe.id,
        )

        # Stage + inspect BEFORE acquiring row lock to keep DB lock duration minimal.
        try:
            staged = await self._storage.stage_and_hash(
                stream,
                max_size_bytes=self._max_upload_size_bytes,
            )
        except PayloadEmptyError:
            await self._audit.record_and_commit(
                actor=actor,
                action_type=AuditActionType.DOCUMENT_VERSION_ADD,
                outcome=AuditOutcome.FAILED,
                reason_code="EMPTY_PAYLOAD",
                target_type=AuditTargetType.DOCUMENT,
                target_id=doc_probe.id,
                scope_folder_id=doc_probe.folder_id,
                safe_details=AuditSafeDetails(http_status=422, expected_version=expected_version),
            )
            raise
        except PayloadTooLargeError:
            await self._audit.record_and_commit(
                actor=actor,
                action_type=AuditActionType.DOCUMENT_VERSION_ADD,
                outcome=AuditOutcome.FAILED,
                reason_code="PAYLOAD_TOO_LARGE",
                target_type=AuditTargetType.DOCUMENT,
                target_id=doc_probe.id,
                scope_folder_id=doc_probe.folder_id,
                safe_details=AuditSafeDetails(http_status=413, expected_version=expected_version),
            )
            raise

        try:
            detected_mime = await self._inspector.inspect_file(staged.staging_path)
        except DisallowedContentTypeError as exc:
            await self._storage.discard_staged(staged)
            await self._audit.record_and_commit(
                actor=actor,
                action_type=AuditActionType.DOCUMENT_VERSION_ADD,
                outcome=AuditOutcome.FAILED,
                reason_code="DISALLOWED_CONTENT_TYPE",
                target_type=AuditTargetType.DOCUMENT,
                target_id=doc_probe.id,
                scope_folder_id=doc_probe.folder_id,
                safe_details=AuditSafeDetails(
                    http_status=415,
                    detected_content_type=exc.detected_mime,
                    expected_version=expected_version,
                ),
            )
            raise UnsupportedMediaTypeHttpError(str(exc)) from exc

        # Acquire SELECT ... FOR UPDATE row lock for deterministic optimistic concurrency.
        locked_doc = await self._docs.get_by_id_for_update(session, document_id)
        if locked_doc is None:
            await self._storage.discard_staged(staged)
            raise InvisibleResourceError(reason_code="DEFAULT_DENY_NO_VISIBILITY")

        if locked_doc.current_version_number != expected_version:
            current_ver = locked_doc.current_version_number
            folder_id = locked_doc.folder_id
            await session.rollback()
            await self._storage.discard_staged(staged)
            await self._audit.record_and_commit(
                actor=actor,
                action_type=AuditActionType.DOCUMENT_VERSION_ADD,
                outcome=AuditOutcome.DENIED,
                reason_code="VERSION_CONFLICT",
                target_type=AuditTargetType.DOCUMENT,
                target_id=document_id,
                scope_folder_id=folder_id,
                safe_details=AuditSafeDetails(
                    http_status=409,
                    expected_version=expected_version,
                    current_version=current_ver,
                ),
            )
            raise VersionConflictError(
                expected_version=expected_version,
                current_version=current_ver,
            )

        next_version_number = locked_doc.current_version_number + 1
        new_version_id = uuid4()
        safe_filename = sanitize_original_filename(original_filename)

        committed = await self._storage.commit_staged(staged, version_id=new_version_id)
        try:
            new_version = DocumentVersionORM(
                id=new_version_id,
                document_id=locked_doc.id,
                version_number=next_version_number,
                original_filename=safe_filename,
                detected_content_type=detected_mime,
                size_bytes=committed.size_bytes,
                sha256_digest=committed.sha256_digest,
                storage_key=committed.storage_key,
                uploaded_by=actor.user_id,
            )
            await self._docs.add_version(session, new_version)
            locked_doc.current_version_number = next_version_number
            locked_doc.latest_version_id = new_version_id
            locked_doc.updated_at = datetime.now(tz=UTC)
            await session.flush()

            await self._audit.record_in_transaction(
                session,
                actor=actor,
                action_type=AuditActionType.DOCUMENT_VERSION_ADD,
                outcome=AuditOutcome.SUCCESS,
                reason_code="OK",
                target_type=AuditTargetType.DOCUMENT,
                target_id=locked_doc.id,
                secondary_target_id=new_version_id,
                scope_folder_id=locked_doc.folder_id,
                safe_details=AuditSafeDetails(
                    version_number=next_version_number,
                    expected_version=expected_version,
                    detected_content_type=detected_mime,
                    size_bytes=committed.size_bytes,
                ),
            )
            await session.commit()
            await session.refresh(new_version)
        except Exception:
            await session.rollback()
            await self._storage.delete_blob(committed.storage_key)
            raise

        return new_version

    # ------------------------------------------------------------------
    # Pre-Flight SHA-256 Integrity-Verified Download (FR-025)
    # ------------------------------------------------------------------
    async def prepare_verified_download(
        self,
        session: AsyncSession,
        actor: ActorContext,
        *,
        document_id: UUID,
        version_id: UUID | None = None,
    ) -> VerifiedDownload:
        doc = await self._docs.get_by_id(session, document_id)
        if doc is None:
            await self._audit.record_and_commit(
                actor=actor,
                action_type=AuditActionType.AUTHZ_DENIED,
                outcome=AuditOutcome.DENIED,
                reason_code="DEFAULT_DENY_NO_VISIBILITY",
                target_type=AuditTargetType.DOCUMENT,
                target_id=document_id,
                safe_details=AuditSafeDetails(http_status=404, denied_action="DOCUMENT_DOWNLOAD"),
            )
            raise InvisibleResourceError(reason_code="DEFAULT_DENY_NO_VISIBILITY")

        # ClassificationLevel is informational ONLY — READ/WRITE/ADMIN grants download (FR-018).
        await self._authz.require_folder_permission(
            session,
            actor,
            folder_id=doc.folder_id,
            required=PermissionLevel.READ,
            denied_action="DOCUMENT_DOWNLOAD",
            audit_service=self._audit,
            target_type=AuditTargetType.DOCUMENT,
            target_id=doc.id,
        )

        version = (
            await self._docs.get_version(session, document_id=doc.id, version_id=version_id)
            if version_id is not None
            else await self._docs.get_latest_version(session, document=doc)
        )
        if version is None:
            raise InvisibleResourceError(reason_code="VERSION_NOT_FOUND")

        # Mandatory pre-flight SHA-256 verification BEFORE returning stream or 200 headers.
        try:
            verified_stream = await self._storage.open_verified_stream(
                storage_key=version.storage_key,
                expected_sha256=version.sha256_digest,
            )
        except (IntegrityVerificationError, BlobNotFoundError) as exc:
            await self._audit.record_and_commit(
                actor=actor,
                action_type=AuditActionType.INTEGRITY_VERIFICATION_FAILURE,
                outcome=AuditOutcome.FAILED,
                reason_code="INTEGRITY_MISMATCH",
                target_type=AuditTargetType.DOCUMENT_VERSION,
                target_id=version.id,
                secondary_target_id=doc.id,
                scope_folder_id=doc.folder_id,
                safe_details=AuditSafeDetails(
                    http_status=500,
                    version_number=version.version_number,
                    detail_note="Pre-flight SHA-256 verification failed; delivery blocked",
                ),
            )
            raise IntegrityVerificationError(
                "Stored archival payload failed pre-flight SHA-256 verification."
            ) from exc

        await self._audit.record_and_commit(
            actor=actor,
            action_type=AuditActionType.DOCUMENT_DOWNLOAD,
            outcome=AuditOutcome.SUCCESS,
            reason_code="OK",
            target_type=AuditTargetType.DOCUMENT_VERSION,
            target_id=version.id,
            secondary_target_id=doc.id,
            scope_folder_id=doc.folder_id,
            safe_details=AuditSafeDetails(
                version_number=version.version_number,
                size_bytes=version.size_bytes,
                detected_content_type=version.detected_content_type,
            ),
        )
        return VerifiedDownload(
            stream=verified_stream,
            version=version,
            content_disposition=build_content_disposition(version.original_filename),
        )

    # ------------------------------------------------------------------
    # Super Admin Single-Document Move & Atomic Re-Tagging (FR-028, F1)
    # ------------------------------------------------------------------
    async def move_document(
        self,
        session: AsyncSession,
        actor: ActorContext,
        *,
        document_id: UUID,
        target_folder_id: UUID,
    ) -> AuthorizedDocumentRow:
        """Move a document to another folder and atomically recalculate its System Tags.

        Strictly Super Admin only (`403 FORBIDDEN` for non-Super-Admin actors with `AUTHZ_DENIED`
        audit log). Records both `DOCUMENT_MOVE` and `FOLDER_RETAG` with consistent
        `scope_folder_id = target_folder_id` inside the same ACID transaction.
        """
        await self._authz.require_super_admin(
            actor,
            denied_action="ADMIN_DOCUMENT_MOVE",
            audit_service=self._audit,
            target_type=AuditTargetType.DOCUMENT,
            target_id=document_id,
        )

        doc = await self._docs.get_by_id_for_update(session, document_id)
        if doc is None:
            raise AppHttpError(
                status_code=404,
                code="NOT_FOUND",
                message="Document not found.",
            )

        target_folder = await self._folders.get_by_id(session, target_folder_id)
        if target_folder is None:
            raise AppHttpError(
                status_code=404,
                code="NOT_FOUND",
                message="Target folder not found.",
            )

        source_folder_id = doc.folder_id
        doc.folder_id = target_folder.id
        doc.updated_at = datetime.now(tz=UTC)
        await session.flush()

        await self._audit.record_in_transaction(
            session,
            actor=actor,
            action_type=AuditActionType.DOCUMENT_MOVE,
            outcome=AuditOutcome.SUCCESS,
            reason_code="OK",
            target_type=AuditTargetType.DOCUMENT,
            target_id=doc.id,
            secondary_target_id=target_folder.id,
            scope_folder_id=target_folder.id,
            safe_details=AuditSafeDetails(
                source_folder_id=str(source_folder_id),
                target_folder_id=str(target_folder.id),
            ),
        )
        await self._system_tags.sync_after_document_move(
            session,
            actor=actor,
            document_id=doc.id,
            source_folder_id=source_folder_id,
            target_folder_id=target_folder.id,
        )

        await session.commit()
        await session.refresh(doc)

        tags_map = await self._docs.get_system_tags_map(session, [doc.id])
        return AuthorizedDocumentRow(
            document=doc,
            effective_permission=EffectivePermission.ADMIN,
            system_tags=tags_map.get(doc.id, []),
        )

    # ------------------------------------------------------------------
    # Authorized Document Listing & Multi-Tag / Metadata Search (FR-029, FR-030)
    # ------------------------------------------------------------------
    async def list_and_search_documents(
        self,
        session: AsyncSession,
        actor: ActorContext,
        *,
        folder_id: UUID | None = None,
        include_subfolders: bool = True,
        tags: list[str] | None = None,
        document_number: str | None = None,
        document_source: str | None = None,
        classification_level: ClassificationLevel | None = None,
        description: str | None = None,
        document_date_from: str | None = None,
        document_date_to: str | None = None,
        date_calendar: CalendarKind = "gregorian",
        q: str | None = None,
        page: int = 1,
        page_size: int = 20,
    ) -> tuple[list[AuthorizedDocumentRow], int]:
        """List and search strictly authorized documents with logical AND tags & Jalali ranges."""
        if not actor.is_authenticated or actor.user_id is None:
            raise AppHttpError(status_code=401, code="UNAUTHORIZED", message="Unauthenticated")

        parsed_from, parsed_to = parse_date_range(
            document_date_from,
            document_date_to,
            calendar=date_calendar,
        )
        normalized_tags = normalize_tag_list(tags) if tags else []
        parsed_unified = parse_unified_search_query(q)
        criteria = DocumentSearchFilter(
            folder_id=folder_id,
            include_subfolders=include_subfolders,
            normalized_tags=tuple(normalized_tags),
            document_number_norm=normalize_optional_fa(document_number),
            document_source_norm=normalize_optional_fa(document_source),
            classification_level=(
                classification_level.value if classification_level is not None else None
            ),
            description_norm=normalize_optional_fa(description),
            date_from=parsed_from,
            date_to=parsed_to,
            unified_terms=parsed_unified.terms,
        )

        if actor.is_super_admin:
            raw_rows, total_items = await self._docs.search_for_super_admin(
                session,
                criteria=criteria,
                page=page,
                page_size=page_size,
            )
        else:
            raw_rows, total_items = await self._docs.search_authorized_for_user(
                session,
                user_id=actor.user_id,
                criteria=criteria,
                page=page,
                page_size=page_size,
            )

        scope_folder_id: UUID | None = None
        if folder_id is not None and await self._folders.get_by_id(session, folder_id) is not None:
            scope_folder_id = folder_id

        await self._audit.record_and_commit(
            actor=actor,
            action_type=AuditActionType.DOCUMENT_LIST_SEARCH,
            outcome=AuditOutcome.SUCCESS,
            reason_code="OK",
            target_type=AuditTargetType.DOCUMENT,
            target_id=None,
            scope_folder_id=scope_folder_id,
            safe_details=AuditSafeDetails(
                result_count=len(raw_rows),
                filter_tags=normalized_tags if normalized_tags else None,
                classification_level=(
                    classification_level.value if classification_level is not None else None
                ),
                detail_note="Authorized document search/listing",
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
