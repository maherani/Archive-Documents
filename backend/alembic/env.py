"""Async Alembic migration environment bound strictly to the Migration/Admin DB role (T011)."""

from __future__ import annotations

import asyncio
import os
from logging.config import fileConfig

from alembic import context
from app.infrastructure.db.orm_models import Base
from app.infrastructure.db.session import normalize_asyncpg_url
from sqlalchemy import pool
from sqlalchemy.engine import Connection
from sqlalchemy.ext.asyncio import async_engine_from_config

config = context.config

if config.config_file_name is not None:
    fileConfig(config.config_file_name)

target_metadata = Base.metadata


def _resolve_migration_url() -> str:
    """Resolve Migration/Admin DB URL from runtime environment (fail-closed if unset)."""
    raw_url = os.environ.get("DATABASE_MIGRATION_URL", "").strip()
    if not raw_url:
        raise RuntimeError(
            "DATABASE_MIGRATION_URL must be set to execute Alembic migrations "
            "(the least-privilege Runtime DB role MUST NOT run migrations)."
        )
    return normalize_asyncpg_url(raw_url)


def run_migrations_offline() -> None:
    """Run migrations in 'offline' mode emitting SQL scripts."""
    url = _resolve_migration_url()
    context.configure(
        url=url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
        compare_type=True,
        compare_server_default=True,
    )

    with context.begin_transaction():
        context.run_migrations()


def do_run_migrations(connection: Connection) -> None:
    """Configure Alembic context on an active connection and run migrations."""
    context.configure(
        connection=connection,
        target_metadata=target_metadata,
        compare_type=True,
        compare_server_default=True,
    )

    with context.begin_transaction():
        context.run_migrations()


async def run_async_migrations() -> None:
    """Create an async engine using DATABASE_MIGRATION_URL and execute migrations."""
    section = config.get_section(config.config_ini_section, {})
    section["sqlalchemy.url"] = _resolve_migration_url()

    connectable = async_engine_from_config(
        section,
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
    )

    async with connectable.connect() as connection:
        await connection.run_sync(do_run_migrations)

    await connectable.dispose()


def run_migrations_online() -> None:
    """Run migrations in 'online' mode."""
    asyncio.run(run_async_migrations())


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
