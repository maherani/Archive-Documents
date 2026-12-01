"""LocalIsolatedStorageBackend implementing StorageBackend (T019).

Security & Integrity Guarantees (FR-019, FR-020, FR-021, FR-025):
- Persists archival payloads under a non-webroot root (`<root>/blobs/<h0:2>/<h2:4>/<uuid>`).
- NEVER uses user-supplied filenames in filesystem paths (strict path-traversal immunity).
- Enforces `0o640` file permissions and `0o700` directory permissions.
- Streams uploads into `<root>/staging/` while enforcing `max_size_bytes` and computing SHA-256.
- Promotes staged files atomically via `fsync` + `os.replace`, with orphan cleanup on rollback.
- Executes mandatory pre-flight SHA-256 verification before returning any download byte stream.
"""

from __future__ import annotations

import asyncio
import hashlib
import hmac
import os
import re
from collections.abc import AsyncIterator
from pathlib import Path
from uuid import UUID, uuid4

from app.domain.ports.storage import (
    BlobNotFoundError,
    CommittedBlob,
    IntegrityVerificationError,
    PayloadEmptyError,
    PayloadTooLargeError,
    StagedBlob,
    StorageError,
)

_STORAGE_KEY_RE = re.compile(
    r"^blobs/[0-9a-f]{2}/[0-9a-f]{2}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$"
)
_SHA256_RE = re.compile(r"^[0-9a-f]{64}$")


