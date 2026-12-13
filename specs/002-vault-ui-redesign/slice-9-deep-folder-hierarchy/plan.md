# Implementation Plan: Archival Vault UI Redesign — Slice 9: Deep Folder Hierarchy Creation & Group Admin Subfolder Requests

**Branch**: `002-vault-ui-redesign` | **Date**: 2026-12-13 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification `specs/002-vault-ui-redesign/slice-9-deep-folder-hierarchy/spec.md` (`F1`–`F4`), baseline stable Slice 8 commit `ca34306` (`158` backend tests green, `135` frontend tests across `12` files green, Alembic head `0004_username_password_auth`, frozen OpenAPI locked at `30 paths / 37 operations`, `36` locked `Vault Dark Tokens`).

> Companion artifacts: [research.md](research.md) · [data-model.md](data-model.md) · [quickstart.md](quickstart.md) · [contracts/folder-tree-delta.yaml](contracts/folder-tree-delta.yaml) · [tasks.md](tasks.md).

---

## Summary

Slice 9 removes the root-only / top-level-only folder hierarchy restriction reported after Slice 8 by enabling arbitrary-depth folder navigation, direct subfolder creation (`SUPER_ADMIN`), and subfolder creation requests (`GROUP_ADMIN`) across **every** layer from top-level roots through intermediate branches down to the deepest leaf subfolder — with **zero database migrations**, **zero new dependencies**, **zero edits to the locked 30/37 OpenAPI contract or 36 dark design tokens**, and **100% unmodified pass of all 158 backend and 135 frontend baseline tests**:

1. **Backend Single-Query Authorized Folder Trees (`F3`)**: Add two read-only hidden routes (`include_in_schema=False`) in a dedicated router `backend/app/api/v1/folder_trees.py` backed by additive methods in `FolderRepository` and `FolderService` (using pure **iterative stack-based DFS** for stack-safe arbitrary depth):
   - `GET /api/v1/admin/folders/tree`: `SUPER_ADMIN`-only (`require_super_admin` → `403` + fail-closed `AUTHZ_DENIED`), returning every active folder across all depths (`0..N`) with `depth`, `child_count`, `path_segments`, and `system_tags`, committing fail-closed `DOCUMENT_LIST_SEARCH` before returning.
   - `GET /api/v1/group-admin/groups/{group_id}/folders/tree`: dedicated `GROUP_ADMIN` of `group_id` only (`require_group_admin` → uniform `404` + fail-closed `AUTHZ_DENIED`), executing a single `folder_closure` + `group_folder_permissions` CTE scoped strictly to `group_id` (zero cross-group leakage for multi-group or dual-role accounts, stripping unauthorized parent IDs/names from disconnected entry roots), committing fail-closed `GROUP_ACTIVITY_INSPECT` before returning.
   - Existing write endpoints (`POST /api/v1/admin/folders`, `PATCH /api/v1/admin/folders/{id}`, `POST /api/v1/folder-requests`, `POST /api/v1/admin/folder-requests/{id}/approve`) **already** support arbitrary depth via `folder_closure` and require **zero** edits.
