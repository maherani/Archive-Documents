# Phase 1 Data & UI State Model: Slice 2 — App Shell & Vault Workspace

**Feature**: `002-vault-ui-redesign` (Slice 2: App Shell & Vault Workspace) | **Date**: 2026-12-06

> **Backend Invariance Note**: Slice 2 introduces **zero** backend entities, database tables, migrations, or API payload changes. All server-side contracts (`MeResponse`, `FolderResponse`, `DocumentResponse`, `DocumentVersionResponse`, `PaginationMeta`, `DocumentSearchParams`, `DocumentUploadInput`) remain 100% unchanged in `frontend/src/api/client.ts`. This document defines only the client-side UI state structures, permission derivation model, component prop contracts, and state transitions for Slice 2.

---

## 1. Client-Side Types & State Models

### `ActiveView`
- **Values**: `"vault" | "group_admin" | "super_admin"`
- **Semantics**: Governs active right-sidebar highlight, top-bar breadcrumb root, and `<main>` view rendering inside `AppShell`. Strictly gated by server-verified `MeResponse` flags (`administered_group_ids.length > 0` for `group_admin`, `user.is_super_admin === true` for `super_admin`). Resets to `"vault"` on Sign-Out or `401`.

### `QuickSearchField`
- **Values**: `"document_number" | "document_source" | "description" | "tags"`
- **Default**: `"document_number"` (`FR-006`)
- **Persian Labels**:
  - `"document_number"` → `"شماره سند"`
  - `"document_source"` → `"مرجع / مبدا"`
  - `"description"` → `"توضیحات"`
  - `"tags"` → `"برچسب سیستمی"`

### `AppShellState` (Coordinated across `App.tsx` and `AppShell.tsx`)
| Field | Type | Default | Behavior / Validation |
| --- | --- | --- | --- |
| `activeView` | `ActiveView` | `"vault"` | Selected navigation view; RBAC-verified against `me`. |
| `sidebarCollapsed` | `boolean` | `false` (or persisted `localStorage` preference) | `false` = `256px` expanded desktop sidebar; `true` = `72px` icon rail. |
| `mobileDrawerOpen` | `boolean` | `false` | Controls conditional mount of off-canvas right drawer on `< 1024px` viewports; closes on backdrop click, `Escape`, or nav selection. |
| `quickSearchQuery` | `string` | `""` | Bound to centered top-bar `Ctrl+K` input; trimmed & synced to active `QuickSearchField` on submit. |
| `quickSearchField` | `QuickSearchField` | `"document_number"` | Selected search target field in top-bar quick switcher. |
| `breadcrumbs` | `FolderResponse[]` | `[]` | Active folder ancestor trail (`[]` = «ریشه پوشه‌های مجاز»); shared between Top Header Bar and `VaultPanelPage`. |
| `sidebarFolders` | `FolderResponse[]` | `[]` | Current authorized folders mirrored from `VaultPanelPage`'s `GET /api/v1/folders` result (zero duplicate fetches). |
| `vaultTotalCount` | `number \| null` | `null` | Total authorized documents from latest `docPagination.total_items`, shown on active «مخزن اسناد» badge in `tabular-nums`. |

### `UploadCapability` (`frontend/src/utils/vaultPermissions.ts` — `FR-007`)
| Field | Type | Semantics |
| --- | --- | --- |
| `canUpload` | `boolean` | `true` iff primary orange CTA «+ بارگذاری سند» may be rendered active and enabled. |
| `mode` | `"active_folder" \| "select_folder" \| "read_only"` | `"active_folder"` = inside writable folder/descendant subfolder (targets `targetFolder` immediately); `"select_folder"` = at vault root with ≥ 1 authorized writable folder (opens upload modal with destination `<select>`); `"read_only"` = hides orange CTA and renders subtle Read-Only indicator. |
| `targetFolder` | `FolderResponse \| null` | Non-null only when `mode === "active_folder"`. |
| `selectableFolders` | `FolderResponse[]` | Deduplicated list of authorized `WRITE`/`ADMIN` folders available as upload destinations. |

