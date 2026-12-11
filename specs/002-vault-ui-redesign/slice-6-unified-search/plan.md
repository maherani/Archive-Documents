# Implementation Plan: Archival Vault UI Redesign — Slice 6: Unified Top-Bar Search

**Branch**: `002-vault-ui-redesign` | **Date**: 2026-12-11 | **Spec**: [spec.md](spec.md)

**Input**: Locked feature specification `specs/002-vault-ui-redesign/slice-6-unified-search/spec.md` with finalized decisions **`Q1 = A`** (collapse consecutive internal whitespace runs within each phrase term to a single ASCII space aligned with stored normalized mirrors, while keeping Persian zero-width non-joiner `U+200C` as a distinct character), **`Q2`** (match across strictly all 6 canonical document metadata groups and locked System Tags: `document_number`, `document_source`, `description`, `classification_level`, `document_date`, and `system_tags`, excluding non-metadata record attributes), and **`Q3 = A`** (update strictly lines 441–497 of the single field-selector-coupled test in `frontend/src/__tests__/vault_workspace_shell.test.tsx` while keeping all 68 existing backend tests and the other 82 existing frontend tests 100% unmodified), consuming exclusively the **36 locked `Vault Dark Tokens`**.

---

## Summary

Slice 6 of `002-vault-ui-redesign` upgrades the authenticated top-bar search from a single-field dropdown-bound filter into a **clean, unified dark RTL search experience** backed by a server-authoritative cross-field PostgreSQL search engine — with **zero database migrations**, **zero new dependencies**, **zero token-file changes**, and **zero weakening of folder/group authorization or OpenAPI `30/37` contract parity**.

Key architectural pillars of Slice 6:

1. **Pure Backend Query Parser (`backend/app/domain/unified_search.py`, `S3`–`S5`, `Q1 = A`)**:
   - Standalone, zero-DB, unit-testable module implementing the exact `+`-only grammar: raw length guard (`<= 500` chars), split strictly on literal `+`, trim leading/trailing and around-`+` whitespace, discard empty parts (`+ بانک + + مسکن +` → `("بانک", "مسکن")`; blank/`+`-only → `()`), collapse consecutive internal whitespace to a single ASCII space via `normalize_fa()` while **preserving `U+200C` (نیم‌فاصله) intact**, enforce max `10` non-empty parts (`422 VALIDATION_ERROR`), deduplicate equal normalized terms, and pre-escape SQL `LIKE`/`ILIKE` wildcards (`%`, `_`, `\`).
2. **Server-Side 6-Group Cross-Field PostgreSQL Engine (`document_repo.py`, `document_service.py`, `documents.py`, `Q2`)**:
   - Adds a single additive, optional query parameter `q` (`max_length=500`) to `GET /api/v1/documents` (contract delta recorded in [contracts/documents-unified-search-delta.yaml](contracts/documents-unified-search-delta.yaml)), preserving all 12 legacy query parameters (composed with `q` via SQL `AND`) and exact `30 paths / 37 operations` parity.
   - Evaluates `(item_1 OR ... OR item_6)` per term and `AND` across all terms strictly inside the authorized SQL pipeline (after the `authorized_doc_folders` CTE join for non-Super-Admin users) across strictly the **6 canonical groups**:
     1. `document_number_normalized` (`ILIKE ... ESCAPE '\'`)
     2. `document_source_normalized` (`ILIKE ... ESCAPE '\'`)
     3. `description_normalized` (`IS NOT NULL AND ILIKE ... ESCAPE '\'`)
     4. `classification_level` (pure Python bilingual substring resolution over `عادی`/`PUBLIC`, `داخلی`/`INTERNAL`, `محرمانه`/`CONFIDENTIAL`, `خیلی محرمانه`/`RESTRICTED` → indexed `IN (...)`)
     5. `document_date` (**Zero-Migration Hybrid Date Matching Engine**: strict `[0-9/-]` eligibility gate with zero cost on text searches + B-tree `idx_documents_date` range translation for all anchored Jalali/Gregorian dates & prefixes with Persian/Arabic-Indic/Latin numeral equivalence + mathematically verified closed-form 33-year PostgreSQL SQL Jalali expression & `to_char` fallback for rare non-anchored substrings; **0 mismatches across 548,229 days** `1000-01-01`..`2500-12-31`; **zero Alembic migration required**)
     6. `system_tags` (correlated `EXISTS` over `document_system_tags JOIN system_tags` checking `label_normalized ILIKE ... ESCAPE '\'`)
   - Explicitly excludes non-metadata attributes (`original_filename`, `detected_content_type`, `sha256_digest`, `size_bytes`, `storage_key`, `uploaded_by`, and internal UUIDs).
   - Preserves fail-closed `DOCUMENT_LIST_SEARCH` auditing (`503 AUDIT_UNAVAILABLE`) without persisting raw user query strings into immutable `audit_logs`.
3. **Unified Dark RTL Top-Bar Search UI (`TopHeaderBar.tsx`, `AppShell.tsx`, `App.tsx`, `VaultPanelPage.tsx`, `api/client.ts`, `utils/unifiedSearch.ts`, `S1`)**:
   - Completely removes the field-selector `<select>` (`فیلد جست‌وجوی سریع`) and all `QuickSearchField` types/props across the shell.
   - Presents a single dark RTL search input (`aria-label="جست‌وجوی سریع اسناد"` inside `role="search" aria-label="جست‌وجوی یکپارچه مخزن"`) with one generic Persian placeholder hinting `+`, preserved `Ctrl+K`/`Cmd+K` shortcut with modal non-hijack, desktop `Ctrl+K` hint, conditional inline clear button («پاک کردن جست‌وجو» using existing offline `CloseIcon`), non-overflowing inline dark Persian `role="alert"` below the `60px` header / mobile strip for client-side `> 500` / `> 10` blocking (zero network calls), and zero horizontal overflow down to `320px`.
   - Holds `unifiedQuery` independently in `VaultPanelPage` (never writing into tag chips or advanced filter fields), resets to page 1 on submit, composes via `AND` with active folder/classification/advanced filters, protects rapid submissions with `docsRequestSeqRef`, resets cleanly via «پاک کردن فیلترها», handles single-fetch Admin-to-Vault search transitions, and preserves `401` dual-storage clearing and `503 AUDIT_UNAVAILABLE` error recovery.
4. **Regression-Safe Test Coverage (`Q3 = A`)**:
   - Keeps **68/68 existing backend tests** and **82/83 existing frontend tests** 100% unmodified; updates strictly **lines 441–497** of `frontend/src/__tests__/vault_workspace_shell.test.tsx`; adds dedicated unit & integration backend suites (`test_unified_search_parser.py`, `test_slice6_unified_search.py`) and frontend suite (`unified_search.test.tsx`).

---

## Locked Visual Design Mapping (Exclusive Consumption of 36 Existing `Vault Dark Tokens`)

All visual surfaces, borders, icons, focus rings, clear controls, and inline validation alerts in Slice 6 consume **exclusively** the 36 existing CSS custom properties declared in `frontend/src/index.css` and `frontend/tailwind.config.ts` (**zero** edits to either token file):

| Slice 6 Visual Role | Locked Value | Existing CSS Custom Property (`--vault-*`) | Usage & Governance Rule |
| :--- | :--- | :--- | :--- |
| Top Header & Mobile Search Strip Canvas | `#0E1116` | `--vault-surface-primary` | `60px` `<header>` and `< 768px` `mobile-quick-search-bar` strip |
| Unified Search Input Container | `#151A23` | `--vault-surface-elevated` | Single rounded `38px` (`rounded-[10px]`) dark RTL search box |
| Clear Button Hover Surface | `#1B212C` | `--vault-surface-active-pill` | Subtle dark hover state on inline «پاک کردن جست‌وجو» button |
| Search Box Border, Header Divider & `Ctrl+K` Pill Border | `#232A36` | `--vault-border-divider` | Crisp `1px` structural borders |
| Primary Input Text | `#F1F5F9` | `--vault-workspace-text-primary` | `WCAG AA+` typed Persian/Latin query legibility |
| Clear Button Hover / Secondary Text | `#94A3B8` | `--vault-workspace-text-secondary` | Clear icon hover & subtle helper contrast |
| Search Icon, Placeholder, Clear Icon Default & `Ctrl+K` Hint | `#64748B` | `--vault-workspace-text-muted` | Quiet visual cues inside the unified search input |
| Focus-Within Ring & Keyboard Focus Ring | `#F26513` | `--vault-accent-orange-start` | `focus-within:border-[#F26513]/70 focus-within:ring-2 focus-within:ring-[#F26513]/25` and `.vault-focus-ring` (zero orange CTA added in header) |
| Inline Client-Side Validation Alert (`> 500` chars / `> 10` terms) | `rgba(239,68,68,0.12)` / `#EF4444` / `#FCA5A5` | `--vault-semantic-danger-tint`, `--vault-semantic-danger`, `--vault-error-text` | Compact full-width dark `role="alert"` strip directly below `<header>` / `mobile-quick-search-bar` |

### Locked Layout Geometry, Typography & Responsive Rules
- **100% Persian RTL & Offline Typography**: Native `dir="rtl"`, `lang="fa"`, self-hosted `@fontsource/vazirmatn` only; zero external CDN requests.
- **Single-Instance DOM Guarantee**: Desktop/tablet (`>= 768px`) renders the search form inside `<header>`; mobile (`< 768px`) renders it inside `data-testid="mobile-quick-search-bar"` — strictly **1** search input in the DOM on every viewport.
- **Header Height & Zero Overflow Down to `320px`**: `<header>` retains exact `h-[60px]`; search container uses `w-full min-w-0` (`max-w-[480px]` on desktop/tablet), `<input>` uses `min-w-0 flex-1`, and inline validation alert renders cleanly beneath the bar with `break-words` so zero horizontal scrollbar occurs at `320px`.
- **Single-Orange-CTA Discipline**: Top-bar search introduces zero orange CTA buttons; only the subtle orange focus ring is used on input focus.

---

## Technical Context

**Language/Version**:
- Backend: Python `3.12`, FastAPI, Pydantic v2, SQLAlchemy `2.0` async (`asyncpg`), PostgreSQL `16`, `jdatetime` (already installed).
- Frontend: TypeScript `5.5.4` (`strict: true`, `noUnusedLocals: true`, `noUnusedParameters: true`), React `18.3.1`, Tailwind CSS `3.4.10`, Vite `5.4.2`, `@fontsource/vazirmatn` `^5.3.0`.

**Primary Dependencies**: **Zero** new Python packages and **zero** new `npm` packages (`backend/pyproject.toml`, `frontend/package.json`, and `frontend/package-lock.json` remain 100% untouched).

**Storage**: Existing PostgreSQL `16` schema at Alembic revision `0002_unique_group_admin_per_user (head)` — **zero schema changes, zero migrations**.

**Testing**:
- Backend: `pytest` + `pytest-asyncio` + `httpx.AsyncClient` on live PostgreSQL `16`, plus `ruff` and strict `mypy` (preserving all **68 existing backend tests** 100% unmodified + new unit parser suite + new integration suite).
- Frontend: Vitest `2.0.5` + `@testing-library/react` `16.0.0` + `@testing-library/user-event` `14.5.2` + `jsdom` `24.1.1`, plus `npm run typecheck` and offline `npm run build` (preserving **82/83 existing frontend tests** 100% unmodified, scoped `Q3 = A` update strictly to lines 441–497 of `vault_workspace_shell.test.tsx`, plus new `unified_search.test.tsx`).

**Target Platform**: Isolated Linux Docker Compose deployment (Nginx edge + FastAPI backend + PostgreSQL 16 internal network; offline browser SPA down to `320px`).

**Project Type**: Full-stack standalone enterprise archival web application (`backend/` + `frontend/`).

**Performance Goals**: Typical 20-item search response `< 2s` p95 (`SC-005`), zero date-predicate overhead on non-date searches, B-tree index utilization (`idx_documents_date`, `idx_documents_classification`, `document_system_tags` PK) for anchored date, classification, and tag predicates.

**Constraints**:
- Zero changes to `deploy/`, `specs/001-core-archival-vault/`, closed Slice 1–5 documents, `backend/pyproject.toml`, `backend/alembic/`, `backend/app/infrastructure/db/orm_models.py`, `frontend/package.json`, `frontend/package-lock.json`, `frontend/src/index.css`, `frontend/tailwind.config.ts`, any of the **68 existing backend tests**, or **82 of 83 existing frontend tests**.
- Zero third-party tool or platform references in any code, copy, or documentation.

**Scale/Scope**: Focused vertical slice touching 5 existing backend files (+1 new domain module, +2 new test files) and 5 existing frontend files (+1 new utility module, +1 new test file, +lines 441–497 in 1 existing shell test file).

---

## Constitution Check

*GATE: Evaluated pre-design and re-verified post-Phase 1 design against `.specify/memory/constitution.md` (`v1.1.0`).*

| Principle | Gate Requirement | Status | Verification Evidence |
| :--- | :--- | :--- | :--- |
| **I. Complete Architectural Independence** | 100% custom standalone archival search core and UI built on open standards with zero external platform or third-party tool dependencies. | **PASS** | Custom pure-Python parser (`unified_search.py`), pure SQLAlchemy/PostgreSQL query builder, and custom dark RTL React/TypeScript search box built solely from existing local components and offline SVG icons. |
| **II. System Isolation, Contract Boundaries & Data Lifecycle Integrity** | Logical DB/runtime isolation, formal versioned contract boundaries, append-only audit immutability, zero container/infrastructure drift. | **PASS** | `deploy/` and `specs/001-core-archival-vault/contracts/openapi.yaml` remain byte-identical; additive `?q=` contract delta formally recorded in `contracts/documents-unified-search-delta.yaml`; 30 paths / 37 operations preserved; zero Alembic migration and zero changes to DB triggers or Runtime role grants. |
| **III. Standard, Stable & Lock-In-Free Stack** | Open-standard technologies with zero unnecessary dependencies or bloat. | **PASS** | Adds **0** Python packages, **0** `npm` packages, **0** external CDN links, **0** database migrations, and **0** new CSS tokens (`index.css` and `tailwind.config.ts` byte-identical to `fb78670`). |
| **IV. Enterprise Security, Authentication & Auditability (NON-NEGOTIABLE)** | Server-side RBAC, Default Deny, strict input validation, zero hardcoded secrets, fail-closed audit logging (`503 AUDIT_UNAVAILABLE`), zero sensitive log leakage, safe `401` clearing. | **PASS** | Unified SQL predicates execute strictly inside the authorized folder CTE pipeline (zero unauthorized items or `total_items` leakage); `%`, `_`, `\` are escaped; `> 500` chars / `> 10` terms rejected both client-side and server-side (`422 VALIDATION_ERROR`); `DOCUMENT_LIST_SEARCH` remains fail-closed (`503 AUDIT_UNAVAILABLE`) without writing raw free-text `q` into `audit_logs`; `401` clears `sessionStorage`/`localStorage`/RAM fallback. |
| **V. Strict Spec-Driven Development (NON-NEGOTIABLE)** | 100% traceability to locked `spec.md` (`FR-001`–`FR-010`, `SC-001`–`SC-006`, `Q1 = A`, `Q2`, `Q3 = A`); zero undocumented shortcuts or scope drift. | **PASS** | Every parser rule, 6-group SQL mapping, excluded field, UI control, and test scope maps 1:1 to approved `spec.md`; advanced filter bar, Inspector, modals, and admin panel bodies remain untouched. |
| **VI. Incremental Execution & Mandatory Testing** | Scope-appropriate automated tests plus complete regression protection for previously accepted capabilities. | **PASS** | Preserves 68/68 backend tests and 82/83 frontend tests 100% unmodified; isolates the sole `Q3 = A` test update strictly to lines 441–497 of `vault_workspace_shell.test.tsx`; adds dedicated backend unit + integration and frontend test suites. |
| **VII. Code Transparency & Synchronized Documentation** | Clean, modular, human-readable code with rationale comments for non-obvious logic (closed-form PostgreSQL Jalali formula, `U+200C` preservation, `%2B` URL encoding, zero-duplicate-fetch admin transition) and `PROJECT_STATE.md` sync at implementation commit. | **PASS** | Clean separation across `unified_search.py`, `document_repo.py`, `unifiedSearch.ts`, `TopHeaderBar.tsx`, and `VaultPanelPage.tsx`; complete rationale documented in `research.md`, `data-model.md`, and `contracts/`. |

**Gate Decision**: **PASSED** (both pre-design and post-Phase 1) — Zero Constitution violations; zero complexity waivers required.

---

## Architecture & Project Structure

### Documentation (this feature)

```text
specs/002-vault-ui-redesign/slice-6-unified-search/
├── spec.md                                        # Locked & clarified feature specification
├── plan.md                                        # This file (/speckit-plan output)
├── research.md                                    # Phase 0 architectural & PostgreSQL Jalali research
├── data-model.md                                  # Phase 1 domain value objects, grammar, SQL matrix & UI states
├── quickstart.md                                  # Phase 1 end-to-end validation & verification runbook
├── contracts/
│   └── documents-unified-search-delta.yaml        # Slice-local OpenAPI 3.1 additive delta for GET /api/v1/documents?q=
└── tasks.md                                       # Phase 2 output (NOT created in Plan phase)
```

### Source Code Architecture

#### 1. Backend Unified Search Pipeline (`backend/app/`)

```text
GET /api/v1/documents?q=...&[12 legacy params]
  │
  ├── api/v1/documents.py
  │     └── list_and_search_documents(..., q: Annotated[str | None, Query(max_length=500)] = None)
  │
  ├── api/errors.py
  │     └── @app.exception_handler(UnifiedSearchQueryError) -> 422 VALIDATION_ERROR (ErrorResponse)
  │
  ├── domain/unified_search.py  [NEW — PURE, ZERO-DB, UNIT-TESTABLE]
  │     ├── MAX_UNIFIED_QUERY_LENGTH = 500, MAX_UNIFIED_QUERY_TERMS = 10
  │     ├── UnifiedSearchQueryError(ValueError)
  │     ├── CLASSIFICATION_SEARCH_TOKENS (PUBLIC/عادی, INTERNAL/داخلی, CONFIDENTIAL/محرمانه, RESTRICTED/خیلی محرمانه)
  │     ├── escape_like(value) -> escapes \, %, _
  │     ├── match_classification_levels(normalized_term) -> tuple[str, ...]
  │     ├── build_date_match_plan(normalized_term) -> DateMatchPlan
  │     │     ├── Stage 1: [0-9/-]{1,10} & not both '/' and '-' gate (omits date SQL on text terms)
  │     │     ├── Stage 2: jdatetime / calendar range translation for anchored YYYY..YYYY/MM/DD & YYYY-MM-DD
  │     │     └── Stage 3: sql_substring fallback marker for non-anchored fragments (06/15, 12/30, -03-20)
  │     └── parse_unified_search_query(raw_query) -> ParsedUnifiedQuery(terms=tuple[UnifiedSearchTerm, ...])
  │           (split '+', normalize_fa [Q1=A: collapse \s+, preserve U+200C], drop empty, guard <=10, dedup)
  │
  ├── application/document_service.py
  │     └── list_and_search_documents(..., q: str | None = None)
  │           ├── parsed_unified = parse_unified_search_query(q)
  │           ├── DocumentSearchFilter(..., unified_terms=parsed_unified.terms)
  │           ├── Super Admin -> search_for_super_admin(...) | Non-SA -> search_authorized_for_user(...)
  │           └── Fail-closed DOCUMENT_LIST_SEARCH audit (AuditSafeDetails unchanged; raw q NOT logged)
  │
  └── infrastructure/db/repositories/document_repo.py
        ├── DocumentSearchFilter.unified_terms: tuple[UnifiedSearchTerm, ...] = ()
        ├── _jalali_date_sql_expr(column) -> pure PostgreSQL 33-year closed-form YYYY/MM/DD scalar expression
        ├── _build_date_term_predicates(plan: DateMatchPlan) -> list[ColumnElement[bool]]
        ├── _build_unified_term_predicate(term: UnifiedSearchTerm) -> ColumnElement[bool]
        │     └── or_(
        │           document_number_normalized ILIKE,
        │           document_source_normalized ILIKE,
        │           and_(description_normalized IS NOT NULL, description_normalized ILIKE),
        │           [classification_level IN (...) if matched],
        │           [*date_predicates if date_plan active],
        │           exists(document_system_tags JOIN system_tags WHERE label_normalized ILIKE)
        │         )
        └── _build_metadata_and_tag_filters(criteria)
              └── appends _build_unified_term_predicate(term) for each term (AND across terms + legacy filters)
```

#### 2. Frontend Unified Top-Bar Search Architecture (`frontend/src/`)

```text
frontend/src/
  ├── utils/unifiedSearch.ts  [NEW — PURE, ZERO-DOM, UNIT-TESTABLE]
  │     ├── MAX_UNIFIED_QUERY_LENGTH = 500, MAX_UNIFIED_QUERY_TERMS = 10
  │     ├── UNIFIED_SEARCH_PLACEHOLDER = "جست‌وجو در همه اطلاعات اسناد... (ترکیب با +)"
  │     └── validateAndParseUnifiedSearch(rawInput) -> { ok: true, effectiveQuery, terms } | { ok: false, error }
  │
  ├── api/client.ts
  │     ├── DocumentSearchParams.q?: string
  │     └── searchDocuments(): if (params.q?.trim()) qs.set("q", params.q.trim())  (URLSearchParams encodes '+' -> '%2B')
  │
  ├── components/TopHeaderBar.tsx
  │     ├── REMOVE: QuickSearchField, QUICK_SEARCH_FIELD_LABELS, QUICK_SEARCH_PLACEHOLDERS, <select>, field props
  │     ├── KEEP: role="search" ("جست‌وجوی یکپارچه مخزن"), <input aria-label="جست‌وجوی سریع اسناد">, Ctrl+K/Cmd+K + modal guard,
  │     │         desktop <kbd>Ctrl+K</kbd>, single DOM instance per viewport, mobile-quick-search-bar (<768px)
  │     ├── ADD: inline clear button (CloseIcon, aria-label="پاک کردن جست‌وجو") when quickSearchQuery.length > 0
  │     └── ADD: conditional dark Persian role="alert" strip directly beneath <header> / mobile-quick-search-bar on validation error
  │
  ├── components/AppShell.tsx
  │     └── Remove quickSearchField / onQuickSearchFieldChange props & re-export; forward quickSearchError & onQuickSearchClear
  │
  ├── App.tsx
  │     ├── Remove quickSearchField state; add quickSearchError state
  │     ├── handleQuickSearchQueryChange(val): updates quickSearchQuery & clears quickSearchError
  │     ├── handleQuickSearchSubmit(raw): validates via validateAndParseUnifiedSearch; blocks invalid with Persian alert (0 requests);
  │     │                                 on valid switches activeView -> "vault" & dispatches { query: effectiveQuery, seq }
  │     ├── handleQuickSearchClear(): clears input & alert; reloads page 1 on Vault if active query existed, or clears signal on Admin without view jump
  │     └── handleQuickSearchReset(): clears quickSearchQuery, quickSearchError, and quickSearchSignal (called by «پاک کردن فیلترها»)
  │
  └── pages/VaultPanelPage.tsx
        ├── VaultQuickSearchSignal: { query: string; seq: number } (field removed)
        ├── Independent state: unifiedQuery initialized from quickSearchSignal?.query ?? "" (lastHandledQuickSearchSeqRef = quickSearchSignal?.seq ?? 0)
        ├── Quick-search effect: updates unifiedQuery ONLY (never mutates tags / docNumber / docSource / description) & loads page 1
        ├── loadDocuments(): passes q: useEmptyFilters ? undefined : (targetUnifiedQuery.trim() || undefined); guarded by docsRequestSeqRef
        ├── hasActiveFilters: includes unifiedQuery.trim().length > 0
        └── handleClearFilters(): clears unifiedQuery + calls onQuickSearchReset() + loads page 1 (reset: true)
```

**Structure Decision**: Extends the existing `backend/` (`domain/`, `application/`, `infrastructure/db/repositories/`, `api/v1/`, `tests/unit/`, `tests/integration/`) and `frontend/src/` (`utils/`, `api/`, `components/`, `pages/`, `__tests__/`) layers in place with zero new top-level projects or packages.

---

## Exact Target File Impact Map

### New Files — Backend (`backend/`)
| File | Responsibility |
| :--- | :--- |
| `backend/app/domain/unified_search.py` | Pure, unit-testable unified search parser, `UnifiedSearchQueryError`, LIKE escaping, bilingual classification matcher, and Zero-Migration Hybrid `DateMatchPlan` builder (`S3`–`S5`, `Q1 = A`, `Q2`). |
| `backend/tests/unit/test_unified_search_parser.py` | Pure unit test suite (no DB required) covering `+` grammar, trimming, empty-part discard, `Q1 = A` internal space collapse + `U+200C` ZWNJ preservation, LIKE escaping (`%`/`_`/`\`), `> 500` / `> 10` limits, deduplication, classification bilingual substring matching, and exhaustive `DateMatchPlan` / Jalali leap-year & digit-folding cases. |
| `backend/tests/integration/test_slice6_unified_search.py` | Live PostgreSQL 16 integration test suite verifying `GET /api/v1/documents?q=...` across all 6 canonical item groups (`Q2`), strict exclusion of non-metadata attributes (filename, MIME, SHA-256, size, uploader, UUIDs), cross-field `+` `AND` combinations, `Q1 = A` phrase + `U+200C` semantics, Jalali full/prefix/non-anchored & Gregorian date matching with Persian/Arabic-Indic/Latin digits + leap year `1403/12/30`, classification bilingual overlap, composition with legacy filters + exact server-side pagination, strict RBAC zero-leakage (regular user vs. Super Admin), `422` limit rejections, `503 AUDIT_UNAVAILABLE` fail-closed auditing without raw `q` leakage, and `30/37` OpenAPI invariance. |

### Modified Files — Backend (`backend/` — Strictly Minimal & Backward-Compatible)
| File | Exact Scope of Modification |
| :--- | :--- |
| `backend/app/api/errors.py` | Register `@app.exception_handler(UnifiedSearchQueryError)` returning HTTP `422 VALIDATION_ERROR` via `_error_json(...)` (exact `ErrorResponse` envelope). |
| `backend/app/infrastructure/db/repositories/document_repo.py` | Add `unified_terms: tuple[UnifiedSearchTerm, ...] = ()` to `DocumentSearchFilter`; add `_jalali_date_sql_expr`, `_build_date_term_predicates`, and `_build_unified_term_predicate`; append unified term predicates inside `_build_metadata_and_tag_filters`. Reuse `escape_like` from `unified_search.py` or keep `_escape_like` consistent. |
| `backend/app/application/document_service.py` | Accept optional `q: str | None = None` in `list_and_search_documents`, parse via `parse_unified_search_query(q)`, pass `unified_terms=parsed_unified.terms` into `DocumentSearchFilter`; keep authorization paths and `AuditSafeDetails` unchanged. |
| `backend/app/api/v1/documents.py` | Add optional `q: Annotated[str | None, Query(max_length=500)] = None` parameter on `GET /api/v1/documents` and forward `q=q` to `service.list_and_search_documents(...)`. |

### New Files — Frontend (`frontend/src/`)
| File | Responsibility |
| :--- | :--- |
| `frontend/src/utils/unifiedSearch.ts` | Pure client-side `+` grammar validation & normalization mirror (`<= 500` chars, `<= 10` non-empty terms, `Q1 = A` `U+200C` preservation, canonical Persian placeholder & validation error messages). |
| `frontend/src/__tests__/unified_search.test.tsx` | Dedicated Slice 6 Vitest/RTL test suite covering `unifiedSearch.ts` unit rules, `S1` selector-free dark RTL top bar on desktop & mobile (`< 768px`, single DOM input, `320px` overflow safety, zero `<select>`/`combobox`/`listbox`), placeholder copy, inline clear button («پاک کردن جست‌وجو»), `Ctrl+K`/`Cmd+K` & modal non-hijack, client-side `> 500` chars / `> 10` terms Persian `role="alert"` with zero network calls, unified `q` dispatch & URL `%2B` encoding in `ArchiveApiClient`, independence from tag chips/advanced filter fields, composition with folder/classification/advanced filters + page-1 reset, «پاک کردن فیلترها» full reset, Admin-to-Vault single-fetch transition, stale-response discard, `401` dual-storage clearing, and `503 AUDIT_UNAVAILABLE` error handling. |

### Modified Files — Frontend (`frontend/src/` — Strictly Minimal & Backward-Compatible)
| File | Exact Scope of Modification |
| :--- | :--- |
| `frontend/src/api/client.ts` | Add optional `q?: string` to `DocumentSearchParams` and serialize `if (params.q?.trim()) qs.set("q", params.q.trim())` in `searchDocuments`. |
| `frontend/src/components/TopHeaderBar.tsx` | Remove `QuickSearchField`, `QUICK_SEARCH_FIELD_LABELS`, `QUICK_SEARCH_PLACEHOLDERS`, `<select aria-label="فیلد جست‌وجوی سریع">`, and field props; apply single generic Persian placeholder (`UNIFIED_SEARCH_PLACEHOLDER`), conditional inline clear button (`CloseIcon`, `aria-label="پاک کردن جست‌وجو"`), and conditional dark Persian `role="alert"` strip beneath `<header>` / `mobile-quick-search-bar`. |
| `frontend/src/components/AppShell.tsx` | Remove `QuickSearchField` re-export and `quickSearchField`/`onQuickSearchFieldChange` props; thread `quickSearchError` and `onQuickSearchClear` to `TopHeaderBar`. |
| `frontend/src/App.tsx` | Remove `quickSearchField` state; add `quickSearchError` state; wire `validateAndParseUnifiedSearch` into `handleQuickSearchSubmit`, add `handleQuickSearchClear`, and clear `quickSearchSignal` + `quickSearchError` in `handleQuickSearchReset` and `resetWorkspaceShellState`. |
| `frontend/src/pages/VaultPanelPage.tsx` | Remove `QuickSearchField` import, `VaultQuickSearchSignal.field`, and `lastQuickSearchFieldRef`; add independent `unifiedQuery` state lazily initialized from `quickSearchSignal?.query ?? ""` (with `lastHandledQuickSearchSeqRef` initialized from `quickSearchSignal?.seq ?? 0`); pass `q` in `loadDocuments`; include `unifiedQuery` in `hasActiveFilters`; clear `unifiedQuery` in `handleClearFilters`. |
| `frontend/src/__tests__/vault_workspace_shell.test.tsx` | **`Q3 = A` — Strictly lines 441–497 ONLY**: Replace field-selector switching assertions (`document_number`, `getByLabelText("فیلد جست‌وجوی سریع")`, `selectOptions` for `document_source`, `description`, `tags`) with unified `q` free-text, `+`-combined, empty/`+`-only, and zero-field-selector assertions, preserving lines 427–440 (`Ctrl+K`), lines 452–455 (`Cmd+K`), and lines 498–511 (modal non-hijack) and all other 15 tests in this file 100% untouched. |

### Strictly Locked / Untouched Files (Zero Modifications Permitted)
- `deploy/**` (`docker-compose.yml`, Dockerfiles, Nginx configs)
- `specs/001-core-archival-vault/**` (including frozen `contracts/openapi.yaml`)
- Closed Slice 1–5 documents under `specs/002-vault-ui-redesign/`
- `backend/pyproject.toml`, `backend/alembic/**` (zero new migrations; `0002_unique_group_admin_per_user` remains `head`)
- `backend/app/infrastructure/db/orm_models.py`, `backend/app/domain/authorization.py`, `backend/app/domain/normalization.py`, `backend/app/domain/jalali.py`, `backend/app/application/audit_service.py`, `backend/app/api/v1/schemas_documents.py`
- **All 68 existing backend tests** (`backend/tests/contract/*`, `backend/tests/integration/test_us*`, `backend/tests/integration/test_foundational*`, `backend/tests/integration/test_local_storage.py`, `backend/tests/integration/test_slice5_admin_group_rules.py`, `backend/tests/unit/test_content_inspection.py`, `backend/tests/unit/test_normalization_jalali_redaction.py`, `backend/tests/conftest.py`)
- `frontend/package.json`, `frontend/package-lock.json`
- `frontend/src/index.css`, `frontend/tailwind.config.ts` (byte-identical to baseline `fb78670`)
- `frontend/src/main.tsx`, `frontend/src/auth/tokenStorage.ts`, `frontend/src/hooks/useMediaQuery.ts`, `frontend/src/components/WorkspaceIcons.tsx` (both `SearchIcon` and `CloseIcon` already exist!), `frontend/src/components/VaultFilterBar.tsx`, `VaultToolbar.tsx`, `VaultDocumentsTable.tsx`, `SidebarNav.tsx`, `MobileNavDrawer.tsx`, `DocumentInspectorDrawer.tsx`, `DocumentModals.tsx`, `ClassificationBadge.tsx`, `SystemTagChips.tsx`, `JalaliDateRangePicker.tsx`, `LegacyAdminShellWrapper.tsx`, `frontend/src/pages/LoginPage.tsx`, `GroupAdminPage.tsx`, `SuperAdminPage.tsx`, `frontend/src/utils/persian.ts`, `jalali.ts`, `vaultPermissions.ts`, `inspectorFormatters.ts`, `modalValidation.ts`, `adminPanelHelpers.ts`
- **All 6 other existing frontend test files (`67` tests)** (`persian_jalali.test.ts` [`7`], `vault_panel.test.tsx` [`4`], `login_page.test.tsx` [`11`], `document_inspector_drawer.test.tsx` [`12`], `document_modals.test.tsx` [`15`], `admin_panels_redesign.test.tsx` [`18`]) **plus 15 of 16 tests in `vault_workspace_shell.test.tsx`** (= **82/83 existing frontend tests 100% unmodified**).

---

## Testing & Regression Protection Strategy (`Q3 = A`)

### 1. Backend Verification
1. **Static Checks**: `ruff check app tests` (`0` issues) and `mypy app` (`0` errors, strict mode).
2. **New Pure Unit Tests (`backend/tests/unit/test_unified_search_parser.py`)**:
   - Grammar edge cases: `بانک        +      مسکن` → `["بانک", "مسکن"]`; `بانک    مسکن       +        گزارش` → `["بانک مسکن", "گزارش"]`; `بانک مسکن` → `["بانک مسکن"]`; `+ بانک + + مسکن +` → `["بانک", "مسکن"]`; empty/spaces/`+++` → `[]`; deduplication `بانک + بانک` / `مالي + مالی`.
   - `Q1 = A` ZWNJ preservation: `می‌شود` ≠ `می شود` ≠ `میشود`; `صورت‌جلسه    مالی` → `صورت‌جلسه مالی`.
   - Wildcard escaping: `%`, `_`, `\` escaped literally.
   - Protective limits: 500 chars OK / 501 chars raises `UnifiedSearchQueryError`; 10 non-empty parts OK / 11 parts (including duplicates) raises `UnifiedSearchQueryError`.
   - Bilingual classification matching: `عادی`, `عادي`, `PUBLIC`, `pub`, `داخلی`, `محرمانه` (`CONFIDENTIAL` + `RESTRICTED`), `خیلی محرمانه` (`RESTRICTED` only), `conf`.
   - `DateMatchPlan`: text terms return `none`/`none`; `1403`, `۱۴۰۳`, `١٤٠٣`, `1403/06`, `1403/12/30` (leap), `1402/12/30` (invalid → `none`, no exception), `1403/0`, `1403/06/1`, `2025`, `2025-03`, `2025-03-20` map to exact Gregorian `range` bounds; non-anchored `06/15`, `/06/`, `12/30`, `-03-20`, `140` map cleanly to `sql_substring`.
3. **New Live PostgreSQL 16 Integration Tests (`backend/tests/integration/test_slice6_unified_search.py`)**:
   - Seeds 6 authorized documents (unique fragment placed in each of the 6 canonical groups: `document_number`, `document_source`, `description`, `classification_level`, `document_date`, `system_tags`) plus unauthorized documents in a hidden folder and distinct sentinel tokens in excluded non-metadata fields (`original_filename`, `uploaded_by` username/display name, `sha256_digest`, internal UUIDs).
   - Proves 100% recall across all 6 canonical groups (`SC-002`) and 0 matches on excluded non-metadata fields (`FR-003`).
   - Proves cross-field `+` `AND` matching (e.g., description + system tag, date + source, classification + document number), phrase adjacency (`بانک مسکن` rejects non-adjacent words and cross-item boundary splits), `Q1 = A` internal multi-space collapse & distinct `U+200C`, Persian/Arabic `ي`/`ی`/`ى` & `ك`/`ک` + Latin case insensitivity, literal `%`/`_`/`\`, and Jalali full/prefix/non-anchored + Gregorian date matching across Persian/Arabic-Indic/Latin numerals (including leap-year `1403/12/30` = `2025-03-20`).
   - Proves composition via `AND` with legacy parameters (`folder_id`, `include_subfolders`, `tags[]`, `classification_level`, Jalali date range) and exact non-overlapping server pagination (`total_items`, `total_pages`).
   - Proves strict RBAC zero-leakage (`total_items` and `items` hide unauthorized docs for Regular User / Group Admin; Super Admin sees all), `422 VALIDATION_ERROR` for `> 500` chars or `> 10` terms, and fail-closed `503 AUDIT_UNAVAILABLE` with zero raw `q` text written into `audit_logs`.
4. **Full Baseline Non-Regression**: All **68/68 existing backend tests** execute 100% unmodified and pass on live PostgreSQL 16 (confirming `test_us5_search_and_filtering.py` and `test_us6_openapi_and_security_redlines.py` `30/37` parity remain green).

### 2. Frontend Verification
1. **Typecheck**: `npm run typecheck` → `0` errors.
2. **Scoped `Q3 = A` Shell Test Update (`frontend/src/__tests__/vault_workspace_shell.test.tsx`, lines 441–497 ONLY)**:
   - Replaces field-selector switching assertions with unified `q` dispatch (`DOC-99`, `اداره کل مالی`, `  بانک   +  مسکن  `, `+ +`) and asserts `queryByLabelText("فیلد جست‌وجوی سریع")` is absent, while keeping `Ctrl+K` (434–439), `Cmd+K` (452–455), and modal non-hijack (499–510) untouched.
3. **New Slice 6 Frontend Suite (`frontend/src/__tests__/unified_search.test.tsx`)**:
   - Pure `unifiedSearch.ts` grammar, `Q1 = A` `U+200C`, and limit checks.
   - `S1` DOM audit across all 4 personas (Regular User, Group Admin, Super Admin, dual-role) on desktop and mobile (`< 768px`): 0 `<select>`/`listbox`/`combobox` inside `role="search"`, strictly 1 input (`جست‌وجوی سریع اسناد`), single generic Persian placeholder mentioning `+`, `Ctrl+K` hint on desktop, `mobile-quick-search-bar` on mobile, zero horizontal overflow classes at `320px`.
   - `ArchiveApiClient.searchDocuments({ q: "بانک + مسکن" })` fetch URL verification confirming literal `+` is encoded as `%2B` and empty `q` omits the parameter.
   - Interactive submission flows: valid query, `+`-combined query, empty/`+`-only query, over-500-char & over-10-term inline dark Persian `role="alert"` blocking with 0 network calls, inline clear button («پاک کردن جست‌وجو») on Vault and on Admin panel, independence from tag chips/advanced filter inputs, composition with folder/classification/advanced filters + page-1 reset, «پاک کردن فیلترها» full reset, Admin-to-Vault single-fetch switch, out-of-order stale response discard, `401` dual-storage clearing, and `503 AUDIT_UNAVAILABLE` error state with Retry.
4. **Full Baseline Non-Regression & Offline Build**:
   - `npm run test -- --run` → **82/83 unmodified existing tests** + **1 updated `Q3 = A` test** (= 83/83 baseline) + **100% of new `unified_search.test.tsx` tests** green.
   - `npm run build` → `0` errors, 100% offline bundle (`0` external CDN URLs in `frontend/dist/`).
   - Byte-identity check confirming `frontend/src/index.css` and `frontend/tailwind.config.ts` match baseline `fb78670` (`git diff fb78670 -- frontend/src/index.css frontend/tailwind.config.ts` empty).

---

## Complexity Tracking

> No Constitution violations or waivers exist. Zero new packages, zero new migrations, and zero new API endpoints are introduced.

---

## Post-Phase 1 Constitution Re-Check

Re-verified after completing `research.md`, `data-model.md`, `contracts/documents-unified-search-delta.yaml`, and `quickstart.md`:
- Zero new `npm` or Python packages, zero external CDN links, zero Alembic migrations (`0002_unique_group_admin_per_user` remains `head`), zero edits to `frontend/src/index.css`, `frontend/tailwind.config.ts`, `deploy/`, `specs/001-core-archival-vault/`, closed Slice 1–5 specs, or `orm_models.py`.
- Full server-side RBAC invariance, Default Deny, fail-closed `503 AUDIT_UNAVAILABLE`, `422` protective limits, `30 paths / 37 operations` OpenAPI parity, 68/68 unmodified backend tests, and 82/83 unmodified frontend tests (`Q3 = A` strictly scoped to lines 441–497 of `vault_workspace_shell.test.tsx`) verified across every artifact.
- Zero third-party tool or system references appear in any Slice 6 planning artifact.
- Ready for explicit human review before generating `tasks.md`.
