---

description: "Actionable, dependency-ordered task list for Feature 002 Slice 3 (Document Inspector & Version History Drawer)"
---

# Tasks: Archival Vault UI Redesign — Slice 3: Document Inspector & Version History Drawer

**Input**: Design documents from `specs/002-vault-ui-redesign/slice-3-document-inspector/`

**Prerequisites**: `plan.md` (approved Design Lock), `spec.md` (clarified `Q1`, `Q2`, `Q3`), `research.md`, `data-model.md`, `quickstart.md`

**Scope Lock**: Strictly **Slice 3 (Document Inspector & Version History Drawer)** across the 8 target `frontend/src/` files defined in `plan.md` (plus final `PROJECT_STATE.md` sync). Zero modifications are permitted to `backend/`, `deploy/` (including `deploy/frontend.Dockerfile`), `specs/001-core-archival-vault/`, closed Slice 1 docs (`specs/002-vault-ui-redesign/{spec,plan,tasks,research,data-model,quickstart}.md`), closed Slice 2 docs (`specs/002-vault-ui-redesign/slice-2-vault-workspace/`), `frontend/package.json`, `frontend/package-lock.json`, `frontend/tailwind.config.ts`, `frontend/src/index.css`, `frontend/src/api/client.ts`, `frontend/src/auth/tokenStorage.ts`, `frontend/src/hooks/useMediaQuery.ts`, `frontend/src/App.tsx`, `frontend/src/components/TopHeaderBar.tsx`, `frontend/src/components/ClassificationBadge.tsx`, `frontend/src/components/SystemTagChips.tsx`, `frontend/src/pages/LoginPage.tsx`, `frontend/src/pages/GroupAdminPage.tsx`, `frontend/src/pages/SuperAdminPage.tsx`, or any of the 4 existing test suites (`persian_jalali.test.ts`, `vault_panel.test.tsx`, `login_page.test.tsx`, `vault_workspace_shell.test.tsx` — 38 tests total). Zero new `npm` packages may be installed.

**Tests**: MANDATORY per Constitution Principle VI & Gate 3. Every user story increment MUST include dedicated automated tests in `frontend/src/__tests__/document_inspector_drawer.test.tsx` plus full regression verification confirming all **38** existing tests pass **100% unmodified**.

**Governance Gates**: Every increment MUST satisfy Constitution Gates 3, 4, and 5 before advancing:
- **Gate 3 (Incremental Verification, Regression & Human Approval)**: Scope-appropriate tests and all 38 unmodified regression tests MUST pass and be reviewed; advancing to the next phase is strictly prohibited until explicit approval is granted by the project owner (human) (Principle VI).
- **Gate 4 (Security & Audit Verification)**: All new or modified access paths MUST preserve server-side RBAC/Default Deny, zero hardcoded secrets/tokens in source/config/history, zero `/admin/users` lookups, safe `401` dual-storage credential clearing, explicit fail-closed integrity/audit error handling (`500 INTEGRITY_VERIFICATION_FAILED`, `503 AUDIT_UNAVAILABLE`) without sensitive leaks, and 100% offline execution with zero external CDN URLs (Principle IV).
- **Gate 5 (Documentation & State Sync)**: Affected documentation and `PROJECT_STATE.md` MUST be updated before commit without contradicting approved specifications (Principle VII).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[Story]**: User story label for story phases (`[US1]`, `[US2]`, `[US3]`, `[US5]`, `[US4]`); omitted in Setup, Foundational, and Polish phases
- Exact file paths are included in every task description

## Path Conventions

- **Frontend utilities**: `frontend/src/utils/`
- **Frontend components**: `frontend/src/components/`
- **Frontend pages**: `frontend/src/pages/`
- **Frontend tests**: `frontend/src/__tests__/`
- **Project state**: `PROJECT_STATE.md`

---

## Phase 1: Setup & Baseline Verification

**Purpose**: Confirm a clean pre-implementation baseline on branch `002-vault-ui-redesign` where all 36 existing `Vault Dark Tokens` in `frontend/src/index.css` / `frontend/tailwind.config.ts` are present unmodified and all 38 existing automated tests pass before Slice 3 edits begin.

- [x] T001 Verify clean Slice 3 baseline inside `frontend/` by running `npm run typecheck` (`0` errors) and `npm run test -- --run` (confirming `38/38` tests pass across `persian_jalali.test.ts`, `vault_panel.test.tsx`, `login_page.test.tsx`, and `vault_workspace_shell.test.tsx`) and confirming all 36 existing `--vault-*` tokens and `.vault-skeleton-shimmer` / `.vault-focus-ring` / `.vault-cta-orange` / `.tabular-cell` utilities in `frontend/src/index.css` require zero edits (`FR-001`, `FR-002`, `SC-006`)

**Human Approval Checkpoint (Gate 3)**: Baseline verification results MUST be reviewed and approved before proceeding to Phase 2 (Principle VI).

---

## Phase 2: Foundational (Pure RBAC Evaluator, Q3/Formatting Helpers & Offline SVG Icons)

**Purpose**: Build the zero-dependency pure helper modules and two additive offline inline SVG icons required by all Slice 3 user stories without touching any existing UI layout yet.

**⚠️ CRITICAL**: No user story phase can begin until Phase 2 tasks complete and pass verification.

