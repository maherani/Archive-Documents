# Phase 0 Research: Archival Vault UI Redesign — Slice 4: Document Modals (Upload, New Version & Metadata Edit)

**Feature**: `002-vault-ui-redesign` (Slice 4: Document Modals — Upload, New Version & Metadata Edit) | **Date**: 2026-12-08

---

## Decision 1: Exclusive Consumption of the 36 Existing `Vault Dark Tokens` (Zero CSS, Tailwind Config, or Package Edits)

- **Decision**: Style every surface, backdrop scrim, sticky modal header/footer, elevated input field, Drag & Drop dropzone, selected-file summary card, locked System Tags card, semantic alert banner, and button across `UploadDocumentModal`, `NewVersionModal`, and `MetadataEditModal` strictly with the **36 existing `--vault-*` CSS custom properties** and helper utilities (`.vault-focus-ring`, `.vault-cta-orange`, `.tabular-cell`) already defined in `frontend/src/index.css` and `frontend/tailwind.config.ts` — requiring **zero** new CSS variables, **zero** edits to `index.css` or `tailwind.config.ts`, **zero** new `npm` packages, and **zero** external CDN links.
- **Rationale**:
  - Mapping every locked Slice 4 visual surface directly against `frontend/src/index.css` confirms complete 1:1 coverage:
    - Modal container surface: `#0E1116` (`--vault-surface-primary`)
    - Sticky modal header & sticky action footer: `#12161E` (`--vault-surface-table-header`)
    - Form inputs, `<select>`, `<textarea>`, Drag & Drop zone, selected-file card, locked System Tags card, and secondary «انصراف»/«تغییر فایل»/«حذف فایل» buttons: `#151A23` (`--vault-surface-elevated`)
    - Hover/active pills and secondary button hover: `#1B212C` (`--vault-surface-active-pill`)
    - Hairline `1px` borders, dropzone dashed border, and section dividers: `#232A36` (`--vault-border-divider`)
    - WCAG AA text hierarchy: `#F1F5F9` (`--vault-workspace-text-primary`), `#94A3B8` (`--vault-workspace-text-secondary`), `#64748B` (`--vault-workspace-text-muted`)
    - Signature orange accent (`#F26513` / `#EA580C` / `10%`–`12%` tints): restricted strictly to (a) the single primary CTA in each modal's sticky footer (`.vault-cta-orange`), (b) active Drag & Drop hover/drag-over border and translucent fill (`--vault-accent-orange-tint-10`), and (c) keyboard focus rings (`.vault-focus-ring`)
    - Semantic feedback alerts: `409 VERSION_CONFLICT` amber (`--vault-semantic-warning` `#F59E0B` / `--vault-semantic-warning-tint` `12%`), conflict-sync confirmation green (`--vault-semantic-success` `#22C55E` / `--vault-semantic-success-tint` `12%`), informational context pills (`--vault-semantic-info` `#38BDF8` / `--vault-semantic-info-tint` `12%`), and validation/server error alerts (`--vault-semantic-danger-tint` `12%` + `--vault-error-border` `#7F1D1D` + `--vault-error-text` `#FCA5A5`)
  - Keeping `index.css`, `tailwind.config.ts`, `package.json`, and `package-lock.json` untouched eliminates any regression risk across Slices 1–3 and guarantees 100% offline/intranet operation with local `@fontsource/vazirmatn` and inline SVG icons.
- **Alternatives Considered**:
  - *Adding modal-specific CSS custom properties*: Rejected — unnecessary duplication that violates `FR-001` / `FR-002` token lock.
  - *Installing third-party dialog, dropzone, or date-picker packages*: Rejected — prohibited by `FR-001` and unnecessary given lightweight, fully accessible native React + TypeScript + `jalaali-js` primitives.

---

## Decision 2: Modular Shared Primitives (`DarkModalShell`, `DarkFileDropzone`, `DarkJalaliDateInput`, `modalValidation`) While Preserving `DocumentModals.tsx` Exports

