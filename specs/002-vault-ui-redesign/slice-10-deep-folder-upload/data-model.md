# Data Model & Invariants: Slice 10 — Deep Folder Hierarchy Document Upload

**Branch**: `002-vault-ui-redesign` | **Baseline**: `39acb39` | **Date**: 2026-12-13 | **Spec**: [spec.md](spec.md) · **Research**: [research.md](research.md)

---

## 1. Database Schema Impact — Zero Alembic Migrations (`0004_username_password_auth (head)`)

Slice 10 requires **ZERO database schema changes and ZERO Alembic migrations**. All required relational tables, closure indexes, permission indexes, and least-privilege `archive_runtime` grants already exist from migration `0001_initial_core_vault`:

| Existing Table | Existing Columns & Constraints Reused by Slice 10 | Existing Indexes Reused |
| :--- | :--- | :--- |
| `folders` | `id`, `parent_id`, `name`, `name_normalized`, `deleted_at` (`IS NULL`), `created_at` | `idx_folders_parent`, `idx_folders_name_norm` |
| `folder_closure` | `ancestor_id`, `descendant_id`, `depth` (`>= 0`, arbitrary depth) | `idx_folder_closure_descendant (descendant_id, depth)`, `idx_folder_closure_ancestor_depth (ancestor_id, depth)` |
| `group_folder_permissions` | `group_id`, `folder_id`, `permission_level` (`'READ'`, `'WRITE'`) | `(group_id, folder_id)` |
| `group_memberships` | `group_id`, `user_id` | `(group_id, user_id)` |
| `folder_system_tags` + `system_tags` | Ordered root-first strict ancestor tags | `folder_system_tags(folder_id, ancestor_depth)` |
| `documents` + `document_versions` + `document_system_tags` | Atomic upload, SHA-256 versioning, root-first ancestor + self System Tags (unchanged) | Existing indexes untouched |
| `audit_logs` | Immutable append-only audit trail (`trg_audit_logs_immutable`, untouched) | Existing indexes untouched |

---

## 2. Read Projection & API Schema Entities (100% Reuse of Locked Slice 9 Schemas)

`backend/app/api/v1/schemas_folder_tree.py` (`FolderTreeNodeResponse`, `FolderTreeResponse`) and `backend/app/api/v1/schemas_folders.py` / `schemas_documents.py` remain **100% unmodified**.

### 2.1 `GET /api/v1/folders/tree` (`contracts/user-folder-tree-delta.yaml`)

- **Query parameter**: `writable_only: bool = False` (optional).
- **Response schema**: Existing `FolderTreeResponse` (`items: list[FolderTreeNodeResponse]`, `total_items: int`).
- **Node invariants**:
  - `SUPER_ADMIN`: every active folder (`deleted_at IS NULL`) across all depths `0..N` with `effective_permission = "ADMIN"`, exact `parent_id`, root-to-self `path_segments`, `depth >= 0`, `child_count >= 0`.
  - Non-Super-Admin (`REGULAR_USER` / `GROUP_ADMIN`): every active folder reachable via ANY group in `group_memberships WHERE user_id = :user_id` joined to `group_folder_permissions` and `folder_closure`, with `effective_permission` resolved by `MAX` rank (`"WRITE"` > `"READ"`).
  - **Zero existence leakage**: whenever `folder.parent_id` is NOT in the caller's authorized folder set, `parent_id` is emitted as `null`, `depth` resets to `0`, and `path_segments` starts at `[folder.name]` (never including unauthorized ancestor IDs or names).
  - **When `writable_only=True`**: filters assembled DFS nodes to `effective_permission in ("WRITE", "ADMIN")`, retaining authorized `path_segments` (every ancestor segment belongs strictly to folders already authorized for this caller).

---

## 3. Repository Query (`FolderRepository.list_authorized_folder_tree_for_user`)

Single CTE query uniting all of the authenticated user's groups over `folder_closure` (matching `AuthorizationService.resolve_effective_folder_permission` mathematically 1-to-1):

```sql
WITH user_authorized_folders AS (
  SELECT
    fc.descendant_id AS folder_id,
    MAX(
      CASE
        WHEN gfp.permission_level = 'WRITE' THEN 2
        WHEN gfp.permission_level = 'READ'  THEN 1
        ELSE 0
      END
    ) AS effective_rank
  FROM folder_closure fc
  JOIN group_folder_permissions gfp
    ON gfp.folder_id = fc.ancestor_id
  JOIN group_memberships gm
    ON gm.group_id = gfp.group_id
  WHERE gm.user_id = :user_id
  GROUP BY fc.descendant_id
)
SELECT f.*, ua.effective_rank
FROM folders f
JOIN user_authorized_folders ua ON ua.folder_id = f.id
WHERE f.deleted_at IS NULL
ORDER BY f.name_normalized ASC, f.id ASC
```

Followed by batch `get_system_tags_map(session, folder_ids)` and pure iterative stack-based `_build_dfs_folder_tree(folder_perms, tags_map, expose_unauthorized_parent_id=False)` (`O(V log V)`, **zero recursion**, cycle-guarded, safe at depth `30+`).

---

## 4. Audit Logging Matrix (Fail-Closed `503 AUDIT_UNAVAILABLE`)

Zero changes to `AuditActionType` or `AuditSafeDetails` (`extra="forbid"`):

