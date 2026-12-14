---

description: "Actionable, dependency-ordered task list for Feature 002 Slice 2 (App Shell & Vault Workspace)"
---

# Tasks: Archival Vault UI Redesign — Slice 2: App Shell & Vault Workspace

**Input**: Design documents from `specs/002-vault-ui-redesign/slice-2-vault-workspace/`

**Prerequisites**: `plan.md` (approved), `spec.md` (clarified `Q1 = Option A`, `Q2 = Custom Inherited Write Permission Rule`, `Q3 = Option B`), `research.md`, `data-model.md`, `quickstart.md`

**Scope Lock**: Strictly **Slice 2 (App Shell & Vault Workspace)** inside `frontend/`. Zero modifications are permitted to `backend/`, `deploy/` (including `deploy/frontend.Dockerfile`), `specs/001-core-archival-vault/`, closed Slice 1 specifications (`specs/002-vault-ui-redesign/{spec,plan,tasks}.md`), `frontend/src/api/client.ts`, `frontend/src/auth/tokenStorage.ts`, `frontend/src/pages/LoginPage.tsx`, `frontend/src/pages/GroupAdminPage.tsx`, `frontend/src/pages/SuperAdminPage.tsx`, `frontend/src/components/TabularDataGrid.tsx`, `frontend/src/__tests__/persian_jalali.test.ts`, or `frontend/src/__tests__/vault_panel.test.tsx`. Zero new `npm` packages may be installed.

**Tests**: MANDATORY per Constitution Principle VI & Gate 3. Every increment MUST include scope-appropriate automated tests in `frontend/src/__tests__/vault_workspace_shell.test.tsx` plus full regression verification of all 22 existing tests (`11` unmodified `v0.1.0` tests + `11` Slice 1 tests with the single spec-approved transitional shell-background assertion update at line 297 of `frontend/src/__tests__/login_page.test.tsx`).

**Governance Gates**: Every increment MUST satisfy Constitution Gates 3, 4, and 5 before advancing:
- **Gate 3 (Incremental Verification, Regression & Human Approval)**: Scope-appropriate tests and regression tests MUST pass and be reviewed; advancing to the next step or phase is strictly prohibited until explicit approval is granted by the project owner (human) (Principle VI).
- **Gate 4 (Security & Audit Verification)**: All new or modified access paths MUST preserve server-side RBAC/Default Deny, strict Jalali/client input validation, zero hardcoded secrets in source code/tracked config/version control history, clean dual-storage sign-out and `401` credential clearing, and sensitive-data-free UI error/audit handling (Principle IV).
- **Gate 5 (Documentation & State Sync)**: Affected technical/operational documentation and `PROJECT_STATE.md` MUST be updated before every commit without contradicting approved specifications (Principle VII).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[Story]**: User story label for story phases (`[US1]`, `[US2]`, `[US3]`, `[US5]`, `[US4]`); omitted in Setup, Foundational, and Polish phases
- Exact file paths are included in every task description

## Path Conventions

- **Frontend source**: `frontend/src/`
- **Frontend configuration**: `frontend/tailwind.config.ts`
- **Frontend tests**: `frontend/src/__tests__/`
- **Project state**: `PROJECT_STATE.md`

---

## Phase 1: Setup (Additive Slice 2 Dark Design Tokens & Typography Continuity)

**Purpose**: Append the 19 newly locked Slice 2 workspace `--vault-*` custom properties and Tailwind mappings without altering any of the 17 existing Slice 1 Login Page tokens, preserving offline `@fontsource/vazirmatn` typography and `tabular-nums` alignment.

- [x] T001 [P] Append the 19 new Slice 2 workspace `--vault-*` CSS custom properties (`--vault-workspace-canvas` `#090B0F`, `--vault-surface-primary` `#0E1116`, `--vault-surface-table-header` `#12161E`, `--vault-surface-elevated` `#151A23`, `--vault-surface-active-pill` `#1B212C`, `--vault-border-divider` `#232A36`, `--vault-workspace-text-primary` `#F1F5F9`, `--vault-workspace-text-secondary` `#94A3B8`, `--vault-workspace-text-muted` `#64748B`, `--vault-accent-orange-tint-10`, `--vault-accent-orange-tint-12`, and all 8 `--vault-semantic-*` color/tint variables) plus scoped `.vault-skeleton-shimmer` (with `prefers-reduced-motion` support), `.vault-focus-ring`, and `.vault-cta-orange` utilities in `frontend/src/index.css` without modifying any of the 17 existing Slice 1 Login tokens or `html`/`body`/`.tabular-cell` (`tabular-nums`) rules (`FR-001`, `FR-002`, `FR-003`)
- [x] T002 [P] Add purely additive `vault` workspace color token mappings referencing all 19 new `--vault-*` CSS custom properties under `theme.extend.colors.vault` in `frontend/tailwind.config.ts` without modifying default Tailwind palettes or any Slice 1 Login token mappings (`FR-002`)
- [x] T003 Verify Phase 1 compiles cleanly and introduces zero visual or functional regressions by running `npm run typecheck` and `npm run test -- --run` inside `frontend/` (confirming all 22 existing tests pass unchanged before Phase 2)

**Human Approval Checkpoint (Gate 3)**: Phase 1 token additions, typecheck, and 22/22 regression results MUST be reviewed and approved by the project owner (human) before proceeding to Phase 2 (Principle VI).

---

## Phase 2: Foundational (Blocking Permissions Helper, Viewport Hook, Offline Icons & Shared Dark Variants)

**Purpose**: Build the shared pure utilities, responsive viewport guard, offline inline SVG icon set, and backward-compatible dark variants of shared components required across all Slice 2 user stories.

**⚠️ CRITICAL**: No user story phase can begin until Phase 2 tasks complete and pass verification.

