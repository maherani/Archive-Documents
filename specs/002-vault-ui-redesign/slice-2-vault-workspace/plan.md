# Implementation Plan: Archival Vault UI Redesign — Slice 2: App Shell & Vault Workspace

**Branch**: `002-vault-ui-redesign` | **Date**: 2026-12-06 | **Spec**: [spec.md](spec.md)

**Input**: Clarified feature specification from `specs/002-vault-ui-redesign/slice-2-vault-workspace/spec.md` (`Q1 = Option A`, `Q2 = Custom Inherited Write Permission Rule`, `Q3 = Option B`) and the formally approved Design Lock frames for Slice 2 (App Shell & Vault Workspace).

---

## Summary

Slice 2 of `002-vault-ui-redesign` transitions the authenticated application chrome and primary Vault Workspace inside the existing `v0.1.0` React + TypeScript + Tailwind CSS frontend from the temporary `v0.1.0` light shell to the locked, eye-strain-free dark **App Shell & Vault Workspace** (`#090B0F` workspace canvas, `#0E1116` structural chrome/cards, `#12161E` sticky table header & pagination bar, `#151A23`/`#1B212C` elevated/input/active-pill surfaces, crisp `1px` `#232A36` horizontal dividers, `#F1F5F9`/`#94A3B8`/`#64748B` WCAG AA text hierarchy, restricted `#F26513`/`#EA580C` orange accent, and `12%`-tinted semantic classification/status colors).

All changes remain strictly confined to `frontend/src/` and `frontend/tailwind.config.ts` with **zero** modifications to `backend/`, `deploy/`, database schema, OpenAPI contracts, `specs/001-core-archival-vault/`, or closed Slice 1 specifications and Login Page authentication behavior:
- **Additive Token Layer (`17` Slice 1 + `19` Slice 2 = `36` `Vault Dark Tokens`)**: Appends 19 workspace-scoped `--vault-*` custom properties to `frontend/src/index.css` and `frontend/tailwind.config.ts` without modifying any of the 17 existing Slice 1 tokens, keeping `LoginPage.tsx` visually untouched while enforcing offline `@fontsource/vazirmatn` and `tabular-nums` across every Jalali date, document number, version badge, pagination counter, and file byte size.
- **Authenticated Dark App Shell**: Introduces a collapsible right-side navigation sidebar (`256px` expanded ↔ `72px` icon rail) reusing `BrandLogoSlot`, an authorized folder tree, an RBAC-gated administration section («پنل مدیر گروه» / «پنل مدیر ارشد») behind a conditional `1px` divider, an off-canvas mobile right-side slide-over drawer (`< 1024px`), and a minimal `60px` top `<header>` bar housing clickable folder breadcrumbs (right), a `Ctrl+K` / `Cmd+K` unified search bar with quick target-field switcher (center), and user display name, Persian role badge, and dual-storage Sign-Out button (left).
- **Redesigned Vault Workspace & Documents Data Table**: Delivers the dark workspace toolbar with server-backed `classification_level` `Segmented Pill` tabs, strict single-CTA enforcement for «+ بارگذاری سند» governed by the `FR-007` inherited folder write-permission rule, the dark `v0.1.0` advanced filter bar (multi-tag `AND`, Jalali date range with strict leap-year validation, metadata fields, folder scope & subfolder inclusion), a borderless-column sticky-header `52px`-row documents data table (`VaultDocumentsTable`) with responsive mobile cards (`< 768px`), and all four explicit dark operational states (Normal, Skeleton Shimmer Loading, Persian Empty with filter reset, and Persian Error with Retry).
- **Zero-Regression Bridge to Slices 3–5 (`FR-011`)**: Keeps `VersionHistoryDrawer` (Slice 3) and `UploadDocumentModal` / `NewVersionModal` / `MetadataEditModal` (Slice 4, adding only optional root-level writable folder selection to `UploadDocumentModal` per `FR-007`) cleanly wired, and wraps `GroupAdminPage` and `SuperAdminPage` (Slice 5) inside a lightweight dark-surface framing container (`LegacyAdminShellWrapper`) without altering their internal `v0.1.0` forms, tables, or automated test contracts.

---

## Official Design Lock Reference & Extracted Tokens

The following formally approved and locked design frames serve as the single authoritative visual reference for Slice 2 implementation:

| View / Artifact | Dimensions | Node ID | Official Design Lock Reference |
| --- | --- | --- | --- |
| Slice 2 Design Lock Page | Canvas Page | `22:41` | https://www.figma.com/design/r13cy7ANPhHrrihbM710o6/Untitled?node-id=22-41 |
| Desktop — Main Vault Workspace | `1440 × 900` | `25:27` | https://www.figma.com/design/r13cy7ANPhHrrihbM710o6/Untitled?node-id=25-27 |
| Mobile — Vault Workspace | `390 × 844` | `26:27` | https://www.figma.com/design/r13cy7ANPhHrrihbM710o6/Untitled?node-id=26-27 |
| UI States & Variants Showcase | Multi-Specimen | `27:32` | https://www.figma.com/design/r13cy7ANPhHrrihbM710o6/Untitled?node-id=27-32 |
| Swappable 3D Logo Component (Reused from Slice 1) | `36 × 36` (Sidebar) / `30 × 30` (Mobile Top Bar) | `13:21` | https://www.figma.com/design/r13cy7ANPhHrrihbM710o6/Untitled?node-id=13-21 |

### Complete `Vault Dark Tokens` Registry (`36` Variables Total)

#### A. Preserved Slice 1 Login Tokens (`17` Variables — Unmodified)

All 17 existing Slice 1 tokens (`--vault-bg-canvas` `#07090C`, `--vault-surface-card` `#0E1116`, `--vault-surface-input` `#1B212C`, `--vault-border-card` `rgba(255,255,255,0.11)` / `#202734`, `--vault-border-input` `#2B3445`, `--vault-border-checkbox` `#3E4A5E`, `--vault-accent-orange-start` `#F26513`, `--vault-accent-orange-end` `#EA580C`, `--vault-text-primary` `#F3F6FA`, `--vault-text-secondary` `#CBD5E1`, `--vault-text-muted` `#7D8B9F`, `--vault-error-bg` `#241216`, `--vault-error-border` `#7F1D1D`, `--vault-error-text` `#FCA5A5`, `--vault-radius-card` `24px`, `--vault-radius-input` `12px`, `--vault-radius-button` `12px`) remain **100% untouched** in `frontend/src/index.css` so `LoginPage.tsx` suffers zero visual regression.

