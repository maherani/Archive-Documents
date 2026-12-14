# Implementation Plan: Archival Vault UI Redesign — Slice 7: Super-Admin-Only Two-Stage Document Deletion

**Branch**: `002-vault-ui-redesign` | **Date**: 2026-12-11 | **Spec**: [spec.md](spec.md)

**Input**: Locked specification `specs/002-vault-ui-redesign/slice-7-super-admin-document-deletion/spec.md` with finalized decisions **`Q1 = A`** (permanent purge is immediately eligible after Stage 1, gated only by dual confirmation + mandatory reason), **`Q2 = A`** (the Recycle Bin is a dedicated subsection inside Tab 4 of `SuperAdminPage`; the page keeps exactly 4 tabs and all 101 frontend tests stay untouched), and **`Q3 = A`** (Restore returns to the original folder with atomic System Tag rebuild and non-blocking warnings; only an unavailable folder blocks with `409 ORIGINAL_FOLDER_UNAVAILABLE`), consuming exclusively the **36 locked `Vault Dark Tokens`**. Baseline: stable Slice 6 commit `f1faa11` (109 backend tests, 101 frontend tests, migration head `0002_unique_group_admin_per_user`).

> Companion artifacts: [research.md](research.md) · [data-model.md](data-model.md) · [quickstart.md](quickstart.md) · [contracts/document-lifecycle-admin-delta.yaml](contracts/document-lifecycle-admin-delta.yaml). `tasks.md` is intentionally **not** created in this phase.

---

## Summary

Slice 7 adds a **Super-Admin-only, two-stage, fully audited document disposal lifecycle** without weakening any existing guarantee:

1. **Stage 1 — Soft Delete / Recycle Bin / Restore (`D2`, `Q2 = A`, `Q3 = A`)**: a mandatory-reason soft delete flips the document to `SOFT_DELETED`. Because every existing active query already filters `deleted_at IS NULL`, the document vanishes from listings, unified/advanced search, Group Admin oversight, metadata, versions, uploads, moves and both downloads with **zero edits** to those code paths, while rows and physical blobs stay intact. A Recycle Bin subsection inside Tab 4 lists soft-deleted documents (Jalali timestamps, `tabular-nums`) and offers **«بازیابی سند»** (restore to the original folder, atomic tag rebuild, non-blocking warnings).
2. **Stage 2 — Controlled Permanent Purge (`D3`, `Q1 = A`)**: **«امحای دائمی»** requires typing the exact document number, an irreversible-destruction acknowledgement, and a reason. The server verifies `SOFT_DELETED`, exact confirmation and the reason, then — in **one transaction with the audit record** — calls a guarded database routine that removes `documents.latest_version_id → document_versions → documents` (tags cascade). Only **after commit** are physical blobs unlinked, through a reference-checked deletion plan.
3. **Absolute `SUPER_ADMIN` exclusivity (`D1`)**: a guard dependency runs `require_super_admin` **before body parsing and before any document lookup** (non-admins always get `403` + `AUTHZ_DENIED`, never `404`/`422`); the UI renders zero lifecycle controls for everyone else.
4. **Fail-closed immutable audit (`D4`)**: `DOCUMENT_SOFT_DELETED`, `DOCUMENT_RESTORED`, `DOCUMENT_PERMANENTLY_PURGED` are written in the mutation transaction (`503 AUDIT_UNAVAILABLE` rolls everything back and deletes no file); audit rows reference documents without a foreign key and therefore survive purge untouched.
5. **Lock preservation (`D5`)**: hidden `/api/v1/admin/documents/...` routes keep the generated schema at **30 paths / 37 operations**; the immutability trigger keeps raising `42501` for every raw `UPDATE`/`DELETE`, so all **109 backend** and **101 frontend** tests pass unmodified.

---

## Locked Visual Design Mapping (Exclusive Consumption of the 36 Existing `Vault Dark Tokens`)

No edit to `frontend/src/index.css` or `frontend/tailwind.config.ts`. Every new surface uses existing CSS custom properties only.