- [x] T004 [P] Implement pure inherited folder write-permission helper (`isWritablePermission` and `computeUploadCapability`) in `frontend/src/utils/vaultPermissions.ts`, implementing `UploadCapability.canUpload` (`data-model.md`), `UploadCapability.mode` (`data-model.md`), `UploadCapability.targetFolder` (`data-model.md`), and `UploadCapability.selectableFolders` (`data-model.md`): return `mode: "active_folder"` inside any folder or descendant subfolder with `WRITE`/`ADMIN` permission (or ancestor write inheritance), `mode: "select_folder"` at vault root (`activeFolder === null`) when at least one deduplicated authorized `WRITE`/`ADMIN` folder exists, and `mode: "read_only"` (`canUpload: false`) inside strictly `READ`-only folders or for strictly read-only users (`FR-007`, `FR-012`)
- [x] T005 [P] Implement lightweight responsive viewport hook (`useMediaQuery` and `useIsMobileViewport` matching `(max-width: 767px)`) in `frontend/src/hooks/useMediaQuery.ts` with mandatory safe fallback returning `false` (desktop table mode) whenever `window` or `window.matchMedia` is unavailable in `jsdom`/test environments so untouched `v0.1.0` tests never break (`FR-010`, `FR-011`)
- [x] T006 [P] Implement self-contained offline inline SVG icon components (`VaultIcon`, `FolderIcon`, `FolderOpenIcon`, `GroupAdminIcon`, `SuperAdminIcon`, `SidebarCollapseIcon`, `SidebarExpandIcon`, `MenuIcon`, `CloseIcon`, `SearchIcon`, `ChevronLeftIcon`, `ChevronDownIcon`, `LogoutIcon`, `PlusIcon`, `TagIcon`, `CalendarIcon`, `CheckIcon`, `LockIcon`, `FileDocIcon`, `DownloadIcon`, `VersionsIcon`, `UploadVersionIcon`, `EditMetadataIcon`, `RefreshIcon`, `InboxEmptyIcon`, `ErrorAlertIcon`, `EyeReadOnlyIcon`, `FilterIcon` — each `aria-hidden="true"`) in `frontend/src/components/WorkspaceIcons.tsx` with zero external icon packages or CDN URLs (`FR-003`)
- [x] T007 [P] Extend `BrandLogoSlot` in `frontend/src/components/BrandLogoSlot.tsx` with additive `"sidebar"` (`36×36`) and `"topbar"` (`30×30`) size presets matching locked nodes `25:640` and `26:42` while keeping existing `"desktop"` (`72×72`), `"mobile"` (`64×64`), `logoSrc`, `logoAlt`, and `customEmblem` props 100% backward-compatible with Slice 1 (`FR-004`)
- [x] T008 [P] Add optional backward-compatible `variant?: "light" | "dark"` prop (default `"light"`) to `ClassificationBadge` and `ClassificationSelect` in `frontend/src/components/ClassificationBadge.tsx`: render `12%` translucent semantic tints (`#22C55E` `PUBLIC`, `#38BDF8` `INTERNAL`, `#F59E0B` `CONFIDENTIAL`, `#EF4444` `RESTRICTED`) and dark `#151A23`/`#232A36` select styling when `variant === "dark"`, leaving `"light"` unchanged for `GroupAdminPage` and `DocumentModals` (`FR-002`, `FR-008`, `FR-011`)
- [x] T009 [P] Add optional backward-compatible `variant?: "light" | "dark"` prop (default `"light"`) to `SystemTagChips` in `frontend/src/components/SystemTagChips.tsx`: render `#151A23` surface, `1px` `#232A36` border, `6px` radius, `10×10` inline SVG `LockIcon`, accessible truncation with full-text `title`, and click-to-add-to-`AND`-filter styling when `variant === "dark"`, leaving `"light"` unchanged for legacy views (`FR-002`, `FR-008`, `FR-011`)
- [x] T010 Verify Phase 2 foundational modules compile cleanly via `npm run typecheck` and `npm run test -- --run` inside `frontend/`, and confirm Gate 4 checks (zero hardcoded secrets, zero external CDN URLs, all 22 existing tests green)

**Human Approval Checkpoint (Gate 3)**: Phase 2 typecheck, 22/22 regression suite, and Gate 4 hygiene checks MUST pass and receive explicit human approval before advancing to User Story phases (Principle VI).

---

## Phase 3: User Story 1 — Dark Authenticated App Shell, Collapsible Right Sidebar & Role-Aware Navigation (Priority: P1) 🎯 MVP

**Goal**: Deliver the authenticated dark Application Shell (`#090B0F` canvas, `#0E1116` structural chrome) with a collapsible right-side navigation sidebar (`256px` ↔ `72px`) reusing `BrandLogoSlot`, an authorized folder tree, RBAC-gated admin navigation behind a conditional `1px` divider, a `60px` top `<header>` bar (breadcrumbs, `Ctrl+K` search slot, display name, Persian role badge, dual-storage Sign-Out), and automatic `401` credential clearing inside the workspace.

**Independent Test**: Render `<App />` authenticated under Regular User, Group Admin, Super Admin, and Dual-Role (Super Admin + Group Admin) identities, verify locked dark tokens, `256px` ↔ `72px` sidebar collapse/expand, strict RBAC sidebar visibility, `60px` `<header>` elements, dual-storage Sign-Out returning to dark `LoginPage`, and workspace `401` recovery.

### Implementation for User Story 1