#### B. Newly Extracted Slice 2 Workspace Tokens (`19` Variables — Additive)

| Design Variable | Locked Value | CSS Custom Property (`--vault-*`) | Tailwind Token (`vault.*`) | Usage |
| --- | --- | --- | --- | --- |
| `bg/workspace-canvas` | `#090B0F` | `--vault-workspace-canvas` | `vault-workspace-canvas` | Main authenticated workspace background canvas |
| `surface/primary` | `#0E1116` | `--vault-surface-primary` | `vault-surface-primary` | Right sidebar, `60px` top bar, table card, filter bar, mobile cards, Slice 5 wrapper |
| `surface/table-header` | `#12161E` | `--vault-surface-table-header` | `vault-table-header` | Sticky documents table header (`40px`) and pagination footer (`50px`) |
| `surface/elevated` | `#151A23` | `--vault-surface-elevated` | `vault-surface-elevated` | Search bar, segmented pill track, inputs, icon badges, table row hover, skeleton base |
| `surface/active-pill` | `#1B212C` | `--vault-surface-active-pill` | `vault-surface-active-pill` | Active segmented tab, active folder item, search field switcher, secondary buttons, tooltips |
| `border/divider` | `#232A36` | `--vault-border-divider` | `vault-border-divider` | `1px` sidebar/top-bar borders, horizontal table row dividers, input/card hairlines |
| `text/workspace-primary` | `#F1F5F9` | `--vault-workspace-text-primary` | `vault-workspace-text-primary` | Document numbers, headings, active tabs/nav, user display name (`WCAG AA+`) |
| `text/workspace-secondary` | `#94A3B8` | `--vault-workspace-text-secondary` | `vault-workspace-text-secondary` | Metadata values, Jalali dates, inactive nav/tabs, locked tag chips, pagination text |
| `text/workspace-muted` | `#64748B` | `--vault-workspace-text-muted` | `vault-workspace-text-muted` | Table headers, placeholders, section labels, descriptions, `Ctrl+K` hint, disabled controls |
| `accent/orange-tint-10` | `rgba(242, 101, 19, 0.10)` | `--vault-accent-orange-tint-10` | `vault-orange-tint-10` | Active sidebar navigation row fill (paired with `3px` right-edge `#F26513` bar) |
| `accent/orange-tint-12` | `rgba(242, 101, 19, 0.12)` | `--vault-accent-orange-tint-12` | `vault-orange-tint-12` | Active nav count pill & active checkbox tint |
| `semantic/success` | `#22C55E` | `--vault-semantic-success` | `vault-semantic-success` | `PUBLIC` («عادی») badge, `WRITE` folder permission micro-label, SHA-256 download hover, success alerts |
| `semantic/success-tint` | `rgba(34, 197, 94, 0.12)` | `--vault-semantic-success-tint` | `vault-semantic-success-tint` | `12%` translucent green badge/hover tint |
| `semantic/warning` | `#F59E0B` | `--vault-semantic-warning` | `vault-semantic-warning` | `CONFIDENTIAL` («محرمانه») badge, metadata-edit icon hover, conflict highlights |
| `semantic/warning-tint` | `rgba(245, 158, 11, 0.12)` | `--vault-semantic-warning-tint` | `vault-semantic-warning-tint` | `12%` translucent amber badge/hover tint |
| `semantic/danger` | `#EF4444` | `--vault-semantic-danger` | `vault-semantic-danger` | `RESTRICTED` («خیلی محرمانه») badge, error state icon/border, future destructive action token |
| `semantic/danger-tint` | `rgba(239, 68, 68, 0.12)` | `--vault-semantic-danger-tint` | `vault-semantic-danger-tint` | `12%` translucent red badge/error box tint |
| `semantic/info` | `#38BDF8` | `--vault-semantic-info` | `vault-semantic-info` | `INTERNAL` («داخلی») badge, RBAC role badge text («مدیر گروه» / «مدیر ارشد») |
| `semantic/info-tint` | `rgba(56, 189, 248, 0.12)` | `--vault-semantic-info-tint` | `vault-semantic-info-tint` | `12%` translucent sky-blue badge tint |

### Extracted Layout, Geometry & Typography Measurements