- **Decision**:
  1. Extract four focused, reusable modules under `frontend/src/`:
     - `frontend/src/components/DarkModalShell.tsx`: shared `z-50` dark RTL modal frame (backdrop scrim, sticky `#12161E` header, scrollable `#0E1116` body, sticky `#12161E` footer with strict single-orange-CTA rule, `<form>` wrapping body + footer, `submitting` lock guard, layered `Escape` handling, and safe focus restoration).
     - `frontend/src/components/DarkFileDropzone.tsx`: shared dark Drag & Drop + click-to-browse single-file zone with `sr-only` accessible `<input type="file">`, selected-file RTL/LTR metadata card (`formatPersianFileSize`), replace/clear controls with input value reset, and deterministic single-file/non-file drag hardening.
     - `frontend/src/components/DarkJalaliDateInput.tsx`: shared dark LTR `tabular-nums` Solar Hijri text input (`Q3 = A`) paired with `CalendarIcon`, `placeholder="1403/06/15"`, and live strict leap-year validation via `parseJalaliDate`.
     - `frontend/src/utils/modalValidation.ts`: pure validation and error classification helpers (`validateUploadForm`, `validateMetadataEditForm`, `resolveModalErrorMessage`, `isUnauthorizedError`, `isVersionConflictError`) aligned 1:1 with `v0.1.0` backend constraints (`150` / `255` / `4000` char limits, non-blank checks, leap-year Jalali check, `50 MB` default ceiling advisory).
  2. Keep `UploadDocumentModal`, `NewVersionModal`, `MetadataEditModal`, and the backward-compatible `VersionHistoryDrawer` adapter exported from `frontend/src/components/DocumentModals.tsx` with 100% backward-compatible prop signatures (all new props optional).
  3. Add a single offline inline SVG icon (`UploadCloudIcon`) to `frontend/src/components/WorkspaceIcons.tsx` for the dropzone empty state.
- **Rationale**:
  - Extracting shared modal chrome, dropzone, and Jalali input avoids triplicating layout, accessibility, focus-management, and drag-and-drop edge-case logic across three dialogs inside a single monolithic file.
  - Wrapping the scrollable body and sticky footer inside a single `<form noValidate onSubmit={...}>` container inside `DarkModalShell` guarantees native `Enter`-key and submit-button semantics work identically in real browsers and `jsdom` (avoiding external `button[form="..."]` quirks).
  - Wrapping form controls inside `<fieldset disabled={busy} className="min-w-0 space-y-4">` disables all descendant controls (including untouched `ClassificationSelect` from `ClassificationBadge.tsx`) during in-flight requests without modifying `ClassificationBadge.tsx` and without triggering browser fieldset `min-inline-size` overflow at `320px`.
  - Preserving `VersionHistoryDrawer` untouched in `DocumentModals.tsx` protects `document_inspector_drawer.test.tsx` and any legacy imports.
- **Alternatives Considered**:
  - *Duplicating modal overlay/header/footer/dropzone markup inline across all three components in `DocumentModals.tsx`*: Rejected — inflates `DocumentModals.tsx` past 1,000 lines and risks visual/keyboard drift across dialogs.
  - *Editing `ClassificationBadge.tsx` to add a `disabled` prop*: Rejected — unnecessary modification of an untouched shared component when standard `<fieldset disabled={busy}>` achieves full form locking cleanly.

---

## Decision 3: Layered `z-50` Over `z-40` Stacking, `document`-Level `Escape` Precedence & Unmodified 50-Test Protection

