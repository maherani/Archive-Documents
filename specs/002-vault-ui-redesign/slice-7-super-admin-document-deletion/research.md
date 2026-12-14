# Phase 0 Research: Slice 7 — Super-Admin-Only Two-Stage Document Deletion

**Branch**: `002-vault-ui-redesign` | **Date**: 2026-12-11 | **Spec**: [spec.md](spec.md) | **Baseline**: stable Slice 6 commit `f1faa11`

> Scope: resolves every design unknown behind decisions `D1`–`D5`, `Q1 = A`, `Q2 = A`, `Q3 = A`. All findings come from **read-only** inspection of the real code at `f1faa11`. No external design reference was consulted; the visual basis is the 36 locked `Vault Dark Tokens`.

---

## R-01 — Preserving the immutability lock while allowing a controlled purge (`D3`, FR-008)

**Observed facts** (`backend/alembic/versions/0001_initial_core_vault.py`, locked test `test_foundational_security_and_bootstrap.py::test_document_versions_immutability_trigger_blocks_update_and_delete`):
- `trg_document_versions_immutable` is a `BEFORE UPDATE OR DELETE ... FOR EACH ROW` trigger raising `SQLSTATE 42501` for every row operation.
- The runtime database role holds only `SELECT, INSERT` on `document_versions` (no `UPDATE`, no `DELETE`).
- The locked test asserts that a raw `UPDATE` and a raw `DELETE` against an **active** version raise an insufficient-privilege error for **both** the runtime role (privilege failure) and the migration role (trigger failure).
- `document_versions.document_id` is `ON DELETE RESTRICT`; `documents.latest_version_id` is a deferrable foreign key without a delete action; `document_system_tags` cascades from `documents`.

**Decision**: Migration `0003` introduces **one** guarded database routine, `purge_soft_deleted_document(p_document_id uuid) RETURNS integer`, defined with owner-privilege execution (`SECURITY DEFINER`), a pinned `search_path`, and `EXECUTE` granted **only** to the runtime role (revoked from everyone else). The routine:
1. Re-verifies inside the database that the document is `SOFT_DELETED` (locks the row with `FOR UPDATE`); otherwise raises a dedicated exception.
2. Publishes a **transaction-local** marker (`set_config('archive.purge_document_id', <uuid>, true)`).
3. Clears `documents.latest_version_id`, deletes the document's `document_versions` rows, then deletes the `documents` row (`document_system_tags` cascades).
4. Returns the number of deleted version rows and clears the marker.

The existing trigger function `prevent_document_version_mutation()` is replaced (same trigger object, same name, same `42501` error code and message prefix) with a body that allows **only** a `DELETE` whose `OLD.document_id` equals the transaction-local marker **and** whose parent document is currently `SOFT_DELETED`. Every `UPDATE`, every `DELETE` on an active document, and every `DELETE` without the marker still raises `42501`.

**Why the locked test stays green, unmodified**:
- Runtime-role raw `DELETE`/`UPDATE`: still fails on missing table privilege (`42501`) — the runtime role is **not** granted `DELETE` on `document_versions`; it can only reach deletion through the routine.
- Migration-role raw `DELETE`/`UPDATE` on an active version: trigger fires, marker absent and document `ACTIVE` → `42501`.
- Neither branch of the locked test touches a `SOFT_DELETED` document.

**Trust boundary (documented, not hidden)**: the routine cannot identify the human actor; authorization stays server-side (`require_super_admin` as the first step of every request). The database-side guarantees are: only `SOFT_DELETED` documents, only through the routine, only for the runtime role. The migration/owner role can already disable any trigger, so it is outside the application threat boundary.

**Alternatives rejected**:
| Alternative | Why rejected |
| :--- | :--- |
| Grant `DELETE` on `document_versions` to the runtime role and relax the trigger | Breaks the locked runtime-role privilege assertion and widens the blast radius to every code path. |
| Drop and recreate the trigger around the purge | Requires DDL privileges at runtime; non-atomic exposure window; violates least privilege. |
| `ON DELETE CASCADE` from `documents` to `document_versions` | Still blocked by the row trigger; removes the `RESTRICT` safety net for all documents. |
| Soft-delete forever (never remove rows) | Violates `D3` (controlled disposal is a constitutional lifecycle capability). |
| Session-level marker set from application code | A session-wide marker can leak across pooled connections; the transaction-local marker (third argument `true`) cannot. |

---

## R-02 — Additive schema that cannot break any locked test (`D2`, FR-003/006)

