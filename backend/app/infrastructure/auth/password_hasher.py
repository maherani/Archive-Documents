"""Memory-hard scrypt password hashing and constant-time dummy verification (Slice 8, T005)."""

from __future__ import annotations

import asyncio
import base64
import hashlib
import hmac
import secrets

from app.domain.password_policy import MAX_PASSWORD_LENGTH, normalize_password_nfkc

SCRYPT_N = 32768
SCRYPT_R = 8
SCRYPT_P = 1
SCRYPT_DKLEN = 32
SCRYPT_MAXMEM = 67_108_864  # 64 MiB (32 MiB required for N=32768, r=8)
SALT_BYTES = 16

_MIN_N = 1024
_MAX_N = 1_048_576
_MAX_R = 32
_MAX_P = 8
_DUMMY_SALT = b"archive-vault-dm"
_ZERO_DK = b"\x00" * SCRYPT_DKLEN


def _b64url_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64url_decode(encoded: str) -> bytes:
    if not encoded:
        raise ValueError("Empty base64url segment")
    padding = "=" * (-len(encoded) % 4)
    return base64.urlsafe_b64decode((encoded + padding).encode("ascii"))


def _parse_scrypt_envelope(encoded_hash: str) -> tuple[int, int, int, bytes, bytes]:
    parts = encoded_hash.split("$")
    if len(parts) != 5 or parts[0] != "scrypt" or parts[1] != "v=1":
        raise ValueError("Invalid scrypt hash envelope")

    params: dict[str, int] = {}
    for item in parts[2].split(","):
        if "=" not in item:
            raise ValueError("Invalid scrypt parameter segment")
        key, val = item.split("=", 1)
        if key not in {"n", "r", "p"}:
            raise ValueError("Unsupported scrypt parameter")
        params[key] = int(val)

    if set(params.keys()) != {"n", "r", "p"}:
        raise ValueError("Missing scrypt parameters")

    n, r, p = params["n"], params["r"], params["p"]
    if n < _MIN_N or n > _MAX_N or (n & (n - 1)) != 0:
        raise ValueError("scrypt N out of bounds")
    if r < 1 or r > _MAX_R:
        raise ValueError("scrypt r out of bounds")
    if p < 1 or p > _MAX_P:
        raise ValueError("scrypt p out of bounds")

    salt = _b64url_decode(parts[3])
    dk = _b64url_decode(parts[4])
    if len(salt) < 8 or len(dk) != SCRYPT_DKLEN:
        raise ValueError("Invalid scrypt salt or digest length")
    return n, r, p, salt, dk


def hash_password_sync(raw_password: str) -> str:
    """Compute a salted memory-hard scrypt storage envelope synchronously."""
    if len(raw_password) > MAX_PASSWORD_LENGTH:
        raise ValueError("Password exceeds maximum allowed length.")
    normalized = normalize_password_nfkc(raw_password)
    salt = secrets.token_bytes(SALT_BYTES)
    dk = hashlib.scrypt(
        normalized.encode("utf-8"),
        salt=salt,
        n=SCRYPT_N,
        r=SCRYPT_R,
        p=SCRYPT_P,
        maxmem=SCRYPT_MAXMEM,
        dklen=SCRYPT_DKLEN,
    )
    return (
        f"scrypt$v=1$n={SCRYPT_N},r={SCRYPT_R},p={SCRYPT_P}$"
        f"{_b64url_encode(salt)}${_b64url_encode(dk)}"
    )


async def hash_password(raw_password: str) -> str:
    """Offload scrypt password hashing to a worker thread."""
    return await asyncio.to_thread(hash_password_sync, raw_password)


def verify_password_sync(raw_password: str, encoded_hash: str) -> bool:
    """Verify a candidate password against a stored scrypt envelope in constant time."""
    if not raw_password or len(raw_password) > MAX_PASSWORD_LENGTH:
        return False
    try:
        n, r, p, salt, expected_dk = _parse_scrypt_envelope(encoded_hash)
    except (ValueError, UnicodeEncodeError):
        return False

    normalized = normalize_password_nfkc(raw_password)
    computed_dk = hashlib.scrypt(
        normalized.encode("utf-8"),
        salt=salt,
        n=n,
        r=r,
        p=p,
        maxmem=SCRYPT_MAXMEM,
        dklen=SCRYPT_DKLEN,
    )
    return hmac.compare_digest(computed_dk, expected_dk)


async def verify_password(raw_password: str, encoded_hash: str) -> bool:
    """Offload scrypt password verification to a worker thread."""
    return await asyncio.to_thread(verify_password_sync, raw_password, encoded_hash)


def verify_dummy_password_sync(raw_password: str) -> bool:
    """Execute identical scrypt work for missing/ineligible accounts, always returning False."""
    if len(raw_password) > MAX_PASSWORD_LENGTH:
        return False
    normalized = normalize_password_nfkc(raw_password)
    computed_dk = hashlib.scrypt(
        normalized.encode("utf-8"),
        salt=_DUMMY_SALT,
        n=SCRYPT_N,
        r=SCRYPT_R,
        p=SCRYPT_P,
        maxmem=SCRYPT_MAXMEM,
        dklen=SCRYPT_DKLEN,
    )
    return hmac.compare_digest(computed_dk, _ZERO_DK) and False


async def verify_dummy_password(raw_password: str) -> bool:
    """Offload dummy scrypt timing equalization to a worker thread."""
    return await asyncio.to_thread(verify_dummy_password_sync, raw_password)
