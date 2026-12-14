# Data Model & Invariants: Slice 9 — Deep Folder Hierarchy Creation & Group Admin Subfolder Requests

**Branch**: `002-vault-ui-redesign` | **Baseline**: `ca34306` | **Date**: 2026-12-13 | **Spec**: [spec.md](spec.md) · **Research**: [research.md](research.md)

---

## 1. Database Schema Impact — Zero Alembic Migrations (`0004_username_password_auth (head)`)

Slice 9 requires **ZERO database schema changes and ZERO Alembic migrations**. All required relational structures and indexes already exist in PostgreSQL 16 from migration `0001_initial_core_vault` (`orm_models.py:218–350`):

| Existing Table | Existing Columns & Constraints Reused by Slice 9 | Existing Indexes Reused |
| :--- | :--- | :--- |
| `folders` | `id`, `parent_id` (nullable self-FK `ON DELETE RESTRICT`), `name`, `name_normalized`, `deleted_at` (`IS NULL` for active folders), `created_at`; `uq_folders_parent_name_norm` (`NULLS NOT DISTINCT`) | `idx_folders_parent`, `idx_folders_name_norm`, `uq_folders_parent_name_norm` |
| `folder_closure` | `ancestor_id`, `descendant_id`, `depth` (`CHECK depth >= 0`, arbitrary depth) | `idx_folder_closure_descendant (descendant_id, depth)`, `idx_folder_closure_ancestor_depth (ancestor_id, depth)` |
| `group_folder_permissions` | `group_id`, `folder_id`, `permission_level` (`'READ'`, `'WRITE'`) | Primary/unique `(group_id, folder_id)` |
| `folder_system_tags` + `system_tags` | Deterministic root-first strict ancestor tags (`ancestor_depth >= 1`) | `folder_system_tags(folder_id, ancestor_depth)` |
| `folder_creation_requests` | `id`, `group_id`, `requested_by`, `parent_folder_id` (`NOT NULL`), `proposed_name`, `proposed_name_normalized`, `approved_name`, `status`, `reviewed_by`, `reviewed_at`, `decision_reason`, `created_folder_id`, `created_at` | `idx_folder_requests_status`, `idx_folder_requests_group` |
| `audit_logs` | Immutable append-only audit trail (`trg_audit_logs_immutable` `42501`, untouched) | Existing indexes untouched |

**Least-Privilege Runtime DB Role**: `archive_runtime` already holds `SELECT` on all tables above and `INSERT` on `audit_logs`. Zero privilege changes are needed.

---

## 2. Read Projection & API Schema Entities

All existing public schemas in `backend/app/api/v1/schemas_folders.py` remain **100% unmodified** (preserving locked 6-key `FolderResponse` and locked 12-key `FolderRequestResponse`). New tree projection schemas live in `backend/app/api/v1/schemas_folder_tree.py` and mirror `contracts/folder-tree-delta.yaml`.

### 2.1 `FolderTreeNodeResponse` (Backend Pydantic v2 & Frontend TypeScript `FolderTreeNodeResponse`)

Extends the `FolderResponse` shape with 3 read-only hierarchical metadata fields (`depth`, `child_count`, `path_segments`):

