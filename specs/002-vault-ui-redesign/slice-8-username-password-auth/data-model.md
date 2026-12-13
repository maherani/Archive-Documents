# Data Model & State Architecture: Slice 8 — Secure Username & Password Authentication

**Branch**: `002-vault-ui-redesign` | **Date**: 2026-12-13 | **Spec**: [spec.md](spec.md) | **Research**: [research.md](research.md)

This document defines the additive relational schema (`0004_username_password_auth`), cryptographic credential & session state machines, allowlisted audit contract, frontend state transitions, and full requirements traceability for Slice 8 (`A1`–`A4`, **`Q1 = A`**, **`Q2 = A`**, **`Q3 = A`**).

---

## 1. Additive Relational Schema (`0004_username_password_auth`)

Revises `0003_document_lifecycle`. All existing tables (`users`, `groups`, `group_memberships`, `folders`, `folder_closure`, `folder_creation_requests`, `group_folder_permissions`, `documents`, `document_versions`, `system_tags`, `folder_system_tags`, `document_system_tags`, `audit_logs`) and both immutability triggers (`trg_audit_logs_immutable`, `trg_document_versions_immutable`) remain intact.

### 1.1 Additive Columns on `users` (Table Count 13 → 14; `users` Fields 10 → 15)

| Column | PostgreSQL Type | Nullability | Python ORM Default / DB `server_default` | Purpose & Invariant |
| :--- | :--- | :--- | :--- | :--- |
| `password_hash` | `TEXT` | `NULL` | `default=None` / none | Versioned salted `scrypt` hash (`scrypt$v=1$n=32768,r=8,p=1$<salt>$<dk>`). `NULL` for OIDC-only or not-yet-provisioned users. Never returned in any API or audit payload. |
| `must_change_password` | `BOOLEAN` | `NOT NULL` | `default=False` / `server_default=false` | When `TRUE`, local `avs_` sessions are restricted strictly to `/me`, `/auth/status`, `/auth/change-password`, and `/auth/logout`; all other routes fail with `403 PASSWORD_CHANGE_REQUIRED`. |
| `password_updated_at` | `TIMESTAMPTZ` | `NULL` | `default=None` / none | UTC timestamp of last password set, reset, or self-service change. |
| `failed_login_attempts` | `INTEGER` | `NOT NULL` | `default=0` / `server_default=0` | Consecutive failed password login counter; resets to `0` on successful login, expired lockout rollover, self-service change, or Super Admin password set/reset. |
| `locked_until` | `TIMESTAMPTZ` | `NULL` | `default=None` / none | UTC timestamp until which password login is temporarily blocked after reaching `AUTH_LOCKOUT_MAX_ATTEMPTS` (default `5` → `15` min). Automatically elapses without manual intervention when `now >= locked_until`. |

**Additive Constraints & Indexes on `users`**:
- Check constraint `ck_users_failed_login_attempts_non_negative`: `failed_login_attempts >= 0`
- Functional unique index `uq_users_username_lower`: `CREATE UNIQUE INDEX uq_users_username_lower ON users (LOWER(username))` — eliminates case-variant duplicate-username ambiguity on login while preserving existing case display in `users.username`.
- **Legacy ORM Compatibility**: Every additive column has either `nullable=True, default=None` or `default=<safe>, server_default=<safe>`, ensuring all existing `UserORM(...)` instantiations across all 140 backend tests, `BootstrapService`, and `UserGroupService` work unmodified.

### 1.2 New Table `auth_sessions` (`Q3 = A`, 9 Fields)

