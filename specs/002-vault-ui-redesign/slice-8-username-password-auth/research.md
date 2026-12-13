# Phase 0 Research: Archival Vault UI Redesign — Slice 8: Secure Username & Password Authentication

**Branch**: `002-vault-ui-redesign` | **Date**: 2026-12-13 | **Spec**: [spec.md](spec.md)

This document resolves every architectural, cryptographic, persistence, contract, and frontend integration question for Slice 8 (`A1`–`A4`, locked decisions **`Q1 = A`**, **`Q2 = A`**, **`Q3 = A`**) grounded in direct read-only inspection of the repository at baseline commit `abbbc1f` (140 backend tests, 123 frontend tests, migration head `0003_document_lifecycle`).

---

## R-01: Memory-Hard Password Hashing (`hashlib.scrypt`) & Timing-Attack Neutralization (`A2`, Principle III)

- **Decision**: Use Python 3.12 standard-library `hashlib.scrypt` (backed by OpenSSL) with OWASP-recommended memory-hard parameters (`N = 32768`, `r = 8`, `p = 1`, `dklen = 32`, `maxmem = 67_108_864` / 64 MiB), a unique 16-byte (`128`-bit) CSPRNG salt from `secrets.token_bytes(16)` per password, versioned self-describing storage format `scrypt$v=1$n=32768,r=8,p=1$<b64url-salt>$<b64url-dk>`, constant-time digest comparison via `hmac.compare_digest`, async offloading via `asyncio.to_thread(...)`, and a dedicated dummy verification routine (`verify_dummy_password`) executing the exact same `scrypt` work factor + `hmac.compare_digest` whenever a login targets an unknown, inactive, passwordless, or locked account.
- **Rationale**:
  - **Zero new dependencies (Constitution Principle III)**: `hashlib.scrypt`, `hmac.compare_digest`, and `secrets` ship in Python 3.12's standard library (`backend/pyproject.toml` remains 100% byte-identical).
  - **Explicit `maxmem` safety**: In Python 3.12 / OpenSSL, default `maxmem=0` enforces a `32 MiB` ceiling, while `128 * N * r` for `N=32768, r=8` equals exactly `33_554_432` bytes (`32 MiB`), which triggers OpenSSL boundary errors unless `maxmem` is explicitly set above `32 MiB`. Verified directly on this host's `backend/.venv/bin/python`: `n=32768, r=8, p=1, maxmem=64 MiB, dklen=32` executes in `~152 ms` per hash with `32 MiB` memory hardness — squarely within OWASP latency (100–300 ms) and memory-hardness guidance.
  - **Event-loop safety**: Offloading `hashlib.scrypt` to `asyncio.to_thread` keeps FastAPI/uvicorn responsive under concurrent logins.
  - **Zero hardcoded password literals (Ruff `S105`)**: `verify_dummy_password(candidate)` hashes the NFKC-normalized candidate against a fixed non-secret 16-byte dummy salt (`b"archive-vault-dm"`) and compares against a 32-byte zero digest with `hmac.compare_digest`, always returning `False`. Zero startup cost, zero hardcoded credentials, and indistinguishable timing vs real user verification.
  - **Algorithm agility**: The self-describing `scrypt$v=1$n=...,r=...,p=...$...$...` envelope allows future parameter increases (`N = 65536`) without invalidating existing hashes.
- **Alternatives considered**:
  - Adding `argon2-cffi`: Rejected under Constitution Principle III because `hashlib.scrypt` already delivers OWASP-approved memory-hard protection with **0** new third-party packages and zero C-wheel supply-chain additions.
  - `PBKDF2-HMAC-SHA256`: Rejected because it is not memory-hard and violates `A2` (`Memory-Hard KDF`).

---

## R-02: Password Normalization (`NFKC`), Policy Rules & Pre-KDF Algorithmic DoS Ceiling (`A2`, `FR-007`)

