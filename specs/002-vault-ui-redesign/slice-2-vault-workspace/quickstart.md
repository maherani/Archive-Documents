# Quickstart & Validation Guide: Slice 2 — App Shell & Vault Workspace (`002-vault-ui-redesign`)

**Feature**: `002-vault-ui-redesign` (Slice 2: App Shell & Vault Workspace) | **Date**: 2026-12-06

This guide defines the automated and visual verification scenarios to run after Slice 2 implementation is completed. Zero backend, database, or Docker container changes are required.

---

## Prerequisites

- Node.js 20+ and `npm` available inside `frontend/`.
- Branch `002-vault-ui-redesign` checked out.
- (Optional for live browser smoke verification) Running `v0.1.0` backend stack (`http://localhost:8000` or Docker Compose on `http://localhost:8080`) with non-production Bearer tokens for Regular User (`READ`-only and `WRITE`), Group Admin, and Super Admin personas.

---

## 1. Automated Verification Commands

Execute all commands from the `frontend/` directory:

```bash
# 1. Strict TypeScript type-check (0 errors required)
npm run typecheck

# 2. Full Vitest suite (11 v0.1.0 tests + 11 Slice 1 tests + new Slice 2 shell/workspace tests)
npm run test -- --run

# 3. Offline production bundle build (verifies Vite bundling, local Vazirmatn .woff2, and 3D logo)
npm run build
```

### Expected Outcomes
- `npm run typecheck`: Exits `0` with zero compiler errors or unused parameter/variable warnings.
- `npm run test -- --run`:
  - `src/__tests__/persian_jalali.test.ts` (`7` tests) — passes **unmodified**.
  - `src/__tests__/vault_panel.test.tsx` (`4` tests) — passes **unmodified** (multi-tag `AND` Persian/Arabic normalization, invalid leap-year Jalali rejection, `409 VERSION_CONFLICT` with `expected_version`, pagination, and RBAC navigation).
  - `src/__tests__/login_page.test.tsx` (`11` tests) — all 11 Slice 1 tests pass (verifying dark authenticated workspace canvas on transition and dual-storage sign-out back to dark `LoginPage`).
  - `src/__tests__/vault_workspace_shell.test.tsx` (new Slice 2 suite) — verifies collapsible sidebar (`256px` ↔ `72px`), RBAC sidebar section/divider visibility across all roles, `Ctrl+K` unified search + quick field switcher, `Segmented Pill` classification filtering, `FR-007` inherited write-permission upload CTA rules (active folder, root-level folder selector, read-only hidden state), borderless sticky-header `52px` table & permission-gated quick actions, all 4 operational UI states (Normal, Skeleton Shimmer, Empty with reset, Error with Retry), mobile drawer open/Escape close, `401` credential clearing, and Slices 3–5 live bridge.
- `npm run build`: Exits `0` and bundles local `vazirmatn-*.woff2` and `brand-logo-3d-*.png` into `frontend/dist/assets/` with zero external CDN URLs.

---

## 2. Manual Visual, RBAC & Offline Smoke Test Checklist

Reference the locked Design Lock frames and token contracts in [plan.md](plan.md) and state flows in [data-model.md](data-model.md):

1. **Desktop (`1440×900`) App Shell & Collapsible Sidebar**:
   - Confirm `#090B0F` workspace canvas, `#0E1116` `256px` right sidebar (`1px` `#232A36` left divider), `36×36` `BrandLogoSlot` + «سامانه آرشیو اسناد», active «مخزن اسناد» with `3px` right-edge `#F26513` vertical bar and `10%` orange fill.
   - Toggle sidebar collapse → confirms smooth compaction to `72px` icon rail with accessible Persian tooltips and re-expansion to `256px`.
   - Test Regular User (0 admin items, no divider), Group Admin («پنل مدیر گروه» only), and Super Admin («پنل مدیر ارشد», plus «پنل مدیر گروه» only when administering a group).
2. **`60px` Top Header Bar & `Ctrl+K` Search**:
   - Press `Ctrl+K` (or `Cmd+K`) → focus jumps directly to centered top-bar search input without browser hijack.
   - Search by default `شماره سند`, then switch quick field to `مرجع / مبدا`, `توضیحات`, or `برچسب سیستمی` and confirm matching filtered results.
   - Navigate into nested folders → confirm clickable right-side breadcrumb updates («ریشه پوشه‌های مجاز» › folder path).
   - Click «خروج» → confirm both `sessionStorage` and `localStorage` clear and dark `LoginPage` returns immediately.
3. **Toolbar, `FR-007` Inherited Write-Permission CTA & Advanced Filters**:
   - Click each `Segmented Pill` tab («همه اسناد», «عادی», «داخلی», «محرمانه», «خیلی محرمانه») and confirm exact server `classification_level` filtering.
   - Confirm at most **one** `#F26513` orange button («+ بارگذاری سند») appears in the view:
     - Inside writable folder/descendant subfolder → enabled, opens upload modal targeting that folder.
     - At vault root with ≥ 1 writable folder → enabled, opens upload modal with destination folder selector.
     - Strictly read-only user (or inside read-only folder) → hidden, replaced by muted Read-Only indicator pill.
   - Enter non-leap Jalali date `1402/12/30` → confirm inline dark Persian `role="alert"` blocks invalid query.
4. **Documents Table & Four UI States**:
   - Verify sticky `#12161E` header, zero vertical column gridlines, `1px` `#232A36` horizontal dividers, `52px` row height, `tabular-nums` alignment on Jalali dates (`۱۴۰۳/۱۲/۳۰`) and version pills (`v۲`), soft `12%`-tinted classification badges, clickable locked `system_tags` chips, and strictly zero broken delete buttons.
   - Throttle/intercept network to verify dark animated `Skeleton Shimmer` rows, zero-match Persian Empty state + «پاک‌سازی فیلترها», and Error state (`role="alert"`) + functional «تلاش مجدد».
5. **Mobile (`390×844` / `360px`) & Slices 3–5 Continuity**:
   - Confirm zero page-level horizontal scroll, top-bar menu trigger opening right-side slide-over drawer (closable via backdrop, close button, `Escape`, or nav click), horizontally scrollable classification pills, and stacked dark mobile document cards.
   - Open `VersionHistoryDrawer` («نسخه‌ها»), `NewVersionModal` («نسخه جدید»), `MetadataEditModal` («ویرایش فراداده»), and switch to «پنل مدیر گروه» / «پنل مدیر ارشد» to confirm lightweight dark framing (`FR-011`) and seamless return to «مخزن اسناد».
6. **Offline Asset Check**:
   - Confirm in DevTools Network tab (offline/intranet mode) that `Vazirmatn` `.woff2` files, `brand-logo-3d-*.png`, and all workspace icons load locally with **0** external CDN requests.