2. **Frontend Pure Iterative Tree Engine & API Client Parity (`F1`, `F2`, `F4`)**: Add `FolderTreeNodeResponse` / `FolderTreeResponse` + `listAdminFolderTree()` / `listGroupAdminFolderTree(groupId)` + `"تعارض داده"`-preserving `409 DUPLICATE_FOLDER_NAME` / `FOLDER_CYCLE_CONFLICT` mappings in `frontend/src/api/client.ts`; add pure DOM-free iterative tree helpers in `frontend/src/utils/folderTree.ts` (handling both enriched server tree payloads and flat `FolderResponse[]` fallback arrays from partial legacy mocks, descendant cycle exclusion, Persian/Arabic normalized search retaining ancestor chains, collapse/expand filtering, and clamped RTL indentation for `320px` safety).
3. **Super Admin & Group Admin Dark RTL Deep-Tree Panels (`F1`, `F2`, `F4`)**:
   - Upgrade `SuperAdminPage.tsx` + `SuperAdminGovernanceTab.tsx` to load the full tree (`listAdminFolderTree` with `listFolders` fallback), render «فهرست پوشه‌های سامانه» as an expandable dark RTL hierarchical tree with search filter and per-row non-orange «+ زیرپوشه» trigger (pre-selecting `parent_id`), populate all 4 Tab 4 folder `<select>` dropdowns with full deep hierarchy paths (`edit-folder-modal` automatically excluding self and all transitive descendants), and display resolved target parent folder paths on the folder request review queue.
   - Upgrade `GroupAdminPage.tsx` to load the strictly single-group authorized tree (`listGroupAdminFolderTree(selectedGroupId)` with `listFolders` fallback), render Column 1 («پوشه‌های مجاز گروه») as an expandable dark RTL authorized tree down to the deepest leaf with search filter, live deep-node member access matrix selection, and per-node non-orange `"+ زیرپوشه"` (`aria-label="درخواست زیرپوشه"`) trigger, populate «درخواست ایجاد زیرپوشه جدید» with every authorized folder's full path (never root) + selected path preview, and display resolved parent paths in the request status table.
4. **Contextual Vault Workspace Deep Subfolder Modals (`F1`, `F2`, `F4`)**: Add `frontend/src/components/FolderQuickActionModals.tsx` (`VaultCreateSubfolderModal` for `SUPER_ADMIN`, `VaultRequestSubfolderModal` for non-Super-Admin `GROUP_ADMIN`) wired via optional secondary non-orange triggers inside `VaultFilterBar.tsx` («مرورگر پوشه‌های مجاز») and `VaultPanelPage.tsx` (`hasStackedModal` coordinated, zero extra mount calls, strictly hidden for regular users and hidden at vault root for `GROUP_ADMIN`).

---

## Locked Visual Design Mapping (Exclusive Consumption of the 36 Existing `Vault Dark Tokens`)

Zero edits to `frontend/src/index.css` or `frontend/tailwind.config.ts`. Zero new icon files needed (all icons — `FolderIcon`, `FolderOpenIcon`, `PlusIcon`, `ChevronLeftIcon`, `ChevronDownIcon`, `SearchIcon`, `CloseIcon` — already exist offline in `frontend/src/components/WorkspaceIcons.tsx`).

| Slice 9 visual role | Locked Token(s) | Layout & Contrast Rule |
| :--- | :--- | :--- |
| Expandable tree rows & Group Admin folder cards | `--vault-surface-primary`, `--vault-surface-elevated`, `--vault-surface-active-pill`, `--vault-border-divider`, `--vault-workspace-text-primary/secondary/muted` | Clamped RTL right-indentation (`Math.min(depth, 5..6) * 14..16px`) inside `min-w-0` / `overflow-x-auto`; zero horizontal overflow at `320px` |
| Depth badge (`لایه ۲`, `لایه ۵`) & full-path breadcrumb cue | `--vault-surface-primary`, `--vault-border-divider`, `--vault-workspace-text-muted` | Compact `tabular-cell` pill (`text-[10px]`) + full-path `title` tooltip |
| Sole primary orange CTAs (unchanged) | `--vault-accent-orange-start`, `--vault-accent-orange-end` | Strictly max **1** `.vault-cta-orange` per view: `+ ایجاد پوشه مستقیم` (Tab 4), `+ درخواست ایجاد پوشه` (`GroupAdminPage`), `+ بارگذاری سند` (writable `VaultPanelPage`) |
| New contextual «+ زیرپوشه» / «+ درخواست زیرپوشه» triggers | `--vault-surface-elevated`, `--vault-surface-active-pill`, `--vault-border-divider`, `--vault-semantic-info`, `--vault-semantic-info-tint` | Strictly secondary non-orange buttons (**never** `.vault-cta-orange`, **never** `data-primary-cta="true"`) |
| Tree search filter inputs | `--vault-surface-elevated`, `--vault-border-divider`, `--vault-workspace-text-primary/muted` | Dark RTL `h-[34px]` input with `SearchIcon` & inline clear button (`CloseIcon`), `vault-focus-ring` |
| Contextual Vault create/request modals | Reuses locked `DarkModalShell` (`z-50`, `--vault-surface-primary`, `--vault-surface-table-header`, `--vault-border-divider`) | `<fieldset disabled={busy}>`, `Escape` coordinated with `hasStackedModal`, focus restoration, `401` → `onUnauthorized`, zero overflow at `320px` |
| Validation, `404`, `409`, `503 AUDIT_UNAVAILABLE` alerts | `--vault-error-bg`, `--vault-error-border`, `--vault-error-text`, `--vault-semantic-danger-tint` | Accessible `role="alert"` dark banners preserving typed name and selected parent folder |