| Field | Type | Constraints / Invariants |
| :--- | :--- | :--- |
| `FolderTreeNodeResponse.id` | `UUID` (`string`) | Required; active folder ID (`FolderORM.deleted_at IS NULL`). |
| `FolderTreeNodeResponse.parent_id` | `UUID \| None` (`string \| null`) | Nullable. For `SUPER_ADMIN` tree: exact `FolderORM.parent_id` (`null` for root). For `GROUP_ADMIN` tree: `FolderORM.parent_id` **iff** parent is also inside `group_id`'s authorized set, else `null` (zero existence leakage of unauthorized ancestors, `R-03`). |
| `FolderTreeNodeResponse.name` | `str` (`string`) | Required, non-blank (`1..255` chars), display name verbatim from `FolderORM.name`. |
| `FolderTreeNodeResponse.depth` | `int` (`number`) | Required, `ge=0`. `0` for root folders (Super Admin) or entry-point roots whose parent is unauthorized (Group Admin); `parent.depth + 1` for every nested child, unbounded arbitrary depth. |
| `FolderTreeNodeResponse.child_count` | `int` (`number`) | Required, `ge=0`. Exact count of non-deleted direct children **within the returned authorized tree** (`0` denotes a leaf folder). |
| `FolderTreeNodeResponse.path_segments` | `list[str]` (`string[]`) | Required, `min_length=1`. Ordered names from tree entry root (`depth = 0`) to this node inclusive (`path_segments[-1] == name`, `len(path_segments) == depth + 1`). Never includes unauthorized ancestor names in Group Admin trees (`R-03`). |
| `FolderTreeNodeResponse.system_tags` | `list[str]` (`string[]`) | Required (may be empty `[]` for vault root folders). Ordered root-first strict ancestor System Tags from `get_system_tags_map`, matching `FolderResponse.system_tags`. |
| `FolderTreeNodeResponse.effective_permission` | `Literal["READ", "WRITE", "ADMIN"]` | Required. Always `"ADMIN"` in `GET /api/v1/admin/folders/tree`; strictly `"READ"` or `"WRITE"` (resolved via `MAX` rank across direct & ancestor grants of `group_id` alone) in `GET /api/v1/group-admin/groups/{group_id}/folders/tree`. |
| `FolderTreeNodeResponse.created_at` | `datetime` (`string` ISO-8601 UTC) | Required, timezone-aware UTC timestamp from `FolderORM.created_at`. |

### 2.2 `FolderTreeResponse` (Backend Pydantic v2 & Frontend TypeScript `FolderTreeResponse`)

| Field | Type | Constraints / Invariants |
| :--- | :--- | :--- |
| `FolderTreeResponse.items` | `list[FolderTreeNodeResponse]` | Required. Ordered strictly in **iterative DFS pre-order** (every parent immediately precedes its entire subtree; siblings sorted deterministically by `(name_normalized ASC, str(id) ASC)`). |
| `FolderTreeResponse.total_items` | `int` (`number`) | Required, `ge=0`, always equals `len(items)`. |

### 2.3 Existing Mutation Payload Entities Reused Unmodified (Deep-Hierarchy Targets)

| Entity.Field | Canonical Rule (Unmodified from Feature `001` `schemas_folders.py`) | Deep-Hierarchy Behavior in Slice 9 |
| :--- | :--- | :--- |
| `FolderCreateRequest.name` | `str`, `min_length=1`, `max_length=255`, non-blank after `.strip()`; `normalize_fa` unique per sibling group (`409 DUPLICATE_FOLDER_NAME`) | Validated identically at depth `0` through depth `N`. |
| `FolderCreateRequest.parent_id` | `UUID \| None = None` (`extra="forbid"`) | `null` creates root; any existing active folder UUID at any depth (`0..N`) creates depth `N + 1` subfolder. |
| `FolderUpdateRequest.name` | `str \| None`, `min_length=1`, `max_length=255`, non-blank when provided | Rename propagates atomically via `SystemTagService.sync_after_folder_update` across arbitrary subtree depth. |
| `FolderUpdateRequest.parent_id` | `UUID \| None = None` | Frontend excludes self and all transitive descendants (`collectSubtreeFolderIds`); backend enforces `409 FOLDER_CYCLE_CONFLICT` via `folder_closure`. |
| `FolderRequestCreatePayload.group_id` | `UUID` (required, non-null) | Must match `actor.administered_group_ids` (`404` anti-leakage on any other group). |
| `FolderRequestCreatePayload.parent_folder_id` | `UUID` (required, **never `null`** — `422` if null/missing) | Must exist AND `resolve_group_folder_permission(group_id, parent_folder_id).allows_read()` MUST be `True` (covers direct & downward-inherited `READ`/`WRITE` at arbitrary depth `0..N`; unauthorized parent → `404 GROUP_PARENT_FOLDER_UNAUTHORIZED`). |
| `FolderRequestCreatePayload.proposed_name` | `str`, `min_length=1`, `max_length=255`, non-blank after `.strip()` | Normalized sibling uniqueness checked against existing children of `parent_folder_id` (`409 DUPLICATE_FOLDER_NAME`). |