**Observed facts**: `DocumentORM` already has `lifecycle_status` (default `'ACTIVE'`) and `deleted_at`. Locked tests construct `DocumentORM(...)` directly with only the legacy fields; `clean_db` truncates tables with `CASCADE`.

**Decision**: add only **nullable, default-less** columns plus one consistency check and one partial index:
- `deleted_by_user_id uuid NULL` → `users.id` (`RESTRICT`)
- `deletion_reason text NULL`
- `deleted_folder_path_snapshot text NULL` (root-first folder path at Stage 1; enables rename/move detection at Restore)
- `restored_at timestamptz NULL`
- `restored_by_user_id uuid NULL` → `users.id` (`RESTRICT`)
- Check `lifecycle_status IN ('ACTIVE','SOFT_DELETED')` **and** `(lifecycle_status = 'SOFT_DELETED') = (deleted_at IS NOT NULL)`
- Partial index `idx_documents_recycle_bin (deleted_at DESC, id) WHERE deleted_at IS NOT NULL`

All existing rows are `ACTIVE` with `deleted_at IS NULL`, so the check validates cleanly; every legacy `DocumentORM(...)` construction satisfies it. The audit table is untouched (`action_type` is free text without a check constraint, so new action names need no migration). Table-level runtime grants already cover new columns.

**Rejected**: separate `recycle_bin` table (would duplicate metadata, break `document_versions` FK semantics, and require moving rows between tables atomically); storing the reason only in `audit_logs` (the Recycle Bin must display it without scanning the audit stream).

---

## R-03 — Why a Stage 1 soft delete already isolates the document everywhere (`D2`, FR-004)

**Observed facts**: every active-path query already filters `deleted_at IS NULL`:
- `document_repo.py`: `get_by_id`, `get_by_id_for_update`, `_build_metadata_and_tag_filters` (listing, unified search, advanced filters; both Super Admin and authorized-user paths).
- `audit_repo.py::query_group_scoped_documents` (Group Admin oversight).
- `system_tag_repo.py` (re-tagging skips soft-deleted documents).
- Service paths for metadata view/edit, version list, version upload, move, and both downloads all start from `DocumentRepository.get_by_id*`, so they already return `404` for a soft-deleted document; `upload_new_version` already re-checks under `FOR UPDATE` and discards the staged upload.

**Decision**: **no edit** to `document_service.py`, `document_repo.py`, `documents.py`, `audit_repo.py` or `system_tag_repo.py`. Stage 1 only has to set `deleted_at` + `lifecycle_status`. The new lifecycle repository adds separate `*_including_deleted` queries used exclusively by the new Super-Admin service.

**Race note**: `update_metadata` does not lock the row; a concurrent soft delete can interleave, but the metadata update only writes its own columns and never touches lifecycle columns, so the soft-delete state is never overwritten. Documented, covered by a concurrency test.

---

## R-04 — Restore ordering trap: tag rebuild skips soft-deleted rows (`Q3 = A`, FR-006)

**Observed fact**: `SystemTagRepository.rebuild_document_system_tags_for_document` filters `DocumentORM.deleted_at.is_(None)`. Calling it before the document is reactivated would silently insert **zero** tags.

**Decision (mandatory order)**: lock row → validate → set `ACTIVE`, clear soft-delete columns, set `restored_*` → `flush` → rebuild `document_system_tags` → compute warnings → audit → commit. A dedicated test asserts the restored document has the tags of its **current** folder path after an interim rename and an interim move.

**Warning derivation without extra stored state**:
- `FOLDER_PATH_CHANGED`: compare the root-first labels after rebuild to `deleted_folder_path_snapshot` captured at Stage 1 (a rename of any ancestor or a move changes the joined path).
- `FOLDER_HAS_NO_GROUP_PERMISSIONS`: count grants in `group_folder_permissions` over the folder's `folder_closure` ancestors (including itself); zero → non-Super-Admin users cannot see the document until grants exist (Super Admin always can).
- Hard stop `409 ORIGINAL_FOLDER_UNAVAILABLE`: `FolderRepository.get_by_id` returns `None` (folder absent or carries a non-null `deleted_at`). Folders cannot be deleted through the API today; the guard is defensive.

---

## R-05 — Physical file cleanup after commit (`D3`, FR-008)

**Observed facts**: `LocalIsolatedStorageBackend` stores one blob per version at `blobs/<h0:2>/<h2:4>/<version_id>`; `storage_key` is unique; `delete_blob` is idempotent (`unlink(missing_ok=True)`) and validates the key format. `sha256_digest` is an integrity attribute, not a content address — identical files in two documents occupy two distinct physical files today.