---

## Technical Context

**Language/Version**: Existing Python 3.12 async FastAPI + SQLAlchemy 2.0 + Pydantic v2 backend (`ruff`, `mypy --strict`) and existing React 18 + TypeScript 5 + Tailwind CSS frontend (`tsc --noEmit`, Vitest + Testing Library, Vite offline build).

**Primary Dependencies**: **Zero** new Python packages and **zero** new `npm` packages (`backend/pyproject.toml`, `frontend/package.json`, `frontend/package-lock.json` remain byte-identical to `ca34306`).

**Storage**: Existing PostgreSQL 16 schema at `0004_username_password_auth (head)` with **zero** new migrations and **zero** privilege changes to `archive_runtime`.

**Testing**: All **158 existing backend tests** and all **135 existing frontend tests across 12 files** remain **100% unmodified**; add `2` new backend suites (`test_slice9_folder_tree_ordering.py` + `test_slice9_deep_folder_hierarchy.py`) and `2` new frontend suites (`folder_tree_utils.test.ts` + `deep_folder_hierarchy.test.tsx`).

**Target Platform**: Existing isolated Docker Compose stack (`deploy/` completely untouched). Rebuild `backend` and `frontend` images for live browser verification (no DB migration step required).

**Project Type**: Full-stack isolated enterprise archival web application (`backend/` + `frontend/`).

**Performance Goals**: Single-query SQL CTE + indexed `folder_closure` lookup + `O(V log V)` iterative DFS tree assembly returning full trees in single-digit milliseconds (< 50 ms for hundreds of folders), eliminating `N+1` requests and `N+1` audit log writes.

**Constraints**:
- **Zero modifications** to: `deploy/`, `specs/001-core-archival-vault/` (including frozen `openapi.yaml`), closed Slice 1–8 specs, `.specify/memory/constitution.md`, `backend/pyproject.toml`, `backend/alembic.ini`, `backend/alembic/versions/*`, `backend/app/config.py`, `backend/app/domain/models.py`, `backend/app/domain/authorization.py`, `backend/app/application/audit_service.py`, `backend/app/application/system_tag_service.py`, `backend/app/infrastructure/db/orm_models.py`, `backend/app/api/deps.py`, `backend/app/api/errors.py`, `backend/app/api/v1/{folders,folder_requests,permissions,group_admin,schemas_folders,documents,auth,admin_users,admin_groups,admin_user_password,admin_document_lifecycle,audit_logs,identity,health}.py`, `backend/tests/conftest.py`, **all 158 existing backend tests**, `frontend/package.json`, `frontend/package-lock.json`, `frontend/src/index.css`, `frontend/tailwind.config.ts`, `frontend/src/auth/tokenStorage.ts`, `frontend/src/components/DarkModalShell.tsx`, `frontend/src/components/WorkspaceIcons.tsx`, `frontend/src/components/VaultToolbar.tsx`, `frontend/src/components/admin/SuperAdminRecycleBinSection.tsx`, `frontend/src/utils/vaultPermissions.ts`, and **all 12 existing frontend test files (135 tests)**.
- Zero third-party tool or platform names in code, copy, or documentation.

