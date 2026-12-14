# Phase 1 Data, API & UI State Model: Slice 7 — Super-Admin-Only Two-Stage Document Deletion

**Branch**: `002-vault-ui-redesign` | **Date**: 2026-12-11 | **Spec**: [spec.md](spec.md) | **Research**: [research.md](research.md)

> Scope alignment (`Q1 = A`, `Q2 = A`, `Q3 = A`): this document fixes (1) the additive migration `0003` and ORM synchronization, (2) the lifecycle state machine and atomic operation ordering, (3) the Super-Admin endpoint, error and audit contracts, (4) the typed frontend client and pure helper contracts, and (5) the dark RTL component state models.

---

## 1. Migration `0003` (additive, reversible)

- **File**: `backend/alembic/versions/0003_document_lifecycle.py`
- **Revision ID**: `0003_document_lifecycle` | **Down revision**: `0002_unique_group_admin_per_user`
- **Zero new tables.** One table altered (`documents`), one trigger function replaced, one routine added.

### 1.1 `documents` additive columns

| Column | Type | Null | Default | Meaning |
| :--- | :--- | :--- | :--- | :--- |
| `deleted_by_user_id` | `uuid` → `users.id` (`ON DELETE RESTRICT`) | yes | none | Super Admin who executed Stage 1 |
| `deletion_reason` | `text` | yes | none | Redacted Stage 1 reason (1–500 chars) |
| `deleted_folder_path_snapshot` | `text` | yes | none | Root-first folder path labels joined with ` / ` at Stage 1 |
| `restored_at` | `timestamptz` | yes | none | Last successful Restore |
| `restored_by_user_id` | `uuid` → `users.id` (`ON DELETE RESTRICT`) | yes | none | Super Admin of last Restore |

Existing columns reused as-is: `lifecycle_status` (`'ACTIVE'` default), `deleted_at`, `updated_at`.

### 1.2 Constraints and index

```sql
ALTER TABLE documents
  ADD CONSTRAINT ck_documents_documents_lifecycle_valid
  CHECK (
    lifecycle_status IN ('ACTIVE', 'SOFT_DELETED')
    AND ((lifecycle_status = 'SOFT_DELETED') = (deleted_at IS NOT NULL))
  );

CREATE INDEX idx_documents_recycle_bin
  ON documents (deleted_at DESC, id)
  WHERE deleted_at IS NOT NULL;
```

Legacy safety: every pre-existing row and every legacy `DocumentORM(...)` construction yields `ACTIVE` with `deleted_at IS NULL`, so the check holds; none of the new columns is required.

### 1.3 Guarded purge routine and trigger function (conceptual definition)

```sql
-- (a) Replace the trigger FUNCTION only (same trigger object, same name, same 42501 failure).
CREATE OR REPLACE FUNCTION prevent_document_version_mutation() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE'
     AND current_setting('archive.purge_document_id', true) = OLD.document_id::text
     AND EXISTS (SELECT 1 FROM documents d
                 WHERE d.id = OLD.document_id
                   AND d.lifecycle_status = 'SOFT_DELETED'
                   AND d.deleted_at IS NOT NULL) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'document_versions is immutable; UPDATE and DELETE are prohibited'
    USING ERRCODE = '42501';
END; $$ LANGUAGE plpgsql;

-- (b) The only sanctioned deletion path.
CREATE FUNCTION purge_soft_deleted_document(p_document_id uuid) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_deleted integer;
BEGIN
  PERFORM 1 FROM documents
   WHERE id = p_document_id AND lifecycle_status = 'SOFT_DELETED' AND deleted_at IS NOT NULL
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'document_not_soft_deleted' USING ERRCODE = 'P0001';
  END IF;
  PERFORM set_config('archive.purge_document_id', p_document_id::text, true);  -- transaction-local
  UPDATE documents SET latest_version_id = NULL WHERE id = p_document_id;
  DELETE FROM document_versions WHERE document_id = p_document_id;
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  DELETE FROM documents WHERE id = p_document_id;                               -- tags cascade
  PERFORM set_config('archive.purge_document_id', '', true);
  RETURN v_deleted;
END; $$;

REVOKE ALL ON FUNCTION purge_soft_deleted_document(uuid) FROM PUBLIC;
-- GRANT EXECUTE ... TO <runtime role>  (resolved from the same runtime-role setting used in 0001)
```

- The runtime role **keeps** `SELECT, INSERT` only on `document_versions` and `audit_logs`; no table privilege is added anywhere.
- `trg_audit_logs_immutable` and `prevent_audit_log_mutation()` are not touched.

