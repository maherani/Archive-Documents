# Feature Specification: Archival Vault UI Redesign — Slice 2: App Shell & Vault Workspace

**Feature Branch**: `002-vault-ui-redesign`

**Created**: 2026-12-06

**Status**: Clarified (Ready for Plan)

**Scope**: Incremental page-by-page UI redesign focused exclusively on **Slice 2: Authenticated App Shell & Vault Workspace**. This slice introduces the eye-strain-free dark authenticated shell (collapsible right-side navigation sidebar and minimal `60px` top header bar) and redesigns the main Vault Workspace (toolbar, segmented filter tabs, real `v0.1.0` search/folder filtering, main documents data table, and four operational UI states). Zero modifications are permitted to `v0.1.0` backend endpoints, database schema, container configuration, or Slice 1 Login Page behavior. Visual redesign of the Document Detail Slide-Over Drawer (Slice 3), Upload/Version/Metadata Modals (Slice 4), and RBAC Administration Pages (Slice 5) is explicitly deferred to subsequent slices while preserving clean functional entry points and full regression compatibility.

**Input**: User description: "Begin Slice 2 (App Shell & Vault Workspace) of feature `002-vault-ui-redesign` under `specs/002-vault-ui-redesign/slice-2-vault-workspace/spec.md` strictly in the Specify phase: continue Vault Dark Tokens (`#090B0F` canvas, `#0E1116` primary surface, `#12161E` table header, `#151A23`/`#1B212C` elevated surfaces & inputs, `1px` `#232A36` borders, `#F1F5F9`/`#94A3B8`/`#64748B` WCAG AA text hierarchy, `#F26513`/`#EA580C`/`10%–12%` orange accent reserved exclusively for one primary CTA per view, active navigation bar, and focus rings, plus `#22C55E`/`#F59E0B`/`#EF4444`/`#38BDF8` semantic tints at `12%`), 100% Persian RTL with offline `Vazirmatn` and `tabular-nums`, collapsible right sidebar (`256px` to `72px`) with 3D brand logo slot and RBAC-scoped admin section, minimal `60px` top bar (breadcrumb right, `Ctrl+K` unified search center, role badge & dual-clear Sign-Out left), workspace toolbar with `Segmented Pill` tabs and single orange `+ بارگذاری سند` CTA, borderless-column sticky-header `52px` documents data table mapped accurately to real `v0.1.0` fields and RBAC actions, all four UI states (Normal, Skeleton Shimmer Loading, Persian Empty, Persian Error with Retry), responsive mobile drawer with zero horizontal overflow, zero backend/API/database changes, and clean boundaries to Slices 3–5 without breaking existing tests."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Dark Authenticated App Shell, Collapsible Right Sidebar & Role-Aware Navigation (Priority: P1)

After signing in through the Slice 1 dark Login Page, an authenticated user lands directly inside a cohesive, eye-strain-free dark Application Shell (`#090B0F` canvas with `#0E1116` structural chrome) featuring a collapsible right-side navigation sidebar (`256px` expanded, collapsible to `72px`) and a minimal `60px` top header bar. Navigation items strictly reflect the user's real server-verified RBAC role (Regular User, Group Admin, or Super Admin), and signing out clears both client token storage tiers and returns the user cleanly to the dark Login Page.

**Why this priority**: The App Shell frames every authenticated view, establishes visual continuity from the dark Login Page, and enforces role-aware navigation boundaries across all user personas.

**Independent Test**: Render the authenticated application under each of the three real `v0.1.0` identities (Regular User, Group Admin, Super Admin), verify the locked dark color tokens, sidebar collapse/expand (`256px` ↔ `72px`), RBAC-filtered sidebar links, `60px` top bar elements (breadcrumb, `Ctrl+K` search, role badge, sign-out), and verify that activating «خروج» clears stored credentials and restores the Login Page.

**Acceptance Scenarios**:

1. **Given** an authenticated user enters the workspace on a desktop viewport (`1280px+`), **When** the App Shell renders, **Then** the page renders in native Persian (`fa`) RTL with offline `Vazirmatn` typography on a `#090B0F` canvas, displaying a `256px` right-side sidebar (`#0E1116` surface, `1px` `#232A36` left divider) housing the independent 3D brand logo slot and system title («سامانه آرشیو اسناد»), primary navigation with «مخزن اسناد» marked active by a `3px` right-edge orange (`#F26513`) vertical indicator bar and `10%` translucent orange fill, and a `60px` top bar (`#0E1116`, `1px` `#232A36` bottom border) displaying the current breadcrumb on the right, unified search input with `Ctrl+K` shortcut hint in the center, and the user's display name, Persian role badge, and «خروج» button on the left.
2. **Given** a Regular User (neither Group Admin nor Super Admin) is signed in, **When** they inspect the right sidebar, **Then** only «مخزن اسناد» is visible and the RBAC Administration section and its divider are completely hidden; **When** a Group Admin is signed in, **Then** a subtle `#232A36` horizontal divider reveals «پنل مدیر گروه» (without «پنل مدیر ارشد»); **When** a Super Admin is signed in, **Then** the divider reveals «پنل مدیر ارشد» (and «پنل مدیر گروه» only if the user also administers a group).
3. **Given** the desktop sidebar is expanded at `256px`, **When** the user activates the sidebar collapse toggle, **Then** the sidebar smoothly compacts to a `72px` icon rail showing the brand mark and accessible icon buttons (with Persian labels/tooltips), maximizing horizontal space for the documents table; activating the toggle again restores the `256px` expanded sidebar.
4. **Given** an authenticated user activates «خروج» from the top bar, **When** sign-out executes, **Then** credentials are cleared from both tab-scoped and persistent storage (and in-memory fallback), the active view resets to the vault, and the full-viewport dark Login Page is displayed immediately.

---

### User Story 2 - Vault Workspace Toolbar, Segmented Filter Tabs, Folder Navigation & `Ctrl+K` Search (Priority: P1)

Inside the «مخزن اسناد» workspace, an authenticated user locates archival records quickly using the top-bar `Ctrl+K` unified search, the workspace `Segmented Pill` filter tabs, authorized folder navigation, and `v0.1.0` structured metadata/tag/Jalali-date filters—all backed exclusively by existing `v0.1.0` read endpoints with Persian/Arabic character normalization (`ي/ی`, `ك/ک`) and strict Jalali leap-year validation.

**Why this priority**: Rapid, accurate discovery of authorized records across folders, locked ancestor system tags, classification levels, and Jalali dates is the primary daily task of vault users.

**Independent Test**: Authenticate into the Vault Workspace, trigger `Ctrl+K` from the keyboard to focus search, switch between `Segmented Pill` tabs, browse into an authorized folder (confirming the top-bar breadcrumb updates), apply multi-tag `AND` + Jalali date-range filters (including rejecting an invalid non-leap date like `1402/12/30`), and confirm the exact `v0.1.0` search query parameters are dispatched.

**Acceptance Scenarios**:

1. **Given** an authenticated user is anywhere in the Vault Workspace, **When** they press `Ctrl+K` (or `Cmd+K` on compatible keyboards), **Then** focus moves immediately to the centered top-bar search input without triggering browser-level search hijacking, and submitting a query dispatches a server-backed search against `document_number` (with optional target-field selection across `document_number`, `document_source`, `description`, or `tags`) using existing `v0.1.0` search parameters.
2. **Given** the user is viewing the Vault Workspace toolbar, **When** they inspect the filter controls, **Then** `Segmented Pill` tabs render on a `#151A23` track with the active tab highlighted on `#1B212C` mapped directly to real server-backed `classification_level` values («همه اسناد», «عادی», «داخلی», «محرمانه», «خیلی محرمانه»), the dark `v0.1.0` advanced filter bar (folder scope with «شامل زیرپوشه‌های پوشه انتخاب‌شده», multi-tag logical `AND`, document metadata fields, and Jalali date range) remains directly accessible without backend changes, and at most one primary orange CTA button («+ بارگذاری سند», `#F26513`, hover `#EA580C`) appears in the view—active and enabled whenever the user holds `WRITE` or `ADMIN` effective permission on the active folder, any subfolder inheriting write access from an ancestor folder, or at least one accessible writable folder at the vault root (and hidden for strictly read-only users).
3. **Given** the user clicks an authorized folder inside the vault, **When** folder navigation updates, **Then** the top-bar breadcrumb reflects «ریشه پوشه‌های مجاز» followed by each ancestor folder segment (clickable to navigate back), the subfolder list updates from `v0.1.0` folder data, and the documents table refreshes scoped to that folder.
4. **Given** the user enters an invalid Jalali date (such as `1402/12/30` in a non-leap year) or an inverted date range, **When** validation runs, **Then** an accessible dark Persian alert (`role="alert"`) explains the validation error inline and blocks invalid date queries from being sent to the server.