- [x] T011 [P] [US1] Create `SidebarNav` component in `frontend/src/components/SidebarNav.tsx` matching locked nodes `25:628` (`256px` expanded) and `27:144` (`72px` collapsed rail), implementing `ActiveView` (`data-model.md`), `AppShellState.activeView` (`data-model.md`), `AppShellState.sidebarCollapsed` (`data-model.md`), `AppShellState.sidebarFolders` (`data-model.md`), and `AppShellState.vaultTotalCount` (`data-model.md`): render top brand header with `<BrandLogoSlot size="sidebar" />`, «سامانه آرشیو اسناد», and collapse/expand button with accessible Persian `aria-label`; render primary «مخزن اسناد» (`aria-label="مخزن اسناد"` with `aria-hidden="true"` on `tabular-nums` count pill so accessible name stays exact) with `3px` right-edge `#F26513` bar and `10%` orange fill when active; render «پوشه‌های مجاز» folder tree with `نوشتن`/`خواندن` micro-labels and active highlight; conditionally render the `1px` `#232A36` RBAC divider and «پنل مدیر گروه» / «پنل مدیر ارشد» strictly per `MeResponse` flags with dark floating tooltips in `72px` collapsed rail mode (`FR-002`, `FR-003`, `FR-004`, `FR-012`)
- [x] T012 [P] [US1] Create `TopHeaderBar` component in `frontend/src/components/TopHeaderBar.tsx` matching locked nodes `25:29` and `26:28` (`60px` semantic `<header>`, `#0E1116`, `1px` `#232A36` bottom border), implementing `QuickSearchField` (`data-model.md`), `AppShellState.breadcrumbs` (`data-model.md`), `AppShellState.quickSearchQuery` (`data-model.md`), and `AppShellState.quickSearchField` (`data-model.md`): render mobile drawer menu trigger (`< 1024px`) and clickable Persian breadcrumb on the right, centered unified search bar (`max-w-[448px]`, `h-[38px]`, `#151A23`, `Ctrl+K` hint badge, quick field switcher defaulting to `document_number` across `document_number`/`document_source`/`description`/`tags`, global `Ctrl+K`/`Cmd+K` listener skipping active `[role="dialog"][aria-modal="true"]` modals), and left-side `me.user.display_name`, group subtitle, semantic Persian role badge («مدیر ارشد» / «مدیر گروه» / «کاربر مجاز» using non-orange semantic/neutral tokens per `FR-002`), and «خروج» button (`aria-label="خروج"`) (`FR-002`, `FR-003`, `FR-005`, `FR-006`)
- [x] T013 [US1] Create `AppShell` layout component in `frontend/src/components/AppShell.tsx` composing `SidebarNav`, `TopHeaderBar`, and main `#090B0F` content container (`min-w-0 flex-1 overflow-x-hidden`), implementing all `AppShellProps` fields from `data-model.md` (`AppShellProps.me`, `AppShellProps.activeView`, `AppShellProps.onSelectView`, `AppShellProps.onSignOut`, `AppShellProps.breadcrumbs`, `AppShellProps.onNavigateBreadcrumb`, `AppShellProps.sidebarFolders`, `AppShellProps.activeFolderId`, `AppShellProps.onSelectSidebarFolder`, `AppShellProps.vaultTotalCount`, `AppShellProps.quickSearchQuery`, `AppShellProps.quickSearchField`, `AppShellProps.onQuickSearchQueryChange`, `AppShellProps.onQuickSearchFieldChange`, `AppShellProps.onQuickSearchSubmit`, `AppShellProps.children`), and persisting desktop `sidebarCollapsed` preference under `archive_vault_sidebar_collapsed` in `localStorage` wrapped in `try/catch` (`FR-002`, `FR-004`, `FR-005`)
- [x] T014 [US1] Update `frontend/src/App.tsx` to replace the temporary `v0.1.0` light authenticated shell with dark `<AppShell>` (`bg-[var(--vault-workspace-canvas)] text-[var(--vault-workspace-text-primary)]`), lift shared workspace coordination state (`breadcrumbs`, `sidebarFolders`, `vaultTotalCount`, `quickSearchQuery`, `quickSearchField`, quick-search submission signal), wire `handleSignOut` to Slice 1 `clearStoredToken()` (clearing `sessionStorage`, `localStorage`, and RAM fallback while resetting `activeView`, `breadcrumbs`, and search state), and pass an `onUnauthorized` handler that invokes `clearStoredToken()`, resets `me = null`, and displays the safe Persian `401` alert on `LoginPage` whenever a workspace request returns `401` (`FR-001`, `FR-004`, `FR-005`, `FR-012`)
- [x] T015 [US1] Update the single spec-approved transitional shell-background assertion in `frontend/src/__tests__/login_page.test.tsx` (line 297: `expect(container.firstElementChild).toHaveClass("bg-slate-50")` → `toHaveClass("bg-[var(--vault-workspace-canvas)]")`) per `spec.md` Assumptions while keeping all 11 Slice 1 tests intact (`FR-001`, `SC-001`)

### Tests for User Story 1 (MANDATORY — Principle VI & Gate 3)

- [x] T016 [US1] Create `frontend/src/__tests__/vault_workspace_shell.test.tsx` with User Story 1 automated tests verifying: native RTL (`dir="rtl"`, `lang="fa"`) and `#090B0F` dark canvas (`bg-[var(--vault-workspace-canvas)]`), `BrandLogoSlot` inside sidebar, `256px` ↔ `72px` desktop sidebar collapse/expand with Persian accessible labels, exact RBAC sidebar visibility across Regular User (`0` admin links, `0` RBAC divider), Group Admin («پنل مدیر گروه» only), Super Admin («پنل مدیر ارشد» only), and Dual-Role user (single divider + both links + «مدیر ارشد» primary badge), `60px` `<header>` sign-out clearing both `sessionStorage` and `localStorage` back to dark `LoginPage`, and workspace `401` credential clearing (`SC-001`, `SC-002`, `SC-003`, `SC-004`)

**Verification & Checkpoint (Gate 3)**: Run `npm run typecheck` and `npm run test -- --run` inside `frontend/` (confirming US1 tests + all 22 existing tests pass) and verify Gate 4 checks. Obtain explicit human approval before proceeding to Phase 4 (Principle VI).

---

## Phase 4: User Story 2 — Vault Workspace Toolbar, Segmented Filter Tabs, Folder Navigation & `Ctrl+K` Search (Priority: P1)

