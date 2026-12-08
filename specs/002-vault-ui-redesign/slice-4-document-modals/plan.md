# Implementation Plan: Archival Vault UI Redesign — Slice 4: Document Modals (Upload, New Version & Metadata Edit)

**Branch**: `002-vault-ui-redesign` | **Date**: 2026-12-08 | **Spec**: [spec.md](spec.md)

**Input**: Locked feature specification `specs/002-vault-ui-redesign/slice-4-document-modals/spec.md` with finalized decisions **`Q1 = A`** (`UploadDocumentModal` sole primary orange CTA label **«ثبت و بارگذاری»**), **`Q2 = A`** (`NewVersionModal` live in-modal `409 VERSION_CONFLICT` recovery keeping the modal open and selected file preserved while upgrading `expected_version`), and **`Q3 = A`** (consistent dark LTR `tabular-nums` Solar Hijri text input with `CalendarIcon`, `placeholder="1403/06/15"`, and live strict leap-year validation via `parseJalaliDate`), together with the approved Slice 4 interactive visual Design Lock preview.

---

## Summary

Slice 4 of `002-vault-ui-redesign` upgrades the three remaining legacy light-mode document workflow dialogs inside `frontend/src/components/DocumentModals.tsx`—**`UploadDocumentModal`** («بارگذاری سند جدید»), **`NewVersionModal`** («ثبت نسخه جدید سند»), and **`MetadataEditModal`** («ویرایش فراداده سند»)—to calm, eye-strain-free dark Persian RTL archival modals built strictly on the **36 existing `Vault Dark Tokens`**.

Key architectural pillars of Slice 4:

- **Shared `z-50` Dark Modal Shell (`DarkModalShell.tsx`)**: Standardizes conditional DOM mounting at layer `z-50` over a dark translucent backdrop (`bg-[#050609]/70`) cleanly above Slice 3's `z-40` `DocumentInspectorDrawer`; sticky `#12161E` header, independently scrollable `#0E1116` body, and sticky `#12161E` footer obeying the strict **maximum-one-orange-CTA (`#F26513`)** rule beside a secondary dark «انصراف» button; full `submitting` lock blocking duplicate submits, `Escape`, and backdrop dismissal; `document`-level `Escape` precedence paired with `hasStackedModal` on the drawer; safe keyboard focus restoration; and zero horizontal overflow down to `320px`.
- **Reusable Dark Form Primitives (`DarkFileDropzone.tsx`, `DarkJalaliDateInput.tsx`, `modalValidation.ts`)**: Delivers an interactive dark Drag & Drop + click-to-browse single-file zone showing LTR-isolated filename, MIME type, and Persian `tabular-nums` file size (`formatPersianFileSize`) with «تغییر فایل» / «حذف فایل» (input reset) and multi-file/non-file drag hardening; a consistent dark LTR `tabular-nums` Jalali date input (`Q3 = A`) with `CalendarIcon` and live strict leap-year validation (`parseJalaliDate`); and pure pre-flight validation aligned 1:1 with `v0.1.0` backend rules (`150` / `255` / `4000` limits, non-blank enforcement, `document_date_calendar: "jalali"`).
- **Faithful `v0.1.0` Workflows (`Q1 = A`, `Q2 = A`, `Q3 = A`)**:
  - **`UploadDocumentModal`**: Required «پوشه مقصد *» dark `<select>` from `writableFolders` at vault root vs. fixed dark active-folder badge inside a writable folder; Drag & Drop «فایل سند *»; real `v0.1.0` metadata fields; sole orange CTA **«ثبت و بارگذاری»**.
  - **`NewVersionModal`**: Sticky header displaying `document_number` and `v{expected_version}` (`tabular-nums`); Drag & Drop «فایل نسخه جدید *»; automatic `expected_version` submission; complete **`409 VERSION_CONFLICT`** dark amber recovery banner with **«بارگذاری مجدد فهرست اسناد»** that synchronizes workspace table and open inspector while **keeping the modal open**, preserving the selected file, dynamically advancing `expected_version`, and displaying a semantic green confirmation banner for immediate one-click retry via **«ثبت نسخه جدید»**.
  - **`MetadataEditModal`**: Strict 5-field `PATCH .../metadata` (`extra="forbid"`) form with `DarkJalaliDateInput` (`Q3 = A`) and dark `ClassificationSelect`, paired with a locked read-only dark `SystemTagChips` card (zero tag add/edit/delete controls) and sole orange CTA **«ذخیره تغییرات»**.
- **End-to-End Error Resilience, `401` Dual-Storage Clear & 50-Test Non-Regression**: Transparently handles `403`, `404`, `409`, `413`, `415`, `422`, `503 AUDIT_UNAVAILABLE`, and network failures inside an accessible dark `role="alert"` without clearing user inputs or selected files; wires `onUnauthorized` across all three modals and `VaultPanelPage.tsx` mutation/refresh paths to immediately clear `sessionStorage`, `localStorage`, and RAM fallback on `401`; preserves the backward-compatible `VersionHistoryDrawer` export in `DocumentModals.tsx` untouched; and keeps all **50 existing automated tests** passing completely unmodified alongside a dedicated new Slice 4 test suite (`frontend/src/__tests__/document_modals.test.tsx`).

---

## Locked Visual Design Mapping (Exclusive Consumption of 36 Existing `Vault Dark Tokens`)

