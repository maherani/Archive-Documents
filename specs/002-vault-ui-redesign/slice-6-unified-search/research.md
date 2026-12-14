# Phase 0 Research & Architectural Decisions: Slice 6 — Unified Top-Bar Search

**Feature**: `002-vault-ui-redesign` — Slice 6 (`Unified Top-Bar Search`)
**Date**: 2026-12-11
**Spec Reference**: [spec.md](spec.md) (`Q1 = A`, `Q2 = All Canonical Document Metadata + System Tags`, `Q3 = A`)

---

## R1. Pure Unified Search Query Parser & Whitespace / ZWNJ Normalization (`S4`, `S5`, `Q1 = A`)

### Decision
Implement a standalone, zero-I/O, unit-testable domain parser module at `backend/app/domain/unified_search.py` (with a matching client-side validation mirror at `frontend/src/utils/unifiedSearch.ts`) enforcing the exact grammar:

1. **Raw Length Guard**: Reject raw input with `len(raw_query) > 500` (`MAX_UNIFIED_QUERY_LENGTH = 500`) prior to splitting or trimming.
2. **Sole Logical Operator (`+`)**: Split strictly on literal `"+"` (`raw_query.split("+")`). No other symbol (`&`, `|`, `,`, `;`, `"`, `-`, `*`) or keyword (`AND`, `OR`, `NOT`, `و`, `یا`) is interpreted as an operator.
3. **Per-Part Normalization (`Q1 = A`)**: Apply existing `normalize_fa(part)` (`backend/app/domain/normalization.py` / `frontend/src/utils/persian.ts`):
   - Unicode `NFC` normalization
   - Arabic Yeh (`ي`, `U+064A`) and Alef Maksura (`ى`, `U+0649`) → Persian Yeh (`ی`, `U+06CC`)
   - Arabic Kaf (`ك`, `U+0643`) → Persian Kaf (`ک`, `U+06A9`)
   - Strip leading/trailing whitespace and collapse consecutive internal whitespace runs (`\s+`) to a single ASCII space (`" "`)
   - Lowercase Latin characters (`A–Z` → `a–z`)
   - **Preserve Persian zero-width non-joiner (`U+200C`, نیم‌فاصله) as a distinct character**: Verified in both Python 3.12 (`"\u200c".isspace() == False`, `re.compile(r"\s+")` does not match `\u200c`) and ECMAScript (`/\s+/` does not match `\u200c`), so `می‌شود` never folds into `می شود` or `میشود`.
   - **Preserve Persian/Arabic-Indic vs. Latin digits on general text terms**: `normalize_fa` does not fold digits, maintaining exact parity with stored `*_normalized` mirrors; digit folding (`۰–۹` / `٠–٩` → `0–9`) is applied exclusively in the Document Date matcher (`R3`).
4. **Empty-Part Discard & Term-Count Guard**: Discard parts whose normalized value is empty (`""`). Reject inputs yielding more than `10` non-empty parts (`MAX_UNIFIED_QUERY_TERMS = 10`) before deduplication so abusive repeated-term payloads (e.g., `a + a + ...` × 11) are bounded consistently on both client and server.
5. **Deterministic Deduplication**: Deduplicate identical normalized terms while preserving first-seen order (`بانک + بانک` → `("بانک",)`).
6. **LIKE / ILIKE Wildcard Escaping (`S3`)**: Every SQL `ILIKE` pattern escapes `\`, `%`, and `_` via `_escape_like()` with `ESCAPE '\'`, matching existing `document_repo.py` behavior so wildcard-like characters in user queries always match literally.

### Rationale
- Aligns 100% with the stored normalized mirror columns (`document_number_normalized`, `document_source_normalized`, `description_normalized`, `system_tags.label_normalized`), every one of which is already persisted via `normalize_fa()` / `normalize_optional_fa()` on upload, metadata update, and folder/tag synchronization.
- Guarantees identical behavior between client-side pre-submit validation (inline Persian alert, zero network calls) and authoritative server-side validation (`422 VALIDATION_ERROR`).
- Isolates parsing, classification alias resolution, and date-match planning into a pure domain module testable without database overhead.

