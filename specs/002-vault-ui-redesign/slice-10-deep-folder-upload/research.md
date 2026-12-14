# Research & Architectural Decisions: Slice 10 — Deep Folder Hierarchy Document Upload

**Branch**: `002-vault-ui-redesign` | **Baseline**: `39acb39` | **Date**: 2026-12-13 | **Spec**: [spec.md](spec.md)

This Phase 0 research log resolves every backend, authorization, OpenAPI contract, frontend upload-picker UX, sidebar tree navigation, and regression-compatibility decision for Slice 10 prior to implementation.

---

## R-01: Dedicated Hidden User-Scoped Tree Endpoint (`GET /api/v1/folders/tree`) vs. Client-Side Crawling of `GET /api/v1/folders`

- **Decision**: Add ONE hidden read-only endpoint **`GET /api/v1/folders/tree`** (`include_in_schema=False`, optional `writable_only: bool = False`) inside existing `backend/app/api/v1/folder_trees.py`, reusing locked Slice 9 `FolderTreeResponse` / `FolderTreeNodeResponse` (`schemas_folder_tree.py`) and existing `router.py` registration untouched.
- **Rationale**:
  1. **Zero `N+1` fan-out & single fail-closed audit row**: Crawling `GET /api/v1/folders?parent_id=...` recursively from `VaultPanelPage` would fire `N+1` HTTP requests and write `N+1` `DOCUMENT_LIST_SEARCH` rows to `audit_logs` on every mount, while truncating folders above `page_size <= 100`.
  2. **Solves the hidden `READ`-root / deep-`WRITE`-subfolder defect**: Today `VaultPanelPage` computes root upload capability from `listFolders({ parent_id: undefined, page: 1, page_size: 20 })`. When a user holds `READ` on Layer-1 `مالی` and `WRITE` on Layer-3 `مالی / قراردادها / ۱۴۰۴`, root `listFolders` returns zero `WRITE` items, hiding «+ بارگذاری سند» completely at Vault Root. A single-query user tree (`folder_closure` + `group_folder_permissions` + `group_memberships`) immediately surfaces every authorized folder across depths `0..N` with exact `MAX` effective permission (`WRITE > READ`).
  3. **Preserves locked OpenAPI & `FolderResponse` contracts**: `GET /api/v1/folders/tree` mounts with `include_in_schema=False`, keeping frozen `specs/001-core-archival-vault/contracts/openapi.yaml` and live generated OpenAPI locked at **30 paths / 37 operations**, keeping 6-key `FolderResponse` untouched, and requiring **zero** Alembic migrations (`0004_username_password_auth (head)`).
- **Alternatives Considered**:
  - *Reusing `GET /api/v1/admin/folders/tree` or `GET /api/v1/group-admin/groups/{id}/folders/tree`*: Impossible for regular users (`403`/`404`) and wrong scope for multi-group users (`group-admin` tree isolates a single administered group whereas Vault upload authorizes the union of all groups a user belongs to).
  - *Adding `?flat=true` to public `GET /api/v1/folders`*: Rejected because it mutates the frozen public `001` OpenAPI schema and violates 6-key `FolderResponse` contract assertions.

---

## R-02: Zero Existence Leakage & `writable_only=true` Path Semantics

- **Decision**:
  1. Inside `FolderRepository.list_authorized_folder_tree_for_user(session, user_id=actor.user_id)`:
     - Compute the authorized set `A` of active (`deleted_at IS NULL`) folders reachable from ANY group in `group_memberships WHERE user_id = :user_id` joined to `group_folder_permissions` and `folder_closure.ancestor_id`, computing `MAX` rank (`WRITE=2`, `READ=1`).
     - Assemble deterministic iterative DFS pre-order via existing `_build_dfs_folder_tree(..., expose_unauthorized_parent_id=False)` (zero recursion, safe at depth `30+`).
     - Any folder whose DB `parent_id` is NOT in `A` becomes an entry root (`parent_id = None`, `depth = 0`, `path_segments = [folder.name]`), guaranteeing zero UUID or name leakage of unauthorized ancestors.
  2. When `writable_only=True`: filter the already-assembled authorized `FolderTreeRow` list to `[row for row in rows if row.effective_permission.allows_write()]`. Because `path_segments` was computed strictly from `A` (folders already authorized for this user!), a `WRITE` leaf under an authorized `READ` ancestor `["مالی", "قراردادها", "۱۴۰۴"]` retains its unambiguous authorized path without leaking any unauthorized ancestor, while `VaultPanelPage` calls default `writable_only=False` once to power BOTH the sidebar tree and writable upload destinations in a single round-trip!
- **Rationale**: Single-pass consistency between `SidebarNav`, `VaultPanelPage`, and `UploadDocumentModal` with strict zero-leakage guarantees.

---

## R-03: `POST /api/v1/folders/{folder_id}/documents` Already Supports Arbitrary Depth

- **Decision**: Keep `backend/app/api/v1/documents.py`, `backend/app/application/document_service.py`, `backend/app/domain/authorization.py`, and `backend/app/application/system_tag_service.py` **100% unmodified** and cover arbitrary-depth (`depth 0..6`) uploads explicitly via new PostgreSQL 16 integration tests (`test_slice10_deep_folder_upload.py`).
- **Rationale**: Read-only verification at `39acb39` confirmed:
  - `DocumentService.upload_document` authorizes `PermissionLevel.WRITE` via `AuthorizationService.resolve_effective_folder_permission` (which traverses `folder_closure` downward across all user groups at arbitrary depth);
  - `SystemTagService.tag_new_document` attaches all root-first ancestor + self System Tags via `folder_closure` atomically;
  - `AuditService.record_in_transaction` commits fail-closed `DOCUMENT_UPLOAD` inside the same ACID transaction with zero-orphan blob cleanup on rollback (`503 AUDIT_UNAVAILABLE`).

