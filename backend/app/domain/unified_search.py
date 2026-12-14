"""Pure, zero-DB unified search query parser and date/classification matcher (Slice 6 — T003).

Implements the locked Slice 6 query grammar (`FR-003`–`FR-006`, `FR-008`, `Q1 = A`, `Q2`):
- Protective input limits: raw length <= 500 characters and <= 10 non-empty `+`-separated parts.
- `+` (`U+002B`) is the ONLY logical operator (`AND`); whitespace is never an operator.
- Outer whitespace and whitespace around `+` are ignored; empty parts are discarded.
- Consecutive internal whitespace runs within each part collapse to a single ASCII space via
  `normalize_fa()`, preserving Persian zero-width non-joiner (`U+200C`, نیم‌فاصله) intact (`Q1 = A`).
- SQL `LIKE`/`ILIKE` wildcards (`%`, `_`, `\\`) are escaped for literal substring matching.
- Classification levels resolve bilingually across Persian labels and canonical codes.
- Document dates use a 3-stage Zero-Migration Hybrid plan (strict `[0-9/-]` eligibility gate,
  B-tree-friendly Gregorian/Jalali range translation, and SQL substring fallback for rare
  non-anchored fragments) with Persian/Arabic-Indic/Latin digit equivalence.
"""

from __future__ import annotations

import calendar
import re
from dataclasses import dataclass
from datetime import date
from typing import Literal

import jdatetime  # type: ignore[import-untyped]

from app.domain.jalali import normalize_digits
from app.domain.models import ClassificationLevel
from app.domain.normalization import normalize_fa

MAX_UNIFIED_QUERY_LENGTH: int = 500
MAX_UNIFIED_QUERY_TERMS: int = 10

DateMatchMode = Literal["none", "range", "sql_substring"]

# Canonical bilingual search aliases for the 4 closed ClassificationLevel enum values (`Q2`).
CLASSIFICATION_SEARCH_TOKENS: dict[ClassificationLevel, tuple[str, str]] = {
    ClassificationLevel.PUBLIC: (normalize_fa("عادی"), "public"),
    ClassificationLevel.INTERNAL: (normalize_fa("داخلی"), "internal"),
    ClassificationLevel.CONFIDENTIAL: (normalize_fa("محرمانه"), "confidential"),
    ClassificationLevel.RESTRICTED: (normalize_fa("خیلی محرمانه"), "restricted"),
}

_DATE_PROBE_RE = re.compile(r"^[0-9/-]{1,10}$")
_FIVE_CONSECUTIVE_DIGITS_RE = re.compile(r"\d{5}")

# Anchored Gregorian date / prefix patterns (`YYYY-MM-DD`).
_GREG_FULL_RE = re.compile(r"^(\d{4})-(\d{2})-(\d{2})$")
_GREG_YEAR_MONTH_DAY_PREFIX_RE = re.compile(r"^(\d{4})-(\d{2})-(\d)$")
_GREG_YEAR_MONTH_RE = re.compile(r"^(\d{4})-(\d{2})-?$")
_GREG_YEAR_MONTH_PREFIX_RE = re.compile(r"^(\d{4})-(\d)$")
_GREG_YEAR_RE = re.compile(r"^(\d{4})-?$")

# Anchored Solar Hijri (Jalali) date / prefix patterns (`YYYY/MM/DD`).
_JALALI_FULL_RE = re.compile(r"^(\d{4})/(\d{2})/(\d{2})$")
_JALALI_YEAR_MONTH_DAY_PREFIX_RE = re.compile(r"^(\d{4})/(\d{2})/(\d)$")
_JALALI_YEAR_MONTH_RE = re.compile(r"^(\d{4})/(\d{2})/?$")
_JALALI_YEAR_MONTH_PREFIX_RE = re.compile(r"^(\d{4})/(\d)$")
_JALALI_YEAR_RE = re.compile(r"^(\d{4})/?$")


class UnifiedSearchQueryError(ValueError):
    """Raised when a unified search query exceeds protective length or term-count limits."""


@dataclass(frozen=True, slots=True)
class DateRangeBounds:
    """Inclusive Gregorian date range `[start, end]` for B-tree indexed date filtering."""

    start: date
    end: date


@dataclass(frozen=True, slots=True)
class DateMatchPlan:
    """Pre-computed PostgreSQL matching strategy for `documents.document_date`."""

    date_probe: str | None
    gregorian_mode: DateMatchMode
    gregorian_range: DateRangeBounds | None
    jalali_mode: DateMatchMode
    jalali_range: DateRangeBounds | None

    @property
    def is_active(self) -> bool:
        return self.gregorian_mode != "none" or self.jalali_mode != "none"


_EMPTY_DATE_PLAN = DateMatchPlan(
    date_probe=None,
    gregorian_mode="none",
    gregorian_range=None,
    jalali_mode="none",
    jalali_range=None,
)


@dataclass(frozen=True, slots=True)
class UnifiedSearchTerm:
    """One normalized, deduplicated `+`-separated search term ready for SQL compilation."""

    normalized: str
    like_pattern: str
    matched_classifications: tuple[str, ...]
    date_plan: DateMatchPlan


