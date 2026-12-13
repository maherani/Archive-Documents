"""Add two-stage document deletion lifecycle schema and guarded purge routine (Slice 7, T003).

Revision ID: 0003_document_lifecycle
Revises: 0002_unique_group_admin_per_user
Create Date: 2026-12-13 06:00:00+00:00

Security & Immutability Rationale (Constitution Principles II & IV, Research R-01 & R-02):
- Adds 5 nullable, default-less columns on `documents`, one lifecycle consistency CHECK constraint,
  and one partial Recycle Bin index (`WHERE deleted_at IS NOT NULL`) without breaking legacy rows.
- Replaces only the body of `prevent_document_version_mutation()` (same trigger object
  `trg_document_versions_immutable`): raw `UPDATE` and unauthorized `DELETE` on `document_versions`
  continue to raise `SQLSTATE 42501` under both runtime and migration roles.
- Introduces `purge_soft_deleted_document(uuid)` (`SECURITY DEFINER`, pinned `search_path`,
  transaction-local marker via `set_config(..., true)`, `EXECUTE` granted solely to the runtime
  role) so Stage 2 purge of a `SOFT_DELETED` document works without granting `DELETE` on
  `document_versions` to the runtime role.
- `audit_logs` immutability trigger and runtime grants remain completely untouched.
"""

from __future__ import annotations

import os
import re
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0003_document_lifecycle"
down_revision: str | None = "0002_unique_group_admin_per_user"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_PG_IDENT_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")


def _runtime_role_name() -> str:
    role = os.environ.get("POSTGRES_RUNTIME_USER", "archive_runtime").strip()
    if not _PG_IDENT_RE.match(role):
        raise ValueError(f"Invalid PostgreSQL role identifier in POSTGRES_RUNTIME_USER: {role!r}")
    return role


def upgrade() -> None:
    """Apply additive Slice 7 lifecycle columns, check, partial index, trigger body, and routine."""
    op.add_column(
        "documents",
        sa.Column("deleted_by_user_id", postgresql.UUID(as_uuid=True), nullable=True),
    )
    op.add_column(
        "documents",
        sa.Column("deletion_reason", sa.Text(), nullable=True),
    )
    op.add_column(
        "documents",
        sa.Column("deleted_folder_path_snapshot", sa.Text(), nullable=True),
    )
    op.add_column(
        "documents",
        sa.Column("restored_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "documents",
        sa.Column("restored_by_user_id", postgresql.UUID(as_uuid=True), nullable=True),
    )

    op.create_foreign_key(
        "fk_documents_deleted_by_user_id_users",
        "documents",
        "users",
        ["deleted_by_user_id"],
        ["id"],
        ondelete="RESTRICT",
    )
    op.create_foreign_key(
        "fk_documents_restored_by_user_id_users",
        "documents",
        "users",
        ["restored_by_user_id"],
        ["id"],
        ondelete="RESTRICT",
    )

    op.create_check_constraint(
        "ck_documents_documents_lifecycle_valid",
        "documents",
        "lifecycle_status IN ('ACTIVE', 'SOFT_DELETED') "
        "AND ((lifecycle_status = 'SOFT_DELETED') = (deleted_at IS NOT NULL))",
    )

    op.execute(
        """
        CREATE INDEX idx_documents_recycle_bin
            ON documents (deleted_at DESC, id)
            WHERE deleted_at IS NOT NULL
        """
    )

    # Replace ONLY the trigger function body; keep trg_document_versions_immutable intact.
    # Every UPDATE and every DELETE without a matching transaction-local purge marker on a
    # SOFT_DELETED parent document still raises SQLSTATE 42501.
    op.execute(
        """
        CREATE OR REPLACE FUNCTION prevent_document_version_mutation()
        RETURNS TRIGGER AS $$
        BEGIN
            IF TG_OP = 'DELETE'
               AND current_setting('archive.purge_document_id', true) = OLD.document_id::text
               AND EXISTS (
                   SELECT 1
                   FROM public.documents d
                   WHERE d.id = OLD.document_id
                     AND d.lifecycle_status = 'SOFT_DELETED'
                     AND d.deleted_at IS NOT NULL
               ) THEN
                RETURN OLD;
            END IF;
            RAISE EXCEPTION 'document_versions is immutable; UPDATE and DELETE are prohibited'
                USING ERRCODE = '42501';
        END;
        $$ LANGUAGE plpgsql
        """
    )

    # Guarded owner-privilege routine: the sole sanctioned Stage 2 permanent purge path.
    # Uses a transaction-local marker (is_local = true) so it can never leak across pooled sessions.
    op.execute(
        """
        CREATE OR REPLACE FUNCTION public.purge_soft_deleted_document(p_document_id uuid)
        RETURNS integer
        LANGUAGE plpgsql
        SECURITY DEFINER
        SET search_path = public, pg_temp
        AS $$
        DECLARE
            v_deleted integer;
        BEGIN
            PERFORM 1
            FROM public.documents
            WHERE id = p_document_id
              AND lifecycle_status = 'SOFT_DELETED'
              AND deleted_at IS NOT NULL
            FOR UPDATE;

            IF NOT FOUND THEN
                RAISE EXCEPTION 'document_not_soft_deleted' USING ERRCODE = 'P0001';
            END IF;

            PERFORM set_config('archive.purge_document_id', p_document_id::text, true);

            UPDATE public.documents
            SET latest_version_id = NULL
            WHERE id = p_document_id;

            DELETE FROM public.document_versions
            WHERE document_id = p_document_id;
            GET DIAGNOSTICS v_deleted = ROW_COUNT;

            DELETE FROM public.documents
            WHERE id = p_document_id;

            PERFORM set_config('archive.purge_document_id', '', true);
            RETURN v_deleted;
        END;
        $$
        """
    )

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
        BEGIN
            REVOKE ALL ON FUNCTION public.purge_soft_deleted_document(uuid) FROM PUBLIC;
            IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = v_role) THEN
                EXECUTE format(
                    'GRANT EXECUTE ON FUNCTION public.purge_soft_deleted_document(uuid) TO %I',
                    v_role
                );
            END IF;
        END
        $$;
        """
    )


def downgrade() -> None:
    """Revert Slice 7 lifecycle schema; refuses downgrade if any SOFT_DELETED document exists."""
    op.execute(
        """
        DO $$
        BEGIN
            IF EXISTS (
                SELECT 1
                FROM public.documents
                WHERE lifecycle_status = 'SOFT_DELETED' OR deleted_at IS NOT NULL
            ) THEN
                RAISE EXCEPTION
                    'Cannot downgrade 0003_document_lifecycle while SOFT_DELETED documents exist'
                    USING ERRCODE = 'P0001';
            END IF;
        END
        $$;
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
    op.execute("DROP FUNCTION IF EXISTS public.purge_soft_deleted_document(uuid)")
    op.execute("DROP INDEX IF EXISTS idx_documents_recycle_bin")
    op.drop_constraint("ck_documents_documents_lifecycle_valid", "documents", type_="check")
    op.drop_constraint("fk_documents_restored_by_user_id_users", "documents", type_="foreignkey")
    op.drop_constraint("fk_documents_deleted_by_user_id_users", "documents", type_="foreignkey")
    op.drop_column("documents", "restored_by_user_id")
    op.drop_column("documents", "restored_at")
    op.drop_column("documents", "deleted_folder_path_snapshot")
    op.drop_column("documents", "deletion_reason")
    op.drop_column("documents", "deleted_by_user_id")
