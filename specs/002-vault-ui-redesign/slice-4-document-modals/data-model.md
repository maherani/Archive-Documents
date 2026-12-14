# Phase 1 Data & UI State Model: Slice 4 — Document Modals (Upload, New Version & Metadata Edit)

**Feature**: `002-vault-ui-redesign` (Slice 4: Document Modals — Upload, New Version & Metadata Edit) | **Date**: 2026-12-08

> **Backend Invariance Note**: Slice 4 introduces **zero** backend entities, database tables, migrations, or API contract modifications. All `v0.1.0` TypeScript interfaces and client methods in `frontend/src/api/client.ts` (`DocumentUploadInput`, `DocumentMetadataUpdateInput`, `DocumentResponse`, `DocumentVersionResponse`, `FolderResponse`, `ClassificationLevel`, `ApiClientError`, `uploadDocument`, `uploadDocumentVersion`, `updateDocumentMetadata`, `getDocument`, `searchDocuments`, `listDocumentVersions`) remain 100% untouched. This document specifies strictly the client-side UI state models, validation rules, component prop contracts, and state transitions for Slice 4.

---

## 1. Shared Constants & Validation Contracts (`frontend/src/utils/modalValidation.ts`)

| Constant / Rule | Exact Value | Real `v0.1.0` Backend Parity |
| --- | --- | --- |
| `DOCUMENT_NUMBER_MAX_LENGTH` | `150` | Required non-blank string, max 150 chars (`_require_non_blank`) |
| `DOCUMENT_SOURCE_MAX_LENGTH` | `255` | Required non-blank string, max 255 chars (`_require_non_blank`) |
| `DESCRIPTION_MAX_LENGTH` | `4000` | Optional / nullable string, max 4000 chars |
| `DEFAULT_MAX_UPLOAD_BYTES` | `52_428_800` (`50 MB`) | Advisory client hint only; authoritative ceiling (`413`) and real content inspection (`415`) remain server-enforced |
| `DEFAULT_UPLOAD_JALALI_DATE` | `"1403/01/01"` | Valid pre-filled Solar Hijri date preserving unmodified Slice 2 upload test continuity |
| `JALALI_DATE_CALENDAR` | `"jalali"` | Always sent explicitly alongside normalized `YYYY/MM/DD` `parsedDate.formatted` |

### Validation Result Types
```ts
export type ModalValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string };
```

### `validateUploadForm` Rules (`UploadDocumentModal`)
1. `folder_id`: non-empty string (`"انتخاب پوشه مقصد مجاز الزامی است."`).
2. `file`: non-null `File` (`"انتخاب فایل الزامی است."`).
3. `document_number`: trimmed length `1..150` (blank → `"وارد کردن شماره سند الزامی است."`; `> 150` → `"شماره سند نمی‌تواند بیش از ۱۵۰ کاراکتر باشد."`).
4. `document_source`: trimmed length `1..255` (blank → `"وارد کردن مرجع / مبدا سند الزامی است."`; `> 255` → `"مرجع / مبدا سند نمی‌تواند بیش از ۲۵۵ کاراکتر باشد."`).
5. `document_date`: must satisfy `parseJalaliDate(raw) !== null` (strict leap-year guard, rejecting `1402/12/30` while accepting `1403/12/30`; invalid → `"تاریخ سند شمسی نامعتبر است (قالب صحیح: YYYY/MM/DD و رعایت سال کبیسه)."`).
6. `description`: optional; if trimmed length `> 4000` → `"توضیحات نمی‌تواند بیش از ۴۰۰۰ کاراکتر باشد."`; trimmed empty string omitted (`undefined`).
7. Output payload maps strictly 1:1 to `DocumentUploadInput`.

### `validateMetadataEditForm` Rules (`MetadataEditModal`)
Strictly scoped to the 5 mutable `PATCH /api/v1/documents/{document_id}/metadata` (`extra="forbid"`) fields:
1. `document_number`: trimmed length `1..150` (blank → `"وارد کردن شماره سند الزامی است."`; `> 150` → `"شماره سند نمی‌تواند بیش از ۱۵۰ کاراکتر باشد."`).
2. `document_date`: must satisfy `parseJalaliDate(raw) !== null` (invalid → `"تاریخ سند شمسی نامعتبر است (قالب صحیح: YYYY/MM/DD و رعایت سال کبیسه)."`).
3. `document_source`: trimmed length `1..255` (blank → `"وارد کردن مرجع / مبدا سند الزامی است."`; `> 255` → `"مرجع / مبدا سند نمی‌تواند بیش از ۲۵۵ کاراکتر باشد."`).
4. `classification_level`: one of `"PUBLIC" | "INTERNAL" | "CONFIDENTIAL" | "RESTRICTED"`.
5. `description`: trimmed string or `null` when empty (`<= 4000` chars).
6. Output payload maps strictly 1:1 to `DocumentMetadataUpdateInput` (zero extra keys, zero `system_tags` mutations).