| Column | PostgreSQL Type | Nullability | Default / Constraint | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `UUID` | `NOT NULL` | `PRIMARY KEY` (`default=uuid4`) | Unique opaque session identifier (also carried on `ActorContext.auth_session_id`). |
| `user_id` | `UUID` | `NOT NULL` | `FK -> users(id) ON DELETE CASCADE` | Owner account. `ON DELETE CASCADE` also guarantees locked `conftest.py` `TRUNCATE TABLE ... public.users CASCADE` cleans `auth_sessions` automatically without touching `conftest.py`. |
| `token_hash` | `CHAR(64)` | `NOT NULL` | `UNIQUE` | Lowercase hex `SHA-256` digest of the issued `avs_<urlsafe-32-bytes>` bearer token. Raw token is NEVER persisted. |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL` | `server_default=now()` | UTC issuance timestamp. |
| `last_seen_at` | `TIMESTAMPTZ` | `NOT NULL` | `server_default=now()` | Last authenticated use (sliding updates throttled to ≥ 60s intervals). |
| `idle_expires_at` | `TIMESTAMPTZ` | `NOT NULL` | computed (`min(expires_at, now + idle_ttl)`) | Sliding inactivity deadline (`AUTH_SESSION_IDLE_TTL_MINUTES`, default `480` min / 8h). |
| `expires_at` | `TIMESTAMPTZ` | `NOT NULL` | computed (`now + abs_ttl` or `remember_ttl`) | Hard absolute session expiration (`24h` default; `168h` / 7d when `remember_me = true`). |
| `revoked_at` | `TIMESTAMPTZ` | `NULL` | `default=None` | Non-null once explicitly or bulk revoked; immediately fails verification on next request (`401`). |
| `revoke_reason` | `VARCHAR(64)` | `NULL` | `default=None` | Canonical revocation code: `LOGOUT`, `PASSWORD_CHANGED`, `ADMIN_PASSWORD_RESET`, `USER_DEACTIVATED`. |

**Constraints & Indexes on `auth_sessions`**:
- `ck_auth_sessions_expiry_valid`: `expires_at >= created_at AND idle_expires_at >= created_at`
- `ck_auth_sessions_revoke_consistent`: `(revoked_at IS NULL AND revoke_reason IS NULL) OR (revoked_at IS NOT NULL AND revoke_reason IS NOT NULL)`
- Unique constraint/index on `token_hash` (`uq_auth_sessions_token_hash`) — O(1) Bearer lookup.
- Partial index `idx_auth_sessions_user_active` on `(user_id, expires_at) WHERE revoked_at IS NULL` — fast bulk revocation of all active sessions for a user.
- Index `idx_auth_sessions_expires_at` on `(expires_at)` — supports expired-session maintenance.

### 1.3 Least-Privilege Grants (`0004` Migration)

- `REVOKE ALL PRIVILEGES ON TABLE public.auth_sessions FROM PUBLIC;`
- `GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.auth_sessions TO <POSTGRES_RUNTIME_USER>;` (default `archive_runtime`, validated against `^[A-Za-z_][A-Za-z0-9_]*$`).
- `users` already grants `SELECT, INSERT, UPDATE, DELETE` to `archive_runtime` from `0001`.
- `audit_logs` (`SELECT, INSERT` only + `trg_audit_logs_immutable`) and `document_versions` (`SELECT, INSERT` only + `trg_document_versions_immutable`) remain completely untouched.
- **Downgrade (`0004` → `0003`)**: Drops `auth_sessions`, `uq_users_username_lower`, `ck_users_failed_login_attempts_non_negative`, and the 5 additive `users` columns cleanly and reversibly.

---

## 2. Password Format, Normalization & Validation Rules (`A2`)

### 2.1 Self-Describing `scrypt` Storage Envelope

```text
scrypt$v=1$n=32768,r=8,p=1$<base64url_nopad(16-byte salt)>$<base64url_nopad(32-byte dk)>
```

- Work parameters: `n = 32768` ($2^{15}$), `r = 8`, `p = 1`, `dklen = 32`, `maxmem = 67_108_864` (64 MiB), memory cost `32 MiB`, observed wall time `~152 ms`.
- Salt: `secrets.token_bytes(16)` (128 bits CSPRNG entropy per password).
- Digest verification: strict envelope parse → parameter bounds check (`1024 <= n <= 1048576` power-of-2, `1 <= r <= 32`, `1 <= p <= 8`) → `hashlib.scrypt` in `asyncio.to_thread` → `hmac.compare_digest(computed, expected)`.
- Dummy verification (`verify_dummy_password`): runs `hashlib.scrypt` with `n=32768, r=8, p=1, maxmem=67_108_864, dklen=32` against fixed non-secret 16-byte dummy salt + `hmac.compare_digest` against 32-byte zero digest, unconditionally returning `False`.

### 2.2 Canonical Policy Matrix (Identical in Python & TypeScript)

| Rule | Login (`POST /auth/login`) | Set / Reset / Change Password | Rejection Outcome |
| :--- | :--- | :--- | :--- |
| Raw length `> 128` (pre-NFKC) | Reject BEFORE KDF | Reject BEFORE KDF | HTTP `422 VALIDATION_ERROR` (zero password echoed) |
| Non-blank / non-whitespace | Reject empty/blank | Reject empty or whitespace-only | HTTP `422` (`VALIDATION_ERROR` / `PASSWORD_POLICY_VIOLATION`) |
| `NFKC` normalization (no trim, no case-fold) | Applied before KDF | Applied before policy + KDF | Deterministic cross-platform Unicode handling |
| Length `12 <= len(normalized) <= 128` | Not enforced (anti-oracle) | Enforced | HTTP `422 PASSWORD_POLICY_VIOLATION` |
| No ASCII control chars (`< 0x20`, `0x7F`) | Not enforced (anti-oracle) | Enforced | HTTP `422 PASSWORD_POLICY_VIOLATION` |
| Complexity ≥ 3 of 4 classes (`A-Z`, `a-z`, `0-9`, `[^A-Za-z0-9\s]`) | Not enforced (anti-oracle) | Enforced | HTTP `422 PASSWORD_POLICY_VIOLATION` |
| Non-similarity to `username` (case-insensitive eq or `len >= 3` substring) | Not enforced (anti-oracle) | Enforced | HTTP `422 PASSWORD_POLICY_VIOLATION` |
| Distinct from `current_password` (self-service change only) | N/A | Enforced (NFKC compare + KDF verify) | HTTP `422 PASSWORD_POLICY_VIOLATION` |

---

## 3. Authentication, Lockout & Session State Machines

### 3.1 Password Login & Lockout Transitions (`POST /api/v1/auth/login`)

```text
Incoming LoginRequest (username, password, remember_me)
  │
  ├─[1. Schema validation: blank username/password OR len(password) > 128]
  │     └─▶ 422 VALIDATION_ERROR (0 KDF work, 0 password echoed)
  │
  ├─[2. Sliding-window rate limit (X-Real-IP / client.host + lower(strip(username)))]
  │     └─ exceeded ─▶ record_and_commit(AUTH_FAILURE, RATE_LIMITED, http_status=429)
  │                    └─▶ 429 TOO_MANY_REQUESTS + Retry-After (0 KDF work)
  │
  ├─[3. Non-locking lookup by LOWER(username)]
  │     ├─ user missing / inactive / password_hash IS NULL / locked_until > now
  │     │     └─▶ await verify_dummy_password(password)   # constant timing
  │     │         └─▶ record_and_commit(AUTH_FAILURE, reason ∈ {UNKNOWN_USER, INACTIVE_USER, PASSWORD_NOT_SET, ACCOUNT_LOCKED})
  │     │             └─▶ 401 UNAUTHORIZED ("Invalid username or password.")
  │     │
  │     └─ active user with password_hash & not locked
  │           └─▶ password_ok = await verify_password(password, user.password_hash)  # outside DB lock
  │               └─▶ BEGIN TX: SELECT user FOR UPDATE (re-verify active & not locked)
  │                     ├─ password_ok == False:
  │                     │     reset counter if previous locked_until <= now;
  │                     │     failed_login_attempts += 1;
  │                     │     record_in_transaction(AUTH_FAILURE, INVALID_CREDENTIALS);
  │                     │     if failed_login_attempts >= max_attempts:
  │                     │         locked_until = now + lockout_duration;
  │                     │         record_in_transaction(AUTH_ACCOUNT_LOCKED, LOCKOUT_THRESHOLD_REACHED);
  │                     │     COMMIT (503 rollback on audit error) ─▶ 401 UNAUTHORIZED
  │                     │
  │                     └─ password_ok == True:
  │                           failed_login_attempts = 0; locked_until = NULL;
  │                           token = "avs_" + secrets.token_urlsafe(32);
  │                           INSERT auth_sessions (token_hash=SHA256(token), ...);
  │                           record_in_transaction(AUTH_LOGIN_SUCCESS, OK);
  │                           COMMIT (503 rollback on audit error, 0 token issued) ─▶ 200 LoginResponse