### 1.4 Downgrade (`0003 → 0002`)

Restore the original trigger-function body, drop the routine, drop `idx_documents_recycle_bin`, drop the check constraint and the five columns. A downgrade is refused by a pre-check if any row is `SOFT_DELETED` (prevents silently resurrecting soft-deleted documents as active).

### 1.5 ORM synchronization (`backend/app/infrastructure/db/orm_models.py`)

- `DocumentORM`: add the five `Mapped[... | None]` columns (all `nullable=True`, no defaults), the `CheckConstraint(name="documents_lifecycle_valid")`, and the partial `Index("idx_documents_recycle_bin", desc("deleted_at"), "id", postgresql_where=text("deleted_at IS NOT NULL"))`.
- Module docstring: documents `17 → 22` fields; total `107 → 112`.
- `DocumentLifecycleStatus` (`domain/models.py`) gains `SOFT_DELETED = "SOFT_DELETED"`.

---

## 2. Lifecycle State Machine

```text
                 soft-delete (SA, reason)                  permanent-purge (SA, dual confirm + reason)
   ACTIVE  ───────────────────────────────▶  SOFT_DELETED  ─────────────────────────────────────────▶  (row gone)
      ▲                                           │
      └───────────── restore (SA, optional note) ─┘
```

| From | Operation | To | Rejection |
| :--- | :--- | :--- | :--- |
| `ACTIVE` | soft-delete | `SOFT_DELETED` | already soft-deleted → `409 DOCUMENT_ALREADY_SOFT_DELETED` |
| `SOFT_DELETED` | restore | `ACTIVE` | active → `409 DOCUMENT_NOT_SOFT_DELETED`; folder unavailable → `409 ORIGINAL_FOLDER_UNAVAILABLE` |
| `SOFT_DELETED` | permanent-purge | *(deleted)* | active → `409 DOCUMENT_NOT_SOFT_DELETED`; mismatch/blank → `422` |
| *(any)* | any, document unknown or already purged | — | `404 NOT_FOUND` (Super Admin only; others get `403` first) |

`Q1 = A`: no waiting period — a soft-deleted document is immediately purge-eligible.

---

## 3. Atomic Operation Orderings

All three mutations run in **one** transaction on the document row locked with `SELECT ... FOR UPDATE` (including soft-deleted rows). The audit insert is part of the transaction (`record_in_transaction`); any audit failure rolls everything back (`503 AUDIT_UNAVAILABLE`).

### 3.1 Stage 1 — Soft Delete
1. Guard (`SUPER_ADMIN`) → validate reason → lock row (`404`/`409` as above, each audited with `record_and_commit` after rollback).
2. Read root-first folder path labels (existing tag rows) → build `deleted_folder_path_snapshot`.
3. Set `lifecycle_status='SOFT_DELETED'`, `deleted_at=now(UTC)`, `deleted_by_user_id`, `deletion_reason` (redacted), `updated_at`; `flush`.
4. Audit `DOCUMENT_SOFT_DELETED` (`SUCCESS`, `scope_folder_id=folder_id`).
5. `commit`. Physical blobs and version rows are untouched.

### 3.2 Restore (`Q3 = A`)
1. Guard → optional note validation → lock row (`404`/`409`).
2. Folder availability: `FolderRepository.get_by_id(folder_id)`; `None` → rollback → audited `409 ORIGINAL_FOLDER_UNAVAILABLE` (zero mutation).
3. Set `ACTIVE`; clear `deleted_at`, `deleted_by_user_id`, `deletion_reason`, `deleted_folder_path_snapshot` (after reading it); set `restored_at`, `restored_by_user_id`, `updated_at`; **`flush` first** (the tag rebuild ignores rows with `deleted_at` set).
4. Rebuild `document_system_tags` for the document from the folder's current closure path.
5. Compute warnings: `FOLDER_PATH_CHANGED` (snapshot ≠ new joined path) and `FOLDER_HAS_NO_GROUP_PERMISSIONS` (zero grants over the folder and its ancestors).
6. Audit `DOCUMENT_RESTORED` (`SUCCESS`) with `folder_path_changed`, `folder_has_group_grants`, optional `operation_reason` (note); `commit`.
7. Respond with the restored document and `warnings` (never blocking).

