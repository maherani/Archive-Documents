"""Pure unit tests for Slice 6 unified search query parser & date/classification planner (T008).

Verifies zero-DB domain invariants (`FR-003`–`FR-006`, `FR-008`, `Q1 = A`, `Q2`, `SC-003`):
- `+` as sole logical AND operator; empty part discard; whitespace trimming around edges and `+`.
- `Q1 = A`: consecutive internal whitespace runs collapse to one ASCII space while Persian
  zero-width non-joiner (`U+200C`, نیم‌فاصله) remains a distinct character.
- SQL LIKE wildcard escaping (`%`, `_`, `\\`).
- Protective limits: >500 raw characters and >10 non-empty parts raise `UnifiedSearchQueryError`.
- Bilingual classification substring matching (`عادی`/`PUBLIC`, `داخلی`/`INTERNAL`,
  `محرمانه`/`CONFIDENTIAL`, `خیلی محرمانه`/`RESTRICTED`).
- 3-stage Zero-Migration Hybrid `DateMatchPlan` across Jalali & Gregorian calendars, leap years,
  Persian/Arabic-Indic/Latin digits, invalid free-text dates, anchored ranges, and non-anchored
  substrings.
"""

from __future__ import annotations

from datetime import date

import pytest
from app.domain.unified_search import (
    MAX_UNIFIED_QUERY_LENGTH,
    MAX_UNIFIED_QUERY_TERMS,
    DateRangeBounds,
    UnifiedSearchQueryError,
    build_date_match_plan,
    escape_like,
    match_classification_levels,
    parse_unified_search_query,
)


class TestUnifiedSearchGrammarAndNormalization:
    @pytest.mark.parametrize(
        "raw_input",
        [None, "", "   ", "\t\n  ", "+", "+++", "  +   +  +  "],
    )
    def test_empty_whitespace_or_plus_only_produces_zero_terms(
        self, raw_input: str | None
    ) -> None:
        parsed = parse_unified_search_query(raw_input)
        assert parsed.terms == ()

    def test_plus_is_sole_and_operator_with_full_trimming_and_empty_discard(self) -> None:
        q_spaces = parse_unified_search_query("بانک        +      مسکن")
        assert [t.normalized for t in q_spaces.terms] == ["بانک", "مسکن"]

        q_phrase_and = parse_unified_search_query("بانک    مسکن       +        گزارش")
        assert [t.normalized for t in q_phrase_and.terms] == ["بانک مسکن", "گزارش"]

        assert [t.normalized for t in parse_unified_search_query("بانک مسکن").terms] == [
            "بانک مسکن"
        ]
        assert [t.normalized for t in parse_unified_search_query("+بانک").terms] == ["بانک"]
        assert [t.normalized for t in parse_unified_search_query("بانک+").terms] == ["بانک"]
        assert [t.normalized for t in parse_unified_search_query("بانک ++ مسکن").terms] == [
            "بانک",
            "مسکن",
        ]
        assert [t.normalized for t in parse_unified_search_query("+ + بانک + + مسکن +").terms] == [
            "بانک",
            "مسکن",
        ]

    def test_non_plus_symbols_and_keywords_are_never_operators(self) -> None:
        for expr in ("بانک & مسکن", "بانک OR مسکن", "بانک و مسکن", "a, b; c"):
            parsed = parse_unified_search_query(expr)
            assert len(parsed.terms) == 1

    def test_q1a_collapses_internal_whitespace_while_preserving_zwnj(self) -> None:
        with_zwnj = parse_unified_search_query("می\u200cشود").terms[0].normalized
        with_space = parse_unified_search_query("می شود").terms[0].normalized
        joined = parse_unified_search_query("میشود").terms[0].normalized

        assert with_zwnj == "می\u200cشود"
        assert with_zwnj != with_space
        assert with_zwnj != joined
        assert (
            parse_unified_search_query("  صورت\u200cجلسه    مالی  ").terms[0].normalized
            == "صورت\u200cجلسه مالی"
        )

    def test_normalizes_arabic_persian_variants_latin_case_and_deduplicates(self) -> None:
        parsed = parse_unified_search_query("  مالي  +  مالی  +  كشور  +  DOC-A  +  doc-a ")
        assert [t.normalized for t in parsed.terms] == ["مالی", "کشور", "doc-a"]

    def test_escapes_sql_like_wildcards_literally(self) -> None:
        assert escape_like("100%_test\\a") == "100\\%\\_test\\\\a"
        parsed = parse_unified_search_query("100%_test\\a")
        assert parsed.terms[0].like_pattern == "%100\\%\\_test\\\\a%"

    def test_enforces_raw_length_and_term_count_protective_limits(self) -> None:
        # Exactly 500 characters succeeds; 501 characters raises.
        assert len(parse_unified_search_query("a" * MAX_UNIFIED_QUERY_LENGTH).terms) == 1
        with pytest.raises(UnifiedSearchQueryError, match="500"):
            parse_unified_search_query("a" * (MAX_UNIFIED_QUERY_LENGTH + 1))

        # Exactly 10 non-empty parts (even with extra empty '+' parts) succeeds.
        ten_terms = " + ".join(f"t{i}" for i in range(MAX_UNIFIED_QUERY_TERMS))
        assert len(parse_unified_search_query(f"+ + {ten_terms} ++").terms) == 10

        # 11 distinct non-empty parts raises.
        eleven_terms = " + ".join(f"t{i}" for i in range(MAX_UNIFIED_QUERY_TERMS + 1))
        with pytest.raises(UnifiedSearchQueryError, match="10"):
            parse_unified_search_query(eleven_terms)

        # 11 duplicate non-empty parts also raises before deduplication.
        eleven_dups = " + ".join(["بانک"] * (MAX_UNIFIED_QUERY_TERMS + 1))
        with pytest.raises(UnifiedSearchQueryError, match="10"):
            parse_unified_search_query(eleven_dups)