---

## 2. Shared Component State & Prop Contracts

### A. `DarkModalShellProps` (`frontend/src/components/DarkModalShell.tsx`)
| Prop | Type | Required | Purpose |
| --- | --- | --- | --- |
| `ariaLabel` | `string` | Yes | Exact accessible dialog name (`"بارگذاری سند جدید"`, `"ثبت نسخه جدید سند"`, `"ویرایش فراداده سند"`). |
| `title` | `string` | Yes | Persian heading rendered inside sticky `#12161E` header. |
| `subtitle` | `React.ReactNode` | No | Context strip under title (destination folder badge, or `document_number` + `v{expected_version}` `tabular-nums` pill). |
| `headerIcon` | `React.ReactNode` | No | Offline SVG icon inside `36×36` `#151A23` header icon tile. |
| `maxWidthClass` | `string` | No | Centered dialog ceiling (`"max-w-[540px]"` default; `"max-w-[480px]"` for `NewVersionModal`). |
| `busy` | `boolean` | Yes | True during `submitting` (or `refreshing`); locks submit CTA (`aria-busy="true"`), disables «انصراف»/«بستن», blocks backdrop click, and blocks `Escape`. |
| `submitLabel` | `string` | Yes | Sole `#F26513` orange CTA idle label (`"ثبت و بارگذاری"`, `"ثبت نسخه جدید"`, `"ذخیره تغییرات"`). |
| `submittingLabel` | `string` | Yes | Sole CTA in-flight Persian label paired with `SpinnerIcon` (`"در حال بارگذاری..."`, `"در حال ثبت..."`, `"در حال ذخیره..."`). |
| `onSubmit` | `(e: React.FormEvent) => void` | Yes | Form submit handler bound to `<form noValidate>` wrapping scrollable body and sticky footer. |
| `onClose` | `() => void` | Yes | Dismissal callback invoked only when `!busy` via «بستن», «انصراف», backdrop click, or `document`-level `Escape`. |
| `testId` | `string` | No | Stable test identifier on dialog overlay. |
| `children` | `React.ReactNode` | Yes | Scrollable `#0E1116` modal body content. |

### B. `DarkFileDropzoneProps` (`frontend/src/components/DarkFileDropzone.tsx`)
| Prop | Type | Required | Purpose |
| --- | --- | --- | --- |
| `id` | `string` | Yes | Links `<label htmlFor={id}>` to `<input type="file" id={id}>` (`"upload-file"` or `"new-version-file"`). |
| `label` | `string` | Yes | Exact accessible Persian label (`"فایل سند *"` or `"فایل نسخه جدید *"`). |
| `file` | `File \| null` | Yes | Currently selected single file (`v0.1.0` single-file contract). |
| `onFileChange` | `(file: File \| null) => void` | Yes | Updates selected file (and allows parent modal to clear stale file-related errors). |
| `disabled` | `boolean` | No | Locks drag/drop, browse, replace, and clear actions while `busy === true`. |
| `helperText` | `string` | No | Policy/immutability hint displayed below the dropzone. |
| `testId` | `string` | No | Stable identifier for Drag & Drop and selected-file card assertions. |

**Internal Dropzone State**:
- `isDragging: boolean` (`false` default) — driven by a `dragDepthRef: React.MutableRefObject<number>` counter so dragging over child elements never flickers the `#F26513` active highlight; only activates when dragged payload contains files.
- `fileInputRef: React.RefObject<HTMLInputElement>` — reset (`fileInputRef.current.value = ""`) whenever «حذف فایل» is clicked so re-selecting the exact same file fires `onChange` cleanly.
- Derived selected-file display: `file.name` (`dir="ltr"`, truncated with full `title`), `file.type` (`dir="ltr"` monospace when non-empty), `formatPersianFileSize(file.size)` (`readable` + `exactBytes`), and calm advisory hints for `file.size === 0` or `file.size > DEFAULT_MAX_UPLOAD_BYTES`.

### C. `DarkJalaliDateInputProps` (`frontend/src/components/DarkJalaliDateInput.tsx` — `Q3 = A`)
| Prop | Type | Required | Purpose |
| --- | --- | --- | --- |
| `id` | `string` | Yes | Input DOM id (`"upload-doc-date"` or `"edit-doc-date"`). |
| `label` | `string` | Yes | Exact Persian label (`"تاریخ سند (شمسی) *"` or `"تاریخ سند (شمسی)"`). |
| `value` | `string` | Yes | Controlled Jalali date string. |
| `onChange` | `(value: string) => void` | Yes | Updates controlled Jalali date value. |
| `disabled` | `boolean` | No | Locks input during `busy === true`. |
| `required` | `boolean` | No | Marks field required semantically (`true` in both Upload and Metadata Edit). |