| Slice 7 visual role | Token(s) | Rule |
| :--- | :--- | :--- |
| Stage 1 trigger (table, card, inspector) | `--vault-semantic-danger`, `--vault-semantic-danger-tint`, `--vault-border-divider` | Danger-tint secondary style; **never** `.vault-cta-orange`; label «انتقال به سطل بازیافت» (no «حذف») |
| Danger modal primary button («تأیید انتقال به سطل», «امحای دائمی نهایی») | `--vault-semantic-danger` fill, `--vault-workspace-text-primary` text | Via `DarkModalShell` `submitVariant="danger"`; disabled style via `submitDisabled` |
| Restore confirmation primary button | `--vault-accent-orange-start/end` (existing CTA class) | Modal-only (not present in the DOM during locked Tab 4 assertions) |
| Recycle Bin section surfaces | `--vault-surface-primary`, `--vault-surface-table-header`, `--vault-surface-elevated`, `--vault-surface-active-pill` | Reuses existing admin table primitives |
| Dividers and borders | `--vault-border-divider` | `1px` structural lines |
| Text hierarchy | `--vault-workspace-text-primary/secondary/muted` | Persian RTL, self-hosted font only |
| Non-blocking restore warnings | `--vault-semantic-warning`, `--vault-semantic-warning-tint` | Existing warning banner (not `role="alert"`) |
| Success / error feedback | `--vault-semantic-success*`, `--vault-error-*`, `--vault-semantic-danger-tint` | Existing banners and inline alerts |
| Focus ring | `--vault-accent-orange-start` | Existing `.vault-focus-ring` |
| Jalali timestamps and counts | existing `.tabular-cell` (`tabular-nums`), `dir="ltr"` | Persian digits via existing utilities |

Layout rules: Persian RTL; zero horizontal overflow down to `320px` (tables stay inside the existing horizontally scrollable shell, modals keep `max-h` scrolling body); max **one** orange CTA per view; new icons are two additive offline inline SVGs (`TrashBinIcon`, `RestoreIcon`) in `WorkspaceIcons.tsx`.

---

## Technical Context

**Language/Version**: Existing strictly typed backend (async, strict type checking, lint-clean) and existing strictly typed frontend (`strict`, `noUnusedLocals`, `noUnusedParameters`). No runtime or compiler upgrade.

**Primary Dependencies**: **Zero** new backend packages and **zero** new frontend packages (`backend/pyproject.toml`, `frontend/package.json`, `frontend/package-lock.json` byte-identical).

**Storage**: Existing relational schema; one additive migration `0003_document_lifecycle` (nullable columns on `documents`, one check, one partial index, one replaced trigger function, one guarded routine). Local isolated blob storage unchanged (no edit to the storage port or adapter).

**Testing**: Existing backend suite (109) + existing frontend suite (101) **unmodified**, plus new standalone suites (see Test Strategy). Lint, strict type check, frontend typecheck and offline production build must stay clean.

**Target Platform**: Existing isolated container deployment (`deploy/` untouched). Migration `0003` is applied by the existing migration step; the backend and frontend containers are rebuilt for browser verification.

**Project Type**: Full-stack standalone enterprise archival web application (`backend/` + `frontend/`).

**Performance Goals**: Recycle Bin page of 20 items < 2 s p95 (served by `idx_documents_recycle_bin`); soft delete / restore < 1 s p95; purge bounded by version count plus unlink time; user-visible target `SC-006` (soft delete or restore < 20 s end-to-end, purge < 30 s).

**Constraints**:
- Zero changes to `deploy/`, `specs/001-core-archival-vault/`, closed Slice 1–6 documents, `frontend/src/index.css`, `frontend/tailwind.config.ts`, `backend/pyproject.toml`, `frontend/package.json`, `frontend/package-lock.json`, the storage port/adapter, `document_service.py`, `document_repo.py`, `documents.py`, `authorization.py`, `system_tag_repo.py`, `audit_repo.py`, `errors.py`, `SuperAdminPage.tsx`, `App.tsx`, and **every existing test file**.
- Zero third-party tool or platform references in code, copy, or documentation.
- The planning request mentioned `admin_governance.py`; **that module does not exist** (see research R-07). The new single-purpose router `admin_document_lifecycle.py` is used instead.