All surfaces, borders, text hierarchy, interactive dropzones, semantic alerts, and buttons in Slice 4 consume **exclusively** the 36 existing CSS custom properties already declared in `frontend/src/index.css` and mapped in `frontend/tailwind.config.ts` (**zero** new variables, **zero** edits to `index.css` or `tailwind.config.ts`):

| Slice 4 Visual Role | Locked Value | Existing CSS Custom Property (`--vault-*`) | Usage & Governance Rule |
| --- | --- | --- | --- |
| Modal Dialog Body Surface | `#0E1116` | `--vault-surface-primary` | Main dialog container & scrollable form body background |
| Sticky Header & Sticky Action Footer | `#12161E` | `--vault-surface-table-header` | Pinned top title bar & pinned bottom action bar framing scrollable content |
| Inputs, `<select>`, `<textarea>`, Dropzone Idle, Locked Tags Card, Secondary Buttons | `#151A23` | `--vault-surface-elevated` | Elevated dark interactive surfaces & read-only context cards |
| Selected-File Pill/Card Emphasis, Secondary Button Hover, Header Version Pill | `#1B212C` | `--vault-surface-active-pill` | Hover state for «انصراف» / «بستن» / «تغییر فایل» & selected file/version badges |
| Hairline Borders, Dropzone Dashed Border, Header/Footer Dividers | `#232A36` | `--vault-border-divider` | Crisp `1px` structural borders & dashed dropzone outline |
| Primary Text (Titles, Field Values, Selected Filename, Primary CTA Text) | `#F1F5F9` | `--vault-workspace-text-primary` | `WCAG AA+` primary readability on dark surfaces |
| Secondary Text (Field Labels, MIME Type, Sizes, Subtitles, «انصراف» / «بستن») | `#94A3B8` | `--vault-workspace-text-secondary` | `WCAG AA` secondary hierarchy |
| Muted Text (Placeholders, Policy Hints, Character Counters, Informational Notes) | `#64748B` | `--vault-workspace-text-muted` | Quiet helper guidance without competing with inputs |
| Signature Orange Accent (Sole Footer CTA, Active Drag-Over Highlight, Focus Ring) | `#F26513` / `#EA580C` / `rgba(242,101,19,0.10)` | `--vault-accent-orange-start`, `--vault-accent-orange-end`, `--vault-accent-orange-tint-10` | Strictly capped at **1** `#F26513` CTA button per modal (`.vault-cta-orange`) + active drag-over dropzone border/tint + `.vault-focus-ring` |
| Semantic Success (Conflict-Sync Ready Banner, Valid Confirmation Accent) | `#22C55E` / `rgba(34,197,94,0.12)` | `--vault-semantic-success`, `--vault-semantic-success-tint` | Calm `role="status"` confirmation after `409` sync (`Q2 = A`) |
| Semantic Info (Active Folder Badge Accent, Version Context Pill) | `#38BDF8` / `rgba(56,189,248,0.12)` | `--vault-semantic-info`, `--vault-semantic-info-tint` | Informational non-CTA badges |
| Semantic Warning (`409 VERSION_CONFLICT` Alert, Size/Empty File Advisory) | `#F59E0B` / `rgba(245,158,11,0.12)` | `--vault-semantic-warning`, `--vault-semantic-warning-tint` | Prominent dark amber `409 VERSION_CONFLICT` `role="alert"` & recovery strip |
| Semantic Danger (`413`/`415`/`422`/`403`/`404`/`503`/Network/Validation Alerts) | `#EF4444` / `rgba(239,68,68,0.12)` / `#7F1D1D` / `#FCA5A5` | `--vault-semantic-danger`, `--vault-semantic-danger-tint`, `--vault-error-border`, `--vault-error-text` | High-contrast accessible dark `role="alert"` banners & invalid Jalali field border |

### Locked Layout Geometry, Spacing & Typography Rules
- **Backdrop & Layering**: `fixed inset-0 z-50 flex items-center justify-center bg-[#050609]/70 p-3 sm:p-4` (cleanly above Slice 3 `z-40` `DocumentInspectorDrawer`).
- **Bounded Dialog Container**: `flex max-h-[calc(100dvh-24px)] sm:max-h-[calc(100dvh-32px)] w-full flex-col overflow-hidden rounded-[16px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)] shadow-[0_24px_56px_-8px_rgba(0,0,0,0.72)]` (`max-w-[540px]` for Upload & Metadata Edit; `max-w-[480px]` for New Version).
- **Sticky Header**: `shrink-0 border-b border-[var(--vault-border-divider)] bg-[var(--vault-surface-table-header)] px-4 py-3.5 sm:px-5 sm:py-4`.
- **Scrollable Body**: `min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-4 py-4 sm:px-5 sm:py-5`.
- **Sticky Footer**: `shrink-0 border-t border-[var(--vault-border-divider)] bg-[var(--vault-surface-table-header)] px-4 py-3 sm:px-5 sm:py-3.5` with `flex flex-wrap items-center justify-end gap-2.5` (cleanly fitting down to `320px` with zero horizontal overflow).
- **Typography & Bidirectional Isolation**: Self-hosted offline `Vazirmatn` font (`dir="rtl"`, `lang="fa"` inherited); `tabular-cell` (`font-variant-numeric: tabular-nums`) on document numbers, version badges (`v۱`, `v۲`, …), Jalali dates, character counters, and Persian file sizes; explicit `dir="ltr"` on Jalali inputs, filenames, MIME types, and `vN` tokens.