---

### User Story 3 - Dark High-Density Documents Data Table & Role-Conditional Quick Actions (Priority: P1)

Users scan and act upon authorized documents in a calm, borderless-column dark data table with a sticky `#12161E` header, crisp `1px` `#232A36` horizontal dividers, `52px` row rhythm, `tabular-nums` alignment on all dates and numeric identifiers, soft semantic badges, and left-aligned quick actions governed strictly by the server-returned effective permission (`READ`, `WRITE`, `ADMIN`) and uploader identity.

**Why this priority**: The documents table is the centerpiece of the Vault Workspace; its readability, typography, visual restraint, and permission accuracy directly determine user efficiency and security compliance.

**Independent Test**: Load a paginated set of `v0.1.0` documents spanning different classification levels (`PUBLIC`, `INTERNAL`, `CONFIDENTIAL`, `RESTRICTED`) and permissions (`READ`, `WRITE`, `ADMIN`), verify RTL column order, sticky `#12161E` header, absence of vertical gridlines, `tabular-nums` Jalali dates and version badges, download execution, permission-gated row actions, and server-backed Next/Previous pagination.

**Acceptance Scenarios**:

1. **Given** authorized documents are returned by the server, **When** the main table («جدول اسناد مجاز») renders, **Then** it displays a sticky `#12161E` header with zero vertical borders, rows separated exclusively by `1px` `#232A36` horizontal dividers with `52px` standard row height and subtle dark hover highlighting, ordered from right to left as: (1) archival document icon + document identifier (`document_number` and optional truncated `description`), (2) soft semantic classification badge (`#22C55E`/`#38BDF8`/`#F59E0B`/`#EF4444` on `12%` translucent tint) and locked read-only ancestor `system_tags` chips, (3) Jalali document date (`document_date_jalali` in Persian digits with `tabular-nums`), (4) available `v0.1.0` metadata (`document_source` and current version badge `v۱`, `v۲`, … in `tabular-nums`), and (5) quick action controls on the left.
2. **Given** a document row with `effective_permission = READ`, **When** the user inspects the quick actions column, **Then** read-authorized actions (SHA-256 verified download and detail/version history inspection) are available while write-restricted actions (uploading a new version or editing metadata) are hidden; **When** a row has `WRITE` or `ADMIN` permission, **Then** version upload is available and metadata edit is available strictly when the user is Super Admin or the original uploader with write permission.
3. **Given** `v0.1.0` has no document deletion endpoint, **When** any user (including Super Admin) views the documents table, **Then** no broken or non-functional delete action is invoked against a nonexistent endpoint (controlled disposal remains deferred to a future backend lifecycle slice).
4. **Given** total matching documents exceed a single page, **When** the user clicks «صفحه بعد» or «صفحه قبل» in the dark pagination footer, **Then** the table requests the target page from the server while preserving active filters and displaying Persian `tabular-nums` page and total counts.

---

### User Story 4 - Four Operational UI States & Responsive Mobile Drawer Experience (Priority: P2)

Across slow networks, empty folders or zero-match searches, backend/network failures, and narrow mobile screens, the Vault Workspace remains visually coherent in dark mode—presenting smooth skeleton shimmer placeholders while loading, clear Persian empty guidance, recoverable Persian error states with an explicit Retry action, and an off-canvas mobile navigation drawer with zero horizontal page overflow.

**Why this priority**: Production enterprise usability requires deterministic feedback for every data lifecycle state and clean operation across desktop, tablet, and mobile viewports.

**Independent Test**: Simulate loading latency, empty result sets, server/network fetch errors (followed by clicking «تلاش مجدد»), and mobile viewports (`360px` width); verify Skeleton Shimmer rendering, Persian Empty copy, Error recovery, mobile right-side drawer open/close, and zero page-level horizontal scroll.

**Acceptance Scenarios**:

1. **Given** folders or documents are being fetched from the server, **When** data is in flight, **Then** the table area renders dark animated `Skeleton Shimmer` rows styled on `#151A23`/`#1B212C` surfaces matching the table's column rhythm rather than blank space or layout jumps.
2. **Given** a fetch succeeds with zero documents, **When** no records match, **Then** the table renders a centered dark Persian empty state clearly indicating whether no authorized documents exist in the current scope or no documents match active filters (providing a quick «پاک‌سازی فیلترها» reset action when filters are active).
3. **Given** a folder or document request fails due to server or network error, **When** the request rejects, **Then** the workspace clears loading skeletons and displays an accessible dark Persian error panel (`role="alert"`) with a «تلاش مجدد» (Retry) button that re-executes the failed request cleanly.
4. **Given** an authenticated user accesses the application on a mobile viewport (`360px`–`768px`), **When** the page renders, **Then** the persistent right sidebar collapses into an off-canvas right-side slide-over drawer toggled from a menu button in the `60px` top bar (closable via backdrop, close button, `Escape` key, or selecting a navigation item), the toolbar stacks cleanly without clipping, and the document body exhibits zero horizontal page overflow (with wide tables scrolling only within their dedicated table scroll container).

---

### User Story 5 - Clean Boundary to Slices 3–5 & Zero Regression on Existing Tests (Priority: P1)

While Slice 2 redesigns the App Shell and Vault Workspace, all existing `v0.1.0` capabilities that will receive their own visual redesigns in Slices 3, 4, and 5 (version history inspection, document upload, new-version upload with `409 VERSION_CONFLICT` recovery, metadata editing, Group Admin panel, and Super Admin panel) remain cleanly reachable and operational, and existing automated verification suites continue to pass.

**Why this priority**: Constitution Principles V and VI mandate strict slice boundaries and regression protection for every previously accepted capability.

**Independent Test**: Execute the full automated test suite covering Persian/Jalali utilities, Login Page authentication & dual-storage sign-out, multi-tag `AND` search, Jalali leap-year validation, pagination, `409 VERSION_CONFLICT` handling, and Regular User / Group Admin / Super Admin role navigation, confirming zero broken workflows.

**Acceptance Scenarios**:

1. **Given** an authenticated user in Slice 2 triggers «+ بارگذاری سند» (targeting the active writable folder or selecting among authorized writable folders when triggered from the vault root), version history inspection, «نسخه جدید», or «ویرایش فراداده», **When** the trigger is activated, **Then** the corresponding existing `v0.1.0` workflow executes end-to-end without error (including `expected_version` and `409 VERSION_CONFLICT` recovery) pending dedicated visual redesign in Slices 3 and 4.
2. **Given** a Group Admin or Super Admin activates «پنل مدیر گروه» or «پنل مدیر ارشد» in the redesigned dark right sidebar, **When** the view switches, **Then** the corresponding role-authorized administration panel loads inside a lightweight dark-surface wrapper container within the authenticated shell's main area (softening visual transition without altering internal Slice 5 layouts) and allows returning to «مخزن اسناد» via the sidebar without losing session state.

### Edge Cases