- **Decision**: Implement one canonical pure password policy module (`backend/app/domain/password_policy.py`) mirrored verbatim in the frontend (`frontend/src/utils/authPassword.ts`):
  1. **Raw Pre-NFKC DoS Ceiling**: Reject immediately if `len(raw_password) > 128` before running `NFKC` or `scrypt` (protects both `login` and password-setting routes from oversized CPU/memory DoS payloads).
  2. **Unicode `NFKC` Normalization**: Normalize via `unicodedata.normalize("NFKC", raw_password)` (frontend: `rawPassword.normalize("NFKC")`) without silently trimming leading/trailing spaces and without case-folding, preserving passphrases containing spaces while canonicalizing Unicode representation identically across hashing and verification.
  3. **Post-NFKC Length Bounds**: Require `12 <= len(normalized) <= 128` for all password creation/reset/change operations.
  4. **Control-Character & Whitespace-Only Guard**: Reject passwords that are whitespace-only (`normalized.strip() == ""`) or contain ASCII control characters (`ord(ch) < 0x20` or `ord(ch) == 0x7F`, preventing NUL/newline injection).
  5. **Complexity (3-of-4 Classes)**: Require characters from at least **3 of 4** classes: uppercase Latin (`[A-Z]`), lowercase Latin (`[a-z]`), digits (`[0-9]`), and non-alphanumeric printable symbols (`[^A-Za-z0-9\s]`).
  6. **Username Non-Similarity**: Let `u = unicodedata.normalize("NFKC", username).strip().casefold()`. Reject if `normalized.casefold() == u` or (`len(u) >= 3` and `u in normalized.casefold()`).
  7. **Rotation Distinctness**: During self-service password change, reject if `normalized_new == normalized_current` or if `verify_password(new_password, user.password_hash)` returns `True`.
  8. **Login Input Validation**: On `POST /api/v1/auth/login`, enforce ONLY non-blank `username`, non-empty `password`, and `len(password) <= 128` (never reject a login on minimum length or complexity policy, avoiding policy-oracle probing and preserving login compatibility if policy tightens later).
- **Rationale**: Combines NIST SP 800-63B / OWASP `NFKC` consistency, passphrase friendliness (spaces preserved), algorithmic DoS protection before KDF execution, and identical Python/TypeScript validation feedback.
- **Alternatives considered**:
  - Trimming passwords automatically: Rejected because it violates `spec.md` Edge Case "Leading/Trailing Spaces in Passwords".
  - Enforcing minimum length (`>= 12`) on `POST /api/v1/auth/login`: Rejected because rejecting short login passwords with `422` would leak policy boundaries rather than returning uniform `401`.

---

## R-03: Brute-Force Lockout, Concurrency Safety & Dual-Window Rate Limiting (`A2`, `FR-006`)

- **Decision**:
  1. **Concurrency-Safe Lockout Flow (KDF Outside DB Lock, State Mutation Under `FOR UPDATE`)**:
     - Step 1: Check in-process dual sliding-window rate limiter (`client_ip` and canonical `lower(strip(username))`) **before** any DB query or KDF work. If exceeded → fail-closed `audit_service.record_and_commit(AUTH_FAILURE, reason_code="RATE_LIMITED", safe_details=AuditSafeDetails(http_status=429))` → HTTP `429 TOO_MANY_REQUESTS` with `Retry-After` header.
     - Step 2: Non-locking read of candidate `UserORM` by `func.lower(UserORM.username) == canonical_username`.
     - Step 3: Execute `scrypt` verification **outside** any row lock (`verify_dummy_password` when user is missing, inactive, passwordless, or already locked; real `verify_password` otherwise) so DB locks are never held for ~150 ms.
     - Step 4: For existing active password-configured accounts not locked at read time, open the mutation transaction and acquire `SELECT ... FOR UPDATE` on `users WHERE id = user.id`, re-checking `is_active` and `locked_until > now` under the lock:
       - If failed: reset stale counter if `locked_until` already elapsed, increment `failed_login_attempts += 1`; if `failed_login_attempts >= auth_lockout_max_attempts` (default `5`), set `locked_until = now + timedelta(minutes=auth_lockout_duration_minutes)` (default `15`) and record both `AUTH_FAILURE` (`INVALID_CREDENTIALS`) and `AUTH_ACCOUNT_LOCKED` (`LOCKOUT_THRESHOLD_REACHED`) in the same transaction; else record `AUTH_FAILURE` (`INVALID_CREDENTIALS`). Commit (fail-closed `503 AUDIT_UNAVAILABLE` rolls back counter/lockout!) and return uniform `401 UNAUTHORIZED`.
       - If succeeded: reset `failed_login_attempts = 0`, `locked_until = None`, create `auth_sessions` row, record `AUTH_LOGIN_SUCCESS` in the same transaction, commit, and return `200 OK`.
  2. **In-Process Bounded Sliding-Window Rate Limiter (`backend/app/infrastructure/auth/rate_limiter.py`)**:
     - Instantiated per FastAPI `create_app()` on `app.state.login_rate_limiter` (guaranteeing complete test isolation across `api_client` fixtures).
     - Tracks `collections.deque[float]` (`time.monotonic()`) per `client_ip` (default `20` req / `60s`) and per `canonical_username` (default `10` req / `60s`), protected by an `asyncio.Lock` (or `threading.Lock`) with lazy window pruning and a hard cap of `10_000` tracked keys (evicting oldest entries) to prevent memory-exhaustion DoS.
     - **Client IP Extraction (Anti-Spoofing)**: Read `X-Real-IP` (overwritten unconditionally by `deploy/nginx/nginx.conf` via `proxy_set_header X-Real-IP $remote_addr;`) with fallback to `request.client.host or "unknown"`. Never trust client-spoofable leftmost `X-Forwarded-For` hops.
