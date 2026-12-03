"""Abstract TokenVerifier and IdentityProvider port interfaces (T017).

All access paths (UI API, programmatic API, background workers) authenticate strictly through
this boundary using signed OIDC/JWT tokens (Constitution Principle IV, FR-001).
"""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
from datetime import datetime
from typing import Protocol


class TokenVerificationError(Exception):
    """Raised when an authentication token is missing, malformed, expired, or untrusted."""

    def __init__(self, message: str, *, reason_code: str = "INVALID_TOKEN") -> None:
        super().__init__(message)
        self.reason_code = reason_code


@dataclass(frozen=True, slots=True)
class VerifiedTokenClaims:
    """Cryptographically verified OIDC/JWT identity claims extracted by TokenVerifier."""

    subject: str
    issuer: str
    audience: tuple[str, ...]
    expires_at: datetime
    issued_at: datetime | None
    raw_claims: Mapping[str, object]


class TokenVerifier(Protocol):
    """Verifies signed OIDC/JWT bearer tokens (signature, iss, aud, exp, nbf, sub)."""

    async def verify_token(self, token: str) -> VerifiedTokenClaims:
        """Validate `token` and return verified claims, or raise `TokenVerificationError`."""
        ...


class IdentityProvider(Protocol):
    """Centralized enterprise identity boundary abstraction."""

    async def authenticate_token(self, token: str) -> VerifiedTokenClaims:
        """Authenticate a bearer token via the configured verification strategy."""
        ...