**Scale/Scope**: 5 existing backend files edited (additively) + 1 new migration + 5 new backend modules + 2 new backend test files; 6 existing frontend files edited (additively) + 3 new frontend modules + 2 new frontend test files.

---

## Constitution Check

*GATE: evaluated pre-design and re-verified post-Phase 1 against `.specify/memory/constitution.md` (`v1.1.0`).*

| Principle | Gate | Status | Evidence |
| :--- | :--- | :--- | :--- |
| **I. Architectural Independence** | Custom core, no external platform dependency | **PASS** | Lifecycle service, repository, guarded database routine, UI components and helpers are all in-house; nothing external is introduced. |
| **II. Isolation, Contract Boundaries & Data Lifecycle Integrity** | Isolated runtime, versioned contracts, controlled disposal supported | **PASS** | Directly delivers the constitutional "retention … and controlled disposal" capability; contract delta recorded slice-locally; frozen `openapi.yaml` and `deploy/` byte-identical; generated schema stays **30 paths / 37 operations** (hidden routes); blob removal strictly post-commit. |
| **III. Standard, Stable, Lock-In-Free Stack** | No unnecessary dependency | **PASS** | **0** new packages (backend or frontend), **0** external CDN links, **0** new CSS variables; index/theme files byte-identical to `f1faa11`; storage port and adapter unchanged. |
| **IV. Enterprise Security, Authentication & Auditability (NON-NEGOTIABLE)** | Server-side RBAC, Default Deny, strict validation, fail-closed audit, no sensitive logging | **PASS** | `D1`: guard dependency → `403` before body/lookup (no existence probing); non-admins also get zero UI. `D4`: every mutation audited in-transaction (`503` rolls back, no file removed); refusals audited; reasons pass the existing redaction validator; `AuditSafeDetails` stays `extra="forbid"`; `audit_logs` append-only trigger and `SELECT, INSERT`-only grant untouched. Reason/note/confirmation validated both client-side and server-side. |
| **V. Strict Spec-Driven Development (NON-NEGOTIABLE)** | Full traceability to the approved spec, no scope drift | **PASS** | Traceability matrix in [data-model.md](data-model.md) §8 maps every `FR-001`–`FR-013`, `SC-001`–`SC-007`, `Q1`–`Q3` to a design anchor and a verifying test. Out-of-scope items (folder deletion, bulk deletion, per-version deletion, auto-purge, audit pruning) are untouched. |
| **VI. Incremental Execution & Mandatory Testing** | Scope-appropriate tests and full regression protection | **PASS** | All 109 + 101 existing tests unmodified; new suites cover `D1`–`D5`; implementation will proceed phase-by-phase with human approval gates. |
| **VII. Code Transparency & Synchronized Documentation** | Rationale comments; state sync | **PASS** | Rationale for the guarded routine, transaction-local marker, post-commit cleanup, reactivate-then-rebuild ordering and guard-first body parsing is recorded in research and will be commented in code; `PROJECT_STATE.md` is updated at the implementation commit (not in this phase). |

**Security & Audit Verification Gate (Workflow Gate 4, planned)**: server-side authorization on every new path ✔ · input validation ✔ · Default Deny ✔ · no hard-coded secrets ✔ · audit coverage without sensitive data ✔.

**Gate Decision**: **PASSED** (pre-design and post-Phase 1). No violations; no complexity waiver required beyond the single justified database routine (see Complexity Tracking).

### Complexity Tracking