---

## Technical Context

**Language/Version**: TypeScript `5.5.4` (`strict: true`, `noUnusedLocals: true`, `noUnusedParameters: true`) + React `18.3.1`

**Primary Dependencies**: Tailwind CSS `3.4.10`, Vite `5.4.2`, `@fontsource/vazirmatn` `^5.3.0` (bundled offline), `jalaali-js` `^1.2.8` — **zero new `npm` packages** (`frontend/package.json` and `frontend/package-lock.json` remain 100% untouched).

**Storage**: Zero new client or server storage keys. Reuses Slice 1's `tokenStorage.ts` indirectly via `VaultPanelPage`'s `onUnauthorized` dual-storage clearing callback (`sessionStorage`, `localStorage`, and RAM fallback).

**Testing**: Vitest `2.0.5` + `@testing-library/react` `16.0.0` + `@testing-library/user-event` `14.5.2` + `@testing-library/jest-dom` `6.4.8` + `jsdom` `24.1.1`; plus `npm run typecheck` and offline `npm run build`.

**Target Platform**: Evergreen desktop (`1024px`–`1440px+`), tablet (`640px`–`1023px`), and mobile (`320px`–`639px`) browsers served by the untouched non-root Nginx container (`deploy/frontend.Dockerfile`) in 100% offline/intranet environments.

**Project Type**: Frontend-only vertical UI redesign slice strictly scoped under `frontend/src/`.

**Constraints**:
- Zero modifications to `backend/`, database schema, `deploy/` (`deploy/frontend.Dockerfile`), `frontend/package.json`, `frontend/package-lock.json`, `frontend/src/index.css`, `frontend/tailwind.config.ts`, `frontend/src/api/client.ts`, `specs/001-core-archival-vault/`, closed Slices 1–3 specifications, or any of the **50 existing automated tests**.
- Exclusive use of the **36 existing `Vault Dark Tokens`**, offline `Vazirmatn`, and self-contained inline SVG icons.
- Zero fabricated fields and strictly zero prohibited operations (no delete, rollback, overwrite, manual tag editing, inline file preview, bulk multi-file upload, or `/admin/users` lookups).
- Strict maximum-one-orange-CTA (`#F26513`) rule inside each modal dialog.
- Backward-compatible `VersionHistoryDrawer` adapter in `frontend/src/components/DocumentModals.tsx` remains 100% intact.

---

## Constitution Check

*GATE: Evaluated pre-design and re-verified post-Phase 1 design against `.specify/memory/constitution.md` (`v1.1.0`).*

| Principle | Gate Requirement | Status | Verification Evidence |
| --- | --- | --- | --- |
| **I. Complete Architectural Independence** | Custom standalone archival frontend using open standards, free of any off-the-shelf archiving platform core or external third-party product dependencies. | **PASS** | 100% custom React + TypeScript + Tailwind modal components (`DarkModalShell`, `DarkFileDropzone`, `DarkJalaliDateInput`, `DocumentModals`, `modalValidation`) and inline SVG icons in `WorkspaceIcons.tsx`. |
| **II. System Isolation, Contract Boundaries & Data Lifecycle Integrity** | Zero backend, DB, or container changes; strict communication through unchanged `/api/v1/*` contracts; preserves version immutability and optimistic locking (`expected_version`). | **PASS** | `backend/`, database migrations/triggers, `deploy/frontend.Dockerfile`, and `frontend/src/api/client.ts` remain 100% untouched. Maps 1:1 to `POST /folders/{folder_id}/documents`, `POST /documents/{document_id}/versions` (`expected_version` + `409 VERSION_CONFLICT` recovery), and `PATCH /documents/{document_id}/metadata` (`extra="forbid"`). |
| **III. Standard, Stable & Lock-In-Free Stack** | Open-standard stack with zero unjustified dependencies or bloat. | **PASS** | Reuses 100% of existing dependencies (`React`, `TypeScript`, `Tailwind CSS`, `jalaali-js`, offline `@fontsource/vazirmatn`) and the **36 existing `Vault Dark Tokens`**; adds **0** `npm` packages and **0** external CDN links (`package.json`, `package-lock.json`, `index.css`, and `tailwind.config.ts` untouched). |
| **IV. Enterprise Security, Authentication & Auditability (NON-NEGOTIABLE)** | Strict input validation, server-side RBAC enforcement, Default Deny, zero hardcoded secrets, fail-closed `503 AUDIT_UNAVAILABLE` handling, safe `401` dual-storage clearing, zero sensitive token leakage. | **PASS** | Pre-flight validation enforces non-blank fields, backend max lengths, and strict Jalali leap years while server enforces RBAC, single-group isolation, real content inspection (`415`), size ceiling (`413`), and fail-closed audit logging (`503 AUDIT_UNAVAILABLE`). Every modal wires `onUnauthorized` so `401` immediately clears `sessionStorage`, `localStorage`, and RAM fallback without echoing tokens in alerts. |
| **V. Strict Spec-Driven Development (NON-NEGOTIABLE)** | Full 1:1 traceability to locked `spec.md` (`FR-001`–`FR-010`, `SC-001`–`SC-005`, `Q1=A`, `Q2=A`, `Q3=A`) and approved Design Lock preview; zero scope creep into Slice 5 admin panels. | **PASS** | Every component, label, state transition, validation rule, and color token traces directly to approved Slice 4 requirements; Group Admin and Super Admin panels remain untouched for Slice 5; backward-compatible `VersionHistoryDrawer` adapter remains untouched. |
| **VI. Incremental Execution & Mandatory Testing** | Dedicated automated verification for every new Slice 4 capability alongside 100% non-regression across all 50 existing tests. | **PASS** | New `frontend/src/__tests__/document_modals.test.tsx` thoroughly verifies all 3 modals, Drag & Drop, Jalali leap-year validation, full `409` live recovery, `413`/`415`/`422`/`503`/`401`/network errors, submit lock, `z-50` over `z-40` stacking, and `320px` responsiveness while all **50 existing tests** across all 5 test files remain unmodified and green. |
| **VII. Code Transparency & Synchronized Documentation** | Clean modular architecture with rationale comments for non-obvious behavior (`document`-level `Escape` precedence, `<fieldset>` submit lock, `409` version reconciliation), plus synchronized `PROJECT_STATE.md` upon implementation commits. | **PASS** | Clear separation across `DarkModalShell.tsx`, `DarkFileDropzone.tsx`, `DarkJalaliDateInput.tsx`, `modalValidation.ts`, `DocumentModals.tsx`, and `VaultPanelPage.tsx`. |

