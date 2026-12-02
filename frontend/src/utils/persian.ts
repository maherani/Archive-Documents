/**
 * Deterministic Persian/Arabic text & numeral normalization utilities (T060).
 *
 * Mirrors backend `app/domain/normalization.py` (`data-model.md` Section 2):
 * - Unicode NFC normalization
 * - Arabic Yeh (`ي`, U+064A) & Alef Maksura (`ى`, U+0649) -> Persian Yeh (`ی`, U+06CC)
 * - Arabic Kaf (`ك`, U+0643) -> Persian Kaf (`ک`, U+06A9)
 * - Leading/trailing whitespace trimming & internal whitespace collapse
 * - Lowercase normalization for Latin characters
 */

const PERSIAN_DIGITS = ["۰", "۱", "۲", "۳", "۴", "۵", "۶", "۷", "۸", "۹"] as const;

const DIGIT_MAP: Record<string, string> = {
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
};

export function normalizeDigits(raw: string): string {
  return raw.replace(/[۰-۹٠-٩]/g, (ch) => DIGIT_MAP[ch] ?? ch);
}

export function toPersianDigits(value: string | number): string {
  return String(value).replace(/\d/g, (d) => PERSIAN_DIGITS[Number(d)] ?? d);
}

export function normalizeFa(text: string): string {
  return text
    .normalize("NFC")
    .replace(/[\u064a\u0649]/g, "\u06cc")
    .replace(/\u0643/g, "\u06a9")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function normalizeTagList(tags: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of tags) {
    const norm = normalizeFa(raw);
    if (norm && !seen.has(norm)) {
      seen.add(norm);
      result.push(norm);
    }
  }
  return result;
}

export function matchesNormalized(
  haystack: string | null | undefined,
  needle: string,
): boolean {
  const normNeedle = normalizeFa(needle);
  if (!normNeedle) {
    return true;
  }
  if (!haystack) {
    return false;
  }
  return normalizeFa(haystack).includes(normNeedle);
}
