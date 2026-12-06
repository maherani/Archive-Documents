# Phase 0 Research: Archival Vault UI Redesign — Slice 2: App Shell & Vault Workspace

**Feature**: `002-vault-ui-redesign` (Slice 2: App Shell & Vault Workspace) | **Date**: 2026-12-06

## Decision 1: Additive 19-Variable Dark Token Extension (Zero Impact on Slice 1 Login Page)

- **Decision**: Append the 19 newly locked Slice 2 workspace design tokens (`--vault-workspace-canvas`, `--vault-surface-primary`, `--vault-surface-table-header`, `--vault-surface-elevated`, `--vault-surface-active-pill`, `--vault-border-divider`, `--vault-workspace-text-primary`, `--vault-workspace-text-secondary`, `--vault-workspace-text-muted`, `--vault-accent-orange-tint-10`, `--vault-accent-orange-tint-12`, and the 8 semantic color/tint variables) to `:root` in `frontend/src/index.css` and map them under `theme.extend.colors.vault` in `frontend/tailwind.config.ts`, leaving all 17 existing Slice 1 variables completely unmodified.
- **Rationale**:
  - Preserves exact 1:1 traceability to all 36 locked `Vault Dark Tokens` (`17` Login + `19` Workspace).
  - Distinguishes the slightly deeper Login Page canvas (`#07090C`) and high-contrast login text (`#F3F6FA`/`#CBD5E1`) from the extended-reading Workspace canvas (`#090B0F`) and calmer reading hierarchy (`#F1F5F9`/`#94A3B8`/`#64748B`) without introducing unintended color drift in `LoginPage.tsx`.
  - Keeps `body` free of destructive global overrides that would clash with deferred `v0.1.0` modals (Slice 4) or admin panels (Slice 5).
- **Alternatives Considered**:
  - *Overwriting Slice 1 tokens with Slice 2 values*: Rejected — would subtly alter locked Slice 1 Login Page contrast tokens (`#07090C` → `#090B0F`, `#CBD5E1` → `#94A3B8`) and violate Slice 1 isolation.
  - *Inline Tailwind hex values without CSS custom properties*: Rejected — breaks centralized design token governance and duplicates palette literals across components.

## Decision 2: Conditional Mounting for Mobile Drawer & Responsive Viewport Mode (Zero Duplicate DOM Nodes)

- **Decision**:
  1. Conditionally mount `MobileNavDrawer` strictly when `mobileDrawerOpen === true` rather than rendering it perpetually hidden in the DOM.
  2. Introduce a tiny `useMediaQuery` hook (`(max-width: 767px)`, safely defaulting to `false` when `window.matchMedia` is absent or desktop-width) so `VaultDocumentsTable` renders exclusively the semantic `<table aria-label="جدول اسناد مجاز">` on desktop/tablet (`>= 768px`) inside an `overflow-x-auto` container, and exclusively the locked stacked `DocCard` list (`26:85`) on mobile (`< 768px`).
- **Rationale**:
  - Existing automated tests (`vault_panel.test.tsx` and `login_page.test.tsx`) query unique accessible elements (`getByRole("button", { name: "مخزن اسناد" })`, `findByText("ک-1403-01")`, `getByRole("button", { name: "نسخه جدید" })`, `getByRole("table", { name: "جدول اسناد مجاز" })`).
  - Rendering desktop and mobile representations simultaneously with CSS `hidden md:block` / `md:hidden` creates duplicate interactive nodes in `jsdom` (which ignores Tailwind media queries), causing React Testing Library `getBy*` queries to fail with multiple-match errors and bloating screen-reader accessibility trees.
  - Conditional mounting satisfies both 100% visual parity across Desktop (`1440×900`) and Mobile (`390×844`) and 100% deterministic accessibility/test behavior.
- **Alternatives Considered**:
  - *CSS `hidden`/`block` dual DOM rendering*: Rejected — duplicates interactive elements in DOM, breaks `getByRole` / `findByText` in `vault_panel.test.tsx`, and degrades assistive technology navigation.
  - *Table-only on mobile without stacked cards*: Rejected — diverges from locked Mobile Design Lock frame `26:27` (`390×844`).

## Decision 3: Inherited Write Permission (`FR-007`) & Root-Level Upload Destination Selector

- **Decision**: Compute upload CTA visibility and mode via a pure helper `computeUploadCapability()` in `frontend/src/utils/vaultPermissions.ts` using server-returned `FolderResponse.effective_permission` values cached from `GET /api/v1/folders`, and add an optional `writableFolders` prop to `UploadDocumentModal` so root-level uploads present a required writable destination folder `<select>` prior to calling `POST /api/v1/folders/{folder_id}/documents`.
- **Rationale**:
  - `v0.1.0` enforces folder-scoped document uploads (`POST /api/v1/folders/{folder_id}/documents` requires a valid `folder_id`), and folder `WRITE`/`ADMIN` permissions inherit downward to every descendant subfolder.
  - Caching writable folders from the workspace's existing `GET /api/v1/folders` calls requires **zero** new backend endpoints and **zero** extra HTTP round-trips.
  - When inside any writable folder/subfolder, clicking «+ بارگذاری سند» immediately targets `activeFolder` without extra friction. When at the vault root with at least one writable folder, the user can still upload directly by choosing a writable destination folder inside the modal. Strictly read-only users (or users inside a strictly `READ`-only folder) never see the orange CTA and instead see the locked subtle Read-Only indicator (`27:211`).
