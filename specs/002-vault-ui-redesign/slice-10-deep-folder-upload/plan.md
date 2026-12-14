# Implementation Plan: Archival Vault UI Redesign — Slice 10: Deep Folder Hierarchy Document Upload

**Branch**: `002-vault-ui-redesign` | **Date**: 2026-12-13 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification `specs/002-vault-ui-redesign/slice-10-deep-folder-upload/spec.md` (`U1`–`U4`), baseline stable Slice 9 commit `39acb39` (`167` backend tests green, `149` frontend tests across `14` files green, Alembic head `0004_username_password_auth`, frozen OpenAPI locked at `30 paths / 37 operations`, `36` locked `Vault Dark Tokens`).

> Companion artifacts: [research.md](research.md) · [data-model.md](data-model.md) · [quickstart.md](quickstart.md) · [contracts/user-folder-tree-delta.yaml](contracts/user-folder-tree-delta.yaml) · [tasks.md](tasks.md).

---

## Summary

Slice 10 removes the single-layer folder upload and sidebar navigation ceiling reported after Slice 9 so every authorized user (`REGULAR_USER` with `WRITE`, `GROUP_ADMIN` with `WRITE`, and `SUPER_ADMIN`) can navigate and upload archival documents into **any** authorized writable folder or subfolder down to the deepest leaf (`depth 0..N`) — with **zero database migrations**, **zero new dependencies**, **zero edits to the locked 30/37 OpenAPI contract or 36 dark design tokens**, and **100% unmodified pass of all 167 backend and 149 frontend baseline tests**:

1. **Backend Single-Query User Authorized Folder Tree (`U1`)**: Add ONE hidden read-only route `GET /api/v1/folders/tree` (`include_in_schema=False`, optional `writable_only: bool = False`) inside existing `backend/app/api/v1/folder_trees.py`, backed by `FolderRepository.list_authorized_folder_tree_for_user` (single `folder_closure` + `group_folder_permissions` + `group_memberships` CTE + existing pure iterative DFS `_build_dfs_folder_tree` with `expose_unauthorized_parent_id=False`) and `FolderService.list_user_folder_tree` (`get_current_actor` `401` / `403 PASSWORD_CHANGE_REQUIRED` + fail-closed `DOCUMENT_LIST_SEARCH` -> `503 AUDIT_UNAVAILABLE`), plus a 1-line router registration ordering swap in `backend/app/api/v1/router.py` placing `folder_trees.router` immediately before `folders.router` so static `/folders/tree` never collides with `/folders/{folder_id}`. Existing `POST /api/v1/folders/{folder_id}/documents`, `DocumentService`, `AuthorizationService`, `SystemTagService`, and `schemas_folder_tree.py` remain **100% unmodified**.
2. **Frontend Deep-Upload Discovery, Destination Tree Picker & Expandable Sidebar (`U2`, `U3`, `U4`)**:
   - Extend `frontend/src/api/client.ts` with `listUserFolderTree(params?: { writable_only?: boolean })`.
   - Extend `frontend/src/utils/folderTree.ts` with pure iterative `buildFolderBreadcrumbTrail`, `filterWritableTreeNodes`, and `buildUploadSelectableTree`.
   - Update `frontend/src/pages/VaultPanelPage.tsx` to load `client.listUserFolderTree()` (with graceful fallback to `listFolders` for partial legacy mocks), feed all deep writable destinations into `writableFoldersCatalog` (so nested `WRITE` subfolders under `READ` ancestors unlock upload at Vault Root!), publish the full authorized tree to `onSidebarFoldersChange`, pass full breadcrumb paths + writable tree into `UploadDocumentModal`, and refresh the tree on contextual folder creation.
   - Upgrade `UploadDocumentModal` in `frontend/src/components/DocumentModals.tsx` so that inside an active writable folder (`folderId` provided) the modal clearly displays the current folder's full hierarchy path inside `upload-fixed-folder-badge` as the fixed destination and uploads directly without re-selecting any path, while restricting the destination picker (full-path `<select>`, compact Persian/Arabic search, and expandable dark RTL writable tree picker with non-selectable muted `READ` ancestors) exclusively to modes requiring destination selection (Vault Root `!folderId`, or opt-in secondary non-orange **«انتخاب مقصد دیگر»** with **«بازگشت به پوشه جاری»** when other writable destinations exist), keeping `ثبت و بارگذاری` as the sole `.vault-cta-orange`.
   - Upgrade `SidebarNav.tsx` and `MobileNavDrawer.tsx` «پوشه‌های مجاز» to expandable dark RTL trees down to the deepest leaf (`computeClampedIndentPx`), and reconstruct the full ancestor breadcrumb trail in `App.tsx` via `buildFolderBreadcrumbTrail`.

