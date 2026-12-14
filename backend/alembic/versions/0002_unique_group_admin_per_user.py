"""Enforce exclusive single-group admin per user (R4) via partial unique index (Slice 5).

Revision ID: 0002_unique_group_admin_per_user
Revises: 0001_initial_core_vault
Create Date: 2026-12-08 22:45:00+00:00
"""

from __future__ import annotations

from collections.abc import Sequence

from alembic import op

revision: str = "0002_unique_group_admin_per_user"
down_revision: str | None = "0001_initial_core_vault"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Create partial unique index ensuring each user administers at most one group (R4)."""
    op.execute(
        """
        CREATE UNIQUE INDEX uq_groups_group_admin_user_id
            ON groups (group_admin_user_id)
            WHERE group_admin_user_id IS NOT NULL
        """
    )


def downgrade() -> None:
    """Drop partial unique index on groups.group_admin_user_id."""
    op.execute("DROP INDEX IF EXISTS uq_groups_group_admin_user_id")