- **Rationale**: Zero external cache/service dependencies (Constitution Principles I & III), zero DB connection starvation during KDF computation, deterministic lockout serialization under concurrent bursts, and full test isolation.
- **Alternatives considered**:
  - External in-memory cache service: Rejected under Principles I & III (unnecessary runtime dependency; `deploy/` stays untouched).
  - Holding `SELECT ... FOR UPDATE` across the 150 ms `scrypt` call: Rejected because parallel login bursts on one username would hold DB locks across CPU-bound work.

---

## R-04: Migration `0004_username_password_auth`, Backward-Compatible `UserORM` & `auth_sessions` (`Q3 = A`)

- **Decision**: Create one additive, reversible Alembic migration `backend/alembic/versions/0004_username_password_auth.py` (`down_revision = "0003_document_lifecycle"`) synchronized in `backend/app/infrastructure/db/orm_models.py`:
  1. **Additive Columns on `users`** (every column either nullable with `default=None` or carrying BOTH Python `default=` and PostgreSQL `server_default=` so every legacy `UserORM(...)` constructor across all 140 locked tests, `BootstrapService`, and `UserGroupService` keeps working with zero edits):
     - `password_hash`: `TEXT`, `NULL`, `default=None`
     - `must_change_password`: `BOOLEAN`, `NOT NULL`, `default=False`, `server_default=text("false")`
     - `password_updated_at`: `TIMESTAMPTZ`, `NULL`, `default=None`
     - `failed_login_attempts`: `INTEGER`, `NOT NULL`, `default=0`, `server_default=text("0")`
     - `locked_until`: `TIMESTAMPTZ`, `NULL`, `default=None`
     - Check constraint `ck_users_failed_login_attempts_non_negative` (`failed_login_attempts >= 0`)
     - Functional unique index `uq_users_username_lower` on `LOWER(username)` (prevents case-variant username ambiguity on login; verified across all existing tests that zero case-colliding usernames exist).
  2. **New Table `auth_sessions`**:
     - Columns: `id` (`UUID` PK), `user_id` (`UUID` FK → `users.id` `ON DELETE CASCADE`), `token_hash` (`CHAR(64)` `UNIQUE` `NOT NULL`), `created_at` (`TIMESTAMPTZ` `NOT NULL`), `last_seen_at` (`TIMESTAMPTZ` `NOT NULL`), `idle_expires_at` (`TIMESTAMPTZ` `NOT NULL`), `expires_at` (`TIMESTAMPTZ` `NOT NULL`), `revoked_at` (`TIMESTAMPTZ` `NULL`), `revoke_reason` (`VARCHAR(64)` `NULL`).
     - Constraints: `ck_auth_sessions_expiry_valid` (`expires_at >= created_at AND idle_expires_at >= created_at`), `ck_auth_sessions_revoke_consistent` (`(revoked_at IS NULL AND revoke_reason IS NULL) OR (revoked_at IS NOT NULL AND revoke_reason IS NOT NULL)`).
     - Indexes: unique on `token_hash`, partial `idx_auth_sessions_user_active` on `(user_id, expires_at) WHERE revoked_at IS NULL`, and `idx_auth_sessions_expires_at` on `(expires_at)`.
  3. **Runtime DB Privileges & Zero Test-Fixture Edits**:
     - `REVOKE ALL PRIVILEGES ON TABLE public.auth_sessions FROM PUBLIC;`
     - `GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.auth_sessions TO <POSTGRES_RUNTIME_USER>;` (using the exact validated `_runtime_role_name()` pattern from `0001` and `0003`).
     - Because `auth_sessions.user_id` uses `ON DELETE CASCADE`, the existing locked `clean_db` fixture in `backend/tests/conftest.py` (`TRUNCATE TABLE ... public.users CASCADE`) automatically clears `auth_sessions` with **zero edits to `conftest.py`**.
     - `audit_logs` and `document_versions` immutability triggers and grants remain 100% untouched.