### `WorkspaceAsyncState` (`FR-009`)
| Field | Type | Default | Purpose |
| --- | --- | --- | --- |
| `docsLoading` | `boolean` | `false` | When `true`, renders `5` animated dark `Skeleton Shimmer` rows (`52px`) inside `VaultDocumentsTable`. |
| `docsError` | `string \| null` | `null` | When non-null and `!docsLoading`, renders accessible dark Persian error card (`role="alert"`) with «تلاش مجدد» button without clearing user filters. |
| `foldersLoading` | `boolean` | `false` | Loading indicator for folder explorer/tree. |
| `foldersError` | `string \| null` | `null` | Recoverable Persian error banner (`role="alert"`) with «تلاش مجدد» for folder listing failures. |
| `hasActiveFilters` | `boolean` | derived | `true` when any of `selectedTags`, `docNumberFilter`, `docSourceFilter`, `classificationFilter`, `descriptionFilter`, `dateFrom`, or `dateTo` is non-empty; determines Empty state copy and visibility of «پاک‌سازی فیلترها». |

### `VaultFilterState` (Inside `VaultPanelPage.tsx` — Preserving 100% `v0.1.0` Parity)
| Field | Type | Default | Mapped `v0.1.0` API Parameter (`GET /api/v1/documents`) |
| --- | --- | --- | --- |
| `classificationFilter` | `ClassificationLevel \| ""` | `""` | `classification_level` (controlled by `Segmented Pill` tabs and synced with filter form) |
| `selectedTags` | `string[]` | `[]` | `tags` (normalized via `normalizeTagList` for Persian/Arabic `ي/ی`, `ك/ک` logical `AND`) |
| `tagInput` | `string` | `""` | Pending tag text before clicking «افزودن» or submitting form |
| `docNumberFilter` | `string` | `""` | `document_number` |
| `docSourceFilter` | `string` | `""` | `document_source` |
| `descriptionFilter` | `string` | `""` | `description` |
| `dateFrom` | `string` | `""` | `document_date_from` (validated by `validateJalaliDateRange` with `date_calendar: "jalali"`) |
| `dateTo` | `string` | `""` | `document_date_to` (blocks invalid leap years such as `1402/12/30` and inverted ranges) |
| `includeSubfolders` | `boolean` | `true` | `include_subfolders` |
| `docPage` | `number` | `1` | `page` (`page_size: 20`) |

---

## 2. Core Component Prop Contracts

### `AppShellProps` (`frontend/src/components/AppShell.tsx`)
| Prop | Type | Purpose |
| --- | --- | --- |
| `me` | `MeResponse` | Server-verified identity governing role badge and RBAC sidebar entries. |
| `activeView` | `ActiveView` | Currently selected shell view. |
| `onSelectView` | `(view: ActiveView) => void` | Switches view and closes mobile drawer when open. |
| `onSignOut` | `() => void` | Triggers dual-tier token clearing (`clearStoredToken`) and returns to `LoginPage`. |
| `breadcrumbs` | `readonly FolderResponse[]` | Active vault folder path for Top Header Bar breadcrumb. |
| `onNavigateBreadcrumb` | `(index: number \| null) => void` | `null` jumps to root («ریشه پوشه‌های مجاز»); `index >= 0` slices breadcrumbs to `index + 1`. |
| `sidebarFolders` | `readonly FolderResponse[]` | Authorized folders displayed inside expanded sidebar folder tree. |
| `activeFolderId` | `string \| null` | Highlights active folder in sidebar tree. |
| `onSelectSidebarFolder` | `(folder: FolderResponse \| null) => void` | Selects a folder from the sidebar tree and switches to `"vault"` view if needed. |
| `vaultTotalCount` | `number \| null` | Optional total document count badge for «مخزن اسناد». |
| `quickSearchQuery` | `string` | Controlled value of top-bar `Ctrl+K` search input. |
| `quickSearchField` | `QuickSearchField` | Controlled field selector for top-bar search. |
| `onQuickSearchQueryChange` | `(value: string) => void` | Updates top-bar search text. |
| `onQuickSearchFieldChange` | `(field: QuickSearchField) => void` | Updates target field in quick switcher. |
| `onQuickSearchSubmit` | `(query: string, field: QuickSearchField) => void` | Dispatches search into `VaultPanelPage`. |
| `children` | `React.ReactNode` | Active workspace or wrapped Slice 5 admin page. |

