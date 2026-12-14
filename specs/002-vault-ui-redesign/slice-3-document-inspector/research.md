# Phase 0 Research: Archival Vault UI Redesign — Slice 3: Document Inspector & Version History Drawer

**Feature**: `002-vault-ui-redesign` (Slice 3: Document Inspector & Version History Drawer) | **Date**: 2026-12-07

---

## Decision 1: Exclusive Consumption of the 36 Existing `Vault Dark Tokens` (Zero CSS/Tailwind Config Edits)

- **Decision**: Style the entire Document Inspector & Version History Drawer (`DocumentInspectorDrawer.tsx`) exclusively with the 36 existing `--vault-*` CSS custom properties and helper utilities (`.vault-skeleton-shimmer`, `.vault-focus-ring`, `.vault-cta-orange`, `.tabular-cell`) already established in `frontend/src/index.css` and `frontend/tailwind.config.ts` during Slices 1 and 2 — requiring **zero** new CSS variables and **zero** edits to `index.css` or `tailwind.config.ts`.
- **Rationale**:
  - Cross-checking every color and surface in the locked Slice 3 Design Lock frames (`42:23`, `43:22`, `43:157`) confirms 100% 1:1 coverage by the existing 36 tokens: `#0E1116` (`--vault-surface-primary`), `#12161E` (`--vault-surface-table-header`), `#151A23` (`--vault-surface-elevated`), `#1B212C` (`--vault-surface-active-pill`), `#232A36` (`--vault-border-divider`), `#090B0F` (`--vault-workspace-canvas`), `#F1F5F9`/`#94A3B8`/`#64748B` (`--vault-workspace-text-{primary,secondary,muted}`), `#F26513`/`#EA580C`/`12%` tint (`--vault-accent-orange-*`), the 8 semantic color/tint variables (`--vault-semantic-*`), and Slice 1's `#7F1D1D` / `#FCA5A5` (`--vault-error-border` / `--vault-error-text`) for inline integrity alerts.
  - Leaving `index.css` and `tailwind.config.ts` untouched eliminates any regression risk for Slice 1 (`LoginPage.tsx`) and Slice 2 (`AppShell`, `VaultDocumentsTable`).
- **Alternatives Considered**:
  - *Adding drawer-specific CSS variables*: Rejected — redundant against the locked 36-token contract (`FR-002`, `SC-001`).
  - *Using raw Tailwind slate/orange palettes directly*: Rejected — breaks centralized dark token governance.

---

## Decision 2: Locked `480px` Desktop Slide-Over Geometry vs. Full-Screen Mobile (`100%` Down to `320px`) & Z-Index Layering

- **Decision**:
  1. Render `DocumentInspectorDrawer` conditionally (mounted in DOM strictly when `inspectorDoc !== null`) as a left-anchored RTL slide-over (`fixed inset-0 z-40 flex justify-end bg-[#050609]/64`), with panel width `w-full sm:w-[480px] sm:max-w-[480px]` (`h-full flex flex-col bg-[var(--vault-surface-primary)] sm:border-r sm:border-[var(--vault-border-divider)] sm:shadow-[16px_0_40px_rgba(0,0,0,0.58)]`).
  2. Assign the drawer overlay `z-40` so bridged Slice 4 child modals (`NewVersionModal`, `MetadataEditModal`, which render at `z-50` in `DocumentModals.tsx`) naturally stack visually and interactively on top of the open inspector without modifying `DocumentModals.tsx` modal styles.
- **Rationale**:
  - Although initial pre-lock `spec.md` (`FR-010`) noted a `540px`–`600px` range, the formally approved Design Lock (`42:133`, `43:157`) locks desktop drawer width at **`480px`**, preserving generous dimmed workspace table context alongside the right-side `256px` sidebar on `1440×900` displays while maintaining compact, high-contrast scannability.
  - Conditional mounting guarantees zero duplicate accessible elements or stray `.vault-cta-orange` / `[data-primary-cta="true"]` buttons in the DOM while the drawer is closed, protecting every assertion in `vault_workspace_shell.test.tsx`.
  - On mobile (`< 640px`, verified across `390×844` down to `320px`), `w-full overflow-x-hidden` with `min-w-0` flex children ensures full-screen usability with sticky header, scrollable body, sticky footer, and zero horizontal scroll.
- **Alternatives Considered**:
  - *Keeping the drawer perpetually mounted off-screen via CSS transform*: Rejected — leaks dialog landmarks and CTA buttons into `jsdom` queries when closed.
  - *Using `z-50` on the drawer*: Rejected — would collide with Slice 4 modals (`z-50`) launched from the drawer's sticky footer or metadata tab.

---

## Decision 3: Clean Extraction From `DocumentModals.tsx` With Backward-Compatible Compatibility Export