| Region / Component | Locked Node(s) | Exact Dimensions, Spacing & Radii | Typography (`Vazirmatn` Offline) & Numerals |
| --- | --- | --- | --- |
| Right Sidebar (Expanded) | `25:628` | `w-[256px]`, `bg-[#0E1116]`, `border-l border-[#232A36]`, `pt-[14px] pb-[16px] px-[12px]`, `gap-[16px]`; Brand logo `36×36`; Collapse toggle `30×30` `rounded-[8px]`; Nav item `h-[40px]` `rounded-[9px]` with `3px × 24px` (`rounded-[2px]`) right-edge `#F26513` bar; Folder item `h-[33px]`–`35px` `rounded-[8px]` (`pr-[8px]` root, `pr-[22px]` level 1, `pr-[36px]` level 2) | Brand title `Bold 13px`, subtitle `Regular 10px`; Section labels `SemiBold 10px`; Nav active `SemiBold 13px`, inactive `Medium 13px`; Count badge `SemiBold 10px` `tabular-nums`; Folder label `12px`, permission micro-tag `Medium 9px` |
| Right Sidebar (Collapsed Rail) | `27:144` | `w-[72px]`, `py-[12px]`, `gap-[12px]`; Logo `36×36`; Active rail item `48×40` `rounded-[9px]` (`10%` orange fill + `3px × 24px` orange bar); Inactive rail icons `44×36` `rounded-[9px]`; Divider `w-[40px] h-px`; Expand toggle `32×32` `rounded-[8px]`; Tooltip `#1B212C` `rounded-[8px]` `px-[10px] py-[6px]` `shadow-[0_6px_14px_rgba(0,0,0,0.45)]` | Tooltip `SemiBold 11px` `#F1F5F9` `tabular-nums` |
| Top Header Bar (`60px`) | `25:29`, `26:28` | `h-[60px]`, `#0E1116`, `border-b border-[#232A36]`, `px-[24px]` (desktop) / `px-[14px]` (mobile); Search bar `max-w-[448px] h-[38px] rounded-[10px] pl-[8px] pr-[12px]`; Field switcher `rounded-[6px] px-[8px] py-[3px]`; `Ctrl+K` badge `rounded-[6px] px-[7px] py-[2px]`; Role badge `rounded-full px-[10px] py-[4px]`; Sign-out button `rounded-[8px] px-[10px] py-[6px]` (`34×34` icon button on mobile) | Breadcrumb `13px` (`SemiBold` leaf, `Regular` ancestors); Search input `Regular 12px`; Switcher `Medium 11px`; `Ctrl+K` `Medium 10px`; User name `SemiBold 12px`, group `Regular 10px`; Role badge `SemiBold 11px` (`10px` mobile); Sign-out `Medium 12px` |
| Workspace Toolbar | `25:64`, `27:210` | `px-[24px] pt-[18px]`; Segmented Pill track `#151A23` `border-[#232A36]` `rounded-[10px]` `p-[4px]` `gap-[4px]`; Pills `rounded-[7px] px-[12px] py-[6px]` (`6×6` semantic dot); Primary CTA `#F26513` (hover `#EA580C`) `h-[38px] px-[16px] rounded-[10px]` `shadow-[0_6px_16px_-2px_rgba(242,101,19,0.3)]`; Read-only indicator `rounded-[9px] px-[12px] py-[7px]` `#151A23` | Active tab `SemiBold 12px` `#F1F5F9`; Inactive tab `Medium 12px` `#94A3B8`; Primary CTA `SemiBold 13px` `#FFFFFF` (`12px` mobile); Read-only pill `Medium 11px` `#64748B` |
| Advanced Filter Bar | `25:84` | `#0E1116`, `border-[#232A36]`, `rounded-[12px]`, `px-[12px] py-[9px]`; Inputs & toggles `#151A23`, `rounded-[8px]`, `h-[35px]`; Active tag chips `#1B212C`, `rounded-[6px]`, `px-[8px] py-[2px]`; Search submit button `#1B212C`, `rounded-[8px]`, `px-[14px] py-[7px]` | Labels/placeholders `11px`–`12px`; Jalali date inputs `Medium 12px` `tabular-nums`; Active tag chips `Medium 11px`; Submit `SemiBold 12px` |
| Documents Data Table | `25:116`–`25:621` | Card `#0E1116`, `1px` `#232A36`, `rounded-[12px]`; Sticky header `h-[40px]` `#12161E` `px-[18px]`; Rows `h-[52px]` (`min-h-[52px]`) `px-[18px]` `border-b border-[#232A36]` hover `#151A23`; Zero vertical borders; Doc icon box `32×32` `rounded-[8px]`; Classification pill `rounded-full px-[9px] py-[3px]`; Locked tag chip `rounded-[6px] px-[7px] py-[3px]` (`10×10` lock icon); Version pill `rounded-[6px] px-[7px] py-[2px]`; Quick action buttons `28×28` `rounded-[7px]` (`14×14` icon); Footer `h-[50px]` `#12161E` `px-[18px]` | Header `SemiBold 11px` `#64748B`; Doc number `SemiBold 13px` `#F1F5F9` `tabular-nums`; Description `Regular 11px` `#64748B`; Classification `SemiBold 11px`; System tags `Regular 11px`; Jalali date `Medium 12px` `tabular-nums`; Source `Regular 12px`; Version `SemiBold 11px` `tabular-nums`; Pagination `Medium 11px` `tabular-nums` |
| Mobile Workspace Cards | `26:85`–`26:268` | Stacked `#0E1116` cards `rounded-[12px] p-[12px] gap-[8px]` `border-[#232A36]`; `28×28` file badge; `1px` internal divider; Action chips `rounded-[6px] px-[8px] py-[4px]`; Pagination buttons `rounded-[8px] px-[14px] py-[7px]` | Doc number `SemiBold 13px` `tabular-nums`; Description `Regular 11px`; Date & version `Medium 11px` `tabular-nums`; Tags/actions `10px`; Pagination `11px` `tabular-nums` |
| Skeleton / Empty / Error States | `27:44`, `27:180`, `27:197` | Skeleton: `5` rows × `52px`, animated `#151A23` ↔ `#232B38` shimmer; Empty/Error card: `#090B0F` inset `rounded-[12px] px-[24px] py-[32px]` (`border-[#232A36]` empty / `border-[rgba(239,68,68,0.3)]` error), `48×48` icon box (`rounded-[14px]`), action button `#1B212C` `rounded-[9px] px-[16px] py-[8px]` | Heading `Bold 14px` `#F1F5F9`; Body `Regular 12px / 20px` `#94A3B8`; Action button `SemiBold 12px` `#F1F5F9` |

---

## Technical Context

**Language/Version**: TypeScript `5.5.4` (strict mode: `strict: true`, `noUnusedLocals: true`, `noUnusedParameters: true`) + React `18.3.1`

**Primary Dependencies**: Tailwind CSS `3.4.10`, Vite `5.4.2`, `@fontsource/vazirmatn` `^5.3.0` (already installed in Slice 1 — **zero new npm packages required for Slice 2**), `jalaali-js` `^1.2.8`, `react-date-object` `^2.1.9`, `react-multi-date-picker` `^4.5.2`.

**Storage**: Client-side storage only:
- Bearer session token continues using Slice 1's `frontend/src/auth/tokenStorage.ts` (`sessionStorage` / `localStorage` / RAM fallback under canonical key `archive_vault_bearer_token`, dual-cleared on Sign-Out and `401`).
- Optional lightweight UI preference for desktop sidebar collapsed state (`archive_vault_sidebar_collapsed` in `localStorage` wrapped in `try/catch`, defaulting cleanly to expanded `256px`).
- **Zero** backend, database, or server storage changes.

**Testing**: Vitest `2.0.5` + `@testing-library/react` `16.0.0` + `@testing-library/user-event` `14.5.2` + `@testing-library/jest-dom` `6.4.8` + `jsdom` `24.1.1`; plus TypeScript strict typecheck (`npm run typecheck`) and offline production bundle build (`npm run build`).

**Target Platform**: Evergreen desktop (`1024px`–`1440px+`), tablet (`768px`–`1023px`), and mobile (`320px`–`767px`) browsers served statically via the unchanged non-root Nginx container (`deploy/frontend.Dockerfile`) in offline/intranet enterprise environments.

**Project Type**: Frontend-only vertical UI slice inside `frontend/src/` and `frontend/tailwind.config.ts`.

**Performance Goals**: Zero additional API calls beyond existing `v0.1.0` endpoints (`GET /api/v1/folders` and `GET /api/v1/documents`, zero N+1 version queries per table row), smooth `150ms`–`200ms` CSS sidebar width transitions, GPU-friendly shimmer keyframe animation, and monotonic request-sequence guards preventing stale async search/tab overwrites.