### `VaultDocumentsTableProps` (`frontend/src/components/VaultDocumentsTable.tsx`)
| Prop | Type | Purpose |
| --- | --- | --- |
| `documents` | `readonly DocumentResponse[]` | Server-returned authorized documents for the current page. |
| `me` | `MeResponse` | Drives per-row `canEditMetadata` (`is_super_admin \|\| (uploaded_by === me.user.id && canWrite)`). |
| `loading` | `boolean` | Switches table body to dark `Skeleton Shimmer` rows. |
| `error` | `string \| null` | Switches table body to accessible dark Persian Error card (`role="alert"`). |
| `onRetry` | `() => void` | Triggered by «تلاش مجدد» inside Error card. |
| `hasActiveFilters` | `boolean` | Customizes Empty state copy and exposes «پاک‌سازی فیلترها». |
| `onClearFilters` | `() => void` | Triggered by «پاک‌سازی فیلترها» inside Empty state card. |
| `pagination` | `PaginationMeta \| undefined` | Drives dark `#12161E` pagination footer (`tabular-nums`). |
| `onPageChange` | `(nextPage: number) => void` | Requests next/previous page from server. |
| `onSelectTag` | `(tag: string) => void` | Adds clicked locked ancestor system tag to logical `AND` filter. |
| `onDownload` | `(documentId: string) => void` | Triggers SHA-256 verified download. |
| `onOpenHistory` | `(doc: DocumentResponse) => void` | Opens `VersionHistoryDrawer` (Slice 3 bridge). |
| `onOpenNewVersion` | `(doc: DocumentResponse) => void` | Opens `NewVersionModal` (Slice 4 bridge, gated by `WRITE`/`ADMIN`). |
| `onOpenMetadataEdit` | `(doc: DocumentResponse) => void` | Opens `MetadataEditModal` (Slice 4 bridge, gated by uploader/Super Admin). |

### `UploadDocumentModalProps` (Minimal Additive Extension in `frontend/src/components/DocumentModals.tsx`)
| Prop | Type | Default | Purpose |
| --- | --- | --- | --- |
| `folderId` | `string \| undefined` | — | Pre-locked destination folder ID when opened inside a writable folder (`mode === "active_folder"`). |
| `folderName` | `string \| undefined` | — | Pre-locked destination folder display name. |
| `writableFolders` | `readonly FolderResponse[] \| undefined` | `undefined` | Optional list of authorized `WRITE`/`ADMIN` folders used when opened from vault root (`mode === "select_folder"`), rendering a required `<select>` so every upload posts to a valid `/api/v1/folders/{folder_id}/documents`. |
| `onClose` | `() => void` | — | Closes modal cleanly. |
| `onSubmit` | `(input: DocumentUploadInput) => Promise<void>` | — | Unchanged `v0.1.0` submission handler. |

---

## 3. Operational State Transitions

### A. Workspace Data Lifecycle & Stale-Response Guard

```text
[Vault Mount / Folder Change / Tab Click / Filter Submit / Page Change]
   │
   ├── Jalali range validation fails ──► inline role="alert" (0 network calls)
   │
   └── Validation passes ──► seq = ++docsRequestSeqRef.current
                         ──► setDocsLoading(true), setDocsError(null)
                         ──► Render [Skeleton Shimmer (5 × 52px rows)]
                                │
                                ├── Response arrives with stale seq !== docsRequestSeqRef.current ──► Discard
                                │
                                ├── 200 OK (items.length > 0) ──► [Normal State (Table + Pagination)]
                                │
                                ├── 200 OK (items.length === 0)
                                │      ├── hasActiveFilters === true  ──► [Empty State + «پاک‌سازی فیلترها»]
                                │      └── hasActiveFilters === false ──► [Empty State (No Records)]
                                │
                                ├── 401 Unauthorized ──► onUnauthorized(err.persianMessage)
                                │                        ──► clearStoredToken() (both tiers + RAM)
                                │                        ──► Return to dark LoginPage with Persian 401 alert
                                │
                                └── Other API / Network Error ──► setDocsError(persianMessage), setDocsLoading(false)
                                                              ──► [Error State (role="alert" + «تلاش مجدد»)]
                                                                       │
                                                                       └── User clicks «تلاش مجدد» ──► Re-run loadDocuments (preserving filters)
```

### B. App Shell Responsive & Keyboard Lifecycle

```text
[Desktop >= 1024px]
  ├── Sidebar expanded (256px) ◄──► Collapse Toggle click ◄──► Sidebar rail (72px + tooltips)
  └── Ctrl+K / Cmd+K (no modal open) ──► preventDefault() ──► Focus top-bar search input
                                          ──► Enter submit ──► Sync field filter + searchDocuments()

[Mobile / Tablet < 1024px]
  ├── Right sidebar hidden; top-bar Menu button visible
  ├── Menu click ──► mobileDrawerOpen = true ──► Mount right-side off-canvas MobileNavDrawer
  └── Backdrop click | Close button | Escape key | Nav item select
        ──► mobileDrawerOpen = false ──► Unmount MobileNavDrawer (0 duplicate DOM nav nodes)
```
