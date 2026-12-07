# Implementation Plan: Archival Vault UI Redesign — Slice 3: Document Inspector & Version History Drawer

**Branch**: `002-vault-ui-redesign` | **Date**: 2026-12-07 | **Spec**: [spec.md](spec.md)

**Input**: Clarified feature specification from `specs/002-vault-ui-redesign/slice-3-document-inspector/spec.md` (`Q1` Two-Tab `Underline` + Smart Default-Tab Entry, `Q2` Sticky Action Footer + Strict Single-Orange-CTA RBAC Matrix, `Q3` Clean `uploaded_by` Presentation) and the formally approved Design Lock frames for Slice 3.

---

## Summary

Slice 3 of `002-vault-ui-redesign` replaces the legacy `v0.1.0` light-mode `VersionHistoryDrawer` inside `frontend/src/components/DocumentModals.tsx` with a dedicated, calm, eye-strain-free dark RTL slide-over **Document Inspector & Version History Drawer** (`frontend/src/components/DocumentInspectorDrawer.tsx`). Built exclusively on the **36 existing `Vault Dark Tokens`** (`#0E1116` drawer surface, `#12161E` sticky header/tab bar/sticky footer, `#151A23` elevated metadata & historical version cards, `#1B212C` active latest-version emphasis & interactive pills, `1px` `#232A36` dividers, `#F1F5F9`/`#94A3B8`/`#64748B` WCAG AA text hierarchy, restricted `#F26513`/`#EA580C` accent, and `12%`-tinted semantic colors), Slice 3 delivers:

- **Dedicated Slide-Over Architecture (`480px` Desktop / `100%` Full-Screen Mobile)**: Conditionally mounted only when a document is active, anchored to the RTL end edge (left side) over a dimmed `#050609/64` backdrop (`z-40` so bridged Slice 4 modals at `z-50` stack cleanly above), with `Escape` and backdrop dismissal, stacked-modal `Escape` protection, keyboard focus restoration, and zero horizontal overflow down to `320px`.
- **Uncluttered Sticky Header, Two `Underline` Tabs & Smart Default-Tab Entry (`Q1`)**: Preserves the exact regression dialog contract (`role="dialog"`, `aria-modal="true"`, `aria-label="تاریخچه نسخه‌های سند"`, close button `"بستن"`). Clicking a document's number/title in `VaultDocumentsTable` opens directly on **«مشخصات و فراداده»**; clicking «نسخه‌ها» opens directly on **«تاریخچه نسخه‌ها»** (preserving immediate `original_filename` visibility for `vault_workspace_shell.test.tsx`). Versions are fetched once per inspected document with zero duplicate requests when toggling tabs.
- **100% Honest `v0.1.0` Data Mapping & Clean `uploaded_by` Presentation (`Q3`)**: Displays strictly real `DocumentResponse` and `DocumentVersionResponse` fields with proper RTL/LTR bidirectional isolation (`dir="ltr"` + `tabular-nums`), one-click quick copy on `document_number` and 64-character `sha256_digest` with transient «کپی شد» feedback and safe clipboard fallback, honestly derived «مسیر پوشه» and clickable locked dark `SystemTagChips`, and clean `uploaded_by` presentation («شما» for the active user; muted 8-character short ID + optional full-UUID copy for others, zero `/admin/users` lookups).
- **Sticky Action Footer & Strict Single-Orange-CTA RBAC Matrix (`Q2`)**: Powered by a pure `computeInspectorCapabilities()` evaluator in `frontend/src/utils/vaultPermissions.ts`. For `WRITE`/`ADMIN`, the sticky footer renders primary orange **«+ بارگذاری نسخه جدید»** (`#F26513`) beside secondary **«دانلود نسخه جاری»**, while **«ویرایش فراداده»** renders as a secondary button inside «مشخصات و فراداده» strictly for `Super Admin` or the original uploader (`uploaded_by === me.user.id`). For strictly `READ`-only documents, all write/edit buttons are completely omitted and **«دانلود نسخه جاری»** is promoted as the sole orange footer CTA. Zero non-existent operations (document/version deletion, overwrite, rollback, inline preview) exist anywhere.
- **Resilience, 4 Operational States & Live Synchronization**: Fixes the legacy `VaultPanelPage.tsx` bug (`setHistoryDoc(null)` on error) so the drawer stays open with an accessible `role="alert"` error card and «تلاش مجدد» button; adds monotonic `inspectorRequestSeqRef` stale-response protection, per-target download busy locks («در حال راستی‌آزمایی و دانلود...»), explicit inline handling of `500 INTEGRITY_VERIFICATION_FAILED` and `503 AUDIT_UNAVAILABLE`, `401` dual-storage credential clearing, dark `Skeleton Shimmer` and Persian Empty states, and immediate live synchronization of both tabs and the underlying table after `MetadataEditModal`, `NewVersionModal`, or `409 VERSION_CONFLICT` refresh.

All changes remain strictly confined to `frontend/src/` with **zero** modifications to `backend/`, `deploy/`, database schema, `frontend/src/api/client.ts`, `frontend/package.json`, `frontend/package-lock.json`, `frontend/src/index.css`, `frontend/tailwind.config.ts`, `specs/001-core-archival-vault/`, closed Slice 1/Slice 2 specifications, or any of the **38 existing automated tests**.

---

## Official Design Lock Reference & Extracted Tokens

The following formally approved and locked design frames are the single authoritative visual reference for Slice 3 implementation:

| View / Artifact | Dimensions | Node ID | Official Design Lock Reference |
| --- | --- | --- | --- |
| Slice 3 Design Lock Page | Canvas Page | `42:22` | https://www.figma.com/design/r13cy7ANPhHrrihbM710o6/Untitled?node-id=42-22 |
| Frame 1 — Desktop Main (`«مشخصات و فراداده»` Tab) | `1440 × 900` (`480px` Drawer) | `42:23` | https://www.figma.com/design/r13cy7ANPhHrrihbM710o6/Untitled?node-id=42-23 |
| Frame 2 — Mobile Full-Screen (`«تاریخچه نسخه‌ها»` Tab) | `390 × 844` (`100%` Width) | `43:22` | https://www.figma.com/design/r13cy7ANPhHrrihbM710o6/Untitled?node-id=43-22 |
| Frame 3 — UI States & Role Variants Showcase | Multi-Specimen (`480px` Panels) | `43:157` | https://www.figma.com/design/r13cy7ANPhHrrihbM710o6/Untitled?node-id=43-157 |