**Goal**: Deliver the dark Vault Workspace toolbar (`Segmented Pill` server-backed `classification_level` tabs + single `#F26513` «+ بارگذاری سند» CTA governed by `FR-007` inherited write permissions), dark `v0.1.0` advanced filter bar (multi-tag `AND` with Persian/Arabic normalization, strict Jalali date-range leap-year validation, metadata inputs, subfolder scope, folder explorer), clickable top-bar breadcrumb sync, `Ctrl+K` quick-search execution, and stale-response protection.

**Independent Test**: Trigger `Ctrl+K` / `Cmd+K` from keyboard, switch quick search fields, toggle each `Segmented Pill` tab, navigate into folders (confirming breadcrumb updates), apply multi-tag `AND` + Jalali range filters (rejecting `1402/12/30`), and verify the exact `FR-007` CTA visibility across writable folders, inherited subfolders, writable vault root, and read-only users.

### Implementation for User Story 2

- [x] T017 [P] [US2] Create `VaultToolbar` component in `frontend/src/components/VaultToolbar.tsx` matching locked nodes `25:64` and `27:210`: render `#151A23` `Segmented Pill` track (`1px` `#232A36` border, `10px` radius) with `#1B212C` active pill mapped directly to `VaultFilterState.classificationFilter` (`data-model.md`: «همه اسناد», «عادی»/`PUBLIC`, «داخلی»/`INTERNAL`, «محرمانه»/`CONFIDENTIAL`, «خیلی محرمانه»/`RESTRICTED` with `6×6` semantic dots) and enforce `FR-007` single-accent-CTA rule rendering either the single `#F26513` (hover `#EA580C`) «+ بارگذاری سند» button when `UploadCapability.canUpload` (`data-model.md`) is `true` OR the muted Read-Only indicator pill («دسترسی فقط‌خواندنی (READ) — امکان بارگذاری غیرفعال است») when `false` (`FR-002`, `FR-006`, `FR-007`, `SC-006`)
- [x] T018 [P] [US2] Restyle `JalaliDateRangePicker` in `frontend/src/components/JalaliDateRangePicker.tsx` to locked Vault dark tokens (`#151A23` inputs, `1px` `#232A36` border, `#F1F5F9` `tabular-nums` values, `#64748B` placeholders, `#F26513` focus ring, dark `#EF4444`/`#FCA5A5` inline `role="alert"` error) while preserving exact accessible labels «از تاریخ سند (شمسی)» and «تا تاریخ سند (شمسی)» and strict `validateJalaliDateRange` leap-year and inverted-range validation (`FR-002`, `FR-003`, `FR-006`)
- [x] T019 [P] [US2] Create dark `VaultFilterBar` component in `frontend/src/components/VaultFilterBar.tsx` matching locked node `25:84`, implementing `VaultFilterState.selectedTags` (`data-model.md`), `VaultFilterState.tagInput` (`data-model.md`), `VaultFilterState.docNumberFilter` (`data-model.md`), `VaultFilterState.docSourceFilter` (`data-model.md`), `VaultFilterState.classificationFilter` (`data-model.md`), `VaultFilterState.descriptionFilter` (`data-model.md`), `VaultFilterState.dateFrom` (`data-model.md`), `VaultFilterState.dateTo` (`data-model.md`), and `VaultFilterState.includeSubfolders` (`data-model.md`): keep visible multi-tag `AND` input labeled «افزودن برچسب سیستمی (AND)» + «افزودن» button with Persian/Arabic normalization and removable `#1B212C` active tag chips, dark `JalaliDateRangePicker`, metadata filter fields, dark authorized subfolder browser/strip with permission badges, «شامل زیرپوشه‌های پوشه انتخاب‌شده» checkbox, muted «پاک‌سازی فیلترها» button, and non-orange `#1B212C` «جست‌وجو» submit button (`FR-002`, `FR-006`, `SC-006`)
- [x] T020 [US2] Refactor `frontend/src/pages/VaultPanelPage.tsx` to integrate `VaultToolbar`, `VaultFilterBar`, `computeUploadCapability` (populating the writable-folders catalog from existing `GET /api/v1/folders` calls with zero extra HTTP requests), top-bar `Ctrl+K` quick-search dispatch, shared `breadcrumbs`/`sidebarFolders`/`vaultTotalCount` sync with `AppShell`, `VaultFilterState.docPage` (`data-model.md`), `onUnauthorized` (`401`) forwarding, and monotonic `docsRequestSeqRef` / `foldersRequestSeqRef` stale-response guards (`FR-006`, `FR-007`, `FR-012`)

### Tests for User Story 2 (MANDATORY — Principle VI & Gate 3)

- [x] T021 [US2] Add User Story 2 automated tests to `frontend/src/__tests__/vault_workspace_shell.test.tsx` verifying: `Ctrl+K` and `Cmd+K` focus the centered top-bar search input (and do not hijack focus when an active modal `role="dialog"` is open); submitting top-bar search queries `document_number` by default and respects quick field switching (`document_source`, `description`, `tags`); clicking `Segmented Pill` tabs dispatches exact `classification_level` values (`""`, `PUBLIC`, `INTERNAL`, `CONFIDENTIAL`, `RESTRICTED`) and discards stale out-of-order responses; clicking an authorized folder updates clickable top-bar breadcrumbs and refreshes `searchDocuments` with `folder_id`; `FR-007` upload CTA matrix passes across writable folder, descendant subfolder inheriting write access, vault root with ≥ 1 writable folder, strictly read-only folder/user (CTA hidden + Read-Only indicator), and enforces at most 1 `#F26513` primary CTA per view (`SC-002`, `SC-004`, `SC-005`, `SC-006`)

**Verification & Checkpoint (Gate 3)**: Run `npm run typecheck` and `npm run test -- --run` inside `frontend/` (confirming US1 + US2 + all 22 existing tests pass) and verify Gate 4 input validation and RBAC checks. Obtain explicit human approval before proceeding to Phase 5 (Principle VI).

---

