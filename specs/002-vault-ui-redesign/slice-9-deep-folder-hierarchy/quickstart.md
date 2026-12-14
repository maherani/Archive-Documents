# Validation Quickstart: Slice 9 — Deep Folder Hierarchy Creation & Group Admin Subfolder Requests

**Branch**: `002-vault-ui-redesign` | **Baseline**: `ca34306` | **Companion Docs**: [spec.md](spec.md) · [plan.md](plan.md) · [data-model.md](data-model.md) · [contracts/folder-tree-delta.yaml](contracts/folder-tree-delta.yaml)

This guide documents the end-to-end verification sequence to execute after implementing Slice 9 (Wave 1 Backend + Wave 2 Frontend + Live Container Verification).

---

## 1. Prerequisites

- Active branch `002-vault-ui-redesign` with Slice 9 implementation applied.
- PostgreSQL 16 test/live instance running with existing Migration (`DATABASE_MIGRATION_URL`) and least-privilege Runtime (`DATABASE_URL`, `POSTGRES_RUNTIME_USER=archive_runtime`) roles at revision `0004_username_password_auth (head)` (**zero** new migrations).
- Backend virtualenv at `backend/.venv/` (zero new Python packages installed).
- Local `node:20-alpine` Docker image (or host Node 20) available for frontend verification (zero new `npm` packages installed).

---

## 2. Backend Verification Gate (Wave 1)

### 2.1 Confirm Zero Pending Migrations

```bash
cd backend
.venv/bin/alembic heads
# Expected: 0004_username_password_auth (head)
```

### 2.2 Static Lint, Strict Type Check & Full Backend Test Suite

```bash
cd backend
.venv/bin/ruff check app tests
.venv/bin/mypy app
.venv/bin/pytest tests/unit/test_slice9_folder_tree_ordering.py tests/integration/test_slice9_deep_folder_hierarchy.py -v
.venv/bin/pytest -q
```

**Expected outcomes**:
- `ruff check app tests`: `0` issues.
- `mypy app`: `0` errors across all backend modules (strict mode + Pydantic plugin).
- `pytest -q`: **158/158 unmodified existing backend tests** (including `30 paths / 37 operations` OpenAPI lock in `test_us6_openapi_and_security_redlines.py`, locked 6-key `FolderResponse` & 12-key `FolderRequestResponse` in `test_us2_folders_permissions_contract.py`, and all Slice 5/6/7/8 suites) **+** 100% pass across `test_slice9_folder_tree_ordering.py` and `test_slice9_deep_folder_hierarchy.py`.

---

## 3. Frontend Verification Gate (Wave 2)

```bash
docker run --rm -u "$(id -u):$(id -g)" -v "$PWD/frontend:/app" -w /app node:20-alpine sh -c "
  npm run typecheck &&
  npm run test -- --run &&
  npm run build
"
```

**Expected outcomes**:
- `npm run typecheck`: `0` TypeScript errors (`strict`, `noUnusedLocals`, `noUnusedParameters`).
- `npm run test -- --run`:
  - All **12 completely unmodified baseline test files (135/135 tests)** pass verbatim (including `admin_panels_redesign.test.tsx`, `vault_workspace_shell.test.tsx`, `vault_panel.test.tsx`, `document_lifecycle.test.tsx`, and `username_password_auth.test.tsx`).
  - Both new Slice 9 suites (`folder_tree_utils.test.ts` + `deep_folder_hierarchy.test.tsx`) pass 100%.
- `npm run build`: 100% offline production bundle in `frontend/dist/` with **0** external CDN links (`grep -rnE "https?://" frontend/dist/index.html frontend/dist/assets/*.css` returns `0` matches).

---

## 4. Gate 4 Security, Token & Scope Audit

Verify zero drift on locked files:

```bash
git diff --name-only ca34306 -- \
  deploy/ \
  specs/001-core-archival-vault/ \
  specs/002-vault-ui-redesign/slice-2-* \
  specs/002-vault-ui-redesign/slice-3-* \
  specs/002-vault-ui-redesign/slice-4-* \
  specs/002-vault-ui-redesign/slice-5-* \
  specs/002-vault-ui-redesign/slice-6-* \
  specs/002-vault-ui-redesign/slice-7-* \
  specs/002-vault-ui-redesign/slice-8-* \
  backend/pyproject.toml \
  backend/alembic.ini \
  backend/alembic/versions/ \
  backend/app/api/v1/folders.py \
  backend/app/api/v1/folder_requests.py \
  backend/app/api/v1/group_admin.py \
  backend/app/api/v1/permissions.py \
  backend/app/api/v1/schemas_folders.py \
  backend/tests/conftest.py \
  frontend/package.json \
  frontend/package-lock.json \
  frontend/src/index.css \
  frontend/tailwind.config.ts \
  frontend/src/components/DarkModalShell.tsx \
  frontend/src/components/VaultToolbar.tsx
# Expected: empty output (0 modified locked files)
```