### Exclusive Mapping to the 36 Existing `Vault Dark Tokens` (Zero New Variables)

All visual surfaces, borders, text levels, semantic badges, active tab underlines, and status alerts inside Slice 3 consume **exclusively** the 36 CSS custom properties already defined in `frontend/src/index.css` (`17` Slice 1 + `19` Slice 2):

| Slice 3 Visual Role | Locked Hex / RGBA | Existing CSS Custom Property (`--vault-*`) | Contrast / Governance Rule |
| --- | --- | --- | --- |
| Drawer Container Surface | `#0E1116` | `--vault-surface-primary` | Primary eye-strain-free dark panel background (`42:133`, `43:22`) |
| Sticky Header, Underline Tab Bar & Sticky Footer | `#12161E` | `--vault-surface-table-header` | Distinct pinned chrome framing scrollable body (`42:134`, `42:162`, `42:243`) |
| Metadata Cards, Historical Version Cards, Secondary Buttons | `#151A23` | `--vault-surface-elevated` | Elevated content cards & neutral interactive controls (`42:173`, `43:94`) |
| Active Latest-Version Card (`«نسخه فعلی»`), Version/Copy/Retry Pills | `#1B212C` | `--vault-surface-active-pill` | Emphasized latest version node & pill affordances (`43:64`, `43:424`) |
| Hairline Borders, Card Dividers, Timeline Connector Rail | `#232A36` | `--vault-border-divider` | Crisp `1px` structural separation (`42:183`, `43:64`) |
| Inset Error State Panel Background | `#090B0F` | `--vault-workspace-canvas` | High-focus inset fetch error panel (`43:416`) |
| Primary Text (Doc Number, Filenames, Active Tab, Values, CTAs) | `#F1F5F9` | `--vault-workspace-text-primary` | `WCAG AA+` primary readability on dark surfaces |
| Secondary Text (Inactive Tab, Descriptions, Dates, MIME/Size, Close) | `#94A3B8` | `--vault-workspace-text-secondary` | `WCAG AA` secondary hierarchy |
| Muted Text (Field Labels, 8-char Uploader ID, SHA-256 Snippet, Notices) | `#64748B` | `--vault-workspace-text-muted` | Quiet metadata labels & non-competing technical hints |
| Signature Orange Accent (Sole Footer CTA, `2px` Active Tab Underline, Active Timeline Dot, Focus Ring) | `#F26513` / `#EA580C` / `rgba(242,101,19,0.12)` | `--vault-accent-orange-start`, `--vault-accent-orange-end`, `--vault-accent-orange-tint-12` | Strictly restricted to max **1** primary CTA button in Sticky Footer + `2px` active tab underline + active count pill tint + focus rings |
| Semantic Success (`«نسخه فعلی»`, `PUBLIC`, `«کپی شد»`, Verified Download) | `#22C55E` / `rgba(34,197,94,0.12)` | `--vault-semantic-success`, `--vault-semantic-success-tint` | `12%` soft translucent pill/alert tint (`43:68`, `43:318`) |
| Semantic Info (`«شما»`, `WRITE`/`ADMIN` Badge, `INTERNAL`) | `#38BDF8` / `rgba(56,189,248,0.12)` | `--vault-semantic-info`, `--vault-semantic-info-tint` | `12%` soft translucent pill tint (`42:152`, `42:201`) |
| Semantic Warning (`CONFIDENTIAL`) | `#F59E0B` / `rgba(245,158,11,0.12)` | `--vault-semantic-warning`, `--vault-semantic-warning-tint` | `12%` soft translucent pill tint (`42:154`) |
| Semantic Danger & Integrity Alert (`RESTRICTED`, `500`/`503` Error Alerts) | `#EF4444` / `rgba(239,68,68,0.12)` / `#7F1D1D` / `#FCA5A5` | `--vault-semantic-danger`, `--vault-semantic-danger-tint`, `--vault-error-border`, `--vault-error-text` | High-contrast accessible `role="alert"` banners (`43:408`, `43:416`) |

### Extracted Layout, Spacing, Radii & Typography Specifications