## Phase 5: User Story 3 — Dark High-Density Documents Data Table & Role-Conditional Quick Actions (Priority: P1)

**Goal**: Deliver the calm, borderless-column dark documents data table (`#0E1116` container, sticky `#12161E` `40px` header, `1px` `#232A36` horizontal dividers, `52px` rows with `#151A23` hover, `tabular-nums` Persian Jalali dates and version badges, `12%`-tinted classification pills, clickable locked ancestor tags, honest `v0.1.0` field mapping, permission-gated quick actions with strictly zero broken delete buttons, and dark `#12161E` pagination footer).

**Independent Test**: Render a paginated dataset covering `PUBLIC`/`INTERNAL`/`CONFIDENTIAL`/`RESTRICTED` and `READ`/`WRITE`/`ADMIN` rows, verify sticky header, borderless columns, `52px` row height, `tabular-nums` alignment, SHA-256 download dispatch, permission-gated quick actions (`دانلود`, `نسخه‌ها`, conditional `نسخه جدید`, conditional `ویرایش فراداده`, zero delete buttons), and server-backed pagination.

### Implementation for User Story 3

- [x] T022 [US3] Create `VaultDocumentsTable` component in `frontend/src/components/VaultDocumentsTable.tsx` matching locked nodes `25:116`–`25:621`, implementing all `VaultDocumentsTableProps` fields from `data-model.md` (`documents`, `me`, `loading`, `error`, `onRetry`, `hasActiveFilters`, `onClearFilters`, `pagination`, `onPageChange`, `onSelectTag`, `onDownload`, `onOpenHistory`, `onOpenNewVersion`, `onOpenMetadataEdit`): render `#0E1116` card (`1px` `#232A36` border, `12px` radius) with `overflow-x-auto` table wrapper (`aria-label="جدول اسناد مجاز"`), sticky `#12161E` `40px` header, zero vertical gridlines, `52px` rows separated solely by `1px` `#232A36` dividers with `#151A23` hover, RTL 5-column mapping (`32×32` doc icon + `document_number` + truncated `description`, dark `ClassificationBadge` + locked `SystemTagChips`, `tabular-nums` Persian `document_date_jalali`, truncated `document_source` + `tabular-nums` `v۱`/`v۲` pill, and left-aligned `28×28` permission-gated quick actions with exact Persian `aria-label`s `"دانلود"`, `"نسخه‌ها"`, conditional `"نسخه جدید"`, conditional `"ویرایش فراداده"`, and strictly zero delete buttons), plus `#12161E` `50px` pagination footer with Persian `tabular-nums` counters and «صفحه قبل» / «صفحه بعد» controls (`FR-002`, `FR-003`, `FR-008`, `SC-006`)
- [x] T023 [US3] Wire `VaultDocumentsTable` into `frontend/src/pages/VaultPanelPage.tsx` replacing the light `v0.1.0` document `TabularDataGrid`, styling workspace success/error notification banners in dark Vault tokens while preserving SHA-256 download execution, locked tag click-to-filter, server pagination, and leaving `frontend/src/components/TabularDataGrid.tsx` untouched for Slice 5 admin pages (`FR-008`, `FR-011`)

### Tests for User Story 3 (MANDATORY — Principle VI & Gate 3)

- [x] T024 [US3] Add User Story 3 automated tests to `frontend/src/__tests__/vault_workspace_shell.test.tsx` verifying: sticky `#12161E` header, absence of vertical column borders, `52px` row height, `tabular-nums` Persian Jalali dates and version pills (`v۲`), `READ` rows showing only «دانلود» and «نسخه‌ها», `WRITE` non-uploader rows adding «نسخه جدید» while hiding «ویرایش فراداده», `WRITE` uploader and Super Admin rows exposing «ویرایش فراداده», strictly zero delete buttons, clicking a locked system tag adds it to the `AND` filter, and «صفحه بعد» / «صفحه قبل» server pagination preserves active filters (`SC-001`, `SC-002`, `SC-005`, `SC-006`)

**Verification & Checkpoint (Gate 3)**: Run `npm run typecheck` and `npm run test -- --run` inside `frontend/` (confirming US1–US3 + all 22 existing tests pass) and verify Gate 4 RBAC action gating. Obtain explicit human approval before proceeding to Phase 6 (Principle VI).

---

## Phase 6: User Story 5 — Clean Boundary to Slices 3–5 & Zero Regression on Existing Tests (Priority: P1)

**Goal**: Preserve 100% live operational bridges to deferred Slice 3 (`VersionHistoryDrawer`), Slice 4 (`UploadDocumentModal` with root-level destination folder selection, `NewVersionModal` with `409 VERSION_CONFLICT` recovery, `MetadataEditModal`), and Slice 5 (`GroupAdminPage` and `SuperAdminPage` enclosed inside a lightweight dark-surface framing container) with zero regressions across all 22 existing automated tests.

**Independent Test**: Open `VersionHistoryDrawer`, `UploadDocumentModal` (both inside a writable folder and from vault root), `NewVersionModal` (`409`), and `MetadataEditModal` from the redesigned dark workspace; navigate to «پنل مدیر گروه» and «پنل مدیر ارشد» inside `LegacyAdminShellWrapper` and back to «مخزن اسناد»; run unmodified `persian_jalali.test.ts` and `vault_panel.test.tsx` plus `login_page.test.tsx`.

### Implementation for User Story 5