**Constraints**:
- Zero changes to `backend/`, `deploy/` (including `deploy/frontend.Dockerfile`), `specs/001-core-archival-vault/`, closed Slice 1 docs, or `frontend/src/api/client.ts`.
- Zero new runtime dependencies and 100% offline execution (self-hosted `Vazirmatn`, inline SVG workspace icons, local Vite-bundled `brand-logo-3d.png`).
- Strict adherence to `FR-002` single-accent-CTA rule (`#F26513` exclusively for «+ بارگذاری سند», active sidebar vertical bar + `10%` fill, and `focus-visible` rings).
- Zero fabricated fields (no fake file sizes in table rows since `size_bytes` lives on `DocumentVersionResponse`) and zero non-functional delete buttons (`v0.1.0` has no document delete API).
- Full preservation of all 22 existing automated tests (`11` `v0.1.0` tests untouched + `11` Slice 1 tests preserved with the single spec-approved Slice 1 transitional background assertion update in `login_page.test.tsx`).

**Scale/Scope**: Strictly Slice 2 (App Shell, Collapsible Sidebar, Mobile Drawer, `60px` Top Header Bar with `Ctrl+K` Search & Breadcrumb, Dark Vault Workspace Toolbar/Filters/Table/Mobile Cards, Four UI States, `FR-007` Inherited Write-Permission Upload Rule, and `FR-011` Live Bridge to Slices 3–5).

---

## Constitution Check

*GATE: Evaluated pre-design and re-verified post-Phase 1 design against `.specify/memory/constitution.md` (`v1.1.0`).*

| Principle | Gate Requirement | Status | Verification Evidence |
| --- | --- | --- | --- |
| **I. Complete Architectural Independence** | Custom standalone frontend built from open web standards without depending on any off-the-shelf archiving or document platform core. | **PASS** | 100% custom React + TypeScript + Tailwind components and self-contained inline SVG icons in `frontend/src/`. |
| **II. System Isolation, Contract Boundaries & Data Lifecycle Integrity** | Zero backend, database, or infrastructure coupling; communicates exclusively through unmodified versioned `/api/v1/*` contracts (`v0.1.0`). | **PASS** | `frontend/src/api/client.ts`, `backend/`, `deploy/frontend.Dockerfile`, and DB triggers remain 100% untouched; SHA-256 download verification and `expected_version` optimistic concurrency (`409`) remain intact. |
| **III. Standard, Stable & Lock-In-Free Stack** | Open-standard stack; zero unnecessary dependencies. | **PASS** | Reuses 100% of existing `v0.1.0` + Slice 1 dependencies (`React`, `Tailwind`, `@fontsource/vazirmatn`, `jalaali-js`); adds **0** new npm packages. |
| **IV. Enterprise Security, Authentication & Auditability (NON-NEGOTIABLE)** | Server-side RBAC/Default Deny preserved; strict client Jalali input validation; zero hardcoded secrets; clean dual-storage sign-out and `401` handling; zero sensitive data in alerts/logs. | **PASS** | Sidebar links, upload CTA, and row actions mirror server-verified `MeResponse` / `effective_permission` strictly as UX hints while server enforces RBAC & audit logging; `401` inside workspace clears both token tiers and returns to `LoginPage`; zero tokens echoed in UI errors; `validateJalaliDateRange` blocks invalid dates pre-request. |
| **V. Strict Spec-Driven Development (NON-NEGOTIABLE)** | Every planned component and behavior traces directly to clarified `slice-2-vault-workspace/spec.md` (`FR-001`–`FR-012`) and locked Design Lock nodes without scope creep into Slices 3–5. | **PASS** | Detailed traceability from `FR-001`–`FR-012` to exact target files; Slices 3–5 visual redesigns remain explicitly deferred with live functional bridges. |
| **VI. Incremental Execution & Mandatory Testing** | Verifiable increment with dedicated automated tests for all new Slice 2 behaviors plus full regression protection of all 22 existing tests. | **PASS** | New `vault_workspace_shell.test.tsx` tests every Slice 2 scenario alongside all 11 `v0.1.0` tests (unmodified) and all 11 Slice 1 tests (`login_page.test.tsx`, updating only the single pre-Slice-2 transitional `bg-slate-50` assertion noted in `spec.md` Assumptions). |
| **VII. Code Transparency & Synchronized Documentation** | Clean modular architecture, rationale comments for permission inheritance and request-sequence guards, and synchronized `PROJECT_STATE.md` upon implementation commits. | **PASS** | Clear separation of shell (`AppShell`, `SidebarNav`, `TopHeaderBar`, `MobileNavDrawer`), permissions (`vaultPermissions.ts`), icons (`WorkspaceIcons.tsx`), and workspace (`VaultPanelPage`, `VaultDocumentsTable`, `VaultToolbar`, `VaultFilterBar`). |

**Gate Decision**: **PASSED** — Zero Constitution violations; zero complexity waivers required.

---

## Architecture & Design Decisions

### 1. Dark Token Extension & Offline Typography Strategy

1. **Additive CSS Variables (`frontend/src/index.css`)**:
   - Append the **19 new Slice 2 `--vault-*` custom properties** inside `:root` below the existing 17 Slice 1 variables (totaling the exact `36` `Vault Dark Tokens`).
   - Do **not** alter any Slice 1 variable or Login Page utility (`.vault-canvas-aura`, `.vault-login-card`, `.vault-logo-glow`, `.vault-logo-tile`, `.vault-btn-primary`).
   - Add scoped Slice 2 utilities under `@layer components`:
     - `.vault-skeleton-shimmer` — smooth dark horizontal shimmer gradient (`#151A23` → `#232B38` → `#151A23`) using `@keyframes vault-shimmer` (`1.6s linear infinite`, respecting `@media (prefers-reduced-motion: reduce)`).
     - `.vault-focus-ring` — consistent keyboard accessibility ring (`focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F26513]/70 focus-visible:ring-offset-1 focus-visible:ring-offset-[#0E1116]`).
     - `.vault-cta-orange` — primary single-CTA surface (`bg-[#F26513] hover:bg-[#EA580C] shadow-[0_6px_16px_-2px_rgba(242,101,19,0.3)]`).
   - Preserve global `html { direction: rtl; font-family: "Vazirmatn", "Tahoma", system-ui, -apple-system, sans-serif; }`, `body { font-variant-numeric: tabular-nums; }`, and `.tabular-cell { font-variant-numeric: tabular-nums; }`, ensuring every Jalali date, document number, version badge (`v۱`, `v۲`), pagination counter, and file byte size aligns cleanly in Persian digits without horizontal jitter.