| Region / Element | Locked Node(s) | Exact Geometry, Spacing & Radii | Typography (`Vazirmatn` Offline) & Numerals |
| --- | --- | --- | --- |
| Backdrop & Drawer Shell | `42:132`, `42:133`, `43:22` | Backdrop `bg-[#050609]/64`, `z-40`; Desktop left-anchored `w-[480px] h-full border-r border-[#232A36] shadow-[16px_0_40px_rgba(0,0,0,0.58)]`; Mobile `w-full h-full` (zero horizontal overflow down to `320px`) | Root inherits `dir="rtl"`, `lang="fa"`, `Vazirmatn` offline font |
| Sticky Drawer Header | `42:134`–`42:157`, `43:23`–`43:42` | `#12161E`, `border-b #232A36`; Desktop `px-[20px] pt-[16px] pb-[14px]`, Mobile `px-[14px] pt-[12px] pb-[11px]`; Icon box `38×38` `rounded-[10px]` (mobile `32×32` `rounded-[9px]`); Quick-copy doc-number button `px-[6px] py-[4px]` `rounded-[6px]`; Version pill `px-[7px] py-[2px]` `rounded-[6px]`; Badges `rounded-full px-[8px] py-[2px]`; Close button `rounded-[8px] px-[10px] py-[6px]` (mobile `px-[8px] py-[5px]`) | Doc number `Bold 15px` (mobile `13px`) `#F1F5F9` `tabular-nums`; Version pill `SemiBold 11px` (mobile `10px`) `tabular-nums` `dir="ltr"`; Badges `SemiBold 10px`; Close `Medium 11px` `#94A3B8` |
| Underline Tab Bar | `42:162`–`42:171`, `43:47`–`43:56` | `#12161E`, `border-b #232A36`; Desktop `px-[20px] gap-[22px]`, Mobile `px-[14px] gap-[18px]`; Tab `pt-[10px]` (mobile `pt-[9px]`) `gap-[9px]` (mobile `gap-[8px]`); Active underline `h-[2px] w-full rounded-[1px] bg-[#F26513]`; Version count badge `rounded-full px-[6px] py-px` (`#F26513` on `12%` orange tint when active; `#94A3B8` on `#1B212C` when inactive) | Active tab `SemiBold 13px` (mobile `12px`) `#F1F5F9`; Inactive tab `Medium 13px` (mobile `12px`) `#94A3B8`; Count badge `SemiBold 10px` `tabular-nums` |
| Tab 1 — Metadata Cards (`«مشخصات و فراداده»`) | `42:172`–`42:242`, `43:204`–`43:250` | Body `px-[20px] py-[18px] gap-[12px]` (mobile `px-[14px] py-[12px] gap-[10px]`); Cards `#151A23` `border-[#232A36]` `rounded-[12px] p-[14px] gap-[10px]`; Internal row dividers `h-px bg-[#232A36]`; Copy chips `#1B212C` `rounded-[6px] px-[7px] py-[3px]`; Secondary «ویرایش فراداده» button full-width `#151A23` `rounded-[9px] px-[14px] py-[9px]`; `READ` notice `#12161E` `rounded-[10px] px-[12px] py-[10px]` | Field labels `Medium 11px` `#64748B`; Field values `SemiBold`/`Medium 12px` `#F1F5F9`; Jalali timestamps `11px` `#94A3B8` `tabular-nums` `dir="ltr"`; Description `Regular 12px / 20px` `#94A3B8`; Uploader `«شما»` `SemiBold 11px` `#38BDF8` vs 8-char ID `Medium 12px` `#64748B` `font-mono tabular-nums dir="ltr"`; Edit button `SemiBold 12px` `#F1F5F9` |
| Tab 2 — Vertical Timeline (`«تاریخچه نسخه‌ها»`) | `43:57`–`43:147`, `43:297`–`43:359` | Immutability strip `gap-[6px]`; Timeline row `gap-[10px]` (mobile `gap-[8px]`); Right-side `16px` timeline rail (`8px` dot: `#F26513` latest / `#64748B` historical + `1px` `#232A36` vertical line); Latest card `#1B212C`, historical cards `#151A23`, `border-[#232A36]` `rounded-[11px]` `px-[14px] py-[13px] gap-[9px]` (mobile `px-[12px] py-[11px] gap-[7px]`); SHA-256 row `#0E1116` `rounded-[7px] px-[8px] py-[5px]`; Per-version download button `#12161E` `rounded-[8px] px-[10px] py-[7px]` (busy locked `#0E1116 opacity-70`) | Immutability text `Medium 11px` (mobile `10px`) `#64748B`; Filename `SemiBold 13px` (mobile `12px`) `#F1F5F9`; Timestamp `Medium 11px` (mobile `10px`) `#94A3B8` `tabular-nums dir="ltr"`; MIME & size `Regular 11px` (mobile `10px`) `#94A3B8`; SHA-256 `Medium 10px` `#64748B` `font-mono tabular-nums dir="ltr"`; Copy/Copied `10px`; Download `Medium 11px` `#F1F5F9` |
| Loading, Empty & Error States | `43:407`–`43:534` | Skeleton: `3` timeline cards (`#151A23`, `rounded-[11px]`, `.vault-skeleton-shimmer` bars + muted rail); Integrity alert: `rgba(239,68,68,0.12)` + `1px #7F1D1D`, `rounded-[10px] px-[12px] py-[10px]`; Fetch error card: `#090B0F` + `1px #7F1D1D`, `rounded-[12px] p-[18px]`, `40×40` icon box, Retry `#1B212C` `rounded-[9px] px-[16px] py-[8px]`; Empty card: `#151A23` `rounded-[12px] px-[16px] py-[14px]`, `36×36` icon box | Alert title `Bold 11px` `#FCA5A5`, body `Regular 11px / 17px` `#FCA5A5`; Error heading `Bold 13px` `#F1F5F9`, body `Regular 11px / 18px` `#94A3B8`, Retry `SemiBold 12px` `#F1F5F9`; Empty title `SemiBold 12px` `#F1F5F9` |
| Sticky Action Footer | `42:243`–`42:251`, `43:148`–`43:156`, `43:251`–`43:257` | `#12161E`, `border-t #232A36`; Desktop `px-[20px] py-[14px] gap-[10px]`, Mobile `px-[14px] py-[11px] gap-[8px]`; Equal-width (`flex-1 min-w-0`) `rounded-[10px] px-[14px] py-[10px]` buttons (`p-[10px]` mobile); Primary orange CTA uses `.vault-cta-orange` (`#F26513` → hover `#EA580C`, `shadow-[0_6px_16px_-2px_rgba(242,101,19,0.3)]`); Secondary dark button `#151A23` `border-[#232A36]` hover `#1B212C` | Primary CTA `Bold 12px` (mobile `11px`) `#F1F5F9`; Secondary button `SemiBold 12px` (mobile `11px`) `#F1F5F9` |

---

## Technical Context

**Language/Version**: TypeScript `5.5.4` (`strict: true`, `noUnusedLocals: true`, `noUnusedParameters: true`) + React `18.3.1`

**Primary Dependencies**: Tailwind CSS `3.4.10`, Vite `5.4.2`, `@fontsource/vazirmatn` `^5.3.0` (already bundled offline), `jalaali-js` `^1.2.8` — **zero new `npm` packages** (`package.json` and `package-lock.json` remain 100% untouched).

**Storage**: Zero new client or server storage keys. Reuses Slice 1's `tokenStorage.ts` indirectly via `VaultPanelPage`'s existing `onUnauthorized` dual-storage clearing callback.