- [x] T002 [P] Create pure inspector formatting and clipboard helper module in `frontend/src/utils/inspectorFormatters.ts`, implementing `UploaderDisplay.isCurrentUser` (`data-model.md`), `UploaderDisplay.primaryLabel` (`data-model.md`), `UploaderDisplay.copyableFullId` (`data-model.md`), `FormattedFileSize.readable` (`data-model.md`), and `FormattedFileSize.exactBytes` (`data-model.md`): implement `formatUploaderIdentity(uploadedBy, currentUserId)` (`Q3`: «شما» when matching `me.user.id`, otherwise strictly 8-char shortened ID with full 36-char copyable UUID and zero backend lookups), `formatPersianFileSize(sizeBytes)` (Persian units `بایت`/`کیلوبایت`/`مگابایت`/`گیگابایت` with Persian decimal `٫` and exact comma-separated byte count in Persian digits), `deriveDocumentFolderPath(document, breadcrumbs)` (honest «مسیر پوشه» derived from matching `breadcrumbs` or ordered `document.system_tags` prefixed by «ریشه پوشه‌های مجاز», zero extra API calls), and `copyTextSafely(text)` (`navigator.clipboard.writeText` with safe `<textarea>` + `document.execCommand("copy")` fallback returning `Promise<boolean>` without throwing) (`FR-003`, `FR-005`, `FR-006`, `FR-008`)
- [x] T003 [P] Add pure `computeInspectorCapabilities(me, document)` RBAC capability evaluator to `frontend/src/utils/vaultPermissions.ts`, implementing `InspectorCapabilities.canWrite` (`data-model.md`), `InspectorCapabilities.canEditMetadata` (`data-model.md`), `InspectorCapabilities.footerPrimaryAction` (`data-model.md`), `InspectorCapabilities.showSecondaryDownload` (`data-model.md`), `InspectorCapabilities.isReadOnly` (`data-model.md`), `InspectorCapabilities.permissionBadgeLabel` (`data-model.md`), and `InspectorCapabilities.permissionBadgeTone` (`data-model.md`): enforce `canEditMetadata` strictly for `Super Admin` or original uploader with `WRITE`/`ADMIN`, and guarantee strictly one primary `#F26513` footer CTA (`"new_version"` for `WRITE`/`ADMIN`; `"download"` for `READ`-only) (`FR-005`, `FR-007`, `FR-011`)
- [x] T004 [P] Add self-contained offline inline SVG icons `CopyIcon` and `SpinnerIcon` (both `aria-hidden="true"`, with `SpinnerIcon` honoring `motion-reduce:animate-none`) to `frontend/src/components/WorkspaceIcons.tsx` with zero external packages or CDN dependencies (`FR-001`, `FR-003`)
- [x] T005 Verify Phase 2 compiles cleanly and preserves zero regressions by running `npm run typecheck` and `npm run test -- --run` inside `frontend/` (`38/38` existing tests passing) and confirming Gate 4 hygiene (zero new `npm` packages, zero external URLs, zero hardcoded secrets)

**Human Approval Checkpoint (Gate 3)**: Phase 2 helpers, icons, typecheck, and 38/38 regression results MUST be reviewed and approved by the project owner (human) before proceeding to User Story phases (Principle VI).

---

## Phase 3: User Story 1 — Dark RTL Slide-Over Shell, Two-Tab `Underline` Navigation & «مشخصات و فراداده» Tab (Priority: P1) 🎯 MVP

**Goal**: Deliver the conditionally mounted dark RTL `DocumentInspectorDrawer` (`480px` left-anchored slide-over on desktop, `100%` full-screen down to `320px` on mobile), uncluttered sticky `#12161E` header preserving the exact regression dialog contract, accessible two-tab `Underline` navigation (`2px` `#F26513` active underline), complete honest Tab 1 («مشخصات و فراداده») rendering with `Q3` uploader display and quick copy, clickable `document_number` table/card entry routing to `"details"` alongside «نسخه‌ها» routing to `"versions"` (`Q1`), and zero duplicate version fetches across tab switches.

**Independent Test**: Click a document's number/title in desktop table or mobile card → verify left-anchored dark drawer opens directly on «مشخصات و فراداده» with `2px` orange underline, uncluttered header, all real `DocumentResponse` fields with RTL/LTR isolation and `tabular-nums`, document-number quick copy + clipboard fallback, `Q3` uploader display («شما» vs 8-char ID + copy, zero `/admin/users`), tab switching to «تاریخچه نسخه‌ها» with zero duplicate `listDocumentVersions` calls, dismissal via «بستن»/backdrop/`Escape` with safe focus restoration, and `Ctrl+K` non-hijack.

### Implementation for User Story 1

