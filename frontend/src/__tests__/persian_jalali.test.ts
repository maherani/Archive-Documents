import { describe, expect, it } from "vitest";

import {
  formatJalaliDateFromIso,
  formatJalaliDateTimeFromIso,
  isJalaliLeapYear,
  parseJalaliDate,
  validateJalaliDateRange,
} from "../utils/jalali";
import {
  matchesNormalized,
  normalizeDigits,
  normalizeFa,
  normalizeTagList,
  toPersianDigits,
} from "../utils/persian";

describe("Persian/Arabic normalization utilities", () => {
  it("unifies Arabic Yeh, Alef Maksura, and Kaf to Persian forms and collapses spaces", () => {
    expect(normalizeFa("  قراردادهاي   كلي   مالي  ")).toBe("قراردادهای کلی مالی");
    expect(normalizeFa("شركت يگانگى")).toBe("شرکت یگانگی");
    expect(normalizeFa("Fold   A")).toBe("fold a");
  });

  it("deduplicates normalized tags preserving first-seen order", () => {
    expect(normalizeTagList(["مالي", "مالی", "  ", "قراردادهاي كلي", "قراردادهای کلی"])).toEqual([
      "مالی",
      "قراردادهای کلی",
    ]);
  });

  it("matches Persian and Arabic variants and converts digits cleanly", () => {
    expect(matchesNormalized("واحد حسابداري مركزي", "حسابداری مرکزی")).toBe(true);
    expect(matchesNormalized("واحد مالی", "حقوقی")).toBe(false);
    expect(normalizeDigits("۱۴۰۳/۱۲/۳۰")).toBe("1403/12/30");
    expect(toPersianDigits("1403/06/15")).toBe("۱۴۰۳/۰۶/۱۵");
  });
});

describe("Jalali calendar conversion and strict leap-year validation", () => {
  it("accepts leap-year Esfand 30 (1403/12/30) and round-trips to ISO 2025-03-20", () => {
    expect(isJalaliLeapYear(1403)).toBe(true);
    const parsed = parseJalaliDate("۱۴۰۳/۱۲/۳۰");
    expect(parsed).not.toBeNull();
    expect(parsed?.formatted).toBe("1403/12/30");
    expect(parsed?.iso).toBe("2025-03-20");
    expect(formatJalaliDateFromIso("2025-03-20")).toBe("1403/12/30");
    expect(formatJalaliDateFromIso("2025-03-20", { persianDigits: true })).toBe("۱۴۰۳/۱۲/۳۰");
  });

  it("rejects non-leap Esfand 30 and impossible calendar dates", () => {
    expect(isJalaliLeapYear(1402)).toBe(false);
    expect(parseJalaliDate("1402/12/30")).toBeNull();
    expect(parseJalaliDate("1401/12/30")).toBeNull();
    expect(parseJalaliDate("1403/13/01")).toBeNull();
    expect(parseJalaliDate("1403/07/31")).toBeNull();
  });

  it("validates inclusive ranges and rejects inverted Jalali date ranges", () => {
    const valid = validateJalaliDateRange("1403/01/01", "1403/12/30");
    expect(valid.ok).toBe(true);
    if (valid.ok) {
      expect(valid.fromFormatted).toBe("1403/01/01");
      expect(valid.toFormatted).toBe("1403/12/30");
    }

    const inverted = validateJalaliDateRange("1403/10/01", "1403/05/01");
    expect(inverted.ok).toBe(false);

    const badLeap = validateJalaliDateRange("1402/01/01", "1402/12/30");
    expect(badLeap.ok).toBe(false);
  });

  it("formats canonical UTC timestamps into Jalali date-time strings", () => {
    expect(formatJalaliDateTimeFromIso("2025-03-20T09:30:00Z")).toBe("1403/12/30 09:30");
  });
});
