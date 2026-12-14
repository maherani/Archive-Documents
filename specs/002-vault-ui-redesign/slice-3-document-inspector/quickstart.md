# Quickstart & Validation Guide: Slice 3 — Document Inspector & Version History Drawer (`002-vault-ui-redesign`)

**Feature**: `002-vault-ui-redesign` (Slice 3: Document Inspector & Version History Drawer) | **Date**: 2026-12-07

This guide defines the automated test commands and manual visual/behavioral checks used to validate Slice 3 once implementation is complete. Zero backend, database, Docker container, or `npm` dependency changes are involved.

---

## Prerequisites

- Node.js 20+ and `npm` available in `frontend/`.
- Branch `002-vault-ui-redesign` checked out.
- (Optional for live browser smoke verification) Running `v0.1.0` stack (`http://localhost:8080` via Docker Compose or local dev server) with non-production Bearer tokens for:
  1. Regular User with `READ`-only access
  2. Regular User with `WRITE` access (both as original uploader and non-uploader)
  3. Super Admin

---

## 1. Automated Verification Commands

Execute all commands from `frontend/`:

```bash
# 1. Strict TypeScript check (0 errors, 0 unused locals/parameters)
npm run typecheck

# 2. Full Vitest suite (all 38 existing unmodified tests + new Slice 3 test suite)
npm run test -- --run

# 3. 100% offline production bundle build (local Vazirmatn fonts + inline SVG icons, 0 CDN URLs)
npm run build
```