**Testing**: Vitest `2.0.5` + `@testing-library/react` `16.0.0` + `@testing-library/user-event` `14.5.2` + `@testing-library/jest-dom` `6.4.8` + `jsdom` `24.1.1`; plus `npm run typecheck` and offline `npm run build`.

**Target Platform**: Evergreen desktop (`1024px`–`1440px+`), tablet (`640px`–`1023px`), and mobile (`320px`–`639px`) browsers served via the untouched non-root Nginx container (`deploy/frontend.Dockerfile`) in 100% offline/intranet environments.

**Project Type**: Frontend-only vertical UI slice inside `frontend/src/`.

**Performance Goals**: Single `GET /api/v1/documents/{document_id}/versions` call per inspected document (zero extra calls on tab switch, zero N+1 folder or user-directory queries), monotonic `requestSeqRef` stale-response elimination, per-target download busy locking, and reduced-motion-safe CSS shimmer animations.

**Constraints**:
- Zero modifications to `backend/`, `deploy/` (`deploy/frontend.Dockerfile`), database schema, `frontend/src/api/client.ts`, `frontend/package.json`, `frontend/package-lock.json`, `frontend/src/index.css`, `frontend/tailwind.config.ts`, `specs/001-core-archival-vault/`, closed Slice 1/Slice 2 specifications, or any of the **38 existing automated tests**.
- Exclusive use of the **36 existing `Vault Dark Tokens`**, offline `Vazirmatn`, and self-contained inline SVG icons.
- Zero fabricated fields and strictly zero non-existent `v0.1.0` operations (zero document delete, zero version delete/overwrite/rollback, zero inline file preview, zero `/admin/users` lookups).
- Strict single-orange-CTA (`#F26513`) enforcement inside the drawer across all roles (`WRITE`/`ADMIN` vs. `READ`).

**Scale/Scope**: Strictly Slice 3 (`DocumentInspectorDrawer`, pure RBAC capability & formatter utilities, `VaultDocumentsTable` title/number entry point, `VaultPanelPage` resilient state/sync wiring, `DocumentModals.tsx` backward-compatible adapter, two additive inline SVG icons in `WorkspaceIcons.tsx`, and the new Slice 3 automated test suite).

---

## Constitution Check

*GATE: Evaluated pre-design and re-verified post-Phase 1 design against `.specify/memory/constitution.md` (`v1.1.0`).*

| Principle | Gate Requirement | Status | Verification Evidence |
| --- | --- | --- | --- |
| **I. Complete Architectural Independence** | Custom standalone frontend built from open standards without relying on any off-the-shelf archiving platform core. | **PASS** | 100% custom React + TypeScript + Tailwind components (`DocumentInspectorDrawer.tsx`, `inspectorFormatters.ts`) and self-contained inline SVG icons in `WorkspaceIcons.tsx`. |
| **II. System Isolation, Contract Boundaries & Data Lifecycle Integrity** | Zero backend, DB, or container coupling; strict communication via unchanged `/api/v1/*` contracts; preserves immutability and SHA-256 verification. | **PASS** | `backend/`, `deploy/frontend.Dockerfile`, and `frontend/src/api/client.ts` remain 100% untouched; exposes strictly immutable history, copyable `sha256_digest`, pre-flight SHA-256 verified downloads, and `expected_version` optimistic concurrency via bridged `NewVersionModal`. |
| **III. Standard, Stable & Lock-In-Free Stack** | Open-standard stack with zero unnecessary dependencies. | **PASS** | Reuses 100% of existing dependencies and the 36 existing `Vault Dark Tokens`; adds **0** `npm` packages and **0** external CDN links (`package.json` and `package-lock.json` untouched). |
| **IV. Enterprise Security, Authentication & Auditability (NON-NEGOTIABLE)** | Server-side RBAC/Default Deny preserved; zero hardcoded secrets; safe `401` dual-storage clearing; explicit fail-closed integrity/audit error reporting without sensitive leaks. | **PASS** | `computeInspectorCapabilities()` strictly mirrors `MeResponse` / `effective_permission` as UX hints while server enforces authorization; `500 INTEGRITY_VERIFICATION_FAILED` and `503 AUDIT_UNAVAILABLE` surface safe mapped Persian `role="alert"` banners; `401` immediately invokes `onUnauthorized` (dual-storage clear); zero `/admin/users` probing; zero token leakage. |
| **V. Strict Spec-Driven Development (NON-NEGOTIABLE)** | Full traceability to clarified `slice-3-document-inspector/spec.md` (`FR-001`–`FR-011`, `Q1`–`Q3`) and locked Design Lock frames (`42:22`, `42:23`, `43:22`, `43:157`) with zero scope creep into Slices 4–5. | **PASS** | Every component, prop, state transition, and token maps 1:1 to approved Slice 3 requirements and Design Lock frames; Slice 4 modals and Slice 5 admin pages remain visually untouched and cleanly bridged. |
| **VI. Incremental Execution & Mandatory Testing** | Dedicated automated tests covering all new Slice 3 behaviors while preserving 100% of all 38 existing tests unmodified. | **PASS** | New `document_inspector_drawer.test.tsx` tests every Slice 3 requirement, RBAC persona, error/integrity path, stale-response guard, and live sync, alongside 38/38 unmodified existing tests (`persian_jalali.test.ts`, `vault_panel.test.tsx`, `login_page.test.tsx`, `vault_workspace_shell.test.tsx`). |
| **VII. Code Transparency & Synchronized Documentation** | Clean modular architecture with rationale comments on stale-response guards, stacked modal `Escape` handling, and RBAC derivation, plus synchronized `PROJECT_STATE.md` upon implementation commits. | **PASS** | Clean separation across `DocumentInspectorDrawer.tsx`, `vaultPermissions.ts`, `inspectorFormatters.ts`, `VaultDocumentsTable.tsx`, and `VaultPanelPage.tsx`. |

**Gate Decision**: **PASSED** — Zero Constitution violations; zero complexity waivers required.

