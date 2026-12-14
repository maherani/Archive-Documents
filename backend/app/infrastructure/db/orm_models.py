"""SQLAlchemy 2.0 ORM models for all 13 tables across 11 schema groups in data-model.md (T012).

Canonical table & field counts (13 tables / 112 fields):
 1. users (10)
 2. groups (7)
 3. group_memberships (4)
 4. folders (10)
 5. folder_closure (3)
 6. folder_creation_requests (14)
 7. group_folder_permissions (7)
 8. documents (22)
 9. document_versions (10)
10. system_tags (5)
11. folder_system_tags (3)
12. document_system_tags (3)
13. audit_logs (14)
"""

from __future__ import annotations

from datetime import date, datetime
from typing import Any
from uuid import UUID, uuid4

from sqlalchemy import (
    CHAR,
    BigInteger,
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    MetaData,
    String,
    Text,
    UniqueConstraint,
    desc,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

NAMING_CONVENTION: dict[str, str] = {
    "ix": "ix_%(column_0_label)s",
    "uq": "uq_%(table_name)s_%(column_0_name)s",
    "ck": "ck_%(table_name)s_%(constraint_name)s",
    "fk": "fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s",
    "pk": "pk_%(table_name)s",
}


class Base(DeclarativeBase):
    """Declarative base for all Feature 001 relational tables."""

    metadata = MetaData(naming_convention=NAMING_CONVENTION)


# ---------------------------------------------------------------------------
# 3.1 users (15 fields)
# ---------------------------------------------------------------------------
class UserORM(Base):
    __tablename__ = "users"
    __table_args__ = (
        Index("idx_users_active", "is_active"),
        Index("uq_users_username_lower", func.lower(text("username")), unique=True),
        CheckConstraint(
            "failed_login_attempts >= 0",
            name="failed_login_attempts_non_negative",
        ),
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    external_subject: Mapped[str] = mapped_column(String(255), nullable=False, unique=True)
    username: Mapped[str] = mapped_column(String(150), nullable=False, unique=True)
    display_name: Mapped[str] = mapped_column(String(255), nullable=False)
    display_name_normalized: Mapped[str] = mapped_column(String(255), nullable=False)
    email: Mapped[str | None] = mapped_column(String(255), nullable=True, unique=True)
    is_super_admin: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default=text("false")
    )
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("true"))
    password_hash: Mapped[str | None] = mapped_column(Text, nullable=True, default=None)
    must_change_password: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=text("false")
    )
    password_updated_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True, default=None
    )
    failed_login_attempts: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default=text("0")
    )
    locked_until: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True, default=None
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


# ---------------------------------------------------------------------------
# 3.1b auth_sessions (9 fields)
# ---------------------------------------------------------------------------
class AuthSessionORM(Base):
    __tablename__ = "auth_sessions"
    __table_args__ = (
        UniqueConstraint("token_hash", name="uq_auth_sessions_token_hash"),
        CheckConstraint(
            "expires_at >= created_at AND idle_expires_at >= created_at",
            name="expiry_valid",
        ),
        CheckConstraint(
            "(revoked_at IS NULL AND revoke_reason IS NULL) "
            "OR (revoked_at IS NOT NULL AND revoke_reason IS NOT NULL)",
            name="revoke_consistent",
        ),
        Index(
            "idx_auth_sessions_user_active",
            "user_id",
            "expires_at",
            postgresql_where=text("revoked_at IS NULL"),
        ),
        Index("idx_auth_sessions_expires_at", "expires_at"),
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    token_hash: Mapped[str] = mapped_column(CHAR(64), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    last_seen_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    idle_expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    revoked_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True, default=None
    )
    revoke_reason: Mapped[str | None] = mapped_column(String(64), nullable=True, default=None)


# ---------------------------------------------------------------------------
# 3.2 groups (7 fields)
# ---------------------------------------------------------------------------
class GroupORM(Base):
    __tablename__ = "groups"
    __table_args__ = (
        Index(
            "uq_groups_group_admin_user_id",
            "group_admin_user_id",
            unique=True,
            postgresql_where=text("group_admin_user_id IS NOT NULL"),
        ),
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    name_normalized: Mapped[str] = mapped_column(String(200), nullable=False, unique=True)
    group_admin_user_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=True,
    )
    created_by: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


# ---------------------------------------------------------------------------
# 3.3 group_memberships (4 fields)
# ---------------------------------------------------------------------------
class GroupMembershipORM(Base):
    __tablename__ = "group_memberships"
    __table_args__ = (Index("idx_group_memberships_user", "user_id"),)

    group_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("groups.id", ondelete="CASCADE"),
        primary_key=True,
    )
    user_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        primary_key=True,
    )
    assigned_by: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    assigned_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