---

## Locked Visual Design Mapping (Exclusive Consumption of the 36 Existing `Vault Dark Tokens`)

Zero edits to `frontend/src/index.css`, `frontend/tailwind.config.ts`, `DarkModalShell.tsx`, `VaultToolbar.tsx`, or `WorkspaceIcons.tsx` (all icons — `FolderIcon`, `FolderOpenIcon`, `ChevronDownIcon`, `ChevronLeftIcon`, `SearchIcon`, `CloseIcon`, `UploadCloudIcon` — already exist offline).

| Slice 10 visual role | Locked Token(s) | Layout & Contrast Rule |
| :--- | :--- | :--- |
| Upload destination search & expandable dark RTL tree inside `UploadDocumentModal` | `--vault-surface-primary`, `--vault-surface-elevated`, `--vault-surface-active-pill`, `--vault-border-divider`, `--vault-workspace-text-primary/secondary/muted`, `--vault-semantic-success`, `--vault-semantic-success-tint`, `--vault-semantic-info`, `--vault-semantic-info-tint` | `max-h-[200px] overflow-y-auto`, clamped RTL right-indentation (`Math.min(depth, 5) * 14px`), `min-w-0`, zero overflow at `320px`; `READ` ancestors clearly muted and non-selectable (`disabled`/non-button header) |
| Active-folder fixed current-path card & opt-in «انتخاب مقصد دیگر» / «بازگشت به پوشه جاری» control | `--vault-surface-elevated`, `--vault-border-divider`, `--vault-semantic-info`, `--vault-semantic-info-tint` | Prominent full-path current-folder card (`upload-fixed-folder-badge`) for zero-reselection direct upload; opt-in switch button strictly secondary non-orange (**never** `.vault-cta-orange`, **never** `data-primary-cta="true"`) |
| Sole primary orange CTAs (unchanged) | `--vault-accent-orange-start`, `--vault-accent-orange-end` | Strictly max **1** `.vault-cta-orange` per view/modal: `+ بارگذاری سند` (`VaultToolbar`), `ثبت و بارگذاری` (`UploadDocumentModal`) |
| Expandable `SidebarNav` & `MobileNavDrawer` folder tree | `--vault-surface-primary`, `--vault-surface-elevated`, `--vault-surface-active-pill`, `--vault-border-divider`, `--vault-semantic-success`, `--vault-semantic-success-tint` | Clamped RTL indentation inside scrollable nav rail (`min-w-0`), expand/collapse chevron ONLY when `child_count > 0`, `نوشتن`/`خواندن` pill, full-path `title` tooltip |

---

## Technical Context

**Language/Version**: Existing Python 3.12 async FastAPI + SQLAlchemy 2.0 + Pydantic v2 backend (`ruff`, `mypy --strict`) and existing React 18 + TypeScript 5 + Tailwind CSS frontend (`tsc --noEmit`, Vitest + Testing Library, Vite offline build).

**Primary Dependencies**: **Zero** new Python packages and **zero** new `npm` packages (`backend/pyproject.toml`, `frontend/package.json`, `frontend/package-lock.json` remain byte-identical to `39acb39`).

**Storage**: Existing PostgreSQL 16 schema at `0004_username_password_auth (head)` with **zero** new migrations and **zero** privilege changes to `archive_runtime`.

**Testing**: All **167 existing backend tests** and all **149 existing frontend tests across 14 files** remain **100% unmodified**; add `2` new backend suites (`test_slice10_user_folder_tree_unit.py` + `test_slice10_deep_folder_upload.py`) and `2` new frontend suites (`deep_upload_tree_utils.test.ts` + `deep_folder_upload.test.tsx`).

