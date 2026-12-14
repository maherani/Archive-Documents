# Quickstart & Validation Runbook: Slice 7 — Super-Admin-Only Two-Stage Document Deletion

**Branch**: `002-vault-ui-redesign` | **Date**: 2026-12-11 | **Spec**: [spec.md](spec.md) | **Plan**: [plan.md](plan.md)

> This is a validation guide for the **Implement** phase (nothing here is executed during Plan). Design details live in [data-model.md](data-model.md) and [contracts/document-lifecycle-admin-delta.yaml](contracts/document-lifecycle-admin-delta.yaml).

---

## 0. Prerequisites

- Baseline commit `f1faa11` checked out on `002-vault-ui-redesign`; clean working tree apart from this slice's work.
- Backend environment variables for live-database tests: `DATABASE_URL` (runtime role) and `DATABASE_MIGRATION_URL` (migration role), plus `POSTGRES_RUNTIME_USER` if non-default.
- The database is migrated to head before tests (`0003_document_lifecycle`).
- Frontend dependencies already installed (no new packages are added).

## 1. Migration round-trip (backend directory)

1. Upgrade to head; confirm the reported revision is `0003_document_lifecycle`.
2. Confirm on the database: the five new `documents` columns exist and are nullable; `idx_documents_recycle_bin` exists as a partial index; the lifecycle check constraint exists; the routine `purge_soft_deleted_document(uuid)` exists and is executable by the runtime role only.
3. Downgrade one revision → confirm the columns, index, check and routine are gone and the original trigger-function behavior is restored; upgrade again.
4. With one soft-deleted row present, confirm the downgrade pre-check refuses to run.

**Expected**: all steps succeed; revision returns to `0003`.

## 2. Backend quality gates

1. Lint: zero issues.
2. Strict type check over the application package: zero errors.
3. Run the **entire** backend suite.

**Expected**: the 109 pre-existing tests pass **unmodified** (including the immutability, contract-lock and unified-search suites) plus all new Slice 7 unit and integration tests.

## 3. Frontend quality gates (frontend directory)

1. Type check: zero errors.
2. Run the **entire** frontend suite.
3. Offline production build.

**Expected**: the 101 pre-existing tests pass **unmodified** plus all new Slice 7 tests; the build contains zero external CDN URLs and zero new packages.

## 4. Scope-lock verification (repository root)

Run each check; every result must be **empty / unchanged**:

- Differences against `f1faa11` for: `frontend/src/index.css`, `frontend/tailwind.config.ts`, `frontend/package.json`, `frontend/package-lock.json`, `backend/pyproject.toml`, `deploy/`, `specs/001-core-archival-vault/`, closed Slice 1–6 spec folders, `backend/app/api/v1/documents.py`, `backend/app/application/document_service.py`, `backend/app/infrastructure/db/repositories/document_repo.py`, `backend/app/infrastructure/storage/`, `backend/app/domain/ports/storage.py`, `frontend/src/pages/SuperAdminPage.tsx`.
- Differences for **any existing test file** (modified or deleted) must be empty; only **new** test files may appear.
- Text search of the new slice documents and new source/test files for third-party tool or platform names: no matches.
- No visible text, `aria-label` or button name containing «حذف» in the new Vault-surface controls.

## 5. Contract-lock verification

- The generated public schema reports exactly **30 paths / 37 operations**.
- The four `/api/v1/admin/documents/...` lifecycle routes are **absent** from the generated schema but **registered** on the application.
- Neither `/api/v1/documents/{document_id}` nor `/api/v1/documents/{document_id}/versions` exposes a `delete` operation.

## 6. Live end-to-end walkthrough (rebuilt backend and frontend containers)

Personas: Super Admin (`SA`), regular user with `READ`, regular user with `WRITE` who uploaded a document (`UP`), Group Admin (`GA`). Seed: a folder tree `A / B`, a two-version document `DOC-1` in `B`, a second document `DOC-2` in `B` with byte-identical content to `DOC-1`'s latest version.

