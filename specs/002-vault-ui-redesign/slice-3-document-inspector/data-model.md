# Phase 1 Data & UI State Model: Slice 3 — Document Inspector & Version History Drawer

**Feature**: `002-vault-ui-redesign` (Slice 3: Document Inspector & Version History Drawer) | **Date**: 2026-12-07

> **Backend Invariance Note**: Slice 3 introduces **zero** backend entities, database tables, migrations, or API contract changes. All `v0.1.0` TypeScript interfaces and methods in `frontend/src/api/client.ts` (`DocumentResponse`, `DocumentVersionResponse`, `MeResponse`, `FolderResponse`, `ApiClientError`, `listDocumentVersions`, `downloadDocument`, `getDocument`, `updateDocumentMetadata`, `uploadDocumentVersion`) remain 100% untouched. This document defines only the client-side UI state models, pure capability/formatting types, component prop contracts, and state transitions for Slice 3.

---

## 1. Client-Side Types & Pure Helper Models

### `InspectorTab`
- **Values**: `"details" | "versions"`
- **Persian Labels**:
  - `"details"` → `"مشخصات و فراداده"`
  - `"versions"` → `"تاریخچه نسخه‌ها"`
- **Smart Default-Tab Routing (`Q1`, `FR-004`)**:
  - Triggered by clicking a document's number/title in `VaultDocumentsTable` (desktop row or mobile card) → `"details"`.
  - Triggered by clicking the «نسخه‌ها» action button in `VaultDocumentsTable` (desktop row or mobile card) → `"versions"`.

### `InspectorCapabilities` (`frontend/src/utils/vaultPermissions.ts` — `Q2`, `FR-005`, `FR-007`)
| Field | Type | Computation / Semantics |
| --- | --- | --- |
| `canWrite` | `boolean` | `document.effective_permission === "WRITE" \|\| document.effective_permission === "ADMIN"` |
| `canEditMetadata` | `boolean` | `me.user.is_super_admin \|\| (document.uploaded_by === me.user.id && canWrite)` — controls visibility of secondary «ویرایش فراداده» button inside «مشخصات و فراداده» tab. |
| `footerPrimaryAction` | `"new_version" \| "download"` | `"new_version"` when `canWrite === true` (orange «+ بارگذاری نسخه جدید»); `"download"` when `canWrite === false` (orange «دانلود نسخه جاری»). Guarantees strictly **1** `#F26513` CTA in every authorization persona. |
| `showSecondaryDownload` | `boolean` | `true` iff `canWrite === true` (renders secondary dark «دانلود نسخه جاری» beside orange «+ بارگذاری نسخه جدید»). |
| `isReadOnly` | `boolean` | `!canWrite` — renders subtle read-only notice inside «مشخصات و فراداده» and hides all write/edit controls. |
| `permissionBadgeLabel` | `string` | `"فقط‌خواندنی (READ)"` \| `"قابل ویرایش (WRITE)"` \| `"دسترسی کامل (ADMIN)"` |
| `permissionBadgeTone` | `"muted" \| "info"` | `"muted"` for `READ`; `"info"` (`#38BDF8` / `12%` tint) for `WRITE` and `ADMIN`. |

### `UploaderDisplay` (`frontend/src/utils/inspectorFormatters.ts` — `Q3`, `FR-008`)
| Field | Type | Semantics |
| --- | --- | --- |
| `isCurrentUser` | `boolean` | `uploadedBy === currentUserId` |
| `primaryLabel` | `string` | `"شما"` when `isCurrentUser === true`; otherwise strictly `uploadedBy.slice(0, 8)` (muted LTR monospace `tabular-nums`, never the raw 36-char UUID as primary text). |
| `copyableFullId` | `string \| null` | `null` when `isCurrentUser === true`; full 36-character `uploadedBy` UUID when `isCurrentUser === false` (backing the optional «کپی شناسه» button). |

### `FormattedFileSize` (`frontend/src/utils/inspectorFormatters.ts` — `FR-003`, `FR-006`)
| Field | Type | Example (`size_bytes = 2516582`) |
| --- | --- | --- |
| `readable` | `string` | `"۲٫۴ مگابایت"` (or `"۲ کیلوبایت"`, `"۵۱۲ بایت"`, Persian digits + `٫` decimal separator) |
| `exactBytes` | `string` | `"۲,۵۱۶,۵۸۲ بایت"` (accessible in latest-file card and `title` tooltip on version nodes) |

