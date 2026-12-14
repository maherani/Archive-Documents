"""Structured sensitive-data log redaction filter (T018).

Guarantees that Authorization headers, Cookie/Set-Cookie headers, JWT bearer tokens,
passwords, private keys, database DSN credentials, secret environment values, and raw
binary/multipart file payloads never appear in operational logs (FR-034, Principle IV).
"""

from __future__ import annotations

import logging
import re
from collections.abc import Iterable, Mapping
from typing import Any

REDACTED = "[REDACTED]"
REDACTED_BINARY = "[REDACTED_BINARY_PAYLOAD]"

SENSITIVE_KEY_SUBSTRINGS: tuple[str, ...] = (
    "authorization",
    "cookie",
    "password",
    "passwd",
    "secret",
    "token",
    "private_key",
    "api_key",
    "apikey",
    "credential",
    "database_url",
    "database_migration_url",
    "raw_body",
    "file_bytes",
    "multipart",
    "payload_bytes",
)

_JWT_RE = re.compile(r"\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b")
_BEARER_RE = re.compile(r"(?i)\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{6,}")
_HEADER_LINE_RE = re.compile(
    r"(?im)\b(Authorization|Cookie|Set-Cookie)\s*[:=]\s*[^\r\n;,\"'}]+"
)
_PG_DSN_PASS_RE = re.compile(
    r"(postgresql(?:\+[a-z0-9_]+)?://[^:/\s@]+:)([^@\s'\"`]+)(@)",
    re.IGNORECASE,
)
_PEM_PRIVATE_KEY_RE = re.compile(
    r"-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----"
)
_KV_SECRET_RE = re.compile(
    r"(?i)\b(password|passwd|secret|access_token|refresh_token|id_token|api_key)\s*[:=]\s*([^\s,;\"'}]+)"
)
_SCRYPT_HASH_RE = re.compile(r"scrypt\$v=\d+\$[^\s,;\"']+")
_OPAQUE_SESSION_RE = re.compile(r"\bavs_[A-Za-z0-9_-]{16,}\b")


def _is_sensitive_key(key: str) -> bool:
    lowered = key.strip().lower()
    return any(sub in lowered for sub in SENSITIVE_KEY_SUBSTRINGS)


def redact_string(value: str, *, extra_secrets: Iterable[str] = ()) -> str:
    """Scrub tokens, headers, DSN credentials, private keys, and known secrets from text."""
    result = _PEM_PRIVATE_KEY_RE.sub(REDACTED, value)
    result = _JWT_RE.sub(REDACTED, result)
    result = _BEARER_RE.sub(lambda m: f"{m.group(1)} {REDACTED}", result)
    result = _HEADER_LINE_RE.sub(lambda m: f"{m.group(1)}: {REDACTED}", result)
    result = _PG_DSN_PASS_RE.sub(lambda m: f"{m.group(1)}{REDACTED}{m.group(3)}", result)
    result = _KV_SECRET_RE.sub(lambda m: f"{m.group(1)}={REDACTED}", result)
    result = _SCRYPT_HASH_RE.sub(REDACTED, result)
    result = _OPAQUE_SESSION_RE.sub(REDACTED, result)

    for secret in extra_secrets:
        if secret and len(secret) >= 6 and secret in result:
            result = result.replace(secret, REDACTED)

    return result


def redact_value(value: Any, *, extra_secrets: tuple[str, ...] = ()) -> Any:
    """Recursively redact sensitive keys, secret strings, and raw binary payloads."""
    if isinstance(value, (bytes, bytearray, memoryview)):
        return REDACTED_BINARY
    if isinstance(value, str):
        return redact_string(value, extra_secrets=extra_secrets)
    if isinstance(value, Mapping):
        return redact_mapping(value, extra_secrets=extra_secrets)
    if isinstance(value, list):
        return [redact_value(item, extra_secrets=extra_secrets) for item in value]
    if isinstance(value, tuple):
        return tuple(redact_value(item, extra_secrets=extra_secrets) for item in value)
    return value