- **Decision**: Implement the redesigned two-tab inspector in a dedicated module `frontend/src/components/DocumentInspectorDrawer.tsx` (`DocumentInspectorDrawer` + exported types `InspectorTab`, `DocumentInspectorDrawerProps`), import it directly from `VaultPanelPage.tsx`, and replace the legacy light-mode `VersionHistoryDrawer` body inside `frontend/src/components/DocumentModals.tsx` with a thin backward-compatible wrapper delegating to `DocumentInspectorDrawer` (or preserving the legacy prop signature with safe defaults for any external import or unit test).
- **Rationale**:
  - Cleanly separates Slice 3's dark inspector architecture from Slice 4's still-deferred modal forms (`UploadDocumentModal`, `MetadataEditModal`, `NewVersionModal`), keeping each file cohesive and focused.
  - Preserving the exported `VersionHistoryDrawer` symbol and its minimal prop contract (`document`, `versions`, `loading`, `onClose`, `onDownloadVersion`) inside `DocumentModals.tsx` guarantees zero breaking imports if any future or legacy test references `VersionHistoryDrawer`.
  - Retains the exact dialog accessibility contract (`role="dialog"`, `aria-modal="true"`, `aria-label="تاریخچه نسخه‌های سند"`, close button accessible name `"بستن"`), protecting `vault_workspace_shell.test.tsx` (`lines 949–953`) completely unmodified.
- **Alternatives Considered**:
  - *Growing `DocumentModals.tsx` in place*: Rejected — already 665 lines and mixes deferred Slice 4 light modals with redesigned Slice 3 dark inspector logic.
  - *Deleting `VersionHistoryDrawer` export from `DocumentModals.tsx`*: Rejected — unnecessary breaking change to an existing exported symbol.

---

## Decision 4: Smart Default-Tab Entry (`Q1`) & Zero Duplicate Version Fetches Across Tab Switches

- **Decision**:
  1. Add an optional `onOpenDetails?: (doc: DocumentResponse) => void` callback to `VaultDocumentsTableProps` alongside the existing `onOpenHistory: (doc: DocumentResponse) => void`.
  2. In `VaultDocumentsTable.tsx` (both desktop table Column 1 and mobile card header), render `doc.document_number` as an accessible interactive `<button type="button">` invoking `onOpenDetails(doc)` (opening `DocumentInspectorDrawer` directly on `"details"` — «مشخصات و فراداده»), while keeping the «نسخه‌ها» button wired to `onOpenHistory(doc)` (opening directly on `"versions"` — «تاریخچه نسخه‌ها»).
  3. Issue `GET /api/v1/documents/{document_id}/versions` **once** when a document is opened (or when switching to a different `document.id`, or explicitly clicking «تلاش مجدد» / post-mutation refresh) and keep the fetched `versions` in `VaultPanelPage` state so switching between «مشخصات و فراداده» and «تاریخچه نسخه‌ها» fires **zero** duplicate requests and immediately populates the latest-file summary card on Tab 1.
- **Rationale**:
  - Directly fulfills clarified `Q1` (`FR-004`, `SC-004`): clicking «نسخه‌ها» immediately reveals `original_filename` in the active «تاریخچه نسخه‌ها» tab, keeping `vault_workspace_shell.test.tsx` 100% green without modification, while clicking a document number/title lands cleanly on «مشخصات و فراداده».
  - Converting `document_number` into a `<button>` with `text-right` and hover underline/highlight does not alter any existing `getByText("ک-1403-01")` or row quick-action button queries (`دانلود`, `نسخه‌ها`, `نسخه جدید`, `ویرایش فراداده`) in `vault_panel.test.tsx` or `vault_workspace_shell.test.tsx`.
- **Alternatives Considered**:
  - *Always opening on «مشخصات و فراداده»*: Rejected — breaks `vault_workspace_shell.test.tsx` line 951 (`within(historyDialog).getByText("contract-v2.pdf")`) and slows users who specifically clicked «نسخه‌ها».
  - *Lazy-fetching versions only when Tab 2 is selected*: Rejected — leaves Tab 1's «فایل نسخه جاری» summary card empty and hides the version count pill until the user switches tabs.

---

## Decision 5: Pure RBAC Capability Evaluator (`Q2`) & Clean `uploaded_by` / Folder Path / File Size Formatters (`Q3`)