# ---------------------------------------------------------------------------
# 3.4 folders (10 fields)
# ---------------------------------------------------------------------------
class FolderORM(Base):
    __tablename__ = "folders"
    __table_args__ = (
        CheckConstraint("btrim(name) <> ''", name="folders_name_non_empty"),
        CheckConstraint("btrim(name_normalized) <> ''", name="folders_name_normalized_non_empty"),
        Index(
            "uq_folders_parent_name_norm",
            "parent_id",
            "name_normalized",
            unique=True,
            postgresql_nulls_not_distinct=True,
        ),
        Index("idx_folders_parent", "parent_id"),
        Index("idx_folders_name_norm", "name_normalized"),
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    parent_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("folders.id", ondelete="RESTRICT"),
        nullable=True,
    )
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    name_normalized: Mapped[str] = mapped_column(String(255), nullable=False)
    created_by: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    approved_by: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=True,
    )
    source_request_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey(
            "folder_creation_requests.id",
            ondelete="RESTRICT",
            use_alter=True,
            name="fk_folders_source_request_id",
            deferrable=True,
            initially="DEFERRED",
        ),
        nullable=True,
        unique=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


# ---------------------------------------------------------------------------
# 3.5 folder_closure (3 fields)
# ---------------------------------------------------------------------------
class FolderClosureORM(Base):
    __tablename__ = "folder_closure"
    __table_args__ = (
        CheckConstraint("depth >= 0", name="folder_closure_depth_non_negative"),
        Index("idx_folder_closure_descendant", "descendant_id", "depth"),
        Index("idx_folder_closure_ancestor_depth", "ancestor_id", "depth"),
    )

    ancestor_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("folders.id", ondelete="CASCADE"),
        primary_key=True,
    )
    descendant_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("folders.id", ondelete="CASCADE"),
        primary_key=True,
    )
    depth: Mapped[int] = mapped_column(Integer, nullable=False)


# ---------------------------------------------------------------------------
# 3.6 folder_creation_requests (14 fields)
# ---------------------------------------------------------------------------
class FolderCreationRequestORM(Base):
    __tablename__ = "folder_creation_requests"
    __table_args__ = (
        CheckConstraint("btrim(proposed_name) <> ''", name="fcr_proposed_name_non_empty"),
        CheckConstraint(
            "status IN ('PENDING', 'APPROVED', 'REJECTED')",
            name="fcr_status_valid",
        ),
        Index("idx_folder_requests_status", "status", desc("created_at")),
        Index("idx_folder_requests_group", "group_id", desc("created_at")),
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    group_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("groups.id", ondelete="RESTRICT"),
        nullable=False,
    )
    requested_by: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    parent_folder_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("folders.id", ondelete="RESTRICT"),
        nullable=False,
    )
    proposed_name: Mapped[str] = mapped_column(String(255), nullable=False)
    proposed_name_normalized: Mapped[str] = mapped_column(String(255), nullable=False)
    approved_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    approved_name_normalized: Mapped[str | None] = mapped_column(String(255), nullable=True)
    status: Mapped[str] = mapped_column(
        String(20), nullable=False, server_default=text("'PENDING'")
    )
    reviewed_by: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=True,
    )
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    decision_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_folder_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("folders.id", ondelete="RESTRICT"),
        nullable=True,
        unique=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