---

## Architecture & Design Decisions

### 1. Component Architecture & Separation From `DocumentModals.tsx`

```text
VaultPanelPage.tsx (Inspector state, requestSeqRef guard, download lock, live modal sync, 401 handler)
  │
  ├── VaultDocumentsTable.tsx
  │     ├── Click document_number button (desktop row & mobile card) ──► handleOpenInspector(doc, "details")
  │     └── Click «نسخه‌ها» button (desktop row & mobile card)        ──► handleOpenInspector(doc, "versions")
  │
  ├── [inspectorDoc !== null] ──► DocumentInspectorDrawer.tsx (NEW — z-40, conditional mount)
  │     ├── Dimmed Backdrop (#050609/64 — click closes drawer when !hasStackedModal)
  │     ├── Slide-Over Panel (w-full sm:w-[480px], #0E1116, border-r #232A36)
  │     │     ├── Sticky Header (#12161E: Doc Icon, document_number + Quick Copy, vN pill,
  │     │     │     ClassificationBadge dark, Permission Badge, «بستن» button)
  │     │     ├── Underline Tab Bar (#12161E, role="tablist", 2px #F26513 active underline):
  │     │     │     ├── Tab 1: «مشخصات و فراداده»
  │     │     │     └── Tab 2: «تاریخچه نسخه‌ها» + Persian tabular-nums count pill
  │     │     ├── Scrollable Active TabPanel (#0E1116, flex-1 min-h-0 overflow-y-auto):
  │     │     │     ├── Inline Action Alert (role="alert": 500 SHA-256 / 503 AUDIT / 403 / 404)
  │     │     │     │   or Verified Download Status Banner (role="status")
  │     │     │     ├── [activeTab === "details"] Metadata Cards (#151A23):
  │     │     │     │     • Core Document Card (document_number+copy, source, Jalali date,
  │     │     │     │       current_version_number, created_at/updated_at, Q3 uploaded_by)
  │     │     │     │     • Folder Path & Locked Dark SystemTagChips (clickable AND filter)
  │     │     │     │     • Latest File Summary Card (derived from fetched versions, 0 extra calls)
  │     │     │     │     • Full Description Card + informational classification note
  │     │     │     │     • Conditional secondary «ویرایش فراداده» OR muted READ notice
  │     │     │     └── [activeTab === "versions"] Vertical Immutable Timeline:
  │     │     │           • Immutability header strip
  │     │     │           • 4 States: Skeleton Shimmer (3 cards) | Empty | Error+Retry | Timeline
  │     │     │           • Timeline nodes (right 16px rail + #1B212C latest / #151A23 historical card,
  │     │     │             SHA-256 copy w/ «کپی شد», per-version busy-locked verified download)
  │     │     └── Sticky Action Footer (#12161E, border-t #232A36, max 1 #F26513 CTA):
  │     │           • WRITE/ADMIN: Orange «+ بارگذاری نسخه جدید» + Secondary «دانلود نسخه جاری»
  │     │           • READ:        Sole Orange «دانلود نسخه جاری» (write/edit controls omitted)
  │
  └── Bridged Slice 4 Modals (z-50 — stack cleanly ABOVE open z-40 drawer):
        ├── MetadataEditModal (onSubmit updates inspectorDoc + table live)
        └── NewVersionModal   (onSubmit & 409 onRefreshRequested update inspectorDoc + versions + table live)

DocumentModals.tsx (Untouched Slice 4 forms + thin backward-compatible VersionHistoryDrawer adapter)
```

#### Key Structural & Accessibility Invariants
1. **Conditional Mounting**: `DocumentInspectorDrawer` mounts strictly when `inspectorDoc !== null`. When closed, zero dialog nodes, tablists, or `.vault-cta-orange` buttons exist in the DOM.
2. **Exact Regression Accessibility Contract**:
   - Root overlay carries `role="dialog"`, `aria-modal="true"`, and `aria-label="تاریخچه نسخه‌های سند"`.
   - Close button carries exact accessible name `"بستن"`.
   - `TopHeaderBar`'s existing `Ctrl+K` / `Cmd+K` shortcut checks `document.querySelector('[role="dialog"][aria-modal="true"]')`, so it automatically refrains from hijacking focus while the drawer is open without editing `TopHeaderBar.tsx`.
3. **Dismissal & Focus Restoration**:
   - Stores `document.activeElement as HTMLElement | null` in a ref when the drawer mounts and restores `.focus()` on unmount/close (if the trigger remains connected in the DOM).
   - Listens for `Escape` on `window` and closes only when `!hasStackedModal` (preventing `Escape` from dismissing the inspector behind an open `NewVersionModal` or `MetadataEditModal`).
   - Clicking the dimmed backdrop closes the drawer only when `!hasStackedModal` and `event.target === event.currentTarget`.
4. **Backward Compatibility in `DocumentModals.tsx`**:
   - Keeps `UploadDocumentModal`, `MetadataEditModal`, and `NewVersionModal` 100% untouched.
   - Replaces the legacy light-mode `VersionHistoryDrawer` implementation with a compact adapter forwarding to `DocumentInspectorDrawer` so any external reference to `VersionHistoryDrawer` automatically inherits dark styling without breaking TypeScript signatures.

---

### 2. Two-Tab `Underline` Structure, Smart Entry (`Q1`) & Bidirectional RTL/LTR Isolation

1. **Smart Default-Tab Routing**:
   - In `VaultDocumentsTable.tsx` (both desktop table Column 1 and mobile card header), `doc.document_number` becomes a clean accessible `<button type="button">` (`onClick={() => (onOpenDetails ? onOpenDetails(doc) : onOpenHistory(doc))}`) with subtle hover underline/accent and `.vault-focus-ring`.
   - In `VaultPanelPage.tsx`:
     - `onOpenDetails={(doc) => void handleOpenInspector(doc, "details")}` → opens on **«مشخصات و فراداده»**.
     - `onOpenHistory={(doc) => void handleOpenInspector(doc, "versions")}` → opens on **«تاریخچه نسخه‌ها»** (guaranteeing immediate DOM visibility of `original_filename` for `vault_workspace_shell.test.tsx`).
