"""Initial core archival vault schema, triggers, and runtime grants (T013).

Revision ID: 0001_initial_core_vault
Revises:
Create Date: 2026-12-01 11:30:00+00:00
"""

from __future__ import annotations

import os
import re
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0001_initial_core_vault"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_PG_IDENT_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")


def _runtime_role_name() -> str:
    role = os.environ.get("POSTGRES_RUNTIME_USER", "archive_runtime").strip()
    if not _PG_IDENT_RE.match(role):
        raise ValueError(f"Invalid PostgreSQL role identifier in POSTGRES_RUNTIME_USER: {role!r}")
    return role


def upgrade() -> None:
    # ------------------------------------------------------------------
    # 3.1 users (10 fields)
    # ------------------------------------------------------------------
    op.create_table(
        "users",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("external_subject", sa.String(length=255), nullable=False),
        sa.Column("username", sa.String(length=150), nullable=False),
        sa.Column("display_name", sa.String(length=255), nullable=False),
        sa.Column("display_name_normalized", sa.String(length=255), nullable=False),
        sa.Column("email", sa.String(length=255), nullable=True),
        sa.Column(
            "is_super_admin", sa.Boolean(), nullable=False, server_default=sa.text("false")
        ),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("NOW()"),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("NOW()"),
        ),
        sa.UniqueConstraint("external_subject", name="uq_users_external_subject"),
        sa.UniqueConstraint("username", name="uq_users_username"),
        sa.UniqueConstraint("email", name="uq_users_email"),
    )
    op.create_index("idx_users_active", "users", ["is_active"], unique=False)

    # ------------------------------------------------------------------
    # 3.2 groups (7 fields)
    # ------------------------------------------------------------------
    op.create_table(
        "groups",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("name_normalized", sa.String(length=200), nullable=False),
        sa.Column("group_admin_user_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("created_by", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("NOW()"),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("NOW()"),
        ),
        sa.ForeignKeyConstraint(
            ["group_admin_user_id"],
            ["users.id"],
            name="fk_groups_group_admin_user_id_users",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["created_by"],
            ["users.id"],
            name="fk_groups_created_by_users",
            ondelete="RESTRICT",
        ),
        sa.UniqueConstraint("name_normalized", name="uq_groups_name_normalized"),
    )

    # ------------------------------------------------------------------
    # 3.3 group_memberships (4 fields)
    # ------------------------------------------------------------------
    op.create_table(
        "group_memberships",
        sa.Column("group_id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("assigned_by", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column(
            "assigned_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("NOW()"),
        ),
        sa.ForeignKeyConstraint(
            ["group_id"],
            ["groups.id"],
            name="fk_group_memberships_group_id_groups",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name="fk_group_memberships_user_id_users",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["assigned_by"],
            ["users.id"],
            name="fk_group_memberships_assigned_by_users",
            ondelete="RESTRICT",
        ),
    )
    op.create_index("idx_group_memberships_user", "group_memberships", ["user_id"], unique=False)

    # ------------------------------------------------------------------
    # 3.4 folders (10 fields) — FK to folder_creation_requests added post-creation
    # ------------------------------------------------------------------
    op.create_table(
        "folders",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("parent_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("name", sa.String(length=255), nullable=False),
        sa.Column("name_normalized", sa.String(length=255), nullable=False),
        sa.Column("created_by", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("approved_by", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("source_request_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("NOW()"),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("NOW()"),
        ),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint("btrim(name) <> ''", name="ck_folders_folders_name_non_empty"),
        sa.CheckConstraint(
            "btrim(name_normalized) <> ''",
            name="ck_folders_folders_name_normalized_non_empty",
        ),
        sa.ForeignKeyConstraint(
            ["parent_id"],
            ["folders.id"],
            name="fk_folders_parent_id_folders",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["created_by"],
            ["users.id"],
            name="fk_folders_created_by_users",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["approved_by"],
            ["users.id"],
            name="fk_folders_approved_by_users",
            ondelete="RESTRICT",
        ),
        sa.UniqueConstraint("source_request_id", name="uq_folders_source_request_id"),
    )
    op.execute(
        """
        CREATE UNIQUE INDEX uq_folders_parent_name_norm
            ON folders (parent_id, name_normalized)
            NULLS NOT DISTINCT
        """
    )
    op.create_index("idx_folders_parent", "folders", ["parent_id"], unique=False)
    op.create_index("idx_folders_name_norm", "folders", ["name_normalized"], unique=False)

    # ------------------------------------------------------------------
    # 3.5 folder_closure (3 fields)
    # ------------------------------------------------------------------
    op.create_table(
        "folder_closure",
        sa.Column("ancestor_id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column(
            "descendant_id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False
        ),
        sa.Column("depth", sa.Integer(), nullable=False),
        sa.CheckConstraint(
            "depth >= 0",
            name="ck_folder_closure_folder_closure_depth_non_negative",
        ),
        sa.ForeignKeyConstraint(
            ["ancestor_id"],
            ["folders.id"],
            name="fk_folder_closure_ancestor_id_folders",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["descendant_id"],
            ["folders.id"],
            name="fk_folder_closure_descendant_id_folders",
            ondelete="CASCADE",
        ),
    )
    op.create_index(
        "idx_folder_closure_descendant",
        "folder_closure",
        ["descendant_id", "depth"],
        unique=False,
    )
    op.create_index(
        "idx_folder_closure_ancestor_depth",
        "folder_closure",
        ["ancestor_id", "depth"],
        unique=False,
    )

    # ------------------------------------------------------------------
    # 3.6 folder_creation_requests (14 fields)
    # ------------------------------------------------------------------
    op.create_table(
        "folder_creation_requests",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("group_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("requested_by", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("parent_folder_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("proposed_name", sa.String(length=255), nullable=False),
        sa.Column("proposed_name_normalized", sa.String(length=255), nullable=False),
        sa.Column("approved_name", sa.String(length=255), nullable=True),
        sa.Column("approved_name_normalized", sa.String(length=255), nullable=True),
        sa.Column(
            "status",
            sa.String(length=20),
            nullable=False,
            server_default=sa.text("'PENDING'"),
        ),
        sa.Column("reviewed_by", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("decision_reason", sa.Text(), nullable=True),
        sa.Column("created_folder_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("NOW()"),
        ),
        sa.CheckConstraint(
            "btrim(proposed_name) <> ''",
            name="ck_folder_creation_requests_fcr_proposed_name_non_empty",
        ),
        sa.CheckConstraint(
            "status IN ('PENDING', 'APPROVED', 'REJECTED')",
            name="ck_folder_creation_requests_fcr_status_valid",
        ),
        sa.ForeignKeyConstraint(
            ["group_id"],
            ["groups.id"],
            name="fk_folder_creation_requests_group_id_groups",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["requested_by"],
            ["users.id"],
            name="fk_folder_creation_requests_requested_by_users",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["parent_folder_id"],
            ["folders.id"],
            name="fk_folder_creation_requests_parent_folder_id_folders",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["reviewed_by"],
            ["users.id"],
            name="fk_folder_creation_requests_reviewed_by_users",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["created_folder_id"],
            ["folders.id"],
            name="fk_folder_creation_requests_created_folder_id_folders",
            ondelete="RESTRICT",
        ),
        sa.UniqueConstraint(
            "created_folder_id",
            name="uq_folder_creation_requests_created_folder_id",
        ),
    )
    op.execute(
        """
        CREATE INDEX idx_folder_requests_status
            ON folder_creation_requests (status, created_at DESC)
        """
    )
    op.execute(
        """
        CREATE INDEX idx_folder_requests_group
            ON folder_creation_requests (group_id, created_at DESC)
        """
    )

    # Resolve mutual FK folders.source_request_id <-> folder_creation_requests.created_folder_id
    op.create_foreign_key(
        "fk_folders_source_request_id",
        "folders",
        "folder_creation_requests",
        ["source_request_id"],
        ["id"],
        ondelete="RESTRICT",
        deferrable=True,
        initially="DEFERRED",
    )

    # ------------------------------------------------------------------
    # 3.7 group_folder_permissions (7 fields)
    # ------------------------------------------------------------------
    op.create_table(
        "group_folder_permissions",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("group_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("folder_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("permission_level", sa.String(length=10), nullable=False),
        sa.Column("granted_by", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column(
            "granted_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("NOW()"),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("NOW()"),
        ),
        sa.CheckConstraint(
            "permission_level IN ('READ', 'WRITE')",
            name="ck_group_folder_permissions_gfp_permission_level_valid",
        ),
        sa.ForeignKeyConstraint(
            ["group_id"],
            ["groups.id"],
            name="fk_group_folder_permissions_group_id_groups",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["folder_id"],
            ["folders.id"],
            name="fk_group_folder_permissions_folder_id_folders",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["granted_by"],
            ["users.id"],
            name="fk_group_folder_permissions_granted_by_users",
            ondelete="RESTRICT",
        ),
        sa.UniqueConstraint("group_id", "folder_id", name="uq_gfp_group_folder"),
    )
    op.create_index("idx_gfp_folder", "group_folder_permissions", ["folder_id"], unique=False)
    op.create_index("idx_gfp_group", "group_folder_permissions", ["group_id"], unique=False)

    # ------------------------------------------------------------------
    # 3.8 documents (17 fields) — deferred FK to document_versions added post-creation
    # ------------------------------------------------------------------
    op.create_table(
        "documents",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("folder_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("document_number", sa.String(length=150), nullable=False),
        sa.Column("document_number_normalized", sa.String(length=150), nullable=False),
        sa.Column("document_date", sa.Date(), nullable=False),
        sa.Column("document_source", sa.String(length=255), nullable=False),
        sa.Column("document_source_normalized", sa.String(length=255), nullable=False),
        sa.Column("classification_level", sa.String(length=20), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("description_normalized", sa.Text(), nullable=True),
        sa.Column(
            "current_version_number",
            sa.Integer(),
            nullable=False,
            server_default=sa.text("1"),
        ),
        sa.Column("latest_version_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("uploaded_by", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("NOW()"),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("NOW()"),
        ),
        sa.Column(
            "lifecycle_status",
            sa.String(length=30),
            nullable=False,
            server_default=sa.text("'ACTIVE'"),
        ),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "btrim(document_number) <> ''",
            name="ck_documents_documents_number_non_empty",
        ),
        sa.CheckConstraint(
            "btrim(document_source) <> ''",
            name="ck_documents_documents_source_non_empty",
        ),
        sa.CheckConstraint(
            "classification_level IN ('PUBLIC', 'INTERNAL', 'CONFIDENTIAL', 'RESTRICTED')",
            name="ck_documents_documents_classification_valid",
        ),
        sa.CheckConstraint(
            "current_version_number >= 1",
            name="ck_documents_documents_version_positive",
        ),
        sa.ForeignKeyConstraint(
            ["folder_id"],
            ["folders.id"],
            name="fk_documents_folder_id_folders",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["uploaded_by"],
            ["users.id"],
            name="fk_documents_uploaded_by_users",
            ondelete="RESTRICT",
        ),
    )
    op.execute(
        """
        CREATE INDEX idx_documents_folder_created
            ON documents (folder_id, created_at DESC, id ASC)
        """
    )
    op.create_index(
        "idx_documents_number_norm", "documents", ["document_number_normalized"], unique=False
    )
    op.create_index(
        "idx_documents_source_norm", "documents", ["document_source_normalized"], unique=False
    )
    op.create_index("idx_documents_date", "documents", ["document_date"], unique=False)
    op.create_index(
        "idx_documents_classification", "documents", ["classification_level"], unique=False
    )
    op.create_index("idx_documents_uploaded_by", "documents", ["uploaded_by"], unique=False)

    # ------------------------------------------------------------------
    # 3.9 document_versions (10 fields)
    # ------------------------------------------------------------------
    op.create_table(
        "document_versions",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("document_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("version_number", sa.Integer(), nullable=False),
        sa.Column("original_filename", sa.String(length=255), nullable=False),
        sa.Column("detected_content_type", sa.String(length=150), nullable=False),
        sa.Column("size_bytes", sa.BigInteger(), nullable=False),
        sa.Column("sha256_digest", sa.CHAR(length=64), nullable=False),
        sa.Column("storage_key", sa.String(length=255), nullable=False),
        sa.Column("uploaded_by", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("NOW()"),
        ),
        sa.CheckConstraint(
            "version_number >= 1",
            name="ck_document_versions_dv_version_number_positive",
        ),
        sa.CheckConstraint("size_bytes > 0", name="ck_document_versions_dv_size_bytes_positive"),
        sa.CheckConstraint(
            "sha256_digest ~ '^[0-9a-f]{64}$'",
            name="ck_document_versions_dv_sha256_hex_valid",
        ),
        sa.ForeignKeyConstraint(
            ["document_id"],
            ["documents.id"],
            name="fk_document_versions_document_id_documents",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["uploaded_by"],
            ["users.id"],
            name="fk_document_versions_uploaded_by_users",
            ondelete="RESTRICT",
        ),
        sa.UniqueConstraint("document_id", "version_number", name="uq_dv_doc_version"),
        sa.UniqueConstraint("storage_key", name="uq_document_versions_storage_key"),
    )
    op.execute(
        """
        CREATE INDEX idx_document_versions_doc_num
            ON document_versions (document_id, version_number DESC)
        """
    )

    # Deferred FK documents.latest_version_id -> document_versions.id
    op.create_foreign_key(
        "fk_documents_latest_version_id",
        "documents",
        "document_versions",
        ["latest_version_id"],
        ["id"],
        deferrable=True,
        initially="DEFERRED",
    )

    # ------------------------------------------------------------------
    # 3.10 system_tags (5), folder_system_tags (3), document_system_tags (3)
    # ------------------------------------------------------------------
    op.create_table(
        "system_tags",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("source_folder_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("label", sa.String(length=255), nullable=False),
        sa.Column("label_normalized", sa.String(length=255), nullable=False),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("NOW()"),
        ),
        sa.ForeignKeyConstraint(
            ["source_folder_id"],
            ["folders.id"],
            name="fk_system_tags_source_folder_id_folders",
            ondelete="CASCADE",
        ),
        sa.UniqueConstraint("source_folder_id", name="uq_system_tags_source_folder_id"),
    )

    op.create_table(
        "folder_system_tags",
        sa.Column("folder_id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("tag_id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("ancestor_depth", sa.Integer(), nullable=False),
        sa.CheckConstraint(
            "ancestor_depth >= 1",
            name="ck_folder_system_tags_fst_ancestor_depth_positive",
        ),
        sa.ForeignKeyConstraint(
            ["folder_id"],
            ["folders.id"],
            name="fk_folder_system_tags_folder_id_folders",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["tag_id"],
            ["system_tags.id"],
            name="fk_folder_system_tags_tag_id_system_tags",
            ondelete="CASCADE",
        ),
    )
    op.create_index("idx_fst_tag", "folder_system_tags", ["tag_id"], unique=False)

    op.create_table(
        "document_system_tags",
        sa.Column("document_id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("tag_id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("ancestor_depth", sa.Integer(), nullable=False),
        sa.CheckConstraint(
            "ancestor_depth >= 1",
            name="ck_document_system_tags_dst_ancestor_depth_positive",
        ),
        sa.ForeignKeyConstraint(
            ["document_id"],
            ["documents.id"],
            name="fk_document_system_tags_document_id_documents",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["tag_id"],
            ["system_tags.id"],
            name="fk_document_system_tags_tag_id_system_tags",
            ondelete="CASCADE",
        ),
    )
    op.create_index("idx_dst_tag", "document_system_tags", ["tag_id"], unique=False)

    # ------------------------------------------------------------------
    # 3.11 audit_logs (14 fields)
    # ------------------------------------------------------------------
    op.create_table(
        "audit_logs",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column(
            "occurred_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("NOW()"),
        ),
        sa.Column("actor_user_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("actor_subject", sa.String(length=255), nullable=False),
        sa.Column("actor_role_context", sa.String(length=40), nullable=False),
        sa.Column("action_type", sa.String(length=80), nullable=False),
        sa.Column("target_type", sa.String(length=40), nullable=True),
        sa.Column("target_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("secondary_target_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("scope_folder_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("access_path", sa.String(length=30), nullable=False),
        sa.Column("outcome", sa.String(length=20), nullable=False),
        sa.Column("reason_code", sa.String(length=100), nullable=False),
        sa.Column(
            "safe_details",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
            server_default=sa.text("'{}'::jsonb"),
        ),
        sa.CheckConstraint(
            "access_path IN ('UI_API', 'PROGRAMMATIC_API', 'BACKGROUND_WORKER')",
            name="ck_audit_logs_audit_logs_access_path_valid",
        ),
        sa.CheckConstraint(
            "outcome IN ('SUCCESS', 'DENIED', 'FAILED')",
            name="ck_audit_logs_audit_logs_outcome_valid",
        ),
        sa.ForeignKeyConstraint(
            ["actor_user_id"],
            ["users.id"],
            name="fk_audit_logs_actor_user_id_users",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["scope_folder_id"],
            ["folders.id"],
            name="fk_audit_logs_scope_folder_id_folders",
            ondelete="RESTRICT",
        ),
    )
    op.execute(
        """
        CREATE INDEX idx_audit_occurred_at
            ON audit_logs (occurred_at DESC, id ASC)
        """
    )
    op.execute(
        """
        CREATE INDEX idx_audit_actor
            ON audit_logs (actor_user_id, occurred_at DESC)
        """
    )
    op.execute(
        """
        CREATE INDEX idx_audit_action
            ON audit_logs (action_type, occurred_at DESC)
        """
    )
    op.execute(
        """
        CREATE INDEX idx_audit_target
            ON audit_logs (target_type, target_id, occurred_at DESC)
        """
    )
    op.execute(
        """
        CREATE INDEX idx_audit_scope_folder
            ON audit_logs (scope_folder_id, occurred_at DESC)
        """
    )

    # ------------------------------------------------------------------
    # Database-Level Immutability Triggers (FR-002, FR-021, FR-033)
    # ------------------------------------------------------------------
    op.execute(
        """
        CREATE OR REPLACE FUNCTION prevent_audit_log_mutation()
        RETURNS TRIGGER AS $$
        BEGIN
            RAISE EXCEPTION 'audit_logs is strictly append-only; UPDATE and DELETE are prohibited'
                USING ERRCODE = '42501';
        END;
        $$ LANGUAGE plpgsql
        """
    )
    op.execute(
        """
        CREATE TRIGGER trg_audit_logs_immutable
        BEFORE UPDATE OR DELETE ON audit_logs
        FOR EACH ROW
        EXECUTE FUNCTION prevent_audit_log_mutation()
        """
    )

    op.execute(
        """
        CREATE OR REPLACE FUNCTION prevent_document_version_mutation()
        RETURNS TRIGGER AS $$
        BEGIN
            RAISE EXCEPTION
                'document_versions is immutable in Feature 001; UPDATE and DELETE are prohibited'
                USING ERRCODE = '42501';
        END;
        $$ LANGUAGE plpgsql
        """
    )
    op.execute(
        """
        CREATE TRIGGER trg_document_versions_immutable
        BEFORE UPDATE OR DELETE ON document_versions
        FOR EACH ROW
        EXECUTE FUNCTION prevent_document_version_mutation()
        """
    )

    # ------------------------------------------------------------------
    # Least-Privilege Grants for Runtime DB Role (Principle IV)
    # ------------------------------------------------------------------
    runtime_role = _runtime_role_name()
    op.execute(
        sa.text("SELECT set_config('archive.runtime_role', :role_name, true)").bindparams(
            role_name=runtime_role
        )
    )
    op.execute(
        """
        DO $$
        DECLARE
            v_role text := current_setting('archive.runtime_role', true);
            v_all_tables text := (
                'public.users, public.groups, public.group_memberships, '
                'public.folders, public.folder_closure, public.folder_creation_requests, '
                'public.group_folder_permissions, public.documents, '
                'public.system_tags, public.folder_system_tags, public.document_system_tags, '
                'public.document_versions, public.audit_logs'
            );
            v_mutable_tables text := (
                'public.users, public.groups, public.group_memberships, '
                'public.folders, public.folder_closure, public.folder_creation_requests, '
                'public.group_folder_permissions, public.documents, '
                'public.system_tags, public.folder_system_tags, public.document_system_tags'
            );
            v_append_only_tables text := 'public.document_versions, public.audit_logs';
        BEGIN
            EXECUTE 'REVOKE ALL PRIVILEGES ON TABLE ' || v_all_tables || ' FROM PUBLIC';

            IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = v_role) THEN
                EXECUTE format(
                    'REVOKE ALL PRIVILEGES ON TABLE ' || v_all_tables || ' FROM %I',
                    v_role
                );
                EXECUTE format(
                    'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE '
                    || v_mutable_tables || ' TO %I',
                    v_role
                );
                EXECUTE format(
                    'GRANT SELECT, INSERT ON TABLE ' || v_append_only_tables || ' TO %I',
                    v_role
                );
                IF to_regclass('public.alembic_version') IS NOT NULL THEN
                    EXECUTE format(
                        'REVOKE ALL PRIVILEGES ON TABLE public.alembic_version FROM %I',
                        v_role
                    );
                    EXECUTE format(
                        'GRANT SELECT ON TABLE public.alembic_version TO %I',
                        v_role
                    );
                END IF;
            END IF;
        END
        $$;
        """
    )


def downgrade() -> None:
    op.execute("DROP TRIGGER IF EXISTS trg_document_versions_immutable ON document_versions")
    op.execute("DROP FUNCTION IF EXISTS prevent_document_version_mutation()")
    op.execute("DROP TRIGGER IF EXISTS trg_audit_logs_immutable ON audit_logs")
    op.execute("DROP FUNCTION IF EXISTS prevent_audit_log_mutation()")

    op.drop_constraint("fk_documents_latest_version_id", "documents", type_="foreignkey")
    op.drop_constraint("fk_folders_source_request_id", "folders", type_="foreignkey")

    op.drop_table("audit_logs")
    op.drop_table("document_system_tags")
    op.drop_table("folder_system_tags")
    op.drop_table("system_tags")
    op.drop_table("document_versions")
    op.drop_table("documents")
    op.drop_table("group_folder_permissions")
    op.drop_table("folder_creation_requests")
    op.drop_table("folder_closure")
    op.drop_table("folders")
    op.drop_table("group_memberships")
    op.drop_table("groups")
    op.drop_table("users")