### Alternatives Considered
- **Verbatim internal whitespace comparison without collapsing**: Rejected by finalized clarification `Q1 = A`; stored `*_normalized` mirrors already collapse whitespace runs to a single space, so comparing verbatim would break matching against stored normalized fields.
- **Folding `U+200C` into space or removing it**: Rejected by `Q1 = A`; Persian orthography treats نیم‌فاصله as meaningful and existing stored mirrors preserve `U+200C`.
- **Client-only splitting into multiple query parameters (e.g., `?term=a&term=b`)**: Rejected because `FR-005` and `FR-009` mandate a single additive query parameter with server-authoritative parsing so programmatic API callers and UI callers share identical grammar semantics.

---

## R2. Canonical 6 Searchable Item Groups & Non-Metadata Exclusions (`S2`, `Q2`)

### Decision
Each parsed term $t_i$ matches a document iff it matches **at least one** of the exact 6 canonical metadata and locked System Tag groups (logical `OR` across the 6 groups), and a document matches the query iff **every** term $t_i$ matches (logical `AND` across terms, enabling cross-field matching):

1. **`document_number`**: `DocumentORM.document_number_normalized ILIKE '%<escaped>%' ESCAPE '\'`
2. **`document_source`**: `DocumentORM.document_source_normalized ILIKE '%<escaped>%' ESCAPE '\'`
3. **`description`**: `DocumentORM.description_normalized IS NOT NULL AND DocumentORM.description_normalized ILIKE '%<escaped>%' ESCAPE '\'`
4. **`classification_level`**: Matched against canonical bilingual aliases (`R4`) via indexed `DocumentORM.classification_level IN (...)`
5. **`document_date`**: Matched against both Solar Hijri (Jalali) `YYYY/MM/DD` (with Persian/Arabic-Indic/Latin digit equivalence) and canonical Gregorian `YYYY-MM-DD` via the Zero-Migration Hybrid Date Matching Engine (`R3`)
6. **`system_tags`**: Correlated `EXISTS` subquery over `document_system_tags JOIN system_tags` checking `SystemTagORM.label_normalized ILIKE '%<escaped>%' ESCAPE '\'`

Explicitly **excluded** from unified search (`FR-003`): `document_versions.original_filename`, `detected_content_type`, `sha256_digest`, `size_bytes`, `storage_key`, `documents.uploaded_by`, `documents.id`, `documents.folder_id`, `documents.latest_version_id`, and `created_at`/`updated_at`.

### Rationale
- Direct read-only audit of `orm_models.py` (`DocumentORM`, lines 331–392) and `schemas_documents.py` confirms the archive has no separate `title` or `subject` columns; the 5 canonical Feature 001 upload metadata fields (`document_number`, `document_source`, `description`, `classification_level`, `document_date`) plus locked `system_tags` (`DocumentSystemTagORM` + `SystemTagORM`) form the complete metadata surface (`Q2`).
- Using correlated `EXISTS` for `system_tags` preserves 1-row-per-document cardinality (no join row multiplication), keeps `COUNT(*)` and `OFFSET/LIMIT` exact, and probes the composite primary key `(document_id, tag_id)` on `document_system_tags` (typically 1–5 tags per document).
- Keeping `DocumentORM.description_normalized` as the comparison column guarantees that consecutive internal whitespace runs in stored descriptions are already normalized to single ASCII spaces with `U+200C` preserved (`document_service.py:266, 437`).

### Alternatives Considered
- **`JOIN document_system_tags` with `SELECT DISTINCT`**: Rejected because joining multiplies rows before pagination/counting and degrades query plans compared to correlated `EXISTS`.
- **Searching `document_versions.original_filename` or `uploaded_by`**: Explicitly rejected by `Q2` and `FR-003`.