**Constraints (Scope Lock)**:
- **Zero modifications** to: `deploy/`, `specs/001-core-archival-vault/` (including frozen `openapi.yaml`), closed Slice 1–9 specs, `.specify/memory/constitution.md`, `backend/pyproject.toml`, `backend/alembic.ini`, `backend/alembic/versions/*`, `backend/app/api/v1/{documents,folders,folder_requests,permissions,group_admin,schemas_folders,schemas_documents,schemas_folder_tree,auth,admin_users,admin_groups,admin_user_password,admin_document_lifecycle,audit_logs,identity,health}.py`, `backend/app/application/{document_service,audit_service,system_tag_service}.py`, `backend/app/domain/{models,authorization}.py`, `backend/app/infrastructure/db/orm_models.py`, `backend/app/api/{deps,errors}.py`, `backend/tests/conftest.py`, **all 167 existing backend tests**, `frontend/package.json`, `frontend/package-lock.json`, `frontend/src/index.css`, `frontend/tailwind.config.ts`, `frontend/src/auth/tokenStorage.ts`, `frontend/src/components/{DarkModalShell,WorkspaceIcons,VaultToolbar,VaultFilterBar,DocumentInspectorDrawer,VaultDocumentsTable,FolderQuickActionModals}.tsx`, `frontend/src/pages/{SuperAdminPage,GroupAdminPage,LoginPage}.tsx`, `frontend/src/utils/vaultPermissions.ts`, and **all 14 existing frontend test files (149 tests)**. (`backend/app/api/v1/router.py` is restricted strictly to the 1-line ordering swap registering `folder_trees.router` before `folders.router`.)
- Zero third-party tool or platform names in code, copy, or documentation.

**Scale/Scope**: Strictly **4 incrementally modified backend production files (including 1-line `router.py` ordering swap) + 2 new backend test files** and **7 incrementally modified frontend production files (+ 2 new frontend test files)**, plus final bilingual `PROJECT_STATE.md` sync at Gate 5.

---

## Constitution Check

*Evaluated against `.specify/memory/constitution.md` (`v1.1.0`):*

| Principle | Gate | Status | Evidence |
| :--- | :--- | :--- | :--- |
| **I. Architectural Independence** | 100% custom core; zero off-the-shelf DMS/tree packages | **PASS** | Single-query SQL CTE, iterative DFS stack traversal, TypeScript upload tree helpers, and dark RTL tree components are 100% in-house. |
| **II. Isolation, Contract Boundaries & Data Lifecycle Integrity** | Isolated runtime, versioned contracts, immutable lifecycle | **PASS** | Frozen `001` `openapi.yaml` & `deploy/` remain byte-identical; live OpenAPI stays strictly **30 paths / 37 operations** (`include_in_schema=False`); slice-local delta documented in [contracts/user-folder-tree-delta.yaml](contracts/user-folder-tree-delta.yaml); upload, versioning, SHA-256, and immutability triggers untouched. |
| **III. Standard, Stable & Lock-In-Free Stack** | Open standards, zero unnecessary dependencies | **PASS** | **0** new Python packages, **0** new `npm` packages, **0** database migrations, **0** external CDN links, **0** new CSS variables. |
| **IV. Enterprise Security, Authentication & Auditability (NON-NEGOTIABLE)** | Server-enforced Default Deny, zero leakage, fail-closed scrubbed audit | **PASS** | `GET /api/v1/folders/tree` enforces `get_current_actor` (`401` + `403 PASSWORD_CHANGE_REQUIRED`), scopes strictly to caller's groups via `folder_closure` (`MAX` rank), strips unauthorized parent IDs & ancestor names (`R-02`), and commits fail-closed `DOCUMENT_LIST_SEARCH` before returning (`503 AUDIT_UNAVAILABLE`); `POST /folders/{id}/documents` enforces authoritative `WRITE` (`403` on `READ`, `404` on invisible) and fail-closed `DOCUMENT_UPLOAD` rollback. |
| **V. Strict Spec-Driven Development (NON-NEGOTIABLE)** | Complete traceability to approved spec; zero scope drift | **PASS** | Traceability matrix in [data-model.md](data-model.md) §6 maps every requirement `FR-001`–`FR-010` and `SC-001`–`SC-005`; out-of-scope features excluded. |
| **VI. Incremental Execution & Mandatory Testing** | Scope-appropriate tests + full regression protection + human approval gates | **PASS** | All `167` backend tests + all `149` frontend tests remain 100% unmodified; `4` new unit/integration/RTL suites planned across Backend (Phase 2) and Frontend (Phase 3) with explicit Gate 3 human approval checkpoints in [tasks.md](tasks.md). |
| **VII. Code Transparency & Synchronized Documentation** | Clear rationale comments; state synced at commit | **PASS** | Rationale captured in [research.md](research.md); bilingual `PROJECT_STATE.md` synced at Gate 5 before final commit. |

