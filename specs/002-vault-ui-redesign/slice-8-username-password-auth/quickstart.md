# Validation Quickstart: Slice 8 — Secure Username & Password Authentication

**Branch**: `002-vault-ui-redesign` | **Baseline**: `abbbc1f` | **Companion Docs**: [plan.md](plan.md) · [data-model.md](data-model.md) · [contracts/auth-password-delta.yaml](contracts/auth-password-delta.yaml)

This guide documents the end-to-end verification sequence to execute after implementing Slice 8 (Wave 1 Backend + Wave 2 Frontend + Live Container Verification).

---

## 1. Prerequisites

- Active branch `002-vault-ui-redesign` with Slice 8 implementation applied.
- PostgreSQL 16 test/live instance running with separate Migration (`DATABASE_MIGRATION_URL`) and Runtime (`DATABASE_URL`, `POSTGRES_RUNTIME_USER=archive_runtime`) roles.
- Backend virtualenv at `backend/.venv/` (zero new Python packages installed).
- Local `node:20-alpine` Docker image available for frontend commands when host lacks `npm` (zero new `npm` packages installed).

---

## 2. Backend Verification Gate (Wave 1)

### 2.1 Reversible Migration `0004_username_password_auth` Round-Trip

```bash
cd backend
DATABASE_MIGRATION_URL="$DATABASE_MIGRATION_URL" \
POSTGRES_RUNTIME_USER="${POSTGRES_RUNTIME_USER:-archive_runtime}" \
  .venv/bin/alembic upgrade head
.venv/bin/alembic current
# Expected: 0004_username_password_auth (head)

# Verify clean reversibility (on test DB)
.venv/bin/alembic downgrade 0003_document_lifecycle
.venv/bin/alembic upgrade head
```

### 2.2 Static Lint, Strict Type Check & Full Backend Test Suite

```bash
cd backend
.venv/bin/ruff check app tests
.venv/bin/mypy app
.venv/bin/pytest -q
```

**Expected outcomes**:
- `ruff check app tests`: `0` issues (including `S105`/`S106` hardcoded-password checks).
- `mypy app`: `0` errors across all backend modules (strict mode + Pydantic plugin).
- `pytest -q`: **140/140 unmodified existing tests** (including `30 paths / 37 operations` OpenAPI parity in `test_us6_openapi_and_security_redlines.py`, locked 8-key `UserResponse` / 3-key `/me` / `422` password rejection on `POST /admin/users` in `test_us1_users_groups_contract.py`, and `TestFailClosedProductionGuard` in `test_foundational_security_and_bootstrap.py`) **+** all new Slice 8 unit (`test_slice8_password_security_domain.py`) and live PostgreSQL 16 integration (`test_slice8_username_password_auth.py`) tests passing.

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
  - **9 completely unmodified frontend test files (112 tests)** pass verbatim (including `admin_panels_redesign.test.tsx:942` `0` password inputs in `create-user-modal` and strictly `1` `.vault-cta-orange` in Tab 1).
  - `login_page.test.tsx`: preserved test 8 (`initialMe` sign-out) + `10` scoped-updated Username & Password `LoginPage` tests (`Q1 = A`) pass (`11/11`).
  - New Slice 8 suites (`auth_password_utils.test.ts` + `username_password_auth.test.tsx`) pass completely.
- `npm run build`: 100% offline production bundle in `frontend/dist/` with **0** external CDN links (`grep -rnE "https?://" frontend/dist/index.html frontend/dist/assets/*.css` returns `0` matches).

---

## 4. Gate 4 Security, Token & Scope Audit

Verify zero drift on locked files and zero secret/third-party leakage:

```bash
git diff --name-only abbbc1f -- \
  deploy/ \
  specs/001-core-archival-vault/ \
  specs/002-vault-ui-redesign/slice-1-* \
  specs/002-vault-ui-redesign/slice-2-* \
  specs/002-vault-ui-redesign/slice-3-* \
  specs/002-vault-ui-redesign/slice-4-* \
  specs/002-vault-ui-redesign/slice-5-* \
  specs/002-vault-ui-redesign/slice-6-* \
  specs/002-vault-ui-redesign/slice-7-* \
  backend/pyproject.toml \
  backend/alembic.ini \
  backend/tests/conftest.py \
  frontend/package.json \
  frontend/package-lock.json \
  frontend/src/index.css \
  frontend/tailwind.config.ts
# Expected: empty output (0 modified locked files)
```

---

## 5. Live Container & Browser Verification Scenarios (Post-Wave 2)

1. **Apply Migration `0004` & Rebuild Containers**:
   - Run Alembic `upgrade head` against the live PostgreSQL container via `deploy/docker-compose.yml`, rebuild `backend` and `frontend` images (zero edits to `deploy/`).
2. **Provision Initial Super Admin Password (Zero Hardcoded Secrets)**:
   - Execute `python -m app.cli.set_user_password --username superadmin` inside the running backend container (interactive masked prompt) and confirm `ADMIN_PASSWORD_RESET` is recorded in `audit_logs`.
3. **Scenario A — Mandatory First-Login Rotation (`A3`, `FR-009`)**:
   - Open `http://localhost:8080`, verify dark RTL `LoginPage` (Username + Password + Remember-Me, zero token input, zero recovery links, zero overflow at `320px`).
   - Sign in as `superadmin` with the provisioned temporary password → verify automatic redirect to dark RTL **«تغییر اجباری رمز عبور»** screen (workspace completely hidden) → set a new compliant password → enter the dark RTL workspace seamlessly.
4. **Scenario B — Super Admin User Onboarding & Reset (`Q2 = A`)**:
   - Open `SuperAdminPage` Tab 1 («کاربران سامانه») → create a new user via `+ ایجاد کاربر جدید` (confirm `0` password inputs inside `create-user-modal`) → click the non-blocking inline step-2 «تنظیم رمز عبور اولیه» action (or row «تنظیم / بازنشانی رمز») → provision a temporary password with `must_change_password = true`.
   - Confirm in a second session that the new user logs in directly with username/password, rotates their password, and that resetting their password from `SUPER_ADMIN` immediately invalidates their active session (`401` on next click).
5. **Scenario C — Anti-Enumeration, Lockout, Voluntary Change & Immutable Audit (`A2`, `A3`, `A4`)**:
   - Test wrong password `5` times → verify identical generic Persian `401` message and `AUTH_FAILURE` + `AUTH_ACCOUNT_LOCKED` visible in `SuperAdminPage` Tab 3 («گزارش‌های ممیزی») with Jalali `tabular-nums` timestamps and strictly zero raw passwords, hashes, or tokens.
   - Use top-bar «تغییر رمز عبور» modal to rotate password voluntarily and verify Sign-Out («خروج») revokes the server session cleanly.
