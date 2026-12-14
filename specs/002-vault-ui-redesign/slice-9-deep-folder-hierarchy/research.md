# Research & Architectural Decisions: Slice 9 — Deep Folder Hierarchy Creation & Group Admin Subfolder Requests

**Branch**: `002-vault-ui-redesign` | **Baseline**: `ca34306` | **Date**: 2026-12-13 | **Spec**: [spec.md](spec.md)

This Phase 0 research log resolves every backend, security, database, OpenAPI contract, frontend tree-UX, and regression-compatibility decision for Slice 9 prior to Phase 1 design and Phase 2 task decomposition.

---

## R-01: Single-Query Hidden Tree Endpoints vs. Client-Side Recursive Crawling of `GET /api/v1/folders`

- **Decision**: Introduce two dedicated hidden read-only endpoints mounted with `include_in_schema=False` in a new router `backend/app/api/v1/folder_trees.py`:
  1. `GET /api/v1/admin/folders/tree` (`SUPER_ADMIN` only, returning all active folders across all depths in deterministic iterative DFS pre-order);
  2. `GET /api/v1/group-admin/groups/{group_id}/folders/tree` (dedicated `GROUP_ADMIN` of `group_id` only, returning strictly all active folders & descendant subfolders where `group_id` holds direct or closure-inherited `READ`/`WRITE` permission in deterministic iterative DFS pre-order).
- **Rationale**:
  1. **Eliminates `N+1` HTTP fan-out and Audit Log flooding**: `FolderService.list_folders` (`backend/app/application/folder_service.py:108–120`) commits one `DOCUMENT_LIST_SEARCH` row to `audit_logs` on every call. Crawling an 80-folder hierarchy client-side via `GET /api/v1/folders?parent_id=...` would fire 81 HTTP requests and insert 81 audit rows on every single page load or refresh. A single SQL query produces 1 HTTP request and 1 concise fail-closed audit row.
  2. **Closes the `GROUP_ADMIN` multi-group & dual-role mismatch**: `GET /api/v1/folders` (`folder_permission_repo.py:249–329`) unions ALL groups the user belongs to (and returns ALL vault folders with `ADMIN` for dual-role `SUPER_ADMIN` + `GROUP_ADMIN` users). In contrast, `POST /api/v1/folder-requests` (`folder_service.py:461–469`) validates `resolve_group_folder_permission(group_id=payload.group_id, folder_id=parent_folder_id)`. Scoping `GET /api/v1/group-admin/groups/{group_id}/folders/tree` strictly to `group_folder_permissions.group_id = :group_id` joined over `folder_closure` makes the returned tree **100% mathematically identical** to the set of valid `parent_folder_id` targets accepted by `POST /api/v1/folder-requests`.
  3. **Preserves locked OpenAPI & `FolderResponse` contracts**: `test_us6_openapi_and_security_redlines.py:68–75` locks the generated OpenAPI schema at **30 paths / 37 operations**, and `test_us2_folders_permissions_contract.py:102` locks `FolderResponse` to exact **6 keys** (`id`, `parent_id`, `name`, `system_tags`, `effective_permission`, `created_at`). Using `include_in_schema=False` follows the proven Slice 5 / Slice 7 / Slice 8 pattern while keeping `folders.py`, `group_admin.py`, `schemas_folders.py`, and frozen `openapi.yaml` 100% untouched.
- **Alternatives Considered**:
  - *Client-side recursive BFS on `GET /api/v1/folders`*: Rejected due to `N+1` latency, `N+1` audit log pollution, `page_size <= 100` truncation, and inability to isolate a single `group_id` for multi-group / dual-role Group Admins.
  - *Adding `?flat=true&group_id=...` query params and extra fields to `GET /api/v1/folders`*: Rejected because it alters the locked public `/folders` OpenAPI specification and violates `test_us2_folders_permissions_contract.py:102` exact-key assertions.

---

## R-02: Zero-Migration Verification & Iterative Stack-Based DFS Ordering (Arbitrary Depth Safety)