### `InspectorDownloadTarget`
- **Values**: `"current" | string | null`
- **Semantics**: `"current"` locks the Sticky Footer «دانلود نسخه جاری» button while `GET /api/v1/documents/{id}/download` is in flight; a specific `version.id` locks only that version card's «دانلود راستی‌آزمایی‌شده» button while `GET /api/v1/documents/{id}/versions/{version_id}/download` is in flight; `null` indicates no active inspector download.

### `CopyFeedbackState` (Local Inside `DocumentInspectorDrawer.tsx`)
| Field | Type | Default | Purpose |
| --- | --- | --- | --- |
| `copiedKey` | `string \| null` | `null` | Identifies the actively confirmed copy target (`"doc-number"`, `"doc-uploader"`, `"ver-sha:{versionId}"`, `"ver-uploader:{versionId}"`), switching its label to «کپی شد» with semantic green styling for ~2 seconds. |
| `clipboardWarning` | `string \| null` | `null` | Non-blocking inline Persian fallback notice shown if `navigator.clipboard` and fallback copy are unavailable/denied in the browser context. |

### `VaultPanelPage` Inspector State Slice
| State Field | Type | Default | Purpose |
| --- | --- | --- | --- |
| `inspectorDoc` | `DocumentResponse \| null` | `null` | Active inspected document; controls conditional mounting of `DocumentInspectorDrawer`. |
| `inspectorTab` | `InspectorTab` | `"versions"` | Active `Underline` tab; set to `"details"` or `"versions"` by entry point and freely toggleable by user without re-fetching. |
| `inspectorVersions` | `DocumentVersionResponse[]` | `[]` | Server-ordered (newest-first) immutable version list for `inspectorDoc`. |
| `inspectorVersionsLoading` | `boolean` | `false` | Drives dark `Skeleton Shimmer` placeholders in «تاریخچه نسخه‌ها» and latest-file card loading indicator in «مشخصات و فراداده». |
| `inspectorVersionsError` | `string \| null` | `null` | Non-`401` version fetch error displayed inline (`role="alert"`) inside the open drawer with «تلاش مجدد» (never closes drawer). |
| `inspectorDownloadingTarget` | `InspectorDownloadTarget` | `null` | Per-target download busy lock preventing concurrent duplicate requests. |
| `inspectorActionError` | `string \| null` | `null` | Inline dark Persian error banner (`role="alert"`) inside the drawer for `500 INTEGRITY_VERIFICATION_FAILED`, `503 AUDIT_UNAVAILABLE`, `403`, `404`, or network download failures. |
| `inspectorActionSuccess` | `string \| null` | `null` | Inline dark Persian status banner (`role="status"`) confirming SHA-256 verified download readiness. |
| `inspectorRequestSeqRef` | `React.MutableRefObject<number>` | `0` | Monotonic stale-response sequence guard discarding out-of-order `listDocumentVersions` settlements on rapid document switching or drawer close. |

---

## 2. Component Prop Contracts