### 3.3 Stage 2 — Permanent Purge (`Q1 = A`)
1. Guard → validate body (`reason`, `confirm_document_number`) → lock row (`404`).
2. `ACTIVE` → rollback → audited `409 DOCUMENT_NOT_SOFT_DELETED`. Trimmed `confirm_document_number` ≠ `document_number` → rollback → audited `422` (`CONFIRMATION_MISMATCH`) — zero deletion.
3. Snapshot `(version_id, storage_key, sha256_digest)` of all versions.
4. `SELECT purge_soft_deleted_document(:id)` → returned count must equal the snapshot length, else abort and roll back.
5. Audit `DOCUMENT_PERMANENTLY_PURGED` (`SUCCESS`, `purged_version_count`, `document_number`, `operation_reason`); `commit`.
6. **After commit only**: compute the blob deletion plan (§4) and unlink each planned blob (idempotent; per-blob error isolation).
7. Respond with the purge summary.

---

## 4. Blob Deletion Plan (pure domain function)

Input: candidates `(storage_key, sha256_digest)`; the sets of storage keys and digests still referenced by surviving `document_versions` rows (queried after commit); the adapter capability `deduplicates_by_digest` (default `False`).

Rules:
1. A candidate whose `storage_key` is still referenced → **retained (shared)**.
2. If `deduplicates_by_digest` is true and its `sha256_digest` is still referenced → **retained (shared)**.
3. Otherwise → **delete**.

Output: `delete`, `retained_shared` tuples. The current local adapter never reports sharing (unique key per version), so a byte-identical file in another document is unaffected simply because it occupies a different physical file.

---

## 5. Endpoint, Error and Audit Contracts

All routes: prefix `/api/v1/admin/documents`, `include_in_schema=False`, no typed body parameters, guard-first.

| Operation | Route | Success | Guard denial |
| :--- | :--- | :--- | :--- |
| Soft delete | `POST /{document_id}/soft-delete` body `{ "reason": str }` | `200` `RecycleBinItemResponse` | |
| List Recycle Bin | `GET /recycle-bin?page&page_size` (`page_size` ≤ 100) | `200` `PaginatedRecycleBin` | |
| Restore | `POST /{document_id}/restore` body `{ "note": str \| null }` | `200` `RestoreDocumentResponse` | |
| Permanent purge | `POST /{document_id}/permanent-purge` body `{ "reason": str, "confirm_document_number": str }` | `200` `PurgeDocumentResponse` | |

Status matrix (identical envelope `{code, message, request_id}` for all errors):

| Status | `code` | When |
| :--- | :--- | :--- |
| `401` | `UNAUTHORIZED` | missing/invalid token (existing `AUTH_FAILURE` audit) |
| `403` | `FORBIDDEN` | any non-Super-Admin; evaluated **first**, before body parsing or lookup; audited `AUTHZ_DENIED` (`SUPER_ADMIN_REQUIRED`, `http_status=403`, `denied_action` = `ADMIN_DOCUMENT_SOFT_DELETE` / `ADMIN_DOCUMENT_RECYCLE_BIN_LIST` / `ADMIN_DOCUMENT_RESTORE` / `ADMIN_DOCUMENT_PERMANENT_PURGE`) |
| `404` | `NOT_FOUND` | Super Admin only: unknown or already purged identifier |
| `409` | `DOCUMENT_ALREADY_SOFT_DELETED` / `DOCUMENT_NOT_SOFT_DELETED` / `ORIGINAL_FOLDER_UNAVAILABLE` | state conflicts (audited `DENIED`) |
| `422` | `VALIDATION_ERROR` | blank/over-length reason or note, malformed body, confirmation mismatch (audited `FAILED` for mismatch) |
| `503` | `AUDIT_UNAVAILABLE` | any audit persistence failure; zero mutation, zero file deletion |

Request validation: `reason` trimmed, `1..500` chars; `note` trimmed, `0..500` (empty → absent); `confirm_document_number` compared after trim, exact (no case folding, no substring).

### Response models

- `RecycleBinItemResponse`: `id`, `folder_id`, `folder_name`, `folder_path` (snapshot), `document_number`, `document_source`, `classification_level`, `document_date`, `document_date_jalali`, `current_version_number`, `version_count`, `deleted_at`, `deleted_by_user_id`, `deleted_by_display_name`, `deletion_reason`.
- `PaginatedRecycleBin`: `items`, `pagination` (existing shape), ordered `deleted_at DESC, id ASC`.
- `RestoreDocumentResponse`: `document` (existing `DocumentResponse`, `effective_permission="ADMIN"`), `warnings: list["FOLDER_PATH_CHANGED" | "FOLDER_HAS_NO_GROUP_PERMISSIONS"]`.
- `PurgeDocumentResponse`: `document_id`, `document_number`, `purged_version_count`, `blobs_removed`, `blobs_retained_shared`, `blobs_failed`.

