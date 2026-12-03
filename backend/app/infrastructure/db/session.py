"""Async SQLAlchemy 2.0 engine and session management with strict DB role separation (T011).

Runtime application sessions MUST use the least-privilege Runtime DB role (`DATABASE_URL`).
Schema migrations and isolated test setup/teardown use the dedicated Migration/Admin role
(`DATABASE_MIGRATION_URL`).
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.config import Settings


def normalize_asyncpg_url(url: str) -> str:
    """Ensure a PostgreSQL connection URL uses the asyncpg driver scheme."""
    cleaned = url.strip()
    if cleaned.startswith("postgresql+asyncpg://"):
        return cleaned
    if cleaned.startswith("postgresql://"):
        return "postgresql+asyncpg://" + cleaned.removeprefix("postgresql://")
    raise ValueError("Database URL must use postgresql:// or postgresql+asyncpg://")


def create_runtime_engine(settings: Settings, *, echo: bool = False) -> AsyncEngine:
    """Create the async SQLAlchemy engine bound to the least-privilege Runtime DB role."""
    return create_async_engine(
        normalize_asyncpg_url(settings.database_url),
        echo=echo,
        pool_pre_ping=True,
    )


def create_migration_engine(settings: Settings, *, echo: bool = False) -> AsyncEngine:
    """Create the async SQLAlchemy engine bound to the Migration/Admin DB role."""
    if not settings.database_migration_url:
        raise RuntimeError(
            "DATABASE_MIGRATION_URL must be configured to create a migration engine."
        )
    return create_async_engine(
        normalize_asyncpg_url(settings.database_migration_url),
        echo=echo,
        pool_pre_ping=True,
    )


def create_session_factory(engine: AsyncEngine) -> async_sessionmaker[AsyncSession]:
    """Create a typed async session factory for the provided engine."""
    return async_sessionmaker(
        bind=engine,
        class_=AsyncSession,
        expire_on_commit=False,
        autoflush=False,
    )


class DatabaseSessionManager:
    """Lifecycle wrapper owning an AsyncEngine and its async_sessionmaker."""

    def __init__(self, engine: AsyncEngine) -> None:
        self._engine = engine
        self._session_factory = create_session_factory(engine)

    @classmethod
    def from_runtime_settings(cls, settings: Settings) -> DatabaseSessionManager:
        """Build a session manager bound exclusively to the Runtime DB role."""
        return cls(create_runtime_engine(settings))

    @classmethod
    def from_migration_settings(cls, settings: Settings) -> DatabaseSessionManager:
        """Build a session manager bound exclusively to the Migration/Admin DB role."""
        return cls(create_migration_engine(settings))

    @property
    def engine(self) -> AsyncEngine:
        return self._engine

    @property
    def session_factory(self) -> async_sessionmaker[AsyncSession]:
        return self._session_factory

    @asynccontextmanager
    async def session(self) -> AsyncIterator[AsyncSession]:
        """Yield an AsyncSession and guarantee clean closure on exit."""
        async with self._session_factory() as db_session:
            yield db_session

    async def dispose(self) -> None:
        """Dispose pooled connections cleanly on shutdown."""
        await self._engine.dispose()