**Gate Decision**: **PASSED** (both pre-design and post-Phase 1) — Zero Constitution violations; zero complexity waivers required.

---

## Architecture & Design Decisions

### 1. Component & Module Architecture

```text
VaultPanelPage.tsx (Modal state, 401 onUnauthorized wiring, live table + inspector sync, Q2=A conflict refresh)
  │
  ├── DocumentInspectorDrawer.tsx (z-40, untouched; receives hasStackedModal={Boolean(showUploadModal || editingDoc || versioningDoc)})
  │
  └── DocumentModals.tsx (z-50 exports: UploadDocumentModal, NewVersionModal, MetadataEditModal + untouched VersionHistoryDrawer adapter)
        ├── DarkModalShell.tsx        (Shared z-50 backdrop, sticky header/footer, single orange CTA, <form> + <fieldset> submit lock, document Escape, focus restore)
        ├── DarkFileDropzone.tsx      (Shared dark Drag & Drop + sr-only <input type="file">, RTL/LTR file summary card, replace/clear with input reset)
        ├── DarkJalaliDateInput.tsx   (Shared Q3=A dark LTR tabular-nums Solar Hijri input + CalendarIcon + live leap-year parseJalaliDate feedback)
        ├── modalValidation.ts        (Pure v0.1.0 field validation, length limits, error classification, safe Persian error resolution)
        ├── ClassificationBadge.tsx   (Untouched — consumes ClassificationSelect variant="dark")
        ├── SystemTagChips.tsx        (Untouched — consumes SystemTagChips variant="dark" read-only)
        ├── inspectorFormatters.ts    (Untouched — reuses formatPersianFileSize)
        └── WorkspaceIcons.tsx        (Additive UploadCloudIcon + existing CalendarIcon, FolderIcon, LockIcon, CloseIcon, SpinnerIcon, ErrorAlertIcon, RefreshIcon, CheckIcon)
```

### 2. Shared `z-50` Dark Modal Shell (`DarkModalShell.tsx`)

- **Conditional Mounting**: Each modal renders in the DOM strictly when its controlling state in `VaultPanelPage` (`showUploadModal`, `editingDoc`, `versioningDoc`) is truthy—ensuring zero stray `[role="dialog"]` or `.vault-cta-orange` nodes when closed.
- **Sticky Chrome & Internal Scroll**:
  - Outer overlay: `fixed inset-0 z-50 flex items-center justify-center bg-[#050609]/70 p-3 sm:p-4` carrying `role="dialog"`, `aria-modal="true"`, and exact `aria-label`.
  - Inner panel: `flex max-h-[calc(100dvh-24px)] sm:max-h-[calc(100dvh-32px)] w-full flex-col overflow-hidden rounded-[16px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)]`.
  - Sticky `#12161E` header stays pinned at top; `<form noValidate onSubmit={onSubmit} className="flex min-h-0 flex-1 flex-col overflow-hidden">` wraps the scrollable `#0E1116` body (`min-h-0 flex-1 overflow-y-auto overflow-x-hidden`) and the sticky `#12161E` footer so both `Enter`-key submission and sticky CTA clicking work identically across browsers and `jsdom`.
- **Single Orange CTA Rule**: The sticky footer renders strictly **one** `.vault-cta-orange` button (`data-primary-cta="true"`, `type="submit"`) paired with a secondary dark «انصراف» button (`#151A23` surface, `#232A36` border, `#1B212C` hover). Header «بستن», dropzone «انتخاب فایل» / «تغییر فایل» / «حذف فایل», and conflict «بارگذاری مجدد فهرست اسناد» never use `.vault-cta-orange`.
- **Submit-Lock Safety (`busy = submitting || refreshing`)**:
  - `<fieldset disabled={busy} className="min-w-0 space-y-4">` disables every descendant input, `<select>` (including untouched `ClassificationSelect`), `<textarea>`, and dropzone button during in-flight API calls.
  - Primary CTA enters `disabled={busy}`, `aria-busy={busy}`, rendering `<SpinnerIcon />` + Persian in-flight label.
  - Secondary «انصراف», header «بستن», backdrop click, and `Escape` are all blocked while `busy === true`.
  - Each modal also maintains a synchronous `submittingRef` guard preventing duplicate invocations from rapid double-clicks or double-Enter before React state re-renders.