- **Rationale**: Preserves least-privilege DB role separation, guarantees zero regression across all 140 existing backend tests, and makes `auth_sessions` instantly queryable and revocable.
- **Alternatives considered**:
  - Locally signed JWTs: Rejected in `Q3 = A` (requires local signing-key lifecycle, conflicts with `TestFailClosedProductionGuard`, and cannot guarantee immediate revocation without server-side state anyway).

---

## R-05: Dual-Token Coexistence (`avs_` vs OIDC/JWT) & Automatic `403 PASSWORD_CHANGE_REQUIRED` Guard (`Q3 = A`, `FR-009`, `FR-011`)

- **Decision**:
  1. **Unambiguous Token Format Discrimination**:
     - Every local opaque session token uses the fixed versioned prefix **`avs_`** followed by `secrets.token_urlsafe(32)` (`256` bits CSPRNG entropy, 47 ASCII chars, zero dots `.`). Only its 64-char hex `SHA-256` digest is persisted in `auth_sessions.token_hash`.
     - In `authenticate_and_resolve_actor(...)` (`backend/app/api/deps.py`):
       - If `token.startswith("avs_")`: resolve via `auth_sessions` lookup by `SHA-256(token)` joined to `users`; reject with `401` + `AUTH_FAILURE` (`INVALID_SESSION`, `SESSION_REVOKED`, `SESSION_EXPIRED`, `INACTIVE_USER`) if missing, revoked, idle/absolute expired, or user inactive; throttle `last_seen_at` / `idle_expires_at` sliding updates to at most once every `60` seconds; resolve live group memberships identically to OIDC; return `ActorContext(..., auth_session_id=session_row.id, must_change_password=user.must_change_password)`.
       - Otherwise: execute the **exact** existing `token_verifier.verify_token(token)` OIDC/JWT pipeline unchanged (`auth_session_id=None`, `must_change_password=False`), keeping `TestFailClosedProductionGuard`, `DevLocalJwtIssuer`, `OidcJwtTokenVerifier`, and all 140 backend tests 100% untouched.
  2. **Centralized Default-Deny `403 PASSWORD_CHANGE_REQUIRED` Guard (Zero Edits to Existing Operational Routers)**:
     - Add two backward-compatible defaulted fields to `ActorContext`: `auth_session_id: UUID | None = None` and `must_change_password: bool = False`.
     - Split HTTP dependency in `deps.py` into:
       - `get_current_actor_allow_password_change(request)`: resolves `ActorContext` without blocking `must_change_password=True`. Used **strictly** by `GET /api/v1/me` (in `identity.py`), `GET /api/v1/auth/status`, `POST /api/v1/auth/change-password`, and `POST /api/v1/auth/logout`.
       - `get_current_actor(request)`: wraps `get_current_actor_allow_password_change(request)`; if `actor.must_change_password` is `True`, commits fail-closed `AUTHZ_DENIED` (`reason_code="PASSWORD_CHANGE_REQUIRED"`, `http_status=403`) and raises `PasswordChangeRequiredError` → HTTP `403` with `code="PASSWORD_CHANGE_REQUIRED"`.
     - Result: **Every** existing operational router (`documents.py`, `folders.py`, `permissions.py`, `folder_requests.py`, `admin_users.py`, `admin_groups.py`, `group_admin.py`, `audit_logs.py`, `admin_document_lifecycle.py`) automatically enforces `403 PASSWORD_CHANGE_REQUIRED` with **zero file edits**!
  3. **Account Deactivation Session Revocation**:
     - In `UserGroupService.update_user`, when `is_active is False`, atomically mark all open `auth_sessions` for `user.id` with `revoked_at = now, revoke_reason = "USER_DEACTIVATED"` in the same transaction so pre-deactivation tokens remain permanently revoked even if the account is later reactivated.