---

## R3. PostgreSQL `document_date` Dual-Calendar Matching & Migration Evaluation (`Q2`)

### Decision
Adopt a **Zero-Migration Hybrid Date Matching Engine** executed 100% server-side inside PostgreSQL — requiring **ZERO Alembic migrations**, **ZERO schema changes**, **ZERO changes to `orm_models.py`**, and **ZERO changes to document write paths (`upload_document` / `update_metadata`)**.

The engine evaluates each term through three layered stages:

1. **Stage 1 — Strict Date Eligibility Gate (Zero Overhead on Text Queries)**:
   - Normalize Persian (`۰–۹`) and Arabic-Indic (`٠–٩`) numerals to ASCII (`0–9`) via `normalize_digits(term.normalized)` → `date_probe`.
   - Every canonical Jalali string (`YYYY/MM/DD`) contains only `[0-9/]` (length ≤ 10), and every canonical Gregorian string (`YYYY-MM-DD`) contains only `[0-9-]` (length ≤ 10).
   - If `date_probe` contains any character outside `[0-9/-]`, has length `> 10`, or contains **both** `/` and `-`, it is mathematically impossible for it to match either calendar representation → **omit the `document_date` predicate from the SQL `OR` clause entirely** (`0` DB cost for 95%+ of searches such as `بانک + مسکن`, `DOC-99`, or `محرمانه`).
   - Invalid calendar dates in free-text queries (e.g., `1402/12/30` or `1403/13/01`) NEVER raise `422 JalaliDateError`; their impossible date branch is simply omitted while the other 5 metadata groups still evaluate normally.

2. **Stage 2 — B-Tree Index-Accelerated Gregorian Range Translation (`idx_documents_date`)**:
   - Because separators sit at fixed indices 4 and 7 in `YYYY/MM/DD` and `YYYY-MM-DD`, any pattern starting with 4 consecutive digits (`YYYY`, `YYYY/`, `YYYY/M`, `YYYY/MM`, `YYYY/MM/`, `YYYY/MM/D`, `YYYY/MM/DD` and Gregorian `-` equivalents) can **only** match anchored at index 0.
   - Using the existing backend `jdatetime` library (`backend/app/domain/jalali.py`) and Python `calendar.monthrange`, all anchored exact and prefix queries convert directly into a single contiguous inclusive Gregorian date range `(start_date, end_date)`:
     - `1403` / `۱۴۰۳` / `1403/` → `document_date BETWEEN '2024-03-20' AND '2025-03-20'` (leap-year aware!)
     - `1403/06` / `۱۴۰۳/۰۶` / `1403/06/` → `document_date BETWEEN '2024-08-22' AND '2024-09-21'`
     - `1403/06/15` / `۱۴۰۳/۰۶/۱۵` → `document_date = '2024-09-05'`
     - `1403/12/30` / `۱۴۰۳/۱۲/۳۰` → `document_date = '2025-03-20'`
     - `1403/0` → `1403/01/01..1403/09/30`; `1403/06/1` → `1403/06/10..1403/06/19`
     - `2025` / `2025-03` / `2025-03-20` → exact Gregorian `BETWEEN` / `=`
     - Pure 4-digit probes without separator (e.g., `1403`, `2025`) emit the `OR` of their Jalali range and Gregorian range (both hitting `idx_documents_date`).
   - All anchored date searches hit the existing PostgreSQL B-tree index `idx_documents_date` directly.