- [x] T025 [P] [US5] Create `LegacyAdminShellWrapper` component in `frontend/src/components/LegacyAdminShellWrapper.tsx` providing a lightweight dark-surface container (`#0E1116`, `1px` `#232A36` border, `14px` radius, subtle Persian transition header, clean inner legibility surface) framing `GroupAdminPage` and `SuperAdminPage` inside the `#090B0F` shell without altering their internal `v0.1.0` controls or test selectors (`FR-011`)
- [x] T026 [P] [US5] Add minimal backward-compatible destination folder selection to `UploadDocumentModal` in `frontend/src/components/DocumentModals.tsx`, implementing `UploadDocumentModalProps.folderId` (`data-model.md`), `UploadDocumentModalProps.folderName` (`data-model.md`), `UploadDocumentModalProps.writableFolders` (`data-model.md`), `UploadDocumentModalProps.onClose` (`data-model.md`), and `UploadDocumentModalProps.onSubmit` (`data-model.md`): when `writableFolders` is supplied without a pre-locked `folderId`, render a required `<select>` (`پوشه مقصد *`) populated strictly with authorized writable folders so every submission posts a valid `folder_id` to `POST /api/v1/folders/{folder_id}/documents`, leaving `MetadataEditModal`, `NewVersionModal`, and `VersionHistoryDrawer` untouched (`FR-007`, `FR-011`)
- [x] T027 [US5] Wire `LegacyAdminShellWrapper` around `GroupAdminPage` and `SuperAdminPage` in `frontend/src/App.tsx` and wire `UploadDocumentModal` (passing locked `targetFolder` in `"active_folder"` mode or `selectableFolders` in `"select_folder"` mode), `NewVersionModal`, `MetadataEditModal`, and `VersionHistoryDrawer` in `frontend/src/pages/VaultPanelPage.tsx` (`FR-007`, `FR-011`)

### Tests for User Story 5 (MANDATORY — Principle VI & Gate 3)

- [x] T028 [US5] Add User Story 5 live-bridge automated tests to `frontend/src/__tests__/vault_workspace_shell.test.tsx` verifying: clicking «نسخه‌ها» opens `VersionHistoryDrawer`, clicking «ویرایش فراداده» opens `MetadataEditModal`, triggering «+ بارگذاری سند» at vault root opens `UploadDocumentModal` with destination folder `<select>` and submits the selected `folder_id`, switching to «پنل مدیر گروه» / «پنل مدیر ارشد» renders the legacy view inside `LegacyAdminShellWrapper` and returns cleanly to «مخزن اسناد» without losing session state; execute unmodified `frontend/src/__tests__/persian_jalali.test.ts` and `frontend/src/__tests__/vault_panel.test.tsx` plus `frontend/src/__tests__/login_page.test.tsx` confirming all 22 existing tests pass (`SC-005`)

**Verification & Checkpoint (Gate 3)**: Run `npm run typecheck` and `npm run test -- --run` inside `frontend/` confirming 0 regressions across all 22 existing tests plus US1/US2/US3/US5 tests. Obtain explicit human approval before proceeding to Phase 7 (Principle VI).

---

## Phase 7: User Story 4 — Four Operational UI States & Responsive Mobile Drawer Experience (Priority: P2)

**Goal**: Complete all four explicit dark workspace UI states (Normal, Skeleton Shimmer Loading, Persian Empty with filter reset, and accessible Persian Error with functional Retry preserving filters) and the responsive `< 1024px` mobile off-canvas right drawer and `< 768px` stacked mobile document cards with zero page-level horizontal overflow down to `320px`.

**Independent Test**: Simulate deferred fetch latency (verifying dark Skeleton Shimmer), empty results with/without active filters (verifying Empty state + «پاک‌سازی فیلترها»), failed fetch + «تلاش مجدد» recovery, mobile drawer open/backdrop/`Escape`/nav-click dismissal, and `< 768px` mobile card rendering with zero horizontal overflow.

### Implementation for User Story 4

- [x] T029 [P] [US4] Create conditionally mounted off-canvas `MobileNavDrawer` component in `frontend/src/components/MobileNavDrawer.tsx` implementing `AppShellState.mobileDrawerOpen` (`data-model.md`) and matching locked mobile frame `26:27`: render right-anchored `#0E1116` slide-over drawer (`w-[272px] max-w-[85vw]`, `1px` `#232A36` left border) with dimmed backdrop, close button, `BrandLogoSlot`, RBAC-filtered nav links, authorized folder tree, and dismissal via backdrop click, close button, `Escape` key, or nav/folder selection; mount conditionally (`{mobileDrawerOpen && <MobileNavDrawer ... />}`) inside `frontend/src/components/AppShell.tsx` so zero duplicate nav buttons exist when closed (`FR-004`, `FR-010`)
- [x] T030 [P] [US4] Complete dark `Skeleton Shimmer`, Persian `Empty`, Persian `Error + Retry`, and `< 768px` mobile stacked `DocCard` rendering across `frontend/src/components/VaultDocumentsTable.tsx` and `frontend/src/pages/VaultPanelPage.tsx` matching locked nodes `26:85`–`26:268`, `27:44`, `27:180`, and `27:197`, implementing `WorkspaceAsyncState.docsLoading` (`data-model.md`), `WorkspaceAsyncState.docsError` (`data-model.md`), `WorkspaceAsyncState.foldersLoading` (`data-model.md`), `WorkspaceAsyncState.foldersError` (`data-model.md`), and `WorkspaceAsyncState.hasActiveFilters` (`data-model.md`): render `5` animated `52px` shimmer rows (`3` mobile shimmer cards on `< 768px`) while loading; render `#090B0F` Empty state distinguishing active filters (`+` «پاک‌سازی فیلترها») vs. empty scope; render `role="alert"` dark Error card with «تلاش مجدد» retrying the failed request without resetting filters; render recoverable folder-fetch error alert with «تلاش مجدد»; use `useIsMobileViewport()` to render stacked mobile `DocCard` items strictly below `768px` (`FR-009`, `FR-010`)
- [x] T031 [US4] Harden responsive mobile/tablet layout and overflow containment across `frontend/src/components/TopHeaderBar.tsx`, `frontend/src/components/VaultToolbar.tsx`, `frontend/src/components/VaultFilterBar.tsx`, and `frontend/src/components/AppShell.tsx`: enable horizontally scrollable `Segmented Pill` track on mobile (`overflow-x-auto`), responsive mobile quick-search + compact upload row (`26:54`), dedicated `overflow-x-auto` table container on tablet (`768px`–`1023px`), and zero viewport-level horizontal scroll from `320px` to `1440px+` (`FR-010`)

