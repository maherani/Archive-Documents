/**
 * Pure client-side unified top-bar search validator and parser mirror (Slice 6 — T011).
 *
 * Mirrors backend `app/domain/unified_search.py` (`data-model.md` §5.1, `Q1 = A`):
 * - Raw input length ceiling: <= 500 characters (checked before splitting or trimming).
 * - Sole logical operator: literal `+` (AND across all non-empty parts).
 * - Outer whitespace and whitespace around `+` are ignored; empty parts are discarded.
 * - Each part is normalized via `normalizeFa()` (NFC, ي/ى -> ی, ك -> ک, consecutive internal
 *   whitespace runs collapsed to a single ASCII space, Latin lowercase), preserving Persian
 *   zero-width non-joiner (`U+200C`, نیم‌فاصله) as a distinct character.
 * - Protective term ceiling: <= 10 non-empty parts prior to deduplication.
 * - Deduplicates equal normalized terms preserving first-seen order.
 */

import { normalizeFa } from "./persian";

export const MAX_UNIFIED_QUERY_LENGTH = 500;
export const MAX_UNIFIED_QUERY_TERMS = 10;

export const UNIFIED_SEARCH_PLACEHOLDER =
  "جست‌وجو در همه اطلاعات اسناد... (ترکیب با +)";

export const UNIFIED_SEARCH_MAX_LENGTH_ERROR =
  "عبارت جست‌وجو نمی‌تواند بیش از ۵۰۰ کاراکتر باشد.";

export const UNIFIED_SEARCH_MAX_TERMS_ERROR =
  "حداکثر ۱۰ شرط جداشده با «+» در هر جست‌وجو مجاز است.";

export type UnifiedSearchValidationResult =
  | { ok: true; effectiveQuery: string; terms: string[] }
  | { ok: false; error: string };

export function validateAndParseUnifiedSearch(
  rawInput: string,
): UnifiedSearchValidationResult {
  if (rawInput.length > MAX_UNIFIED_QUERY_LENGTH) {
    return {
      ok: false,
      error: UNIFIED_SEARCH_MAX_LENGTH_ERROR,
    };
  }

  const nonEmptyParts: string[] = [];
  for (const rawPart of rawInput.split("+")) {
    const normalized = normalizeFa(rawPart);
    if (normalized.length > 0) {
      nonEmptyParts.push(normalized);
    }
  }

  if (nonEmptyParts.length > MAX_UNIFIED_QUERY_TERMS) {
    return {
      ok: false,
      error: UNIFIED_SEARCH_MAX_TERMS_ERROR,
    };
  }

  const seen = new Set<string>();
  const terms: string[] = [];
  for (const term of nonEmptyParts) {
    if (!seen.has(term)) {
      seen.add(term);
      terms.push(term);
    }
  }

  return {
    ok: true,
    effectiveQuery: terms.length > 0 ? rawInput.trim() : "",
    terms,
  };
}