| # | Actor | Action | Expected |
| :--- | :--- | :--- | :--- |
| 1 | `READ`, `UP`, `GA` | Open Vault table (desktop and mobile width), open inspector, open Group Admin panel | **Zero** lifecycle controls anywhere |
| 2 | `UP` / `READ` / `GA` | Direct API call to each of the four lifecycle routes (also with a malformed body) | Always `403`; matching `AUTHZ_DENIED` rows; no state change |
| 3 | `SA` | Open `DOC-1` in the Vault table and inspector | Danger-styled «انتقال به سطل بازیافت» present; inspector still shows exactly one orange CTA |
| 4 | `SA` | Submit the dialog with a blank reason | Inline alert; **no network request** |
| 5 | `SA` | Submit with a valid reason (from the inspector) | Dialog and inspector close; `DOC-1` gone from list, unified search, Group Admin documents; downloads and version list return `404`; blobs still on disk |
| 6 | `SA` | Rename folder `A` and move folder `B` | Succeeds as before |
| 7 | `SA` | Super Admin panel → Tab 4 → «سطل بازیافت اسناد» (page still shows exactly 4 tabs) | `DOC-1` listed with Jalali `tabular-nums` timestamp, reason, version count, folder path |
| 8 | `SA` | «بازیابی سند» → confirm | Document active again at its original folder; tags equal the **current** path; non-blocking warnings shown (path changed; plus no-group-permission notice when applicable); both versions download with intact SHA-256 |
| 9 | `SA` | Soft delete again, then «امحای دائمی» | Confirm button disabled until exact document number + acknowledgement + reason are provided |
| 10 | `SA` | Confirm the purge immediately (no waiting period) | `DOC-1` rows, version rows and tag bindings gone; its blobs removed; `DOC-2`'s blob and download intact; audit tab still lists every `DOCUMENT_SOFT_DELETED`, `DOCUMENT_RESTORED` and `DOCUMENT_PERMANENTLY_PURGED` event |
| 11 | `SA` | Attempt purge on an active document via API | `409`, nothing lost |
| 12 | Operator | Make audit persistence unavailable, retry steps 5, 8, 10 | `503 AUDIT_UNAVAILABLE`; dark Persian alert; inputs preserved; database and files unchanged |
| 13 | `SA` | Expire the session during a lifecycle call | Credentials cleared from every storage tier; Login page shown |
| 14 | `SA` | Narrow the window to `320px` | No horizontal overflow in table, Recycle Bin and all three dialogs; `Escape` closes only the top dialog |

## 7. Immutability spot-check (database)

- As the runtime role: a raw `DELETE` and a raw `UPDATE` on any `document_versions` row → insufficient-privilege (`42501`).
- As the migration role: a raw `DELETE`/`UPDATE` on a version of an **active** document → `42501`; on a **soft-deleted** document without the purge marker → `42501`.
- Calling the purge routine on an **active** document → refused.
- `audit_logs`: raw `UPDATE`/`DELETE` still blocked for both roles after a purge.

## 8. Acceptance checklist (maps to Success Criteria)

- [ ] `SC-001`: every non-Super-Admin attempt → `403` + audit; zero controls rendered.
- [ ] `SC-002`: soft-deleted documents invisible everywhere; files intact.
- [ ] `SC-003`: restored documents searchable and SHA-256 verified; tags current.
- [ ] `SC-004`: invalid purges lose nothing; valid purge removes rows and owned blobs only; audit intact.
- [ ] `SC-005`: audit failure ⇒ `503`, zero mutation, zero file deletion.
- [ ] `SC-006`: soft delete / restore under 20 s, purge under 30 s in the walkthrough.
- [ ] `SC-007`: 109 + 101 existing tests unmodified and green; token files byte-identical; no overflow at `320px`; all new tests green.