2. **Single Fetch Per Document Switch**:
   - `handleOpenInspector(doc, initialTab)` sets `inspectorDoc`, `inspectorTab`, clears prior inline action banners, and fetches `listDocumentVersions(doc.id)` once.
   - Switching tabs inside the open drawer calls `setInspectorTab(nextTab)` only — **zero** additional API calls.
3. **Strict Bidirectional (`RTL`/`LTR`) & `tabular-nums` Isolation**:
   - Every technical LTR string renders in its own explicit `<span dir="ltr">` (or `dir="ltr"` block) with `.tabular-cell` (`font-variant-numeric: tabular-nums`): `document_number`, `document_date_jalali`, Jalali `created_at`/`updated_at`, version code (`v۱`, `v۲`, …), `original_filename`, `detected_content_type`, `sha256_digest`, and 8-character `uploaded_by` short IDs.
   - Persian readable file sizes (`۲٫۴ مگابایت`, `۲,۵۱۶,۵۸۲ بایت`) are rendered as separate flex/inline items separated by `•` so mixed Persian + MIME strings never scramble in RTL (`44:22`, `44:28`).
4. **One-Click Copy & Safe Clipboard Fallback**:
   - `copyTextSafely(text)` in `inspectorFormatters.ts` tries `navigator.clipboard.writeText(text)` first, falls back safely to a temporary read-only `<textarea>` + `document.execCommand("copy")` inside `try/catch`, and if blocked returns `false` to surface a calm non-crashing Persian notice inside the drawer.
   - Successful copy toggles the specific button's state (`copiedKey`) to green «کپی شد» with `CheckIcon` for `2000ms` (cleaning up timers on unmount to avoid React state warnings in Vitest).
5. **Clean Honest `uploaded_by` (`Q3`)**:
   - `formatUploaderIdentity(uploadedBy, me.user.id)`:
     - Match → soft sky-blue badge **«شما»**.
     - Non-match → muted 8-character short ID (`uploadedBy.slice(0, 8)`, `dir="ltr"`, `font-mono tabular-cell`) paired with an optional «کپی شناسه» button that copies the full 36-character UUID. Zero raw 36-char UUIDs appear as primary text and zero `/admin/users` calls are ever issued.

---

### 3. RBAC Matrix & Sticky Footer Rules (`Q2`)

`computeInspectorCapabilities(me, document)` in `frontend/src/utils/vaultPermissions.ts` enforces the exact authorization matrix:

| Persona / Document State | Header Permission Badge | Tab 1 «ویرایش فراداده» (Secondary) | Tab 1 Read-Only Notice | Sticky Footer Primary Orange CTA (`#F26513`) | Sticky Footer Secondary Button | Total Orange CTAs in Drawer |
| --- | --- | --- | --- | --- | --- | --- |
| **`READ`-only user** (`effective_permission = "READ"`) | `فقط‌خواندنی (READ)` (muted + eye icon) | Hidden | Visible | **«دانلود نسخه جاری»** | None | **1** |
| **`WRITE`/`ADMIN` non-uploader** (`!is_super_admin && uploaded_by !== me.user.id`) | `قابل ویرایش (WRITE)` / `دسترسی کامل (ADMIN)` | Hidden | Hidden | **«+ بارگذاری نسخه جدید»** | «دانلود نسخه جاری» | **1** |
| **`WRITE`/`ADMIN` original uploader** (`uploaded_by === me.user.id`) | `قابل ویرایش (WRITE)` / `دسترسی کامل (ADMIN)` | **Visible** → `MetadataEditModal` | Hidden | **«+ بارگذاری نسخه جدید»** | «دانلود نسخه جاری» | **1** |
| **`Super Admin`** (`me.user.is_super_admin === true`) | `دسترسی کامل (ADMIN)` / `قابل ویرایش (WRITE)` | **Visible** → `MetadataEditModal` | Hidden | **«+ بارگذاری نسخه جدید»** | «دانلود نسخه جاری» | **1** |

- **Prohibited Controls Check**: Strictly `0` document-delete buttons, `0` version-delete/overwrite/rollback buttons, `0` inline file preview viewers, and `0` comment/share widgets across every role.

---

### 4. Resilience, 4 States & Live Synchronization (`VaultPanelPage.tsx`)

1. **Bug Fix — Keep Drawer Open on Version-Fetch Error**:
   - Legacy `VaultPanelPage.tsx` (`line 397`) called `setHistoryDoc(null)` on `listDocumentVersions` failure, abruptly closing the drawer.
   - Slice 3 removes `setHistoryDoc(null)` on non-`401` errors and stores the mapped Persian error in `inspectorVersionsError`, rendering the locked dark error card (`43:416`, `role="alert"`) inside «تاریخچه نسخه‌ها» with a functional «تلاش مجدد» button.
2. **Stale-Response Guard (`inspectorRequestSeqRef`)**:
   - Every `fetchInspectorVersions(docId)` call captures `const seq = ++inspectorRequestSeqRef.current;`.
   - Closing the drawer also increments `inspectorRequestSeqRef.current` so any in-flight response arriving after close or after switching to Document B is silently discarded.
3. **Per-Target Download Lock & Integrity / Audit / Auth Errors**:
   - `handleInspectorDownload(documentId, versionId?)` resolves `target = versionId ?? "current"`, ignores re-entrant clicks while `inspectorDownloadingTarget === target`, sets `inspectorDownloadingTarget = target`, and awaits `client.downloadDocument(documentId, versionId)`.
   - On `ApiClientError`:
     - `status === 401` → invokes `onUnauthorized(err.persianMessage)` immediately (dual-storage clear + dark `LoginPage`).
     - `500 INTEGRITY_VERIFICATION_FAILED`, `503 AUDIT_UNAVAILABLE`, `403`, `404`, or network error → sets `inspectorActionError` with `err.persianMessage` (displayed inside the drawer as an accessible dark `role="alert"` banner without closing the drawer or exposing tokens).
   - On success → triggers blob download, revokes object URL, sets `inspectorActionSuccess` («فایل «...» پس از راستی‌آزمایی SHA-256 آماده دانلود شد.»), and clears `inspectorDownloadingTarget` in `finally`.