class TestBilingualClassificationResolution:
    def test_matches_persian_labels_arabic_variants_and_english_codes(self) -> None:
        fa_pub = parse_unified_search_query("عادی").terms[0].normalized
        ar_pub = parse_unified_search_query("عادي").terms[0].normalized
        assert match_classification_levels(fa_pub) == ("PUBLIC",)
        assert match_classification_levels(ar_pub) == ("PUBLIC",)
        assert match_classification_levels("pub") == ("PUBLIC",)
        assert match_classification_levels("داخ") == ("INTERNAL",)
        assert match_classification_levels("internal") == ("INTERNAL",)
        # Substring overlap: «محرمانه» matches both CONFIDENTIAL and RESTRICTED.
        assert match_classification_levels("محرمانه") == ("CONFIDENTIAL", "RESTRICTED")
        assert match_classification_levels("خیلی محرمانه") == ("RESTRICTED",)
        assert match_classification_levels(
            parse_unified_search_query("خيلي    محرمانه").terms[0].normalized
        ) == ("RESTRICTED",)
        assert match_classification_levels("conf") == ("CONFIDENTIAL",)
        assert match_classification_levels("بانک") == ()


class TestHybridDateMatchPlan:
    @pytest.mark.parametrize(
        "non_date_term",
        [
            "بانک",
            "doc-99",
            "1403/06-15",  # mixed separators
            "12345678901",  # >10 chars
            "12345",  # 5 consecutive digits
            "1403//06",
            "2025--03",
            "1402/12/30",  # invalid non-leap Esfand 30 -> omitted without raising!
            "1403/13/01",  # invalid month
            "1403/6",  # unpadded month cannot appear in canonical YYYY/MM/DD
            "1403/06/4",  # day cannot start with 4
            "1402/12/3",  # non-leap Esfand has max 29 days
            "2025-02-29",  # invalid Gregorian non-leap date
            "2025-13",
        ],
    )
    def test_ineligible_or_impossible_dates_produce_inactive_plan_without_errors(
        self, non_date_term: str
    ) -> None:
        plan = build_date_match_plan(non_date_term)
        assert plan.is_active is False
        assert plan.date_probe is None
        assert plan.gregorian_mode == "none"
        assert plan.jalali_mode == "none"

    @pytest.mark.parametrize("raw_term", ["1403", "۱۴۰۳", "١٤٠٣"])
    def test_pure_four_digit_year_plans_indexed_jalali_and_gregorian_ranges(
        self, raw_term: str
    ) -> None:
        plan = build_date_match_plan(raw_term)
        assert plan.date_probe == "1403"
        assert plan.jalali_mode == "range"
        assert plan.jalali_range == DateRangeBounds(start=date(2024, 3, 20), end=date(2025, 3, 20))
        assert plan.gregorian_mode == "range"
        assert plan.gregorian_range == DateRangeBounds(
            start=date(1403, 1, 1), end=date(1403, 12, 31)
        )

    @pytest.mark.parametrize("raw_term", ["1403/06", "۱۴۰۳/۰۶", "١٤٠٣/٠٦", "1403/06/"])
    def test_jalali_year_month_plans_indexed_range_only(self, raw_term: str) -> None:
        plan = build_date_match_plan(raw_term)
        assert plan.gregorian_mode == "none"
        assert plan.jalali_mode == "range"
        assert plan.jalali_range == DateRangeBounds(start=date(2024, 8, 22), end=date(2024, 9, 21))

    def test_jalali_exact_leap_and_partial_prefixes(self) -> None:
        leap_exact = build_date_match_plan("۱۴۰۳/۱۲/۳۰")
        assert leap_exact.jalali_mode == "range"
        assert leap_exact.jalali_range == DateRangeBounds(
            start=date(2025, 3, 20), end=date(2025, 3, 20)
        )
        assert leap_exact.gregorian_mode == "none"

        leap_day3 = build_date_match_plan("1403/12/3")
        assert leap_day3.jalali_mode == "range"
        assert leap_day3.jalali_range == DateRangeBounds(
            start=date(2025, 3, 20), end=date(2025, 3, 20)
        )

        m_zero = build_date_match_plan("1403/0")
        assert m_zero.jalali_mode == "range"
        assert m_zero.jalali_range == DateRangeBounds(
            start=date(2024, 3, 20), end=date(2024, 12, 20)
        )

        d_one = build_date_match_plan("1403/06/1")
        assert d_one.jalali_mode == "range"
        assert d_one.jalali_range == DateRangeBounds(start=date(2024, 8, 31), end=date(2024, 9, 9))

    def test_gregorian_exact_and_prefix_ranges(self) -> None:
        exact = build_date_match_plan("2025-03-20")
        assert exact.gregorian_mode == "range"
        assert exact.gregorian_range == DateRangeBounds(
            start=date(2025, 3, 20), end=date(2025, 3, 20)
        )
        assert exact.jalali_mode == "none"

        leap_feb = build_date_match_plan("2024-02")
        assert leap_feb.gregorian_mode == "range"
        assert leap_feb.gregorian_range == DateRangeBounds(
            start=date(2024, 2, 1), end=date(2024, 2, 29)
        )

        day_prefix = build_date_match_plan("2025-03-2")
        assert day_prefix.gregorian_mode == "range"
        assert day_prefix.gregorian_range == DateRangeBounds(
            start=date(2025, 3, 20), end=date(2025, 3, 29)
        )

    def test_non_anchored_fragments_use_sql_substring_fallback(self) -> None:
        for jalali_frag in ("06/15", "/06/", "12/30", "403/06", "۰۶/۱۵"):
            plan = build_date_match_plan(jalali_frag)
            assert plan.jalali_mode == "sql_substring"
            assert plan.gregorian_mode == "none"

        for greg_frag in ("03-20", "-03-"):
            plan = build_date_match_plan(greg_frag)
            assert plan.gregorian_mode == "sql_substring"
            assert plan.jalali_mode == "none"

        short_digits = build_date_match_plan("140")
        assert short_digits.gregorian_mode == "sql_substring"
        assert short_digits.jalali_mode == "sql_substring"
