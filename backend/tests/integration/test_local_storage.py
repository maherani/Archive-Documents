"""Integration tests for LocalIsolatedStorageBackend (T027)."""

from __future__ import annotations

import hashlib
import stat
from collections.abc import AsyncIterator
from uuid import uuid4

import pytest
from app.domain.ports.storage import (
    BlobNotFoundError,
    IntegrityVerificationError,
    PayloadEmptyError,
    PayloadTooLargeError,
    StorageError,
)
from app.infrastructure.storage.local_isolated import LocalIsolatedStorageBackend


async def _chunks(payload: bytes, chunk_size: int = 16) -> AsyncIterator[bytes]:
    for idx in range(0, len(payload), chunk_size):
        yield payload[idx : idx + chunk_size]


async def _empty_stream() -> AsyncIterator[bytes]:
    if False:
        yield b""


@pytest.mark.asyncio
async def test_atomic_stage_commit_opaque_uuid_path_and_verified_stream(
    local_storage: LocalIsolatedStorageBackend,
) -> None:
    payload = b"%PDF-1.7\nArchival document payload with Persian UTF-8: \xd8\xb3\xd9\x86\xd8\xaf\n"
    expected_sha = hashlib.sha256(payload).hexdigest()
    version_id = uuid4()

    staged = await local_storage.stage_and_hash(_chunks(payload), max_size_bytes=1024)
    assert staged.size_bytes == len(payload)
    assert staged.sha256_digest == expected_sha
    assert staged.initial_bytes == payload
    assert staged.staging_path.is_file()

    committed = await local_storage.commit_staged(staged, version_id=version_id)
    expected_key = f"blobs/{version_id.hex[0:2]}/{version_id.hex[2:4]}/{version_id}"
    assert committed.storage_key == expected_key
    assert committed.size_bytes == len(payload)
    assert committed.sha256_digest == expected_sha
    assert not staged.staging_path.exists()

    blob_path = local_storage.resolve_blob_path(committed.storage_key)
    assert blob_path.is_file()
    assert stat.S_IMODE(blob_path.stat().st_mode) == 0o640

    stream = await local_storage.open_verified_stream(
        storage_key=committed.storage_key,
        expected_sha256=expected_sha,
    )
    chunks = [chunk async for chunk in stream]
    assert b"".join(chunks) == payload


@pytest.mark.asyncio
async def test_rejects_empty_and_oversized_payloads_with_zero_staging_orphans(
    local_storage: LocalIsolatedStorageBackend,
) -> None:
    with pytest.raises(PayloadEmptyError):
        await local_storage.stage_and_hash(_empty_stream(), max_size_bytes=1024)
    assert list(local_storage.staging_dir.iterdir()) == []

    with pytest.raises(PayloadTooLargeError):
        await local_storage.stage_and_hash(_chunks(b"A" * 200, chunk_size=32), max_size_bytes=100)
    assert list(local_storage.staging_dir.iterdir()) == []


@pytest.mark.asyncio
async def test_path_traversal_immunity_on_all_storage_key_operations(
    local_storage: LocalIsolatedStorageBackend,
) -> None:
    traversal_keys = [
        "../etc/passwd",
        "blobs/../../etc/passwd",
        "blobs/aa/bb/../../../secret.txt",
        "/etc/passwd",
        "blobs/aa/bb/user-filename.pdf",
    ]
    for bad_key in traversal_keys:
        with pytest.raises(StorageError):
            local_storage.resolve_blob_path(bad_key)
        with pytest.raises(StorageError):
            await local_storage.open_verified_stream(
                storage_key=bad_key,
                expected_sha256="a" * 64,
            )
        with pytest.raises(StorageError):
            await local_storage.delete_blob(bad_key)


@pytest.mark.asyncio
async def test_rollback_orphan_cleanup_removes_staged_and_committed_blobs(
    local_storage: LocalIsolatedStorageBackend,
) -> None:
    staged = await local_storage.stage_and_hash(_chunks(b"staged-temp"), max_size_bytes=1024)
    assert staged.staging_path.exists()
    await local_storage.discard_staged(staged)
    assert not staged.staging_path.exists()

    staged2 = await local_storage.stage_and_hash(_chunks(b"committed-orphan"), max_size_bytes=1024)
    committed = await local_storage.commit_staged(staged2, version_id=uuid4())
    blob_path = local_storage.resolve_blob_path(committed.storage_key)
    assert blob_path.exists()

    await local_storage.delete_blob(committed.storage_key)
    assert not blob_path.exists()


@pytest.mark.asyncio
async def test_preflight_sha256_blocks_corrupted_blob_before_yielding_any_bytes(
    local_storage: LocalIsolatedStorageBackend,
) -> None:
    original = b"Immutable archival content that must not be corrupted."
    expected_sha = hashlib.sha256(original).hexdigest()
    staged = await local_storage.stage_and_hash(_chunks(original), max_size_bytes=1024)
    committed = await local_storage.commit_staged(staged, version_id=uuid4())

    # Simulate silent disk bit-rot / unauthorized tampering.
    blob_path = local_storage.resolve_blob_path(committed.storage_key)
    tampered = bytearray(blob_path.read_bytes())
    tampered[0] ^= 0xFF
    blob_path.write_bytes(bytes(tampered))

    with pytest.raises(IntegrityVerificationError):
        await local_storage.open_verified_stream(
            storage_key=committed.storage_key,
            expected_sha256=expected_sha,
        )

    with pytest.raises(BlobNotFoundError):
        await local_storage.open_verified_stream(
            storage_key=local_storage.build_storage_key(uuid4()),
            expected_sha256=expected_sha,
        )