- [x] T006 [US1] Create `DocumentInspectorDrawer` component scaffold in `frontend/src/components/DocumentInspectorDrawer.tsx` matching locked Design Lock nodes `42:132`–`42:171` and `43:22`–`43:56`, consuming exclusively the 36 existing `Vault Dark Tokens`, and implementing `InspectorTab` (`data-model.md`), `CopyFeedbackState.copiedKey` (`data-model.md`), `CopyFeedbackState.clipboardWarning` (`data-model.md`), `DocumentInspectorDrawerProps.document` (`data-model.md`), `DocumentInspectorDrawerProps.me` (`data-model.md`), `DocumentInspectorDrawerProps.activeTab` (`data-model.md`), `DocumentInspectorDrawerProps.onTabChange` (`data-model.md`), `DocumentInspectorDrawerProps.versions` (`data-model.md`), `DocumentInspectorDrawerProps.versionsLoading` (`data-model.md`), `DocumentInspectorDrawerProps.versionsError` (`data-model.md`), `DocumentInspectorDrawerProps.onRetryVersions` (`data-model.md`), `DocumentInspectorDrawerProps.folderPath` (`data-model.md`), `DocumentInspectorDrawerProps.downloadingTarget` (`data-model.md`), `DocumentInspectorDrawerProps.actionError` (`data-model.md`), `DocumentInspectorDrawerProps.actionSuccess` (`data-model.md`), `DocumentInspectorDrawerProps.onDismissFeedback` (`data-model.md`), `DocumentInspectorDrawerProps.hasStackedModal` (`data-model.md`), `DocumentInspectorDrawerProps.onClose` (`data-model.md`), `DocumentInspectorDrawerProps.onDownloadCurrent` (`data-model.md`), `DocumentInspectorDrawerProps.onDownloadVersion` (`data-model.md`), `DocumentInspectorDrawerProps.onOpenNewVersion` (`data-model.md`), `DocumentInspectorDrawerProps.onOpenMetadataEdit` (`data-model.md`), and `DocumentInspectorDrawerProps.onSelectTag` (`data-model.md`): render left-anchored `z-40` dimmed backdrop (`bg-[#050609]/64`) + `w-full sm:w-[480px] sm:max-w-[480px]` `#0E1116` panel (`role="dialog"`, `aria-modal="true"`, `aria-label="تاریخچه نسخه‌های سند"`), uncluttered `#12161E` sticky header (document icon box, `document_number` + quick-copy button, `vN` pill, dark `ClassificationBadge`, effective permission badge, accessible «بستن» button), accessible `role="tablist"` `Underline` tab bar («مشخصات و فراداده» and «تاریخچه نسخه‌ها» with Persian `tabular-nums` count pill and `2px` `#F26513` active underline), backdrop/`Escape` dismissal strictly suppressed when `hasStackedModal` is `true`, and safe focus restoration on unmount/close (falling back to a matching `[data-inspector-trigger-id]` control if the original row re-rendered during live sync) (`FR-002`, `FR-003`, `FR-004`, `FR-010`)
- [x] T007 [US1] Implement Tab 1 («مشخصات و فراداده») inside `frontend/src/components/DocumentInspectorDrawer.tsx` matching locked nodes `42:172`–`42:238` and `43:204`–`43:245`: render `#151A23` (`1px #232A36`) structured metadata cards for `document_number` (with one-click copy «کپی» → «کپی شد» via `copyTextSafely` and non-blocking inline Persian fallback notice if clipboard is unavailable), `document_source`, Jalali `document_date_jalali` (`dir="ltr"`, `.tabular-cell`), `current_version_number` pill, Jalali `created_at` & `updated_at` (`dir="ltr"`, `.tabular-cell`), `Q3` `uploaded_by` («شما» info pill vs muted 8-char `dir="ltr"` monospace ID + «کپی شناسه»), honestly derived «مسیر پوشه» + clickable locked dark `SystemTagChips` (`variant="dark"`, zero tag edit/delete controls), latest file summary card derived from already-fetched `versions` (`original_filename`, `detected_content_type`, Persian readable size + exact bytes, zero extra API calls), full wrapped `description` (or muted «توضیحی ثبت نشده است»), and informational-only `classification_level` note (`FR-002`, `FR-003`, `FR-005`, `FR-008`)
- [x] T008 [US1] Update `frontend/src/components/VaultDocumentsTable.tsx` to implement `VaultDocumentsTableProps.onOpenDetails` (`data-model.md`) alongside existing `VaultDocumentsTableProps.onOpenHistory` (`data-model.md`): convert `doc.document_number` inside both desktop table Column 1 and mobile card header into an accessible `<button type="button">` (`data-inspector-trigger-id={`doc-details-${doc.id}`}`) invoking `onOpenDetails ? onOpenDetails(doc) : onOpenHistory(doc)` with `.vault-focus-ring` and subtle hover emphasis, while preserving exact accessible names and DOM structure for all existing 38 tests (`دانلود`, `نسخه‌ها`, `نسخه جدید`, `ویرایش فراداده`, zero delete buttons) (`FR-004`, `FR-007`)
- [x] T009 [US1] Wire `DocumentInspectorDrawer` conditional mounting, smart default-tab routing (`Q1`), single-fetch-per-document behavior, and honest folder path derivation in `frontend/src/pages/VaultPanelPage.tsx`, implementing `VaultPanelPage.inspectorDoc` (`data-model.md`), `VaultPanelPage.inspectorTab` (`data-model.md`), `VaultPanelPage.inspectorVersions` (`data-model.md`), and `VaultPanelPage.inspectorVersionsLoading` (`data-model.md`): connect `VaultDocumentsTable` `onOpenDetails` → `"details"` and `onOpenHistory` → `"versions"`, issue `client.listDocumentVersions(doc.id)` once when opening a document (zero duplicate requests when toggling `inspectorTab`), and compute `folderPath` via `deriveDocumentFolderPath(inspectorDoc, breadcrumbs)` (`FR-004`, `FR-005`)

### Tests for User Story 1 (MANDATORY — Principle VI & Gate 3)

- [x] T010 [US1] Create `frontend/src/__tests__/document_inspector_drawer.test.tsx` with User Story 1 automated tests (plus pure unit tests for `inspectorFormatters.ts`) verifying: clicking `document_number` in desktop table and mobile card opens `role="dialog"` («تاریخچه نسخه‌های سند») directly on «مشخصات و فراداده» (`aria-selected="true"`, `2px` `#F26513` underline); clicking «نسخه‌ها» opens directly on «تاریخچه نسخه‌ها» with `original_filename` immediately visible; toggling tabs fires zero duplicate `listDocumentVersions` calls; all real `DocumentResponse` fields render in Persian RTL with `.tabular-cell` and `dir="ltr"` isolation (including «توضیحی ثبت نشده است» fallback when `description` is `null`); `Q3` `uploaded_by` renders «شما» for current user and muted 8-char ID + full-UUID copy for others with zero raw 36-char primary text and zero `listUsers` calls; document-number quick copy shows «کپی شد» and degrades gracefully when clipboard is unavailable; drawer unmounts when closed, dismisses via «بستن»/backdrop/`Escape`, restores focus to the invoking control, and prevents `Ctrl+K` focus hijack while open (`SC-001`, `SC-002`, `SC-003`, `SC-004`)