**Gate Decision**: **PASSED**.

### Complexity Tracking

| Introduced complexity | Why necessary | Simpler alternative rejected because |
| :--- | :--- | :--- |
| Hidden `GET /api/v1/folders/tree` (`include_in_schema=False`) | Single-query arbitrary-depth discovery for all authenticated users (including deep `WRITE` subfolders beneath `READ` roots) without `N+1` audit flooding or breaking locked 30/37 OpenAPI | Client-side recursive `GET /folders?parent_id=...` causes `N+1` requests/audit rows and fails to discover nested `WRITE` grants beneath `READ` Layer-1 roots (`research.md` R-01). |
| Optional `listUserFolderTree` feature detection in `VaultPanelPage` | Keeps all `14` locked frontend test files (`149` tests) 100% unmodified while live app uses single-query full tree | Updating every legacy test mock would break locked regression suites (`research.md` R-06). |

---

## Architecture & Exact File Impact Map

```text
specs/002-vault-ui-redesign/slice-10-deep-folder-upload/
├── spec.md                                      # Specification + read-only gap audit at 39acb39
├── checklists/requirements.md                   # Specification quality checklist
├── research.md                                  # Phase 0 decisions (R-01..R-06)
├── data-model.md                                # Zero-migration proof, user tree CTE, audit matrix, traceability
├── contracts/user-folder-tree-delta.yaml        # OpenAPI 3.1 slice-local delta (GET /api/v1/folders/tree)
├── quickstart.md                                # End-to-end validation runbook
├── plan.md                                      # This file
└── tasks.md                                     # Phase 1–4 dependency-ordered checklist (T001..T022)

backend/
├── app/
│   ├── infrastructure/db/repositories/
│   │   └── folder_permission_repo.py            [MODIFIED - additive] FolderRepository.list_authorized_folder_tree_for_user
│   ├── application/
│   │   └── folder_service.py                    [MODIFIED - additive] FolderService.list_user_folder_tree
│   └── api/v1/
│       ├── folder_trees.py                      [MODIFIED - additive] GET /folders/tree (include_in_schema=False)
│       └── router.py                            [MODIFIED - 1-line order swap] Register folder_trees.router before folders.router
└── tests/
    ├── unit/
    │   └── test_slice10_user_folder_tree_unit.py [NEW] Pure iterative tree & writable_only projection tests
    └── integration/
        └── test_slice10_deep_folder_upload.py    [NEW] Live PostgreSQL 16 user tree + depth 0..6 upload + RBAC + 503 + 30/37 lock

frontend/
└── src/
    ├── api/
    │   └── client.ts                            [MODIFIED - additive] listUserFolderTree({ writable_only? })
    ├── utils/
    │   └── folderTree.ts                        [MODIFIED - additive] buildFolderBreadcrumbTrail, filterWritableTreeNodes,
    │                                                                  buildUploadSelectableTree
    ├── components/
    │   ├── DocumentModals.tsx                   [MODIFIED - additive] UploadDocumentModal fixed current-folder full-path
    │   │                                                              display + on-demand deep path/search/writable tree picker
    │   ├── SidebarNav.tsx                       [MODIFIED - additive] Expandable dark RTL authorized folder tree
    │   └── MobileNavDrawer.tsx                  [MODIFIED - additive] Expandable dark RTL mobile folder tree
    ├── pages/
    │   └── VaultPanelPage.tsx                   [MODIFIED - additive] Load listUserFolderTree w/ fallback, feed deep
    │                                                                  writableFoldersCatalog & sidebar tree, refresh on create
    ├── App.tsx                                  [MODIFIED - additive] Reconstruct full ancestor breadcrumbs on deep sidebar click
    └── __tests__/
        ├── deep_upload_tree_utils.test.ts       [NEW] Pure unit tests for new folderTree.ts upload/breadcrumb helpers
        └── deep_folder_upload.test.tsx          [NEW] Full RTL integration tests for deep upload modal, nested WRITE under
                                                       READ ancestors, expandable sidebar/mobile nav, breadcrumbs & resilience
```