**Scale/Scope**: Strictly 2 new + 3 modified backend production files (+ 2 new backend test files) and 2 new + 6 modified frontend production files (+ 2 new frontend test files), plus final bilingual `PROJECT_STATE.md` sync at Gate 5.

---

## Constitution Check

*GATE: evaluated pre-design and re-verified post-Phase 1 against `.specify/memory/constitution.md` (`v1.1.0`).*

| Principle | Gate | Status | Evidence |
| :--- | :--- | :--- | :--- |
| **I. Architectural Independence** | 100% custom core; zero off-the-shelf DMS/tree packages | **PASS** | Single-query SQL CTE, iterative DFS stack builder, Pydantic schemas, hidden FastAPI router, TypeScript tree engine, and dark RTL tree UI are 100% in-house. |
| **II. Isolation, Contract Boundaries & Data Lifecycle Integrity** | Isolated runtime, formal versioned contracts, immutable lifecycle | **PASS** | Frozen `001` `openapi.yaml` & `deploy/` remain byte-identical; generated FastAPI OpenAPI stays strictly **30 paths / 37 operations** (`include_in_schema=False`); slice-local contract delta documented in [contracts/folder-tree-delta.yaml](contracts/folder-tree-delta.yaml); `FolderResponse` (6 keys), `FolderRequestResponse` (12 keys), `audit_logs`, and `document_versions` triggers untouched. |
| **III. Standard, Stable & Lock-In-Free Stack** | Open standards, zero unnecessary dependencies | **PASS** | **0** new Python packages, **0** new `npm` packages, **0** database migrations, **0** external CDN links, **0** new CSS variables (`index.css` & `tailwind.config.ts` byte-identical). |
| **IV. Enterprise Security, Authentication & Auditability (NON-NEGOTIABLE)** | Server-enforced Default Deny, zero leakage, fail-closed scrubbed audit | **PASS** | `GET /admin/folders/tree` enforces `require_super_admin` (`403` + `AUTHZ_DENIED`); `GET /group-admin/groups/{id}/folders/tree` enforces `require_group_admin` (uniform `404` + `AUTHZ_DENIED`), scopes strictly to single `group_id` via `folder_closure`, and strips unauthorized parent IDs/names (`R-03`); both routes use `get_current_actor` (`401` + `403 PASSWORD_CHANGE_REQUIRED`); fail-closed `503 AUDIT_UNAVAILABLE` audited prior to returning any folder data; zero hardcoded secrets. |
| **V. Strict Spec-Driven Development (NON-NEGOTIABLE)** | Complete traceability to approved spec; zero scope drift | **PASS** | Full traceability matrix in [data-model.md](data-model.md) §6 covers `FR-001`–`FR-012` and `SC-001`–`SC-005`; out-of-scope features (folder deletion, inheritance breaking, bulk templates) excluded. |
| **VI. Incremental Execution & Mandatory Testing** | Scope-appropriate tests + full regression protection + human approval gates | **PASS** | All `158` backend tests + all `135` frontend tests remain 100% unmodified; `4` new unit/integration/UI suites planned across Wave 1 (Backend) and Wave 2 (Frontend) with explicit Gate 3 human sign-off checkpoints in [tasks.md](tasks.md). |
| **VII. Code Transparency & Synchronized Documentation** | Clear rationale comments; state synced at commit | **PASS** | Rationale for iterative stack DFS, disconnected entry-root zero-leakage, unique Group Admin button accessible names, and partial-mock fallback recorded in [research.md](research.md); bilingual `PROJECT_STATE.md` synced only at final implementation commit. |

**Gate Decision**: **PASSED** (pre-design and post-Phase 1). No violations; complexity justified below.

