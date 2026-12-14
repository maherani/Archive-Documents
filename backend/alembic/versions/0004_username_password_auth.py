"""Add username/password auth columns on users and revocable auth_sessions table (Slice 8, T003).

Revision ID: 0004_username_password_auth
Revises: 0003_document_lifecycle
Create Date: 2026-12-13 12:00:00+00:00

Security & Compatibility Rationale (Constitution Principles II & IV, Q3 = A):
- Adds 5 backward-compatible columns on `users` (nullable or carrying safe server defaults so
  legacy `UserORM(...)` instantiations continue to pass unmodified), plus a non-negative failure
  counter check and functional unique index `uq_users_username_lower` on `LOWER(username)`.
- Creates `auth_sessions` storing strictly one-way SHA-256 hashes (`CHAR(64)`) of opaque bearer
  tokens with `ON DELETE CASCADE` on `users.id` and grants `SELECT, INSERT, UPDATE, DELETE`
  solely to the least-privilege runtime DB role.
- `audit_logs` and `document_versions` immutability triggers and grants remain untouched.
"""

from __future__ import annotations

import os
import re
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0004_username_password_auth"
down_revision: str | None = "0003_document_lifecycle"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_PG_IDENT_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")


def _runtime_role_name() -> str:
    role = os.environ.get("POSTGRES_RUNTIME_USER", "archive_runtime").strip()
    if not _PG_IDENT_RE.match(role):
        raise ValueError(f"Invalid PostgreSQL role identifier in POSTGRES_RUNTIME_USER: {role!r}")
    return role


def upgrade() -> None:
    """Apply additive Slice 8 user credential columns, auth_sessions table, and runtime grants."""
    op.add_column("users", sa.Column("password_hash", sa.Text(), nullable=True))
    op.add_column(
        "users",
        sa.Column(
            "must_change_password",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("false"),
        ),
    )
    op.add_column(
        "users",
        sa.Column("password_updated_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "users",
        sa.Column(
            "failed_login_attempts",
            sa.Integer(),
            nullable=False,
            server_default=sa.text("0"),
        ),
    )
    op.add_column(
        "users",
        sa.Column("locked_until", sa.DateTime(timezone=True), nullable=True),
    )

    op.create_check_constraint(
        "ck_users_failed_login_attempts_non_negative",
        "users",
        "failed_login_attempts >= 0",
    )
    op.create_index(
        "uq_users_username_lower",
        "users",
        [sa.text("LOWER(username)")],
        unique=True,
    )

    op.create_table(
        "auth_sessions",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("token_hash", sa.CHAR(64), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column(
            "last_seen_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column("idle_expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("revoke_reason", sa.String(64), nullable=True),
        sa.UniqueConstraint("token_hash", name="uq_auth_sessions_token_hash"),
        sa.CheckConstraint(
            "expires_at >= created_at AND idle_expires_at >= created_at",
            name="ck_auth_sessions_expiry_valid",
        ),
        sa.CheckConstraint(
            "(revoked_at IS NULL AND revoke_reason IS NULL) "
            "OR (revoked_at IS NOT NULL AND revoke_reason IS NOT NULL)",
            name="ck_auth_sessions_revoke_consistent",
        ),
    )
    op.create_index(
        "idx_auth_sessions_user_active",
        "auth_sessions",
        ["user_id", "expires_at"],
        postgresql_where=sa.text("revoked_at IS NULL"),
    )
    op.create_index(
        "idx_auth_sessions_expires_at",
        "auth_sessions",
        ["expires_at"],
    )

    runtime_role = _runtime_role_name()
    op.execute("REVOKE ALL PRIVILEGES ON TABLE public.auth_sessions FROM PUBLIC;")
    op.execute(
        f'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.auth_sessions TO "{runtime_role}";'
    )


def downgrade() -> None:
    """Revert Slice 8 auth_sessions table and additive users credential columns."""
    op.drop_index("idx_auth_sessions_expires_at", table_name="auth_sessions")
    op.drop_index("idx_auth_sessions_user_active", table_name="auth_sessions")
    op.drop_table("auth_sessions")

    op.drop_index("uq_users_username_lower", table_name="users")
    op.drop_constraint(
        "ck_users_failed_login_attempts_non_negative",
        "users",
        type_="check",
    )
    op.drop_column("users", "locked_until")
    op.drop_column("users", "failed_login_attempts")
    op.drop_column("users", "password_updated_at")
    op.drop_column("users", "must_change_password")
    op.drop_column("users", "password_hash")
