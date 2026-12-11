# Phase 1 Data Model, Query Grammar & State Transitions: Slice 6 — Unified Top-Bar Search

**Feature**: `002-vault-ui-redesign` — Slice 6 (`Unified Top-Bar Search`)
**Date**: 2026-12-11
**Spec Reference**: [spec.md](spec.md) (`Q1 = A`, `Q2 = All Canonical Document Metadata + System Tags`, `Q3 = A`)

---

## 1. Database Schema Impact Statement

**Zero database schema changes. Zero Alembic migrations.**

- Active Alembic revision remains **`0002_unique_group_admin_per_user (head)`**.
- `backend/app/infrastructure/db/orm_models.py` remains **100% unmodified** (all 13 tables / 107 fields preserved verbatim).
- Least-privilege PostgreSQL Runtime DB role (`archive_runtime`) grants and immutability triggers (`trg_audit_logs_immutable`, `trg_document_versions_immutable`) remain **100% unmodified**.
- Existing `documents` B-tree indexes leveraged directly by Slice 6 unified queries:
  - `idx_documents_date` (`documents.document_date`) — leveraged by Stage 2 Jalali & Gregorian anchored date ranges
  - `idx_documents_classification` (`documents.classification_level`) — leveraged by resolved classification `IN (...)` predicates
  - `idx_documents_folder_created` (`documents.folder_id, created_at DESC, id ASC`) — leveraged by folder-scoped authorized listing & deterministic pagination
  - `document_system_tags` composite PK `(document_id, tag_id)` + `system_tags` PK `(id)` — leveraged by correlated `EXISTS` system-tag substring predicates

---

## 2. Backend Domain Data Model (`backend/app/domain/unified_search.py`)

### 2.1 Constants & Domain Exception

| Symbol | Type / Value | Purpose |
| :--- | :--- | :--- |
| `MAX_UNIFIED_QUERY_LENGTH` | `int = 500` | Protective maximum raw character length of `q` (`FR-008`). |
| `MAX_UNIFIED_QUERY_TERMS` | `int = 10` | Protective maximum non-empty `+`-separated parts per query (`FR-008`). |
| `UnifiedSearchQueryError` | `class UnifiedSearchQueryError(ValueError)` | Raised when `q` exceeds 500 characters or 10 non-empty parts; mapped in `backend/app/api/errors.py` to HTTP `422 VALIDATION_ERROR` (exact `ErrorResponse` envelope). |

### 2.2 Pure Value Objects

```text
DateRangeBounds (frozen dataclass, slots=True):
  start: date                     # Inclusive Gregorian start date
  end: date                       # Inclusive Gregorian end date

DateMatchPlan (frozen dataclass, slots=True):
  date_probe: str | None          # Digit-normalized probe if date-eligible, else None
  gregorian_mode: Literal["none", "range", "sql_substring"]
  gregorian_range: DateRangeBounds | None
  jalali_mode: Literal["none", "range", "sql_substring"]
  jalali_range: DateRangeBounds | None

UnifiedSearchTerm (frozen dataclass, slots=True):
  normalized: str                 # Canonical normalize_fa() phrase (NFC, ي/ى->ی, ك->ک, \s+->" ", U+200C preserved, lowercase Latin)
  like_pattern: str               # Pre-escaped "%<escaped>%" for SQL ILIKE ... ESCAPE '\'
  matched_classifications: tuple[str, ...]   # Subset of ('PUBLIC', 'INTERNAL', 'CONFIDENTIAL', 'RESTRICTED')
  date_plan: DateMatchPlan        # Pre-computed Gregorian + Jalali SQL matching plan

ParsedUnifiedQuery (frozen dataclass, slots=True):
  terms: tuple[UnifiedSearchTerm, ...]       # 0..10 deduplicated terms in first-seen order
```

### 2.3 Repository Filter Extension (`backend/app/infrastructure/db/repositories/document_repo.py`)

Additive field on frozen dataclass `DocumentSearchFilter`:

| Field | Type | Default | Semantics |
| :--- | :--- | :--- | :--- |
| `unified_terms` | `tuple[UnifiedSearchTerm, ...]` | `()` | Each term adds one SQL `OR`-group predicate across the 6 canonical item groups; all terms are combined with SQL `AND` alongside all existing `DocumentSearchFilter` criteria. |

All existing fields of `DocumentSearchFilter` (`folder_id`, `include_subfolders`, `normalized_tags`, `document_number_norm`, `document_source_norm`, `classification_level`, `description_norm`, `date_from`, `date_to`) remain **100% unchanged**.

---

## 3. Formal Query Grammar & Normalization Specification (`S4`, `S5`, `Q1 = A`)

### 3.1 Grammar (EBNF)

```ebnf
Query      ::= Part ( "+" Part )*
Part       ::= { any Unicode character except "+" }
```

- `+` (`U+002B`) is the **sole** operator and represents logical `AND`.
- Whitespace (`\s+`) is **never** an operator; spaces inside a `Part` remain part of a single phrase.
- Zero-width non-joiner (`U+200C`, نیم‌فاصله) is **never** treated as whitespace and is preserved verbatim.

### 3.2 Deterministic Parsing Pipeline (`parse_unified_search_query(raw_query: str | None) -> ParsedUnifiedQuery`)

1. If `raw_query is None` → return `ParsedUnifiedQuery(terms=())`.
2. If `len(raw_query) > 500` → raise `UnifiedSearchQueryError("Unified search query must not exceed 500 characters.")`.
3. Split on `"+"`: `raw_parts = raw_query.split("+")`.
4. For each `part` in `raw_parts`:
   - `norm = normalize_fa(part)` (NFC, `ي`/`ى`→`ی`, `ك`→`ک`, `\s+`→`" "`, strip ends, preserve `U+200C`, lowercase Latin; digits not folded).
   - If `norm != ""`: append to `non_empty_parts`.
5. If `len(non_empty_parts) > 10` → raise `UnifiedSearchQueryError("Unified search query must not exceed 10 '+'-separated terms.")`.
6. Deduplicate `non_empty_parts` preserving first-seen order (`unique_terms`).
7. For each `term_str` in `unique_terms`, construct `UnifiedSearchTerm`:
   - `normalized = term_str`
   - `like_pattern = f"%{_escape_like(term_str)}%"`
   - `matched_classifications = _match_classifications(term_str)`
   - `date_plan = _plan_date_match(term_str)`
8. Return `ParsedUnifiedQuery(terms=tuple(...))`.

### 3.3 Canonical Grammar Verification Matrix

| Raw Input | Non-Empty Parts Count | Derived `terms[].normalized` | Outcome |
| :--- | :---: | :--- | :--- |
| `None` / `""` / `"   "` / `"+"` / `" +  ++ + "` | 0 | `()` | No text filter applied (no error) |
| `"بانک مسکن"` | 1 | `("بانک مسکن",)` | Single phrase (whitespace is NOT `AND`) |
| `"بانک        +      مسکن"` | 2 | `("بانک", "مسکن")` | Cross-field `AND` of 2 terms |
| `"بانک    مسکن       +        گزارش"` | 2 | `("بانک مسکن", "گزارش")` | Internal spaces collapsed (`Q1 = A`) |
| `"+ بانک + + مسکن +"` | 2 | `("بانک", "مسکن")` | Empty parts ignored |
| `"بانک + بانک"` / `"مالي + مالی"` | 2 | `("بانک",)` / `("مالی",)` | Deduplicated after normalization |
| `"می‌شود"` (`U+200C`) | 1 | `("می\u200cشود",)` | `U+200C` preserved (`!= "می شود"`, `!= "میشود"`) |
| `"100%_test\\a"` | 1 | `("100%_test\\a",)` | `like_pattern = "%100\\%\\_test\\\\a%"` (literal) |
| `"a" * 501` | — | — | Client inline alert + Server `422 VALIDATION_ERROR` |
| `"t1+t2+t3+t4+t5+t6+t7+t8+t9+t10+t11"` | 11 | — | Client inline alert + Server `422 VALIDATION_ERROR` |