### Expected Outcomes
- `npm run typecheck`: Exits `0` with zero compiler errors.
- `npm run test -- --run`:
  - `src/__tests__/persian_jalali.test.ts` (`7` tests) — passes **unmodified**.
  - `src/__tests__/vault_panel.test.tsx` (`4` tests) — passes **unmodified**.
  - `src/__tests__/login_page.test.tsx` (`11` tests) — passes **unmodified**.
  - `src/__tests__/vault_workspace_shell.test.tsx` (`16` tests) — passes **unmodified** (including clicking «نسخه‌ها», locating `role="dialog"` named «تاریخچه نسخه‌های سند», immediately finding `original_filename`, verifying `listDocumentVersions(doc.id)`, and closing via «بستن»).
  - `src/__tests__/document_inspector_drawer.test.tsx` (new Slice 3 suite) — verifies smart default-tab entry (`document_number` → «مشخصات و فراداده»; «نسخه‌ها» → «تاریخچه نسخه‌ها`), zero duplicate version fetches across tab switches, complete `DocumentResponse`/`DocumentVersionResponse` field rendering with RTL/LTR isolation and `tabular-nums`, `Q3` uploader formatting («شما» vs. 8-char ID + optional full-UUID copy, zero `/admin/users` calls), one-click document number & 64-char `SHA-256` copy with «کپی شد» + safe clipboard fallback, strict RBAC matrix across all 4 personas (`Super Admin`, `WRITE` uploader, `WRITE` non-uploader, `READ`-only with single-orange-CTA swap), zero forbidden delete/rollback/preview controls, per-target download busy lock, `500 INTEGRITY_VERIFICATION_FAILED`, `503 AUDIT_UNAVAILABLE`, `401` dual-storage clear, stale-response guard (`requestSeqRef`), all 4 operational drawer states (Loading Skeleton Shimmer, Populated Timeline, Empty, inline Error + «تلاش مجدد» keeping drawer open), `Escape`/backdrop/focus restoration + stacked child modal precedence, and live post-mutation sync with `MetadataEditModal`, `NewVersionModal`, and `409 VERSION_CONFLICT` refresh.
- `npm run build`: Exits `0` with zero external font/icon URLs in `frontend/dist/`.

---

## 2. Manual Browser & Visual Design-Lock Verification Checklist

Cross-check rendered views against the locked Design Lock frames documented in [plan.md](plan.md) and state transitions in [data-model.md](data-model.md):

1. **Desktop (`1440×900`) Slide-Over Geometry & Smart Default-Tab Entry**:
   - Click a document's number/title in the table → confirm left-anchored `480px` dark drawer (`#0E1116`, `1px #232A36` right border) opens over dimmed backdrop directly on **«مشخصات و فراداده»** with a `2px` `#F26513` underline beneath the active tab.
   - Verify sticky `#12161E` header stays uncluttered (icon box, `document_number`, quick copy, `vN` pill, dark `ClassificationBadge`, permission badge, «بستن»).
   - Close drawer via «بستن», backdrop click, and `Escape` → verify keyboard focus returns to the invoking element.
   - Click «نسخه‌ها» on a document row → confirm drawer opens directly on **«تاریخچه نسخه‌ها»** with `original_filename` immediately visible and zero extra fetch when switching back to «مشخصات و فراداده».
2. **Tab 1 («مشخصات و فراداده») Honest Fields & `Q3` Uploader Display**:
   - Confirm document number quick-copy («کپی» → «کپی شد»), `document_source`, Jalali `document_date_jalali` (`tabular-nums`, `dir="ltr"`), current version pill, derived «مسیر پوشه», clickable locked dark `SystemTagChips` (zero add/delete tag controls), latest file summary card (`original_filename`, `detected_content_type`, Persian readable size + exact bytes), full wrapped `description` (or «توضیحی ثبت نشده است»), and Jalali `created_at`/`updated_at`.
   - Confirm `uploaded_by` displays **«شما»** for own uploads and strictly an **8-character muted LTR short ID** + «کپی شناسه» for other users (never raw 36-char UUID primary text, zero `/admin/users` calls in Network tab).
3. **Tab 2 («تاریخچه نسخه‌ها») Vertical Timeline, SHA-256 Copy & Verified Downloads**:
   - Verify newest-first vertical timeline with orange dot + `#1B212C` surface + «نسخه فعلی» green pill on latest version, slate dot + `#151A23` surface on historical versions, clean RTL/LTR separation on `original_filename` / `detected_content_type` / Persian file size / `SHA-256`, and zero delete/rollback/preview controls.
   - Click «کپی اثرانگشت» → verify full 64-character digest is copied and button shows green «کپی شد».
   - Click «دانلود راستی‌آزمایی‌شده» or Sticky Footer «دانلود نسخه جاری» → verify per-target busy lock («در حال راستی‌آزمایی و دانلود...») prevents duplicate clicks and shows Persian confirmation without closing the drawer.
4. **Sticky Footer & Strict Single-Orange-CTA RBAC Matrix (`Q2`)**:
   - `WRITE` non-uploader: Sticky Footer shows orange «+ بارگذاری نسخه جدید» + secondary «دانلود نسخه جاری»; Tab 1 hides «ویرایش فراداده».
   - `WRITE` original uploader or `Super Admin`: Sticky Footer shows orange «+ بارگذاری نسخه جدید» + secondary «دانلود نسخه جاری»; Tab 1 displays secondary dark «ویرایش فراداده».
   - `READ`-only user: «+ بارگذاری نسخه جدید» and «ویرایش فراداده» are completely hidden; header shows «فقط‌خواندنی (READ)»; Sticky Footer elevates «دانلود نسخه جاری» as the sole orange `#F26513` button.
5. **Live Sync, Resilience & Mobile (`390×844` / `320px`)**:
   - Edit metadata or upload a new version from the open inspector → verify stacked modal sits cleanly above drawer (`Escape` does not dismiss drawer underneath) and both tabs + background table immediately update on success.
   - Simulate slow/failed version fetch → verify dark `Skeleton Shimmer` cards, then verify drawer stays open on error (`role="alert"`) with functional «تلاش مجدد».
   - Resize to `390×844` and `320×640` → verify full-screen drawer (`100%` width), sticky header, scrollable body, sticky footer, and zero horizontal scroll.