---

## 3. Repository Query & Iterative DFS Tree Algorithm

### 3.1 Super Admin Full Tree (`FolderRepository.list_full_folder_tree_for_super_admin`)

1. Single SQL query:
   `SELECT FolderORM WHERE FolderORM.deleted_at IS NULL ORDER BY FolderORM.name_normalized ASC, FolderORM.id ASC`.
2. Batch System Tags lookup: `tags_map = await self.get_system_tags_map(session, [f.id for f in folders])`.
3. Assemble `FolderTreeRow` list via pure iterative `_build_dfs_folder_tree(...)` with `effective_permission = EffectivePermission.ADMIN` for every node.

### 3.2 Group Admin Single-Group Authorized Tree (`FolderRepository.list_authorized_folder_tree_for_group`)

1. Single CTE query scoped strictly to `:group_id` (NEVER joining `group_memberships` for other groups!):
   ```sql
   WITH group_authorized AS (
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
     WHERE gfp.group_id = :group_id
     GROUP BY fc.descendant_id
   )
   SELECT f.*, ga.effective_rank
   FROM folders f
   JOIN group_authorized ga ON ga.folder_id = f.id
   WHERE f.deleted_at IS NULL
   ORDER BY f.name_normalized ASC, f.id ASC
   ```
2. Batch System Tags lookup: `tags_map = await self.get_system_tags_map(session, [row[0].id for row in rows])`.
3. Assemble `FolderTreeRow` list via the same pure iterative `_build_dfs_folder_tree(...)` passing `expose_unauthorized_parent_id=False` so any node whose `parent_id` is not in the authorized set becomes an entry root (`parent_id = None`, `depth = 0`, `path_segments = [f.name]`, `R-03`).

### 3.3 Iterative Stack-Based DFS Builder Invariants (`_build_dfs_folder_tree`)

- Build `authorized_ids = {f.id for f in folders}` and `children_by_parent: dict[UUID | None, list[FolderORM]]`:
  - Effective parent key for folder `f`: `eff_parent = f.parent_id if (f.parent_id is not None and f.parent_id in authorized_ids) else None`.
  - Append `f` to `children_by_parent[eff_parent]`.
- Sort every sibling list deterministically by `(f.name_normalized, str(f.id))`.
- Initialize explicit stack with `reversed(children_by_parent[None])`, each item carrying `(folder, eff_parent=None, depth=0, ancestor_path=())`.
- Loop while `stack` is non-empty (guarded by a `visited: set[UUID]` defensive cycle break):
  - Pop `(folder, eff_parent, depth, ancestor_path)`.
  - Compute `path_segments = [*ancestor_path, folder.name]` and `children = children_by_parent.get(folder.id, [])`.
  - Emit `FolderTreeRow(folder, parent_id=eff_parent, depth=depth, child_count=len(children), path_segments=path_segments, effective_permission=..., system_tags=...)`.
  - Push `reversed(children)` with `(child, folder.id, depth + 1, tuple(path_segments))`.
- **Complexity**: `O(V log V)` sorting + `O(V)` stack traversal, `O(V)` memory, **zero recursion**.

---

## 4. Audit Logging Matrix (Fail-Closed `503 AUDIT_UNAVAILABLE`)

Zero changes to `AuditActionType` or `AuditSafeDetails` (`extra="forbid"`):