- **Session Expiration (`401`) Inside Authenticated Workspace**: If any workspace request returns `401 Unauthorized` due to an expired or revoked session token, the application MUST clear stored credentials from both storage tiers (consistent with Slice 1) or present clear Persian authentication failure feedback without exposing raw token values.
- **Inherited Write Permission & Root-Level Upload Target**: Because `v0.1.0` folder `WRITE`/`ADMIN` permissions inherit downward to every descendant subfolder and uploads require a valid target `folder_id` (`POST /api/v1/folders/{folder_id}/documents`), users with write access MUST see «+ بارگذاری سند» enabled both inside any writable folder/subfolder (targeting that active folder directly) and at the vault root when at least one accessible writable folder exists (selecting a writable destination folder inside the upload dialog before submission); strictly read-only users MUST NOT see the upload CTA and MUST never be able to dispatch a folderless upload request.
- **Long Persian Titles, Document Numbers & Ancestor Tag Lists**: Very long document numbers, descriptions, folder names, or deep ancestor `system_tags` arrays MUST truncate cleanly with accessible full text/tooltips and MUST NOT break the `52px` table rhythm or cause viewport-level horizontal overflow.
- **Keyboard Accessibility & Focus Discipline**: Pressing `Ctrl+K` (or `Cmd+K`) while already typing inside another input or modal MUST behave predictably without trapping focus; all interactive elements MUST exhibit a visible `#F26513` keyboard focus ring (`focus-visible`) on dark surfaces.
- **Dual-Role User (Super Admin + Group Admin)**: If a verified identity has both `is_super_admin = true` and a non-empty `administered_group_ids` list, both RBAC administration entries MUST render cleanly under the sidebar divider without duplicating the divider or mislabeling the user's primary role badge («مدیر ارشد»).
- **Rapid Filter / Tab Switching**: Switching `Segmented Pill` tabs or submitting consecutive searches while an earlier request is still in flight MUST NOT leave stale results from an older response overwriting newer filter selections.
- **Zero External Network Dependencies**: All typography (`Vazirmatn`), icons, and the 3D brand emblem MUST remain 100% self-hosted/offline with zero calls to external CDNs or third-party services.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001 (Strict Slice 2 Boundary & Zero Backend/Infrastructure Changes)**: Slice 2 MUST modify exclusively the frontend authenticated App Shell and Vault Workspace presentation and state wiring. Zero modifications are permitted to `v0.1.0` backend endpoints, database schema, container definitions, `specs/001-core-archival-vault/`, or Slice 1 specifications and Login Page authentication behavior.
- **FR-002 (Locked Vault Dark Design System Tokens)**: The authenticated App Shell and Vault Workspace MUST implement the following locked eye-strain-free dark palette and contrast rules:
  - Main workspace canvas background: `#090B0F`
  - Primary structural surfaces (right sidebar, `60px` top bar, cards, panels): `#0E1116`
  - Sticky table header surface: `#12161E`
  - Elevated surfaces, segmented pill track, and inputs: `#151A23` and `#1B212C`
  - Hairline borders and horizontal dividers: `#232A36` (`1px`)
  - Text hierarchy meeting minimum `WCAG AA` contrast: primary `#F1F5F9`, secondary `#94A3B8`, muted `#64748B`
  - Signature orange accent `#F26513` (hover `#EA580C`, translucent fill `10%`–`12%`) restricted **exclusively** to: (a) at most one primary action button per view («+ بارگذاری سند»), (b) the active navigation item's `3px` right-edge vertical bar and `10%` background fill, and (c) keyboard focus rings
  - Semantic status and informational classification colors: green `#22C55E`, amber `#F59E0B`, red `#EF4444`, and blue `#38BDF8`, each paired with a soft `12%` translucent background tint
- **FR-003 (100% Persian RTL, Offline Typography & Tabular Numerals)**: Every visible label, tooltip, badge, empty state, error message, and accessible name inside the App Shell and Vault Workspace MUST be in Persian (`fa`) with native `RTL` directionality using the self-hosted offline `Vazirmatn` font family. All Jalali dates, document codes/numbers, version numbers, pagination counters, and numeric metadata MUST apply `tabular-nums`.
- **FR-004 (Collapsible Right-Side Navigation Sidebar)**: The authenticated App Shell MUST render a right-anchored sidebar (`256px` width when expanded, collapsible to `72px` icon rail on desktop) containing:
  - Top brand header displaying the existing independent 3D brand logo slot and Persian title («سامانه آرشیو اسناد»)
  - Primary navigation section with «مخزن اسناد», highlighting the active item with a `3px` vertical `#F26513` indicator bar flush to the right edge and a `10%` orange translucent background
  - A subtle `1px` `#232A36` horizontal divider introducing the RBAC Administration section ONLY when the verified `v0.1.0` identity holds Group Admin (`administered_group_ids.length > 0`) and/or Super Admin (`is_super_admin === true`) privileges, showing strictly the authorized entries («پنل مدیر گروه» and/or «پنل مدیر ارشد»)
  - An accessible collapse/expand toggle button with Persian accessible label
- **FR-005 (Minimal `60px` Top Header Bar)**: The authenticated App Shell MUST render a `60px`-height top `<header>` bar (`#0E1116`, `1px` `#232A36` bottom divider) organized right-to-left as:
  - **Right**: Mobile drawer menu trigger (on viewports below desktop breakpoint) + current location breadcrumb (showing the active workspace title and, inside the vault, clickable folder path from «ریشه پوشه‌های مجاز»)
  - **Center**: Unified search bar with an inline `Ctrl+K` shortcut hint that focuses on keyboard shortcut `Ctrl+K` / `Cmd+K` and dispatches authorized document search queries
  - **Left**: Authenticated user's display name, soft Persian role badge («مدیر ارشد» / «مدیر گروه» / «کاربر مجاز»), and «خروج» sign-out button wired to Slice 1's dual-storage token clearing (`sessionStorage` + `localStorage` + RAM fallback)
