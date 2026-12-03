"""Abstract StorageBackend port interface and storage domain value objects (T017).

Decouples archival core services from underlying blob persistence (Constitution Principles II & III)
so LocalIsolatedStorageBackend (Feature 001) can be replaced or extended with S3/MinIO later
without changing domain or API layers.
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from dataclasses import dataclass
from pathlib import Path
from typing import Protocol
from uuid import UUID


class StorageError(RuntimeError):
    """Base error for isolated archival storage operations."""


class PayloadEmptyError(StorageError):
    """Raised when an uploaded payload contains zero bytes."""


class PayloadTooLargeError(StorageError):
    """Raised when an uploaded payload exceeds the configured runtime size cap."""


class BlobNotFoundError(StorageError):
    """Raised when a referenced opaque storage key does not exist on storage."""


class IntegrityVerificationError(StorageError):
    """Raised when pre-flight SHA-256 verification detects storage corruption or tampering."""


@dataclass(frozen=True, slots=True)
class StagedBlob:
    """Metadata describing a streamed payload staged prior to atomic commit."""

    staging_path: Path
    size_bytes: int
    sha256_digest: str
    initial_bytes: bytes


@dataclass(frozen=True, slots=True)
class CommittedBlob:
    """Metadata describing an atomically committed immutable archival payload."""

    storage_key: str
    size_bytes: int
    sha256_digest: str


class StorageBackend(Protocol):
    """Abstract port for isolated, integrity-verified archival payload storage."""

    async def stage_and_hash(
        self,
        stream: AsyncIterator[bytes],
        *,
        max_size_bytes: int,
        sniff_bytes: int = 8192,
    ) -> StagedBlob:
        """Stream bytes into isolated staging while enforcing size cap and computing SHA-256."""
        ...

    async def commit_staged(self, staged: StagedBlob, *, version_id: UUID) -> CommittedBlob:
        """Atomically promote a staged payload to an opaque storage key using `version_id`."""
        ...

    async def discard_staged(self, staged: StagedBlob) -> None:
        """Remove a staged temporary file cleanly on validation or transaction failure."""
        ...

    async def open_verified_stream(
        self,
        *,
        storage_key: str,
        expected_sha256: str,
        chunk_size: int = 65_536,
    ) -> AsyncIterator[bytes]:
        """Verify SHA-256 pre-flight and return an async byte stream if and only if intact."""
        ...

    async def delete_blob(self, storage_key: str) -> None:
        """Delete a committed blob strictly during atomic upload rollback orphan cleanup."""
        ...