| Operation / Event | `action_type` | `outcome` | `target_type` | `target_id` | `safe_details` (allowlisted) | Failure / Denial Behavior |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `GET /api/v1/admin/folders/tree` (success) | `DOCUMENT_LIST_SEARCH` | `SUCCESS` | `FOLDER` | `None` | `result_count`, `detail_note` | `503 AUDIT_UNAVAILABLE` if audit write fails (zero nodes returned) |
| `GET /api/v1/admin/folders/tree` (non-Super-Admin) | `AUTHZ_DENIED` | `DENIED` | `FOLDER` | `None` | `http_status=403`, `denied_action="ADMIN_FOLDER_TREE_LIST"` | `403 FORBIDDEN` (`503` if audit write fails) |
| `GET /api/v1/group-admin/groups/{group_id}/folders/tree` (success) | `GROUP_ACTIVITY_INSPECT` | `SUCCESS` | `GROUP` | `group_id` | `result_count`, `detail_note` | `503 AUDIT_UNAVAILABLE` if audit write fails (zero nodes returned) |
| `GET /api/v1/group-admin/groups/{group_id}/folders/tree` (unauthorized / wrong group) | `AUTHZ_DENIED` | `DENIED` | `GROUP` | `group_id` | `http_status=404`, `denied_action="GROUP_ADMIN_FOLDER_TREE_LIST"` | Uniform `404 NOT_FOUND` (`503` if audit write fails) |
| Either tree route with `must_change_password = true` | `AUTHZ_DENIED` | `DENIED` | `SYSTEM` | `actor.user_id` | `http_status=403`, `denied_action="PASSWORD_CHANGE_REQUIRED"` | `403 PASSWORD_CHANGE_REQUIRED` via `get_current_actor` |
| Deep `POST /api/v1/admin/folders` | `FOLDER_CREATE_DIRECT` | `SUCCESS` | `FOLDER` | `folder.id` | `new_name` | Atomic rollback + `503 AUDIT_UNAVAILABLE` (unchanged) |
| Deep `POST /api/v1/folder-requests` | `FOLDER_REQUEST_SUBMIT` | `SUCCESS` | `FOLDER_REQUEST` | `req.id` | `proposed_name` | Atomic rollback + `503 AUDIT_UNAVAILABLE` (unchanged) |
| Deep `POST /api/v1/admin/folder-requests/{id}/approve` | `FOLDER_REQUEST_APPROVE` | `SUCCESS` | `FOLDER_REQUEST` | `req.id` | `proposed_name`, `approved_name`, `decision_reason` | Atomic rollback + `503 AUDIT_UNAVAILABLE` (unchanged) |

---

## 5. Frontend State & Tree Helper Model (`frontend/src/utils/folderTree.ts`)

| Type / Pure Helper | Input / Output | Behavioral Invariants |
| :--- | :--- | :--- |
| `FolderTreeNode` | Extends `FolderResponse` with `depth: number`, `child_count: number`, `path_segments: readonly string[]`, `treeParentId: string \| null` | Compatible with both server `FolderTreeNodeResponse` and flat `FolderResponse` partial-mock fallback (`R-07`). |
| `normalizeFolderTreeNodes(folders)` | `readonly (FolderResponse \| FolderTreeNodeResponse)[]` → `FolderTreeNode[]` | Iterative DFS normalizer: preserves valid server pre-order metadata when present and derives `depth`/`child_count`/`path_segments`/`treeParentId` cleanly when given flat fallback arrays (treating dangling `parent_id`s as `depth = 0`). |
| `formatFolderHierarchyPath(node)` | `FolderTreeNode` → `string` | Joins `node.path_segments` with `" / "`; equals `node.name` when `depth === 0`. |
| `formatFolderOptionLabel(node)` | `FolderTreeNode` → `string` | Returns unambiguous RTL option label (`formatFolderHierarchyPath(node)`). |
| `collectSubtreeFolderIds(nodes, folderId)` | `(readonly FolderTreeNode[], string)` → `Set<string>` | Iterative descendant collector returning `{folderId}` union all transitive descendants (used in `edit-folder-modal` to prevent cycles). |
| `filterFolderTreeNodes(nodes, rawQuery)` | `(readonly FolderTreeNode[], string)` → `FolderTreeNode[]` | Matches `normalizeFa(name)` or `normalizeFa(fullPath)` and retains every matched node's ancestor chain so tree context stays intact. |
| `getVisibleTreeNodes(nodes, collapsedIds)` | `(readonly FolderTreeNode[], ReadonlySet<string>)` → `FolderTreeNode[]` | Iterative visibility filter omitting descendants of any folder ID in `collapsedIds`. |
| `computeClampedIndentPx(depth, compact)` | `(number, boolean)` → `number` | Clamps RTL right-indentation (`compact`: `Math.min(depth, 5) * 14`, desktop table: `Math.min(depth, 6) * 16`) so depth `12+` never overflows `320px`. |