---

## R-04: Dual-Mode Deep Destination Picker Inside `UploadDocumentModal` (100% Backward-Compatible with Locked Slice 4 Tests)

- **Decision**:
  1. **Destination Selection Mode (`!folderId` at Vault Root, or ONLY when the user explicitly clicks opt-in «انتخاب مقصد دیگر»)**:
     - Keep `<select id="upload-destination-folder" required>` with label `پوشه مقصد *` populated strictly with writable (`WRITE`/`ADMIN`) normalized tree nodes using `formatFolderOptionLabel(node)`.
       - For flat depth-0 arrays (such as locked `document_modals.test.tsx:608–620` passing `[WRITABLE_FOLDER_A, WRITABLE_FOLDER_B]`), `formatFolderOptionLabel(node) === node.name`, preserving exact option labels `["بایگانی مالی", "قراردادهای کلان"]` 100% unmodified!
       - For deep hierarchies (`depth >= 1`), options display unambiguous full paths (`حوزه مالی / اداره قراردادها / سال ۱۴۰۴ / برگ نهایی`).
     - Whenever deep writable nodes exist (`writableTreeNodes.some((n) => n.depth > 0)`):
       - Show a compact dark RTL search input (`aria-label="جست‌وجو در پوشه‌های مقصد مجاز"`) filtering by normalized Persian/Arabic name or path (`normalizeFa`).
       - Show a scrollable compact expandable dark RTL destination tree (`aria-label="درخت پوشه‌های مقصد بارگذاری"`, `max-h-[200px] overflow-y-auto`, clamped indentation via `computeClampedIndentPx(depth, true)` safe at `320px`) built via `buildUploadSelectableTree(authorizedNodes)`:
         - Writable (`WRITE`/`ADMIN`) rows are selectable buttons syncing bidirectionally with `<select id="upload-destination-folder">`.
         - `READ`-only ancestors required solely to reach nested `WRITE` descendants render as muted, non-selectable context headers (`خواندن`) so users see the true hierarchy while NEVER being able to select a `READ`-only destination.
       - Show a selected full-path preview (`data-testid="upload-destination-path-preview"`).
  2. **Active Writable Folder Direct-Upload Mode (`folderId` provided)**:
     - Clearly displays the full authorized hierarchy path (`L0 / L1 / ... / active`) inside `upload-fixed-folder-badge` as the fixed destination and uploads directly to `folderId` without rendering `پوشه مقصد *` or any destination tree/search (preserving locked `document_modals.test.tsx:594–597` 100% unmodified!).
     - Only when additional writable destinations exist besides `folderId` (`writableTreeNodes.some((n) => n.id !== folderId)`), offers a compact secondary **non-orange** opt-in button **«انتخاب مقصد دیگر»** so the destination picker activates strictly on demand (with **«بازگشت به پوشه جاری»** snapping back to fixed `folderId`).
  3. **Single-Orange-CTA Lock**: Sole `.vault-cta-orange` inside `UploadDocumentModal` remains **«ثبت و بارگذاری»**.

---

## R-05: Deep Expandable `SidebarNav` / `MobileNavDrawer` & Full Breadcrumb Reconstruction in `App.tsx`

- **Decision**:
  1. In `VaultPanelPage.tsx`: publish the full normalized authorized tree (`authorizedFolderTree`) via `onSidebarFoldersChange` when `client.listUserFolderTree` is present (falling back cleanly to root `listFolders` items for legacy mocks).
  2. In `SidebarNav.tsx` and `MobileNavDrawer.tsx`: normalize `sidebarFolders` via `normalizeFolderTreeNodes` and render an expandable dark RTL folder tree down to the deepest leaf (`computeClampedIndentPx(depth, true)`, expand/collapse chevron button with `aria-label="بستن زیرپوشه‌ها"` / `"باز کردن زیرپوشه‌ها"` ONLY when `child_count > 0`, `نوشتن`/`خواندن` pill, full-path `title` tooltip).
  3. In `App.tsx`: update `handleSelectSidebarFolder(folder)` to reconstruct the full ancestor breadcrumb trail `[L0, L1, ..., folder]` via pure iterative `buildFolderBreadcrumbTrail(normalizeFolderTreeNodes(sidebarFolders), folder.id)` instead of hardcoding `[folder]`.
- **Rationale**: Jumping directly to any deep leaf in the sidebar now populates the complete `TopHeaderBar` breadcrumb path, preserves ancestor `WRITE` inheritance in `computeUploadCapability`, and opens «+ بارگذاری سند» bound to that deep leaf with full path context.

---

## R-06: Partial-Mock Backward Compatibility Across All 14 Locked Frontend Test Files (`149` Tests)

- **Decision**:
  - Guard `client.listUserFolderTree` strictly with `typeof client.listUserFolderTree === "function"` in `VaultPanelPage.tsx`.
  - When absent (all 14 existing frontend test files!), `VaultPanelPage` issues **zero** extra API calls (`listFolders` stays at strictly `1` call on mount as asserted by `vault_workspace_shell.test.tsx:113` and `deep_folder_hierarchy.test.tsx:761`).
  - Keep `frontend/src/utils/vaultPermissions.ts`, `VaultToolbar.tsx`, `DarkModalShell.tsx`, `WorkspaceIcons.tsx`, `index.css`, and `tailwind.config.ts` **100% untouched**.