@dataclass(frozen=True, slots=True)
class ParsedUnifiedQuery:
    """Authoritative server-side representation of a parsed unified search input."""

    terms: tuple[UnifiedSearchTerm, ...]


def escape_like(value: str) -> str:
    """Escape SQL `LIKE`/`ILIKE` metacharacters (`\\`, `%`, `_`) for literal substring matching."""
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def match_classification_levels(normalized_term: str) -> tuple[str, ...]:
    """Return canonical `ClassificationLevel` values whose Persian label or code matches."""
    if not normalized_term:
        return ()
    return tuple(
        level.value
        for level, aliases in CLASSIFICATION_SEARCH_TOKENS.items()
        if any(normalized_term in alias for alias in aliases)
    )


def _day_prefix_bounds(day_prefix: int, last_day: int) -> tuple[int, int] | None:
    if day_prefix == 0:
        return (1, min(9, last_day))
    if day_prefix == 1:
        return (10, min(19, last_day))
    if day_prefix == 2:
        return (20, min(29, last_day))
    if day_prefix == 3 and last_day >= 30:
        return (30, last_day)
    return None


def _jalali_to_gregorian_safe(jy: int, jm: int, jd: int) -> date | None:
    try:
        greg = jdatetime.date(jy, jm, jd).togregorian()
        return date(int(greg.year), int(greg.month), int(greg.day))
    except (ValueError, OverflowError):
        return None


def _jalali_month_last_day(jy: int, jm: int) -> int | None:
    if jy < 1 or jm < 1 or jm > 12:
        return None
    if jm <= 6:
        return 31
    if jm <= 11:
        return 30
    try:
        return 30 if jdatetime.date(jy, 1, 1).isleap() else 29
    except (ValueError, OverflowError):
        return None


def _plan_gregorian(date_probe: str) -> tuple[DateMatchMode, DateRangeBounds | None]:
    if "/" in date_probe:
        return ("none", None)
    if "--" in date_probe or date_probe.count("-") > 2 or _FIVE_CONSECUTIVE_DIGITS_RE.search(
        date_probe
    ):
        return ("none", None)

    full_match = _GREG_FULL_RE.match(date_probe)
    if full_match:
        y, m, d = int(full_match.group(1)), int(full_match.group(2)), int(full_match.group(3))
        try:
            exact = date(y, m, d)
        except ValueError:
            return ("none", None)
        return ("range", DateRangeBounds(start=exact, end=exact))

    ymd_prefix = _GREG_YEAR_MONTH_DAY_PREFIX_RE.match(date_probe)
    if ymd_prefix:
        y, m, d_digit = (
            int(ymd_prefix.group(1)),
            int(ymd_prefix.group(2)),
            int(ymd_prefix.group(3)),
        )
        if not (1 <= y <= 9999 and 1 <= m <= 12):
            return ("none", None)
        last_day = calendar.monthrange(y, m)[1]
        bounds = _day_prefix_bounds(d_digit, last_day)
        if bounds is None:
            return ("none", None)
        return ("range", DateRangeBounds(start=date(y, m, bounds[0]), end=date(y, m, bounds[1])))

    ym_match = _GREG_YEAR_MONTH_RE.match(date_probe)
    if ym_match:
        y, m = int(ym_match.group(1)), int(ym_match.group(2))
        if not (1 <= y <= 9999 and 1 <= m <= 12):
            return ("none", None)
        last_day = calendar.monthrange(y, m)[1]
        return ("range", DateRangeBounds(start=date(y, m, 1), end=date(y, m, last_day)))

    ym_prefix = _GREG_YEAR_MONTH_PREFIX_RE.match(date_probe)
    if ym_prefix:
        y, m_digit = int(ym_prefix.group(1)), int(ym_prefix.group(2))
        if not (1 <= y <= 9999):
            return ("none", None)
        if m_digit == 0:
            return ("range", DateRangeBounds(start=date(y, 1, 1), end=date(y, 9, 30)))
        if m_digit == 1:
            return ("range", DateRangeBounds(start=date(y, 10, 1), end=date(y, 12, 31)))
        return ("none", None)

    y_match = _GREG_YEAR_RE.match(date_probe)
    if y_match:
        y = int(y_match.group(1))
        if not (1 <= y <= 9999):
            return ("none", None)
        return ("range", DateRangeBounds(start=date(y, 1, 1), end=date(y, 12, 31)))

    return ("sql_substring", None)


