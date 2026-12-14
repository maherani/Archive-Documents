# Implementation Plan: Archival Vault UI Redesign — Slice 8: Secure Username & Password Authentication

**Branch**: `002-vault-ui-redesign` | **Date**: 2026-12-13 | **Spec**: [spec.md](spec.md)

**Input**: Locked & clarified specification `specs/002-vault-ui-redesign/slice-8-username-password-auth/spec.md` (`A1`–`A4`) with finalized decisions **`Q1 = A`** (Username & Password as sole visible form in `LoginPage.tsx`, keeping server-side OIDC/JWT Bearer auth 100% intact, with strictly scoped update of the 10 superseded token-input tests in `login_page.test.tsx`), **`Q2 = A`** (keep `create-user-modal` at `0` `input[type="password"]` fields so `admin_panels_redesign.test.tsx` and `POST /api/v1/admin/users` remain 100% unmodified, delivering initial provisioning & reset via a dedicated non-orange per-user «تنظیم / بازنشانی رمز» action/modal plus a non-blocking post-create inline step-2 action), and **`Q3 = A`** (opaque high-entropy `avs_` bearer session tokens stored server-side solely as one-way SHA-256 hashes in revocable `auth_sessions`, coexisting cleanly with OIDC/JWT without local JWT signing secrets or weakening `TestFailClosedProductionGuard`), consuming exclusively the **36 locked `Vault Dark Tokens`**. Baseline: stable Slice 7 commit `abbbc1f` (140 backend tests, 123 frontend tests, Alembic head `0003_document_lifecycle`).

> Companion artifacts: [research.md](research.md) · [data-model.md](data-model.md) · [quickstart.md](quickstart.md) · [contracts/auth-password-delta.yaml](contracts/auth-password-delta.yaml). `tasks.md` is intentionally **not** created in this phase.

---

## Summary

Slice 8 introduces **enterprise-grade, standalone username-and-password authentication and full password lifecycle management** without compromising any existing contract, security redline, or visual lock:

1. **Hardened Memory-Hard Cryptography & Anti-Attack Defense (`A2`)**: Local passwords are normalized with Unicode `NFKC` (preserving spaces and case), bounded strictly to `12..128` characters (with the `128`-char DoS ceiling enforced **prior to KDF execution** even on login), validated against 3-of-4 complexity and username non-similarity, and hashed using Python 3.12 standard-library **`hashlib.scrypt`** (`N = 32768`, `r = 8`, `p = 1`, `dklen = 32`, `maxmem = 64 MiB`, unique 16-byte CSPRNG salt, `hmac.compare_digest`, executed in `asyncio.to_thread`). Failed logins across all five causes (unknown username, wrong password, inactive account, unset password, locked account) execute identical `scrypt` work (via `verify_dummy_password`) and return a uniform `401 UNAUTHORIZED` envelope. Consecutive failures (`5` → `15`-minute `locked_until`, row-locked under `FOR UPDATE` after KDF completion) and an in-process bounded sliding-window rate limiter (`client IP` via Nginx-overwritten `X-Real-IP` + canonical username → `429 TOO_MANY_REQUESTS` + `Retry-After` pre-KDF) protect against brute-force and credential-stuffing attacks with **zero** new external services or packages.
2. **Additive Migration `0004` & Revocable Opaque Sessions (`Q3 = A`)**: Migration `0004_username_password_auth` adds 5 backward-compatible columns on `users` (all nullable or carrying safe defaults so every legacy `UserORM(...)` test construction passes unmodified), adds case-insensitive username uniqueness `uq_users_username_lower`, creates `auth_sessions` (`ON DELETE CASCADE` on `users.id` so locked `conftest.py` cleans it automatically), and grants `SELECT, INSERT, UPDATE, DELETE` on `auth_sessions` strictly to `archive_runtime`. `deps.py` discriminates opaque `avs_` session tokens from external OIDC/JWT tokens transparently without introducing local JWT signing keys or touching `TestFailClosedProductionGuard`, and centralizes the `403 PASSWORD_CHANGE_REQUIRED` gate inside `get_current_actor` (protecting all operational routers with **zero edits** to those routers).
3. **Full Password Lifecycle & Fail-Closed Auditing (`A3`, `A4`)**: Five hidden routes (`include_in_schema=False`, preserving the locked **30 paths / 37 operations** OpenAPI schema) deliver direct login (`POST /api/v1/auth/login`), session/rotation status hydration (`GET /api/v1/auth/status`), server-revoked logout (`POST /api/v1/auth/logout`), self-service password change (`POST /api/v1/auth/change-password` revoking all prior sessions and issuing a fresh token), and Super-Admin-only password set/reset (`POST /api/v1/admin/users/{user_id}/password` with Slice 7's guard-before-parse `403` pattern). Account deactivation (`PATCH /admin/users/{id}` `is_active=false`) atomically revokes all active sessions. Every lifecycle event (`AUTH_LOGIN_SUCCESS`, `AUTH_FAILURE`, `AUTH_ACCOUNT_LOCKED`, `AUTH_LOGOUT`, `AUTH_PASSWORD_CHANGED`, `ADMIN_PASSWORD_RESET`, `AUTHZ_DENIED`) is recorded fail-closed (`503 AUDIT_UNAVAILABLE`) using allowlisted `AuditSafeDetails` (`extra="forbid"`) and expanded `logging_redaction.py` scrubbing for `scrypt$v=...` hashes and `avs_...` tokens.
4. **Dark RTL UI & Non-Regression (`Q1 = A`, `Q2 = A`)**: `LoginPage.tsx` presents the clean Username & Password form exclusively using the 36 locked dark tokens; `MandatoryPasswordChangeScreen` traps `must_change_password = true` sessions (including across browser reloads via `GET /auth/status`); `TopHeaderBar.tsx` offers a secondary non-orange «تغییر رمز عبور» modal (`SelfChangePasswordModal`); and `SuperAdminUsersTab.tsx` keeps `create-user-modal` at `0` password inputs while providing per-row «تنظیم / بازنشانی رمز» and a non-blocking post-create inline step-2 action opening `AdminSetPasswordModal`.

---

## Locked Visual Design Mapping (Exclusive Consumption of the 36 Existing `Vault Dark Tokens`)

Zero edits to `frontend/src/index.css` or `frontend/tailwind.config.ts`. Every updated or new surface consumes exclusively existing CSS custom properties:

| Slice 8 visual role | Locked Token(s) | Layout & Contrast Rule |
| :--- | :--- | :--- |
| `LoginPage` & `MandatoryPasswordChangeScreen` canvas + card | `--vault-bg-canvas`, `--vault-surface-card`, `--vault-border-card`, `--vault-surface-input`, `--vault-border-input`, `--vault-radius-card`, `--vault-radius-input` | Preserves `.vault-canvas-aura`, `.vault-login-card`, `.vault-logo-glow`, `BrandLogoSlot`; RTL with `dir="ltr"` credential inputs and left-side eye toggle |
| Primary login / mandatory rotation submit CTA | `--vault-accent-orange-start`, `--vault-accent-orange-end` | `.vault-btn-primary` on full-viewport auth pages; strictly max **1** orange CTA per view/modal |
| Top-bar «تغییر رمز عبور» & Tab 1 «تنظیم / بازنشانی رمز» / post-create step-2 triggers | `--vault-surface-elevated`, `--vault-surface-active-pill`, `--vault-border-divider`, `--vault-workspace-text-secondary/primary` | Secondary non-orange buttons (**never** `.vault-cta-orange`); Tab 1 stays strictly at `1` `.vault-cta-orange` (`+ ایجاد کاربر جدید`) |
| Password modals (`SelfChangePasswordModal`, `AdminSetPasswordModal`) | Reuses `DarkModalShell` (`z-50`, `--vault-surface-primary`, `--vault-surface-table-header`, `--vault-border-divider`) | Scrollable body, `<fieldset disabled={busy}>`, `Escape` dismissal, focus restoration, zero overflow at `320px` |
| Live password policy checklist & success feedback | `--vault-semantic-success`, `--vault-semantic-success-tint`, `--vault-workspace-text-muted` | Neutral/green checklist rows (not `role="alert"`) showing live rule fulfillment (`۱۲–۱۲۸ کاراکتر`, `۳ از ۴ نوع کاراکتر`, `عدم تشابه با نام کاربری`) |
| Validation, `401`, `429`, `503 AUDIT_UNAVAILABLE` errors | `--vault-error-bg`, `--vault-error-border`, `--vault-error-text`, `--vault-semantic-danger-tint` | Accessible `role="alert"` inline dark banners; zero raw password/token text ever interpolated |
| Security / session-revocation advisory | `--vault-semantic-warning`, `--vault-semantic-warning-tint`, `--vault-semantic-info`, `--vault-semantic-info-tint` | Non-blocking dark advisory inside `AdminSetPasswordModal` and `MandatoryPasswordChangeScreen` |

New offline icon: single additive inline SVG (`KeyIcon`) in `frontend/src/components/WorkspaceIcons.tsx` (zero external icon libraries or CDNs).

---

## Technical Context

**Language/Version**: Existing Python 3.12 async FastAPI + SQLAlchemy 2.0 + Pydantic v2 backend (`ruff` + `mypy --strict`) and existing React 18 + TypeScript 5 + Tailwind CSS frontend (`tsc --noEmit`, Vitest + Testing Library, Vite production build).

**Primary Dependencies**: **Zero** new Python packages (`hashlib.scrypt`, `hmac`, `secrets`, `unicodedata` from Python 3.12 stdlib) and **zero** new `npm` packages (`backend/pyproject.toml`, `frontend/package.json`, `frontend/package-lock.json` byte-identical to `abbbc1f`).

**Storage**: PostgreSQL 16 via existing Migration vs least-privilege Runtime role separation; one additive reversible migration `0004_username_password_auth` (5 backward-compatible columns + 1 check + 1 functional unique index on `users`; new revocable `auth_sessions` table with `ON DELETE CASCADE` and explicit runtime grants).

**Testing**: All **140 existing backend tests** (including `conftest.py`) and **113 non-superseded frontend tests** (9 entire files = 112 tests + preserved test 8 of `login_page.test.tsx`) stay **100% unmodified**; strictly scoped update of the 10 superseded token-input tests in `login_page.test.tsx` (`Q1 = A`), plus 2 new backend test files and 2 new frontend test files.

**Target Platform**: Existing isolated container stack (`deploy/` completely untouched). Migration `0004` runs via the existing Alembic command; `backend` and `frontend` containers are rebuilt for live browser verification.

**Performance Goals**: `scrypt` (`N=32768, r=8, p=1`, ~152 ms in `asyncio.to_thread`) keeps login well under the `SC-001` 10-second UX target while imposing strong 32 MiB offline-cracking resistance; `auth_sessions.token_hash` unique index serves every authenticated request in O(1) with ≥ 60 s throttled `last_seen_at` writes.

**Constraints**:
- Zero changes to `deploy/`, `specs/001-core-archival-vault/`, closed Slice 1–7 docs, `backend/pyproject.toml`, `backend/alembic.ini`, `backend/alembic/versions/0001..0003*.py`, `backend/tests/conftest.py`, all 140 existing backend tests, `backend/app/infrastructure/auth/oidc_verifier.py`, `backend/app/infrastructure/auth/dev_issuer.py`, `backend/app/api/v1/admin_users.py`, `backend/app/api/v1/schemas_identity_groups.py`, `backend/app/api/v1/{documents,folders,folder_requests,permissions,admin_groups,group_admin,audit_logs,admin_document_lifecycle}.py`, `frontend/package.json`, `frontend/package-lock.json`, `frontend/src/index.css`, `frontend/tailwind.config.ts`, `frontend/src/auth/tokenStorage.ts`, `frontend/src/pages/SuperAdminPage.tsx`, `frontend/src/components/DarkModalShell.tsx`, and all 9 unaffected frontend test files (including `admin_panels_redesign.test.tsx`).
- Zero third-party tool or platform names anywhere in code, copy, or documentation.

---

## Constitution Check

*GATE: evaluated pre-design and re-verified post-Phase 1 against `.specify/memory/constitution.md` (`v1.1.0`).*

| Principle | Gate | Status | Evidence |
| :--- | :--- | :--- | :--- |
| **I. Architectural Independence** | Fully custom core; zero off-the-shelf IAM/DMS/cache dependencies | **PASS** | Password policy, `scrypt` hasher, bounded sliding-window rate limiter, `auth_sessions` repository, auth service, routers, and dark RTL UI components are 100% in-house. |
| **II. Isolation, Contract Boundaries & Data Lifecycle Integrity** | Isolated runtime, formal versioned contracts, zero external DB access | **PASS** | Frozen `001` `openapi.yaml` and `deploy/` remain byte-identical; generated FastAPI OpenAPI stays strictly **30 paths / 37 operations** (`include_in_schema=False`); slice-local contract delta documented in [contracts/auth-password-delta.yaml](contracts/auth-password-delta.yaml); `audit_logs` and `document_versions` immutability triggers untouched. |
| **III. Standard, Stable & Lock-In-Free Stack** | Open standards, zero unnecessary dependencies | **PASS** | **0** new Python packages (`hashlib.scrypt`, `hmac`, `secrets`, `unicodedata`), **0** new `npm` packages, **0** external CDN links, **0** new CSS variables (`index.css` & `tailwind.config.ts` byte-identical). |
| **IV. Enterprise Security, Authentication & Auditability (NON-NEGOTIABLE)** | Enterprise auth coexistence, Default Deny, strict validation, zero hardcoded secrets, fail-closed scrubbed audit | **PASS** | Coexists seamlessly with enterprise OIDC/JWT (`TestFailClosedProductionGuard` intact); `scrypt` + unique salt + dummy verify anti-enumeration + `FOR UPDATE` lockout + pre-KDF rate limit & 128-char DoS cap; guard-before-parse `403` on admin password route; centralized `403 PASSWORD_CHANGE_REQUIRED` on `get_current_actor`; zero hardcoded passwords (runtime env / masked CLI only); fail-closed `503 AUDIT_UNAVAILABLE` across every auth flow; `AuditSafeDetails` `extra="forbid"` + `logging_redaction.py` scrubbing of `scrypt$v=...` & `avs_...`. |
| **V. Strict Spec-Driven Development (NON-NEGOTIABLE)** | Complete traceability to approved spec; zero scope drift | **PASS** | Full traceability matrix in [data-model.md](data-model.md) §7 covers `FR-001`–`FR-015`, `SC-001`–`SC-007`, `Q1`–`Q3`; out-of-scope features (self-registration, forgot-password email/SMS, MFA) strictly excluded. |
| **VI. Incremental Execution & Mandatory Testing** | Scope-appropriate tests + full regression protection + human gates | **PASS** | 140/140 backend tests + 113/123 frontend tests untouched; 10 superseded token-input tests in `login_page.test.tsx` scoped-updated per `Q1 = A`; 4 new unit/integration/UI suites planned across Wave 1 (Backend) and Wave 2 (Frontend). |
| **VII. Code Transparency & Synchronized Documentation** | Clear rationale comments; state synced at commit | **PASS** | Rationale for `scrypt` `maxmem`, KDF-outside-lock lockout serialization, `avs_` vs OIDC discrimination, guard-before-parse, and non-blocking post-create UX recorded in [research.md](research.md); `PROJECT_STATE.md` synced only at final implementation commit. |

**Gate Decision**: **PASSED** (pre-design and post-Phase 1). No violations; complexity justified below.

### Complexity Tracking

| Introduced complexity | Why necessary | Simpler alternative rejected because |
| :--- | :--- | :--- |
| Dedicated hidden `GET /api/v1/auth/status` route | Browser reload must hydrate `must_change_password` without modifying locked `GET /api/v1/me` (3 top-level keys) or `UserResponse` (8 keys) | Adding fields to `/me` or `UserResponse` breaks locked `test_us1_users_groups_contract.py:85, 116–125` (research R-05). |
| KDF outside DB lock followed by `SELECT ... FOR UPDATE` | `scrypt` takes ~152 ms; holding a row lock across KDF starves connections while skipping `FOR UPDATE` allows concurrent bursts to bypass the 5-attempt lockout | Holding row lock across KDF degrades throughput; lock-free counter increment has race conditions under parallel bursts (research R-03). |
| Non-blocking inline post-create step-2 button in `SuperAdminUsersTab` | Delivers `Q2 = A` immediate initial password onboarding while keeping `admin_panels_redesign.test.tsx:948–975` 100% unmodified | Auto-opening a blocking modal right after user creation intercepts subsequent clicks on row `ویرایش` buttons in the locked test (research R-08). |

---

## Architecture & Project Structure

### Documentation (this feature)

```text
specs/002-vault-ui-redesign/slice-8-username-password-auth/
├── spec.md                                 # Locked & clarified specification (Q1=A, Q2=A, Q3=A)
├── plan.md                                 # This file
├── research.md                             # Phase 0 architectural & security decisions (R-01..R-08)
├── data-model.md                           # Phase 1 migration 0004, state machines, traceability
├── quickstart.md                           # Phase 1 end-to-end validation runbook
├── contracts/
│   └── auth-password-delta.yaml            # Slice-local hidden-route OpenAPI 3.1 delta (5 routes)
└── tasks.md                                # Phase 2 output — NOT created in Plan
```

### Backend Request & Security Pipeline

```text
POST /api/v1/auth/login  |  GET /api/v1/auth/status  |  POST /api/v1/auth/logout  |  POST /api/v1/auth/change-password
POST /api/v1/admin/users/{user_id}/password
  │
  ├── api/v1/auth.py [NEW, include_in_schema=False]
  │     ├── /login  ──▶ LoginRequest (max 128 chars) ─▶ LoginRateLimiter (IP + username -> 429)
  │     │               ─▶ AuthService.login (scrypt / dummy scrypt outside lock -> FOR UPDATE lockout/session + fail-closed audit)
  │     ├── /status ──▶ get_current_actor_allow_password_change ─▶ AuthStatusResponse (me + must_change_password)
  │     ├── /logout ──▶ get_current_actor_allow_password_change ─▶ AuthService.logout (revoke session + AUTH_LOGOUT)
  │     └── /change-password ─▶ get_current_actor_allow_password_change ─▶ AuthService.change_password
  │                               (verify current -> policy -> revoke ALL sessions -> issue fresh avs_ -> AUTH_PASSWORD_CHANGED)
  │
  ├── api/v1/admin_user_password.py [NEW, include_in_schema=False, ZERO typed path/body params]
  │     ├── guard dependency: get_current_actor ─▶ authz.require_super_admin (403 + AUTHZ_DENIED pre-parse!)
  │     └── handler: parse UUID + AdminSetPasswordRequest ─▶ AuthService.admin_set_password
  │                   (policy -> scrypt -> reset lockout -> revoke ALL target sessions -> ADMIN_PASSWORD_RESET)
  │
  └── api/deps.py [ADDITIVE]
        ├── authenticate_and_resolve_actor:
        │     ├── token.startswith("avs_") ─▶ SHA-256 lookup in auth_sessions JOIN users (+ 60s throttled idle slide)
        │     └── otherwise                ─▶ unchanged OidcJwtTokenVerifier pipeline
        ├── get_current_actor_allow_password_change (used ONLY by /me, /auth/status, /auth/logout, /auth/change-password)
        └── get_current_actor ─▶ rejects actor.must_change_password == True with 403 PASSWORD_CHANGE_REQUIRED + AUTHZ_DENIED
```

---

## Exact Target File Inventory (New, Modified & Locked)

### Backend — New Files (`12`)

| File | Responsibility |
| :--- | :--- |
| `backend/alembic/versions/0004_username_password_auth.py` | Reversible migration adding 5 columns + check + `uq_users_username_lower` on `users`, creating `auth_sessions`, and granting `SELECT, INSERT, UPDATE, DELETE` to `archive_runtime`. |
| `backend/app/domain/password_policy.py` | Pure zero-DB password normalization (`NFKC`), `12..128` ceiling, control-char/whitespace check, 3-of-4 complexity, username non-similarity, and rotation distinctness (`PasswordPolicyViolationError`). |
| `backend/app/infrastructure/auth/password_hasher.py` | `hashlib.scrypt` (`N=32768, r=8, p=1, dklen=32, maxmem=64 MiB`), 16-byte CSPRNG salt, versioned format parser, `hmac.compare_digest`, async offloading, and `verify_dummy_password` timing equalizer. |
| `backend/app/infrastructure/auth/rate_limiter.py` | Bounded in-process dual sliding-window rate limiter (`client_ip` + canonical username) returning `(allowed, retry_after_seconds)`. |
| `backend/app/infrastructure/db/repositories/auth_session_repo.py` | Repository for `auth_sessions` creation, active `token_hash` lookup + user join, throttled `last_seen_at`/`idle_expires_at` update, single-session revoke, and bulk user session revocation. |
| `backend/app/application/auth_service.py` | Transactional orchestration for login (anti-enumeration, dummy verify, `FOR UPDATE` lockout, opaque `avs_` token issuance), status hydration, logout, self-service change-password, and Super Admin password set/reset (all fail-closed audited). |
| `backend/app/api/v1/schemas_auth.py` | Strict Pydantic v2 (`extra="forbid"`) schemas for all 5 hidden Slice 8 routes. |
| `backend/app/api/v1/auth.py` | Hidden router (`prefix="/auth"`, `include_in_schema=False`) for `/login`, `/status`, `/logout`, `/change-password`. |
| `backend/app/api/v1/admin_user_password.py` | Hidden guard-before-parse Super Admin router (`prefix="/admin/users"`, `include_in_schema=False`) for `POST /{user_id}/password`. |
| `backend/app/cli/set_user_password.py` | Audited operator CLI (`getpass` / `TARGET_USER_PASSWORD` env var, zero CLI-flag secret exposure) to provision/reset initial Super Admin or user password on live/migrated DBs. |
| `backend/tests/unit/test_slice8_password_security_domain.py` | Pure unit tests for `scrypt` hasher, dummy verification, `NFKC` password policy, bounded rate limiter, and `scrypt`/`avs_` redaction. |
| `backend/tests/integration/test_slice8_username_password_auth.py` | Live PostgreSQL 16 integration security suite (`A1`–`A4`, lockout races, `429`, `403 PASSWORD_CHANGE_REQUIRED`, guard-before-parse, deactivation revocation, fail-closed `503`, `0004` round-trip, OIDC coexistence, zero secret leakage). |

### Backend — Incrementally Modified Existing Files (`14`)

| File | Exact Additive Change |
| :--- | :--- |
| `backend/app/config.py` | Add 9 optional runtime settings with safe defaults (lockout, session idle/abs/remember TTLs, rate-limit windows, optional `BOOTSTRAP_SUPER_ADMIN_PASSWORD`); `validate_security_posture()` untouched. |
| `backend/app/domain/models.py` | Add 5 `AuditActionType` members (`AUTH_LOGIN_SUCCESS`, `AUTH_LOGOUT`, `AUTH_ACCOUNT_LOCKED`, `AUTH_PASSWORD_CHANGED`, `ADMIN_PASSWORD_RESET`) and 2 defaulted fields (`auth_session_id`, `must_change_password`) on `ActorContext`. |
| `backend/app/infrastructure/logging_redaction.py` | Add `_SCRYPT_HASH_RE` and `_OPAQUE_SESSION_RE` (`avs_...`) scrubbing patterns in `redact_string`. |
| `backend/app/infrastructure/db/orm_models.py` | Sync 5 backward-compatible columns + check + `uq_users_username_lower` on `UserORM`; add `AuthSessionORM` (`auth_sessions`). |
| `backend/app/infrastructure/db/repositories/user_group_repo.py` | Add `get_by_username_ci(session, username)` (`LOWER(username)`) and `get_by_id_for_update(session, user_id)` (`SELECT ... FOR UPDATE`). |
| `backend/app/application/audit_service.py` | Add 5 non-sensitive allowlisted fields on `AuditSafeDetails` (`must_change_password`, `sessions_revoked_count`, `failed_attempts_count`, `lockout_minutes`, `auth_method`), preserving `extra="forbid"`. |
| `backend/app/application/bootstrap_service.py` | Add optional backward-compatible `initial_password: str | None = None` support (zero change when unset; idempotently sets initial password only when `password_hash IS NULL`). |
| `backend/app/cli/bootstrap_super_admin.py` | Pass optional `settings.bootstrap_super_admin_password` (registered in `SensitiveDataRedactionFilter`) to `BootstrapService`. |
| `backend/app/application/user_group_service.py` | Use case-insensitive username uniqueness check on `create_user`; atomically revoke all active `auth_sessions` (`USER_DEACTIVATED`) when `update_user` sets `is_active = False`. |
| `backend/app/api/errors.py` | Add `PasswordChangeRequiredError` (`403 PASSWORD_CHANGE_REQUIRED`), `RateLimitExceededError` (`429 TOO_MANY_REQUESTS` + `Retry-After` header), and `PasswordPolicyViolationError` (`422 PASSWORD_POLICY_VIOLATION`) handlers. |
| `backend/app/api/deps.py` | Add `avs_` local-session resolution branch in `authenticate_and_resolve_actor`, split `get_current_actor_allow_password_change` vs `get_current_actor` (`403 PASSWORD_CHANGE_REQUIRED` gate). |
| `backend/app/api/v1/identity.py` | Switch `GET /api/v1/me` dependency to `get_current_actor_allow_password_change` (leaving response schema 100% locked). |
| `backend/app/api/v1/router.py` | Register hidden `auth.router` and `admin_user_password.router`. |
| `backend/app/main.py` | Attach per-app `LoginRateLimiter` on `app.state` and register optional `BOOTSTRAP_SUPER_ADMIN_PASSWORD` in redaction filter. |

### Frontend — New Files (`4`)

| File | Responsibility |
| :--- | :--- |
| `frontend/src/utils/authPassword.ts` | Pure zero-DOM mirror of backend password policy (`NFKC`, `12..128`, control-char/whitespace check, 3-of-4 complexity, username non-similarity, rotation distinctness, live rule status) + login input validator. |
| `frontend/src/components/PasswordLifecycleModals.tsx` | Three dark RTL surfaces consuming exclusively the 36 locked tokens: `MandatoryPasswordChangeScreen`, `SelfChangePasswordModal` (`DarkModalShell`), and `AdminSetPasswordModal` (`DarkModalShell`). |
| `frontend/src/__tests__/auth_password_utils.test.ts` | Pure unit test suite for `authPassword.ts`. |
| `frontend/src/__tests__/username_password_auth.test.tsx` | RTL integration tests for username/password login (`401`/`429`/`503`), server logout, mandatory first-login & reload rotation, top-bar self change-password, Super Admin per-row & post-create step-2 password modal (`Q2 = A`), and `320px` overflow safety. |

### Frontend — Incrementally Modified Existing Files (`8`)

| File | Exact Additive / Scoped Change |
| :--- | :--- |
| `frontend/src/api/client.ts` | Add `LoginResponse`, `AuthStatusResponse`, `ChangePasswordResponse`, `AdminSetPasswordResponse`, `retryAfterSeconds` on `ApiClientError`, Persian mappings for `401` (preserving exact substring `احراز هویت نامعتبر یا منقضی است`), `403 PASSWORD_CHANGE_REQUIRED`, `422 INVALID_CURRENT_PASSWORD` / `PASSWORD_POLICY_VIOLATION`, `429 TOO_MANY_REQUESTS`, and 5 client methods (`login`, `getAuthStatus`, `logout`, `changePassword`, `adminSetUserPassword`). |
| `frontend/src/components/WorkspaceIcons.tsx` | Add single offline inline SVG `KeyIcon`. |
| `frontend/src/pages/LoginPage.tsx` | Replace legacy single token field with Username & Password fields (`Q1 = A`), left-side password eye toggle, inline validation, loading lock, zero links, zero token toggle. |
| `frontend/src/components/TopHeaderBar.tsx` | Add optional `onOpenChangePassword?: () => void` prop; render compact secondary non-orange «تغییر رمز عبور» button beside «خروج» when provided. |
| `frontend/src/components/AppShell.tsx` | Thread optional `onOpenChangePassword?: () => void` prop to `TopHeaderBar`. |
| `frontend/src/App.tsx` | Wire `login`, reload `getAuthStatus` (for `avs_*`) / `getMe` fallback, server `logout` (guarded for partial mocks), `mustChangePassword` gate rendering `MandatoryPasswordChangeScreen`, and `SelfChangePasswordModal` preserving Remember-Me storage tier on token refresh. |
| `frontend/src/components/admin/SuperAdminUsersTab.tsx` | Keep `create-user-modal` 100% untouched (`0` password inputs); add per-row secondary non-orange «تنظیم / بازنشانی رمز» button and non-blocking post-create inline step-2 «تنظیم رمز عبور اولیه» action opening `AdminSetPasswordModal` (`Q2 = A`). |
| `frontend/src/__tests__/login_page.test.tsx` | **Strictly scoped `Q1 = A` update**: lines `42–56` (`makeMockClient`), lines `83–285` (tests 1–7), and lines `314–443` (tests 9–11) updated from single-token input to Username & Password `LoginPage`; **lines `287–312` (test 8: `initialMe` sign-out) preserved 100% unmodified**. |

### Strictly Locked Files (Zero Edits Permitted)

- `deploy/**` (Docker Compose, Dockerfiles, Nginx, `.env.example`, Postgres init)
- `specs/001-core-archival-vault/**` (including frozen `contracts/openapi.yaml`) and all closed Slice 1–7 specs
- `backend/pyproject.toml`, `backend/alembic.ini`, `backend/alembic/versions/0001..0003*.py`
- `backend/app/infrastructure/auth/oidc_verifier.py`, `backend/app/infrastructure/auth/dev_issuer.py`
- `backend/app/api/v1/admin_users.py`, `backend/app/api/v1/schemas_identity_groups.py`, and all 9 operational routers (`documents.py`, `folders.py`, `folder_requests.py`, `permissions.py`, `admin_groups.py`, `group_admin.py`, `audit_logs.py`, `admin_document_lifecycle.py`, `health.py`)
- `backend/tests/conftest.py` and **all 140 existing backend tests**
- `frontend/package.json`, `frontend/package-lock.json`, `frontend/src/index.css`, `frontend/tailwind.config.ts`, `frontend/src/auth/tokenStorage.ts`, `frontend/src/pages/SuperAdminPage.tsx`, `frontend/src/components/DarkModalShell.tsx`
- **All 9 unaffected frontend test files (112 tests)** including `admin_panels_redesign.test.tsx`, `vault_workspace_shell.test.tsx`, `document_inspector_drawer.test.tsx`, `document_modals.test.tsx`, `unified_search.test.tsx`, `document_lifecycle*.test.*`, `vault_panel.test.tsx`, `persian_jalali.test.ts`

---

## Phased Execution Strategy (Preview for `/speckit-tasks`)

1. **Wave 1 — Database & Backend Security Core**:
   - Migration `0004_username_password_auth`, `UserORM` / `AuthSessionORM`, runtime config, audit/redaction extensions, `password_policy.py`, `password_hasher.py`, `rate_limiter.py`, `auth_session_repo.py`, `auth_service.py`, `deps.py` dual-token + `403 PASSWORD_CHANGE_REQUIRED`, hidden `auth.py` + guard-before-parse `admin_user_password.py`, deactivation revocation, `BootstrapService` / `set_user_password.py` CLI, unit + PostgreSQL 16 integration tests, and Wave 1 Gate (`ruff`, `mypy`, `alembic` round-trip, `140` locked + new backend tests).
2. **Wave 2 — Frontend Dark RTL Auth UI & Gate 4 Audit**:
   - Pure `authPassword.ts`, `client.ts` methods/errors, `KeyIcon`, `LoginPage.tsx` (`Q1 = A`), `PasswordLifecycleModals.tsx`, `TopHeaderBar.tsx`/`AppShell.tsx`/`App.tsx`, `SuperAdminUsersTab.tsx` (`Q2 = A`), scoped `login_page.test.tsx` alignment, new unit + integration UI suites, Wave 2 Gate (`tsc --noEmit`, Vitest full suite, offline `vite build`), and Gate 4 Static/Token/Scope audit.
3. **Wave 3 — Live Migration, Container Rebuild, Browser Verification & State Commit**:
   - Apply `0004` to live PostgreSQL, rebuild `backend` & `frontend` containers via `deploy/docker-compose.yml`, provision Super Admin password via audited CLI, verify live browser flows (`A1`–`A4`), update `PROJECT_STATE.md`, and commit Slice 8 on `002-vault-ui-redesign`.