### `DocumentInspectorDrawerProps` (`frontend/src/components/DocumentInspectorDrawer.tsx`)
| Prop | Type | Required | Purpose |
| --- | --- | --- | --- |
| `document` | `DocumentResponse` | Yes | Authoritative `v0.1.0` document snapshot rendered across header, «مشخصات و فراداده», and sticky footer. |
| `me` | `MeResponse` | Yes | Server-verified identity governing `computeInspectorCapabilities` (`Q2`) and `formatUploaderIdentity` (`Q3`). |
| `activeTab` | `InspectorTab` | Yes | Controlled active tab (`"details"` or `"versions"`). |
| `onTabChange` | `(tab: InspectorTab) => void` | Yes | Switches between tabs cleanly without re-fetching versions. |
| `versions` | `readonly DocumentVersionResponse[]` | Yes | Newest-first immutable versions from `GET /api/v1/documents/{id}/versions`. |
| `versionsLoading` | `boolean` | Yes | Renders dark `Skeleton Shimmer` timeline placeholders (`aria-busy="true"`). |
| `versionsError` | `string \| null` | Yes | Renders inline recoverable `role="alert"` error card with «تلاش مجدد» while keeping drawer open. |
| `onRetryVersions` | `() => void` | Yes | Re-executes `GET /api/v1/documents/{id}/versions` for the current document. |
| `folderPath` | `string` | Yes | Honestly derived read-only folder path («مسیر پوشه») from `deriveDocumentFolderPath`. |
| `downloadingTarget` | `InspectorDownloadTarget` | Yes | Locks the active download target button (`"current"` or `version.id`). |
| `actionError` | `string \| null` | Yes | Inline dark Persian alert (`role="alert"`) for download/integrity/audit failures. |
| `actionSuccess` | `string \| null` | Yes | Inline dark Persian confirmation (`role="status"`) after verified download. |
| `onDismissFeedback` | `() => void` | No | Clears inline `actionError` / `actionSuccess` banner. |
| `hasStackedModal` | `boolean` | No | When `true` (`NewVersionModal` or `MetadataEditModal` open), suppresses `Escape` dismissal on the drawer. |
| `onClose` | `() => void` | Yes | Closes drawer and restores keyboard focus to invoking control. |
| `onDownloadCurrent` | `(documentId: string) => Promise<void>` | Yes | Wired to `GET /api/v1/documents/{id}/download` (Sticky Footer button). |
| `onDownloadVersion` | `(documentId: string, versionId: string) => Promise<void>` | Yes | Wired to `GET /api/v1/documents/{id}/versions/{version_id}/download` (per-version button). |
| `onOpenNewVersion` | `(doc: DocumentResponse) => void` | No | Wired to Slice 4 `NewVersionModal` (rendered strictly for `WRITE`/`ADMIN`). |
| `onOpenMetadataEdit` | `(doc: DocumentResponse) => void` | No | Wired to Slice 4 `MetadataEditModal` (rendered strictly for Super Admin or original uploader with `WRITE`/`ADMIN`). |
| `onSelectTag` | `(tag: string) => void` | No | Adds clicked locked ancestor system tag chip to workspace logical `AND` filter. |

### `VaultDocumentsTableProps` (Additive Non-Breaking Extension)
| Prop | Type | Change | Purpose |
| --- | --- | --- | --- |
| `onOpenHistory` | `(doc: DocumentResponse) => void` | Existing (Unchanged) | Triggered by row/card «نسخه‌ها» button → opens inspector directly on `"versions"` tab. |
| `onOpenDetails` | `(doc: DocumentResponse) => void` | Additive (Optional) | Triggered by clicking `document_number` button in row/card → opens inspector directly on `"details"` tab (falls back to `onOpenHistory` if omitted). |

### `VersionHistoryDrawerProps` (Backward-Compatible Adapter in `frontend/src/components/DocumentModals.tsx`)
- Preserves existing props (`document`, `versions`, `loading`, `onClose`, `onDownloadVersion`) plus optional overrides, delegating cleanly to `DocumentInspectorDrawer` in `"versions"` mode so no existing import path breaks.

---

## 3. State Transitions & Synchronization Flows

### A. Open, Smart Default-Tab Entry, Stale-Response Guard & Error Recovery

