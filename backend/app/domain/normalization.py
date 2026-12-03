"""Deterministic Persian/Arabic text normalization utilities (T015).

Implements the canonical normalization rules specified in data-model.md Section 2:
- Unicode NFC normalization
- Arabic Yeh (`ي`, U+064A) and Alef Maksura (`ى`, U+0649) -> Persian Yeh (`ی`, U+06CC)
- Arabic Kaf (`ك`, U+0643) -> Persian Kaf (`ک`, U+06A9)
- Leading/trailing whitespace trimming and internal whitespace collapse to a single space
- Lowercase normalization for Latin characters
"""

from __future__ import annotations

import re
import unicodedata
from collections.abc import Iterable

_PERSIAN_ARABIC_TRANSLATION = str.maketrans(
    {
        "\u064a": "\u06cc",  # Arabic Yeh (ي) -> Persian Yeh (ی)
        "\u0649": "\u06cc",  # Alef Maksura (ى) -> Persian Yeh (ی)
        "\u0643": "\u06a9",  # Arabic Kaf (ك) -> Persian Kaf (ک)
    }
)

_WHITESPACE_RUN_RE = re.compile(r"\s+")


def normalize_fa(text: str) -> str:
    """Return the canonical Persian/Arabic/Latin normalized form of `text`."""
    nfc_text = unicodedata.normalize("NFC", text)
    mapped = nfc_text.translate(_PERSIAN_ARABIC_TRANSLATION)
    collapsed = _WHITESPACE_RUN_RE.sub(" ", mapped).strip()
    return collapsed.lower()


def normalize_optional_fa(text: str | None) -> str | None:
    """Normalize optional text, preserving `None` and collapsing blank-only values to `None`."""
    if text is None:
        return None
    normalized = normalize_fa(text)
    return normalized if normalized else None


def normalize_tag_list(tags: Iterable[str]) -> list[str]:
    """Normalize, drop blank entries, and deduplicate a tag list while preserving order."""
    seen: set[str] = set()
    result: list[str] = []
    for raw_tag in tags:
        normalized = normalize_fa(raw_tag)
        if normalized and normalized not in seen:
            seen.add(normalized)
            result.append(normalized)
    return result