- **FR-006 (Workspace Toolbar, Classification Segmented Pills, `Ctrl+K` Search & Advanced Filters)**: The Vault Workspace MUST include a dark toolbar featuring:
  - `Segmented Pill` tabs on a `#151A23` container track with `#1B212C` active pill surface mapped directly to server-backed `classification_level` filtering: «همه اسناد» (`""`), «عادی» (`PUBLIC`), «داخلی» (`INTERNAL`), «محرمانه» (`CONFIDENTIAL`), and «خیلی محرمانه» (`RESTRICTED`).
  - Top-bar `Ctrl+K` unified search mapped to `document_number` by default (with an optional quick target-field switcher across `document_number`, `document_source`, `description`, and `tags` without backend changes).
  - A dark-styled, directly accessible `v0.1.0` advanced filter bar preserving authorized folder browsing (`GET /api/v1/folders` + «شامل زیرپوشه‌های پوشه انتخاب‌شده»), multi-tag logical `AND` input («افزودن برچسب سیستمی (AND)» + «افزودن») with Persian/Arabic normalization, document metadata inputs, Jalali date-range inputs («از تاریخ سند (شمسی)» / «تا تاریخ سند (شمسی)») with strict leap-year and inverted-range validation, and «جست‌وجو» / «پاک‌سازی فیلترها» actions so all existing automated search tests continue passing unmodified.
- **FR-007 (Primary Orange CTA & Inherited Folder-Scoped Upload Behavior)**: The workspace toolbar MUST enforce the single-accent-CTA rule for «+ بارگذاری سند» (`#F26513`, hover `#EA580C`) aligned strictly with `v0.1.0` inherited folder write permissions (`WRITE` or `ADMIN` inherited across all descendant subfolders):
  - **Inside any folder or descendant subfolder with `effective_permission` of `WRITE` or `ADMIN`**: «+ بارگذاری سند» MUST be rendered active and enabled, opening the upload workflow immediately targeting the active folder.
  - **At the vault root (`activeFolder === null`) when the user has at least one authorized `WRITE` or `ADMIN` folder**: «+ بارگذاری سند» MUST also be rendered active and enabled, opening the upload workflow with a required writable destination folder selector populated from the user's authorized `WRITE`/`ADMIN` folders so every submission carries a valid `folder_id` for `POST /api/v1/folders/{folder_id}/documents` with zero backend changes.
  - **Strictly read-only user (no writable active folder and zero accessible `WRITE`/`ADMIN` folders)**: «+ بارگذاری سند» MUST remain hidden.
- **FR-008 (Main Documents Data Table & Honest `v0.1.0` Field Mapping)**: The main documents table («جدول اسناد مجاز») MUST render inside a dark surface container (`#0E1116`, `1px` `#232A36` border) with:
  - Sticky header row on `#12161E` background
  - Zero vertical column border lines; rows separated exclusively by `1px` `#232A36` horizontal dividers with `52px` standard row height and subtle dark hover highlighting
  - Right-to-left column sequence mapped strictly to real `v0.1.0` `DocumentResponse` attributes (zero fabricated fields and zero N+1 version requests):
    1. Archival document icon + primary document identifier (`document_number`, with optional muted `description` subtitle)
    2. Informational classification soft badge (`PUBLIC` green, `INTERNAL` blue, `CONFIDENTIAL` amber, `RESTRICTED` red at `12%` background tint) + locked read-only ancestor `system_tags` chips (clickable to add to `AND` filter)
    3. Jalali document date (`document_date_jalali` in Persian digits with `tabular-nums`)
    4. Real available `v0.1.0` metadata (`document_source` and current version indicator `v۱`, `v۲`, … in `tabular-nums`; noting that exact file byte size and original filename reside on version records retrieved in the detail/version drawer)
    5. Left-aligned quick actions column governed strictly by `effective_permission` and `uploaded_by` (`دانلود` with SHA-256 verification, version/detail inspection, conditional `نسخه جدید` for `WRITE`/`ADMIN`, and conditional `ویرایش فراداده` for Super Admin or original uploader with `WRITE`; no broken delete button since `v0.1.0` has no document delete API — any destructive red-hover delete slot remains strictly reserved for a future backend disposal slice)
  - Dark server-backed pagination footer displaying Persian `tabular-nums` total count, current page/total pages, and «صفحه قبل» / «صفحه بعد» controls