**Decision**:
1. Before the purge routine runs, the service snapshots `(version_id, storage_key, sha256_digest)` for the document's versions inside the locked transaction.
2. The routine, the audit insert and the commit form **one** transaction. Any audit failure rolls back the whole purge and **no file is touched**.
3. Only after a successful commit does the service compute a **deletion plan** (pure function in the domain module): a blob is deleted unless a surviving `document_versions` row still references its `storage_key`; and, only when the storage adapter advertises content-addressed deduplication (`deduplicates_by_digest`, read defensively with a `False` default), also unless a surviving row shares its `sha256_digest`.
4. Each blob is unlinked independently; an unexpected I/O error is caught, logged through the existing redaction filter, counted in the response, and never rolls back the committed audit trail. A missing file is success.

**Result**: zero edits to the storage port or `local_isolated.py`; the guard is future-proof for deduplicating adapters. A commit-then-crash window can leave an orphan blob (never an orphan row or a missing audit); this is the safe failure direction for archival disposal and is documented as a known operational note (an offline orphan sweep is out of scope).

**Rejected**: deleting files inside the transaction (a later rollback would destroy data permanently while the rows survive); renaming blobs to a trash directory (adds a second lifecycle and storage-layout change with no spec requirement).

---

## R-06 — Strict "403 before anything" even for malformed requests (`D1`, FR-001)

**Observed facts**: existing handlers declare request bodies as typed parameters; the framework parses/validates the body **before** dependencies run for syntactically invalid JSON, so a non-Super-Admin could receive `422` (and no audit row) instead of `403`. `AuthorizationService.require_super_admin` already writes the fail-closed `AUTHZ_DENIED` audit row and raises the `403` error.

**Decision**: the new router depends on a **guard dependency** (`get_current_actor` → `require_super_admin`) and declares **no typed body parameter**; request JSON is read and validated by the handler **after** the guard succeeds, mapping validation failures to the standard `422 VALIDATION_ERROR` envelope. The guard reads `document_id` from the raw path parameters, so even a malformed identifier yields `403` for non-Super-Admins. The service additionally re-asserts `is_super_admin` silently (defense in depth).

---

## R-07 — Contract lock `30 paths / 37 operations` (FR-012)

**Observed facts**: the locked contract tests compare the generated schema with the frozen `specs/001-core-archival-vault/contracts/openapi.yaml`; Slice 5 already uses `include_in_schema=False` for an additive Super-Admin route. A path whose operations are all hidden is omitted from the generated schema.

**Decision**: new router `/api/v1/admin/documents/...` declared with `include_in_schema=False`:
- `POST /admin/documents/{document_id}/soft-delete`
- `GET /admin/documents/recycle-bin`
- `POST /admin/documents/{document_id}/restore`
- `POST /admin/documents/{document_id}/permanent-purge`

No `DELETE` verb anywhere; no edit to `/documents/{document_id}` or `/documents/{document_id}/versions`; the existing `PATCH /admin/documents/{document_id}/move` operation is unchanged and remains the only generated operation under that prefix. The slice-local delta is recorded in [contracts/document-lifecycle-admin-delta.yaml](contracts/document-lifecycle-admin-delta.yaml) (a governance artifact, not loaded by tests).

Note: the planning request referenced an `admin_governance.py` module. **No such file exists**; Super-Admin governance routes live in `folders.py`, `permissions.py`, `folder_requests.py`, `admin_users.py`, `admin_groups.py` and the move route in `documents.py`. A new, single-purpose router module is the least invasive choice.

---

## R-08 — Audit event design (`D4`, FR-009)

- New `AuditActionType` members: `DOCUMENT_SOFT_DELETED`, `DOCUMENT_RESTORED`, `DOCUMENT_PERMANENTLY_PURGED`. Recycle Bin listing reuses `DOCUMENT_LIST_SEARCH` with an explicit `detail_note`; non-Super-Admin refusals reuse `AUTHZ_DENIED`.
- Mutations use `record_in_transaction` (same transaction as the change; failure → rollback → `503`). Listing and refused/conflicting attempts use `record_and_commit` before responding.
- `AuditSafeDetails` keeps `extra="forbid"`; it gains five additive allowlisted fields: `document_number`, `operation_reason`, `purged_version_count`, `folder_path_changed`, `folder_has_group_grants`. All string values pass through the existing redaction validator, so a pasted credential inside a reason is scrubbed before persistence.
- Audit rows reference documents through unconstrained `target_id` (no foreign key), so permanent purge cannot cascade into the audit stream; the append-only trigger and `SELECT, INSERT`-only runtime grant are untouched.

---