4. **Live Synchronization With Bridged Slice 4 Modals**:
   - `handleMetadataEditSubmit`: captures `const updatedDoc = await client.updateDocumentMetadata(documentId, payload)`, updates `inspectorDoc` immediately if `inspectorDoc?.id === documentId`, and refreshes `loadDocuments({ page: docPage })`.
   - `handleNewVersionSubmit`: captures `const createdVersion = await client.uploadDocumentVersion(...)`, immediately patches `inspectorDoc` (`current_version_number: createdVersion.version_number`, `latest_version_id: createdVersion.id`, `updated_at: createdVersion.created_at`), triggers `fetchInspectorVersions(documentId)` in parallel with `loadDocuments({ page: docPage })`, and reconciles `inspectorDoc` from refreshed results.
   - `handleNewVersionConflictRefresh` (`onRefreshRequested` on `NewVersionModal`): reloads `loadDocuments({ page: docPage })`, and if `inspectorDoc` is open, updates `inspectorDoc` from the refreshed list (falling back to `client.getDocument(inspectorDoc.id)` if not present on the active page) and re-fetches `fetchInspectorVersions(inspectorDoc.id)`.

---

## Project Structure

### Documentation (Slice 3 — strictly inside `specs/002-vault-ui-redesign/slice-3-document-inspector/`)

```text
specs/002-vault-ui-redesign/slice-3-document-inspector/
├── spec.md          # Clarified Slice 3 specification (complete — read-only)
├── plan.md          # This file (Plan phase output)
├── research.md      # Phase 0 technical research & design decision log
├── data-model.md    # Phase 1 UI state models, prop contracts & state transitions
└── quickstart.md    # Phase 1 automated & visual validation guide
```

### Target Source Code Map (`frontend/` — Planned for Implementation Phase; Zero Edits in Plan Phase)

```text
# LOCKED / UNCHANGED (Zero modifications permitted)
backend/                                                        # UNCHANGED
deploy/                                                         # UNCHANGED (including deploy/frontend.Dockerfile)
specs/001-core-archival-vault/                                  # UNCHANGED
specs/002-vault-ui-redesign/{spec,plan,tasks,research,data-model,quickstart}.md  # UNCHANGED (Slice 1)
specs/002-vault-ui-redesign/slice-2-vault-workspace/            # UNCHANGED (Slice 2)
frontend/package.json                                           # UNCHANGED (0 new npm packages)
frontend/package-lock.json                                      # UNCHANGED
frontend/tailwind.config.ts                                     # UNCHANGED (36 tokens already mapped)
frontend/src/index.css                                          # UNCHANGED (36 tokens + shimmer/focus/cta already defined)
frontend/src/api/client.ts                                      # UNCHANGED (v0.1.0 API contracts untouched)
frontend/src/auth/tokenStorage.ts                               # UNCHANGED
frontend/src/hooks/useMediaQuery.ts                             # UNCHANGED
frontend/src/App.tsx                                            # UNCHANGED
frontend/src/components/TopHeaderBar.tsx                        # UNCHANGED (Ctrl+K dialog guard already active)
frontend/src/components/ClassificationBadge.tsx                 # UNCHANGED (variant="dark" already supported)
frontend/src/components/SystemTagChips.tsx                      # UNCHANGED (variant="dark" already supported)
frontend/src/pages/LoginPage.tsx                                # UNCHANGED (Slice 1)
frontend/src/pages/GroupAdminPage.tsx                           # UNCHANGED (Slice 5)
frontend/src/pages/SuperAdminPage.tsx                           # UNCHANGED (Slice 5)
frontend/src/__tests__/persian_jalali.test.ts                   # UNCHANGED (7 tests — must remain green)
frontend/src/__tests__/vault_panel.test.tsx                     # UNCHANGED (4 tests — must remain green)
frontend/src/__tests__/login_page.test.tsx                      # UNCHANGED (11 tests — must remain green)
frontend/src/__tests__/vault_workspace_shell.test.tsx           # UNCHANGED (16 tests — must remain green)

# NEW FILES (Slice 3 Implementation Phase)
frontend/src/utils/inspectorFormatters.ts                       # NEW: pure Q3 uploader, Persian file size, folder path & safe clipboard helpers
frontend/src/components/DocumentInspectorDrawer.tsx             # NEW: dark RTL 2-tab slide-over Document Inspector & Version History Drawer
frontend/src/__tests__/document_inspector_drawer.test.tsx       # NEW: dedicated Slice 3 automated verification suite

# MODIFIED FILES (Slice 3 Implementation Phase)
frontend/src/utils/vaultPermissions.ts                          # MODIFIED (additive): export computeInspectorCapabilities() pure RBAC helper
frontend/src/components/WorkspaceIcons.tsx                      # MODIFIED (additive): add inline SVG CopyIcon & SpinnerIcon (0 npm packages)
frontend/src/components/VaultDocumentsTable.tsx                 # MODIFIED (minimal): clickable document_number button -> onOpenDetails (desktop & mobile)
frontend/src/components/DocumentModals.tsx                      # MODIFIED (minimal): thin backward-compatible VersionHistoryDrawer adapter; Slice 4 modals untouched
frontend/src/pages/VaultPanelPage.tsx                           # MODIFIED: wire DocumentInspectorDrawer, smart default tab, requestSeqRef, error-keep-open, download lock, live modal sync
```

**Structure Decision**: Extracting `DocumentInspectorDrawer.tsx` and `inspectorFormatters.ts` as cohesive modules keeps Slice 3 isolated from deferred Slice 4 modals while touching only the minimum necessary wiring in `VaultDocumentsTable.tsx`, `VaultPanelPage.tsx`, `vaultPermissions.ts`, `WorkspaceIcons.tsx`, and `DocumentModals.tsx`.