class LocalIsolatedStorageBackend:
    """Isolated local-volume StorageBackend implementation for Feature 001."""

    def __init__(self, root_dir: Path | str) -> None:
        self._root_dir = Path(root_dir).resolve()
        self._staging_dir = self._root_dir / "staging"
        self._blobs_dir = self._root_dir / "blobs"
        self._ensure_directories()

    @property
    def root_dir(self) -> Path:
        return self._root_dir

    @property
    def staging_dir(self) -> Path:
        return self._staging_dir

    @property
    def blobs_dir(self) -> Path:
        return self._blobs_dir

    def _ensure_directories(self) -> None:
        for directory in (self._root_dir, self._staging_dir, self._blobs_dir):
            directory.mkdir(parents=True, exist_ok=True)
            os.chmod(directory, 0o700)

    @staticmethod
    def build_storage_key(version_id: UUID) -> str:
        """Build an opaque, deterministic UUID-sharded storage key with zero user input."""
        digest = version_id.hex
        return f"blobs/{digest[0:2]}/{digest[2:4]}/{version_id}"

    def resolve_blob_path(self, storage_key: str) -> Path:
        """Strictly validate and resolve an opaque storage key inside `<root>/blobs`."""
        if not _STORAGE_KEY_RE.match(storage_key):
            raise StorageError(f"Invalid opaque storage_key format: {storage_key!r}")
        candidate = (self._root_dir / storage_key).resolve()
        if not candidate.is_relative_to(self._blobs_dir):
            raise StorageError("Resolved blob path escapes isolated storage root")
        return candidate

    def _resolve_staging_path(self, staging_path: Path) -> Path:
        resolved = staging_path.resolve()
        if not resolved.is_relative_to(self._staging_dir):
            raise StorageError("Staging path escapes isolated staging directory")
        return resolved

    async def stage_and_hash(
        self,
        stream: AsyncIterator[bytes],
        *,
        max_size_bytes: int,
        sniff_bytes: int = 8192,
    ) -> StagedBlob:
        """Stream upload payload to staging while enforcing size limit and computing SHA-256."""
        if max_size_bytes <= 0:
            raise ValueError("max_size_bytes must be positive")

        staging_path = self._staging_dir / f"{uuid4()}.tmp"
        hasher = hashlib.sha256()
        total_bytes = 0
        sniff_buf = bytearray()

        fd = os.open(staging_path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o640)
        try:
            with os.fdopen(fd, "wb") as handle:
                async for chunk in stream:
                    if not chunk:
                        continue
                    total_bytes += len(chunk)
                    if total_bytes > max_size_bytes:
                        raise PayloadTooLargeError(
                            f"Payload exceeds maximum allowed size of {max_size_bytes} bytes"
                        )
                    hasher.update(chunk)
                    if len(sniff_buf) < sniff_bytes:
                        needed = sniff_bytes - len(sniff_buf)
                        sniff_buf.extend(chunk[:needed])
                    await asyncio.to_thread(handle.write, chunk)

                if total_bytes == 0:
                    raise PayloadEmptyError("Uploaded file payload is empty (0 bytes)")

                await asyncio.to_thread(handle.flush)
                await asyncio.to_thread(os.fsync, handle.fileno())
        except Exception:
            staging_path.unlink(missing_ok=True)
            raise

        os.chmod(staging_path, 0o640)
        return StagedBlob(
            staging_path=staging_path,
            size_bytes=total_bytes,
            sha256_digest=hasher.hexdigest(),
            initial_bytes=bytes(sniff_buf),
        )

    async def commit_staged(self, staged: StagedBlob, *, version_id: UUID) -> CommittedBlob:
        """Atomically promote a staged payload into its final opaque sharded blob path."""
        src = self._resolve_staging_path(staged.staging_path)
        storage_key = self.build_storage_key(version_id)
        dst = self.resolve_blob_path(storage_key)

        def _promote() -> None:
            dst.parent.mkdir(parents=True, exist_ok=True)
            os.chmod(dst.parent, 0o700)
            os.chmod(dst.parent.parent, 0o700)
            os.chmod(src, 0o640)
            os.replace(src, dst)

        await asyncio.to_thread(_promote)
        return CommittedBlob(
            storage_key=storage_key,
            size_bytes=staged.size_bytes,
            sha256_digest=staged.sha256_digest,
        )

    async def discard_staged(self, staged: StagedBlob) -> None:
        """Remove a staged temporary file cleanly."""
        src = self._resolve_staging_path(staged.staging_path)
        await asyncio.to_thread(src.unlink, True)

    def _compute_file_sha256_sync(self, path: Path, chunk_size: int) -> str:
        hasher = hashlib.sha256()
        with path.open("rb") as handle:
            while True:
                block = handle.read(chunk_size)
                if not block:
                    break
                hasher.update(block)
        return hasher.hexdigest()

    async def verify_blob_integrity(
        self,
        *,
        storage_key: str,
        expected_sha256: str,
        chunk_size: int = 65_536,
    ) -> Path:
        """Recompute SHA-256 of the stored blob and fail closed on any discrepancy."""
        normalized_expected = expected_sha256.strip().lower()
        if not _SHA256_RE.match(normalized_expected):
            raise IntegrityVerificationError("Expected SHA-256 digest is malformed")

        blob_path = self.resolve_blob_path(storage_key)
        if not blob_path.is_file():
            raise BlobNotFoundError(f"Stored blob missing for storage_key={storage_key!r}")

        actual_digest = await asyncio.to_thread(
            self._compute_file_sha256_sync, blob_path, chunk_size
        )
        if not hmac.compare_digest(actual_digest, normalized_expected):
            raise IntegrityVerificationError(
                f"SHA-256 verification failed for storage_key={storage_key!r}"
            )
        return blob_path

    async def open_verified_stream(
        self,
        *,
        storage_key: str,
        expected_sha256: str,
        chunk_size: int = 65_536,
    ) -> AsyncIterator[bytes]:
        """Verify SHA-256 pre-flight before returning an async stream (zero corrupted bytes)."""
        blob_path = await self.verify_blob_integrity(
            storage_key=storage_key,
            expected_sha256=expected_sha256,
            chunk_size=chunk_size,
        )

        async def _stream_verified() -> AsyncIterator[bytes]:
            with blob_path.open("rb") as handle:
                while True:
                    block = await asyncio.to_thread(handle.read, chunk_size)
                    if not block:
                        break
                    yield block

        return _stream_verified()

    async def delete_blob(self, storage_key: str) -> None:
        """Delete a committed blob strictly during atomic upload rollback orphan cleanup."""
        blob_path = self.resolve_blob_path(storage_key)
        await asyncio.to_thread(blob_path.unlink, True)