def redact_mapping(
    data: Mapping[str, Any],
    *,
    extra_secrets: Iterable[str] = (),
) -> dict[str, Any]:
    """Return a sanitized copy of a mapping with all sensitive keys and values scrubbed."""
    secrets_tuple = tuple(s for s in extra_secrets if s and len(s) >= 6)
    sanitized: dict[str, Any] = {}
    for raw_key, raw_val in data.items():
        key = str(raw_key)
        if _is_sensitive_key(key):
            sanitized[key] = REDACTED
        else:
            sanitized[key] = redact_value(raw_val, extra_secrets=secrets_tuple)
    return sanitized


class SensitiveDataRedactionFilter(logging.Filter):
    """Logging filter scrubbing sensitive tokens, secrets, headers, and binary payloads."""

    def __init__(self, extra_secrets: Iterable[str] = ()) -> None:
        super().__init__()
        self._extra_secrets: tuple[str, ...] = tuple(
            s for s in extra_secrets if s and len(s) >= 6
        )

    def add_secrets(self, secrets: Iterable[str]) -> None:
        """Register additional runtime secret strings to redact dynamically."""
        merged = set(self._extra_secrets)
        for item in secrets:
            if item and len(item) >= 6:
                merged.add(item)
        self._extra_secrets = tuple(sorted(merged, key=len, reverse=True))

    def filter(self, record: logging.LogRecord) -> bool:
        if record.args:
            if isinstance(record.args, Mapping):
                record.args = redact_mapping(record.args, extra_secrets=self._extra_secrets)
            elif isinstance(record.args, tuple):
                record.args = tuple(
                    redact_value(arg, extra_secrets=self._extra_secrets) for arg in record.args
                )
            else:
                record.args = redact_value(record.args, extra_secrets=self._extra_secrets)

        if isinstance(record.msg, (bytes, bytearray, memoryview)):
            record.msg = REDACTED_BINARY
        elif isinstance(record.msg, str):
            if record.args:
                try:
                    formatted = record.msg % record.args
                    record.msg = redact_string(formatted, extra_secrets=self._extra_secrets)
                    record.args = ()
                except (TypeError, ValueError):
                    record.msg = redact_string(record.msg, extra_secrets=self._extra_secrets)
            else:
                record.msg = redact_string(record.msg, extra_secrets=self._extra_secrets)
        elif isinstance(record.msg, Mapping):
            record.msg = redact_mapping(record.msg, extra_secrets=self._extra_secrets)

        # Scrub structured extras attached directly to LogRecord
        standard_attrs = {
            "name",
            "msg",
            "args",
            "levelname",
            "levelno",
            "pathname",
            "filename",
            "module",
            "exc_info",
            "exc_text",
            "stack_info",
            "lineno",
            "funcName",
            "created",
            "msecs",
            "relativeCreated",
            "thread",
            "threadName",
            "processName",
            "process",
            "taskName",
            "message",
            "asctime",
        }
        for key in list(record.__dict__.keys()):
            if key in standard_attrs:
                continue
            if _is_sensitive_key(key):
                record.__dict__[key] = REDACTED
            else:
                record.__dict__[key] = redact_value(
                    record.__dict__[key],
                    extra_secrets=self._extra_secrets,
                )

        return True


def install_redaction_filter(
    logger: logging.Logger | None = None,
    *,
    extra_secrets: Iterable[str] = (),
) -> SensitiveDataRedactionFilter:
    """Attach a SensitiveDataRedactionFilter to the target logger (default: root logger)."""
    target = logger or logging.getLogger()
    redactor = SensitiveDataRedactionFilter(extra_secrets=extra_secrets)
    target.addFilter(redactor)
    for handler in target.handlers:
        handler.addFilter(redactor)
    return redactor