3. **Stage 3 — Exact Pure-SQL Substring Fallback (Non-Anchored Substrings Only)**:
   - For rare non-anchored date substrings that cannot be represented as a single contiguous Gregorian range (such as `06/15`, `/06/`, `12/30`, `403/06`, `-03-20`, `06`, `15`, `140`):
     - **Gregorian** (when `'/' not in date_probe`): `to_char(documents.document_date, 'YYYY-MM-DD') LIKE :pattern ESCAPE '\'`
     - **Jalali** (when `'-' not in date_probe`): Pure PostgreSQL inline scalar expression implementing the exact closed-form 33-year Solar Hijri algorithm used by `jdatetime.GregorianToJalali`:
       - `d0 = (documents.document_date - DATE '1600-03-20')`
       - `j_np = floor(d0::numeric / 12053)::integer`, `r1 = d0 - 12053 * j_np` (guaranteed `0 <= r1 <= 12052`)
       - `jy = 979 + 33 * j_np + 4 * (r1 / 1461) + CASE WHEN (r1 % 1461) >= 366 THEN ((r1 % 1461) - 1) / 365 ELSE 0 END`
       - `doy = CASE WHEN (r1 % 1461) >= 366 THEN ((r1 % 1461) - 1) % 365 ELSE (r1 % 1461) END`
       - `jm = CASE WHEN doy < 186 THEN (doy / 31) + 1 ELSE ((doy - 186) / 30) + 7 END`
       - `jd = CASE WHEN doy < 186 THEN (doy % 31) + 1 ELSE ((doy - 186) % 30) + 1 END`
       - Formatted as `lpad(jy::text, 4, '0') || '/' || lpad(jm::text, 2, '0') || '/' || lpad(jd::text, 2, '0') LIKE :pattern ESCAPE '\'`.
   - **Mathematical Verification**: Verified exhaustively against `jdatetime.date.fromgregorian` across **548,229 consecutive calendar days** (`1000-01-01` through `2500-12-31`, spanning 1,500 years including every Jalali and Gregorian leap year) with **0 mismatches**.

### Rationale & Migration Verdict
**Migration Verdict: NO database migration is required (`0002_unique_group_admin_per_user` remains Alembic `head`).**

Direct codebase audit revealed a decisive regression hazard with adding a stored column:
- Two **unmodifiable** existing backend integration tests (`backend/tests/integration/test_foundational_security_and_bootstrap.py:176` and `backend/tests/integration/test_us1_users_groups_governance.py:363`) construct `DocumentORM(...)` rows directly without supplying a `document_date_jalali` field. A `NOT NULL` denormalized column populated only in `DocumentService` would immediately break both unmodified tests with `IntegrityError`.
- Meanwhile, the Zero-Migration Hybrid Engine achieves:
  1. **Zero schema/migration drift**: Keeps `documents` at its canonical 17 columns, leaves `orm_models.py` and `0002` untouched, requires zero `alembic upgrade` step on live environments, and keeps least-privilege `archive_runtime` DB grants untouched (no `CREATE FUNCTION` needed).
  2. **Optimal PostgreSQL performance**: Zero date evaluation on text searches; B-tree index (`idx_documents_date`) utilization on all real-world Jalali/Gregorian date & prefix searches (`1403`, `۱۴۰۳/۰۶`, `1403/12/30`, `2025-03`); fast single-query server-side evaluation on rare non-anchored fragments (`06/15`, `12/30`).
  3. **100% exact server-side pagination**: `COUNT(*)` and `ORDER BY created_at DESC, id ASC OFFSET ... LIMIT ...` run completely in SQL with zero Python post-filtering.

### Alternatives Considered
- **Option A — Pure Query-Side Range Translation Only (no SQL fallback)**: Rejected because non-anchored substrings such as `06/15`, `/06/`, `12/30`, or `-03-20` span disjoint multi-year dates (with leap-year shifts) and would fail substring matching required by `FR-004`.
- **Option B — Additive Alembic Migration Adding `document_date_jalali VARCHAR(10)` Column**: Rejected because (1) direct `DocumentORM(...)` inserts in 2 unmodifiable baseline tests would fail unless made nullable or backed by a PostgreSQL `GENERATED ALWAYS AS (...) STORED` column/trigger, (2) a stored generated column duplicates the exact same inline PostgreSQL formula permanently inside the DDL while adding migration deployment overhead and storage duplication, and (3) `idx_documents_date` already indexes `document_date` for all anchored/prefix searches via Stage 2.
- **Option C — Custom PostgreSQL PL/pgSQL `IMMUTABLE` Function via Migration**: Rejected because it requires an Alembic migration and runtime `EXECUTE` grants while providing no algorithmic advantage over the pure SQL scalar expression in Stage 3 (which already only executes on rare non-anchored date substrings).