# ---------------------------------------------------------------------------
# 3.7 group_folder_permissions (7 fields)
# ---------------------------------------------------------------------------
class GroupFolderPermissionORM(Base):
    __tablename__ = "group_folder_permissions"
    __table_args__ = (
        CheckConstraint(
            "permission_level IN ('READ', 'WRITE')",
            name="gfp_permission_level_valid",
        ),
        UniqueConstraint("group_id", "folder_id", name="uq_gfp_group_folder"),
        Index("idx_gfp_folder", "folder_id"),
        Index("idx_gfp_group", "group_id"),
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    group_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("groups.id", ondelete="CASCADE"),
        nullable=False,
    )
    folder_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("folders.id", ondelete="CASCADE"),
        nullable=False,
    )
    permission_level: Mapped[str] = mapped_column(String(10), nullable=False)
    granted_by: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    granted_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


# ---------------------------------------------------------------------------
# 3.8 documents (22 fields)
# ---------------------------------------------------------------------------
class DocumentORM(Base):
    __tablename__ = "documents"
    __table_args__ = (
        CheckConstraint("btrim(document_number) <> ''", name="documents_number_non_empty"),
        CheckConstraint("btrim(document_source) <> ''", name="documents_source_non_empty"),
        CheckConstraint(
            "classification_level IN ('PUBLIC', 'INTERNAL', 'CONFIDENTIAL', 'RESTRICTED')",
            name="documents_classification_valid",
        ),
        CheckConstraint("current_version_number >= 1", name="documents_version_positive"),
        CheckConstraint(
            "lifecycle_status IN ('ACTIVE', 'SOFT_DELETED') "
            "AND ((lifecycle_status = 'SOFT_DELETED') = (deleted_at IS NOT NULL))",
            name="documents_lifecycle_valid",
        ),
        Index("idx_documents_folder_created", "folder_id", desc("created_at"), "id"),
        Index("idx_documents_number_norm", "document_number_normalized"),
        Index("idx_documents_source_norm", "document_source_normalized"),
        Index("idx_documents_date", "document_date"),
        Index("idx_documents_classification", "classification_level"),
        Index("idx_documents_uploaded_by", "uploaded_by"),
        Index(
            "idx_documents_recycle_bin",
            desc("deleted_at"),
            "id",
            postgresql_where=text("deleted_at IS NOT NULL"),
        ),
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    folder_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("folders.id", ondelete="RESTRICT"),
        nullable=False,
    )
    document_number: Mapped[str] = mapped_column(String(150), nullable=False)
    document_number_normalized: Mapped[str] = mapped_column(String(150), nullable=False)
    document_date: Mapped[date] = mapped_column(Date, nullable=False)
    document_source: Mapped[str] = mapped_column(String(255), nullable=False)
    document_source_normalized: Mapped[str] = mapped_column(String(255), nullable=False)
    classification_level: Mapped[str] = mapped_column(String(20), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    description_normalized: Mapped[str | None] = mapped_column(Text, nullable=True)
    current_version_number: Mapped[int] = mapped_column(
        Integer, nullable=False, server_default=text("1")
    )
    latest_version_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey(
            "document_versions.id",
            use_alter=True,
            name="fk_documents_latest_version_id",
            deferrable=True,
            initially="DEFERRED",
        ),
        nullable=True,
    )
    uploaded_by: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    lifecycle_status: Mapped[str] = mapped_column(
        String(30), nullable=False, server_default=text("'ACTIVE'")
    )
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    deleted_by_user_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=True,
    )
    deletion_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    deleted_folder_path_snapshot: Mapped[str | None] = mapped_column(Text, nullable=True)
    restored_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    restored_by_user_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=True,
    )


# ---------------------------------------------------------------------------
# 3.9 document_versions (10 fields)
# ---------------------------------------------------------------------------
class DocumentVersionORM(Base):
    __tablename__ = "document_versions"
    __table_args__ = (
        CheckConstraint("version_number >= 1", name="dv_version_number_positive"),
        CheckConstraint("size_bytes > 0", name="dv_size_bytes_positive"),
        CheckConstraint("sha256_digest ~ '^[0-9a-f]{64}$'", name="dv_sha256_hex_valid"),
        UniqueConstraint("document_id", "version_number", name="uq_dv_doc_version"),
        Index("idx_document_versions_doc_num", "document_id", desc("version_number")),
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    document_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("documents.id", ondelete="RESTRICT"),
        nullable=False,
    )
    version_number: Mapped[int] = mapped_column(Integer, nullable=False)
    original_filename: Mapped[str] = mapped_column(String(255), nullable=False)
    detected_content_type: Mapped[str] = mapped_column(String(150), nullable=False)
    size_bytes: Mapped[int] = mapped_column(BigInteger, nullable=False)
    sha256_digest: Mapped[str] = mapped_column(CHAR(64), nullable=False)
    storage_key: Mapped[str] = mapped_column(String(255), nullable=False, unique=True)
    uploaded_by: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