**Verification & Checkpoint (Gate 3)**: Run `npm run typecheck` and `npm run test -- --run` inside `frontend/` (confirming US1 tests + all 38 unmodified existing tests pass). Obtain explicit human approval before proceeding to Phase 4 (Principle VI).

---

## Phase 4: User Story 2 — «تاریخچه نسخه‌ها» Vertical Immutable Timeline, Cryptographic SHA-256 Copy & Per-Version Verified Downloads (Priority: P1)

**Goal**: Deliver Tab 2 («تاریخچه نسخه‌ها») as a server-ordered (newest-first) dark vertical immutable timeline featuring active latest-version emphasis (`#1B212C` + «نسخه فعلی»), historical `#151A23` version nodes, strictly real `DocumentVersionResponse` fields with clean RTL/LTR isolation, one-click full 64-character `sha256_digest` copy with transient green «کپی شد» confirmation, per-version SHA-256 verified download buttons with per-target busy lock («در حال راستی‌آزمایی و دانلود...»), and strictly zero forbidden delete/overwrite/rollback/preview controls.

**Independent Test**: Click «نسخه‌ها» on a multi-version document (`v3`, `v2`, `v1`), confirm newest-first timeline order, orange node dot + `#1B212C` + «نسخه فعلی» on `v3` vs slate dot + `#151A23` on `v2`/`v1`, clean RTL/LTR rendering of `original_filename`/`detected_content_type`/Persian file size/Jalali timestamp/`Q3` uploader, click «کپی اثرانگشت» (verifying full 64-char digest copy + green «کپی شد»), click «دانلود راستی‌آزمایی‌شده» on a historical version (verifying per-target busy lock blocking duplicate clicks and verified completion status without closing drawer), and verify zero delete/rollback/preview buttons exist.

### Implementation for User Story 2

- [x] T011 [US2] Implement Tab 2 («تاریخچه نسخه‌ها») vertical immutable timeline inside `frontend/src/components/DocumentInspectorDrawer.tsx` matching locked nodes `43:57`–`43:147` and `43:297`–`43:359`, consuming `InspectorDownloadTarget` (`data-model.md`): render immutability header strip («نسخه‌های تغییرناپذیر • راستی‌آزمایی پیش‌ازارسال SHA-256»), newest-first vertical timeline items with right-side `16px` node rail (`8px` `#F26513` dot for active latest version, `#64748B` dot for historical versions, `1px #232A36` connector line except on last node), `#1B212C` card with soft green «نسخه فعلی» pill for `ver.id === document.latest_version_id || ver.version_number === document.current_version_number` vs `#151A23` cards for historical versions, `v{version_number}` (`dir="ltr"`, `.tabular-cell`), Jalali `created_at` (`dir="ltr"`, `.tabular-cell`), truncated `original_filename` with full `title`, cleanly separated `detected_content_type` (`dir="ltr"`) + `•` + Persian readable size (exact bytes on `title`), `Q3` uploader badge/short ID + optional copy, `#0E1116` `SHA-256` digest row (`ver.sha256_digest.slice(0, 12)…`, `dir="ltr"`, monospace `.tabular-cell`, full digest `title`) paired with «کپی اثرانگشت» → green «کپی شد» (`CheckIcon`) button copying the full 64-char digest, and secondary dark «دانلود راستی‌آزمایی‌شده» button entering disabled busy state (`SpinnerIcon` + «در حال راستی‌آزمایی و دانلود...») when `downloadingTarget === ver.id`, with strictly zero delete/overwrite/rollback/preview controls (`FR-002`, `FR-003`, `FR-006`, `FR-007`, `FR-008`)
- [x] T012 [US2] Implement per-target inspector download orchestration (`"current"` and specific `version.id`) in `frontend/src/pages/VaultPanelPage.tsx`, implementing `VaultPanelPage.inspectorDownloadingTarget` (`data-model.md`), `VaultPanelPage.inspectorActionSuccess` (`data-model.md`), and `VaultPanelPage.inspectorActionError` (`data-model.md`): prevent duplicate concurrent clicks on the active download target, invoke `client.downloadDocument(documentId, versionId)`, trigger browser blob download + `URL.revokeObjectURL`, display inline Persian SHA-256 verified download confirmation inside the open drawer without closing it, and clear feedback cleanly on document switch or drawer close (`FR-006`, `FR-007`)

### Tests for User Story 2 (MANDATORY — Principle VI & Gate 3)

- [x] T013 [US2] Add User Story 2 automated tests to `frontend/src/__tests__/document_inspector_drawer.test.tsx` verifying: newest-first vertical timeline ordering (`v3` → `v2` → `v1`), latest version `#1B212C` surface + «نسخه فعلی» badge vs `#151A23` historical cards, strict real `DocumentVersionResponse` field rendering with `dir="ltr"` + `.tabular-cell` and `Q3` uploader display, one-click «کپی اثرانگشت» copying the full 64-character `sha256_digest` with green «کپی شد» feedback (and safe clipboard fallback), per-version «دانلود راستی‌آزمایی‌شده» locking only that version button («در حال راستی‌آزمایی و دانلود...»), blocking duplicate concurrent clicks, invoking `downloadDocument(doc.id, ver.id)`, showing inline Persian confirmation without closing drawer, and asserting strictly zero delete, rollback, overwrite, or inline-preview buttons exist (`SC-001`, `SC-002`, `SC-003`, `SC-005`)