- **Decision**:
  1. Mount every Slice 4 modal conditionally (zero DOM nodes when closed) at layer `z-50` over `bg-[#050609]/70`, strictly above Slice 3's `z-40` `DocumentInspectorDrawer`.
  2. In `VaultPanelPage.tsx`, pass `hasStackedModal={Boolean(showUploadModal || editingDoc || versioningDoc)}` to `DocumentInspectorDrawer` (extending Slice 3's guard to cover all three Slice 4 modals).
  3. Inside `DarkModalShell.tsx`, attach the modal `Escape` listener on **`document`** (`document.addEventListener("keydown", handler)`) calling `event.preventDefault()` and `event.stopPropagation()` before invoking `onClose()` when `!busy`.
  4. Preserve exact dialog landmark attributes (`role="dialog"`, `aria-modal="true"`, `aria-label` values `"بارگذاری سند جدید"`, `"ثبت نسخه جدید سند"`, `"ویرایش فراداده سند"`) so `TopHeaderBar`'s existing `Ctrl+K` / `Cmd+K` guard (`document.querySelector('[role="dialog"][aria-modal="true"]')`) automatically suppresses search focus hijacking with zero edits to `TopHeaderBar.tsx`.
- **Rationale**:
  - **Architectural event-layer alignment**: In real browsers (and Testing Library `user.keyboard("{Escape}")` / `fireEvent.keyDown(dialog, ...)` / `fireEvent.keyDown(document, ...)`), keyboard events always originate on `document.activeElement` (inside the modal or `document.body`) and bubble through `document` **before** reaching `window`. Handling `Escape` on `document` with `stopPropagation()` consumes the keystroke cleanly at the `z-50` modal layer before it can reach `DocumentInspectorDrawer`'s `window` listener, paired with `hasStackedModal` as defense-in-depth.
  - **100% compatibility with unmodified Slice 3 regression tests**: Existing unmodified test `document_inspector_drawer.test.tsx` (lines 890 and 907) dispatches synthetic `fireEvent.keyDown(window, { key: "Escape" })` directly on `window` specifically to assert that `DocumentInspectorDrawer`'s `window` listener honors `hasStackedModal`, and then immediately continues interacting with the still-open `MetadataEditModal` / `NewVersionModal` without reopening them. Because synthetic events dispatched directly on `window` do not visit `document`, attaching `DarkModalShell`'s `Escape` listener on `document` delivers 100% authentic browser & `userEvent.keyboard("{Escape}")` dismissal while keeping all 50 existing tests green completely unmodified.
  - **Focus restoration safety**: Capturing `document.activeElement` on mount, moving initial focus to the dialog panel (`tabIndex={-1}`, `outline-none`) when focus is outside the dialog, and restoring focus on unmount only if `activeEl.isConnected` prevents lost focus and avoids errors if a table row re-rendered during mutation.
- **Alternatives Considered**:
  - *Attaching `Escape` on `window` in `DarkModalShell`*: Rejected — would unmount `MetadataEditModal` and `NewVersionModal` during the unmodified Slice 3 test `document_inspector_drawer.test.tsx:890,907` before those lines type and submit inside the modal, violating `FR-001` / `SC-005` (zero modifications to the 50 existing tests).
  - *Removing `Escape` support from Slice 4 modals*: Rejected — violates `US1 AS2` and `FR-004`.

---

## Decision 4: `UploadDocumentModal` CTA Label (`Q1 = A`), Default Jalali Date Continuity & Root-Level Folder Scoping

- **Decision**:
  1. Lock `UploadDocumentModal`'s sole primary orange (`#F26513`) sticky-footer CTA label to **«ثبت و بارگذاری»** (`Q1 = A`) alongside secondary dark «انصراف».
  2. Retain `"1403/01/01"` as the initial valid Solar Hijri date value in `UploadDocumentModal` (matching existing `v0.1.0` behavior), rendered inside `DarkJalaliDateInput` (`dir="ltr"`, `tabular-nums`, `CalendarIcon`, `placeholder="1403/06/15"`).
  3. Preserve dual destination modes driven by Slice 2's `computeUploadCapability`:
     - When `folderId` is omitted and `writableFolders.length > 0` (`mode === "select_folder"` at vault root): render required dark `<select id="upload-destination-folder">` labeled **«پوشه مقصد *»** populated strictly from `writableFolders`.
     - When `folderId` is provided (`mode === "active_folder"` inside a writable folder or descendant subfolder): display a read-only dark destination folder badge showing `folderName` without extra selection friction.
- **Rationale**:
  - Directly fulfills `Q1 = A`, `US2`, and `FR-005`, and preserves 100% compatibility with unmodified Slice 2 test `vault_workspace_shell.test.tsx:962–985` (which selects «پوشه مقصد *», uploads via «فایل سند *», fills «شماره سند *» and «مرجع / مبدا سند *» without retyping the default Jalali date, and clicks «ثبت و بارگذاری»).
- **Alternatives Considered**:
  - *Initializing `documentDate` to an empty string*: Rejected — would break `vault_workspace_shell.test.tsx:974` which submits immediately without typing into the date field.
  - *Renaming the CTA button*: Rejected — explicitly ruled out by `Q1 = A`.

---

## Decision 5: `NewVersionModal` Live In-Modal `409 VERSION_CONFLICT` Recovery (`Q2 = A`)

- **Decision**:
  1. Keep `NewVersionModal` **open** when the user activates **«بارگذاری مجدد فهرست اسناد»** inside the dark amber `409 VERSION_CONFLICT` `role="alert"` banner (`Q2 = A`).
  2. In `VaultPanelPage.tsx`, upgrade `handleNewVersionConflictRefresh` to:
     - Reload the workspace documents table (`loadDocuments({ page: docPage })`).
     - Resolve the refreshed `DocumentResponse` for `versioningDoc.id` from the refreshed page items (falling back to `client.getDocument(targetDocId)` if the document is not on the current page, routing `401` to `onUnauthorized`).
     - Update `versioningDoc` to the refreshed `DocumentResponse` (if still open for that document).
     - Synchronize `inspectorDoc` and re-fetch `fetchInspectorVersions(inspectorDoc.id)` whenever the `z-40` Document Inspector is open.
     - Return the refreshed `current_version_number` (`number | undefined`).
  3. Inside `NewVersionModal`, maintain `syncedVersionNumber: number | null` alongside `document.current_version_number` so `effectiveExpectedVersion = syncedVersionNumber ?? document.current_version_number`:
     - Upon refresh success, resolve `nextVersion` from the returned version number, updated `document.current_version_number`, or `conflictError.currentVersion`; keep the user's selected `file` intact; clear `conflictError` and `error`; update the sticky header version pill to `v{toPersianDigits(nextVersion)}`; and render a calm semantic green `role="status"` banner:
       **«نسخه جاری به v{n} همگام‌سازی شد؛ اکنون می‌توانید فایل انتخاب‌شده را ثبت کنید.»**
     - Subsequent click on the sole orange CTA **«ثبت نسخه جدید»** submits `onSubmit(document.id, file, nextVersion)` in one click without re-selecting the file.
     - During refresh (`refreshing === true`), lock dismissal (`Escape`, backdrop, close/cancel) and submit controls to prevent race conditions.
- **Rationale**:
  - Directly satisfies `Q2 = A`, `US3 AS3`, and `FR-006` while keeping `vault_panel.test.tsx` (lines 184–208) and `document_inspector_drawer.test.tsx` (lines 924–941) 100% green unmodified (in `document_inspector_drawer.test.tsx:938`, `within(inspector).findByTestId("version-card-ver-5")` queries the sibling `DocumentInspectorDrawer` DOM subtree and passes seamlessly while `NewVersionModal` remains open in its synced ready-to-retry state).
  - Supporting both parent-returned version numbers and `conflictError.currentVersion` fallback guarantees `NewVersionModal` works cleanly both inside `VaultPanelPage` and in isolated unit tests passing `() => Promise<void>`.
- **Alternatives Considered**:
  - *Closing `NewVersionModal` upon clicking «بارگذاری مجدد فهرست اسناد» (legacy behavior)*: Rejected — explicitly superseded by `Q2 = A` because it forces the user to reopen the modal and re-select their file after resolving a concurrency conflict.

---

## Decision 6: Consistent Dark Jalali Text Input (`Q3 = A`), Single `role="alert"` Discipline & `401` Dual-Storage Session Clearing

- **Decision**:
  1. Use `DarkJalaliDateInput` (`dir="ltr"`, `tabular-nums`, `CalendarIcon`, `placeholder="1403/06/15"`, live `parseJalaliDate` leap-year validation) consistently across both `UploadDocumentModal` and `MetadataEditModal` (`Q3 = A`).
  2. Display live field-level leap-year feedback as an inline helper `<p id={hintId}>` bound via `aria-describedby` and `aria-invalid="true"` (with semantic danger border `#EF4444` when invalid) rather than a second live `role="alert"`, reserving `role="alert"` exclusively for the modal's single form-level validation/API/conflict banner.
  3. Wire `onUnauthorized?: (persianMessage?: string) => void` into all three modals AND guard `401` inside `VaultPanelPage.tsx` mutation handlers (`handleUploadSubmit`, `handleMetadataEditSubmit`, `handleNewVersionSubmit`, `handleNewVersionConflictRefresh`). Whenever any modal mutation or conflict-refresh receives `ApiClientError` with `status === 401`, immediately invoke `onUnauthorized(err.persianMessage)` so `App.tsx` clears both `sessionStorage` and `localStorage` plus RAM fallback (`clearStoredToken()`) and transitions cleanly to the dark Login Page without leaking credentials.
  4. On all non-`401` failures (`403`, `404`, `409`, `413`, `415`, `422`, `503 AUDIT_UNAVAILABLE`, and network failures), keep the modal open, unlock `submitting`, preserve all entered inputs and selected files, and surface the exact mapped Persian error message inside the single dark `role="alert"` banner.
- **Rationale**:
  - Keeping a single `role="alert"` container per open modal prevents Testing Library `findByRole("alert")` ambiguity (protecting `vault_panel.test.tsx:205`) while still delivering immediate live visual and screen-reader (`aria-invalid` + `aria-describedby`) feedback on invalid Jalali dates.
  - Fixing the existing gap in `VaultPanelPage.tsx` (where modal submit handlers previously lacked `401` interception) fulfills `US5 AS2` and `FR-008` end-to-end across both integrated `App` flows and isolated modal tests.
- **Alternatives Considered**:
  - *Adding a floating popup Jalali calendar grid inside `z-50` modals*: Rejected — explicitly ruled out by `Q3 = A` to avoid overflow/clipping inside scrollable `z-50` containers down to `320px` and keep UX uniform with Slice 2's `JalaliDateRangePicker`.
  - *Handling `401` only inside `VaultPanelPage.tsx` without an `onUnauthorized` modal prop*: Rejected — passing `onUnauthorized` directly to all three modals satisfies both the explicit contract requirement and clean unit testability.
