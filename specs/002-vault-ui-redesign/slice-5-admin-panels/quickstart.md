# Quickstart & Validation Guide: Slice 5 — Admin Panels (`002-vault-ui-redesign`)

**Feature**: `002-vault-ui-redesign` (Slice 5: Admin Panels — `GroupAdminPage` & `SuperAdminPage`) | **Date**: 2026-12-08

This guide defines the runnable database, backend, frontend, and browser validation scenarios that prove Slice 5 works end-to-end once implementation is completed.

---

## Prerequisites

- Branch `002-vault-ui-redesign` checked out.
- Python `3.12` virtual environment in `backend/` with live PostgreSQL `16` (`DATABASE_MIGRATION_URL` for Migration/Admin role and `DATABASE_URL` for least-privilege Runtime role).
- Node.js `20+` and `npm` available in `frontend/` (zero new `npm` or Python packages required).
- (Optional for live browser smoke verification) Running Docker Compose stack (`http://localhost:8080`) after running `alembic upgrade head` and rebuilding backend/frontend containers, with non-production Bearer tokens for:
  1. **Super Admin** (global users, groups, `R1`–`R4`, Append-Only audit logs, folders/permissions/requests)
  2. **Group Admin** (single administered group under `R4`, read-only member access matrix, folder creation requests)
  3. **Regular User** (verifying zero admin links and `403` on `/admin/*`)

---

## 1. Database Migration & Pre-Flight Check (`Q1 = A`)

Before applying `0002_unique_group_admin_per_user` on any existing non-empty development database, confirm zero pre-existing users administer more than one group:

```sql
SELECT group_admin_user_id, COUNT(*) AS administered_groups
FROM public.groups
WHERE group_admin_user_id IS NOT NULL
GROUP BY group_admin_user_id
HAVING COUNT(*) > 1;
```

Run Alembic upgrade and round-trip downgrade verification from `backend/`:

```bash
# Apply Slice 5 migration (creates partial unique index uq_groups_group_admin_user_id)
alembic upgrade head

# Verify clean downgrade and re-upgrade idempotency
alembic downgrade -1 && alembic upgrade head
```

### Expected Outcomes
- `uq_groups_group_admin_user_id` exists on `public.groups (group_admin_user_id) WHERE group_admin_user_id IS NOT NULL`.
- `alembic downgrade -1` cleanly drops only `uq_groups_group_admin_user_id`, and `alembic upgrade head` recreates it with zero errors.

---

## 2. Backend Automated Verification (`pytest`)

Execute from `backend/` with `DATABASE_URL` and `DATABASE_MIGRATION_URL` configured:

```bash
# Run all 63 unmodified existing backend tests + new Slice 5 R1-R4 integration suite
pytest -v
```

### Expected Outcomes
- All **63 existing backend tests** pass **completely unmodified**, including:
  - `tests/contract/test_us6_openapi_and_security_redlines.py` (exact `30` paths / `37` operations `v0.1.0` OpenAPI parity, `503 AUDIT_UNAVAILABLE`, `audit_logs` trigger immutability, zero secret/JWT leakage).
  - `tests/contract/test_us1_users_groups_contract.py` (exact 8-key `UserResponse` and 4-key `GroupResponse` contracts).
  - `tests/integration/test_us1_users_groups_governance.py` (`409 GROUP_ADMIN_REMOVAL_BLOCKED` guard `Q2 = A`, single-group `404` anti-leakage).
- New `tests/integration/test_slice5_admin_group_rules.py` passes 100%, verifying `R1`, `R2`, `R3`, `R4` (service + PostgreSQL unique index + `409 GROUP_ADMIN_ALREADY_ASSIGNED` + `DENIED` audit row), `GET /api/v1/admin/groups/{group_id}/members`, and batched `groups` summary on `GET /api/v1/admin/users`.

---

## 3. Frontend Automated Verification & Offline Build

Execute all commands from `frontend/`:

```bash
# 1. Strict TypeScript check (0 errors, 0 unused locals/parameters)
npm run typecheck

# 2. Full Vitest suite (all 65 unmodified existing tests + new Slice 5 admin suite)
npm run test -- --run

# 3. 100% offline production bundle build (local Vazirmatn fonts + inline SVG icons, 0 CDN URLs)
npm run build
```

### Expected Outcomes
- `npm run typecheck`: Exits `0` with zero compiler errors.
- `npm run test -- --run`:
  - `src/__tests__/persian_jalali.test.ts` (`7` tests) — passes **unmodified**.
  - `src/__tests__/vault_panel.test.tsx` (`4` tests) — passes **unmodified** (including Group Admin «اعضای گروه (فقط‌خواندنی)» and Super Admin «پنل مدیریت ارشد سامانه (Super Admin)»).
  - `src/__tests__/login_page.test.tsx` (`11` tests) — passes **unmodified**.
  - `src/__tests__/vault_workspace_shell.test.tsx` (`16` tests) — passes **unmodified** (including `legacy-admin-shell-wrapper` framing).
  - `src/__tests__/document_inspector_drawer.test.tsx` (`12` tests) — passes **unmodified**.
  - `src/__tests__/document_modals.test.tsx` (`15` tests) — passes **unmodified**.
  - `src/__tests__/admin_panels_redesign.test.tsx` (new Slice 5 suite) — passes 100%, verifying every contract in [data-model.md](data-model.md) and [plan.md](plan.md).
