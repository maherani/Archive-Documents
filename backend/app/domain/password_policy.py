"""Pure zero-DB password normalization, DoS ceiling, and complexity policy (Slice 8, T004)."""

from __future__ import annotations

import re
import unicodedata

MIN_PASSWORD_LENGTH = 12
MAX_PASSWORD_LENGTH = 128

_SYMBOL_RE = re.compile(r"[^A-Za-z0-9\s]")


class PasswordPolicyViolationError(ValueError):
    """Raised when a password violates length, complexity, similarity, or distinctness rules."""

    def __init__(
        self,
        message: str,
        *,
        reason_code: str = "PASSWORD_POLICY_VIOLATION",
    ) -> None:
        super().__init__(message)
        self.message = message
        self.reason_code = reason_code


def normalize_password_nfkc(raw_password: str) -> str:
    """Normalize password with Unicode NFKC without trimming spaces or folding case."""
    return unicodedata.normalize("NFKC", raw_password)


def validate_login_password_bounds(raw_password: str) -> str:
    """Enforce non-blank and pre-KDF DoS ceiling on login without leaking policy rules."""
    if not isinstance(raw_password, str) or len(raw_password) > MAX_PASSWORD_LENGTH:
        raise PasswordPolicyViolationError(
            "Password exceeds maximum allowed length.",
            reason_code="VALIDATION_ERROR",
        )
    if not raw_password or raw_password.strip() == "":
        raise PasswordPolicyViolationError(
            "Password must not be empty or whitespace-only.",
            reason_code="VALIDATION_ERROR",
        )
    return normalize_password_nfkc(raw_password)


def validate_password_policy(
    raw_password: str,
    *,
    username: str,
    current_password: str | None = None,
) -> str:
    """Validate a new password against NFKC, length, control-char, 3-of-4, and similarity rules."""
    if not isinstance(raw_password, str) or len(raw_password) > MAX_PASSWORD_LENGTH:
        raise PasswordPolicyViolationError(
            f"Password must not exceed {MAX_PASSWORD_LENGTH} characters."
        )

    normalized = normalize_password_nfkc(raw_password)
    if not normalized or normalized.strip() == "":
        raise PasswordPolicyViolationError("Password must not be empty or whitespace-only.")

    if any(ord(ch) < 0x20 or ord(ch) == 0x7F for ch in normalized):
        raise PasswordPolicyViolationError("Password must not contain ASCII control characters.")

    if len(normalized) < MIN_PASSWORD_LENGTH or len(normalized) > MAX_PASSWORD_LENGTH:
        raise PasswordPolicyViolationError(
            f"Password length must be between {MIN_PASSWORD_LENGTH} and "
            f"{MAX_PASSWORD_LENGTH} characters."
        )

    classes = 0
    if any("A" <= ch <= "Z" for ch in normalized):
        classes += 1
    if any("a" <= ch <= "z" for ch in normalized):
        classes += 1
    if any("0" <= ch <= "9" for ch in normalized):
        classes += 1
    if _SYMBOL_RE.search(normalized) is not None:
        classes += 1
    if classes < 3:
        raise PasswordPolicyViolationError(
            "Password must contain characters from at least 3 of 4 classes "
            "(uppercase, lowercase, digits, symbols)."
        )

    canonical_user = unicodedata.normalize("NFKC", username).strip().casefold()
    folded_pw = normalized.casefold()
    if canonical_user and (
        folded_pw == canonical_user or (len(canonical_user) >= 3 and canonical_user in folded_pw)
    ):
        raise PasswordPolicyViolationError("Password must not match or contain the username.")

    if current_password is not None and normalized == normalize_password_nfkc(current_password):
        raise PasswordPolicyViolationError(
            "New password must differ from the current password."
        )

    return normalized