- **Alternatives Considered**:
  - *Hiding «+ بارگذاری سند» at the vault root for all users*: Rejected — contradicts clarified `Q2` / `FR-007` requirement that users with at least one writable folder see the upload CTA active at the root.
  - *Adding a backend root-upload or writable-folders endpoint*: Rejected — strictly prohibited by `FR-001` (zero backend modifications).

## Decision 4: Dedicated `VaultDocumentsTable` & `variant` Prop on Shared Badge/Chip Components

- **Decision**: Create a dedicated dark `VaultDocumentsTable.tsx` for the Slice 2 workspace (leaving `TabularDataGrid.tsx` untouched for Slice 5 admin pages), and add an optional `variant?: "light" | "dark"` prop (defaulting to `"light"`) to `ClassificationBadge`, `ClassificationSelect`, and `SystemTagChips`.
- **Rationale**:
  - `TabularDataGrid.tsx` is shared by `GroupAdminPage.tsx` and `SuperAdminPage.tsx`, whose internal visual redesign is explicitly deferred to Slice 5 (`FR-011`). Keeping `TabularDataGrid.tsx` untouched prevents unintended dark-on-light contrast bugs inside those legacy panels.
  - `VaultDocumentsTable.tsx` cleanly implements sticky `#12161E` headers, `52px` row rhythm, borderless columns, `Skeleton Shimmer`, Persian `Empty` / `Error + Retry` states, and responsive mobile cards without bloating a generic `v0.1.0` table primitive.
  - Defaulting `variant = "light"` on shared badge/chip components keeps `GroupAdminPage`, `SuperAdminPage`, and `DocumentModals` visually consistent until Slices 4 and 5.
- **Alternatives Considered**:
  - *Refactoring `TabularDataGrid` to dark globally*: Rejected — clashes with un-redesigned light cards inside `GroupAdminPage` and `SuperAdminPage` prior to Slice 5.
  - *Duplicating `ClassificationBadge` and `SystemTagChips` into separate files*: Rejected — unnecessary duplication of `CLASSIFICATION_LABELS` and locked tag rendering logic.

## Decision 5: Honest `v0.1.0` Quick Actions & Zero-Delete Archival Reality

- **Decision**: Render strictly the four real `v0.1.0` permission-gated document row actions (`دانلود` with SHA-256 verification, `نسخه‌ها` opening `VersionHistoryDrawer`, conditional `نسخه جدید` for `WRITE`/`ADMIN`, and conditional `ویرایش فراداده` for Super Admin or original uploader with `WRITE`/`ADMIN`) as compact `28×28` icon buttons with exact Persian `aria-label` attributes, and do **not** render a delete button in Slice 2.
- **Rationale**:
  - Although the Design Lock hover showcase (`25:174`) illustrates a destructive red-hover icon style (`#EF4444` / `12%` tint) as a design-system token specimen, `v0.1.0` intentionally has no document delete API (`spec.md` `US3 AS3`, `FR-008`, `SC-006`, Assumptions).
  - Rendering a dead or broken delete button would violate `SC-006` and Constitution Principle V. The `#EF4444` / `12%` semantic danger tokens are still registered in `index.css` and `tailwind.config.ts` for `RESTRICTED` badges, Error states, and future backend disposal/revocation slices.
- **Alternatives Considered**:
  - *Rendering a disabled placeholder delete icon*: Rejected — adds visual noise and implies unsupported deletion capability in an immutable archival vault.

## Decision 6: Self-Contained Inline SVG Icons & Monotonic Async Sequence Guards

- **Decision**:
  1. Author all Slice 2 App Shell and Workspace icons as pure inline SVG components in `frontend/src/components/WorkspaceIcons.tsx` (matching Slice 1's `LoginIcons.tsx` pattern, zero new npm icon dependencies).
  2. Guard `loadDocuments` and `loadFolders` inside `VaultPanelPage.tsx` with monotonic request-sequence counters (`useRef(0)`) so slow responses from earlier tab/filter states never overwrite newer selections.
- **Rationale**:
  - Upholds Constitution Principle III (no unnecessary dependencies) and 100% offline/air-gapped readiness (`FR-003`).
  - Directly satisfies `spec.md` Edge Case on rapid `Segmented Pill` tab switching and consecutive searches.
- **Alternatives Considered**:
  - *Installing an external icon library*: Rejected — adds an unnecessary dependency for ~18 crisp strokes when inline SVGs are tree-shaken, zero-latency, and already standard from Slice 1.
  - *Leaving async search unguarded*: Rejected — vulnerable to out-of-order UI state corruption under slow network latency.

## Decision 7: Lightweight Dark Framing Around Deferred Slice 5 Admin Pages (`FR-011`)

- **Decision**: Wrap `GroupAdminPage` and `SuperAdminPage` inside `LegacyAdminShellWrapper.tsx` (`#0E1116` outer card with `1px` `#232A36` border and a subtle dark Persian header bar, framing a clean inner surface hosting the unmodified `v0.1.0` panel) when selected from the dark RBAC sidebar.
- **Rationale**:
  - Matches clarified `Q3 = Option B` (`FR-011`): softens the visual transition from the `#090B0F` dark shell into the deferred Slice 5 admin pages while guaranteeing 100% legibility and zero regression on `GroupAdminPage` and `SuperAdminPage` controls and automated tests.
- **Alternatives Considered**:
  - *Raw unframed white admin pages directly on `#090B0F`*: Rejected — harsh visual contrast jump; user explicitly selected Option B.
  - *Full dark redesign of `GroupAdminPage` and `SuperAdminPage` inside Slice 2*: Rejected — explicitly deferred to Slice 5 (`FR-001`, `FR-011`).