---

## 5. Live Container & Browser Verification Scenarios (Post-Wave 2)

1. **Rebuild Containers (`deploy/` untouched)**:
   - Rebuild `backend` and `frontend` services via `deploy/docker-compose.yml` (`docker compose -f deploy/docker-compose.yml up -d --build backend frontend`). Zero migrations required.
2. **Scenario A — `SUPER_ADMIN` Arbitrary-Depth Creation (`F1`)**:
   - Sign in as `SUPER_ADMIN` via dark RTL `LoginPage`.
   - Open `SuperAdminPage` Tab 4 («پوشه‌ها، مجوزها و درخواست‌ها»):
     - Create a root folder `بایگانی کل` via `+ ایجاد پوشه مستقیم`.
     - Click per-row «+ زیرپوشه» on `بایگانی کل` → create `مالی` (depth 1) → click «+ زیرپوشه» on `مالی` → create `قراردادها` (depth 2) → click «+ زیرپوشه» on `قراردادها` → create `۱۴۰۴` (depth 3) → click «+ زیرپوشه» on `۱۴۰۴` → create `فصل اول` (depth 4, deepest leaf).
     - Verify all 5 layers render in expandable dark RTL tree order with accurate ancestor `SystemTagChips`, and verify «ویرایش / جابه‌جایی» on `مالی` excludes `مالی` and all descendants (`قراردادها`, `۱۴۰۴`, `فصل اول`).
     - Assign `READ` (or `WRITE`) permission for a test group (`گروه مالی`) on `بایگانی کل` (or directly on nested subfolder `مالی`).
   - Switch to `مخزن اسناد` (`VaultPanelPage`), drill down into `بایگانی کل` → `مالی` → `قراردادها` → `۱۴۰۴` → `فصل اول`, click contextual non-orange «+ ایجاد زیرپوشه», create `پیوست‌های فنی` (depth 5), and verify immediate appearance and entry into depth 5.
3. **Scenario B — `GROUP_ADMIN` Deep Subfolder Request & Iterative Nesting (`F2`)**:
   - Sign in as `GROUP_ADMIN` of `گروه مالی` (confirming user is also member of another group if testing multi-group isolation).
   - Open `GroupAdminPage` («پنل مدیر گروه»):
     - Verify Column 1 displays the full authorized tree for `گروه مالی` down to `پیوست‌های فنی` (depth 5) with zero folders from any other group.
     - Click `پیوست‌های فنی` → confirm read-only member access matrix updates to `پیوست‌های فنی`.
     - Click per-node «+ زیرپوشه» on deepest leaf `پیوست‌های فنی` (or select `... / پیوست‌های فنی` in «درخواست ایجاد زیرپوشه جدید») → confirm root is NEVER selectable → submit proposal `ضمائم نهایی`.
     - Verify the request appears in «وضعیت درخواست‌های ایجاد پوشه» showing the full parent path.
   - Sign in as `SUPER_ADMIN`, open Tab 4 «صف بررسی درخواست‌های ایجاد پوشه», verify target parent path `... / پیوست‌های فنی` is displayed, and approve `ضمائم نهایی`.
   - Return as `GROUP_ADMIN` → reload `GroupAdminPage` → verify newly created `ضمائم نهایی` (depth 6) appears immediately under `پیوست‌های فنی` and accepts a subsequent depth-7 subfolder request.
   - Open `مخزن اسناد` as `GROUP_ADMIN`: verify root hides «+ درخواست زیرپوشه», drill into `ضمائم نهایی`, click contextual non-orange «+ درخواست زیرپوشه», and submit cleanly.
4. **Scenario C — Responsive `320px` & Audit Verification (`F3`, `F4`)**:
   - Inspect `SuperAdminPage` Tab 3 («گزارش‌های ممیزی») confirming `DOCUMENT_LIST_SEARCH`, `GROUP_ACTIVITY_INSPECT`, `FOLDER_CREATE_DIRECT`, `FOLDER_REQUEST_SUBMIT`, and `FOLDER_REQUEST_APPROVE` entries with Jalali `tabular-nums` timestamps and zero sensitive data leakage.
   - Resize browser viewport to `320px` and confirm zero horizontal page overflow across Tab 4 deep tree, `GroupAdminPage` deep tree, and contextual Vault modals.