- `npm run build`: Exits `0` with **zero** external CDN URLs in `frontend/dist/`.

---

## 4. Manual Browser & Governance Checklist

Cross-check both admin panels against the 36-token dark palette in [plan.md](plan.md) and state contracts in [data-model.md](data-model.md):

1. **Unified Dark Visual System & Zero Legacy Light Remnants**:
   - Navigate to «پنل مدیر گروه» and «پنل مدیر ارشد»: confirm `#0E1116` / `#12161E` / `#151A23` / `#1B212C` dark surfaces, `1px #232A36` dividers, zero `bg-white`/`bg-slate-50`/`bg-indigo-600` cards, offline `Vazirmatn` RTL typography, `tabular-nums` + `dir="ltr"` on IDs/HTTP codes/Jalali timestamps, and at most **1** `#F26513` primary CTA per active tab/view or open `DarkModalShell`.
2. **`GroupAdminPage` (`Q3 = A`)**:
   - Confirm single administered group identity in header, two-column dark RTL layout pairing authorized folders (`READ`/`WRITE`/`ADMIN` badges + locked dark `SystemTagChips`) with the read-only member access matrix on the selected folder, zero member-mutation or permission-edit buttons.
   - Click «+ درخواست ایجاد پوشه»: confirm `DarkModalShell` (`z-50`), submit a valid subfolder request (`POST /api/v1/folder-requests`), verify status badge in request table (`در انتظار بررسی`), and inspect read-only members & group-scoped activity/documents.
3. **`SuperAdminPage` Four `Underline` Tabs & `R1`–`R4` (`Q1 = A`, `Q2 = A`, `Q3 = A`)**:
   - **Tab 1 («کاربران سامانه»)**: Search users (including Persian/Arabic normalization), create a user via `DarkModalShell` (zero password inputs), toggle active status / edit display name (`PATCH /admin/users/{id}`), and confirm `0..N` group pills + exclusive `مدیر گروه` pill.
   - **Tab 2 («گروه‌ها و اعضا»)**:
     - Create two groups (`Group A`, `Group B`) via `DarkModalShell`.
     - **`R2` & `R3`**: Independently add User U to `Group A` and `Group B`; confirm User U appears in both member lists simultaneously (zero move/transfer controls anywhere).
     - **`R4` (UI + Server)**: Assign User U as Group Admin of `Group A`; switch to `Group B` and confirm User U is blocked/marked ineligible with Persian reason naming `Group A`; verify a direct API attempt (`PUT /api/v1/admin/groups/{B}/admin` with `{"user_id": "<U>"}`) returns `409 GROUP_ADMIN_ALREADY_ASSIGNED`.
     - **`R1` & `Q2 = A` Guard**: Attempt removing User U from `Group A` while still Group Admin → confirm `409 GROUP_ADMIN_REMOVAL_BLOCKED` and clear two-step Persian guidance («ابتدا مدیریت گروه را لغو یا به عضو دیگری واگذار کنید، سپس کاربر را از گروه حذف نمایید»); clear Group A's admin (`user_id: null`), then remove User U from `Group A` (`204`, User U remains active in `Group B`) and finally from `Group B` (`204`, User U remains active with `0` groups).
   - **Tab 3 («گزارش‌های ممیزی»)**: Verify prominent **Append-Only** Persian immutability notice, **zero** delete/edit/purge buttons, test `DarkJalaliDateInput` leap-year validation (`1402/12/30` blocked client-side; `1403/12/30` accepted), filter by `outcome` / `action_type` / `access_path`, and confirm semantic dark outcome badges and pagination.
   - **Tab 4 («پوشه‌ها، مجوزها و درخواست‌ها»)**: Verify direct folder creation (`DarkModalShell`), group-to-folder `READ`/`WRITE` permission listing/granting/revocation, approving/rejecting a pending Group Admin folder request, and single-document move.
4. **Error Resilience, `401` Session Clearing & `320px` Responsiveness**:
   - Trigger `401 Unauthorized` while inside either admin panel: confirm immediate clearing of `sessionStorage` + `localStorage` and transition to dark `LoginPage`.
   - Resize viewport to `390×844` and `320×640`: verify tabs, two-column layouts, tables, filters, and `DarkModalShell` dialogs remain legible with zero horizontal page overflow.