**Verification & Checkpoint (Gate 3)**: Run `npm run typecheck` and `npm run test -- --run` inside `frontend/` (confirming US1 + US2 + all 38 unmodified existing tests pass). Obtain explicit human approval before proceeding to Phase 5 (Principle VI).

---

## Phase 5: User Story 3 — Sticky Action Footer, Strict Single-Orange-CTA RBAC Matrix & Live Synchronized Slice 4 Modal Bridge (Priority: P1)

**Goal**: Deliver the pinned `#12161E` Sticky Action Footer and Tab 1 conditional «ویرایش فراداده» button strictly enforcing `Q2`'s 4-persona RBAC matrix and the maximum-one-orange-CTA (`#F26513`) rule, paired with stacked child-modal `Escape` protection (`z-50` over `z-40`) and immediate live synchronization of both inspector tabs and the underlying documents table after `MetadataEditModal`, `NewVersionModal`, or `409 VERSION_CONFLICT` recovery.

**Independent Test**: Render the inspector across all 4 authorization personas (`READ`-only, `WRITE` non-uploader, `WRITE` original uploader, `Super Admin`), assert exact Sticky Footer button arrangement (strictly 1 `.vault-cta-orange` CTA in every persona) and exact «ویرایش فراداده» gating, launch `MetadataEditModal` and `NewVersionModal` from the open inspector (verifying `Escape` does not dismiss the drawer while a modal is stacked), complete both mutations plus a `409 VERSION_CONFLICT` refresh, and confirm both inspector tabs and the table synchronize immediately.

### Implementation for User Story 3

- [x] T014 [US3] Implement Sticky Action Footer (`#12161E`, `1px #232A36` top border) and Tab 1 RBAC action block inside `frontend/src/components/DocumentInspectorDrawer.tsx` matching locked nodes `42:239`–`42:251`, `43:148`–`43:156`, and `43:246`–`43:257`, driven strictly by `computeInspectorCapabilities(me, document)`: for `WRITE`/`ADMIN` render orange `.vault-cta-orange` (`data-primary-cta="true"`) «+ بارگذاری نسخه جدید» wired to `onOpenNewVersion` beside secondary dark «دانلود نسخه جاری» (busy-locked when `downloadingTarget === "current"`); for `READ`-only omit «+ بارگذاری نسخه جدید» and «ویرایش فراداده» completely, show the muted read-only notice inside Tab 1, and promote «دانلود نسخه جاری» as the sole orange `.vault-cta-orange` (`data-primary-cta="true"`) footer CTA; render secondary dark «ویرایش فراداده» inside Tab 1 strictly when `capabilities.canEditMetadata` is `true` (`FR-002`, `FR-005`, `FR-007`, `FR-011`)
- [x] T015 [US3] Wire stacked child-modal precedence (`hasStackedModal={Boolean(editingDoc || versioningDoc)}`) and live post-mutation synchronization in `frontend/src/pages/VaultPanelPage.tsx`: update `handleMetadataEditSubmit` to capture the returned `DocumentResponse` and immediately refresh `inspectorDoc` (when matching `documentId`) alongside `loadDocuments`; update `handleNewVersionSubmit` to capture the returned `DocumentVersionResponse`, immediately patch `inspectorDoc` (`current_version_number`, `latest_version_id`, `updated_at`), re-fetch `listDocumentVersions(documentId)`, and reconcile `inspectorDoc` from the refreshed documents page; wire `NewVersionModal`'s `onRefreshRequested` (`409 VERSION_CONFLICT`) to refresh both `loadDocuments` and the open `inspectorDoc` snapshot (falling back to `client.getDocument(inspectorDoc.id)` if absent from the refreshed page) plus re-fetch `listDocumentVersions(inspectorDoc.id)` (`FR-004`, `FR-007`)

### Tests for User Story 3 (MANDATORY — Principle VI & Gate 3)

- [x] T016 [US3] Add User Story 3 automated tests to `frontend/src/__tests__/document_inspector_drawer.test.tsx` verifying: pure unit matrix for `computeInspectorCapabilities` and full rendered drawer across all 4 personas (`READ`-only user, `WRITE` non-uploader, `WRITE` original uploader, `Super Admin`), confirming strictly `1` `.vault-cta-orange` (`data-primary-cta="true"`) button inside the open drawer in every persona and exact hiding/showing of «+ بارگذاری نسخه جدید», «ویرایش فراداده», and muted `READ` notice; stacked `MetadataEditModal` / `NewVersionModal` (`z-50`) suppressing `Escape` dismissal on the underlying drawer; immediate live synchronization of header, Tab 1 metadata, Tab 2 version timeline («نسخه فعلی»), and background table upon `MetadataEditModal` save, `NewVersionModal` upload, and `409 VERSION_CONFLICT` «بارگذاری مجدد فهرست اسناد» (`SC-001`, `SC-004`, `SC-006`)

**Verification & Checkpoint (Gate 3)**: Run `npm run typecheck` and `npm run test -- --run` inside `frontend/` (confirming US1–US3 + all 38 unmodified existing tests pass) and verify Gate 4 RBAC enforcement. Obtain explicit human approval before proceeding to Phase 6 (Principle VI).

---

## Phase 6: User Story 5 — Backward-Compatible `DocumentModals.tsx` Adapter & Complete 38-Test Non-Regression (Priority: P1)

**Goal**: Complete the clean extraction out of `DocumentModals.tsx` via a thin backward-compatible `VersionHistoryDrawer` adapter leaving Slice 4 modals untouched, verify locked ancestor `SystemTagChips` click-to-filter continuity from Tab 1 into the workspace, and prove 100% non-regression across all 38 existing unmodified automated tests.

