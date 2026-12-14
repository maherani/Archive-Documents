# Validation Quickstart: Slice 10 — Deep Folder Hierarchy Document Upload

**Branch**: `002-vault-ui-redesign` | **Baseline**: `39acb39` | **Companion Docs**: [spec.md](spec.md) · [plan.md](plan.md) · [data-model.md](data-model.md) · [contracts/user-folder-tree-delta.yaml](contracts/user-folder-tree-delta.yaml)

---

## 1. Prerequisites

- Active branch `002-vault-ui-redesign` at or above commit `39acb39`.
- PostgreSQL 16 isolated test container (`postgres:16-alpine` mounted with `deploy/postgres/init-roles.sql:ro`) at Alembic revision `0004_username_password_auth (head)` (**zero** new migrations).
- Backend virtualenv at `backend/.venv/` (zero new Python packages).
- `node:20-alpine` Docker image (or host Node 20) for frontend checks (zero new `npm` packages).

---

## 2. Backend Verification Gate (Phase 2)

```bash
cd backend
.venv/bin/alembic heads
# Expected: 0004_username_password_auth (head)
.venv/bin/ruff check app tests
.venv/bin/mypy app
.venv/bin/pytest tests/unit/test_slice10_user_folder_tree_unit.py tests/integration/test_slice10_deep_folder_upload.py -v
.venv/bin/pytest -q
# Expected: 167 unmodified baseline tests + all new Slice 10 tests pass
```

---

## 3. Frontend Verification Gate (Phase 3)

```bash
docker run --rm -u "$(id -u):$(id -g)" -v "$PWD/frontend:/app" -w /app node:20-alpine sh -c "
  npm run typecheck &&
  npm run test -- --run --minWorkers=1 --maxWorkers=2 &&
  npm run build
"
```

**Expected outcomes**:
- `npm run typecheck`: `0` TypeScript errors.
- `npm run test -- --run`: all **14 unmodified baseline test files (`149/149` tests)** + both new Slice 10 suites (`deep_upload_tree_utils.test.ts` & `deep_folder_upload.test.tsx`) pass 100%.
- `npm run build`: 100% offline production bundle with `0` external CDN URLs.

---

## 4. Gate 4 Security, Token & Scope Audit

```bash
git diff --name-only 39acb39 -- \
  deploy/ \
  specs/001-core-archival-vault/ \
  specs/002-vault-ui-redesign/slice-1-* \
  specs/002-vault-ui-redesign/slice-2-* \
  specs/002-vault-ui-redesign/slice-3-* \
  specs/002-vault-ui-redesign/slice-4-* \
  specs/002-vault-ui-redesign/slice-5-* \
  specs/002-vault-ui-redesign/slice-6-* \
  specs/002-vault-ui-redesign/slice-7-* \
  specs/002-vault-ui-redesign/slice-8-* \
  specs/002-vault-ui-redesign/slice-9-* \
  backend/pyproject.toml \
  backend/alembic.ini \
  backend/alembic/versions/ \
  backend/app/api/v1/documents.py \
  backend/app/api/v1/folders.py \
  backend/app/api/v1/schemas_folder_tree.py \
  backend/app/application/document_service.py \
  backend/app/domain/authorization.py \
  backend/tests/conftest.py \
  frontend/package.json \
  frontend/package-lock.json \
  frontend/src/index.css \
  frontend/tailwind.config.ts \
  frontend/src/components/DarkModalShell.tsx \
  frontend/src/components/VaultToolbar.tsx \
  frontend/src/components/WorkspaceIcons.tsx \
  frontend/src/utils/vaultPermissions.ts
# Expected: empty output (0 modified locked files)
```

---

## 5. Live Container & Interactive Verification Scenarios (Phase 4)

1. **Rebuild Containers (`deploy/` untouched; zero migrations)**:
   `docker compose -f deploy/docker-compose.yml up -d --build backend frontend`
2. **Scenario A — Deep Leaf Upload from Vault Root (`U1`, `U2`)**:
   - Sign in as a `REGULAR_USER` (or `GROUP_ADMIN` / `SUPER_ADMIN`) with `WRITE` access across a 5+ level tree (`L0 -> L1 -> L2 -> L3 -> L4`).
   - At Vault Root, click **«+ بارگذاری سند»** → verify all writable depths (`L0`..`L4`) appear with full paths, filter for `L4` in the destination search box or click `L4` in the expandable dark tree picker, attach a PDF, enter Jalali metadata, and click **«ثبت و بارگذاری»** → confirm document is uploaded into `L4` with all 5 locked ancestor System Tags.
3. **Scenario B — Nested `WRITE` Beneath `READ`-Only Ancestor (`U1`, `U2`)**:
   - Grant a user's group `READ` on `L0` and `WRITE` on nested subfolder `L2` (`L0 -> L1 -> L2 -> L3`).
   - At Vault Root, confirm **«+ بارگذاری سند»** is active; open modal and verify ONLY `L0 / L1 / L2` and `L0 / L1 / L2 / L3` are selectable (`L0`/`L1` appear only as muted non-selectable `READ` context); upload into `L3` successfully.
4. **Scenario C — Deep Sidebar Navigation, Direct Current-Folder Upload & `320px` Check (`U3`, `U4`)**:
   - Expand «پوشه‌های مجاز» in `SidebarNav` (and `MobileNavDrawer` on mobile) down to leaf `L4` and click `L4` → confirm full 5-segment breadcrumb trail in `TopHeaderBar`, click **«+ بارگذاری سند»** → confirm full path fixed-destination card (`upload-fixed-folder-badge`) uploads directly into `L4` without path re-selection (with destination picker restricted strictly to Vault Root or explicit opt-in «انتخاب مقصد دیگر»), and verify zero horizontal overflow at `320px`.