2. **Additive Tailwind Mapping (`frontend/tailwind.config.ts`)**:
   - Extend `theme.extend.colors.vault` with all 19 new Slice 2 semantic color keys referencing `var(--vault-*)` so components use clean semantic classes (`bg-vault-workspace-canvas`, `bg-vault-surface-primary`, `bg-vault-table-header`, `border-vault-border-divider`, etc.) while keeping all default Tailwind palettes untouched for Slices 3–5 legacy modals/admin views.
3. **Offline Typography & Assets**:
   - Continue importing `@fontsource/vazirmatn/{400,500,600,700}.css` from `frontend/src/main.tsx` (zero external font CDN requests; zero changes to `deploy/frontend.Dockerfile`).
   - Implement all Slice 2 icons as self-contained inline SVG React components in `frontend/src/components/WorkspaceIcons.tsx` (`aria-hidden="true"`), eliminating any external icon package or network dependency.

---

### 2. App Shell & Vault Workspace Component Architecture

#### High-Level Ownership & Data Flow

```text
App.tsx (Auth lifecycle, tokenStorage dual-clear, activeView, 401 handler)
  │
  ├── [!me] ──► LoginPage.tsx (UNCHANGED Slice 1 dark full-viewport page)
  │
  └── [me]  ──► AppShell.tsx (Authenticated dark shell: #090B0F canvas, dir="rtl", lang="fa")
                  │
                  ├── SidebarNav.tsx (Desktop right sidebar: 256px ↔ 72px rail, BrandLogoSlot 36×36,
                  │     Primary «مخزن اسناد», Authorized Folder Tree, Conditional RBAC Divider & Links)
                  │
                  ├── MobileNavDrawer.tsx (Mounted ONLY when mobileDrawerOpen === true on <1024px;
                  │     off-canvas right slide-over, backdrop + Escape + nav-click dismissal)
                  │
                  ├── TopHeaderBar.tsx (60px <header> #0E1116: Right mobile trigger + clickable Breadcrumb,
                  │     Center Ctrl+K Unified Search Bar + Quick Field Switcher,
                  │     Left display_name + role badge + «خروج» dual-clear button)
                  │
                  └── <main> (#090B0F workspace scroll container)
                        ├── [activeView === "vault"] ──► VaultPanelPage.tsx
                        │     ├── VaultToolbar.tsx (Segmented Pill classification tabs + single orange CTA or Read-Only badge)
                        │     ├── VaultFilterBar.tsx (Dark v0.1.0 multi-tag AND, Jalali range, metadata, include_subfolders, folder browser)
                        │     ├── VaultDocumentsTable.tsx (Sticky #12161E header, 52px rows, mobile cards <768px,
                        │     │     4 states: Normal / Skeleton Shimmer / Empty / Error+Retry, dark pagination footer)
                        │     └── Deferred Slice 3–4 Live Bridge:
                        │           ├── VersionHistoryDrawer (v0.1.0 — Slice 3)
                        │           ├── UploadDocumentModal (v0.1.0 + optional root folder selector — Slice 4)
                        │           ├── NewVersionModal (v0.1.0 w/ 409 VERSION_CONFLICT — Slice 4)
                        │           └── MetadataEditModal (v0.1.0 — Slice 4)
                        │
                        ├── [activeView === "group_admin"] ──► LegacyAdminShellWrapper ──► GroupAdminPage (v0.1.0 — Slice 5)
                        └── [activeView === "super_admin"] ──► LegacyAdminShellWrapper ──► SuperAdminPage (v0.1.0 — Slice 5)
```

#### Critical DOM & Accessibility Design Rules (Protecting All 22 Existing Tests)

1. **Zero Duplicate Interactive Elements in DOM**:
   - `MobileNavDrawer` MUST render conditionally (`{mobileDrawerOpen && <MobileNavDrawer ... />}`), NEVER kept mounted off-screen via CSS `translate-x-full`. This guarantees `screen.getByRole("button", { name: "مخزن اسناد" })`, `پنل مدیر گروه`, and `پنل مدیر ارشد` always resolve to a single deterministic node in automated tests.
   - `VaultDocumentsTable` uses a responsive media-query hook (`useIsMobileViewport`, matching `(max-width: 767px)` and defaulting to `false` in `jsdom` desktop width `1024px`) so desktop renders exclusively the single semantic `<table aria-label="جدول اسناد مجاز">` inside an `overflow-x-auto` container, while mobile viewports (`< 768px`, e.g., `390×844`) render the locked stacked `DocCard` list (`26:85`) — zero duplicate document numbers, pagination buttons, or quick actions in the DOM.
2. **Exact Accessible Names for Nav & Quick Actions**:
   - Sidebar navigation buttons set explicit accessible names matching `v0.1.0` & Slice 1 tests (`مخزن اسناد`, `پنل مدیر گروه`, `پنل مدیر ارشد`) with `aria-hidden="true"` on the numeric document-count pill so `getByRole("button", { name: "مخزن اسناد" })` remains deterministic across expanded (`256px`) and collapsed (`72px`) states.
   - Row quick-action `28×28` icon buttons expose exact Persian `aria-label` and `title` attributes: `"دانلود"`, `"نسخه‌ها"`, `"نسخه جدید"`, and `"ویرایش فراداده"`, preserving `vault_panel.test.tsx`'s `getByRole("button", { name: "نسخه جدید" })` query untouched.
   - Top header bar uses a semantic `<header>` element and keeps `"خروج"` as the Sign-Out button's accessible name (`aria-label="خروج"` on mobile icon-only view, visible text «خروج» on desktop).
3. **Top-Bar `Ctrl+K` Unified Search & Quick Field Switcher**:
   - Default target field is `document_number` («شماره سند»), matching `FR-006`.
   - Quick field switcher lets users toggle among `document_number` («شماره سند»), `document_source` («مرجع / مبدا»), `description` («توضیحات»), and `tags` («برچسب سیستمی») with zero backend changes.
   - Submitting the top-bar search syncs the corresponding filter in `VaultPanelPage` and dispatches `client.searchDocuments(...)` immediately (switching `activeView` to `"vault"` first if invoked from an admin view).
   - Global `keydown` listener intercepts `(e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k"` only when no modal dialog (`[role="dialog"][aria-modal="true"]`) is open, calls `e.preventDefault()`, and focuses the top-bar search input.
