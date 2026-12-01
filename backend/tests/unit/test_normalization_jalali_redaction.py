"""Unit tests for Persian/Arabic normalization, Jalali dates, and log redaction (T026)."""

from __future__ import annotations

import logging
from datetime import UTC, date, datetime

import pytest
from app.application.audit_service import AuditSafeDetails
from app.domain.jalali import (
    JalaliDateError,
    format_iso_date,
    format_jalali_date,
    format_jalali_datetime_utc,
    parse_date_range,
    parse_document_date,
    parse_jalali_date,
)
from app.domain.normalization import normalize_fa, normalize_optional_fa, normalize_tag_list
from app.infrastructure.logging_redaction import (
    REDACTED,
    REDACTED_BINARY,
    SensitiveDataRedactionFilter,
    redact_mapping,
    redact_string,
)
from pydantic import ValidationError


class TestPersianArabicNormalization:
    def test_unifies_arabic_yeh_alef_maksura_and_kaf(self) -> None:
        arabic_variant = "  كـتاب\u064a   عرب\u0649   بخش   A-10  "
        persian_variant = "کـتابی عربی بخش a-10"
        assert normalize_fa(arabic_variant) == persian_variant
        assert normalize_fa("گزارش   مالي  كشور") == normalize_fa("گزارش مالی کشور")

    def test_collapses_tabs_newlines_and_spaces(self) -> None:
        assert normalize_fa("\t  اسناد \n\n  مالی   ۱۴۰۳ \r\n ") == "اسناد مالی ۱۴۰۳"

    def test_optional_normalizer_handles_none_and_blank(self) -> None:
        assert normalize_optional_fa(None) is None
        assert normalize_optional_fa("   \t\n  ") is None
        assert normalize_optional_fa("  كـد ") == "کـد"

    def test_normalize_tag_list_deduplicates_preserving_order(self) -> None:
        tags = ["  مالي ", "مالی", "كشور", "   ", "کشور", "HR", "hr"]
        assert normalize_tag_list(tags) == ["مالی", "کشور", "hr"]


class TestJalaliCalendarValidation:
    def test_accepts_leap_year_esfand_30_and_round_trips(self) -> None:
        # 1403 is a Solar Hijri leap year (1403/12/30 == 2025-03-20).
        gregorian = parse_jalali_date("1403/12/30")
        assert gregorian == date(2025, 3, 20)
        assert format_iso_date(gregorian) == "2025-03-20"
        assert format_jalali_date(gregorian) == "1403/12/30"

    def test_accepts_persian_numerals_and_hyphen_separator(self) -> None:
        assert parse_jalali_date("۱۴۰۳-۱۲-۳۰") == date(2025, 3, 20)

    @pytest.mark.parametrize(
        "invalid_date", ["1402/12/30", "1401/12/30", "1403/13/01", "1403/07/31"]
    )
    def test_rejects_non_leap_esfand_30_and_invalid_jalali_dates(self, invalid_date: str) -> None:
        with pytest.raises(JalaliDateError):
            parse_jalali_date(invalid_date)

    def test_rejects_inverted_date_ranges_for_both_calendars(self) -> None:
        with pytest.raises(JalaliDateError):
            parse_date_range("1403/06/10", "1403/06/09", calendar="jalali")

        with pytest.raises(JalaliDateError):
            parse_date_range("2026-05-10", "2026-05-01", calendar="gregorian")

    def test_accepts_valid_inclusive_date_ranges(self) -> None:
        d_from, d_to = parse_date_range("1403/01/01", "1403/12/30", calendar="jalali")
        assert d_from == date(2024, 3, 20)
        assert d_to == date(2025, 3, 20)

        same_from, same_to = parse_date_range("2026-01-15", "2026-01-15", calendar="gregorian")
        assert same_from == same_to == date(2026, 1, 15)

    def test_parse_document_date_and_utc_datetime_format(self) -> None:
        assert parse_document_date("2025-03-20", calendar="gregorian") == date(2025, 3, 20)
        assert parse_document_date("1403/12/30", calendar="jalali") == date(2025, 3, 20)
        formatted = format_jalali_datetime_utc(datetime(2025, 3, 20, 14, 30, 5, tzinfo=UTC))
        assert formatted == "1403/12/30 14:30:05"


class TestSensitiveDataLogRedaction:
    def test_redacts_jwt_headers_dsn_and_extra_secrets(self) -> None:
        fake_jwt = "eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJ1c2VyLTEyMyJ9.c2lnbmF0dXJlMTIzNDU2"
        raw = (
            f"Authorization: Bearer {fake_jwt}\n"
            "Cookie: session_id=supersecretcookie\n"
            "Set-Cookie: sid=anothersecret\n"
            "dsn=postgresql+asyncpg://archive_runtime:TopSecretPass99@postgres:5432/archive_documents\n"
            "env_val=MY_RUNTIME_SECRET_VALUE_42"
        )
        scrubbed = redact_string(raw, extra_secrets=("MY_RUNTIME_SECRET_VALUE_42",))
        assert fake_jwt not in scrubbed
        assert "supersecretcookie" not in scrubbed
        assert "anothersecret" not in scrubbed
        assert "TopSecretPass99" not in scrubbed
        assert "MY_RUNTIME_SECRET_VALUE_42" not in scrubbed
        assert REDACTED in scrubbed

    def test_redacts_mappings_and_binary_payloads(self) -> None:
        sanitized = redact_mapping(
            {
                "Authorization": "Bearer abcdefghijk",
                "cookie": "sid=xyz",
                "raw_body": b"%PDF-1.7 binary content",
                "nested": {"payload": b"\x00\x01\x02", "safe": "ok"},
            }
        )
        assert sanitized["Authorization"] == REDACTED
        assert sanitized["cookie"] == REDACTED
        assert sanitized["raw_body"] == REDACTED
        assert sanitized["nested"]["payload"] == REDACTED_BINARY
        assert sanitized["nested"]["safe"] == "ok"

    def test_logging_filter_scrubs_record_message_args_and_extras(self) -> None:
        fake_jwt = "eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJ1c2VyLTk5OSJ9.c2lnbmF0dXJlOTk5OTk5"
        log_filter = SensitiveDataRedactionFilter(extra_secrets=("SECRET_ENV_TOKEN_888",))
        record = logging.LogRecord(
            name="test.redaction",
            level=logging.INFO,
            pathname=__file__,
            lineno=1,
            msg="Header=%s token=%s env=%s",
            args=("Authorization: Bearer secret12345", fake_jwt, "SECRET_ENV_TOKEN_888"),
            exc_info=None,
        )
        record.authorization = f"Bearer {fake_jwt}"
        record.file_bytes = b"SENSITIVE_PDF_CONTENT"
        assert log_filter.filter(record) is True
        formatted = record.getMessage()
        assert fake_jwt not in formatted
        assert "secret12345" not in formatted
        assert "SECRET_ENV_TOKEN_888" not in formatted
        assert record.authorization == REDACTED
        assert record.file_bytes == REDACTED

    def test_audit_safe_details_rejects_disallowed_sensitive_keys(self) -> None:
        with pytest.raises(ValidationError):
            AuditSafeDetails.model_validate({"token": "secret-jwt"})

        with pytest.raises(ValidationError):
            AuditSafeDetails.model_validate({"file_bytes": "raw-content"})

        safe = AuditSafeDetails(
            detail_note="Authorization: Bearer eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxIn0.c2lnbmF0dXJlMTI"
        )
        assert "eyJhbGciOiJSUzI1NiJ9" not in (safe.detail_note or "")