- **Layered `Escape` Precedence & `Ctrl+K` Safety**:
  - `DarkModalShell` registers `document.addEventListener("keydown", ...)` (bubbling before `window` where `DocumentInspectorDrawer` listens). On `Escape`, it calls `event.preventDefault()` and `event.stopPropagation()`, closing ONLY the top `z-50` modal when `!busy` and keeping `z-40` `DocumentInspectorDrawer` open underneath.
  - Simultaneously, `VaultPanelPage` passes `hasStackedModal={Boolean(showUploadModal || editingDoc || versioningDoc)}` to `DocumentInspectorDrawer` as defense-in-depth, and `document`-level attachment preserves 100% compatibility with unmodified Slice 3 regression test `document_inspector_drawer.test.tsx:890,907` (see `research.md` Decision 3).
  - `TopHeaderBar`'s existing `[role="dialog"][aria-modal="true"]` check automatically blocks `Ctrl+K` / `Cmd+K` while any modal is open.
- **Safe Focus Restoration & `320px` Responsiveness**:
  - Captures `document.activeElement` on mount, focuses the dialog panel (`tabIndex={-1}`, `outline-none`) when focus is outside, and safely restores focus on unmount only if `previousEl.isConnected`.
  - All grid rows collapse to `grid-cols-1` below `640px` (`sm:grid-cols-2`), text/filenames use `min-w-0 truncate` with `title` tooltips, and `<fieldset>` uses `min-w-0` so zero horizontal overflow occurs down to `320px`.

### 3. Detailed Design of the Three Modals (`Q1 = A`, `Q2 = A`, `Q3 = A`)

#### Modal 1: `UploadDocumentModal` (`aria-label="بارگذاری سند جدید"`)
1. **Destination Folder Scoping (`FR-005`)**:
   - **Root mode** (`!folderId && writableFolders?.length > 0`): renders required dark `<select id="upload-destination-folder">` labeled **«پوشه مقصد *»** populated strictly from `writableFolders` (`option` styled dark `#151A23` / `#F1F5F9`).
   - **Active writable folder mode** (`folderId` provided): renders a fixed dark read-only destination badge card showing `<FolderIcon />` and `folderName` (`truncate` + full `title`), zero unnecessary dropdown friction.
2. **Dark Interactive Drag & Drop Zone (`DarkFileDropzone`)**:
   - Connected to `<label htmlFor="upload-file">فایل سند *</label>` + `sr-only` `<input id="upload-file" type="file" />`.
   - Active drag-over highlights with `#F26513` border and `10%` orange tint; multi-file drop deterministically picks `files[0]`; non-file drag/drop never corrupts state.
   - Selected-file summary card shows filename (`dir="ltr"`, truncated + `title`), MIME type (`dir="ltr"` monospace when available), Persian `tabular-nums` size (`formatPersianFileSize`), non-blocking advisory note on `0`-byte or `> 50 MB` files, and non-orange **«تغییر فایل»** + **«حذف فایل»** (resetting `input.value = ""`).
   - Selecting a replacement file clears stale file-related error banners cleanly.
3. **Real `v0.1.0` Archival Metadata Fields**:
   - **«شماره سند *»** (`id="upload-doc-number"`, non-blank, `maxLength={150}`, `tabular-cell`).
   - **«تاریخ سند (شمسی) *»** (`DarkJalaliDateInput`, `id="upload-doc-date"`, default `"1403/01/01"`, `dir="ltr"`, `tabular-cell`, `CalendarIcon`, `placeholder="1403/06/15"`, live leap-year validation via `parseJalaliDate` per `Q3 = A`).
   - **«مرجع / مبدا سند *»** (`id="upload-doc-source"`, non-blank, `maxLength={255}`).
   - **«سطح طبقه‌بندی (اطلاع‌رسانی) *»** (`ClassificationSelect` `id="upload-doc-classification"`, `variant="dark"`, default `"INTERNAL"`, accompanied by informational-only clarification text).
   - **«توضیحات (اختیاری)»** (`id="upload-doc-desc"`, `<textarea rows={3} maxLength={4000}>`, live Persian `tabular-nums` character counter).
4. **Sticky Footer CTA (`Q1 = A`)**: Sole orange `#F26513` button **«ثبت و بارگذاری»** (busy: «در حال بارگذاری...») beside secondary dark **«انصراف»**.

#### Modal 2: `NewVersionModal` (`aria-label="ثبت نسخه جدید سند"`)
1. **Sticky Header Context Summary**:
   - Displays title «ثبت نسخه جدید تغییرناپذیر», `document.document_number` (`dir="ltr"`, `tabular-cell`, truncated + tooltip), and the active `expected_version` pill `v{toPersianDigits(effectiveExpectedVersion)}` (`dir="ltr"`, `tabular-cell`) so users immediately see the optimistic-concurrency baseline.
2. **Dark Interactive Drag & Drop Zone (`DarkFileDropzone`)**:
   - Connected to `<label htmlFor="new-version-file">فایل نسخه جدید *</label>` + `sr-only` `<input id="new-version-file" type="file" />`.
   - Identical Drag & Drop, selected-file metadata card, replace/clear with input reset, and immutability guidance («نسخه‌های ثبت‌شده تغییرناپذیر هستند و جایگزین نسخه‌های قبلی نمی‌شوند.»).