4. **Honest `v0.1.0` Table Columns & Zero Unsupported Actions (`FR-008`, `SC-006`)**:
   - Column sequence (RTL, right → left):
     1. **نام و شماره سند**: `32×32` archival document icon badge + `document_number` (`tabular-nums`, `SemiBold 13px` `#F1F5F9`) + optional truncated `description` (`11px` `#64748B`, full text on `title`).
     2. **محرمانگی و برچسب‌ها**: Soft semantic `ClassificationBadge` (`variant="dark"`, `12%` tint) + locked read-only `SystemTagChips` (`variant="dark"`, `10×10` lock icon, clickable to add to `AND` filter, truncated safely if long).
     3. **تاریخ ثبت (شمسی)**: `document_date_jalali` (or fallback `formatJalaliDateFromIso(doc.document_date)`) formatted in Persian digits with `.tabular-cell` (`dir="ltr"`).
     4. **مرجع و نسخه**: Truncated `document_source` + current version pill `v۱`, `v۲`, … (`tabular-nums`). Exact file byte size and original filename are intentionally NOT fabricated here because they live on `DocumentVersionResponse` inside `VersionHistoryDrawer`.
     5. **عملیات سریع** (Left-aligned): Permission-gated `28×28` icon buttons (`دانلود` + `نسخه‌ها` for all authorized rows; `نسخه جدید` only for `WRITE`/`ADMIN`; `ویرایش فراداده` only for `is_super_admin` or original uploader with `WRITE`/`ADMIN`). Because `v0.1.0` exposes no document delete endpoint, **no delete button is rendered** (preserving `SC-006`); the `#EF4444`/`12%` destructive hover tokens remain documented and ready for a future lifecycle disposal slice.
5. **Four Explicit Workspace States (`FR-009`)**:
   - **Normal**: Populated `VaultDocumentsTable` (or mobile `DocCard` list) with sticky `#12161E` header, `52px` rows, and dark pagination footer.
   - **Loading (`Skeleton Shimmer`)**: `5` dark animated shimmer rows (`52px` height each) matching the 5 table columns (or `3` mobile shimmer cards on `< 768px`) rendered inside the table container while `docsLoading === true`, eliminating blank flashes or layout jumps.
   - **Empty**: Centered dark `#090B0F` empty card inside the `#0E1116` container distinguishing:
     - Active filters present → «هیچ سند مجازی با فیلترهای فعلی یافت نشد» + guidance copy + «پاک‌سازی فیلترها» button.
     - No active filters → «هیچ سند مجازی در این محدوده ثبت نشده است» + contextual Persian guidance.
   - **Error**: Centered dark `#090B0F` error card with `rgba(239,68,68,0.30)` border, `role="alert"`, `48×48` danger-tint alert icon, Persian error message (never exposing raw tokens), and an explicit «تلاش مجدد» button invoking `retryDocumentsFetch()` without clearing active filter inputs.
   - Folder fetch failures render a recoverable inline dark Persian `role="alert"` banner with «تلاش مجدد» for `loadFolders`.
6. **Stale-Response Guard & `401` Session Expiry**:
   - Monotonic `docsRequestSeqRef` and `foldersRequestSeqRef` discard out-of-order responses when users switch `Segmented Pill` tabs or submit rapid consecutive searches.
   - Any `ApiClientError` with `status === 401` inside `VaultPanelPage` invokes `onUnauthorized(err.persianMessage)` provided by `App.tsx`, which executes `clearStoredToken()` (clearing `sessionStorage`, `localStorage`, and RAM fallback), resets `me = null`, and displays the canonical Persian `401` alert on `LoginPage`.

---

### 3. Inherited Write-Permission Rule (`FR-007`)

A dedicated pure utility module `frontend/src/utils/vaultPermissions.ts` computes upload capability deterministically from server-returned `FolderResponse.effective_permission` values without making assumptions that contradict server RBAC:

```text
isWritablePermission(perm) := perm === "WRITE" || perm === "ADMIN"

computeUploadCapability({ activeFolder, breadcrumbs, writableFoldersCatalog }):
  1. If activeFolder !== null:
       - activeWritable = isWritablePermission(activeFolder.effective_permission)
                          || breadcrumbs.some(b => isWritablePermission(b.effective_permission))
       - If activeWritable:
           return { canUpload: true, mode: "active_folder", targetFolder: activeFolder, selectableFolders: [activeFolder] }
       - Else (inside a strictly READ-only folder):
           return { canUpload: false, mode: "read_only", targetFolder: null, selectableFolders: [] }

  2. If activeFolder === null (Vault Root):
       - Filter writableFoldersCatalog to unique folders where isWritablePermission(folder.effective_permission) === true.
       - If selectableFolders.length > 0:
           return { canUpload: true, mode: "select_folder", targetFolder: null, selectableFolders }
       - Else (strictly read-only user with 0 writable folders):
           return { canUpload: false, mode: "read_only", targetFolder: null, selectableFolders: [] }
```

- **Catalog Population**: On vault mount (when loading root folders via `GET /api/v1/folders`), `VaultPanelPage` caches the root authorized folders (`rootFolders`) and merges any writable subfolders encountered during browsing into `writableFoldersCatalog` (deduplicated by `id`). This costs **zero** extra API calls beyond the initial folder listing!
- **UI Enforcement**:
  - `canUpload === true`: Renders the **single** orange CTA button «+ بارگذاری سند» (`#F26513`, hover `#EA580C`).
    - In `mode === "active_folder"`: Opens `UploadDocumentModal` locked directly to `activeFolder.id` / `activeFolder.name`.
    - In `mode === "select_folder"`: Opens `UploadDocumentModal` with a required destination folder `<select>` (`پوشه مقصد *`) listing `selectableFolders` so every upload submits a valid `folder_id` to `POST /api/v1/folders/{folder_id}/documents`.
  - `canUpload === false`: Completely hides «+ بارگذاری سند» and renders the subtle dark Read-Only indicator pill from locked node `27:211` («دسترسی فقط‌خواندنی (READ) — امکان بارگذاری غیرفعال است»).

---

### 4. Operational Bridge to Slices 3–5 (`FR-011`)

1. **Slice 3 (`VersionHistoryDrawer`)**: Triggered from each document row's «نسخه‌ها» quick-action button; receives `document`, `versions`, `loading`, `onClose`, and `onDownloadVersion` identically to `v0.1.0`. Internal dark redesign remains strictly deferred to Slice 3.
2. **Slice 4 (`UploadDocumentModal`, `NewVersionModal`, `MetadataEditModal`)**:
   - `NewVersionModal` (including `expected_version` and `409 VERSION_CONFLICT` recovery with «بارگذاری مجدد فهرست اسناد») and `MetadataEditModal` remain functionally and structurally untouched.
   - `UploadDocumentModal` receives one minimal, backward-compatible functional enhancement for `FR-007`: optional `writableFolders?: readonly FolderResponse[]` prop enabling destination folder selection when triggered at vault root (`activeFolder === null`). When `folderId` and `folderName` are passed directly (inside a writable folder), behavior is 100% identical to `v0.1.0`.