### Complexity Tracking

| Introduced complexity | Why necessary | Simpler alternative rejected because |
| :--- | :--- | :--- |
| Two dedicated hidden endpoints (`/admin/folders/tree` & `/group-admin/groups/{group_id}/folders/tree`) | Eliminates `N+1` HTTP/audit explosion and enforces single-group isolation for multi-group/dual-role `GROUP_ADMIN` while preserving locked `30/37` OpenAPI and 6-key `FolderResponse` | Client-side recursive `GET /folders?parent_id=...` creates `N+1` audit rows, hits `page_size <= 100`, and leaks folders from other groups into `GroupAdminPage` (research R-01). |
| Partial-mock fallback (`listFolders`) in `SuperAdminPage` & `GroupAdminPage` | Keeps all `12` existing frontend test files (`135` tests) 100% unmodified while live production uses single-query full trees | Requiring every legacy test file to mock the new tree methods would break locked regression suites unnecessarily (research R-07). |

---

## Architecture & Exact File Impact Map

### Documentation (this feature)

```text
specs/002-vault-ui-redesign/slice-9-deep-folder-hierarchy/
├── spec.md                                 # Specification + codebase gap audit at ca34306
├── checklists/
│   └── requirements.md                     # Specification quality checklist
├── research.md                             # Phase 0 architectural & security decisions (R-01..R-07)
├── data-model.md                           # Phase 1 zero-migration proof, tree projection, traceability
├── contracts/
│   └── folder-tree-delta.yaml              # Phase 1 slice-local hidden-route OpenAPI 3.1 delta (2 routes)
├── quickstart.md                           # Phase 1 end-to-end validation runbook
├── plan.md                                 # This file
└── tasks.md                                # Phase 2 dependency-ordered implementation checklist
```

### Backend Request & Security Pipeline

```text
GET /api/v1/admin/folders/tree
  └── api/v1/folder_trees.py [NEW, include_in_schema=False]
        ├── Depends(get_current_actor)  ──▶ 401 UNAUTHORIZED | 403 PASSWORD_CHANGE_REQUIRED
        └── FolderService.list_admin_folder_tree [MODIFIED: folder_service.py]
              ├── authz.require_super_admin ──▶ 403 FORBIDDEN + AUTHZ_DENIED
              ├── FolderRepository.list_full_folder_tree_for_super_admin [MODIFIED: folder_permission_repo.py]
              │     ├── Single SELECT on active folders + batch get_system_tags_map
              │     └── Iterative stack-based DFS builder (_build_dfs_folder_tree) -> depth 0..N
              └── AuditService.record_and_commit(DOCUMENT_LIST_SEARCH) ──▶ 503 AUDIT_UNAVAILABLE fail-closed

GET /api/v1/group-admin/groups/{group_id}/folders/tree
  └── api/v1/folder_trees.py [NEW, include_in_schema=False]
        ├── Depends(get_current_actor)  ──▶ 401 UNAUTHORIZED | 403 PASSWORD_CHANGE_REQUIRED
        └── FolderService.list_group_admin_folder_tree [MODIFIED: folder_service.py]
              ├── authz.require_group_admin(group_id) ──▶ uniform 404 NOT_FOUND + AUTHZ_DENIED
              ├── FolderRepository.list_authorized_folder_tree_for_group [MODIFIED: folder_permission_repo.py]
              │     ├── Single CTE joining folder_closure + group_folder_permissions WHERE group_id = :group_id
              │     ├── Batch get_system_tags_map
              │     └── Iterative stack-based DFS builder (strips unauthorized parent_id & ancestor path segments)
              └── AuditService.record_and_commit(GROUP_ACTIVITY_INSPECT) ──▶ 503 AUDIT_UNAVAILABLE fail-closed

EXISTING WRITE ROUTES (100% UNMODIFIED — ALREADY SUPPORT ARBITRARY DEPTH):
  POST  /api/v1/admin/folders                          (FolderService.create_folder_direct)
  PATCH /api/v1/admin/folders/{folder_id}              (FolderService.update_folder)
  POST  /api/v1/folder-requests                        (FolderService.submit_folder_request)
  POST  /api/v1/admin/folder-requests/{id}/approve     (FolderService.approve_folder_request)
  POST  /api/v1/admin/folder-requests/{id}/reject      (FolderService.reject_folder_request)
```

