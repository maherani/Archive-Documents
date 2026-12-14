"""Pure unit tests for Slice 8 password policy, scrypt, rate limiter, and redaction (T027)."""

from __future__ import annotations

import pytest
from app.domain.password_policy import (
    MAX_PASSWORD_LENGTH,
    MIN_PASSWORD_LENGTH,
    PasswordPolicyViolationError,
    normalize_password_nfkc,
    validate_login_password_bounds,
    validate_password_policy,
)
from app.infrastructure.auth.password_hasher import (
    hash_password,
    hash_password_sync,
    verify_dummy_password,
    verify_dummy_password_sync,
    verify_password,
    verify_password_sync,
)
from app.infrastructure.auth.rate_limiter import LoginRateLimiter
from app.infrastructure.logging_redaction import REDACTED, redact_string


def test_scrypt_hash_and_verify_roundtrip_and_unique_salts() -> None:
    pw = "V@ult-Secure-2026!"
    h1 = hash_password_sync(pw)
    h2 = hash_password_sync(pw)

    assert h1.startswith("scrypt$v=1$n=32768,r=8,p=1$")
    assert h2.startswith("scrypt$v=1$n=32768,r=8,p=1$")
    assert h1 != h2  # unique 16-byte random salt per hash
    assert verify_password_sync(pw, h1) is True
    assert verify_password_sync(pw, h2) is True
    assert verify_password_sync("Wrong-Password-2026!", h1) is False


def test_scrypt_rejects_malformed_or_out_of_bounds_hashes() -> None:
    pw = "V@ult-Secure-2026!"
    assert verify_password_sync(pw, "not-a-scrypt-hash") is False
    assert verify_password_sync(pw, "scrypt$v=2$n=32768,r=8,p=1$AAAA$BBBB") is False
    assert verify_password_sync(pw, "scrypt$v=1$n=512,r=8,p=1$AAAA$BBBB") is False
    assert verify_password_sync(pw, "scrypt$v=1$n=32769,r=8,p=1$AAAA$BBBB") is False
    assert verify_password_sync(pw, "scrypt$v=1$n=32768,r=99,p=1$AAAA$BBBB") is False
    assert verify_password_sync("x" * (MAX_PASSWORD_LENGTH + 1), hash_password_sync(pw)) is False


def test_dummy_verification_always_returns_false() -> None:
    assert verify_dummy_password_sync("AnyCandidate-2026!") is False
    assert verify_dummy_password_sync("x" * (MAX_PASSWORD_LENGTH + 1)) is False


@pytest.mark.asyncio
async def test_async_hash_and_dummy_verify() -> None:
    pw = "Async-V@ult-Pass-2026!"
    encoded = await hash_password(pw)
    assert await verify_password(pw, encoded) is True
    assert await verify_password("Other-V@ult-Pass-2026!", encoded) is False
    assert await verify_dummy_password(pw) is False


def test_nfkc_preserves_spaces_and_case_while_canonicalizing_unicode() -> None:
    # Full-width 'Ａ' (U+FF21) normalizes via NFKC to 'A'; leading/trailing spaces preserved.
    raw = "  \uff21bcdefgh123!  "
    normalized = normalize_password_nfkc(raw)
    assert normalized == "  Abcdefgh123!  "
    assert normalized.startswith("  ")
    assert normalized.endswith("  ")

    encoded = hash_password_sync(raw)
    assert verify_password_sync("  Abcdefgh123!  ", encoded) is True
    assert verify_password_sync("Abcdefgh123!", encoded) is False


def test_password_policy_length_complexity_control_chars_and_similarity() -> None:
    # Valid 3-of-4 classes (upper + lower + digit) at exact min length 12
    assert validate_password_policy("Abcdefgh1234", username="alice") == "Abcdefgh1234"
    # Valid 3-of-4 classes (lower + digit + symbol)
    assert validate_password_policy("abcdefgh123!", username="alice") == "abcdefgh123!"

    # Too short (< 12)
    with pytest.raises(PasswordPolicyViolationError):
        validate_password_policy("Ab1!" + "a" * (MIN_PASSWORD_LENGTH - 5), username="alice")

    # Exceeds pre-NFKC 128 ceiling
    with pytest.raises(PasswordPolicyViolationError):
        validate_password_policy("Ab1!" + "a" * MAX_PASSWORD_LENGTH, username="alice")

    # Whitespace-only or control chars
    with pytest.raises(PasswordPolicyViolationError):
        validate_password_policy(" " * 16, username="alice")
    with pytest.raises(PasswordPolicyViolationError):
        validate_password_policy("Abcdefgh123!\n", username="alice")

    # Only 2 of 4 classes
    with pytest.raises(PasswordPolicyViolationError):
        validate_password_policy("abcdefghijkl1234", username="alice")

    # Username similarity (case-insensitive equality and substring >= 3 chars)
    with pytest.raises(PasswordPolicyViolationError):
        validate_password_policy("MyAlice2026!Pass", username="Alice")

    # Rotation distinctness
    with pytest.raises(PasswordPolicyViolationError):
        validate_password_policy(
            "V@ult-Rotate-2026!",
            username="alice",
            current_password="V@ult-Rotate-2026!",
        )


def test_login_bounds_allow_short_passwords_but_block_oversized_pre_kdf() -> None:
    assert validate_login_password_bounds("short") == "short"
    with pytest.raises(PasswordPolicyViolationError):
        validate_login_password_bounds("   ")
    with pytest.raises(PasswordPolicyViolationError):
        validate_login_password_bounds("a" * (MAX_PASSWORD_LENGTH + 1))


def test_rate_limiter_sliding_window_and_eviction_cap() -> None:
    now = 100.0

    def _clock() -> float:
        return now

    limiter = LoginRateLimiter(
        window_seconds=60,
        ip_max_requests=3,
        username_max_requests=2,
        max_keys=16,
        clock=_clock,
    )

    assert limiter.check_and_record("10.0.0.1", "Alice") == (True, 0)
    assert limiter.check_and_record("10.0.0.1", "alice") == (True, 0)
    allowed, retry_after = limiter.check_and_record("10.0.0.1", "ALICE")
    assert allowed is False
    assert retry_after >= 1

    # Different username from same IP hits IP limit on 3rd allowed attempt
    assert limiter.check_and_record("10.0.0.1", "bob") == (True, 0)
    allowed_ip, retry_ip = limiter.check_and_record("10.0.0.1", "charlie")
    assert allowed_ip is False
    assert retry_ip >= 1

    # Advance past window -> allowed again
    now += 61.0
    assert limiter.check_and_record("10.0.0.1", "alice") == (True, 0)

    # Eviction cap keeps memory bounded
    for idx in range(40):
        limiter.check_and_record(f"192.0.2.{idx}", f"user_{idx}")
    assert len(limiter._ip_buckets) <= 16  # noqa: SLF001
    assert len(limiter._user_buckets) <= 16  # noqa: SLF001


def test_redaction_scrubs_scrypt_hashes_and_opaque_session_tokens() -> None:
    encoded = hash_password_sync("V@ult-Redact-2026!")
    token = "avs_AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-"
    raw_log = f"hash={encoded} bearer=Bearer {token} direct={token}"
    scrubbed = redact_string(raw_log)
    assert encoded not in scrubbed
    assert token not in scrubbed
    assert "scrypt$" not in scrubbed
    assert "avs_" not in scrubbed
    assert REDACTED in scrubbed