3. **Slice 5 (`GroupAdminPage`, `SuperAdminPage`)**:
   - Sidebar navigation switches cleanly between `vault`, `group_admin`, and `super_admin` without resetting session state or re-authenticating.
   - Inside `AppShell`'s `<main>` area, `GroupAdminPage` and `SuperAdminPage` are enclosed in `LegacyAdminShellWrapper.tsx` (`rounded-[14px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)] p-4 sm:p-5`) featuring a subtle dark header strip (identifying the view and noting that full dark internal redesign is scheduled for Slice 5) and a clean rounded inner light container (`rounded-xl bg-slate-50 p-4 text-slate-900`) so all existing `v0.1.0` forms, tables, and contrast levels remain 100% legible and unmodified until Slice 5.
4. **Shared Component Backward Compatibility**:
   - `ClassificationBadge`, `ClassificationSelect`, and `SystemTagChips` accept an optional `variant?: "light" | "dark"` prop defaulting to `"light"` so `GroupAdminPage`, `SuperAdminPage`, and `DocumentModals` stay completely unaffected while `VaultPanelPage` uses `variant="dark"`.
   - `TabularDataGrid` remains 100% untouched for `GroupAdminPage` and `SuperAdminPage`.

---

## Project Structure

### Documentation (Slice 2 — strictly inside `specs/002-vault-ui-redesign/slice-2-vault-workspace/`)

```text
specs/002-vault-ui-redesign/slice-2-vault-workspace/
├── spec.md          # Clarified Slice 2 specification (complete — read-only in Plan phase)
├── plan.md          # This file (Plan phase output)
├── research.md      # Phase 0 technical research & design decision log
├── data-model.md    # Phase 1 UI state entities, prop contracts & state transitions
└── quickstart.md    # Phase 1 automated & visual verification guide
```

### Target Source Code Map (`frontend/` — Planned for Implementation Phase; Zero Edits in Plan Phase)

```text
backend/                                      # UNCHANGED (zero modifications)
deploy/                                       # UNCHANGED (including deploy/frontend.Dockerfile)
specs/001-core-archival-vault/                # UNCHANGED (zero modifications)
specs/002-vault-ui-redesign/{spec,plan,tasks}.md  # UNCHANGED (closed Slice 1 docs)

frontend/
├── tailwind.config.ts                        # MODIFIED: additive 19 Slice 2 vault.* color tokens
└── src/
    ├── api/
    │   └── client.ts                         # UNCHANGED: zero API contract changes
    ├── auth/
    │   └── tokenStorage.ts                   # UNCHANGED: Slice 1 dual-tier storage reused directly
    ├── utils/
    │   ├── jalali.ts                         # UNCHANGED
    │   ├── persian.ts                        # UNCHANGED
    │   └── vaultPermissions.ts               # NEW: pure FR-007 inherited write-permission helper
    ├── hooks/
    │   └── useMediaQuery.ts                  # NEW: lightweight responsive viewport hook (mobile card vs desktop table)
    ├── index.css                             # MODIFIED: append 19 Slice 2 --vault-* tokens, shimmer & focus utilities
    ├── App.tsx                               # MODIFIED: mount dark AppShell, lift breadcrumb/search/401 bridge, wrap Slice 5 views
    ├── components/
    │   ├── BrandLogoSlot.tsx                 # MODIFIED: add optional "sidebar" (36×36) & "topbar" (30×30) size presets
    │   ├── WorkspaceIcons.tsx                # NEW: self-contained offline inline SVG icons for App Shell & Workspace
    │   ├── AppShell.tsx                      # NEW: authenticated dark shell layout (#090B0F canvas, sidebar + topbar + main)
    │   ├── SidebarNav.tsx                    # NEW: collapsible right sidebar (256px ↔ 72px), folder tree, conditional RBAC section
    │   ├── MobileNavDrawer.tsx               # NEW: conditional off-canvas right drawer (<1024px) with backdrop & Escape dismiss
    │   ├── TopHeaderBar.tsx                  # NEW: 60px <header> (breadcrumb, Ctrl+K unified search + field switcher, role badge, sign-out)
    │   ├── LegacyAdminShellWrapper.tsx       # NEW: FR-011 lightweight dark frame enclosing GroupAdminPage / SuperAdminPage
    │   ├── VaultToolbar.tsx                  # NEW: Segmented Pill classification tabs + single orange CTA / Read-Only badge
    │   ├── VaultFilterBar.tsx                # NEW: dark v0.1.0 advanced filter bar (tags AND, Jalali range, metadata, include_subfolders)
    │   ├── VaultDocumentsTable.tsx           # NEW: sticky-header 52px dark table, mobile cards, 4 UI states, dark pagination
    │   ├── ClassificationBadge.tsx           # MODIFIED: optional variant="light"|"dark" (default "light")
    │   ├── SystemTagChips.tsx                # MODIFIED: optional variant="light"|"dark" (default "light")
    │   ├── JalaliDateRangePicker.tsx         # MODIFIED: dark Vault styling preserving exact labels & leap-year alert
    │   ├── DocumentModals.tsx                # MODIFIED (minimal): optional writableFolders selector on UploadDocumentModal (FR-007)
    │   ├── TabularDataGrid.tsx               # UNCHANGED (preserved for GroupAdminPage / SuperAdminPage)
    │   └── LoginIcons.tsx                    # UNCHANGED (Slice 1)
    ├── pages/
    │   ├── LoginPage.tsx                     # UNCHANGED (Slice 1)
    │   ├── VaultPanelPage.tsx                # MODIFIED: wire dark workspace, FR-007 permissions, 4 states, retry & stale-request guard
    │   ├── GroupAdminPage.tsx                # UNCHANGED (Slice 5)
    │   └── SuperAdminPage.tsx                # UNCHANGED (Slice 5)
    └── __tests__/
        ├── persian_jalali.test.ts            # UNCHANGED (7 v0.1.0 tests — must remain green)
        ├── vault_panel.test.tsx              # UNCHANGED (4 v0.1.0 tests — must remain green)
        ├── login_page.test.tsx               # MODIFIED (1-line spec-approved transition: line 297 bg-slate-50 → dark workspace canvas)
        └── vault_workspace_shell.test.tsx    # NEW: comprehensive Slice 2 App Shell & Vault Workspace test suite
```