### Audit matrix

| Event | `action_type` | Writer | `outcome` / `reason_code` | `safe_details` (allowlisted) |
| :--- | :--- | :--- | :--- | :--- |
| Soft delete | `DOCUMENT_SOFT_DELETED` | in-transaction | `SUCCESS` / `OK` | `document_number`, `operation_reason`, `version_number` (current) |
| Restore | `DOCUMENT_RESTORED` | in-transaction | `SUCCESS` / `OK` | `document_number`, `operation_reason`, `folder_path_changed`, `folder_has_group_grants` |
| Purge | `DOCUMENT_PERMANENTLY_PURGED` | in-transaction | `SUCCESS` / `OK` | `document_number`, `operation_reason`, `purged_version_count` |
| Recycle Bin listing | `DOCUMENT_LIST_SEARCH` | commit-before-respond | `SUCCESS` / `OK` | `result_count`, `detail_note="Super Admin Recycle Bin listing"` |
| Conflicts | the attempted action | commit-before-respond | `DENIED` / state code | `http_status=409` |
| Not found / mismatch | the attempted action | commit-before-respond | `FAILED` / `DOCUMENT_NOT_FOUND` or `CONFIRMATION_MISMATCH` | `http_status` |
| Non-Super-Admin | `AUTHZ_DENIED` | existing guard | `DENIED` / `SUPER_ADMIN_REQUIRED` | `http_status=403`, `denied_action` |

New allowlisted `AuditSafeDetails` fields (additive; `extra="forbid"` retained): `document_number: str | None`, `operation_reason: str | None`, `purged_version_count: int | None`, `folder_path_changed: bool | None`, `folder_has_group_grants: bool | None`. All string fields pass the existing redaction validator.

### Concurrency matrix (row lock on the document)

| Race | Outcome |
| :--- | :--- |
| new-version upload / metadata edit vs soft delete | serialized; after commit the active path returns `404`; staged upload discarded (existing behavior) |
| restore vs permanent purge | exactly one wins; loser gets `409` (restore won) or `404` (purge won) |
| double soft delete | second gets `409 DOCUMENT_ALREADY_SOFT_DELETED` |
| rename/move of the original folder while document is in the Recycle Bin | allowed; resolved at Restore by rebuild + warning |

---

## 6. Typed Frontend Client Contract (`frontend/src/api/client.ts`, additive only)

New types: `RecycleBinItemResponse`, `DocumentLifecycleWarning = "FOLDER_PATH_CHANGED" | "FOLDER_HAS_NO_GROUP_PERMISSIONS"`, `RestoreDocumentResult`, `PurgeDocumentResult`.

| Method | Contract |
| :--- | :--- |
| `softDeleteDocument(documentId, { reason })` | `POST /admin/documents/{id}/soft-delete` |
| `listRecycleBin({ page?, page_size? })` | `GET /admin/documents/recycle-bin` |
| `restoreDocument(documentId, { note? })` | `POST /admin/documents/{id}/restore` |
| `purgeDocument(documentId, { reason, confirm_document_number })` | `POST /admin/documents/{id}/permanent-purge` |

`ApiClientError.persianMessage` additions (placed before the generic `409` branch; no existing mapping altered):
- `409 DOCUMENT_ALREADY_SOFT_DELETED` → «این سند پیش‌تر به سطل بازیافت منتقل شده است.»
- `409 DOCUMENT_NOT_SOFT_DELETED` → «این عملیات فقط برای اسناد موجود در سطل بازیافت مجاز است.»
- `409 ORIGINAL_FOLDER_UNAVAILABLE` → «پوشه مبدأ این سند در دسترس نیست؛ بازیابی انجام نشد.»

### Pure helper module `frontend/src/utils/documentLifecycle.ts`

- `MAX_LIFECYCLE_REASON_LENGTH = 500`
- `canManageDocumentLifecycle(me): boolean` → `me.user.is_super_admin === true`
- `validateLifecycleReason(raw): { ok: true; value } | { ok: false; error }` (trim, non-blank, ≤ 500)
- `isPurgeConfirmationSatisfied({ typedNumber, expectedNumber, acknowledged, reason }): boolean` (exact trimmed match + checkbox + valid reason)
- `RESTORE_WARNING_MESSAGES: Record<DocumentLifecycleWarning, string>` (Persian, non-blocking)

---

