"""Isolated Dev/Test Local RS256 JWT Issuer (T020).

Strictly restricted to non-production environments (development / test). Any attempt to
instantiate or activate this issuer when APP_ENV=production raises SecurityConfigurationError
immediately (fail-closed; Constitution Principle IV).

Tokens issued by this class are genuine RS256-signed JWTs verified by the exact same
OidcJwtTokenVerifier pipeline used in production (zero auth-bypass code paths).
"""

from __future__ import annotations

import json
from collections.abc import Mapping
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import uuid4

import jwt
from cryptography.hazmat.primitives.asymmetric import rsa
from jwt.algorithms import RSAAlgorithm

from app.config import SecurityConfigurationError, Settings
from app.infrastructure.auth.oidc_verifier import OidcJwtTokenVerifier


class DevLocalJwtIssuer:
    """Ephemeral RS256 JWT issuer strictly blocked when APP_ENV=production."""

    def __init__(
        self,
        *,
        app_env: str,
        issuer: str,
        audience: str,
        kid: str | None = None,
    ) -> None:
        normalized_env = app_env.strip().lower()
        if normalized_env == "production":
            raise SecurityConfigurationError(
                "FATAL: DevLocalJwtIssuer cannot be instantiated when APP_ENV=production."
            )
        if not issuer.strip() or not audience.strip():
            raise ValueError("issuer and audience must be non-empty")

        self._app_env = normalized_env
        self._issuer = issuer.strip()
        self._audience = audience.strip()
        self._kid = kid or f"dev-rsa-{uuid4().hex[:12]}"
        self._private_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        self._public_key = self._private_key.public_key()

    @classmethod
    def from_settings(cls, settings: Settings) -> DevLocalJwtIssuer:
        """Instantiate DevLocalJwtIssuer only when explicitly enabled in non-production."""
        settings.validate_security_posture()
        if settings.app_env == "production" or not settings.dev_jwt_issuer_enabled:
            raise SecurityConfigurationError(
                "DevLocalJwtIssuer is disabled or forbidden in the current APP_ENV."
            )
        return cls(
            app_env=settings.app_env,
            issuer=settings.oidc_issuer or "http://dev-local-issuer.internal",
            audience=settings.oidc_audience or "archive-documents",
        )

    @property
    def issuer(self) -> str:
        return self._issuer

    @property
    def audience(self) -> str:
        return self._audience

    @property
    def kid(self) -> str:
        return self._kid

    def jwks_document(self) -> dict[str, Any]:
        """Return a standard RFC 7517 JWKS dictionary containing the public RSA key."""
        jwk_dict: dict[str, Any] = json.loads(RSAAlgorithm.to_jwk(self._public_key))
        jwk_dict["kid"] = self._kid
        jwk_dict["use"] = "sig"
        jwk_dict["alg"] = "RS256"
        return {"keys": [jwk_dict]}

    def build_verifier(self, *, leeway_seconds: int = 30) -> OidcJwtTokenVerifier:
        """Build an OidcJwtTokenVerifier validating against this issuer's public JWKS."""
        return OidcJwtTokenVerifier.from_static_jwks(
            issuer=self._issuer,
            audience=self._audience,
            jwks_document=self.jwks_document(),
            leeway_seconds=leeway_seconds,
        )

    def issue_token(
        self,
        *,
        subject: str,
        ttl_seconds: int = 3600,
        not_before_offset_seconds: int = 0,
        issuer_override: str | None = None,
        audience_override: str | None = None,
        extra_claims: Mapping[str, object] | None = None,
    ) -> str:
        """Issue a genuine RS256-signed JWT for local development or automated tests."""
        if not subject.strip():
            raise ValueError("JWT subject must be non-empty")
        now = datetime.now(tz=UTC)
        payload: dict[str, Any] = {
            "sub": subject.strip(),
            "iss": issuer_override if issuer_override is not None else self._issuer,
            "aud": audience_override if audience_override is not None else self._audience,
            "iat": int(now.timestamp()),
            "nbf": int((now + timedelta(seconds=not_before_offset_seconds)).timestamp()),
            "exp": int((now + timedelta(seconds=ttl_seconds)).timestamp()),
            "jti": str(uuid4()),
        }
        if extra_claims:
            for key, value in extra_claims.items():
                if key not in {"sub", "iss", "aud", "iat", "nbf", "exp"}:
                    payload[key] = value
        return jwt.encode(
            payload,
            self._private_key,
            algorithm="RS256",
            headers={"kid": self._kid},
        )