---

## R4. Classification Level Bilingual Partial Substring Resolution (`Q2`)

### Decision
Resolve `classification_level` matches in pure Python inside `backend/app/domain/unified_search.py` over the closed 4-value enum `ClassificationLevel`:

| Enum Value | Canonical Persian Label (`normalize_fa`) | Canonical Lowercase Code |
| :--- | :--- | :--- |
| `PUBLIC` | `عادی` | `public` |
| `INTERNAL` | `داخلی` | `internal` |
| `CONFIDENTIAL` | `محرمانه` | `confidential` |
| `RESTRICTED` | `خیلی محرمانه` | `restricted` |

For any normalized term `t.normalized`, include enum `L` iff `t.normalized in persian_norm or t.normalized in code_lower`.
- If the matched tuple is non-empty, emit `DocumentORM.classification_level.in_(matched_levels)` (directly leveraging B-tree index `idx_documents_classification`).
- If empty, omit the classification branch from the `OR` clause entirely.

### Rationale
- Guarantees exact substring semantics across both Persian labels (with `ي`/`ی` and `ك`/`ک` normalization, e.g., `عادي` → `PUBLIC`, `خيلي محرمانه` → `RESTRICTED`, `محرمانه` → `("CONFIDENTIAL", "RESTRICTED")`, `داخ` → `INTERNAL`) and canonical English codes (case-insensitive, e.g., `conf` → `CONFIDENTIAL`, `PUBLIC` → `PUBLIC`).
- Uses Python literal substring check (`in`), automatically immune to `%`/`_`/`\` wildcard issues, and emits a clean indexed SQL `IN (...)` predicate only when relevant.

### Alternatives Considered
- **SQL `CASE ... ILIKE ...` expression**: Rejected because it prevents index usage on `idx_documents_classification` and duplicates Persian classification label strings inside raw SQL.

---

## R5. `GET /api/v1/documents` Contract Compatibility, URL Encoding & Audit Safety (`FR-007`, `FR-009`)

### Decision
1. **Additive Optional Query Parameter (`q`)**: Add `q: Annotated[str | None, Query(max_length=500)] = None` to `GET /api/v1/documents` in `backend/app/api/v1/documents.py` and document the additive contract delta in `specs/002-vault-ui-redesign/slice-6-unified-search/contracts/documents-unified-search-delta.yaml` (leaving frozen `specs/001-core-archival-vault/contracts/openapi.yaml` byte-identical).
2. **All 12 Legacy Parameters Preserved**: `folder_id`, `include_subfolders`, `tags`, `document_number`, `document_source`, `classification_level`, `description`, `document_date_from`, `document_date_to`, `date_calendar`, `page`, and `page_size` keep their exact names, defaults, and semantics. When `q` is supplied alongside any combination of them, `q` is combined via SQL `AND`.
3. **30-Path / 37-Operation & Subset Invariance**: Verified via read-only inspection:
   - `test_us6_openapi_and_security_redlines.py` asserts `len(app_paths) == 30`, `len(app_ops) == 37`, and `spec_ops == app_ops` (path+method pairs only). Adding an optional query parameter on an existing operation preserves exact `30/37` parity.
   - `test_us5_search_and_filtering.py:74–101` asserts `expected_params.issubset(actual_params)` across the 12 parameters — passes 100% with additive `q`.
   - `test_us3_documents_contract.py` asserts method subsets and zero delete routes — passes 100%.
4. **URL Encoding of `+` (`%2B`)**: In `application/x-www-form-urlencoded`, raw `+` decodes as space and literal `+` must be encoded as `%2B`. Both frontend `URLSearchParams.set("q", ...)` (`client.ts`) and `httpx` (`params={"q": ...}`) encode literal `+` as `%2B` automatically; this requirement is explicitly documented in the slice contract artifact for direct HTTP clients.
5. **Authorization & Fail-Closed Audit Invariance**:
   - Unified predicates are appended inside `_build_metadata_and_tag_filters(criteria)` in `document_repo.py`, which runs strictly **after** `authorized_doc_folders` CTE join (`search_authorized_for_user`) for non-Super-Admin users and directly on active non-deleted rows for Super Admin (`search_for_super_admin`). Thus unauthorized documents can never appear in items or `total_items` (zero existence leakage).
   - `DOCUMENT_LIST_SEARCH` continues to call `self._audit.record_and_commit(...)` fail-closed (`503 AUDIT_UNAVAILABLE`). Raw user free-text `q` is **never** written to `audit_logs.safe_details` (preserving `AuditSafeDetails` `extra="forbid"` schema unchanged and eliminating any risk of user-pasted secrets/tokens entering immutable audit logs).

### Rationale
- Reusing an existing parameter (e.g., `description` or `document_number`) would break frozen Feature 001 semantics and break `test_us5_search_and_filtering.py` integration tests.
- Naming the additive query parameter `q` follows standard REST conventions, stays distinct from field-specific filters, and cleanly carries the unified expression.

### Alternatives Considered
- **Using `search` instead of `q`**: Viable, but `q` is shorter, idiomatic for expression-grammar unified search, and visually unambiguous next to `document_source` / `description` in `DocumentSearchParams`.
- **Adding a separate `GET /api/v1/documents/search` endpoint**: Rejected because it would violate the locked `30 paths / 37 operations` contract tested by `test_us6_openapi_and_security_redlines.py` and `FR-009`.

---

## R6. Frontend Top-Bar Redesign, State Synchronization & `Q3 = A` Regression Boundary (`S1`, `FR-001`, `FR-002`, `FR-008`, `FR-010`)

### Decision
1. **Complete Removal of Field Selector (`S1`)**:
   - Remove `QuickSearchField`, `QUICK_SEARCH_FIELD_LABELS`, `QUICK_SEARCH_PLACEHOLDERS`, and the `<select aria-label="فیلد جست‌وجوی سریع">` element from `TopHeaderBar.tsx`.
   - Remove `quickSearchField` and `onQuickSearchFieldChange` props from `TopHeaderBar.tsx`, `AppShell.tsx`, and `App.tsx`, and remove `field` from `VaultQuickSearchSignal` in `VaultPanelPage.tsx`.
   - Preserve exact accessible form/input names (`role="search"`, `aria-label="جست‌وجوی یکپارچه مخزن"`, input `aria-label="جست‌وجوی سریع اسناد"`), `Ctrl+K` / `Cmd+K` focus with modal non-hijack (`[role="dialog"][aria-modal="true"]`), desktop `<kbd>Ctrl+K</kbd>` hint, single DOM input instance per viewport, and `data-testid="mobile-quick-search-bar"` below `768px`.
2. **Single Generic Persian Placeholder, Clear Button & Non-Overflowing Inline Validation Alert**:
   - Placeholder: `"جست‌وجو در همه اطلاعات اسناد... (ترکیب با +)"` (names no single field, hints `+` combines conditions, fits cleanly on desktop and `320px` mobile).
   - Conditional Clear Button (`×` using existing offline `CloseIcon` from `WorkspaceIcons.tsx`, `type="button"`, `aria-label="پاک کردن جست‌وجو"`): rendered when `quickSearchQuery.length > 0`; clears input and validation error, returns focus to the input, and clears active unified search on Vault (reloading page 1) without yanking the user off an admin panel if they clear uncommitted input there.
   - Client-side validation (`validateAndParseUnifiedSearch` in `frontend/src/utils/unifiedSearch.ts`): On submit of `> 500` chars or `> 10` non-empty terms, blocks network dispatch and renders a compact full-width dark `role="alert"` strip directly beneath `<header>` (or beneath `mobile-quick-search-bar` on mobile) using exclusively existing `--vault-semantic-danger-tint` and `#FCA5A5` / `#EF4444/30` tokens — preserving the exact `h-[60px]` header height tested by `vault_workspace_shell.test.tsx:139` and guaranteeing zero horizontal overflow down to `320px`.