**Independent Test**: Render `VersionHistoryDrawer` imported from `DocumentModals.tsx` using its legacy prop contract, verify clicking a locked system tag chip inside Tab 1 adds it to the workspace logical `AND` filter without exposing any tag edit/delete controls, and execute all 4 existing test suites completely unmodified (`38/38` passing).

### Implementation for User Story 5

- [x] T017 [US5] Replace the legacy light-mode `VersionHistoryDrawer` body inside `frontend/src/components/DocumentModals.tsx` with a thin backward-compatible adapter forwarding `VersionHistoryDrawerProps.document` (`data-model.md`), `VersionHistoryDrawerProps.versions` (`data-model.md`), `VersionHistoryDrawerProps.loading` (`data-model.md`), `VersionHistoryDrawerProps.onClose` (`data-model.md`), and `VersionHistoryDrawerProps.onDownloadVersion` (`data-model.md`) to `DocumentInspectorDrawer` in `"versions"` mode while leaving `UploadDocumentModal`, `MetadataEditModal`, and `NewVersionModal` 100% untouched (`FR-001`, `FR-004`)

### Tests for User Story 5 (MANDATORY — Principle VI & Gate 3)

- [x] T018 [US5] Add User Story 5 compatibility & tag-filter integration tests to `frontend/src/__tests__/document_inspector_drawer.test.tsx` verifying: direct import of `VersionHistoryDrawer` from `DocumentModals.tsx` renders the dark inspector contract cleanly; clicking a locked ancestor `SystemTagChips` button inside Tab 1 adds the tag to the Vault Workspace's logical `AND` filter with zero tag edit/remove controls on the document; execute unmodified `persian_jalali.test.ts` (`7`), `vault_panel.test.tsx` (`4`), `login_page.test.tsx` (`11`), and `vault_workspace_shell.test.tsx` (`16`) confirming all `38/38` existing tests pass (`SC-006`)

**Verification & Checkpoint (Gate 3)**: Run `npm run typecheck` and `npm run test -- --run` inside `frontend/` confirming 0 regressions across all 38 existing tests plus US1/US2/US3/US5 tests. Obtain explicit human approval before proceeding to Phase 7 (Principle VI).

---

## Phase 7: User Story 4 — Four Operational Drawer States, Integrity/Audit/Auth Recovery, Stale-Response Guard & Responsive Mobile Polish (Priority: P2)

**Goal**: Deliver rock-solid dark operational resilience inside the inspector across all 4 states (Skeleton Shimmer Loading, Populated Timeline, Persian Empty, recoverable inline Error keeping the drawer open with «تلاش مجدد»), explicit inline handling of `500 INTEGRITY_VERIFICATION_FAILED` and `503 AUDIT_UNAVAILABLE`, `401` dual-storage credential clearing, monotonic `inspectorRequestSeqRef` stale-response protection across rapid document switches, and full-screen zero-overflow mobile polish down to `320px`.

**Independent Test**: Verify `3` dark Skeleton Shimmer cards (`aria-busy="true"`), Empty state (`items: []`), version-fetch failure keeping drawer open + «تلاش مجدد» recovery, `500 INTEGRITY_VERIFICATION_FAILED` and `503 AUDIT_UNAVAILABLE` inline download alerts, `401` dual-storage credential clear to dark `LoginPage`, rapid Document A → Document B out-of-order response discarding, and mobile `390×844` / `320px` full-screen containment with zero horizontal overflow.

### Implementation for User Story 4

- [x] T019 [US4] Complete all four operational drawer states and responsive mobile containment inside `frontend/src/components/DocumentInspectorDrawer.tsx` matching locked nodes `43:407`–`43:534` and `43:22`: render `3` dark animated `Skeleton Shimmer` timeline placeholder cards (`aria-busy="true"`, `.vault-skeleton-shimmer`, reduced-motion safe) while `versionsLoading` is `true` (keeping header, tabs, Tab 1 metadata, and sticky footer responsive); render calm dark Persian empty card («نسخه‌ای برای این سند ثبت نشده است.») when `versions.length === 0`; render inset `#090B0F` dark `role="alert"` fetch error card (`border-[var(--vault-error-border)]`) with «تلاش مجدد» wired to `onRetryVersions`; render top-of-body inline `role="alert"` banner (`--vault-semantic-danger-tint`, `--vault-error-border`, `--vault-error-text`) for `actionError` and `role="status"` banner for `actionSuccess` with dismiss button; enforce `min-w-0`, `overflow-x-hidden`, long-filename/doc-number truncation with `title`, wrapped description/tags, and full-width sticky header/body/footer down to `320px` (`FR-002`, `FR-009`, `FR-010`)
- [x] T020 [US4] Harden inspector async lifecycle and error recovery in `frontend/src/pages/VaultPanelPage.tsx`, implementing `VaultPanelPage.inspectorVersionsError` (`data-model.md`) and `VaultPanelPage.inspectorRequestSeqRef` (`data-model.md`): remove the legacy `setHistoryDoc(null)` bug on non-`401` `listDocumentVersions` errors so the drawer remains open with inline recovery and «تلاش مجدد»; guard every version fetch and drawer close with monotonic `inspectorRequestSeqRef` so stale responses from earlier documents are discarded; route any `401 Unauthorized` from version list, document refresh, or download immediately to `onUnauthorized` (dual-storage clear → dark `LoginPage`); map `500 INTEGRITY_VERIFICATION_FAILED`, `503 AUDIT_UNAVAILABLE`, `403`, `404`, and network download failures into `inspectorActionError` (`role="alert"`) inside the open drawer without leaking tokens (`FR-009`, `FR-011`)

### Tests for User Story 4 (MANDATORY — Principle VI & Gate 3)