- **Decision**: Require **zero** Alembic migrations (keeping head at `0004_username_password_auth (head)`) and assemble deterministic DFS pre-order tree sequences using an **explicit iterative stack** in both Python (`folder_permission_repo.py`) and TypeScript (`frontend/src/utils/folderTree.ts`).
- **Rationale**:
  1. **Database schema already supports arbitrary depth**: `folders` (`orm_models.py:218–272`) already indexes `parent_id` (`idx_folders_parent`) and `(parent_id, name_normalized)` (`uq_folders_parent_name_norm`, `NULLS NOT DISTINCT`), and `folder_closure` (`orm_models.py:277–296`) already indexes `(descendant_id, depth)` and `(ancestor_id, depth)` with unconstrained `depth >= 0`. Both `create_folder_direct` and `submit_folder_request`/`approve_folder_request` already work at arbitrary depth (`test_us2_folders_and_inheritance.py:397–409`).
  2. **Zero recursion limit failures**: Python's default recursion limit is `1000`. Using an iterative `stack: list[tuple[UUID, int, tuple[str, ...]]]` guarantees `O(V)` time and zero `RecursionError` / JS call-stack overflow even for deep chains (`depth >= 25` or `1000+`).
  3. **Deterministic sibling ordering**: At every level, children are sorted strictly by `(folder.name_normalized, str(folder.id))` (matching `list_folders_for_super_admin` and `list_authorized_folders_for_user`), pushed onto the stack in reverse order so popping produces canonical root-first pre-order DFS traversal.
- **Alternatives Considered**:
  - *PostgreSQL `WITH RECURSIVE` CTE*: Unnecessary because `folder_closure` already computes transitive authorization in a single indexed non-recursive join, and fetching the authorized rows once + running iterative DFS in Python avoids recursive SQL path-string sorting subtleties with Persian `name_normalized`.
  - *Recursive Python/TS tree builder*: Rejected because deep pathological hierarchies could hit stack limits.

---

## R-03: Zero Existence Leakage for Disconnected Group Admin Entry Roots

- **Decision**: Inside `list_authorized_folder_tree_for_group(session, group_id=group_id)`:
  1. Compute the authorized set `A` of active (`deleted_at IS NULL`) folders reachable from `group_folder_permissions` where `group_id = :group_id` joined on `folder_closure.ancestor_id`.
  2. For every folder `f` in `A`:
     - If `f.parent_id` is `None` **or** `f.parent_id not in A`, treat `f` as an **entry root** of Group G's tree: emit `parent_id = None`, `depth = 0`, and `path_segments = [f.name]`.
     - Otherwise (`f.parent_id in A`), link `f` under `f.parent_id`: emit `parent_id = f.parent_id`, `depth = parent.depth + 1`, and `path_segments = [*parent.path_segments, f.name]`.
     - Compute `child_count` strictly as the count of direct active children of `f` that are **also in `A`**.
- **Rationale**:
  - If a vault has `SecretRoot -> DeptA -> Team1 -> Leaf` and Group G is granted `READ` only on `DeptA`, `SecretRoot` is NEVER returned as a node, NEVER referenced by `parent_id` UUID, and NEVER leaked into `path_segments` (`["DeptA", "Team1", "Leaf"]`).
  - Meanwhile, `DeptA.id` remains a real non-root folder UUID in PostgreSQL, so `POST /api/v1/folder-requests` with `parent_folder_id = DeptA.id` (or `Team1.id` or `Leaf.id`) succeeds cleanly while `parent_folder_id = SecretRoot.id` fails with `404` (`GROUP_PARENT_FOLDER_UNAUTHORIZED`).
  - Existing `system_tags` are fetched via `get_system_tags_map` identically to `GET /api/v1/folders` so `SystemTagChips` behave consistently across Vault Workspace and Group Admin Panel.
- **Alternatives Considered**:
  - *Exposing raw `folder.parent_id` even when parent is unauthorized*: Rejected because leaking an unauthorized folder UUID violates zero-existence-leakage principles and forces every client to handle dangling parent pointers inconsistently.

---

## R-04: Security Guards, `must_change_password` Gate & Fail-Closed Audit Actions

- **Decision**:
  1. Both endpoints depend on `get_current_actor` (`backend/app/api/deps.py`), automatically enforcing `401 UNAUTHORIZED` for unauthenticated/revoked/expired sessions and `403 PASSWORD_CHANGE_REQUIRED` when `must_change_password = true` (Slice 8 `FR-009`).
  2. `GET /api/v1/admin/folders/tree` enforces `authz_service.require_super_admin(..., denied_action="ADMIN_FOLDER_TREE_LIST", target_type=AuditTargetType.FOLDER)` returning `403 FORBIDDEN` + fail-closed `AUTHZ_DENIED` for any regular user or `GROUP_ADMIN`. On success, commits `AuditActionType.DOCUMENT_LIST_SEARCH` (`target_type=FOLDER`, `result_count=len(items)`, `detail_note="Super Admin full folder hierarchy tree listed"`) BEFORE returning (`503 AUDIT_UNAVAILABLE` on failure).
  3. `GET /api/v1/group-admin/groups/{group_id}/folders/tree` enforces `authz_service.require_group_admin(actor, group_id=group_id, denied_action="GROUP_ADMIN_FOLDER_TREE_LIST")` returning uniform `404 NOT_FOUND` + fail-closed `AUTHZ_DENIED` (`GROUP_ADMIN_SCOPE_DENIED`) for any non-Group-Admin, other-group Group Admin, or non-admin Super Admin (matching `group_admin.py` and `audit_query_service.py` 100%). On success, commits `AuditActionType.GROUP_ACTIVITY_INSPECT` (`target_type=GROUP`, `target_id=group_id`, `result_count=len(items)`, `detail_note="Group Admin authorized folder hierarchy tree listed"`) BEFORE returning (`503 AUDIT_UNAVAILABLE` on failure).
  4. Zero new `AuditActionType` enum members and zero new `AuditSafeDetails` fields are required (`result_count` and `detail_note` are already allowlisted in `AuditSafeDetails`).