3. **Independent `unifiedQuery` State & Zero-Duplicate-Fetch Admin-to-Vault Transition**:
   - In `VaultPanelPage.tsx`, hold `unifiedQuery` in dedicated independent state initialized lazily from `quickSearchSignal?.query ?? ""` (with `lastHandledQuickSearchSeqRef` initialized to `quickSearchSignal?.seq ?? 0`).
   - Submitting a unified search NEVER mutates `selectedTags`, `docNumberFilter`, `docSourceFilter`, `descriptionFilter`, `classificationFilter`, or date filters (`FR-008`).
   - When submitting from `SuperAdminPage` or `GroupAdminPage`, `App.tsx` switches `activeView` to `"vault"` and updates `quickSearchSignal`; `VaultPanelPage` mounts with `unifiedQuery` pre-seeded from `quickSearchSignal.query` and issues **one** clean `searchDocuments({ q, page: 1, ... })` call (no double fetch).
   - Include `unifiedQuery.trim().length > 0` in `hasActiveFilters` so zero-match unified searches display the filtered Empty state with «پاک کردن فیلترها».
   - «پاک کردن فیلترها» clears `unifiedQuery`, calls `onQuickSearchReset()` (which clears `quickSearchQuery`, `quickSearchError`, and `quickSearchSignal` in `App.tsx`), and reloads page 1.
   - Rapid successive submissions remain protected by `docsRequestSeqRef` (monotonic stale-response discard).