**Derived Validation State**:
- `trimmed = value.trim()`
- `parsed = trimmed.length > 0 ? parseJalaliDate(trimmed) : null`
- `isInvalid = trimmed.length > 0 && parsed === null`
- When `isInvalid === true`: applies `aria-invalid="true"`, `aria-describedby={`${id}-hint`}`, red semantic border `#EF4444/60`, and inline muted-red Persian hint (strictly non-`role="alert"` so each modal preserves a single unambiguous `role="alert"` banner).

---

## 3. Modal Form State Models & Backward-Compatible Prop Contracts (`frontend/src/components/DocumentModals.tsx`)

### A. `UploadDocumentModal` (`aria-label="بارگذاری سند جدید"`)
- **Props**:
  - `folderId?: string` (locked active folder ID when opened inside a writable folder/descendant subfolder)
  - `folderName?: string` (locked active folder display name)
  - `writableFolders?: readonly FolderResponse[]` (authorized `WRITE`/`ADMIN` folders when opened from vault root)
  - `onClose: () => void`
  - `onSubmit: (input: DocumentUploadInput) => Promise<void>`
  - `onUnauthorized?: (persianMessage?: string) => void` *(additive, optional)*
- **Local State**:
  - `selectedFolderId: string` (initialized to `folderId ?? writableFolders?.[0]?.id ?? ""`)
  - `file: File | null` (`null`)
  - `documentNumber: string` (`""`)
  - `documentDate: string` (`"1403/01/01"`)
  - `documentSource: string` (`""`)
  - `classificationLevel: ClassificationLevel` (`"INTERNAL"`)
  - `description: string` (`""`)
  - `submitting: boolean` (`false`, paired with `submittingRef` re-entrancy guard)
  - `error: string | null` (`null`)

### B. `NewVersionModal` (`aria-label="ثبت نسخه جدید سند"`)
- **Props**:
  - `document: DocumentResponse`
  - `onClose: () => void`
  - `onSubmit: (documentId: string, file: File, expectedVersion: number) => Promise<void>`
  - `onRefreshRequested?: () => Promise<number | DocumentResponse | void>` *(backward-compatible widening of `() => Promise<void>`)*
  - `onUnauthorized?: (persianMessage?: string) => void` *(additive, optional)*
- **Local State**:
  - `file: File | null` (`null`)
  - `submitting: boolean` (`false`, paired with `submittingRef`)
  - `refreshing: boolean` (`false`)
  - `syncedVersionNumber: number | null` (`null`; reset when `document.id` changes or reconciled when `document.current_version_number` advances)
  - `conflictError: ApiClientError | null` (`null`)
  - `syncSuccessMessage: string | null` (`null`)
  - `error: string | null` (`null`)
- **Derived Values**:
  - `effectiveExpectedVersion = Math.max(document.current_version_number, syncedVersionNumber ?? document.current_version_number)`
  - `busy = submitting || refreshing`

### C. `MetadataEditModal` (`aria-label="ویرایش فراداده سند"`)
- **Props**:
  - `document: DocumentResponse`
  - `onClose: () => void`
  - `onSubmit: (documentId: string, payload: DocumentMetadataUpdateInput) => Promise<void>`
  - `onUnauthorized?: (persianMessage?: string) => void` *(additive, optional)*
- **Local State**:
  - `documentNumber: string` (`document.document_number`)
  - `documentDate: string` (`document.document_date_jalali`)
  - `documentSource: string` (`document.document_source`)
  - `classificationLevel: ClassificationLevel` (`document.classification_level`)
  - `description: string` (`document.description ?? ""`)
  - `submitting: boolean` (`false`, paired with `submittingRef`)
  - `error: string | null` (`null`)

### D. `VersionHistoryDrawer` (Untouched Backward-Compatible Adapter)
- Preserved verbatim in `DocumentModals.tsx`, delegating to `DocumentInspectorDrawer` in `"versions"` mode.

---

## 4. State Transitions & Synchronization Flows