3. **Automatic `expected_version` & Live `409 VERSION_CONFLICT` In-Modal Recovery (`Q2 = A`)**:
   - Submits `onSubmit(document.id, file, effectiveExpectedVersion)` (`POST /api/v1/documents/{document_id}/versions`).
   - On `409 VERSION_CONFLICT`: keeps modal open, preserves selected `file` intact, unlocks `submitting`, and renders a prominent dark amber `role="alert"` (`border-[#F59E0B]/40 bg-[var(--vault-semantic-warning-tint)]`) displaying `VERSION_CONFLICT`, `conflictError.persianMessage`, `tabular-nums` expected vs. current server version pills, and the recovery button **«بارگذاری مجدد فهرست اسناد»** (non-orange amber-accented dark button).
   - Clicking **«بارگذاری مجدد فهرست اسناد»**:
     - Enters `refreshing = true` (`busy = true`), calls `onRefreshRequested()`.
     - `VaultPanelPage` reloads the documents table, fetches/resolves the latest `DocumentResponse`, updates `versioningDoc` AND any open `inspectorDoc` + `listDocumentVersions`, and returns the latest `current_version_number`.
     - `NewVersionModal` **stays open**, preserves the selected `file`, upgrades `effectiveExpectedVersion` to the latest server version (updating the header badge live), clears `conflictError`, and displays a semantic green `role="status"` banner:
       **«نسخه جاری به v{n} همگام‌سازی شد؛ اکنون می‌توانید فایل انتخاب‌شده را ثبت کنید.»**
     - User clicks the sole orange CTA **«ثبت نسخه جدید»** once to complete registration without re-picking the file.
4. **Sticky Footer CTA**: Sole orange `#F26513` button **«ثبت نسخه جدید»** (busy: «در حال ثبت...») beside secondary dark **«انصراف»**.

#### Modal 3: `MetadataEditModal` (`aria-label="ویرایش فراداده سند"`)
1. **Sticky Header Context**: Title «ویرایش فراداده سند» with concise `document_number` (`dir="ltr"`, `tabular-cell`) and `v{n}` pill.
2. **Locked Read-Only System Tags Card (`FR-007`)**:
   - Elevated dark card (`#151A23`, `1px #232A36` border, `rounded-[10px]`) with `<LockIcon />`, Persian heading «برچسب‌های سیستمی (قفل‌شده و غیرقابل ویرایش دستی)», and `<SystemTagChips tags={document.system_tags} variant="dark" />` (without `onSelectTag`, strictly zero add/edit/delete tag buttons).
3. **Strict 5-Field `PATCH .../metadata` Allowlist (`extra="forbid"`)**:
   - Pre-populated from `document`: **«شماره سند»** (`id="edit-doc-number"`, non-blank, `maxLength={150}`), **«تاریخ سند (شمسی)»** (`DarkJalaliDateInput`, `id="edit-doc-date"`, `Q3 = A`), **«مرجع / مبدا سند»** (`id="edit-doc-source"`, non-blank, `maxLength={255}`), **«سطح طبقه‌بندی»** (`ClassificationSelect` `id="edit-doc-class"`, `variant="dark"`), and **«توضیحات»** (`id="edit-doc-desc"`, `<textarea rows={3} maxLength={4000}>`, live Persian `tabular-nums` counter).
   - Client-side validation rejects whitespace-only `document_number`/`document_source`, length overflows, and non-leap Jalali dates (`1402/12/30`) via the dark `role="alert"` banner with `0` network calls and zero data loss.
4. **Sticky Footer CTA**: Sole orange `#F26513` button **«ذخیره تغییرات»** (busy: «در حال ذخیره...») beside secondary dark **«انصراف»**.

### 4. Resilience, Server Error Mapping, `401` Session Clearing & Live Synchronization (`VaultPanelPage.tsx`)

- **Non-`401` Error Resilience (`FR-008`)**:
  - `413` (payload too large), `415` (disallowed real content type), `422` (validation), `403` (forbidden), `404` (not found), `503 AUDIT_UNAVAILABLE` (fail-closed audit outage), and network errors all preserve every user-entered form value and selected file, release the `submitting` lock, keep the modal open, and render the safe Persian message inside a single dark `role="alert"` (`--vault-semantic-danger-tint`, `--vault-error-border`, `--vault-error-text`) without leaking tokens.
- **`401 Unauthorized` Dual-Storage Session Clear (`FR-008`, `US5 AS2`)**:
  - All three modals accept optional `onUnauthorized?: (persianMessage?: string) => void` and call it immediately whenever `isUnauthorizedError(err)` is true (skipping local error rendering because the app transitions cleanly to `LoginPage`).
  - `VaultPanelPage.tsx` passes `onUnauthorized={onUnauthorized}` to all three modals AND intercepts `401` inside `handleUploadSubmit`, `handleMetadataEditSubmit`, `handleNewVersionSubmit`, and `handleNewVersionConflictRefresh` before rethrowing non-`401` errors to the modal. `App.tsx`'s `handleUnauthorized` clears `sessionStorage`, `localStorage`, and RAM fallback (`clearStoredToken()`) and renders the dark Login Page with the safe Persian authentication alert.