- **FR-009 (Four Mandatory Workspace UI States)**: The Vault Workspace MUST explicitly implement and distinguish all four operational states in dark mode:
  - **Normal**: Active folder explorer and populated documents data table with pagination
  - **Loading (`Skeleton Shimmer`)**: Animated dark shimmer placeholders (`#151A23`/`#1B212C`) mirroring table rows while requests are in flight
  - **Empty**: Clear Persian empty-state view inside `#0E1116` distinguishing no authorized records vs. zero search/filter matches (with «پاک‌سازی فیلترها» when filters are applied)
  - **Error**: Accessible dark Persian error view (`role="alert"`) paired with an explicit «تلاش مجدد» button that retries the failed fetch without resetting unrelated user inputs
- **FR-010 (Responsive Mobile & Tablet Layout)**: On viewports narrower than the desktop sidebar breakpoint (`< 1024px`, down to `320px`), the right sidebar MUST transform into an off-canvas right-side slide-over drawer triggered from the `60px` top bar, with backdrop click and `Escape` dismissal; toolbar controls MUST wrap cleanly; and the viewport MUST produce zero page-level horizontal overflow.
- **FR-011 (Deferred Slices 3–5 Live Bridge with Lightweight Dark Wrapper & Non-Regression)**: Slice 2 MUST keep all deferred `v0.1.0` workflows fully mounted, reachable, and interactive so zero existing capabilities or automated tests break prior to Slices 3–5:
  - Row quick actions and toolbar upload CTA MUST wire cleanly into the existing `v0.1.0` version history drawer (deferred to Slice 3) and upload/new-version/metadata modals (deferred to Slice 4, with optional destination folder selection when upload is initiated from the vault root).
  - Sidebar RBAC navigation items («پنل مدیر گروه» and «پنل مدیر ارشد») MUST render the existing `v0.1.0` Group Admin and Super Admin views inside a lightweight dark-surface wrapper container (`#0E1116` border `#232A36` framing inside the `#090B0F` shell) to soften visual contrast while deferring full internal redesign of those views strictly to Slice 5.
- **FR-012 (Security, Privacy & Server-Side RBAC Enforcement)**: Consistent with Constitution Principle IV, hiding or disabling UI controls based on `MeResponse` or `effective_permission` is strictly a UX reflection; all authorization checks, single-group isolation, SHA-256 download verification, and immutable audit logging remain enforced server-side by `v0.1.0`. No secrets, tokens, or sensitive payloads may ever be logged or exposed in UI error banners.

### Key Entities

- **App Shell State**: Captures the active top-level view (`vault`, `group_admin`, `super_admin`), desktop sidebar collapsed/expanded mode (`256px` vs. `72px`), mobile right-side navigation drawer open/closed state, and unified `Ctrl+K` search focus/query state.
- **Authenticated User Context**: Server-verified `v0.1.0` identity payload (`display_name`, `is_super_admin`, `groups`, `administered_group_ids`) governing top-bar identity badge, RBAC sidebar visibility, and sign-out lifecycle.
- **Vault Workspace Filter & Folder State**: Captures the active folder breadcrumb trail, subfolder listing, active `Segmented Pill` selection, `include_subfolders` flag, normalized multi-tag `AND` filter list, metadata filters (`document_number`, `document_source`, `classification_level`, `description`), validated Jalali date range (`dateFrom`, `dateTo`), and current pagination page.
- **Archival Document Table Row**: Presentation projection of a `v0.1.0` `DocumentResponse` containing `document_number`, `description`, `classification_level`, locked `system_tags`, `document_date_jalali`, `document_source`, `current_version_number`, `uploaded_by`, and `effective_permission` driving row badges and permission-gated quick actions.
- **Workspace Async View State**: Tracks independent Normal, Loading (`Skeleton Shimmer`), Empty, and Error (with retry callback) states for folder and document listings.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% of locked Vault Dark design tokens (`#090B0F` canvas, `#0E1116` chrome/cards, `#12161E` sticky table header, `#151A23`/`#1B212C` elevated/input surfaces, `1px` `#232A36` dividers, `#F1F5F9`/`#94A3B8`/`#64748B` WCAG AA text hierarchy, restricted `#F26513`/`#EA580C` orange accent usage, and `12%`-tinted semantic badges) are verified present across the App Shell and Vault Workspace.
- **SC-002**: 100% of user-facing copy in the App Shell and Vault Workspace renders in Persian (`fa`) RTL using offline `Vazirmatn` with `tabular-nums` applied to every Jalali date, document code, version number, and numeric counter, with 0 external font/icon network requests.
- **SC-003**: Role-based sidebar rendering achieves 100% accuracy across Regular User (0 admin links), Group Admin (Group Admin entry only), and Super Admin (Super Admin entry, plus Group Admin only if administering a group), while desktop sidebar collapse (`256px` ↔ `72px`) and mobile off-canvas drawer operate cleanly with 0 page-level horizontal overflow from `360px` to `1440px+`.
- **SC-004**: 100% of the four mandatory UI states (Normal, Loading `Skeleton Shimmer`, Persian Empty with filter reset, and Persian Error with functional «تلاش مجدد» Retry) plus `Ctrl+K` keyboard search focus and dual-storage Sign-Out are verified by automated tests.
- **SC-005**: 100% of existing `v0.1.0` core archival workflows (multi-tag `AND` Persian/Arabic search, Jalali leap-year validation, pagination, SHA-256 download trigger, `409 VERSION_CONFLICT` new-version recovery, and role navigation to Group Admin and Super Admin views) remain fully functional with 0 modifications to `v0.1.0` backend endpoints, database tables, or container configurations.
- **SC-006**: At most 1 primary orange (`#F26513`) CTA button appears simultaneously in the Vault Workspace view, and 0 broken or unsupported actions (such as non-existent document delete endpoints or fabricated file-size values) are presented to users.