## 7. Dark RTL UI State Models

### 7.1 `DarkModalShell` (backward-compatible)
New optional props: `submitVariant?: "orange" | "danger"` (default `"orange"`), `submitDisabled?: boolean` (default `false`; also blocks Enter-submit). Orange output is unchanged; `danger` swaps `.vault-cta-orange` for a solid `--vault-semantic-danger` fill with primary text, keeps `data-primary-cta`, `aria-busy`, busy lock and focus ring.

### 7.2 Stage 1 trigger (Super Admin only)
- `VaultDocumentsTable`: optional `onOpenSoftDelete`; rendered only when `canManageDocumentLifecycle(me)`; desktop icon button (`aria-label` and `title` «انتقال به سطل بازیافت»), mobile text button. Never orange; danger-tint hover.
- `DocumentInspectorDrawer`: optional `onRequestSoftDelete`; a secondary danger-tint button in the details tab below «ویرایش فراداده»; not in the sticky footer (preserves the single-orange-CTA matrix).
- `VaultPanelPage`: owns `softDeletingDoc` state; includes it in `hasStackedModal`; on success closes the modal and the inspector (if showing the same document), refreshes the list, shows a success status banner; `401` → `onUnauthorized`; `503`/other errors → inline `role="alert"` in the modal preserving the typed reason.

### 7.3 `DocumentLifecycleModals.tsx` (three dialogs on `DarkModalShell`, `z-50`)
| Dialog | Fields | Submit |
| :--- | :--- | :--- |
| Soft delete | document summary, textarea «دلیل انتقال به سطل بازیافت *» (counter, `tabular-nums`) | danger «تأیید انتقال به سطل» |
| Restore | summary, optional note | orange «تأیید بازیابی» |
| Permanent purge | typed document number «شماره سند را برای تأیید تایپ کنید *», acknowledgement checkbox, reason | danger «امحای دائمی نهایی», disabled until `isPurgeConfirmationSatisfied` |

Client-side validation failures show an inline `role="alert"` and issue **zero** requests.

### 7.4 `SuperAdminRecycleBinSection.tsx` (mounted at the end of `SuperAdminGovernanceTab`; zero orange CTAs)
States: Skeleton → Empty (non-alert text) → Error+Retry (`role="alert"`) → Table. Columns: document number (`dir="ltr"`, `tabular-cell`), source, classification badge, folder (current name + path snapshot), `v` count, Jalali deletion timestamp (`dir="ltr"`, `tabular-cell`), deleting administrator, reason, actions «بازیابی سند» / «امحای دائمی». Server pagination with the existing pagination bar. The table lives inside the existing horizontally-scrollable table shell so the page itself has zero horizontal overflow down to `320px`. After Restore the non-blocking warnings render in the existing warning banner (`role` not `alert`); after any success the parent shared data is refreshed. Without `client.listRecycleBin` (partial mocks) the section renders the Empty state and performs no request.

---

## 8. Traceability Matrix (Requirement → Design → Verification)

| Requirement | Design anchor | Verified by (new tests only) |
| :--- | :--- | :--- |
| `FR-001`/`D1` | Guard dependency (§5), service re-assert | backend integration: persona × endpoint matrix, malformed body, unauthenticated |
| `FR-002`/`D1` | `canManageDocumentLifecycle` gating (§6, §7.2) | frontend: zero controls for READ / WRITE-uploader / Group Admin, table + cards + inspector |
| `FR-003`/`FR-004`/`D2` | §3.1, research R-03 | backend: disappearance across every surface; blobs intact |
| `FR-005`/`Q2 = A` | §7.4 | frontend: 4 tabs, section inside Tab 4, Jalali `tabular-nums`, states |
| `FR-006`/`Q3 = A` | §3.2, research R-04 | backend: rename/move re-tag, warnings, `409`; frontend: warning banner |
| `FR-007`/`Q1 = A` | §3.3 | backend: immediate purge, `409`/`422`; frontend: gating |
| `FR-008`/`D3` | §1.3, §4, research R-01/R-05 | backend: DB removal, blob cleanup, survivor intact, immutability preserved |
| `FR-009`/`D4` | §5 audit matrix | backend: fail-closed `503` matrix, audit retention after purge |
| `FR-010`/`FR-011`/`D5` | §7, research R-09/R-10 | frontend: tokens, no orange, no «حذف», Escape stacking |
| `FR-012` | research R-07 | backend: generated schema stays `30/37`, hidden routes registered |
| `FR-013` | all | full locked suites unmodified + new suites |
