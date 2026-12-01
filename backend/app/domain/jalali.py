"""Strict ISO <-> Jalali (Solar Hijri) calendar conversion and validation utilities (T016).

- Accepts canonical ISO dates (YYYY-MM-DD) and Jalali dates (YYYY/MM/DD or YYYY-MM-DD).
- Rejects non-leap Esfand 30 dates (e.g., 1402/12/30) and inverted date ranges strictly.
- Converts canonical UTC timestamps and dates deterministically via `jdatetime`.
"""

from __future__ import annotations

import re
from datetime import UTC, date, datetime
from typing import Literal

import jdatetime  # type: ignore[import-untyped]

CalendarKind = Literal["gregorian", "jalali"]

_DIGIT_TRANSLATION = str.maketrans(
    {
        "۰": "0",
        "۱": "1",
        "۲": "2",
        "۳": "3",
        "۴": "4",
        "۵": "5",
        "۶": "6",
        "۷": "7",
        "۸": "8",
        "۹": "9",
        "٠": "0",
        "١": "1",
        "٢": "2",
        "٣": "3",
        "٤": "4",
        "٥": "5",
        "٦": "6",
        "٧": "7",
        "٨": "8",
        "٩": "9",
    }
)

_ISO_DATE_RE = re.compile(r"^(\d{4})-(\d{2})-(\d{2})$")
_JALALI_DATE_RE = re.compile(r"^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$")


class JalaliDateError(ValueError):
    """Raised when an ISO or Jalali date or date range fails strict validation."""


def normalize_digits(raw: str) -> str:
    """Convert Persian and Arabic-Indic numerals to ASCII digits."""
    return raw.translate(_DIGIT_TRANSLATION)


def parse_iso_date(raw: str) -> date:
    """Parse a strict canonical ISO-8601 date string (`YYYY-MM-DD`)."""
    cleaned = normalize_digits(raw).strip()
    match = _ISO_DATE_RE.match(cleaned)
    if not match:
        raise JalaliDateError(f"Invalid ISO date format (expected YYYY-MM-DD): {raw!r}")
    year, month, day = int(match.group(1)), int(match.group(2)), int(match.group(3))
    try:
        return date(year, month, day)
    except ValueError as exc:
        raise JalaliDateError(f"Invalid Gregorian calendar date: {raw!r}") from exc


def parse_jalali_date(raw: str) -> date:
    """Parse a strict Solar Hijri (Jalali) date (`YYYY/MM/DD` or `YYYY-MM-DD`) to Gregorian `date`.

    Strictly rejects invalid dates such as Esfand 30 in non-leap Jalali years (e.g., 1402/12/30),
    while accepting valid leap years (e.g., 1403/12/30).
    """
    cleaned = normalize_digits(raw).strip()
    match = _JALALI_DATE_RE.match(cleaned)
    if not match:
        raise JalaliDateError(
            f"Invalid Jalali date format (expected YYYY/MM/DD or YYYY-MM-DD): {raw!r}"
        )
    year, month, day = int(match.group(1)), int(match.group(2)), int(match.group(3))
    try:
        jalali_val = jdatetime.date(year, month, day)
    except ValueError as exc:
        raise JalaliDateError(f"Invalid Jalali calendar date: {raw!r}") from exc
    gregorian = jalali_val.togregorian()
    return date(int(gregorian.year), int(gregorian.month), int(gregorian.day))


def parse_document_date(raw: str, *, calendar: CalendarKind = "gregorian") -> date:
    """Parse a document date according to the requested calendar ('gregorian' or 'jalali')."""
    if calendar == "gregorian":
        return parse_iso_date(raw)
    if calendar == "jalali":
        return parse_jalali_date(raw)
    raise JalaliDateError(f"Unsupported calendar type: {calendar!r}")


def format_iso_date(value: date) -> str:
    """Return canonical ISO date string (`YYYY-MM-DD`)."""
    return value.isoformat()


def format_jalali_date(value: date) -> str:
    """Convert a Gregorian `date` to canonical Jalali display format (`YYYY/MM/DD`)."""
    jd = jdatetime.date.fromgregorian(date=value)
    return f"{jd.year:04d}/{jd.month:02d}/{jd.day:02d}"


def format_jalali_datetime_utc(value: datetime) -> str:
    """Convert a datetime to UTC and format in Jalali display form (`YYYY/MM/DD HH:MM:SS`)."""
    utc_dt = value.replace(tzinfo=UTC) if value.tzinfo is None else value.astimezone(UTC)
    jdt = jdatetime.datetime.fromgregorian(datetime=utc_dt)
    return (
        f"{jdt.year:04d}/{jdt.month:02d}/{jdt.day:02d} "
        f"{jdt.hour:02d}:{jdt.minute:02d}:{jdt.second:02d}"
    )


def parse_date_range(
    date_from: str | None,
    date_to: str | None,
    *,
    calendar: CalendarKind = "gregorian",
) -> tuple[date | None, date | None]:
    """Parse an optional inclusive date range and reject inverted bounds (`from > to`)."""
    parsed_from = (
        parse_document_date(date_from, calendar=calendar)
        if date_from is not None and date_from.strip() != ""
        else None
    )
    parsed_to = (
        parse_document_date(date_to, calendar=calendar)
        if date_to is not None and date_to.strip() != ""
        else None
    )
    if parsed_from is not None and parsed_to is not None and parsed_from > parsed_to:
        raise JalaliDateError("Date range is inverted: document_date_from exceeds document_date_to")
    return parsed_from, parsed_to