# ---------------------------------------------------------------------------
# 3.10 system_tags (5 fields), folder_system_tags (3 fields), document_system_tags (3 fields)
# ---------------------------------------------------------------------------
class SystemTagORM(Base):
    __tablename__ = "system_tags"

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    source_folder_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("folders.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
    )
    label: Mapped[str] = mapped_column(String(255), nullable=False)
    label_normalized: Mapped[str] = mapped_column(String(255), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class FolderSystemTagORM(Base):
    __tablename__ = "folder_system_tags"
    __table_args__ = (
        CheckConstraint("ancestor_depth >= 1", name="fst_ancestor_depth_positive"),
        Index("idx_fst_tag", "tag_id"),
    )

    folder_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("folders.id", ondelete="CASCADE"),
        primary_key=True,
    )
    tag_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("system_tags.id", ondelete="CASCADE"),
        primary_key=True,
    )
    ancestor_depth: Mapped[int] = mapped_column(Integer, nullable=False)


class DocumentSystemTagORM(Base):
    __tablename__ = "document_system_tags"
    __table_args__ = (
        CheckConstraint("ancestor_depth >= 1", name="dst_ancestor_depth_positive"),
        Index("idx_dst_tag", "tag_id"),
    )

    document_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("documents.id", ondelete="CASCADE"),
        primary_key=True,
    )
    tag_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("system_tags.id", ondelete="CASCADE"),
        primary_key=True,
    )
    ancestor_depth: Mapped[int] = mapped_column(Integer, nullable=False)


# ---------------------------------------------------------------------------
# 3.11 audit_logs (14 fields)
# ---------------------------------------------------------------------------
class AuditLogORM(Base):
    __tablename__ = "audit_logs"
    __table_args__ = (
        CheckConstraint(
            "access_path IN ('UI_API', 'PROGRAMMATIC_API', 'BACKGROUND_WORKER')",
            name="audit_logs_access_path_valid",
        ),
        CheckConstraint(
            "outcome IN ('SUCCESS', 'DENIED', 'FAILED')",
            name="audit_logs_outcome_valid",
        ),
        Index("idx_audit_occurred_at", desc("occurred_at"), "id"),
        Index("idx_audit_actor", "actor_user_id", desc("occurred_at")),
        Index("idx_audit_action", "action_type", desc("occurred_at")),
        Index("idx_audit_target", "target_type", "target_id", desc("occurred_at")),
        Index("idx_audit_scope_folder", "scope_folder_id", desc("occurred_at")),
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    occurred_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    actor_user_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=True,
    )
    actor_subject: Mapped[str] = mapped_column(String(255), nullable=False)
    actor_role_context: Mapped[str] = mapped_column(String(40), nullable=False)
    action_type: Mapped[str] = mapped_column(String(80), nullable=False)
    target_type: Mapped[str | None] = mapped_column(String(40), nullable=True)
    target_id: Mapped[UUID | None] = mapped_column(PG_UUID(as_uuid=True), nullable=True)
    secondary_target_id: Mapped[UUID | None] = mapped_column(PG_UUID(as_uuid=True), nullable=True)
    scope_folder_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("folders.id", ondelete="RESTRICT"),
        nullable=True,
    )
    access_path: Mapped[str] = mapped_column(String(30), nullable=False)
    outcome: Mapped[str] = mapped_column(String(20), nullable=False)
    reason_code: Mapped[str] = mapped_column(String(100), nullable=False)
    safe_details: Mapped[dict[str, Any]] = mapped_column(
        JSONB, nullable=False, server_default=text("'{}'::jsonb")
    )