**Structure Decision**: Modular frontend-only decomposition under `frontend/src/components/`, `frontend/src/utils/`, and `frontend/src/hooks/` isolates App Shell layout, RBAC sidebar navigation, top-bar `Ctrl+K` search, workspace filters, and the 4-state documents table into cohesive, independently testable units while leaving `api/client.ts`, `LoginPage.tsx`, `GroupAdminPage.tsx`, `SuperAdminPage.tsx`, `TabularDataGrid.tsx`, and all backend/container assets untouched.

---

## Testing & Verification Strategy

### 1. New Automated Test Suite (`frontend/src/__tests__/vault_workspace_shell.test.tsx`)

Covers all Slice 2 acceptance scenarios (`US1`–`US5`, `FR-001`–`FR-012`, `SC-001`–`SC-006`):
- **Dark App Shell & Collapsible Right Sidebar (`US1`, `FR-002`, `FR-004`)**:
  - Verifies `#090B0F` workspace canvas (`bg-[var(--vault-workspace-canvas)]`), `dir="rtl"`, `lang="fa"`, `BrandLogoSlot` inside sidebar, active «مخزن اسناد» right-edge `3px` orange indicator, and desktop sidebar collapse/expand (`256px` ↔ `72px`) with accessible Persian toggle labels and tooltips.
  - Verifies strict RBAC sidebar section & divider visibility across four personas:
    1. Regular User → `0` admin links and `0` RBAC dividers.
    2. Group Admin → RBAC divider + «پنل مدیر گروه» only (no «پنل مدیر ارشد»).
    3. Super Admin (no administered groups) → RBAC divider + «پنل مدیر ارشد» only.
    4. Dual-Role (Super Admin + Group Admin) → single RBAC divider + both links + primary role badge «مدیر ارشد».
- **Top Header Bar, `Ctrl+K` Search, Breadcrumb & Dual-Clear Sign-Out (`US1`, `US2`, `FR-005`, `FR-006`)**:
  - Pressing `Ctrl+K` (and `Cmd+K`) moves focus to the top-bar search input; submitting searches `document_number` by default and supports switching target field (`document_source`, `description`, `tags`).
  - Navigating into an authorized folder updates clickable top-bar breadcrumbs («ریشه پوشه‌های مجاز» › folder path) and scopes `searchDocuments` to that `folder_id`.
  - Clicking «خروج» clears both `sessionStorage` and `localStorage` (and RAM fallback) and returns immediately to dark `LoginPage`.
  - Receiving `401` inside the workspace clears stored credentials and returns to `LoginPage` with a safe Persian alert.
- **Segmented Pill Classification Tabs & Single Orange CTA (`US2`, `FR-006`, `FR-007`, `SC-006`)**:
  - Clicking «همه اسناد», «عادی», «داخلی», «محرمانه», and «خیلی محرمانه» dispatches exact server `classification_level` query values (`""`, `PUBLIC`, `INTERNAL`, `CONFIDENTIAL`, `RESTRICTED`) with stale-request protection.
  - Verifies `FR-007` inherited write-permission matrix:
    - Strictly read-only user (`READ` folders only) → «+ بارگذاری سند» is completely hidden and Read-Only indicator is shown.
    - User at vault root with ≥ 1 `WRITE`/`ADMIN` folder → «+ بارگذاری سند» is enabled and opens `UploadDocumentModal` with destination folder `<select>` so submission carries a valid `folder_id`.
    - User inside a `WRITE`/`ADMIN` folder or descendant subfolder inheriting write access → «+ بارگذاری سند» is enabled and targets the active folder immediately.
    - User inside a `READ`-only folder → «+ بارگذاری سند» is hidden.
  - Confirms at most `1` primary orange CTA exists in the workspace at any time.
- **Documents Data Table & Permission-Gated Quick Actions (`US3`, `FR-008`)**:
  - Verifies sticky `#12161E` header, borderless columns, `52px` row height, `tabular-nums` on Jalali dates and version pills (`v۲`), locked system tags click-to-filter, `READ` rows hiding «نسخه جدید» / «ویرایش فراداده», `WRITE` uploader rows exposing both, non-uploader `WRITE` rows hiding «ویرایش فراداده», and strictly `0` broken delete buttons.
- **Four Operational UI States (`US4`, `FR-009`)**:
  - **Loading**: Deferred promise renders animated dark `Skeleton Shimmer` rows (`data-testid="table-skeleton-row"`).
  - **Empty**: Zero-result response renders Persian empty state; when filters are active, clicking «پاک‌سازی فیلترها» resets filters and reloads.
  - **Error + Retry**: Rejected fetch renders `role="alert"` Persian error card without clearing active filter values; clicking «تلاش مجدد» re-dispatches the failed request and recovers cleanly.
- **Mobile Drawer & Responsive Overflow (`US4`, `FR-010`)**:
  - Opening the mobile menu trigger mounts the right-side off-canvas drawer; pressing `Escape`, clicking backdrop, or selecting a navigation item closes and unmounts it cleanly.
- **Slices 3–5 Live Bridge (`US5`, `FR-011`)**:
  - Verifies clicking «نسخه‌ها» opens `VersionHistoryDrawer`, «ویرایش فراداده» opens `MetadataEditModal`, and switching to «پنل مدیر گروه» / «پنل مدیر ارشد» mounts the legacy panel inside `LegacyAdminShellWrapper` while allowing clean return to «مخزن اسناد».

### 2. Preservation of All 22 Existing Tests & Build Gates

- `frontend/src/__tests__/persian_jalali.test.ts` (`7` tests): **0 edits**, 100% green.
- `frontend/src/__tests__/vault_panel.test.tsx` (`4` tests): **0 edits**, 100% green.
- `frontend/src/__tests__/login_page.test.tsx` (`11` tests): **100% preserved** (only the single spec-documented transitional assertion at line 297 updates from `bg-slate-50` to `bg-[var(--vault-workspace-canvas)]` once Slice 2 darkens the authenticated shell).
- Offline build & static checks inside `frontend/`:
  - `npm run typecheck` (`0` errors)
  - `npm run test -- --run` (`4` test files, all `22` existing + all new Slice 2 tests passing)
  - `npm run build` (`0` errors, offline `vazirmatn-*.woff2` and `brand-logo-3d-*.png` bundled in `frontend/dist/assets/`, zero external CDN URLs).

---

## Complexity Tracking

No Constitution violations or complexity exceptions exist for Slice 2.