| Introduced complexity | Why necessary | Simpler alternative rejected because |
| :--- | :--- | :--- |
| Guarded owner-privilege purge routine + replaced trigger function (migration `0003`) | `D3` requires physically removing version rows while the locked tests require raw `UPDATE`/`DELETE` to keep failing with `42501` | Granting `DELETE` to the runtime role, dropping the trigger, or cascading deletes all break the locked assertions or least privilege (research R-01). |
| Path snapshot column | Restore must detect a renamed/moved original folder (`Q3 = A` warning) | Comparing live tag labels cannot detect renames (labels are shared rows updated in place). |

---

## Architecture & Project Structure

### Documentation (this feature)

```text
specs/002-vault-ui-redesign/slice-7-super-admin-document-deletion/
├── spec.md                                       # Locked & clarified specification (not edited in Plan)
├── plan.md                                       # This file
├── research.md                                   # Phase 0 decisions R-01…R-11
├── data-model.md                                 # Phase 1 schema, state machine, contracts, UI state
├── quickstart.md                                 # Phase 1 validation runbook
├── contracts/
│   └── document-lifecycle-admin-delta.yaml       # Slice-local hidden-route contract delta
└── tasks.md                                      # Phase 2 output — NOT created in Plan
```

### Backend request pipeline

```text
POST /api/v1/admin/documents/{id}/soft-delete | /restore | /permanent-purge     GET /api/v1/admin/documents/recycle-bin
  │
  ├── api/v1/admin_document_lifecycle.py  [NEW, router include_in_schema=False, NO typed body params]
  │     ├── guard dependency: get_current_actor ─▶ authz.require_super_admin(denied_action=ADMIN_DOCUMENT_*, target=path doc id)
  │     │        (raw path param only; non-admin ⇒ 403 + AUTHZ_DENIED before body parsing or lookup)
  │     └── handler: read + validate JSON AFTER the guard (schemas_document_lifecycle) ⇒ service call
  │
  ├── application/document_lifecycle_service.py  [NEW]
  │     ├── soft_delete / list_recycle_bin / restore / permanent_purge
  │     ├── re-asserts is_super_admin silently (defense in depth)
  │     ├── ONE transaction per mutation: FOR UPDATE lock ─▶ change ─▶ record_in_transaction ─▶ commit
  │     └── post-commit blob cleanup (purge only): plan ─▶ delete_blob per blob, errors isolated
  │
  ├── domain/document_lifecycle.py  [NEW, PURE, ZERO-DB]
  │     ├── normalize_reason / normalize_note (trim, 1..500) · confirmation_matches (exact after trim)
  │     ├── build_path_snapshot(labels) · derive_restore_warnings(...)
  │     └── plan_blob_deletion(candidates, referenced_keys, referenced_digests, deduplicates_by_digest)
  │
  ├── infrastructure/db/repositories/document_lifecycle_repo.py  [NEW]
  │     ├── get_for_update_including_deleted · list_soft_deleted_paginated (joins folder + deleting user, version count)
  │     ├── list_versions_for_purge · call_purge_routine(document_id) ─▶ SELECT purge_soft_deleted_document(:id)
  │     ├── count_group_grants_covering_folder · referenced_storage_keys / referenced_digests (post-commit)
  │     └── reuses SystemTagRepository.rebuild_document_system_tags_for_document + list_document_tag_rows,
  │         FolderRepository.get_by_id, AuditService (unchanged)
  │
  └── alembic/versions/0003_document_lifecycle.py  [NEW]  (see data-model §1)
```

Edits to existing backend files are strictly additive:
`domain/models.py` (enum member + 3 audit action members) · `application/audit_service.py` (5 optional allowlisted fields) · `infrastructure/db/orm_models.py` (5 nullable columns, check, partial index, docstring counts) · `api/v1/router.py` (include the new router).

### Frontend structure