- **Rationale**: Reuses proven existing fail-closed audit primitives and authorization boundaries with zero schema churn in `models.py` or `audit_service.py`.

---

## R-05: Admin Panel Deep-Tree UX, Single-Orange-CTA Lock & Exact Accessible-Name Compatibility

- **Decision**:
  1. **Full-Path Unambiguous Labels**: Format every `<select>` option and target-parent preview using `path_segments.join(" / ")` (e.g. `مالی / قراردادها / ۱۴۰۴ / فصل اول`). For depth `0` folders, `path_segments.join(" / ") === folder.name`, preserving 100% compatibility with existing tests.
  2. **Expandable Tree with Per-Node Quick Subfolder Actions**:
     - `SuperAdminGovernanceTab`: «فهرست پوشه‌های سامانه» becomes an expandable dark RTL hierarchical tree table (expanded by default so deep folders are immediately discoverable, with instant Persian/Arabic `normalizeFa` search filter retaining ancestor context). Each row displays clamped RTL indentation, depth pill (`لایه N` when `depth > 0`), expand/collapse toggle (`aria-label="بستن زیرپوشه‌ها"` / `"باز کردن زیرپوشه‌ها"`), locked `SystemTagChips`, short ID, secondary non-orange **«+ زیرپوشه»** button (opening `create-folder-modal` pre-selected to that folder), and existing **«ویرایش / جابه‌جایی»** button (filtering out `editingFolder.id` and all transitive descendants via `collectSubtreeFolderIds`). Sole `.vault-cta-orange` remains `+ ایجاد پوشه مستقیم` (`1` total in Tab 4).
     - `GroupAdminPage`: Column 1 («پوشه‌های مجاز گروه») becomes an expandable dark RTL authorized tree (expanded by default, optional instant search filter). Each node has: (a) an optional expand/collapse button (`aria-label="بستن زیرپوشه‌ها"` / `"باز کردن زیرپوشه‌ها"` — **not** repeating the folder name), (b) the main folder-selection button displaying `folder.name`, depth/path cue, `EffectivePermissionBadge`, and `SystemTagChips` (preserving unique `getByRole("button", { name: /کارتابل قراردادهای جاری/ })` matching in `admin_panels_redesign.test.tsx:518, 544`!), and (c) a compact secondary non-orange quick button (`aria-label="درخواست زیرپوشه"`, text `"+ زیرپوشه"` — **not** repeating the folder name and **never** using `.vault-cta-orange`!) that opens `group-folder-request-modal` pre-selected to that node! Sole `.vault-cta-orange` remains `+ درخواست ایجاد پوشه` (`1` total in `GroupAdminPage`).
  3. **Request Queues Display Target Parent Path**: Both `SuperAdminGovernanceTab` («صف بررسی درخواست‌های ایجاد پوشه») and `GroupAdminPage` («وضعیت درخواست‌های ایجاد پوشه») resolve `req.parent_folder_id` via an `O(1)` `foldersById` lookup map from the loaded tree and render `والد: <full path>` beneath `req.proposed_name` — requiring zero changes to the locked 12-key `FolderRequestResponse` schema.
  4. **`320px` Deep-Tree Overflow Guard**: Clamp visual RTL right-padding to `Math.min(depth, 5) * 14` px (compact/sidebar/card) or `Math.min(depth, 6) * 16` px (table) inside `min-w-0` / `overflow-x-auto` containers, supplemented by `لایه {toPersianDigits(depth + 1)}` badge and `title={fullPath}` tooltip so depth `12+` never overflows `320px`.