---

## 6. Requirements Traceability Matrix

| Requirement / Criterion | Backend Artifact(s) | Frontend Artifact(s) | Verification Suite(s) |
| :--- | :--- | :--- | :--- |
| `FR-001`, `SC-001`, `SC-003` | `folder_permission_repo.py`, `folder_service.py`, `schemas_folder_tree.py`, `folder_trees.py`, `router.py` | `client.ts`, `SuperAdminPage.tsx` | `test_slice9_folder_tree_ordering.py`, `test_slice9_deep_folder_hierarchy.py` |
| `FR-002`, `SC-002`, `SC-003` | `folder_permission_repo.py`, `folder_service.py`, `schemas_folder_tree.py`, `folder_trees.py`, `router.py` | `client.ts`, `GroupAdminPage.tsx` | `test_slice9_folder_tree_ordering.py`, `test_slice9_deep_folder_hierarchy.py` |
| `FR-003`, `FR-004`, `SC-001` | Existing `POST /admin/folders`, `PATCH /admin/folders/{id}`, `PUT /admin/folders/{id}/permissions/{gid}`, `PATCH /admin/documents/{id}/move` | `folderTree.ts`, `SuperAdminPage.tsx`, `SuperAdminGovernanceTab.tsx` | `folder_tree_utils.test.ts`, `deep_folder_hierarchy.test.tsx` |
| `FR-005`, `SC-001` | Existing `POST /admin/folders` | `FolderQuickActionModals.tsx`, `VaultFilterBar.tsx`, `VaultPanelPage.tsx` | `deep_folder_hierarchy.test.tsx` |
| `FR-006`, `SC-002` | Existing `POST /folder-requests`, `POST /admin/folder-requests/{id}/approve` | `folderTree.ts`, `GroupAdminPage.tsx` | `folder_tree_utils.test.ts`, `deep_folder_hierarchy.test.tsx` |
| `FR-007`, `SC-002` | Existing `POST /folder-requests` | `FolderQuickActionModals.tsx`, `VaultFilterBar.tsx`, `VaultPanelPage.tsx` | `deep_folder_hierarchy.test.tsx` |
| `FR-008`, `SC-001`, `SC-002`, `SC-004` | `folder_permission_repo.py`, existing `folder_service.py` & `system_tag_service.py` | `folderTree.ts`, `client.ts` | `test_slice9_folder_tree_ordering.py`, `test_slice9_deep_folder_hierarchy.py`, `folder_tree_utils.test.ts` |
| `FR-009`, `SC-003` | `folder_service.py`, `folder_trees.py`, existing `deps.py` & `audit_service.py` | `SuperAdminGovernanceTab.tsx`, `GroupAdminPage.tsx`, `FolderQuickActionModals.tsx` | `test_slice9_deep_folder_hierarchy.py`, `deep_folder_hierarchy.test.tsx` |
| `FR-010`, `SC-005` | `folder_trees.py` (`include_in_schema=False`), `contracts/folder-tree-delta.yaml`, zero migrations | `client.ts` | `test_us6_openapi_and_security_redlines.py`, `test_us2_folders_permissions_contract.py`, `test_slice9_deep_folder_hierarchy.py` |
| `FR-011`, `FR-012`, `SC-004`, `SC-005` | All 158 unmodified backend tests | All 135 unmodified frontend tests, `index.css` & `tailwind.config.ts` byte-identical | Full `pytest`, `vitest`, `tsc`, `ruff`, `mypy`, `vite build`, Gate 4 audit |