```

### 3.2 Dual-Token Bearer Resolution (`deps.py`)

| Token Pattern | Verification Pipeline | `ActorContext` Fields | Failure Behavior |
| :--- | :--- | :--- | :--- |
| Empty / missing | None | Unauthenticated | `AUTH_FAILURE` (`MISSING_TOKEN`) → `401` |
| Starts with `avs_` | `SHA-256(token)` lookup in `auth_sessions` JOIN `users`; check `revoked_at IS NULL`, `now < expires_at`, `now < idle_expires_at`, `user.is_active`; throttled 60s `last_seen_at`/`idle_expires_at` update; live group resolution | `auth_session_id=row.id`, `must_change_password=user.must_change_password` | `AUTH_FAILURE` (`INVALID_SESSION` / `SESSION_REVOKED` / `SESSION_EXPIRED` / `INACTIVE_USER`) → `401` |
| All other tokens (OIDC/JWT) | Existing `token_verifier.verify_token(token)` → `users.external_subject` → `user.is_active` → live group resolution | `auth_session_id=None`, `must_change_password=False` | Existing `AUTH_FAILURE` (`EXPIRED_TOKEN`, `INVALID_SIGNATURE`, `UNKNOWN_SUBJECT`, `INACTIVE_USER`, etc.) → `401` |

### 3.3 `must_change_password = True` Access Matrix

| Endpoint Group | Dependency Used | Behavior when `must_change_password = True` |
| :--- | :--- | :--- |
| `GET /api/v1/me`, `GET /api/v1/auth/status`, `POST /api/v1/auth/change-password`, `POST /api/v1/auth/logout` | `get_current_actor_allow_password_change` | **Allowed** |
| All operational endpoints (`/documents*`, `/folders*`, `/folder-requests*`, `/admin/*`, `/group-admin/*`) | `get_current_actor` | **Blocked**: fail-closed `AUTHZ_DENIED` (`PASSWORD_CHANGE_REQUIRED`) → HTTP `403 PASSWORD_CHANGE_REQUIRED` |

---

## 4. Audit Events, Allowlisted `AuditSafeDetails` & Redaction (`A4`)

### 4.1 Additive `AuditActionType` Values (`backend/app/domain/models.py`)

| Action Type | Transaction Mode | Outcome | Canonical `reason_code` Values | Target |
| :--- | :--- | :--- | :--- | :--- |
| `AUTH_LOGIN_SUCCESS` | `record_in_transaction` (with session insert) | `SUCCESS` | `OK` | `USER` (`user.id`) |
| `AUTH_FAILURE` *(existing)* | `record_in_transaction` / `record_and_commit` | `DENIED` | `UNKNOWN_USER`, `INACTIVE_USER`, `PASSWORD_NOT_SET`, `ACCOUNT_LOCKED`, `INVALID_CREDENTIALS`, `RATE_LIMITED`, `INVALID_SESSION`, `SESSION_REVOKED`, `SESSION_EXPIRED`, `INVALID_CURRENT_PASSWORD`, `PASSWORD_POLICY_VIOLATION` | `USER` or `SYSTEM` |
| `AUTH_ACCOUNT_LOCKED` | `record_in_transaction` (with lockout update) | `DENIED` | `LOCKOUT_THRESHOLD_REACHED` | `USER` (`user.id`) |
| `AUTH_LOGOUT` | `record_in_transaction` / `record_and_commit` | `SUCCESS` | `OK` | `USER` (`actor.user_id`) |
| `AUTH_PASSWORD_CHANGED` | `record_in_transaction` (with hash + revoke + new session) | `SUCCESS` | `OK` | `USER` (`actor.user_id`) |
| `ADMIN_PASSWORD_RESET` | `record_in_transaction` (with hash + revoke + unlock) | `SUCCESS` | `OK`, `SUPER_ADMIN_INITIAL_PASSWORD_PROVISIONED` | `USER` (`target.id`) |
| `AUTHZ_DENIED` *(existing)* | `record_and_commit` | `DENIED` | `PASSWORD_CHANGE_REQUIRED`, `SUPER_ADMIN_REQUIRED` | `USER` |

### 4.2 Additive Allowlisted `AuditSafeDetails` Fields (`extra="forbid"` Preserved)

- `must_change_password: bool | None = None`
- `sessions_revoked_count: int | None = None`
- `failed_attempts_count: int | None = None`
- `lockout_minutes: int | None = None`
- `auth_method: str | None = None` (`"local_password"`, `"local_session"`, `"oidc_jwt"`)

**Zero sensitive fields permitted**: Passing any password, hash, salt, or token key fails `AuditSafeDetails` (`extra="forbid"`), and `logging_redaction.py` additionally scrubs `scrypt$v=...` hashes and `avs_...` opaque tokens in every string field and log record.

---

## 5. Runtime Configuration Extensions (`backend/app/config.py`)

All additive fields carry safe enterprise defaults so every existing `Settings(...)` construction and `TestFailClosedProductionGuard` passes 100% unmodified:

| Env Var | Field | Default | Bounds |
| :--- | :--- | :--- | :--- |
| `AUTH_LOCKOUT_MAX_ATTEMPTS` | `auth_lockout_max_attempts` | `5` | `1..50` |
| `AUTH_LOCKOUT_DURATION_MINUTES` | `auth_lockout_duration_minutes` | `15` | `1..1440` |
| `AUTH_SESSION_IDLE_TTL_MINUTES` | `auth_session_idle_ttl_minutes` | `480` (8h) | `5..43200` |
| `AUTH_SESSION_ABSOLUTE_TTL_HOURS` | `auth_session_absolute_ttl_hours` | `24` (1d) | `1..720` |
| `AUTH_SESSION_REMEMBER_TTL_HOURS` | `auth_session_remember_ttl_hours` | `168` (7d) | `1..2160` |
| `AUTH_RATE_LIMIT_WINDOW_SECONDS` | `auth_rate_limit_window_seconds` | `60` | `1..3600` |
| `AUTH_RATE_LIMIT_IP_MAX_REQUESTS` | `auth_rate_limit_ip_max_requests` | `20` | `1..1000` |
| `AUTH_RATE_LIMIT_USERNAME_MAX_REQUESTS` | `auth_rate_limit_username_max_requests` | `10` | `1..1000` |
| `BOOTSTRAP_SUPER_ADMIN_PASSWORD` | `bootstrap_super_admin_password` | `""` | Optional runtime-only secret; scrubbed by redactor; never hardcoded |

---

## 6. Frontend State & UI Architecture (`Q1 = A`, `Q2 = A`, `Q3 = A`)

```text
App.tsx Authentication State Machine
  │
  ├─ me === null ──▶ <LoginPage /> (Username + Masked Password + Eye Toggle + Remember-Me)
  │                    ├─ Mount with stored `avs_*` token ──▶ GET /auth/status (hydrates `me` + `mustChangePassword`)
  │                    ├─ Mount with other stored token   ──▶ GET /me (`mustChangePassword = false`)
  │                    └─ Manual submit                   ──▶ POST /auth/login
  │                                                             ├─ 200: persist token per Remember-Me -> set `me`, `mustChangePassword`
  │                                                             ├─ 401: generic Persian error (0 token stored)
  │                                                             └─ 429 / 503: Persian rate-limit / fail-closed audit alert
  │
  ├─ me !== null && mustChangePassword === true
  │     └──▶ <MandatoryPasswordChangeScreen /> (full-viewport dark RTL, hides AppShell)
  │            ├─ Submit ──▶ POST /auth/change-password -> persist fresh `access_token` in SAME storage tier -> `mustChangePassword = false`
  │            └─ Sign-Out ──▶ POST /auth/logout -> clear all storage tiers -> LoginPage
  │
  └─ me !== null && mustChangePassword === false
        └──▶ <AppShell>
               ├─ <TopHeaderBar>: secondary non-orange «تغییر رمز عبور» -> opens <SelfChangePasswordModal /> (z-50 DarkModalShell)
               ├─ Sign-Out («خروج»): calls POST /auth/logout when `token` & `client.logout` exist; clears storage -> LoginPage
               └─ <SuperAdminUsersTab> (Tab 1):
                    ├─ `+ ایجاد کاربر جدید` (`create-user-modal`): 0 password inputs, 1 `.vault-cta-orange` (100% locked!)
                    ├─ Post-create non-blocking inline notice: secondary non-orange «تنظیم رمز عبور اولیه» button -> <AdminSetPasswordModal />
                    └─ Per-row secondary non-orange «تنظیم / بازنشانی رمز» button -> <AdminSetPasswordModal /> (z-50 DarkModalShell)
```

---

## 7. Requirements Traceability Matrix

| Requirement / Criterion | Design Anchor | Verifying Test Target |
| :--- | :--- | :--- |
| `FR-001`, `SC-001` (Direct Username/Password Login) | `POST /api/v1/auth/login`, `LoginPage.tsx`, `App.tsx` | `test_slice8_username_password_auth.py`, `login_page.test.tsx`, `username_password_auth.test.tsx` |
| `FR-002`, `Q1 = A` (Sole Username/Password Form + Scoped Test Alignment) | `LoginPage.tsx` (2 inputs, 0 token toggle, 0 links), scoped update in `login_page.test.tsx` | `login_page.test.tsx` (tests 1–7, 9–11 updated; test 8 preserved), `username_password_auth.test.tsx` |
| `FR-003` (Remember-Me Storage & Server-Revoked Sign-Out) | `tokenStorage.ts`, `POST /api/v1/auth/logout`, `App.tsx` | `test_slice8_username_password_auth.py`, `login_page.test.tsx`, `username_password_auth.test.tsx` |
| `FR-004`, `SC-002` (Salted `scrypt`, Constant-Time, Zero Leakage) | `password_hasher.py`, `logging_redaction.py`, `AuditSafeDetails` | `test_slice8_password_security_domain.py`, `test_slice8_username_password_auth.py` |
| `FR-005`, `SC-003` (Anti-Enumeration Uniform `401` + Dummy `scrypt`) | `AuthService.login`, `verify_dummy_password` | `test_slice8_password_security_domain.py`, `test_slice8_username_password_auth.py` |
| `FR-006`, `SC-004` (Lockout `5 → 15m` + Sliding-Window `429` Rate Limit) | `users.failed_login_attempts`/`locked_until`, `FOR UPDATE`, `LoginRateLimiter` | `test_slice8_password_security_domain.py`, `test_slice8_username_password_auth.py` |
| `FR-007`, `SC-004` (`NFKC`, `12..128` Ceiling, Complexity, Non-Similarity) | `password_policy.py`, `authPassword.ts` | `test_slice8_password_security_domain.py`, `auth_password_utils.test.ts` |
| `FR-008`, `Q2 = A` (Super Admin Password Set/Reset + `create-user-modal` Locked) | `admin_user_password.py` (guard-before-parse), `SuperAdminUsersTab.tsx`, `AdminSetPasswordModal` | `test_slice8_username_password_auth.py`, `admin_panels_redesign.test.tsx` (unmodified), `username_password_auth.test.tsx` |
| `FR-009`, `SC-005` (`must_change_password` Enforcement & Reload Continuity) | `deps.py` (`403 PASSWORD_CHANGE_REQUIRED`), `GET /api/v1/auth/status`, `MandatoryPasswordChangeScreen` | `test_slice8_username_password_auth.py`, `username_password_auth.test.tsx` |
| `FR-010`, `SC-005` (Self-Service Change & Immediate Prior-Session Revocation) | `POST /api/v1/auth/change-password`, `SelfChangePasswordModal` | `test_slice8_username_password_auth.py`, `username_password_auth.test.tsx` |
| `FR-011`, `Q3 = A` (Opaque `avs_` `auth_sessions` + OIDC Coexistence + Deactivation Revocation) | Migration `0004`, `auth_session_repo.py`, `deps.py`, `UserGroupService.update_user` | `test_slice8_username_password_auth.py`, all 140 unmodified backend tests |
| `FR-012`, `SC-006` (Fail-Closed `503 AUDIT_UNAVAILABLE` Across All Auth Flows) | `AuditService.record_in_transaction` / `record_and_commit` | `test_slice8_username_password_auth.py`, `username_password_auth.test.tsx` |
| `FR-013`, `SC-007` (Frozen `30/37` OpenAPI & Locked `UserResponse`/`/me`/`POST /admin/users`) | `include_in_schema=False` on all 5 new routes; `admin_users.py` & `schemas_identity_groups.py` untouched | `test_us6_openapi_and_security_redlines.py`, `test_us1_users_groups_contract.py` (100% unmodified) |
| `FR-014`, `SC-007` (36 Dark Tokens, RTL, Zero CDN, Zero `320px` Overflow) | Exclusive `--vault-*` classes; `index.css` & `tailwind.config.ts` byte-identical | `username_password_auth.test.tsx`, Gate 4 static/offline build audit |
| `FR-015`, `SC-007` (Non-Regression Across 140 Backend + 113 Locked Frontend Tests) | Backward-compatible ORM/settings/client/mock guards | Full `pytest` + `vitest` regression runs |