def _plan_jalali(date_probe: str) -> tuple[DateMatchMode, DateRangeBounds | None]:
    if "-" in date_probe:
        return ("none", None)
    if "//" in date_probe or date_probe.count("/") > 2 or _FIVE_CONSECUTIVE_DIGITS_RE.search(
        date_probe
    ):
        return ("none", None)

    full_match = _JALALI_FULL_RE.match(date_probe)
    if full_match:
        jy, jm, jd = int(full_match.group(1)), int(full_match.group(2)), int(full_match.group(3))
        exact = _jalali_to_gregorian_safe(jy, jm, jd)
        if exact is None:
            return ("none", None)
        return ("range", DateRangeBounds(start=exact, end=exact))

    ymd_prefix = _JALALI_YEAR_MONTH_DAY_PREFIX_RE.match(date_probe)
    if ymd_prefix:
        jy, jm, d_digit = (
            int(ymd_prefix.group(1)),
            int(ymd_prefix.group(2)),
            int(ymd_prefix.group(3)),
        )
        last_day = _jalali_month_last_day(jy, jm)
        if last_day is None:
            return ("none", None)
        bounds = _day_prefix_bounds(d_digit, last_day)
        if bounds is None:
            return ("none", None)
        start = _jalali_to_gregorian_safe(jy, jm, bounds[0])
        end = _jalali_to_gregorian_safe(jy, jm, bounds[1])
        if start is None or end is None:
            return ("none", None)
        return ("range", DateRangeBounds(start=start, end=end))

    ym_match = _JALALI_YEAR_MONTH_RE.match(date_probe)
    if ym_match:
        jy, jm = int(ym_match.group(1)), int(ym_match.group(2))
        last_day = _jalali_month_last_day(jy, jm)
        if last_day is None:
            return ("none", None)
        start = _jalali_to_gregorian_safe(jy, jm, 1)
        end = _jalali_to_gregorian_safe(jy, jm, last_day)
        if start is None or end is None:
            return ("none", None)
        return ("range", DateRangeBounds(start=start, end=end))

    ym_prefix = _JALALI_YEAR_MONTH_PREFIX_RE.match(date_probe)
    if ym_prefix:
        jy, m_digit = int(ym_prefix.group(1)), int(ym_prefix.group(2))
        if m_digit == 0:
            start = _jalali_to_gregorian_safe(jy, 1, 1)
            end = _jalali_to_gregorian_safe(jy, 9, 30)
        elif m_digit == 1:
            last_esfand = _jalali_month_last_day(jy, 12)
            if last_esfand is None:
                return ("none", None)
            start = _jalali_to_gregorian_safe(jy, 10, 1)
            end = _jalali_to_gregorian_safe(jy, 12, last_esfand)
        else:
            return ("none", None)
        if start is None or end is None:
            return ("none", None)
        return ("range", DateRangeBounds(start=start, end=end))

    y_match = _JALALI_YEAR_RE.match(date_probe)
    if y_match:
        jy = int(y_match.group(1))
        last_esfand = _jalali_month_last_day(jy, 12)
        if last_esfand is None:
            return ("none", None)
        start = _jalali_to_gregorian_safe(jy, 1, 1)
        end = _jalali_to_gregorian_safe(jy, 12, last_esfand)
        if start is None or end is None:
            return ("none", None)
        return ("range", DateRangeBounds(start=start, end=end))

    return ("sql_substring", None)


def build_date_match_plan(normalized_term: str) -> DateMatchPlan:
    """Compute the 3-stage Zero-Migration Hybrid `DateMatchPlan` for a normalized term."""
    date_probe = normalize_digits(normalized_term)
    if not date_probe or len(date_probe) > 10 or not _DATE_PROBE_RE.match(date_probe):
        return _EMPTY_DATE_PLAN
    if "/" in date_probe and "-" in date_probe:
        return _EMPTY_DATE_PLAN

    greg_mode, greg_range = _plan_gregorian(date_probe)
    jalali_mode, jalali_range = _plan_jalali(date_probe)
    if greg_mode == "none" and jalali_mode == "none":
        return _EMPTY_DATE_PLAN

    return DateMatchPlan(
        date_probe=date_probe,
        gregorian_mode=greg_mode,
        gregorian_range=greg_range,
        jalali_mode=jalali_mode,
        jalali_range=jalali_range,
    )


def parse_unified_search_query(raw_query: str | None) -> ParsedUnifiedQuery:
    """Parse and validate a unified top-bar search expression into normalized `AND` terms."""
    if raw_query is None:
        return ParsedUnifiedQuery(terms=())

    if len(raw_query) > MAX_UNIFIED_QUERY_LENGTH:
        raise UnifiedSearchQueryError(
            f"Unified search query must not exceed {MAX_UNIFIED_QUERY_LENGTH} characters."
        )

    non_empty_parts: list[str] = []
    for raw_part in raw_query.split("+"):
        normalized = normalize_fa(raw_part)
        if normalized:
            non_empty_parts.append(normalized)

    if len(non_empty_parts) > MAX_UNIFIED_QUERY_TERMS:
        raise UnifiedSearchQueryError(
            f"Unified search query must not exceed {MAX_UNIFIED_QUERY_TERMS} '+'-separated terms."
        )

    # Deduplicate after normalization while preserving first-seen order (`FR-005`).
    unique_terms = list(dict.fromkeys(non_empty_parts))
    compiled_terms = tuple(
        UnifiedSearchTerm(
            normalized=term_text,
            like_pattern=f"%{escape_like(term_text)}%",
            matched_classifications=match_classification_levels(term_text),
            date_plan=build_date_match_plan(term_text),
        )
        for term_text in unique_terms
    )
    return ParsedUnifiedQuery(terms=compiled_terms)