- **Rationale**: Zero changes to 9 operational routers, zero local JWT signing secrets, full OIDC/JWT coexistence in every environment (`development`, `test`, `staging`, `production`), and airtight enforcement of `FR-009` and `FR-011`.
- **Alternatives considered**:
  - Attempting JWT decode first and falling back to DB session lookup: Rejected because prefix discrimination (`avs_`) avoids unnecessary JWT parsing overhead and eliminates ambiguous failure reason codes.
  - Adding `must_change_password` to `GET /api/v1/me` or `UserResponse`: Rejected because `test_us1_users_groups_contract.py:85` and `:116–125` strictly lock `GET /api/v1/me` to 3 top-level keys and `UserResponse` to exact 8 keys. Providing hidden `GET /api/v1/auth/status` preserves 100% contract parity while giving reload hydration full `must_change_password` visibility.

---

## R-06: Hidden Routes (`include_in_schema=False`), Guard-Before-Parse & Audit / Redaction Parity (`A3`, `A4`)

- **Decision**:
  1. Mount **5** hidden endpoints (`include_in_schema=False`) across two focused routers registered in `backend/app/api/v1/router.py`, preserving the frozen `specs/001-core-archival-vault/contracts/openapi.yaml` and the locked **30 paths / 37 operations** FastAPI schema:
     - `backend/app/api/v1/auth.py` (`prefix="/auth"`, `include_in_schema=False`):
       - `POST /api/v1/auth/login` (public)
       - `GET /api/v1/auth/status` (authenticated, allowed during `must_change_password`)
       - `POST /api/v1/auth/logout` (authenticated, allowed during `must_change_password`)
       - `POST /api/v1/auth/change-password` (authenticated, allowed during `must_change_password`)
     - `backend/app/api/v1/admin_user_password.py` (`prefix="/admin/users"`, `include_in_schema=False`):
       - `POST /api/v1/admin/users/{user_id}/password` (Super-Admin-only, using Slice 7's exact **guard-before-parse** dependency pattern with zero typed path/body params in the route signature so non-Super-Admins ALWAYS receive `403 FORBIDDEN` + fail-closed `AUTHZ_DENIED` before JSON parsing, UUID validation, or user lookup).
  2. **Error Codes**:
     - `POST /api/v1/auth/login`: Uniform `401 UNAUTHORIZED` across all 5 failure modes (`UNKNOWN_USER`, `INACTIVE_USER`, `PASSWORD_NOT_SET`, `ACCOUNT_LOCKED`, `INVALID_CREDENTIALS`), `422 VALIDATION_ERROR` on empty/oversized `> 128` payload, `429 TOO_MANY_REQUESTS` (+ `Retry-After`) on rate limit, `503 AUDIT_UNAVAILABLE` on audit failure.
     - `POST /api/v1/auth/change-password`: `422 INVALID_CURRENT_PASSWORD` when authenticated caller's `current_password` is wrong (keeping `401` strictly for invalid/expired bearer session tokens so UI modals never misinterpret a typo in current password as session expiration!), `422 PASSWORD_POLICY_VIOLATION` when `new_password` fails policy or matches current password, `503 AUDIT_UNAVAILABLE` on audit failure.
     - `POST /api/v1/admin/users/{user_id}/password`: `401 UNAUTHORIZED`, `403 FORBIDDEN` (before parse), `404 NOT_FOUND`, `422 VALIDATION_ERROR` / `422 PASSWORD_POLICY_VIOLATION`, `503 AUDIT_UNAVAILABLE`.
  3. **Audit & Redaction**:
     - Add 5 enum values to `AuditActionType`: `AUTH_LOGIN_SUCCESS`, `AUTH_LOGOUT`, `AUTH_ACCOUNT_LOCKED`, `AUTH_PASSWORD_CHANGED`, `ADMIN_PASSWORD_RESET`.
     - Add 5 non-sensitive allowlisted fields to `AuditSafeDetails` (`extra="forbid"`): `must_change_password`, `sessions_revoked_count`, `failed_attempts_count`, `lockout_minutes`, `auth_method`.
     - Add `_SCRYPT_HASH_RE` (`scrypt$v=...`) and `_OPAQUE_SESSION_RE` (`\bavs_[A-Za-z0-9_-]{16,}\b`) patterns to `backend/app/infrastructure/logging_redaction.py`.
- **Rationale**: Matches Slice 7's proven hidden-router & guard-before-parse architecture, guarantees `test_us6_openapi_and_security_redlines.py` and `test_us1_users_groups_contract.py` pass 100% unmodified, and eliminates any password/hash/token leakage.
- **Alternatives considered**:
  - Putting `POST /{user_id}/password` inside `admin_users.py`: Viable, but placing it in a dedicated `admin_user_password.py` router keeps `admin_users.py` 100% locked/untouched and isolates the guard-before-parse dependency cleanly.

---

## R-07: Initial Super Admin Password Provisioning Without Hardcoded Secrets (Principle IV)

- **Decision**:
  1. Add optional runtime-only `bootstrap_super_admin_password: str = Field(default="", alias="BOOTSTRAP_SUPER_ADMIN_PASSWORD")` to `Settings` (`config.py`), immediately registered with `install_redaction_filter(extra_secrets=...)` in `main.py` and `cli/bootstrap_super_admin.py` whenever non-empty.
  2. Extend `BootstrapService.ensure_initial_super_admin(...)` backward-compatibly with `initial_password: str | None = None`:
     - When `None` or empty: behavior is 100% identical to `abbbc1f` (all existing bootstrap tests pass untouched).
     - When supplied: validates against `validate_password_policy`; if creating Super Admin, sets `password_hash`, `must_change_password=True`, `password_updated_at=now`; if Super Admin already exists with `password_hash IS NULL`, idempotently sets the initial password (`must_change_password=True`) with an atomic `ADMIN_PASSWORD_RESET` (`SUPER_ADMIN_INITIAL_PASSWORD_PROVISIONED`) audit entry, never overwriting an existing password.
  3. Add audited operator CLI `backend/app/cli/set_user_password.py` (`python -m app.cli.set_user_password --username <name>` reading password interactively via `getpass.getpass` or from `TARGET_USER_PASSWORD` runtime env var, never via CLI flags exposed in process lists) so existing migrated databases (`0003` → `0004`) can provision the initial Super Admin password cleanly and audibly.
- **Rationale**: Satisfies Constitution Principle IV (zero hardcoded credentials anywhere in code, Dockerfiles, or tracked `.env.example`) while enabling smooth migration of live deployments.
- **Alternatives considered**:
  - Seeding a default password in migration `0004`: Strictly forbidden by Constitution Principle IV.

---

## R-08: Frontend `LoginPage` (`Q1 = A`), `TopHeaderBar`, `App.tsx`, `SuperAdminUsersTab` (`Q2 = A`) & Exact Test Preservation

- **Decision**:
  1. **`LoginPage.tsx` (`Q1 = A`)**: Render the dark RTL Username (`id="login-username"`) & Password (`id="login-password"` with left-side RTL eye toggle `aria-label="نمایش رمز عبور"` / `"مخفی کردن رمز عبور"`) form exclusively inside the preserved Slice 1 dark card, aura, 3D `BrandLogoSlot`, Remember-Me checkbox, glowing orange submit CTA («ورود به سامانه»), zero `<a>` links, zero recovery/registration prompts, and zero token-paste input/toggle.
  2. **Locked `401` Copy Compatibility Across 3 Unaffected Tests**:
     - `document_inspector_drawer.test.tsx:1113`, `unified_search.test.tsx:899`, and `vault_workspace_shell.test.tsx:302` assert `احراز هویت نامعتبر یا منقضی است` on `401`.
     - Therefore `ApiClientError.persianMessage` for HTTP `401` returns `"احراز هویت نامعتبر یا منقضی است. لطفاً مجدداً وارد شوید."` (preserving the exact expected substring while removing the outdated token-paste wording).
     - On `POST /api/v1/auth/login` `401`, `App.tsx` surfaces the uniform non-enumerating Persian failure message `"نام کاربری یا رمز عبور نادرست است."` so all 5 login failure modes appear identical to the user.
  3. **Startup Hydration & Logout Backward Compatibility With Existing Vitest Mocks**:
     - On mount with a stored token: if `token.startsWith("avs_") && typeof verifyClient.getAuthStatus === "function"`, hydrate via `getAuthStatus()` (capturing `must_change_password` on browser reload!); otherwise hydrate via `getMe()` (preserving all existing mock clients that stub only `getMe`).
     - On Sign-Out (`handleSignOut`): if `typeof client.logout === "function" && tokenRef.current`, invoke `await client.logout()` (surfacing `503 AUDIT_UNAVAILABLE` if audit write fails; clearing storage & returning to `LoginPage` on `204`, `401`, or network failure). If `client.logout` is absent or `tokenRef.current` is empty (as in `initialMe` tests like preserved `login_page.test.tsx` test 8 and `vault_workspace_shell.test.tsx:259`), clear all storage tiers synchronously and return to `LoginPage`.
  4. **Mandatory Rotation & Voluntary Password Change (`PasswordLifecycleModals.tsx`)**:
     - When `me !== null && mustChangePassword === true`: render full-viewport dark RTL `MandatoryPasswordChangeScreen` (completely hiding `AppShell` and operational views) with `current_password`, `new_password`, `confirm_new_password`, live Persian policy checklist, sole orange submit CTA, and secondary «خروج».
     - In `TopHeaderBar.tsx` (threaded via optional `onOpenChangePassword` prop on `AppShell.tsx`): render a compact secondary non-orange button (`aria-label="تغییر رمز عبور"`, zero `.vault-cta-orange`) opening `SelfChangePasswordModal` (`DarkModalShell`, `z-50`). Upon success, persist the freshly returned `access_token` in the user's existing storage tier (`sessionStorage` vs `localStorage` vs RAM) so Remember-Me preference is preserved across rotation.
  5. **Super Admin Password Provisioning & Non-Blocking Step-2 Prompt (`SuperAdminUsersTab.tsx`, `Q2 = A`)**:
     - Keep `create-user-modal` 100% unchanged (`0` `input[type="password"]`, `1` `.vault-cta-orange`), preserving `admin_panels_redesign.test.tsx:922, 942–943` unmodified.
     - Add a secondary non-orange per-row button **«تنظیم / بازنشانی رمز»** (`aria-label={`تنظیم / بازنشانی رمز عبور ${user.display_name}`}`, zero `.vault-cta-orange`, distinct from exact name `"ویرایش"` asserted at line `962`) opening `AdminSetPasswordModal` (`DarkModalShell`, `z-50`).
     - Immediately after `createUser` succeeds, render the optional step-2 prompt **inside the non-blocking inline success notice banner** («تنظیم رمز عبور اولیه» secondary non-orange button) instead of auto-opening a blocking dialog — giving Super Admins one-click initial password setup while leaving the user table and `ویرایش` buttons immediately clickable for `admin_panels_redesign.test.tsx:948–975`!
  6. **Exact Scoped Update in `frontend/src/__tests__/login_page.test.tsx` (`Q1 = A`)**:
     - Preserve test 8 (`lines 287–312`) and all `112` tests across the other `9` frontend test files **100% unmodified** (`113/123` locked tests completely untouched).
     - Update strictly the `10` superseded Slice 1 token-input tests in `login_page.test.tsx` (`lines 42–56`, `83–285`, `314–443`) to test the Username & Password `LoginPage` (`login` + `getAuthStatus`/`getMe`, 2 inputs, password eye toggle, empty/whitespace validation, loading lock, `401`/network error non-leakage, Remember-Me persistence, RAM fallback, `BrandLogoSlot` & overflow classes).
- **Rationale**: Achieves 100% UX quality for `Q1 = A` and `Q2 = A`, 0 changes to `index.css` / `tailwind.config.ts` / `package.json`, and 100% unmodified execution across all 140 backend tests and all 113 non-superseded frontend tests.
- **Alternatives considered**:
  - Auto-opening a modal immediately after `createUser` submits: Rejected because it would block `admin_panels_redesign.test.tsx:962–963` (`findAllByRole("button", { name: "ویرایش" })` immediately after clicking `ثبت کاربر جدید`). The non-blocking inline step-2 action button achieves identical one-click UX without colliding with any locked test.