- **Live Workspace & Inspector Synchronization**:
  - `UploadDocumentModal` success → refreshes documents table (`loadDocuments({ page: 1 })`) and displays green workspace confirmation banner.
  - `MetadataEditModal` success → updates `inspectorDoc` immediately with returned `DocumentResponse` (when open for that document) AND refreshes the documents table (`loadDocuments({ page: docPage })`).
  - `NewVersionModal` success → updates `inspectorDoc` with returned `DocumentVersionResponse`, reloads documents table AND `fetchInspectorVersions(documentId)` in parallel, and reconciles `inspectorDoc` with refreshed server data.
  - `NewVersionModal` `409` refresh → reloads documents table, updates `versioningDoc` (keeping modal open with preserved file), updates open `inspectorDoc` + `fetchInspectorVersions`, and returns latest `current_version_number`.

---

## Exact Target File Impact Map

### New Files (`frontend/src/`)
| File | Responsibility |
| --- | --- |
| `frontend/src/components/DarkModalShell.tsx` | Shared `z-50` dark RTL modal shell (backdrop, sticky `#12161E` header/footer, scrollable `#0E1116` body, sole orange CTA, `<form>` + `<fieldset>` submit lock, `document`-level `Escape`, focus restoration, `320px` overflow safety). |
| `frontend/src/components/DarkFileDropzone.tsx` | Shared dark Drag & Drop + `sr-only` `<input type="file">` single-file zone with RTL/LTR file metadata card, Persian `tabular-nums` file size, replace/clear with input reset, and drag hardening. |
| `frontend/src/components/DarkJalaliDateInput.tsx` | Shared `Q3 = A` dark LTR `tabular-nums` Solar Hijri text input with `CalendarIcon`, `placeholder="1403/06/15"`, and live strict leap-year `parseJalaliDate` feedback. |
| `frontend/src/utils/modalValidation.ts` | Pure `v0.1.0` validation rules (`validateUploadForm`, `validateMetadataEditForm`), field ceilings, and error classifiers (`isUnauthorizedError`, `isVersionConflictError`, `resolveModalErrorMessage`). |
| `frontend/src/__tests__/document_modals.test.tsx` | Dedicated Slice 4 automated Vitest/RTL test suite covering all 3 modals, Drag & Drop, Jalali leap-year validation, `409` live recovery, error resilience (`413`/`415`/`422`/`503`/`401`/network), submit lock, `z-50`/`z-40` stacking, and `320px` mobile containment. |

### Modified Files (`frontend/src/` — Strictly Minimal & Backward-Compatible)
| File | Exact Scope of Modification |
| --- | --- |
| `frontend/src/components/WorkspaceIcons.tsx` | Additive export of 1 offline inline SVG icon (`UploadCloudIcon`) for dropzone empty state; zero edits to existing icons. |
| `frontend/src/components/DocumentModals.tsx` | Dark redesign of `UploadDocumentModal`, `NewVersionModal`, and `MetadataEditModal` consuming exclusively the 36 existing tokens and new shared primitives; additive optional `onUnauthorized` prop and widened `onRefreshRequested`; **`VersionHistoryDrawer` adapter preserved 100% intact**. |
| `frontend/src/pages/VaultPanelPage.tsx` | Wire `onUnauthorized` into all 3 modals and mutation handlers; upgrade `handleNewVersionConflictRefresh` to update `versioningDoc` (for `Q2 = A` live in-modal sync) and return latest version number; pass `hasStackedModal={Boolean(showUploadModal || editingDoc || versioningDoc)}` to `DocumentInspectorDrawer`. |

### Strictly Locked / Untouched Files (Zero Modifications Permitted)
- `backend/**`, database migrations/triggers, `deploy/**` (`deploy/frontend.Dockerfile`)
- `specs/001-core-archival-vault/**`, closed Slice 1/Slice 2/Slice 3 documents under `specs/002-vault-ui-redesign/`
- `frontend/package.json`, `frontend/package-lock.json`
- `frontend/src/index.css`, `frontend/tailwind.config.ts`
- `frontend/src/api/client.ts`
- `frontend/src/App.tsx`, `frontend/src/main.tsx`, `frontend/src/auth/tokenStorage.ts`
- `frontend/src/components/DocumentInspectorDrawer.tsx`, `ClassificationBadge.tsx`, `SystemTagChips.tsx`, `JalaliDateRangePicker.tsx`, `TopHeaderBar.tsx`, `AppShell.tsx`, `SidebarNav.tsx`, `VaultToolbar.tsx`, `VaultFilterBar.tsx`, `VaultDocumentsTable.tsx`
- `frontend/src/utils/vaultPermissions.ts`, `inspectorFormatters.ts`, `jalali.ts`, `persian.ts`
- `frontend/src/pages/LoginPage.tsx`, `GroupAdminPage.tsx`, `SuperAdminPage.tsx`
- All **5 existing automated test files (`50` tests)**: `persian_jalali.test.ts` (`7`), `vault_panel.test.tsx` (`4`), `login_page.test.tsx` (`11`), `vault_workspace_shell.test.tsx` (`16`), `document_inspector_drawer.test.tsx` (`12`).

---

## Testing & Verification Strategy

### 1. New Dedicated Slice 4 Suite (`frontend/src/__tests__/document_modals.test.tsx`)
Structured cleanly around the 5 User Stories and Edge Cases:
1. **Pure Validation Unit Tests (`modalValidation.ts`)**:
   - Whitespace-only rejection, `150` / `255` / `4000` length ceiling enforcement, strict Jalali leap-year acceptance (`1403/12/30`) and non-leap rejection (`1402/12/30`), exact `DocumentUploadInput` & `DocumentMetadataUpdateInput` payload projection (`document_date_calendar: "jalali"`, `description: null` when cleared in edit).