- [x] T021 [US4] Add User Story 4 automated tests to `frontend/src/__tests__/document_inspector_drawer.test.tsx` verifying: deferred `listDocumentVersions` renders `3` dark `Skeleton Shimmer` cards with `aria-busy="true"` while Tab 1 remains usable; empty `items: []` renders «نسخه‌ای برای این سند ثبت نشده است.»; rejected `listDocumentVersions` keeps the drawer open with dark `role="alert"` and clicking «تلاش مجدد» recovers cleanly; download rejecting with `500 INTEGRITY_VERIFICATION_FAILED` and `503 AUDIT_UNAVAILABLE` clears the busy button lock and displays exact mapped Persian `role="alert"` banners inside the open drawer without token leaks; `401 Unauthorized` during version fetch or download clears both `sessionStorage` and `localStorage` (+ RAM fallback) and returns to dark `LoginPage`; rapidly opening Document A (slow) then Document B (fast) discards Document A's late response (`inspectorRequestSeqRef`); and mobile viewport (`390×844` / `320px`) renders full-width `w-full overflow-x-hidden` classes cleanly (`SC-005`)

**Verification & Checkpoint (Gate 3)**: Run `npm run typecheck` and `npm run test -- --run` inside `frontend/` confirming all US1–US5 tests and all 38 unmodified existing tests pass. Obtain explicit human approval before proceeding to Phase 8 (Principle VI).

---

## Phase 8: Polish, Gate 4 Security/Offline/Lock Audit, Final Verification & Documentation Sync

**Purpose**: Perform final code transparency review, Constitution Gate 4 security/offline/locked-file audit, full automated `typecheck` / `test` / `build` verification gates, `quickstart.md` validation checklist, and bilingual `PROJECT_STATE.md` synchronization before commit.

- [x] T022 [P] Review code readability, strict TypeScript hygiene (`noUnusedLocals`/`noUnusedParameters`), bidirectional RTL/LTR isolation, `tabular-nums` coverage, and concise rationale comments across all 8 created/modified Slice 3 files in `frontend/src/` (`inspectorFormatters.ts`, `vaultPermissions.ts`, `WorkspaceIcons.tsx`, `DocumentInspectorDrawer.tsx`, `VaultDocumentsTable.tsx`, `DocumentModals.tsx`, `VaultPanelPage.tsx`, `document_inspector_drawer.test.tsx`) per Constitution Principle VII
- [x] T023 Perform Constitution Gate 4 Security, Scope & Offline Audit: confirm via `git diff --name-only` zero modifications to `backend/`, `deploy/` (`deploy/frontend.Dockerfile`), `specs/001-core-archival-vault/`, closed Slice 1/Slice 2 docs, `frontend/package.json`, `frontend/package-lock.json`, `frontend/tailwind.config.ts`, `frontend/src/index.css`, `frontend/src/api/client.ts`, `frontend/src/auth/tokenStorage.ts`, `frontend/src/hooks/useMediaQuery.ts`, `frontend/src/App.tsx`, `TopHeaderBar.tsx`, `ClassificationBadge.tsx`, `SystemTagChips.tsx`, `LoginPage.tsx`, `GroupAdminPage.tsx`, `SuperAdminPage.tsx`, and all 4 locked test files (`persian_jalali.test.ts`, `vault_panel.test.tsx`, `login_page.test.tsx`, `vault_workspace_shell.test.tsx`); verify zero external CDN URLs, zero hardcoded tokens/secrets, zero raw token echo in UI alerts, zero `/admin/users` calls, and zero forbidden delete/rollback/preview controls (`FR-001`, `FR-003`, `FR-011`)
- [x] T024 Execute final automated verification gates inside `frontend/`: run `npm run typecheck` (`0` errors), `npm run test -- --run` (confirming `38/38` unmodified existing tests + all new Slice 3 tests in `document_inspector_drawer.test.tsx` pass), and `npm run build` (verifying 100% offline bundle in `frontend/dist/` with zero external font/icon URLs) per `specs/002-vault-ui-redesign/slice-3-document-inspector/quickstart.md` (`SC-001`, `SC-002`, `SC-003`, `SC-004`, `SC-005`, `SC-006`)
- [x] T025 Complete `specs/002-vault-ui-redesign/slice-3-document-inspector/quickstart.md` validation checklist and update `PROJECT_STATE.md` (both English and Persian sections) with Slice 3 completion status, verified test/build metrics, and next steps before commit (Constitution Gate 5 & Principle VII)