## R-09 — Frontend: keeping all 101 locked tests green (`D5`, `Q2 = A`)

Locked assertions that constrain the design (all verified by reading the files):

| Locked assertion | Source | Design consequence |
| :--- | :--- | :--- |
| No button whose name matches `/حذف/` for Super Admin in table, mobile cards, inspector | `vault_workspace_shell.test.tsx` (≈799, 812, 1242), `document_inspector_drawer.test.tsx` (≈610, 789) | Stage 1 trigger is named **«انتقال به سطل بازیافت»**; no new visible text, `aria-label`, or button name in the Vault surfaces contains «حذف». |
| Exactly one `.vault-cta-orange` in inspector for Super Admin | `document_inspector_drawer.test.tsx` (≈764, 788) | New buttons use `--vault-semantic-danger*` tokens only; never the orange class. |
| `getAllByRole("tab")` has length 4 | `admin_panels_redesign.test.tsx` (≈910) | `SuperAdminPage.tsx` is **not edited**; the Recycle Bin lives inside Tab 4 (`Q2 = A`). |
| Exactly one `.vault-cta-orange` in Tab 4 | `admin_panels_redesign.test.tsx` (≈987) | The Recycle Bin subsection has zero orange CTAs; confirmation modals (which may use the orange variant for non-destructive Restore) only mount on click. |
| `computeInspectorCapabilities` compared structurally | `document_inspector_drawer.test.tsx` (≈620–670) | The function is **not modified**; Super-Admin gating uses a new pure helper in a new util module. |
| Partial mock clients (no lifecycle methods) | all admin/vault tests | Every new client call is guarded by `typeof client.<method> === "function"`; with no method the section renders an empty (non-alert, non-table) state. |
| `role="alert"` queries in admin flows | `admin_panels_redesign.test.tsx` | The Recycle Bin empty state is not an alert; warnings use the existing non-alert warning banner. |

`DarkModalShell` gains two **optional** props (`submitVariant`, `submitDisabled`) whose defaults reproduce today's markup byte-for-byte for orange modals.

---

## R-10 — Visual language for destructive actions using only existing tokens (`D5`)

| Role | Token(s) |
| :--- | :--- |
| Stage 1 trigger (table/card/inspector) | `--vault-semantic-danger`, `--vault-semantic-danger-tint`, `--vault-border-divider` |
| Danger modal primary button | `--vault-semantic-danger` fill + `--vault-workspace-text-primary` text |
| Restore (non-destructive) confirmation | existing orange CTA variant (modal-only) |
| Non-blocking restore warnings | `--vault-semantic-warning`, `--vault-semantic-warning-tint` (existing warning banner) |
| Table surfaces/headers/rows/dividers | `--vault-surface-primary`, `--vault-surface-table-header`, `--vault-surface-elevated`, `--vault-border-divider` |
| Text | `--vault-workspace-text-primary/secondary/muted` |
| Dates | Jalali, `dir="ltr"`, `tabular-cell` (`font-variant-numeric: tabular-nums`) |

Icons: two additive offline inline icons (`TrashBinIcon`, `RestoreIcon`) in `WorkspaceIcons.tsx`; zero icon packages.

---

## R-11 — Test isolation strategy

All locked suites stay untouched. New suites use only the existing fixtures (`api_client`, `auth_headers`, `runtime_db_manager`, `migration_db_manager`, `local_storage`, `seeded_super_admin_subject`) and a pure-unit module for the domain helpers. Fault injection reuses the existing pattern of patching `AuditService` methods. Frontend suites use the existing mock-client approach and ship as new files.

---

## Resolved Unknowns Summary

| Unknown | Resolution |
| :--- | :--- |
| How can purge pass the immutability trigger without weakening it? | R-01: guarded owner-privilege routine + transaction-local marker + trigger exception only for soft-deleted parents. |
| Can new columns break legacy `DocumentORM(...)` construction? | R-02: no — all nullable/default-less; check satisfied by legacy values. |
| Must active-path code change for Stage 1? | R-03: no — all active queries already exclude soft-deleted rows. |
| Restore tag rebuild order | R-04: reactivate and flush first. |
| Detect "folder moved/renamed" | R-04: path snapshot at Stage 1. |
| When are files deleted; how are shared blobs protected? | R-05: after commit, reference-checked plan, adapter untouched. |
| 403 vs 422 ordering | R-06: guard dependency + post-guard body parsing. |
| Contract lock | R-07: hidden `/admin/documents/...` routes, no `DELETE` verb. |
| Locked frontend assertions | R-09: naming, token, tab-count and mock-guard rules. |