---

## Testing & Verification Strategy

### 1. New Automated Test Suite (`frontend/src/__tests__/document_inspector_drawer.test.tsx`)

Independent comprehensive test coverage spanning all Slice 3 requirements (`US1`–`US5`, `FR-001`–`FR-011`, `SC-001`–`SC-006`):

1. **Smart Default-Tab Entry, Tab Switching & Zero Duplicate Fetches (`US1`, `US2`, `Q1`)**:
   - Clicking `document_number` in `VaultDocumentsTable` (desktop and mobile card) opens `role="dialog"` («تاریخچه نسخه‌های سند») directly on **«مشخصات و فراداده»** (`aria-selected="true"`, `2px` `#F26513` underline).
   - Clicking «نسخه‌ها» opens directly on **«تاریخچه نسخه‌ها»** with `original_filename` immediately visible.
   - Switching back and forth between both tabs does **not** issue duplicate `listDocumentVersions` calls.
   - Verifies `480px` desktop panel class (`sm:w-[480px]`), `100%` mobile width (`w-full`), conditional unmounting when closed, dismissal via «بستن», dimmed backdrop click, and `Escape` key, focus restoration to the invoking control, and `Ctrl+K` focus non-hijack while open.
2. **Honest Metadata, Bidirectional Isolation, `Q3` Uploader & One-Click Copy (`US1`, `US2`, `FR-005`, `FR-006`, `FR-008`)**:
   - Verifies every real `DocumentResponse` and `DocumentVersionResponse` field in Persian RTL with `.tabular-cell` and `dir="ltr"` on Jalali dates, MIME types, version badges, and `SHA-256` digests; confirms muted fallback «توضیحی ثبت نشده است» when `description` is `null`; verifies clickable locked dark `SystemTagChips` add to workspace `AND` filter with zero tag edit/delete controls.
   - Verifies `Q3` `uploaded_by` rendering: «شما» when `uploaded_by === me.user.id`; muted 8-char short ID + «کپی شناسه» copying full 36-char UUID when different; asserts raw 36-char UUID never renders as primary text and `listUsers` (`/admin/users`) is never called.
   - Verifies one-click copy on `document_number` and 64-character `sha256_digest` showing transient green «کپی شد», plus graceful fallback notice when `navigator.clipboard` rejects or is absent.
3. **Strict Single-Orange-CTA Sticky Footer & 4-Persona RBAC Matrix (`US3`, `Q2`, `FR-007`)**:
   - `READ`-only user: «+ بارگذاری نسخه جدید» and «ویرایش فراداده» absent; header displays «فقط‌خواندنی (READ)»; Sticky Footer elevates «دانلود نسخه جاری» as the sole `.vault-cta-orange` (`data-primary-cta="true"`) button (`count === 1`).
   - `WRITE` non-uploader: Sticky Footer has orange «+ بارگذاری نسخه جدید» (`count === 1`) + secondary «دانلود نسخه جاری»; Tab 1 omits «ویرایش فراداده».
   - `WRITE` original uploader: Sticky Footer has orange «+ بارگذاری نسخه جدید» (`count === 1`) + secondary «دانلود نسخه جاری»; Tab 1 renders secondary dark «ویرایش فراداده».
   - `Super Admin`: Can edit metadata on any document, retains single orange CTA in Sticky Footer, and still sees **zero** delete/rollback/preview buttons.
4. **Resilience, 4 States, Integrity/Audit/Auth Errors & Stale-Response Guard (`US4`, `FR-009`)**:
   - **Loading**: `3` dark `Skeleton Shimmer` cards (`aria-busy="true"`) while `listDocumentVersions` is pending, with Tab 1 metadata remaining accessible.
   - **Normal**: Newest-first vertical timeline highlighting latest version (`#1B212C` + «نسخه فعلی») vs historical versions (`#151A23`).
   - **Empty**: `items: []` renders «نسخه‌ای برای این سند ثبت نشده است.» cleanly.
   - **Version Fetch Error & Retry**: Rejecting `listDocumentVersions` keeps the drawer **open**, displays dark `role="alert"`, and clicking «تلاش مجدد» re-fetches and recovers.
   - **Per-Target Download Lock & Errors**: In-flight download locks only the clicked button («در حال راستی‌آزمایی و دانلود...»), blocks duplicate concurrent clicks, and renders inline dark `role="alert"` inside the open drawer on `500 INTEGRITY_VERIFICATION_FAILED` and `503 AUDIT_UNAVAILABLE`.
   - **`401 Unauthorized`**: Triggers immediate dual-storage credential clearing (`sessionStorage` + `localStorage` + RAM) and transitions cleanly to dark `LoginPage`.
   - **Stale-Response Guard**: Rapidly opening Document A (slow) then Document B (fast) discards Document A's late response so Document B's version history is never overwritten.
5. **Stacked Child Modal Precedence & Live Post-Mutation Sync (`US3`, `FR-007`)**:
   - Opening `MetadataEditModal` or `NewVersionModal` from the open inspector sets `hasStackedModal = true` so `Escape` does not close the drawer underneath.
   - Completing `MetadataEditModal` immediately updates the open inspector's header & Tab 1 fields and refreshes the table.
   - Completing `NewVersionModal` immediately updates `current_version_number` and re-fetches `listDocumentVersions` so the new version appears at the top marked «نسخه فعلی».
   - Recovering from `409 VERSION_CONFLICT` via «بارگذاری مجدد فهرست اسناد» refreshes both the table and the open inspector.

### 2. Full Non-Regression Gate (`SC-006`)
- `npm run typecheck` → `0` errors.
- `npm run test -- --run` → **38/38** existing tests pass **100% unmodified** (`7` `persian_jalali.test.ts` + `4` `vault_panel.test.tsx` + `11` `login_page.test.tsx` + `16` `vault_workspace_shell.test.tsx`) + all new Slice 3 tests in `document_inspector_drawer.test.tsx`.
- `npm run build` → clean 100% offline production bundle with zero external URLs.
