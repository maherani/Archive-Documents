"""Real-payload MIME content inspection via libmagic + OOXML/ODF manifest verification (T048).

Enforces FR-019 (clarified Q5) and Constitution Principle IV:
- Inspects actual payload bytes via `libmagic` (`python-magic`), NEVER trusting filename
  extensions or client-supplied `Content-Type` headers.
- Inspects ZIP-container Office documents (OOXML / ODF) via internal manifest entries,
  strictly rejecting arbitrary `.zip` archives.
- Explicitly blocks executables, scripts, shell shebangs, HTML, and SVG active content.
- Checks the resolved real MIME type strictly against runtime-configured `ALLOWED_CONTENT_TYPES`.
"""

from __future__ import annotations

import asyncio
import re
import zipfile
from collections.abc import Iterable
from pathlib import Path

import magic

_ALWAYS_BLOCKED_MIMES: frozenset[str] = frozenset(
    {
        "application/x-executable",
        "application/x-dosexec",
        "application/x-elf",
        "application/x-mach-binary",
        "application/x-sharedlib",
        "application/x-pie-executable",
        "application/vnd.microsoft.portable-executable",
        "application/x-msi",
        "application/x-sh",
        "application/x-shellscript",
        "application/x-csh",
        "application/x-httpd-php",
        "application/javascript",
        "application/xhtml+xml",
        "text/html",
        "text/javascript",
        "text/x-shellscript",
        "text/x-python",
        "text/x-script.python",
        "text/x-php",
        "text/x-perl",
        "image/svg+xml",
    }
)

_ZIP_CONTAINER_MIMES: frozenset[str] = frozenset(
    {
        "application/zip",
        "application/octet-stream",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        "application/vnd.oasis.opendocument.text",
        "application/vnd.oasis.opendocument.spreadsheet",
        "application/vnd.oasis.opendocument.presentation",
    }
)

_ODF_MIMES: frozenset[str] = frozenset(
    {
        "application/vnd.oasis.opendocument.text",
        "application/vnd.oasis.opendocument.spreadsheet",
        "application/vnd.oasis.opendocument.presentation",
    }
)

_ACTIVE_TEXT_SNIFF_RE = re.compile(
    rb"(?i)(^\s*#!|\A\s*<\s*!doctype\s+html|\A\s*<\s*html\b|<\s*svg\b|<\s*script\b|<\?php\b)"
)


class DisallowedContentTypeError(ValueError):
    """Raised when real payload inspection rejects a file format (maps to HTTP 415)."""

    def __init__(self, message: str, *, detected_mime: str | None = None) -> None:
        super().__init__(message)
        self.detected_mime = detected_mime


def _inspect_zip_office_manifest(file_path: Path) -> str | None:
    """Identify verified OOXML or ODF document MIME types from internal ZIP manifest entries."""
    try:
        with zipfile.ZipFile(file_path, "r") as zf:
            names = set(zf.namelist())
            # 1. OOXML verification
            if "[Content_Types].xml" in names:
                if "word/document.xml" in names:
                    return (
                        "application/vnd.openxmlformats-officedocument."
                        "wordprocessingml.document"
                    )
                if "xl/workbook.xml" in names:
                    return (
                        "application/vnd.openxmlformats-officedocument."
                        "spreadsheetml.sheet"
                    )
                if "ppt/presentation.xml" in names:
                    return (
                        "application/vnd.openxmlformats-officedocument."
                        "presentationml.presentation"
                    )

            # 2. ODF verification
            if "mimetype" in names and "content.xml" in names:
                raw_mime = zf.read("mimetype").decode("ascii", errors="ignore").strip().lower()
                if raw_mime in _ODF_MIMES:
                    return raw_mime
    except (zipfile.BadZipFile, OSError):
        return None
    return None


class ContentInspector:
    """Inspects staged archival payloads via libmagic against runtime ALLOWED_CONTENT_TYPES."""

    def __init__(self, allowed_content_types: Iterable[str]) -> None:
        cleaned = frozenset(item.strip().lower() for item in allowed_content_types if item.strip())
        if not cleaned:
            raise ValueError("allowed_content_types must contain at least one MIME type")
        self._allowed = cleaned

    @property
    def allowed_content_types(self) -> frozenset[str]:
        return self._allowed

    def inspect_file_sync(self, file_path: Path) -> str:
        """Inspect actual file bytes and return verified canonical MIME type or raise 415 error."""
        if not file_path.is_file():
            raise DisallowedContentTypeError("Staged payload file is missing or unreadable.")

        with file_path.open("rb") as handle:
            head = handle.read(8192)

        if not head:
            raise DisallowedContentTypeError("Uploaded payload is empty.")

        detected_raw = str(magic.from_file(str(file_path), mime=True)).strip().lower()

        # Defense-in-depth: block active content / scripts / SVG even if misclassified as text/xml.
        if detected_raw in _ALWAYS_BLOCKED_MIMES:
            raise DisallowedContentTypeError(
                f"Disallowed file content type detected: {detected_raw}",
                detected_mime=detected_raw,
            )

        if detected_raw in {"text/plain", "text/xml", "application/xml"}:
            if _ACTIVE_TEXT_SNIFF_RE.search(head):
                raise DisallowedContentTypeError(
                    "Active script, HTML, or SVG content is strictly prohibited.",
                    detected_mime=detected_raw,
                )

        # Verify ZIP-based Office formats (OOXML/ODF) via internal manifests; block arbitrary ZIPs.
        resolved_mime = detected_raw
        if head.startswith(b"PK\x03\x04") or detected_raw in _ZIP_CONTAINER_MIMES:
            if head.startswith(b"PK\x03\x04") or detected_raw == "application/zip":
                verified_office = _inspect_zip_office_manifest(file_path)
                if verified_office is None:
                    raise DisallowedContentTypeError(
                        "Arbitrary ZIP archives and unrecognized container formats are prohibited.",
                        detected_mime=detected_raw,
                    )
                resolved_mime = verified_office

        if resolved_mime in _ALWAYS_BLOCKED_MIMES or resolved_mime not in self._allowed:
            raise DisallowedContentTypeError(
                f"Detected content type '{resolved_mime}' is not permitted by upload policy.",
                detected_mime=resolved_mime,
            )

        return resolved_mime

    async def inspect_file(self, file_path: Path) -> str:
        """Async wrapper executing libmagic + manifest inspection off the event loop."""
        return await asyncio.to_thread(self.inspect_file_sync, file_path)