- **Alternatives Considered**:
  - *Including folder name inside per-row quick action `aria-label` (e.g. `درخواست زیرپوشه داخل کارتابل قراردادهای جاری`)*: **Rejected** because `admin_panels_redesign.test.tsx:544` runs `screen.getByRole("button", { name: /کارتابل قراردادهای جاری/ })`, which would fail with multiple matching elements!
  - *Replacing `<select>` with a custom ARIA combobox inside modals*: **Rejected** because `admin_panels_redesign.test.tsx:1003, 1037` and native mobile accessibility rely on standard `<select>` elements (`user.selectOptions(...)`), and full-path DFS-ordered `<option>` labels work natively across desktop and mobile RTL browsers.

---

## R-06: Contextual Vault Workspace Quick Actions (`VaultPanelPage` & `VaultFilterBar`) & Zero-Regression Guards

- **Decision**: Add optional contextual non-orange triggers inside the header of `VaultFilterBar` («زیرپوشه‌های مجاز این مسیر»), wired from `VaultPanelPage` using two lightweight `DarkModalShell` (`z-50`) dialogs in `frontend/src/components/FolderQuickActionModals.tsx`:
  - **`SUPER_ADMIN`**: sees secondary non-orange button «+ ایجاد پوشه» (at vault root `activeFolder === null`) or «+ ایجاد زیرپوشه» (inside any navigated folder `activeFolder !== null`), strictly guarded by `me.user.is_super_admin && typeof client.createFolderDirect === "function"`.
  - **Non-Super-Admin `GROUP_ADMIN`**: sees secondary non-orange button «+ درخواست زیرپوشه» strictly when `activeFolder !== null && me.administered_group_ids.length > 0 && typeof client.submitFolderRequest === "function"`. Strictly hidden at vault root (`activeFolder === null`) and strictly hidden for regular users.
  - Both modals display the current breadcrumb path, coordinate with `hasStackedModal` (`VaultPanelPage.tsx:800+`) so `Escape` never dismisses an underlying `DocumentInspectorDrawer`, wire `onUnauthorized` on HTTP `401`, and fire **zero** additional API calls on `VaultPanelPage` mount.
- **Rationale**:
  - Satisfies users who naturally navigate deep into the Vault Workspace via «مرورگر پوشه‌های مجاز» and expect to create or request a subfolder right inside the leaf folder they just opened.
  - Preserves `VaultToolbar.tsx` 100% untouched (strictly `1` `.vault-cta-orange` = `+ بارگذاری سند` when writable, `0` when read-only).
  - Preserves `vault_workspace_shell.test.tsx:113` (`expect(client.listFolders).toHaveBeenCalledTimes(1)`) and all 135 existing frontend tests 100% unmodified because legacy mock clients omit `createFolderDirect` / `submitFolderRequest`.

---

## R-07: Backward Compatibility with Partial Legacy Frontend Mocks & Locked `409` Substring

- **Decision**:
  1. In `SuperAdminPage.tsx`: call `client.listAdminFolderTree()` when `typeof client.listAdminFolderTree === "function"`, otherwise fall back transparently to `client.listFolders({ page: 1, page_size: 100 })`.
  2. In `GroupAdminPage.tsx`: call `client.listGroupAdminFolderTree(selectedGroupId)` when `typeof client.listGroupAdminFolderTree === "function"`, otherwise fall back transparently to `client.listFolders({ page: 1, page_size: 100 })`.
  3. In `frontend/src/utils/folderTree.ts`: `normalizeFolderTreeNodes` accepts either server-enriched `FolderTreeNodeResponse[]` or plain `FolderResponse[]`, deriving `depth`, `child_count`, and `path_segments` cleanly even when mock folders carry a dangling external `parent_id` (as in `admin_panels_redesign.test.tsx:381–398`, where `GA_FOLDERS` has `parent_id: "fld-root"` not present in the array).
  4. In `frontend/src/api/client.ts`: any dedicated Persian mapping for `409 DUPLICATE_FOLDER_NAME` MUST preserve the exact substring `"تعارض داده"` (e.g., `"تعارض داده: پوشه‌ای با این نام در همین مسیر والد از قبل وجود دارد."`) so `admin_panels_redesign.test.tsx:585` (`expect(...).toHaveTextContent("تعارض داده")`) stays 100% green unmodified, alongside a clear Persian mapping for `409 FOLDER_CYCLE_CONFLICT` (`"تعارض داده: امکان انتقال پوشه به داخل خودش یا زیرپوشه‌های آن وجود ندارد."`).
- **Rationale**: Eliminates every possible false regression across all `12` existing frontend test files (`135` tests) without compromising production UX.