**Final Human Approval Checkpoint (Gate 3)**: All verification gates (`npm run typecheck`, `npm run test -- --run`, `npm run build`), Security & Offline Audit (Gate 4), `quickstart.md` checklist, and `PROJECT_STATE.md` sync (Gate 5) MUST pass and be reviewed by the project owner (human) before committing Slice 3 or beginning Slice 4 (Principle VI).

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1 (Setup & Baseline — `T001`)**: Starts immediately upon Tasks/Analyze approval. Blocks Phase 2 until baseline verification passes.
- **Phase 2 (Foundational — `T002`–`T005`)**: Depends on Phase 1. `T002` (`inspectorFormatters.ts`), `T003` (`vaultPermissions.ts`), and `T004` (`WorkspaceIcons.tsx`) touch 3 disjoint files and run in parallel `[P]`, followed by `T005` verification. Blocks all User Story phases until approved.
- **Phase 3 (User Story 1, P1 — `T006`–`T010`)**: Depends on Phase 2. `T006` (`DocumentInspectorDrawer.tsx` scaffold) → `T007` (Tab 1 metadata) → `T008` (`VaultDocumentsTable.tsx` clickable `document_number`) → `T009` (`VaultPanelPage.tsx` smart default-tab wiring) → `T010` (US1 tests). Delivers Slice 3 MVP.
- **Phase 4 (User Story 2, P1 — `T011`–`T013`)**: Depends on Phase 3. `T011` (`DocumentInspectorDrawer.tsx` Tab 2 timeline) → `T012` (`VaultPanelPage.tsx` per-target download lock) → `T013` (US2 tests).
- **Phase 5 (User Story 3, P1 — `T014`–`T016`)**: Depends on Phase 4. `T014` (`DocumentInspectorDrawer.tsx` Sticky Footer & RBAC actions) → `T015` (`VaultPanelPage.tsx` live modal sync & stacked `Escape` guard) → `T016` (US3 tests).
- **Phase 6 (User Story 5, P1 — `T017`–`T018`)**: Depends on Phase 5. `T017` (`DocumentModals.tsx` backward-compatible adapter) → `T018` (US5 compatibility/tag tests + full 38/38 regression run).
- **Phase 7 (User Story 4, P2 — `T019`–`T021`)**: Depends on Phase 6. `T019` (`DocumentInspectorDrawer.tsx` 4 states + mobile overflow hardening) → `T020` (`VaultPanelPage.tsx` error-keep-open fix, `inspectorRequestSeqRef`, `500`/`503`/`401`) → `T021` (US4 tests).
- **Phase 8 (Polish & Final Gates — `T022`–`T025`)**: Depends on all User Stories (Phases 3–7). `T022` and `T023` precede `T024` (`typecheck`/`test`/`build` offline verification) and `T025` (`quickstart.md` + `PROJECT_STATE.md`).

### Parallel Opportunities

- **Phase 2**: `T002` (`inspectorFormatters.ts`), `T003` (`vaultPermissions.ts`), and `T004` (`WorkspaceIcons.tsx`) execute concurrently with zero file overlap.
- **Phase 3 (partial)**: `T008` (`VaultDocumentsTable.tsx`) operates on a disjoint file from `T006`/`T007` (`DocumentInspectorDrawer.tsx`) and can execute alongside them before `T009` integrates both into `VaultPanelPage.tsx`.
- **Phase 8**: `T022` (code review/hygiene) and `T023` (Gate 4 diff/security/offline audit) can run concurrently prior to `T024` and `T025`.

---

## Parallel Example: Phase 2 (Foundational)

```text
# Execute all three independent foundational modules concurrently (zero file overlap):
Task T002: Create Q3 uploader, Persian file size, folder path & safe clipboard helpers in frontend/src/utils/inspectorFormatters.ts
Task T003: Add pure computeInspectorCapabilities RBAC evaluator in frontend/src/utils/vaultPermissions.ts
Task T004: Add offline inline SVG CopyIcon & SpinnerIcon in frontend/src/components/WorkspaceIcons.tsx
```

---

## Implementation Strategy

### MVP First (Phases 1–3: Setup + Foundational + User Story 1)

1. Complete Phase 1 (baseline verification: `0` typecheck errors, `38/38` green) → obtain human approval.
2. Complete Phase 2 (`inspectorFormatters.ts`, `vaultPermissions.ts`, `WorkspaceIcons.tsx`) → verify `38/38` green → obtain human approval.
3. Complete Phase 3 (US1: `DocumentInspectorDrawer.tsx` dark shell + Tab 1 «مشخصات و فراداده», `VaultDocumentsTable.tsx` clickable `document_number`, `VaultPanelPage.tsx` smart default-tab entry, US1 tests) → verify & obtain human approval (Slice 3 MVP!).

### Incremental Completion (Phases 4–8)

4. Add Phase 4 (US2: Tab 2 «تاریخچه نسخه‌ها» vertical immutable timeline, `SHA-256` copy, per-version busy-locked verified downloads) → verify & approve.
5. Add Phase 5 (US3: Sticky Action Footer strict single-orange-CTA RBAC matrix across all 4 personas + live synchronized Slice 4 modal bridge) → verify & approve.
6. Add Phase 6 (US5: backward-compatible `VersionHistoryDrawer` adapter in `DocumentModals.tsx`, Tab 1 tag-filter continuity, full 38/38 unmodified regression proof) → verify & approve.
7. Add Phase 7 (US4: 4 operational states, keep-open error recovery + «تلاش مجدد», `500`/`503`/`401` handling, `inspectorRequestSeqRef` stale-response guard, `320px` mobile zero-overflow hardening) → verify & approve.
8. Execute Phase 8 (code transparency review, Gate 4 security/offline/lock audit, `typecheck`/`test`/`build` offline gates, `quickstart.md` checklist, `PROJECT_STATE.md` sync) → final human approval before commit.

---

## Notes

- `[P]` tasks operate on disjoint files with no incomplete dependencies.
- `[US1]`–`[US5]` labels map every story task directly to `specs/002-vault-ui-redesign/slice-3-document-inspector/spec.md`.
- Every `data-model.md` entity and constrained field (`InspectorTab`, `InspectorCapabilities.*`, `UploaderDisplay.*`, `FormattedFileSize.*`, `InspectorDownloadTarget`, `CopyFeedbackState.*`, `VaultPanelPage.*`, `DocumentInspectorDrawerProps.*`, `VaultDocumentsTableProps.*`, `VersionHistoryDrawerProps.*`) is explicitly cited in its implementing task.
- Strictly zero modifications to `backend/`, `deploy/`, `specs/001-core-archival-vault/`, closed Slice 1/Slice 2 docs, `package.json`, `package-lock.json`, `tailwind.config.ts`, `index.css`, `api/client.ts`, `LoginPage.tsx`, `GroupAdminPage.tsx`, `SuperAdminPage.tsx`, or any of the 4 existing test files (`FR-001`, `SC-006`).
- STOP at every Human Approval Checkpoint (Gate 3) and update `PROJECT_STATE.md` before committing (Gate 5).