```text
frontend/src/
  ├── api/client.ts                       [EDIT, additive] types + 4 methods + 3 Persian 409 mappings
  ├── utils/documentLifecycle.ts          [NEW, pure]       gating, validation, purge-confirmation, warning copy
  ├── components/
  │     ├── DarkModalShell.tsx            [EDIT, additive]  submitVariant, submitDisabled (defaults reproduce current markup)
  │     ├── DocumentLifecycleModals.tsx   [NEW]             soft-delete / restore / purge dialogs
  │     ├── DocumentInspectorDrawer.tsx   [EDIT, additive]  optional onRequestSoftDelete + Super-Admin-only danger button (details tab)
  │     ├── VaultDocumentsTable.tsx       [EDIT, additive]  optional onOpenSoftDelete + Super-Admin-only trigger (desktop + cards)
  │     ├── WorkspaceIcons.tsx            [EDIT, additive]  TrashBinIcon, RestoreIcon
  │     └── admin/
  │           ├── SuperAdminRecycleBinSection.tsx [NEW]     table, states, pagination, restore + purge flows
  │           └── SuperAdminGovernanceTab.tsx     [EDIT, additive] mount the section as the last block of Tab 4
  └── pages/VaultPanelPage.tsx            [EDIT, additive]  softDeletingDoc state, modal mount, handlers, hasStackedModal
```

`SuperAdminPage.tsx` and `App.tsx` are **not edited** (`Q2 = A`: still exactly 4 tabs).

---

## Planned File Matrix

### New files

| File | Purpose |
| :--- | :--- |
| `backend/alembic/versions/0003_document_lifecycle.py` | Additive columns, check, partial index, replaced trigger function, guarded purge routine + grants; reversible with a soft-deleted-rows pre-check |
| `backend/app/domain/document_lifecycle.py` | Pure validation, snapshot, warning and blob-plan logic |
| `backend/app/infrastructure/db/repositories/document_lifecycle_repo.py` | Lifecycle queries and routine invocation |
| `backend/app/application/document_lifecycle_service.py` | Transactional orchestration, audit, post-commit cleanup |
| `backend/app/api/v1/schemas_document_lifecycle.py` | Request/response models |
| `backend/app/api/v1/admin_document_lifecycle.py` | Hidden Super-Admin router + guard dependency |
| `backend/tests/unit/test_slice7_document_lifecycle_domain.py` | Pure unit suite |
| `backend/tests/integration/test_slice7_document_lifecycle.py` | Live-database integration suite |
| `frontend/src/utils/documentLifecycle.ts` | Pure helpers |
| `frontend/src/components/DocumentLifecycleModals.tsx` | Three lifecycle dialogs |
| `frontend/src/components/admin/SuperAdminRecycleBinSection.tsx` | Recycle Bin subsection |
| `frontend/src/__tests__/document_lifecycle_utils.test.ts` | Pure helper tests |
| `frontend/src/__tests__/document_lifecycle.test.tsx` | Component/flow tests |

### Existing files to edit (additive only)

`backend/app/domain/models.py` · `backend/app/application/audit_service.py` · `backend/app/infrastructure/db/orm_models.py` · `backend/app/api/v1/router.py` · `frontend/src/api/client.ts` · `frontend/src/components/DarkModalShell.tsx` · `frontend/src/components/DocumentInspectorDrawer.tsx` · `frontend/src/components/VaultDocumentsTable.tsx` · `frontend/src/components/WorkspaceIcons.tsx` · `frontend/src/components/admin/SuperAdminGovernanceTab.tsx` · `frontend/src/pages/VaultPanelPage.tsx` · `PROJECT_STATE.md` (only in the implementation commit) · this slice's `tasks.md` (created in the Tasks phase, ticked during Implement).

### Locked — MUST NOT change

