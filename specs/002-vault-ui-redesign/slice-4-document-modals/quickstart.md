# Quickstart & Validation Guide: Slice 4 — Document Modals (`002-vault-ui-redesign`)

**Feature**: `002-vault-ui-redesign` (Slice 4: Document Modals — Upload, New Version & Metadata Edit) | **Date**: 2026-12-08

This guide defines the automated verification commands and manual browser validation scenarios that prove Slice 4 works end-to-end once implementation is completed. Zero backend, database, Docker container, CSS token, or `npm` package changes are involved.

---

## Prerequisites

- Node.js 20+ and `npm` available in `frontend/`.
- Branch `002-vault-ui-redesign` checked out.
- (Optional for live browser smoke verification) Running `v0.1.0` stack (`http://localhost:8080` via Docker Compose after rebuilding the frontend container) with non-production Bearer tokens for:
  1. Regular User with `WRITE` access (both at vault root with ≥ 1 writable folder and inside a writable folder/descendant subfolder)
  2. Regular User with `READ`-only access (to confirm write modals remain unreachable via UI)
  3. Super Admin (to verify cross-uploader metadata editing)

---

## 1. Automated Verification Commands

Execute all commands from `frontend/`:

```bash
# 1. Strict TypeScript compilation check (0 errors, 0 unused locals/parameters)
npm run typecheck

# 2. Full Vitest suite (all 50 unmodified existing tests + new Slice 4 modal suite)
npm run test -- --run

# 3. 100% offline production bundle build (local Vazirmatn fonts + inline SVG icons, 0 CDN URLs)
npm run build
```

### Expected Outcomes
- `npm run typecheck`: Exits `0` with zero compiler errors.
- `npm run test -- --run`:
  - `src/__tests__/persian_jalali.test.ts` (`7` tests) — passes **unmodified**.
  - `src/__tests__/vault_panel.test.tsx` (`4` tests) — passes **unmodified** (including `NewVersionModal` `409 VERSION_CONFLICT` contract).
  - `src/__tests__/login_page.test.tsx` (`11` tests) — passes **unmodified**.
  - `src/__tests__/vault_workspace_shell.test.tsx` (`16` tests) — passes **unmodified** (including `UploadDocumentModal` root destination select and «ثبت و بارگذاری» `Q1 = A`, plus `MetadataEditModal`).
  - `src/__tests__/document_inspector_drawer.test.tsx` (`12` tests) — passes **unmodified** (including stacked `DocumentInspectorDrawer` + `MetadataEditModal` + `NewVersionModal` + `409` refresh sync and `VersionHistoryDrawer` backward-compatible adapter).
  - `src/__tests__/document_modals.test.tsx` (new Slice 4 suite) — passes 100%, verifying every state transition in [data-model.md](data-model.md) and architecture invariant in [plan.md](plan.md).
- `npm run build`: Exits `0` with zero external CDN URLs in `frontend/dist/`.

---

## 2. Manual Browser & Design-Lock Verification Checklist

Cross-check each dialog against the locked 36-token dark palette in [plan.md](plan.md) and state flows in [data-model.md](data-model.md):

1. **Shared `z-50` Dark Modal Shell & Stacking Over `z-40` Document Inspector**:
   - Open `UploadDocumentModal`, `NewVersionModal`, and `MetadataEditModal`: confirm dark `#0E1116` body, sticky `#12161E` header & footer, `1px #232A36` borders, offline `Vazirmatn` RTL typography, zero legacy light-mode surfaces, and strictly **1** `#F26513` orange primary CTA button beside dark «انصراف».
   - Open `DocumentInspectorDrawer` (`z-40`), then launch `MetadataEditModal` or `NewVersionModal` (`z-50`): confirm the modal stacks cleanly above the drawer, `Ctrl+K` does not focus the top-bar search input, and pressing `Escape` (or clicking the modal backdrop while idle) closes ONLY the top `z-50` modal while leaving the `z-40` inspector open and restoring focus cleanly.
   - Throttle network to simulate an in-flight submit: confirm the primary CTA locks with spinner + Persian loading text, inputs/«انصراف»/«بستن» are disabled, and `Escape` / backdrop click cannot dismiss the dialog mid-flight.

2. **`UploadDocumentModal` (`Q1 = A`, `Q3 = A`)**:
   - Open from vault root: verify required dark **«پوشه مقصد *»** `<select>` shows only authorized `WRITE`/`ADMIN` folders.
   - Enter a writable folder and reopen: verify fixed dark destination folder badge replaces the dropdown.
   - Drag a file over **«فایل سند *»** (verify orange `#F26513` highlight), drop or browse a file: verify LTR filename (truncated with tooltip), MIME type, Persian `tabular-nums` size, «تغییر فایل», and «حذف فایل» (confirm re-selecting the same file works cleanly).
   - Enter non-leap Jalali date `1402/12/30` or whitespace-only `شماره سند`: verify live date validation hint and client-side dark `role="alert"` blocking with `0` network calls and preserved inputs.
   - Submit valid metadata via **«ثبت و بارگذاری»**: verify upload succeeds and refreshes the documents table immediately.

3. **`NewVersionModal` & Live `409 VERSION_CONFLICT` Recovery (`Q2 = A`)**:
   - Open from table row and from open Document Inspector Sticky Footer: verify `document_number` and `v{expected_version}` (`tabular-nums`) in the sticky header.
   - Trigger HTTP `409 VERSION_CONFLICT` (e.g., upload a concurrent version in another tab first): verify dark amber `role="alert"` displays `VERSION_CONFLICT`, expected vs. current server version numbers, keeps the selected file intact, and shows **«بارگذاری مجدد فهرست اسناد»**.
   - Click **«بارگذاری مجدد فهرست اسناد»**: verify workspace table and open inspector synchronize to the latest version, **`NewVersionModal` stays open** with the selected file preserved, the header version badge updates dynamically, the amber conflict alert clears, and a calm green confirmation («نسخه جاری به v{n} همگام‌سازی شد؛ اکنون می‌توانید فایل انتخاب‌شده را ثبت کنید.») appears; click **«ثبت نسخه جدید»** once to complete registration without re-selecting the file.

4. **`MetadataEditModal` (`Q3 = A`)**:
   - Open from table row and from Tab 1 of Document Inspector: verify locked read-only dark `SystemTagChips` card displays zero add/edit/delete tag controls.
   - Verify strictly the 5 mutable `v0.1.0` fields (`شماره سند`, `تاریخ سند (شمسی)` dark LTR `tabular-nums` input with `CalendarIcon`, `مرجع / مبدا سند`, dark `سطح طبقه‌بندی`, `توضیحات`).
   - Test blank `شماره سند` / non-leap `1402/12/30` blocking, then save valid edits via **«ذخیره تغییرات»** and verify both open inspector and documents table update immediately.

5. **Error Resilience, `401` Session Clearing & Mobile `320px` Containment**:
   - Test `413` (> 50 MB), `415` (disallowed file content), `422`, `503 AUDIT_UNAVAILABLE`, and offline network error: verify dark `role="alert"` renders cleanly while preserving every form value and selected file, and verify replacing the file clears stale file errors.
   - Test `401 Unauthorized` during any modal submit: verify immediate clear of both `sessionStorage` and `localStorage` plus clean transition to the dark Login Page without token leakage.
   - Resize viewport to `390×844` and `320×640`: verify sticky header/footer remain pinned, body scrolls smoothly within viewport bounds, long filenames/folder names truncate safely, and zero horizontal overflow occurs.