```text
[User Clicks Entry Point in VaultDocumentsTable]
  ├── Document Title / Number click ──► initialTab = "details"  («مشخصات و فراداده»)
  └── Row «نسخه‌ها» button click     ──► initialTab = "versions" («تاریخچه نسخه‌ها»)
         │
         ▼
  captureFocus(document.activeElement)
  setInspectorDoc(doc); setInspectorTab(initialTab)
  setInspectorActionError(null); setInspectorActionSuccess(null)
  setInspectorVersionsError(null); setInspectorVersions([]); setInspectorVersionsLoading(true)
  seq = ++inspectorRequestSeqRef.current
  ──► Mount <DocumentInspectorDrawer /> (role="dialog", aria-label="تاریخچه نسخه‌های سند")
  ──► GET /api/v1/documents/{doc.id}/versions
         │
         ├── Settlement arrives with seq !== inspectorRequestSeqRef.current ──► Discard silently
         │
         ├── 200 OK (items.length > 0) ──► [Normal Timeline (vN «نسخه فعلی» + historical nodes) + Tab 1 Latest File Summary]
         │
         ├── 200 OK (items.length === 0) ──► [Calm Persian Empty State: «نسخه‌ای برای این سند ثبت نشده است.»]
         │
         ├── 401 Unauthorized ──► onUnauthorized(err.persianMessage)
         │                        ──► clearStoredToken() (sessionStorage + localStorage + RAM)
         │                        ──► Return to dark LoginPage with Persian 401 alert
         │
         └── Non-401 Error (500 / 503 AUDIT_UNAVAILABLE / 404 / Network)
               ──► Drawer STAYS OPEN (never calls setInspectorDoc(null))
               ──► setInspectorVersionsError(persianMessage), setInspectorVersionsLoading(false)
               ──► Render inline role="alert" card + «تلاش مجدد» button
                     └── Click «تلاش مجدد» ──► Re-run fetch with incremented inspectorRequestSeqRef
```

### B. Per-Target SHA-256 Verified Download Lifecycle

```text
[Click Sticky Footer «دانلود نسخه جاری» (target="current") OR Version Card «دانلود راستی‌آزمایی‌شده» (target=ver.id)]
  │
  ├── If inspectorDownloadingTarget === target ──► Ignore duplicate click (button disabled)
  │
  └── Set inspectorDownloadingTarget = target; clear prior inline feedback
        ──► Button shows SpinnerIcon + «در حال راستی‌آزمایی و دانلود...» (disabled)
        ──► client.downloadDocument(doc.id, versionId?)
              │
              ├── 200 OK ──► Trigger blob download + revokeObjectURL
              │          ──► Set inspectorActionSuccess(«فایل «...» پس از راستی‌آزمایی SHA-256 آماده دانلود شد.»)
              │          ──► Clear inspectorDownloadingTarget = null (drawer stays open)
              │
              ├── 401 Unauthorized ──► onUnauthorized(err.persianMessage) (dual-storage clear → LoginPage)
              │
              └── 500 INTEGRITY_VERIFICATION_FAILED | 503 AUDIT_UNAVAILABLE | 403 | 404 | Network Error
                    ──► Set inspectorActionError(err.persianMessage) (inline role="alert" inside open drawer)
                    ──► Clear inspectorDownloadingTarget = null (drawer stays open, zero token leaks)
```

### C. Live Synchronization With Bridged Slice 4 Modals (`NewVersionModal` & `MetadataEditModal`)

```text
[Open Inspector for doc X (z-40)]
  │
  ├── Click «ویرایش فراداده» (Tab 1) ──► Open MetadataEditModal (z-50; hasStackedModal = true)
  │     ├── Press Escape ──► Drawer ignores Escape while child modal is stacked
  │     └── Save succeeds (PATCH /documents/{id}/metadata -> updatedDoc)
  │           ──► setInspectorDoc(updatedDoc) (Header + Tab 1 update immediately)
  │           ──► loadDocuments({ page: docPage }) (Underlying table updates)
  │           ──► Close MetadataEditModal (user returns cleanly to updated open Inspector)
  │
  └── Click «+ بارگذاری نسخه جدید» (Sticky Footer) ──► Open NewVersionModal (z-50; hasStackedModal = true)
        ├── Submit succeeds (POST /documents/{id}/versions -> createdVersion)
        │     ──► Patch inspectorDoc (current_version_number, latest_version_id, updated_at)
        │     ──► Re-fetch listDocumentVersions(doc.id) (New version appears top of Tab 2 as «نسخه فعلی»)
        │     ──► loadDocuments({ page: docPage }) & reconcile inspectorDoc from refreshed page
        │     ──► Close NewVersionModal (user returns cleanly to updated open Inspector)
        │
        └── 409 VERSION_CONFLICT ──► User clicks «بارگذاری مجدد فهرست اسناد»
              ──► loadDocuments({ page: docPage })
              ──► Refresh open inspectorDoc snapshot (from refreshed list or getDocument fallback)
              ──► Re-fetch listDocumentVersions(doc.id)
              ──► Close NewVersionModal (Inspector & Table now reflect latest server version)
```