### Exact Source Code File Map (Repository Root)

```text
backend/
├── app/
│   ├── api/v1/
│   │   ├── schemas_folder_tree.py               [NEW] FolderTreeNodeResponse, FolderTreeResponse
│   │   ├── folder_trees.py                      [NEW] Hidden routes (include_in_schema=False)
│   │   └── router.py                            [MODIFIED - additive] Include folder_trees.router
│   ├── application/
│   │   └── folder_service.py                    [MODIFIED - additive] list_admin_folder_tree, list_group_admin_folder_tree
│   └── infrastructure/db/repositories/
│       └── folder_permission_repo.py            [MODIFIED - additive] FolderTreeRow, _build_dfs_folder_tree,
│                                                                       list_full_folder_tree_for_super_admin,
│                                                                       list_authorized_folder_tree_for_group
└── tests/
    ├── unit/
    │   └── test_slice9_folder_tree_ordering.py  [NEW] Pure iterative DFS, depth 25+, disconnected entry roots
    └── integration/
        └── test_slice9_deep_folder_hierarchy.py [NEW] Live PostgreSQL 16 RBAC, deep CRUD/requests, 503, 30/37 lock

frontend/
└── src/
    ├── api/
    │   └── client.ts                            [MODIFIED - additive] FolderTreeNodeResponse, FolderTreeResponse,
    │                                                                  listAdminFolderTree, listGroupAdminFolderTree,
    │                                                                  409 DUPLICATE_FOLDER_NAME / FOLDER_CYCLE_CONFLICT
    ├── utils/
    │   └── folderTree.ts                        [NEW] Iterative tree normalizer, path formatters, cycle filter,
    │                                                  Persian search filter, collapse visibility, clamped indent
    ├── components/
    │   ├── FolderQuickActionModals.tsx          [NEW] VaultCreateSubfolderModal & VaultRequestSubfolderModal
    │   ├── VaultFilterBar.tsx                   [MODIFIED - additive] Optional contextual non-orange subfolder triggers
    │   └── admin/
    │       └── SuperAdminGovernanceTab.tsx      [MODIFIED] Expandable deep tree, per-row +زیرپوشه, full-path selects,
    │                                                       cycle-safe edit select, request target parent paths
    ├── pages/
    │   ├── SuperAdminPage.tsx                   [MODIFIED - additive] Prefer listAdminFolderTree w/ listFolders fallback
    │   ├── GroupAdminPage.tsx                   [MODIFIED] Prefer listGroupAdminFolderTree w/ fallback, expandable
    │   │                                                   group tree, per-node درخواست زیرپوشه, full-path modal
    │   │                                                   select + preview, request status parent paths
    │   └── VaultPanelPage.tsx                   [MODIFIED - additive] Wire contextual Vault subfolder modals +
    │                                                                  hasStackedModal + refresh on direct create
    └── __tests__/
        ├── folder_tree_utils.test.ts            [NEW] Pure unit tests for folderTree.ts (depth 25+, cycle, search)
        └── deep_folder_hierarchy.test.tsx       [NEW] Full RTL integration tests for SuperAdmin, GroupAdmin, Vault, Client
```

**Structure Decision**: Strictly additive vertical extension preserving the existing Clean/Hexagonal Backend (`api/v1` → `application` → `domain` → `infrastructure/db/repositories`) and modular React/TypeScript Frontend (`api` → `utils` → `components` / `components/admin` → `pages`) without creating any new packages, migrations, or CSS token layers.