- **Decision**:
  1. Extend `frontend/src/utils/vaultPermissions.ts` with a pure `computeInspectorCapabilities(me, document)` function computing:
     - `canWrite`: `isWritablePermission(document.effective_permission)` (`WRITE` | `ADMIN`)
     - `canEditMetadata`: `me.user.is_super_admin || (document.uploaded_by === me.user.id && canWrite)`
     - `footerPrimaryAction`: `canWrite ? "new_version" : "download"` (strictly 1 `#F26513` CTA in every persona)
     - `showSecondaryDownload`: `canWrite`
     - `permissionBadge`: `{ label, tone }` (`فقط‌خواندنی (READ)` muted, `قابل ویرایش (WRITE)` info, `دسترسی کامل (ADMIN)` info)
  2. Create a small pure helper module `frontend/src/utils/inspectorFormatters.ts` containing:
     - `formatUploaderIdentity(uploadedBy, currentUserId)` (`Q3`: «شما» when matching `me.user.id`, otherwise 8-char short ID with full 36-char UUID copy payload; zero `/admin/users` lookups)
     - `formatPersianFileSize(sizeBytes)` (human-readable Persian units `بایت` / `کیلوبایت` / `مگابایت` / `گیگابایت` with Persian decimal separator `٫` and exact comma-separated byte count in Persian digits)
     - `deriveDocumentFolderPath(document, breadcrumbs)` (honest path from matching `breadcrumbs` or ordered `document.system_tags` prefixed by «ریشه پوشه‌های مجاز», zero extra API calls)
     - `copyTextSafely(text)` (`navigator.clipboard.writeText` with safe `textarea` + `execCommand("copy")` fallback and boolean result so restricted environments degrade cleanly with an inline Persian notice rather than throwing)
- **Rationale**:
  - Pure deterministic helpers are trivially unit-testable across all 4 authorization personas and edge cases, avoid logic duplication between `VaultDocumentsTable` and `DocumentInspectorDrawer`, and guarantee 100% honesty against `v0.1.0` contracts.
- **Alternatives Considered**:
  - *Inlining permission and formatting logic inside JSX*: Rejected — harder to test exhaustively and risks drift between table rows and drawer actions.
  - *Calling `/admin/users` to resolve `uploaded_by` UUIDs*: Rejected — explicitly prohibited (`FR-008`, `SC-003`) because regular users are unauthorized on `/admin/users` and `v0.1.0` exposes no user-directory endpoint.

---

## Decision 6: Resilience Bug Fix, Stale-Response Guard, Per-Target Download Lock & Live Post-Mutation Sync

- **Decision**:
  1. **Fix legacy error-close bug in `VaultPanelPage.tsx`**: Remove `setHistoryDoc(null)` from the `catch` block of version loading; store non-`401` errors in `inspectorVersionsError` so the drawer remains open and renders an inline `role="alert"` recovery panel with «تلاش مجدد».
  2. **Monotonic `inspectorRequestSeqRef`**: Increment a dedicated `useRef<number>(0)` on every version fetch and on drawer close; discard any resolving or rejecting promise whose sequence no longer matches `inspectorRequestSeqRef.current` (preventing Document A's delayed response from overwriting Document B).
  3. **Per-target download lock & inline feedback**: Track `inspectorDownloadingTarget: "current" | string | null` (`"current"` or a specific `version.id`) alongside `inspectorActionError` and `inspectorActionSuccess` inside `VaultPanelPage` (cleared when closing or switching documents), preventing duplicate clicks on an active download target and surfacing `500 INTEGRITY_VERIFICATION_FAILED`, `503 AUDIT_UNAVAILABLE`, `403`, `404`, and network errors inside the drawer (`role="alert"`) while routing `401` immediately to `onUnauthorized` (dual-storage credential clear + dark `LoginPage`).
  4. **Stacked child modal `Escape` guard & focus restoration**: Capture `document.activeElement` when opening the drawer and restore focus on close; pass `hasStackedModal={Boolean(editingDoc || versioningDoc)}` so pressing `Escape` while a Slice 4 modal is open never dismisses the underlying drawer.
  5. **Live post-mutation synchronization**:
     - On `handleMetadataEditSubmit` success: immediately update `inspectorDoc` with the returned `DocumentResponse` if `inspectorDoc?.id === documentId` and refresh the documents table.
     - On `handleNewVersionSubmit` success: immediately patch `inspectorDoc` with the returned `DocumentVersionResponse` (`current_version_number`, `latest_version_id`, `updated_at`), re-fetch `listDocumentVersions(documentId)` so the new version appears at the top marked «نسخه فعلی», and refresh the documents table.
     - On `NewVersionModal` `409 VERSION_CONFLICT` «بارگذاری مجدد فهرست اسناد»: refresh both `loadDocuments` and (when `inspectorDoc` is open) synchronize `inspectorDoc` from refreshed results (or `client.getDocument(inspectorDoc.id)` if not on the current page) plus re-fetch `listDocumentVersions(inspectorDoc.id)`.
- **Rationale**:
  - Directly resolves every reliability, integrity, and synchronization requirement in `US3`, `US4`, `FR-007`, `FR-009`, and `Edge Cases` using only existing `v0.1.0` endpoints.
- **Alternatives Considered**:
  - *Closing the drawer before opening `NewVersionModal` / `MetadataEditModal`*: Rejected — contradicts `US3 AS4` and `Edge Cases` (Stacked Child Modal Dismissal), which explicitly require the open inspector to remain open and synchronize live upon mutation completion.
  - *Blocking all drawer interaction with a global spinner during download*: Rejected — per-target locking lets users continue reading metadata or copying SHA-256 digests while a specific version is verifying/downloading.