## Assumptions

- **Incremental Slice Delivery**: Feature `002-vault-ui-redesign` continues strictly page-by-page; Slice 2 delivers the App Shell and Vault Workspace, while dedicated dark redesigns for the Document Detail Slide-Over Drawer (Slice 3), Upload/Version/Metadata Modals (Slice 4), and RBAC Administration Pages (Slice 5) follow in subsequent approved SDD cycles.
- **Slice 1 Regression Alignment**: Slice 1's test suite included one explicit assertion confirming that the pre-Slice-2 authenticated wrapper retained its temporary `v0.1.0` light background class (`bg-slate-50`); once Slice 2 transitions the authenticated App Shell to `#090B0F`, that single Slice 1 transitional assertion will be updated to verify the new dark App Shell canvas while all `v0.1.0` functional and Jalali tests remain untouched.
- **Offline Assets Continuity**: Slice 2 reuses the self-hosted `Vazirmatn` font package, offline inline SVG icon pattern, dual-tier token storage module, and transparent 3D brand logo slot established in Slice 1.
- **Clean Domain Naming**: All specification documents, UI labels, and identifiers avoid any references to third-party products, tools, or external systems.
- **Zero-Delete Archival Reality in `v0.1.0`**: Because `v0.1.0` intentionally enforces immutable archival records without a document deletion API (controlled disposal is planned for a later backend lifecycle slice), Slice 2 does not expose a functional delete action in the documents table; visual styling conventions for destructive red-hover actions (`#EF4444`) are documented for future lifecycle or admin revocation slices.

## Clarifications

### Session 2026-12-06

- **Q1 (Segmented Pill Tabs, `Ctrl+K` Search & Advanced Filters Mapping — `FR-006`)**: Selected **Option A** — Map `Segmented Pill` tabs directly to server-backed `classification_level` («همه اسناد», «عادی», «داخلی», «محرمانه», «خیلی محرمانه»), map top-bar `Ctrl+K` unified search to `document_number` (with optional target-field selection without backend changes), and keep the dark-styled `v0.1.0` advanced filter bar (multi-tag `AND`, Jalali date range, folder scope) visibly accessible so existing tests pass unmodified.
- **Q2 («+ بارگذاری سند» CTA Under Inherited Write Permissions — `FR-007`)**: Selected **Custom Rule** — Write permission on a folder inherits to all of its subfolders; therefore, whenever the user has `WRITE`/`ADMIN` effective permission on the active folder (including any descendant subfolder inheriting write access) OR has at least one accessible writable folder at the vault root, «+ بارگذاری سند» MUST be displayed **active and enabled** (targeting the active folder immediately when inside a writable folder/subfolder, or presenting a writable destination folder selector in the upload dialog when initiated from the vault root); strictly read-only users do not see the upload button.
- **Q3 (Slice 3–5 Integration Bridge — `FR-011`)**: Selected **Option B** — Keep all existing `v0.1.0` modals, version history drawer, and Group Admin / Super Admin views fully wired and interactive (zero regressions on existing tests) AND enclose the legacy RBAC administration views in a lightweight dark-surface wrapper container within the new App Shell to reduce visual contrast shock until their full internal redesign in Slice 5.