### Tests for User Story 4 (MANDATORY — Principle VI & Gate 3)

- [x] T032 [US4] Add User Story 4 automated tests to `frontend/src/__tests__/vault_workspace_shell.test.tsx` verifying: deferred `searchDocuments` renders dark `Skeleton Shimmer` rows (`data-testid="table-skeleton-row"`); zero-result response renders Persian Empty state and clicking «پاک‌سازی فیلترها» clears active filters and reloads; rejected `searchDocuments` renders dark `role="alert"` Error state without clearing active filter inputs and clicking «تلاش مجدد» re-dispatches the search and recovers; mobile menu button mounts `MobileNavDrawer` and pressing `Escape`, clicking backdrop, or selecting a nav link unmounts it cleanly; mocking `window.matchMedia` to `(max-width: 767px)` renders stacked mobile document cards without duplicating desktop table elements (`SC-003`, `SC-004`)

**Verification & Checkpoint (Gate 3)**: Run `npm run typecheck` and `npm run test -- --run` inside `frontend/` confirming all US1–US5 tests and all 22 existing tests pass. Obtain explicit human approval before proceeding to Phase 8 (Principle VI).

---

## Phase 8: Polish, Final Verification Gates & Documentation Sync

**Purpose**: Perform final code transparency review, Constitution Gate 4 security/scope/offline verification, full automated `typecheck`/`test`/`build` verification gates, `quickstart.md` checklist validation, and bilingual `PROJECT_STATE.md` synchronization before commit.

- [x] T033 [P] Review code readability, strict TypeScript hygiene (`noUnusedLocals`/`noUnusedParameters`), RTL Persian copy accuracy, `tabular-nums` coverage, and rationale comments across all new/modified Slice 2 files in `frontend/src/` per Constitution Principle VII
- [x] T034 Perform Constitution Gate 4 Security, Scope & Offline Audit: verify zero modifications to `backend/`, `deploy/` (including `deploy/frontend.Dockerfile`), `specs/001-core-archival-vault/`, closed Slice 1 docs, `frontend/src/api/client.ts`, `frontend/src/auth/tokenStorage.ts`, `frontend/src/pages/LoginPage.tsx`, `GroupAdminPage.tsx`, `SuperAdminPage.tsx`, `TabularDataGrid.tsx`, `persian_jalali.test.ts`, and `vault_panel.test.tsx`; verify zero new `npm` dependencies, zero hardcoded tokens/secrets, zero raw token echo in UI alerts, zero external font/icon CDN URLs, and server-side RBAC enforcement (`FR-001`, `FR-003`, `FR-012`)
- [x] T035 Execute final automated verification gates inside `frontend/`: run `npm run typecheck` (`0` errors), `npm run test -- --run` (all `22` existing tests + all new Slice 2 tests passing), and `npm run build` (confirming local `vazirmatn-*.woff2` and `brand-logo-3d-*.png` bundled in `frontend/dist/assets/` with zero external CDN URLs in `frontend/dist/index.html` or emitted CSS/JS) per `specs/002-vault-ui-redesign/slice-2-vault-workspace/quickstart.md` (`SC-001`, `SC-002`, `SC-003`, `SC-004`, `SC-005`, `SC-006`)
- [x] T036 Complete `specs/002-vault-ui-redesign/slice-2-vault-workspace/quickstart.md` visual/RBAC/responsive/offline verification checklist and update `PROJECT_STATE.md` (both English and Persian sections) with Slice 2 completion status, verified test/build results, and next steps before commit (Constitution Gate 5 & Principle VII)

**Final Human Approval Checkpoint (Gate 3)**: All verification gates (`npm run typecheck`, `npm run test -- --run`, `npm run build`), Security & Offline Audit (Gate 4), `quickstart.md` smoke checklist, and `PROJECT_STATE.md` sync (Gate 5) MUST pass and be reviewed by the project owner (human) before committing Slice 2 or starting Slice 3 (Principle VI).

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1 (Setup — `T001`–`T003`)**: Starts immediately upon Tasks/Analyze approval. `T001` (`index.css`) and `T002` (`tailwind.config.ts`) run in parallel `[P]`, followed by `T003` verification. Blocks Phase 2 until approved.
- **Phase 2 (Foundational — `T004`–`T010`)**: Depends on Phase 1. `T004` (`vaultPermissions.ts`), `T005` (`useMediaQuery.ts`), `T006` (`WorkspaceIcons.tsx`), `T007` (`BrandLogoSlot.tsx`), `T008` (`ClassificationBadge.tsx`), and `T009` (`SystemTagChips.tsx`) touch 6 disjoint files and run in parallel `[P]`, followed by `T010` verification. Blocks all user story phases until approved.
- **Phase 3 (User Story 1, P1 — `T011`–`T016`)**: Depends on Phase 2. `T011` (`SidebarNav.tsx`) and `T012` (`TopHeaderBar.tsx`) run in parallel `[P]` → `T013` (`AppShell.tsx`) → `T014` (`App.tsx`) → `T015` (1-line transitional assertion update in `login_page.test.tsx`) → `T016` (US1 tests). Delivers Slice 2 MVP shell.
- **Phase 4 (User Story 2, P1 — `T017`–`T021`)**: Depends on Phase 3 (`AppShell` search/breadcrumb hooks). `T017` (`VaultToolbar.tsx`), `T018` (`JalaliDateRangePicker.tsx`), and `T019` (`VaultFilterBar.tsx`) run in parallel `[P]` → `T020` (`VaultPanelPage.tsx`) → `T021` (US2 tests).
- **Phase 5 (User Story 3, P1 — `T022`–`T024`)**: Depends on Phase 4 (`VaultPanelPage.tsx` state & filters). Sequential: `T022` (`VaultDocumentsTable.tsx`) → `T023` (`VaultPanelPage.tsx` integration) → `T024` (US3 tests).
- **Phase 6 (User Story 5, P1 — `T025`–`T028`)**: Depends on Phase 5. `T025` (`LegacyAdminShellWrapper.tsx`) and `T026` (`DocumentModals.tsx`) run in parallel `[P]` → `T027` (`App.tsx` + `VaultPanelPage.tsx` wiring) → `T028` (US5 bridge tests + 22/22 regression verification).
- **Phase 7 (User Story 4, P2 — `T029`–`T032`)**: Depends on Phase 6. `T029` (`MobileNavDrawer.tsx` + `AppShell.tsx`) and `T030` (4 UI states + mobile cards in `VaultDocumentsTable.tsx` / `VaultPanelPage.tsx`) run in parallel `[P]` → `T031` (responsive overflow polish) → `T032` (US4 tests).
- **Phase 8 (Polish & Final Gates — `T033`–`T036`)**: Depends on all User Stories (Phases 3–7). `T033` and `T034` precede `T035` (`typecheck`, `test`, `build`, offline asset check) and `T036` (`quickstart.md` + `PROJECT_STATE.md`).

