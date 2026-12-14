# Validation Quickstart: Slice 6 — Unified Top-Bar Search

**Feature**: `002-vault-ui-redesign` — Slice 6 (`Unified Top-Bar Search`)
**Date**: 2026-12-11
**References**: [spec.md](spec.md) | [plan.md](plan.md) | [data-model.md](data-model.md) | [contracts/documents-unified-search-delta.yaml](contracts/documents-unified-search-delta.yaml)

---

## 1. Prerequisites & Baseline Invariants

Before executing Slice 6 verification (after implementation):

1. **Zero Dependency & Zero Migration Confirmation**:
   - Confirm zero new Python or `npm` packages were added (`backend/pyproject.toml`, `frontend/package.json`, `frontend/package-lock.json` unchanged).
   - Confirm PostgreSQL `16` remains at Alembic revision `0002_unique_group_admin_per_user (head)` (zero new migrations needed).
   - Confirm `frontend/src/index.css`, `frontend/tailwind.config.ts`, `deploy/`, and `specs/001-core-archival-vault/` have zero diff against baseline `fb78670`.
2. **Environment**:
   - Live PostgreSQL `16` accessible with separated `DATABASE_MIGRATION_URL` (Migration/Admin role) and `DATABASE_URL` (least-privilege Runtime role `archive_runtime`).

---

## 2. Backend Verification Commands

Run from `backend/`:

```bash
# 1. Static lint & strict type checks
.venv/bin/ruff check app tests
.venv/bin/mypy app

# 2. New pure parser & date-plan unit tests (no DB required)
.venv/bin/pytest tests/unit/test_unified_search_parser.py -v

# 3. New Slice 6 PostgreSQL 16 integration tests
.venv/bin/pytest tests/integration/test_slice6_unified_search.py -v

# 4. Complete backend regression suite (68 unmodified existing + all new Slice 6 tests)
.venv/bin/pytest -v
```

### Expected Backend Outcomes
- `ruff check` → `0` errors; `mypy app` → `0` errors.
- `test_unified_search_parser.py` → 100% pass across `+` grammar, `Q1 = A` internal space collapse + `U+200C` ZWNJ preservation, `%`/`_`/`\` escaping, `500`-char / `10`-term rejections, bilingual classification resolution, and Jalali/Gregorian `DateMatchPlan` rules.
- `test_slice6_unified_search.py` → 100% pass across all 6 canonical metadata/tag groups (`Q2`), non-metadata exclusion, cross-field `+` `AND` matching, Persian/Arabic/Latin normalization, Jalali/Gregorian date matching (including leap-year `1403/12/30` and Persian/Arabic-Indic/Latin digits), exact pagination, zero-leakage RBAC, `422` limit enforcement, and `503 AUDIT_UNAVAILABLE` fail-closed auditing without raw `q` in `audit_logs`.
- All **68/68 existing backend tests** (including `test_us5_search_and_filtering.py` and `test_us6_openapi_and_security_redlines.py` `30/37` OpenAPI parity) pass 100% unmodified.

---

## 3. Frontend Verification Commands

Run from `frontend/`:

```bash
# 1. Strict TypeScript typecheck
npm run typecheck

# 2. Dedicated Slice 6 unified search tests
npm run test -- --run src/__tests__/unified_search.test.tsx

# 3. Complete frontend regression suite (82 unmodified + 1 scoped Q3=A shell test + new Slice 6 suite)
npm run test -- --run

# 4. Production offline bundle build
npm run build
```

### Offline & Token-Lock Audit (from repository root)

```bash
# Confirm zero edits to locked token files, deploy/, and frozen Feature 001 specs
git diff fb78670 -- frontend/src/index.css frontend/tailwind.config.ts deploy/ specs/001-core-archival-vault/

# Confirm zero external CDN URLs in built assets
grep -rn "https\?://" frontend/dist/ | grep -v "www.w3.org/2000/svg" || true

# Confirm vault_workspace_shell.test.tsx edits remain strictly within lines 441-497
git diff -U0 -- frontend/src/__tests__/vault_workspace_shell.test.tsx
```

### Expected Frontend Outcomes
- `npm run typecheck` → `0` errors.
- `npm run test -- --run` → 83/83 baseline tests green (82 unmodified + 1 scoped `Q3 = A` update in `vault_workspace_shell.test.tsx`) + 100% of new tests in `unified_search.test.tsx` green.
- `npm run build` → `0` errors, 100% offline assets in `frontend/dist/assets/`.
- Token-file diff against `fb78670` → empty.

---

## 4. End-to-End Functional Verification Scenarios

Verify each scenario against a running full-stack environment (or rebuilt Docker Compose stack):

| Scenario | Steps | Expected Outcome |
| :--- | :--- | :--- |
| **E2E-01 (`S1` Clean Top Bar)** | Sign in as Regular User, Group Admin, and Super Admin at `1440px` and `320px`. | Zero dropdown/selector controls inside `role="search"`; strictly 1 input («جست‌وجوی سریع اسناد») per viewport; single generic Persian placeholder mentioning `+`; `Ctrl+K` hint on desktop; zero horizontal scrollbar at `320px`. |
| **E2E-02 (`S2`, `Q2` All 6 Groups)** | Search separately for a unique fragment in `document_number`, `document_source`, `description`, `classification_level` («محرمانه» and `INTERNAL`), `document_date` (`۱۴۰۳/۰۶`, `1403/12/30`, `2025-03-20`, `06/15`), and `system_tags`. | Each matching authorized document appears in 1 submission without choosing a field; searching a file name, SHA-256 prefix, uploader name, or internal UUID returns 0 matches. |
| **E2E-03 (`S4`, `S5`, `Q1 = A` Grammar)** | Submit `بانک        +      مسکن`, `بانک    مسکن       +        گزارش`, `+ + بانک + +`, `می‌شود` vs `می شود`, and `   +++   `. | Cross-field `AND` works across items; internal space runs collapse to 1 space; `U+200C` stays distinct; whitespace never acts as `AND`; empty/`+`-only clears text filter cleanly without error. |
| **E2E-04 (RBAC Zero Leakage)** | Search a shared keyword present in both an authorized folder and an unauthorized folder as a Regular User vs. Super Admin. | Regular User sees only authorized matches in items and `total_items`; Super Admin sees all matches. |
| **E2E-05 (Composition, Clear & Reset)** | Combine top-bar unified search with a folder scope and a classification pill; verify page resets to 1; click «پاک کردن جست‌وجو» and then test «پاک کردن فیلترها». | Advanced filter bar & tag chips remain untouched on unified search; clear button clears unified query and reloads page 1; «پاک کردن فیلترها» clears top-bar input and all filters together. |
| **E2E-06 (Admin-to-Vault & Shortcuts)** | Open «پنل مدیر ارشد», press `Ctrl+K`, submit `بانک + مسکن`; then open any modal dialog and press `Ctrl+K`. | Submitting from Admin switches to Vault and shows filtered results immediately; pressing `Ctrl+K` while a modal is open does not steal focus. |
| **E2E-07 (Protective Limits & Resilience)** | Submit 501 chars or 11 `+`-separated terms; verify server `422` via direct API call (`%2B`-encoded); test `401` expiry and `503 AUDIT_UNAVAILABLE`. | Client blocks `> 500` / `> 10` with inline dark Persian `role="alert"` and 0 network calls; server independently returns `422 VALIDATION_ERROR`; `401` clears storage and returns to Login; `503` shows Persian error with Retry. |