4. **Strict `Q3 = A` Regression Boundary**:
   - All **68 existing backend tests** remain 100% unmodified.
   - **82 of 83 existing frontend tests** remain 100% unmodified.
   - Strictly **lines 441–497** of `frontend/src/__tests__/vault_workspace_shell.test.tsx` (inside the single selector-coupled test at lines 427–511) are updated to assert unified free-text and `+`-combined `q` dispatch (with zero field selector) while keeping lines 427–440 (`Ctrl+K`) and lines 498–511 (modal non-hijack) completely untouched.
   - All new Slice 6 tests live in dedicated new files: `backend/tests/unit/test_unified_search_parser.py`, `backend/tests/integration/test_slice6_unified_search.py`, and `frontend/src/__tests__/unified_search.test.tsx`.

### Rationale
- Directly satisfies `FR-001`, `FR-002`, `FR-008`, `FR-010`, and `Q3 = A` with zero CSS token changes (`index.css` and `tailwind.config.ts` remain byte-identical to baseline `fb78670`), zero new `npm` packages, and zero new icons needed (`SearchIcon` and `CloseIcon` already exist in `WorkspaceIcons.tsx`).

### Alternatives Considered
- **Placing `role="alert"` inside `<header>`**: Rejected because `<header>` has fixed `h-[60px]` asserted by `vault_workspace_shell.test.tsx:139`; putting an alert inside it would clip text or break header geometry on narrow screens.
- **Debounced live search-as-you-type**: Rejected per `spec.md` Assumptions ("Search is triggered on submit (Enter), as today; no live search-as-you-type is introduced") and to avoid excessive `DOCUMENT_LIST_SEARCH` audit entries per keystroke.