### Parallel Opportunities

- **Phase 1**: `T001` (`index.css`) and `T002` (`tailwind.config.ts`) in parallel.
- **Phase 2**: `T004`, `T005`, `T006`, `T007`, `T008`, `T009` all in parallel (six disjoint files).
- **Phase 3 (US1)**: `T011` (`SidebarNav.tsx`) and `T012` (`TopHeaderBar.tsx`) in parallel before `T013`.
- **Phase 4 (US2)**: `T017` (`VaultToolbar.tsx`), `T018` (`JalaliDateRangePicker.tsx`), and `T019` (`VaultFilterBar.tsx`) in parallel before `T020`.
- **Phase 6 (US5)**: `T025` (`LegacyAdminShellWrapper.tsx`) and `T026` (`DocumentModals.tsx`) in parallel before `T027`.
- **Phase 7 (US4)**: `T029` (`MobileNavDrawer.tsx`) and `T030` (`VaultDocumentsTable.tsx` states/mobile cards) in parallel before `T031`.

---

## Parallel Example: Phase 2 (Foundational)

```text
# Execute all six independent foundational modules concurrently (zero file overlap):
Task T004: Implement FR-007 inherited write-permission helper in frontend/src/utils/vaultPermissions.ts
Task T005: Implement safe jsdom-compatible viewport hook in frontend/src/hooks/useMediaQuery.ts
Task T006: Implement offline inline SVG workspace icons in frontend/src/components/WorkspaceIcons.tsx
Task T007: Add sidebar/topbar size presets to frontend/src/components/BrandLogoSlot.tsx
Task T008: Add light/dark variant prop to frontend/src/components/ClassificationBadge.tsx
Task T009: Add light/dark variant prop to frontend/src/components/SystemTagChips.tsx
```

---

## Implementation Strategy

### MVP First (Phases 1–3: Setup + Foundational + User Story 1)

1. Complete Phase 1 (19 additive `--vault-*` tokens + Tailwind mappings) → verify 22/22 green → obtain human approval.
2. Complete Phase 2 (`vaultPermissions.ts`, `useMediaQuery.ts`, `WorkspaceIcons.tsx`, `BrandLogoSlot`, dark badge/chip variants) → verify 22/22 green → obtain human approval.
3. Complete Phase 3 (US1: dark `AppShell`, collapsible right `SidebarNav`, `60px` `TopHeaderBar`, `App.tsx` integration, 1-line `login_page.test.tsx` transition, US1 tests) → verify & obtain human approval (Slice 2 App Shell MVP!).

### Incremental Completion (Phases 4–8)

4. Add Phase 4 (US2: `VaultToolbar` `Segmented Pill` + `FR-007` CTA, dark `VaultFilterBar` & `JalaliDateRangePicker`, `Ctrl+K` search, folder/breadcrumb sync, stale-request guard) → verify & approve.
5. Add Phase 5 (US3: sticky-header `52px` `VaultDocumentsTable`, honest `v0.1.0` columns, permission-gated quick actions, dark pagination) → verify & approve.
6. Add Phase 6 (US5: `LegacyAdminShellWrapper` for Slice 5 views, root-level `writableFolders` selector on `UploadDocumentModal`, Slice 3–5 live bridge & full 22/22 non-regression verification) → verify & approve.
7. Add Phase 7 (US4: conditional `MobileNavDrawer`, Skeleton Shimmer / Empty / Error+Retry states, `< 768px` mobile cards & zero horizontal overflow) → verify & approve.
8. Execute Phase 8 (code transparency review, Gate 4 security/scope/offline audit, `typecheck`/`test`/`build` offline verification, `quickstart.md` smoke checklist, `PROJECT_STATE.md` sync) → final human approval before commit.

---

## Notes

- `[P]` tasks operate on disjoint files with no incomplete dependencies.
- `[US1]`–`[US5]` labels map every story task directly to `specs/002-vault-ui-redesign/slice-2-vault-workspace/spec.md`.
- Every `data-model.md` entity and constrained field (`ActiveView`, `QuickSearchField`, `AppShellState.*`, `UploadCapability.*`, `WorkspaceAsyncState.*`, `VaultFilterState.*`, `AppShellProps.*`, `VaultDocumentsTableProps.*`, `UploadDocumentModalProps.*`) is explicitly cited in its implementing task.
- Strictly zero modifications to `backend/`, `deploy/`, `specs/001-core-archival-vault/`, closed Slice 1 docs, `frontend/src/api/client.ts`, `frontend/src/pages/LoginPage.tsx`, `GroupAdminPage.tsx`, `SuperAdminPage.tsx`, `persian_jalali.test.ts`, or `vault_panel.test.tsx` (`FR-001`).
- STOP at every Human Approval Checkpoint (Gate 3) and update `PROJECT_STATE.md` before committing (Gate 5).