### A. Standard Submission & Error Resilience Flow (All 3 Modals)
```text
[Idle / Editing]
  │ User submits form (sole orange CTA or Enter)
  ▼
[Pre-Flight Client Validation (modalValidation.ts)]
  ├── Invalid ──► setError(persianValidationMsg); 0 network calls; ALL inputs & file preserved
  └── Valid
        │
        ▼
[In-Flight Locked State: submitting = true, submittingRef.current = true]
  • Primary CTA disabled + aria-busy="true" + SpinnerIcon + Persian loading label
  • All inputs, dropzone, «انصراف», «بستن» disabled
  • Backdrop click & document-level Escape ignored
  │
  ├── 2xx Success ──► Parent updates table (+ open DocumentInspectorDrawer) ──► onClose() ──► focus restored
  │
  ├── 401 Unauthorized ──► onUnauthorized?.(err.persianMessage) ──► dual-storage clear (sessionStorage + localStorage + RAM) ──► Dark LoginPage
  │
  ├── 409 VERSION_CONFLICT (NewVersionModal only) ──► Enter Conflict Recovery Flow (Section 4B)
  │
  └── 403 / 404 / 413 / 415 / 422 / 503 AUDIT_UNAVAILABLE / Network Error
        ──► Modal stays OPEN; submitting = false; ALL inputs & selected file preserved
        ──► Single dark role="alert" displays mapped Persian message (0 token leakage)
```

### B. `409 VERSION_CONFLICT` Live In-Modal Recovery Flow (`NewVersionModal`, `Q2 = A`)
```text
[NewVersionModal submits { file, expected_version: vN }]
  │ Server returns HTTP 409 { code: "VERSION_CONFLICT", expected_version: N, current_version: M }
  ▼
[Conflict Alert Active — Modal Stays Open, Selected File Preserved]
  • Dark amber role="alert" renders `VERSION_CONFLICT`, expected vN vs current vM (tabular-nums)
  • Button «بارگذاری مجدد فهرست اسناد» rendered inside alert
  │
  │ User clicks «بارگذاری مجدد فهرست اسناد»
  ▼
[Refreshing Lock: refreshing = true (busy = true)]
  • VaultPanelPage refreshes `loadDocuments({ page: docPage })`
  • VaultPanelPage resolves latest `DocumentResponse` for `versioningDoc.id`
    (from refreshed items or fallback `client.getDocument(targetDocId)`)
  • VaultPanelPage updates `versioningDoc` to latest `DocumentResponse`
  • If `inspectorDoc` is open: updates `inspectorDoc` AND awaits `fetchInspectorVersions(inspectorDoc.id)`
  │
  ├── 401 Unauthorized ──► onUnauthorized(err.persianMessage) ──► dual-storage clear ──► Dark LoginPage
  ├── Refresh Network/Server Error ──► Keep conflictError + show error alert; file preserved; refreshing = false
  └── Refresh Success (returns latest version M)
        ▼
[Synced Ready-to-Retry State — Modal Remains OPEN, Selected File Intact]
  • syncedVersionNumber = M (effectiveExpectedVersion upgrades from N → M)
  • Header version pill updates live to `v{M}`
  • conflictError = null; error = null
  • Green role="status" banner: «نسخه جاری به v{M} همگام‌سازی شد؛ اکنون می‌توانید فایل انتخاب‌شده را ثبت کنید.»
  • User clicks orange CTA «ثبت نسخه جدید» once ──► submits preserved `file` with `expected_version: M`
```

### C. Stacked `z-50` Modal Over `z-40` `DocumentInspectorDrawer` Lifecycle
```text
[DocumentInspectorDrawer open at z-40]
  │ User clicks «ویرایش فراداده» (Tab 1) OR «+ بارگذاری نسخه جدید» (Sticky Footer)
  ▼
[VaultPanelPage sets editingDoc / versioningDoc]
  • DocumentInspectorDrawer receives `hasStackedModal={true}`
  • Slice 4 modal mounts conditionally at `z-50` above drawer
  • TopHeaderBar Ctrl+K guard sees `[role="dialog"][aria-modal="true"]` ──► search focus blocked
  │
  ├── User presses Escape (real browser / userEvent.keyboard / document keydown)
  │     ├── If modal `busy === true`: ignored (both modal & drawer stay open)
  │     └── If modal `busy === false`: document listener calls stopPropagation() + onClose()
  │           ──► ONLY top z-50 modal closes; z-40 drawer remains open & uninterrupted
  │
  ├── User clicks modal dimmed backdrop (when `busy === false`)
  │     ──► ONLY top z-50 modal closes; z-40 drawer remains open
  │
  └── Modal mutation succeeds
        ──► MetadataEditModal: updates `inspectorDoc` + refreshes table ──► modal closes; drawer stays open showing updated metadata
        ──► NewVersionModal: patches `inspectorDoc`, refreshes table + `listDocumentVersions` ──► modal closes; drawer stays open showing new latest version
```
