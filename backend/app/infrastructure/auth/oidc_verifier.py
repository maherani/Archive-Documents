"""OIDC/JWT cryptographic token verifier (T020).

Verifies signed RS256/ES256 JWTs against enterprise JWKS (`OIDC_JWKS_URI`) or static JWKS
(used in non-production with DevLocalJwtIssuer through the exact same verification pipeline).
Zero authentication bypass flags exist anywhere in this module.
"""

from __future__ import annotations

import asyncio
from collections.abc import Mapping
from datetime import UTC, datetime
from typing import Any

import jwt
from jwt import PyJWK, PyJWKClient, PyJWKSet

from app.domain.ports.identity import TokenVerificationError, VerifiedTokenClaims

ALLOWED_JWT_ALGORITHMS: tuple[str, ...] = ("RS256", "ES256")


class OidcJwtTokenVerifier:
    """Production-grade OIDC/JWT verifier implementing TokenVerifier and IdentityProvider."""

    def __init__(
        self,
        *,
        issuer: str,
        audience: str,
        jwks_uri: str | None = None,
        static_jwks: Mapping[str, Any] | None = None,
        leeway_seconds: int = 30,
    ) -> None:
        cleaned_issuer = issuer.strip()
        cleaned_audience = audience.strip()
        if not cleaned_issuer or not cleaned_audience:
            raise ValueError("issuer and audience must both be non-empty")
        if bool(jwks_uri and jwks_uri.strip()) == (static_jwks is not None):
            raise ValueError("Provide exactly one of jwks_uri or static_jwks")

        self._issuer = cleaned_issuer
        self._audience = cleaned_audience
        self._leeway_seconds = leeway_seconds
        self._jwk_client: PyJWKClient | None = (
            PyJWKClient(jwks_uri.strip(), cache_keys=True) if jwks_uri else None
        )
        self._static_jwk_set: PyJWKSet | None = (
            PyJWKSet.from_dict(dict(static_jwks)) if static_jwks is not None else None
        )

    @classmethod
    def from_jwks_uri(
        cls,
        *,
        issuer: str,
        audience: str,
        jwks_uri: str,
        leeway_seconds: int = 30,
    ) -> OidcJwtTokenVerifier:
        """Construct a verifier backed by a remote enterprise OIDC JWKS endpoint."""
        return cls(
            issuer=issuer,
            audience=audience,
            jwks_uri=jwks_uri,
            leeway_seconds=leeway_seconds,
        )

    @classmethod
    def from_static_jwks(
        cls,
        *,
        issuer: str,
        audience: str,
        jwks_document: Mapping[str, Any],
        leeway_seconds: int = 30,
    ) -> OidcJwtTokenVerifier:
        """Construct a verifier backed by an in-memory JWKS document (e.g. dev/test RSA keys)."""
        return cls(
            issuer=issuer,
            audience=audience,
            static_jwks=jwks_document,
            leeway_seconds=leeway_seconds,
        )

    def _resolve_signing_key_sync(self, token: str) -> PyJWK:
        try:
            header = jwt.get_unverified_header(token)
        except jwt.InvalidTokenError as exc:
            raise TokenVerificationError(
                "Malformed JWT header", reason_code="INVALID_TOKEN"
            ) from exc

        alg = header.get("alg")
        if alg not in ALLOWED_JWT_ALGORITHMS:
            raise TokenVerificationError(
                "Disallowed JWT signing algorithm",
                reason_code="UNSUPPORTED_ALGORITHM",
            )

        if self._jwk_client is not None:
            try:
                return self._jwk_client.get_signing_key_from_jwt(token)
            except Exception as exc:
                raise TokenVerificationError(
                    "Unable to resolve signing key from JWKS",
                    reason_code="UNKNOWN_SIGNING_KEY",
                ) from exc

        if self._static_jwk_set is None:
            raise TokenVerificationError(
                "Static JWKS key set is not configured",
                reason_code="UNKNOWN_SIGNING_KEY",
            )
        kid = header.get("kid")
        if isinstance(kid, str) and kid:
            for key in self._static_jwk_set.keys:
                if key.key_id == kid:
                    return key
            raise TokenVerificationError(
                "JWT key ID not found in JWKS",
                reason_code="UNKNOWN_SIGNING_KEY",
            )

        if len(self._static_jwk_set.keys) == 1:
            return self._static_jwk_set.keys[0]

        raise TokenVerificationError(
            "Missing JWT kid header with multiple JWKS keys",
            reason_code="UNKNOWN_SIGNING_KEY",
        )

    def _decode_sync(self, token: str) -> VerifiedTokenClaims:
        cleaned = token.strip()
        if not cleaned:
            raise TokenVerificationError("Missing bearer token", reason_code="MISSING_TOKEN")

        signing_key = self._resolve_signing_key_sync(cleaned)

        try:
            decoded: dict[str, Any] = jwt.decode(
                cleaned,
                signing_key.key,
                algorithms=list(ALLOWED_JWT_ALGORITHMS),
                issuer=self._issuer,
                audience=self._audience,
                leeway=self._leeway_seconds,
                options={
                    "require": ["exp", "sub", "iss", "aud"],
                    "verify_signature": True,
                    "verify_exp": True,
                    "verify_nbf": True,
                    "verify_iss": True,
                    "verify_aud": True,
                },
            )
        except jwt.ExpiredSignatureError as exc:
            raise TokenVerificationError("JWT has expired", reason_code="EXPIRED_TOKEN") from exc
        except jwt.ImmatureSignatureError as exc:
            raise TokenVerificationError(
                "JWT is not yet valid (nbf)", reason_code="TOKEN_NOT_YET_VALID"
            ) from exc
        except jwt.InvalidIssuerError as exc:
            raise TokenVerificationError(
                "Invalid JWT issuer", reason_code="INVALID_ISSUER"
            ) from exc
        except jwt.InvalidAudienceError as exc:
            raise TokenVerificationError(
                "Invalid JWT audience", reason_code="INVALID_AUDIENCE"
            ) from exc
        except jwt.InvalidSignatureError as exc:
            raise TokenVerificationError(
                "Invalid JWT signature", reason_code="INVALID_SIGNATURE"
            ) from exc
        except jwt.InvalidTokenError as exc:
            raise TokenVerificationError("Invalid JWT token", reason_code="INVALID_TOKEN") from exc

        subject = decoded.get("sub")
        if not isinstance(subject, str) or not subject.strip():
            raise TokenVerificationError("Missing JWT subject claim", reason_code="MISSING_SUBJECT")

        raw_aud = decoded.get("aud")
        audience_tuple: tuple[str, ...]
        if isinstance(raw_aud, str):
            audience_tuple = (raw_aud,)
        elif isinstance(raw_aud, list):
            audience_tuple = tuple(str(item) for item in raw_aud)
        else:
            audience_tuple = ()

        exp_raw = decoded["exp"]
        iat_raw = decoded.get("iat")
        expires_at = datetime.fromtimestamp(float(exp_raw), tz=UTC)
        issued_at = datetime.fromtimestamp(float(iat_raw), tz=UTC) if iat_raw is not None else None

        return VerifiedTokenClaims(
            subject=subject.strip(),
            issuer=str(decoded["iss"]),
            audience=audience_tuple,
            expires_at=expires_at,
            issued_at=issued_at,
            raw_claims=decoded,
        )

    async def verify_token(self, token: str) -> VerifiedTokenClaims:
        """Validate signed JWT and return verified claims."""
        return await asyncio.to_thread(self._decode_sync, token)

    async def authenticate_token(self, token: str) -> VerifiedTokenClaims:
        """IdentityProvider interface adapter delegating to `verify_token`."""
        return await self.verify_token(token)