- `specs/001-core-archival-vault/**`, closed Slice 1–6 documents, `.specify/memory/constitution.md`
- `deploy/**`, `backend/pyproject.toml`, `backend/alembic/versions/0001_*.py`, `0002_*.py`, `backend/alembic.ini`
- `frontend/src/index.css`, `frontend/tailwind.config.ts`, `frontend/package.json`, `frontend/package-lock.json`
- `backend/app/api/v1/documents.py`, `application/document_service.py`, `infrastructure/db/repositories/document_repo.py`, `audit_repo.py`, `system_tag_repo.py`, `domain/authorization.py`, `domain/ports/storage.py`, `infrastructure/storage/local_isolated.py`, `api/errors.py`, `api/deps.py`
- `frontend/src/pages/SuperAdminPage.tsx`, `frontend/src/App.tsx`, `frontend/src/utils/vaultPermissions.ts`
- **All existing test files** (all 109 backend tests and all 101 frontend tests, including `test_foundational_security_and_bootstrap.py`, `test_us6_openapi_and_security_redlines.py`, `test_us3_documents_contract.py`, `test_slice6_unified_search.py`, `document_inspector_drawer.test.tsx`, `admin_panels_redesign.test.tsx`, `vault_workspace_shell.test.tsx`)

---

## Locked-Assertion Risk Register

| # | Locked assertion | Risk | Mitigation (verified by design) |
| :--- | :--- | :--- | :--- |
| 1 | Raw `UPDATE`/`DELETE` on `document_versions` → `42501` (runtime and migration role) | Replacing the trigger function could relax it | Only a marker-matched `DELETE` on a `SOFT_DELETED` parent passes; no new table grant; new test re-asserts both roles on active **and** soft-deleted rows |
| 2 | 30 paths / 37 operations; no `delete` on `/documents/{id}` and `/versions` | New routes appear in the schema | Router `include_in_schema=False`; no `DELETE` verb; new test asserts counts and hidden-but-registered routes |
| 3 | No button named `/حذف/` for Super Admin (table, cards, inspector); one `.vault-cta-orange` in inspector | New Super-Admin button breaks them | Label «انتقال به سطل بازیافت» (no «حذف»); danger tokens only; new test asserts presence for Super Admin and absence of «حذف» and extra orange |
| 4 | `SuperAdminPage` has exactly 4 tabs; Tab 4 has exactly one orange CTA | Recycle Bin as a tab/with orange CTA breaks them | `Q2 = A` subsection, zero orange CTAs, `SuperAdminPage.tsx` untouched |
| 5 | Partial mock clients lack new methods | Calls throw in locked tests | `typeof client.<method> === "function"` guards; empty state without request |
| 6 | `computeInspectorCapabilities` structural comparisons | Adding a field breaks `toEqual` | Function untouched; gating via new pure helper |
| 7 | Tab 4 uses exact-name button queries («تأیید», «لغو مجوز», «انتقال سند») | Name collisions | New labels are distinct («بازیابی سند», «امحای دائمی», modal labels differ) and the table renders only when items exist |
| 8 | Direct `DocumentORM(...)` construction in locked tests | New required column breaks inserts | All five columns nullable/default-less; check satisfied by legacy defaults |
| 9 | `role="alert"` queries in admin flows | New permanent alert breaks `findByRole("alert")` | Empty state and warnings are not alerts; alerts only on actual errors |
| 10 | Existing fixtures truncate with `CASCADE` | New FKs interfere | FKs target `users` only (already truncated together) |

---

## Test Strategy (new files only — zero edits to existing tests)

### Backend — `test_slice7_document_lifecycle_domain.py` (pure unit)
Reason/note normalization (blank, whitespace-only, 500 vs 501 chars, trimming) · exact confirmation (no case-fold, no substring, trim only) · path snapshot and warning derivation · blob deletion plan (key still referenced, digest still referenced only when the adapter deduplicates, empty/duplicate candidates, retained vs deleted partition).