---

## 4. SQL Mapping Matrix Across the 6 Canonical Searchable Item Groups (`Q2`)

For each `term` in `criteria.unified_terms`, construct `or_(*branches)` and append to `filters` (combined via SQL `AND` with `DocumentORM.deleted_at.is_(None)`, authorization CTE join, and all existing filter criteria):

| # | Canonical Item Group | Storage Source (`orm_models.py`) | SQL Predicate Emitted for `term` | Notes & Index Behavior |
| :---: | :--- | :--- | :--- | :--- |
| **1** | **Document Number** («شماره سند») | `documents.document_number_normalized` | `DocumentORM.document_number_normalized.ilike(term.like_pattern, escape="\\")` | Persisted via `normalize_fa()`; NFC, `ي`/`ك`, whitespace collapsed, `U+200C` preserved. |
| **2** | **Document Source** («مرجع / مبدا») | `documents.document_source_normalized` | `DocumentORM.document_source_normalized.ilike(term.like_pattern, escape="\\")` | Persisted via `normalize_fa()`. |
| **3** | **Description** («توضیحات») | `documents.description_normalized` (`NULL` allowed) | `and_(DocumentORM.description_normalized.is_not(None), DocumentORM.description_normalized.ilike(term.like_pattern, escape="\\"))` | Persisted via `normalize_optional_fa()` (consecutive internal spaces collapsed, `U+200C` preserved). |
| **4** | **Classification Level** («سطح طبقه‌بندی») | `documents.classification_level` | If `term.matched_classifications`: `DocumentORM.classification_level.in_(term.matched_classifications)` (else omitted) | Resolved in Python against `PUBLIC`/`عادی`, `INTERNAL`/`داخلی`, `CONFIDENTIAL`/`محرمانه`, `RESTRICTED`/`خیلی محرمانه`; uses `idx_documents_classification`. |
| **5** | **Document Date** («تاریخ سند») | `documents.document_date` (`DATE NOT NULL`) | Zero-Migration Hybrid Date Plan (see Section 4.1 below); omitted entirely when term is not date-eligible | Supports Jalali `YYYY/MM/DD` (Persian `۰–۹`, Arabic-Indic `٠–٩`, Latin `0–9`) and Gregorian `YYYY-MM-DD`; uses `idx_documents_date` for all anchored queries. |
| **6** | **System Tags** («برچسب‌های سیستمی») | `document_system_tags` JOIN `system_tags.label_normalized` | `exists(select(1).select_from(DocumentSystemTagORM).join(SystemTagORM, SystemTagORM.id == DocumentSystemTagORM.tag_id).where(DocumentSystemTagORM.document_id == DocumentORM.id, SystemTagORM.label_normalized.ilike(term.like_pattern, escape="\\")))` | Substring match across all locked ancestor tags; preserves 1-row cardinality and probes `(document_id, tag_id)` PK. |

### 4.1 `DateMatchPlan` Decision Table (Group 5)

Let `date_probe = normalize_digits(term.normalized)`.