| Operation / Event | `action_type` | `outcome` | `target_type` | `target_id` | `safe_details` (allowlisted) | Failure / Denial Behavior |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `GET /api/v1/folders/tree` (success) | `DOCUMENT_LIST_SEARCH` | `SUCCESS` | `FOLDER` | `None` | `result_count`, `detail_note` | `503 AUDIT_UNAVAILABLE` if audit write fails (zero nodes leaked) |
| `GET /api/v1/folders/tree` (unauthenticated) | `AUTH_FAILURE` | `DENIED` | `SYSTEM` | `None` | `http_status=401` | `401 UNAUTHORIZED` via `get_current_actor` |
| `GET /api/v1/folders/tree` (`must_change_password=true`) | `AUTHZ_DENIED` | `DENIED` | `SYSTEM` | `actor.user_id` | `http_status=403`, `denied_action="PASSWORD_CHANGE_REQUIRED"` | `403 PASSWORD_CHANGE_REQUIRED` via `get_current_actor` |
| Deep `POST /api/v1/folders/{deep_id}/documents` (success) | `DOCUMENT_UPLOAD` | `SUCCESS` | `DOCUMENT` | `doc.id` | `size_bytes`, `detected_content_type`, `sha256_digest` | Atomic DB rollback + zero orphaned blobs + `503 AUDIT_UNAVAILABLE` (unchanged) |
| Deep `POST /api/v1/folders/{read_id}/documents` (`READ`-only) | `AUTHZ_DENIED` | `DENIED` | `FOLDER` | `read_id` | `http_status=403`, `denied_action="DOCUMENT_UPLOAD"` | `403 FORBIDDEN` (unchanged) |
| Deep `POST /api/v1/folders/{hidden_id}/documents` (invisible) | `AUTHZ_DENIED` | `DENIED` | `FOLDER` | `hidden_id` | `http_status=404`, `denied_action="DOCUMENT_UPLOAD"` | `404 NOT_FOUND` zero existence leakage (unchanged) |

---

## 5. Additive Frontend Pure Tree Helpers (`frontend/src/utils/folderTree.ts`)

All helpers are pure, zero-DOM, and **strictly iterative** (zero recursion, cycle-guarded, safe at depth `30+`):

| Pure Helper | Signature | Behavioral Invariants |
| :--- | :--- | :--- |
| `buildFolderBreadcrumbTrail` | `(nodes: readonly FolderTreeNode[], targetFolderId: string) => FolderTreeNode[]` | Walks `treeParentId` upward iteratively (with `visited` cycle guard) and reverses to produce `[L0, L1, ..., target]`. Returns `[]` if `targetFolderId` is absent. |
| `filterWritableTreeNodes` | `(nodes: readonly FolderTreeNode[]) => FolderTreeNode[]` | Returns strictly nodes with `effective_permission === "WRITE" \|\| effective_permission === "ADMIN"`, preserving DFS pre-order and authorized `path_segments`. |
| `buildUploadSelectableTree` | `(nodes: readonly FolderTreeNode[]) => FolderTreeNode[]` | Retains every writable node (`WRITE`/`ADMIN`) PLUS the minimal ancestor chain of `READ` nodes leading to a writable descendant (pruning strictly `READ`-only branches with zero writable descendants), preserving DFS pre-order so `UploadDocumentModal` can render muted non-selectable `READ` branch headers leading cleanly to deep writable subfolders. |

---

## 6. Requirements Traceability Matrix

| Requirement / Criterion | Backend Artifact(s) | Frontend Artifact(s) | Verification Suite(s) |
| :--- | :--- | :--- | :--- |
| `FR-001`, `SC-001`, `SC-002` | `folder_permission_repo.py`, `folder_service.py`, `folder_trees.py` | `client.ts`, `VaultPanelPage.tsx` | `test_slice10_user_folder_tree_unit.py`, `test_slice10_deep_folder_upload.py` |
| `FR-002`, `SC-003` | `folder_service.py`, `folder_trees.py`, existing `deps.py` & `audit_service.py` | `VaultPanelPage.tsx`, `DocumentModals.tsx` | `test_slice10_deep_folder_upload.py`, `deep_folder_upload.test.tsx` |
| `FR-003`, `SC-002` | `folder_trees.py` | `client.ts`, `VaultPanelPage.tsx` | `deep_folder_upload.test.tsx` |
| `FR-004`, `FR-005`, `SC-001`, `SC-002` | Existing `POST /folders/{id}/documents` | `folderTree.ts`, `DocumentModals.tsx`, `VaultPanelPage.tsx` | `deep_upload_tree_utils.test.ts`, `deep_folder_upload.test.tsx` |
| `FR-006`, `SC-001`, `SC-004` | `folder_trees.py` | `folderTree.ts`, `SidebarNav.tsx`, `MobileNavDrawer.tsx`, `App.tsx`, `VaultPanelPage.tsx` | `deep_upload_tree_utils.test.ts`, `deep_folder_upload.test.tsx` |
| `FR-007`, `SC-001`, `SC-003` | Existing `documents.py`, `document_service.py`, `authorization.py`, `system_tag_service.py` | `DocumentModals.tsx` | `test_slice10_deep_folder_upload.py` |
| `FR-008`, `SC-005` | `folder_trees.py` (`include_in_schema=False`), `contracts/user-folder-tree-delta.yaml`, zero migrations | `client.ts` | `test_us6_openapi_and_security_redlines.py`, `test_slice10_deep_folder_upload.py` |
| `FR-009`, `FR-010`, `SC-004`, `SC-005` | All 167 unmodified backend tests | All 149 unmodified frontend tests, `index.css` & `tailwind.config.ts` byte-identical | Full `pytest`, `vitest`, `tsc`, `ruff`, `mypy`, `vite build`, Gate 4 audit |