2. **Shared `z-50` Shell, Single-Orange-CTA, Submit Lock, Stacked `Escape` & Focus Restoration (`US1`)**:
   - Conditional DOM mounting; strictly 0 legacy light classes (`bg-white`, `bg-indigo-600`, `bg-slate-50`) and strictly `1` `.vault-cta-orange` / `[data-primary-cta="true"]` button inside each open modal.
   - Stacking `NewVersionModal` / `MetadataEditModal` (`z-50`) over open `DocumentInspectorDrawer` (`z-40`): `userEvent.keyboard("{Escape}")` and backdrop click close ONLY the top `z-50` modal while the `z-40` inspector remains open; `Ctrl+K` does not hijack focus into `TopHeaderBar` search.
   - Deferred in-flight submit: locks primary CTA (`aria-busy="true"`, disabled, Persian loading label), disables inputs/cancel/close, ignores duplicate clicks, ignores `Escape` and backdrop clicks until settled.
   - Focus restoration to invoking button on close; overflow-safe responsive classes (`w-full`, `min-w-0`, `overflow-x-hidden`, `overflow-y-auto`) verified for `320px` containment.
3. **`UploadDocumentModal` Full Workflow (`US2`, `Q1 = A`, `Q3 = A`)**:
   - Root-level required «پوشه مقصد *» `<select>` populated strictly from `writableFolders` vs. fixed dark folder badge when opened inside an active writable folder.
   - Drag & Drop (dragEnter/dragOver orange highlight, drop single file, multi-file drop deterministically picks `files[0]`, non-file drag ignored) + click-to-browse; displays LTR filename, MIME type, and Persian `tabular-nums` size; «تغییر فایل» and «حذف فایل» (resets input value so re-selecting same file works).
   - Client-side blocking on missing file, whitespace-only `document_number`/`document_source`, and non-leap `1402/12/30` (preserving all other fields, `0` network calls); valid submit via **«ثبت و بارگذاری»** dispatches exact payload and refreshes table.
4. **`NewVersionModal` & Live `409 VERSION_CONFLICT` In-Modal Recovery (`US3`, `Q2 = A`)**:
   - Header displays `document_number` and `v{expected_version}` (`tabular-nums`); empty-file submit blocked client-side.
   - Drag & Drop file selection + `409 VERSION_CONFLICT` triggers dark amber `role="alert"` showing `VERSION_CONFLICT`, expected vs. current server version, preserved selected file, and **«بارگذاری مجدد فهرست اسناد»**.
   - Clicking **«بارگذاری مجدد فهرست اسناد»** refreshes both table and open `DocumentInspectorDrawer`, **keeps `NewVersionModal` open**, preserves the selected file, updates header version badge and active `expected_version` to latest server version, clears amber alert, and renders green confirmation («نسخه جاری به v{n} همگام‌سازی شد؛ اکنون می‌توانید فایل انتخاب‌شده را ثبت کنید.»); clicking **«ثبت نسخه جدید»** immediately submits with upgraded `expected_version` and synchronizes table + inspector live.
5. **`MetadataEditModal` Allowlist & Locked System Tags (`US4`, `Q3 = A`)**:
   - Pre-populates strictly the 5 real `PATCH .../metadata` fields; displays dark read-only `SystemTagChips` with zero add/edit/delete tag controls.
   - Blocks whitespace-only `document_number`/`document_source` and non-leap `1402/12/30` client-side while preserving edits; valid submit via **«ذخیره تغییرات»** sends exact allowlisted payload and updates both open inspector and documents table live.
6. **Error Resilience (`413`, `415`, `422`, `403`, `404`, `503 AUDIT_UNAVAILABLE`, Network) & `401` Dual-Storage Clear (`US5`)**:
   - Verifies each non-`401` error keeps the modal open, unlocks `submitting`, preserves all entered fields and selected files, clears stale file errors upon selecting a replacement file, and renders dark `role="alert"` with zero token leakage.
   - Verifies `401 Unauthorized` across `UploadDocumentModal`, `NewVersionModal`, and `MetadataEditModal` immediately clears `sessionStorage`, `localStorage`, and RAM fallback (`readStoredToken().token === ""`) and transitions cleanly to the dark Login Page with the safe Persian authentication alert.

### 2. Full Non-Regression & Offline Bundle Gates
- `npm run typecheck` → `0` TypeScript errors.
- `npm run test -- --run` → `6` test files, **50/50 unmodified existing tests** + 100% of new `document_modals.test.tsx` tests passing.
- `npm run build` → 100% offline production bundle (`0` external CDN URLs, `0` new `npm` packages).

---

## Post-Phase 1 Constitution Re-Check

Re-verified after completing `research.md`, `data-model.md`, and `quickstart.md`:
- Zero backend, database, Docker, `package.json`, `index.css`, `tailwind.config.ts`, or `api/client.ts` changes introduced.
- All 36 existing `Vault Dark Tokens`, `Q1 = A`, `Q2 = A`, `Q3 = A`, backward-compatible `VersionHistoryDrawer` adapter, and 50-test non-regression constraints remain 100% satisfied.
- Zero third-party tool or system references appear in any Slice 4 planning artifact.
- Ready for explicit human review before generating `tasks.md`.