| Condition on `date_probe` | Gregorian Mode & Predicate | Jalali Mode & Predicate | Index / Cost |
| :--- | :--- | :--- | :--- |
| Fails `^[0-9/-]{1,10}$` OR contains both `/` and `-` | `none` (omitted) | `none` (omitted) | **Zero SQL emitted** |
| Exact Jalali `YYYY/MM/DD` (valid in `jdatetime`) | `none` | `range`: `document_date == g_date` | `idx_documents_date` seek |
| Exact Jalali `YYYY/MM/DD` (invalid, e.g. `1402/12/30`) | `none` | `none` (omitted; no `422`) | Zero SQL emitted |
| Jalali prefix `YYYY/`, `YYYY/M`, `YYYY/MM`, `YYYY/MM/`, `YYYY/MM/D` (valid bounds) | `none` | `range`: `document_date.between(start, end)` | `idx_documents_date` range scan |
| Jalali prefix with impossible month/day digit (e.g. `1403/13`, `1403/2`, `1403/06/4`) | `none` | `none` (omitted; no `422`) | Zero SQL emitted |
| Exact Gregorian `YYYY-MM-DD` (valid `date`) | `range`: `document_date == g_date` | `none` | `idx_documents_date` seek |
| Gregorian prefix `YYYY-`, `YYYY-M`, `YYYY-MM`, `YYYY-MM-`, `YYYY-MM-D` (valid bounds) | `range`: `document_date.between(start, end)` | `none` | `idx_documents_date` range scan |
| Gregorian prefix with impossible month/day (e.g. `2025-13`, `2025-02-30`) | `none` (omitted; no `422`) | `none` | Zero SQL emitted |
| Pure 4-digit year `YYYY` (no separator) | `range`: `(YYYY-01-01, YYYY-12-31)` | `range`: Jalali year `(YYYY/01/01..YYYY/12/(29\|30))` (if convertible to Python `date`) | `idx_documents_date` (two index range scans OR'd) |
| Other non-anchored fragment with `/` (e.g. `06/15`, `/06/`, `12/30`, `403/06`) | `none` | `sql_substring`: closed-form 33-year PostgreSQL Jalali `YYYY/MM/DD` expression `LIKE '%<probe>%'` | Exact 0-mismatch server-side SQL |
| Other non-anchored fragment with `-` (e.g. `03-20`, `-03-`) | `sql_substring`: `to_char(document_date, 'YYYY-MM-DD') LIKE '%<probe>%'` | `none` | Exact server-side SQL |
| Short pure digits `1..3` chars (e.g. `140`, `06`, `15`) | `sql_substring`: `to_char(document_date, 'YYYY-MM-DD') LIKE '%<probe>%'` | `sql_substring`: PostgreSQL Jalali `YYYY/MM/DD` expression `LIKE '%<probe>%'` | Exact server-side SQL |

### 4.2 Explicitly Excluded Attributes (`FR-003`, `Q2`)

The following attributes MUST NEVER appear in any unified search predicate:
- `document_versions.original_filename`
- `document_versions.detected_content_type`
- `document_versions.sha256_digest`
- `document_versions.size_bytes`
- `document_versions.storage_key`
- `documents.uploaded_by` / `users.username` / `users.display_name`
- `documents.id`, `documents.folder_id`, `documents.latest_version_id`, `documents.created_at`, `documents.updated_at`

---

## 5. Frontend Data Structures & State Transitions

### 5.1 Frontend Types & Helpers

- **New pure helper (`frontend/src/utils/unifiedSearch.ts`)**:
  ```ts
  export const MAX_UNIFIED_QUERY_LENGTH = 500;
  export const MAX_UNIFIED_QUERY_TERMS = 10;

  export type UnifiedSearchValidationResult =
    | { ok: true; effectiveQuery: string; terms: string[] }
    | { ok: false; error: string };

  export function validateAndParseUnifiedSearch(rawInput: string): UnifiedSearchValidationResult;
  ```
  - `effectiveQuery`: `rawInput.trim()` when `terms.length > 0`, otherwise `""`.
  - Validation error copy (Persian):
    - `> 500` chars: `"عبارت جست‌وجو نمی‌تواند بیش از ۵۰۰ کاراکتر باشد."`
    - `> 10` non-empty terms: `"حداکثر ۱۰ شرط جداشده با «+» در هر جست‌وجو مجاز است."`

- **Client API (`frontend/src/api/client.ts`)**:
  - Add optional `q?: string;` to `DocumentSearchParams`.
  - In `ArchiveApiClient.searchDocuments(params)`: `if (params.q?.trim()) qs.set("q", params.q.trim());` (`URLSearchParams` encodes `+` as `%2B` automatically).

- **Component Props Cleanups (`TopHeaderBar.tsx`, `AppShell.tsx`, `App.tsx`, `VaultPanelPage.tsx`)**:
  - **Removed**: `QuickSearchField`, `QUICK_SEARCH_FIELD_LABELS`, `QUICK_SEARCH_PLACEHOLDERS`, `quickSearchField`, `onQuickSearchFieldChange`, `VaultQuickSearchSignal.field`.
  - **Updated**:
    - `TopHeaderBarProps` & `AppShellProps`:
      - `quickSearchQuery: string`
      - `quickSearchError: string | null`
      - `onQuickSearchQueryChange: (value: string) => void`
      - `onQuickSearchSubmit: (rawQuery: string) => void`
      - `onQuickSearchClear: () => void`
    - `VaultQuickSearchSignal`:
      - `{ query: string; seq: number }` (no `field` property)
    - `LoadDocumentsOverrides`:
      - Add `unifiedQuery?: string`

### 5.2 Frontend UI & Search State Transition Matrix

| User / System Event | Validation / Precondition | Top-Bar Input (`quickSearchQuery`) | Inline Alert (`quickSearchError`) | Active `unifiedQuery` & View | Network Call (`GET /api/v1/documents`) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Press `Ctrl+K` / `Cmd+K` (no modal open) | No `[role="dialog"][aria-modal="true"]` | Unchanged; input receives focus + text selected | Unchanged | Unchanged | None |
| Press `Ctrl+K` / `Cmd+K` (modal open) | Active modal dialog exists | Unchanged; focus does NOT move | Unchanged | Unchanged | None |
| Type in top-bar input | Any edit | Updated immediately | Cleared to `null` | Unchanged (submit-driven) | None |
| Submit valid query (e.g. `بانک + مسکن`) on Vault | `<= 500` chars & `1..10` terms | Kept as typed | `null` | `unifiedQuery = "بانک + مسکن"`; advanced filters & tags untouched | `q="بانک + مسکن"`, `page=1`, plus all active scopes/filters |
| Submit valid query from Group/Super Admin panel | `<= 500` chars & `1..10` terms | Kept as typed | `null` | Switches `activeView` → `"vault"`, mounts `VaultPanelPage` pre-seeded with `unifiedQuery` | Exactly **1** call: `q=<trimmed>`, `page=1` |
| Submit empty, whitespace-only, or `+`-only (`" + + "`) | `terms.length === 0` | Kept or trimmed cleanly | `null` | `unifiedQuery = ""` (clears unified text condition) | `q` omitted, `page=1`, remaining scopes/filters preserved |
| Submit over-long (`> 500` chars) or `> 10` terms | Fails `validateAndParseUnifiedSearch` | Preserved so user can edit | Persian `role="alert"` displayed below header / mobile bar | Unchanged | **Zero network calls** |
| Click inline Clear button («پاک کردن جست‌وجو») on Vault | `quickSearchQuery.length > 0` | Cleared to `""`; focus returns to input | `null` | If active `unifiedQuery` was non-empty → cleared to `""` | Reloads `page=1` without `q` (skipped if no unified query was active) |
| Click inline Clear button on Admin panel | `quickSearchQuery.length > 0` | Cleared to `""`; focus returns to input | `null` | Clears stored `quickSearchSignal` to `null`; stays on active Admin panel | None |
| Click «پاک کردن فیلترها» in Vault | Any filter / `unifiedQuery` active | Cleared to `""` via `onQuickSearchReset` | `null` | All filters + `unifiedQuery` cleared; `quickSearchSignal = null` | `reset: true`, `page=1`, `q` omitted |
| Rapid consecutive submissions `S1` then `S2` | `S1` resolves after `S2` | Shows `S2` | `null` | `docsRequestSeqRef` discards stale `S1` response | Displays `S2` results & pagination only |
| Server returns `401 Unauthorized` | Any search call | Reset via `handleUnauthorized` | — | Clears `sessionStorage`, `localStorage`, RAM fallback; returns to `LoginPage` | Redirected to Login |
| Server returns `503 AUDIT_UNAVAILABLE` | Audit write failure | Preserved | — | `VaultDocumentsTable` renders Persian `role="alert"` error card with Retry preserving `unifiedQuery` | Retries with same `q` on Retry click |