### Backend — `test_slice7_document_lifecycle.py` (live database)
1. **`D1` matrix**: READ user, WRITE uploader, Group Admin × all four endpoints → `403` + `AUTHZ_DENIED`; malformed JSON and malformed id from non-admins → still `403`; unauthenticated → `401`; target document/files untouched.
2. **Stage 1 isolation**: after soft delete, absent from list, unified `q`, advanced filters, Group Admin documents, get, versions, metadata patch, new version, move, latest/historical download (`404`), totals exclude it; all blobs still on disk; `DOCUMENT_SOFT_DELETED` recorded.
3. **Stage 1 validation/conflicts**: blank/over-length reason `422`; double soft delete `409`; unknown id `404` (Super Admin).
4. **Recycle Bin listing**: order, pagination, joined fields, listing audit, non-admin `403`.
5. **Restore**: success, versions download with SHA-256 verification, tags equal the current path after an interim rename and an interim move (reactivate-then-rebuild order), `FOLDER_PATH_CHANGED` and `FOLDER_HAS_NO_GROUP_PERMISSIONS` warnings, `DOCUMENT_RESTORED` recorded.
6. **Restore guards**: active document `409`; unavailable folder `409 ORIGINAL_FOLDER_UNAVAILABLE` with zero mutation.
7. **Purge preconditions**: active `409`; wrong confirmation `422`; blank reason `422` — zero rows/files lost.
8. **Purge success**: rows in `documents`, `document_versions`, `document_system_tags` gone; document's blobs removed; a separate document with byte-identical content keeps its own blob and downloads intact; earlier audit rows and `DOCUMENT_PERMANENTLY_PURGED` intact; immediate purge after Stage 1 (`Q1 = A`).
9. **Post-commit cleanup resilience**: already-missing blob and injected unlink failure still return success with counts and a committed purge.
10. **Fail-closed matrix**: injected audit failure on soft delete, restore, purge, listing → `503`, database state and files unchanged.
11. **Immutability preserved**: raw `UPDATE`/`DELETE` on active and on soft-deleted versions fail with `42501` for both roles; routine refuses active documents.
12. **Schema**: new columns nullable, partial index present, check enforced, migration head `0003`.
13. **Contract lock**: generated schema is still 30/37; new routes absent from it yet registered; no `delete` on documents/versions paths.
14. **Concurrency**: restore vs purge and upload vs soft delete serialize deterministically.

### Frontend — `document_lifecycle_utils.test.ts` + `document_lifecycle.test.tsx`
Gating helper truth table · reason validation (zero requests when invalid) · purge confirmation gating · zero lifecycle controls for READ, WRITE-uploader and Group Admin across table, mobile cards and inspector · Super Admin sees the danger trigger (not orange, no «حذف») · stacked modal Escape closes only the modal · success flow refreshes list and closes inspector · `401` clears both storage tiers · `503` shows the dark Persian alert and preserves input · `SuperAdminPage` still renders exactly 4 tabs and the Recycle Bin inside Tab 4 · Jalali `tabular-nums` timestamps · Restore warnings banner · purge dialog disabled-until-satisfied · `DarkModalShell` default markup unchanged · client endpoint paths/bodies and the three Persian `409` messages · partial-mock empty state without requests.

**Targets** (final counts recorded at Implement): backend ≥ 109 + ~30 new; frontend ≥ 101 + ~28 new; locked tests pass with zero modification.

---

## Phased Delivery Outline (for the later Tasks step)

1. **Foundation (backend data)**: migration `0003`, ORM sync, enum/audit additions, pure domain module + unit tests.
2. **Backend lifecycle**: repository, service, router + guard, schemas, router registration, integration tests, contract-lock tests.
3. **Frontend foundation**: client additions, pure helpers, `DarkModalShell` variants, icons.
4. **Frontend flows**: lifecycle modals, Vault page wiring (table + inspector trigger), Recycle Bin subsection in Tab 4.
5. **Verification**: lint, strict type checks, both full suites, offline production build, byte-identity checks on locked files, rebuilt containers, live browser walkthrough, `PROJECT_STATE.md` sync at commit.

Each phase ends with a human approval gate (Constitution Principle VI).

---

## Post-Design Re-evaluation

Re-checked after Phase 1: no new dependency, no token change, no `deploy/` change, no public-schema change, no weakening of `42501` guarantees, `D1`–`D5` and `Q1`–`Q3` all anchored. **Gate: PASSED.** Ready for `/speckit-tasks` after explicit approval.
