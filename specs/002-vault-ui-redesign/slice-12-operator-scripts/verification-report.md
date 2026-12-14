# Operator Lifecycle Scripts Verification Report — Feature 002 Slice 12 (`T001`–`T016`)

**Date (UTC)**: `2026-12-14`  
**Branch / Baseline Commit**: `002-vault-ui-redesign` / `947ca62`  
**Scripts Audited**: `scripts/ops/_lib.sh`, `preflight.sh`, `install.sh`, `smoke-check.sh`, `backup.sh`, `restore.sh`, `upgrade.sh`, and `README.md`  
**Overall Verdict**: **PASS — All Syntax, Safety Guards, Dry-Run, Live Read-Only Smoke, Isolated Zero-Data-Loss Backup/Restore (`68688bb1`), and Isolated Upgrade Branch A/B + Real Schema-Migration (`e5997834`) Tests Verified with Zero Impact on Live Stack**

---

## 1. Script Inventory, Permissions & Static Syntax Matrix (`SC-001`)

| File | Mode | `bash -n` | `--help` | `--dry-run` | Hardcoded Runtime Revision/Table/OpenAPI Constants |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `scripts/ops/_lib.sh` | `0644` | PASS | Sourced only (direct exec refused) | Provides `ops_run_mutating` | `0` |
| `scripts/ops/preflight.sh` | `0755` | PASS | PASS | Read-only by design | `0` |
| `scripts/ops/smoke-check.sh` | `0755` | PASS | PASS | Zero-DB-write by default | `0` |
| `scripts/ops/install.sh` | `0755` | PASS | PASS | PASS (standard & `--offline`) | `0` |
| `scripts/ops/backup.sh` | `0755` | PASS | PASS | PASS | `0` |
| `scripts/ops/restore.sh` | `0755` | PASS | PASS | PASS (verifies crypto & checksums) | `0` |
| `scripts/ops/upgrade.sh` | `0755` | PASS | PASS | PASS (standard, `--offline`, `--rollback-branch-a`) | `0` |
| `scripts/ops/README.md` | `0644` | N/A | N/A | N/A | Codifies permanent `Version-Sync & Upgrade Parity Rule` |

---

## 2. Phase 1 & Phase 2 Guard, Secret-Redaction & Live Read-Only Verification (`SC-002`)

### 2.1 Shared Library (`_lib.sh`) Unit & Guard Proof
- **Direct Execution Refusal**: `bash scripts/ops/_lib.sh` exits non-zero (`PASS`).
- **Out-of-Repo Logging (`0700`/`0600`) & Secret Redaction**: Verified automatic `[REDACTED]` scrubbing across `Authorization: Bearer`, `avs_*`, PostgreSQL DSN credentials, `PASSWORD=...`, and `scrypt$v=...` with `0` leaked values (`PASS`).
- **Path-Escape Guard (`ops_assert_outside_repo`)**: Rejected `$REPO_ROOT`, `$REPO_ROOT/backups`, `$REPO_ROOT/docs/../backups`, and symlink pointing into `$REPO_ROOT` (`PASS`).
- **Destructive Compose & SQL Guards**: Blocked `6/6` destructive Compose patterns (`down -v`, `down --volumes`, `down -fv`, `volume prune`, `volume rm`, `system prune`) and `5/5` destructive SQL patterns targeting `audit_logs` / `document_versions` or immutability triggers (`PASS`).
- **Dynamic Version-Aware Discovery (Verified Stdin-Safe Inside Heredoc)**: Dynamically resolved `git=947ca62`, `backend=0.1.0`, `frontend=0.1.0`, `openapi='30 37'`, `alembic_head=0004_username_password_auth`, and `alembic_current=0004_username_password_auth` (`PASS`).

### 2.2 Pre-Flight Negative Fixtures (`7/7` Rejected, Zero Secret Echo) & Live Read-Only Smoke
- `preflight.sh` passed on hardened `0600` `APP_ENV=production` fixture and rejected all `7/7` insecure fixtures (`mode_0644`, `app_env_development`, `dev_jwt_enabled`, `dsn_breaking_at_char`, `identical_db_passwords`, `bootstrap_pw_in_env`, `empty_oidc_jwks`) with **0** credential bytes echoed to stdout, stderr, or log files (`PASS`).
- `install.sh --dry-run` and `install.sh --offline --dry-run --skip-password-prompt` printed single-line `[DRY-RUN]` previews without mutating containers or DB (`PASS`).
- Default zero-DB-write `./scripts/ops/smoke-check.sh` passed against the live running stack: `4/4` services running (`postgres healthy`), `GET /` `200` + offline Nginx security headers, `GET /api/v1/health` `200 {"status":"ok"}`, dynamic OpenAPI parity (`30 paths / 37 operations`), dynamic Alembic parity (`0004_username_password_auth == head`), and `/var/lib/archive-vault/{blobs,staging}` `700 10001:10001` (`PASS`).

---

## 3. Phase 3 Isolated Ephemeral Compose Drill: Real `backup.sh` + `restore.sh` (`Drill ID: 68688bb1`, `SC-003`)

Executed strictly against isolated Compose project `archive-ops-drill-68688bb1` (ephemeral port `39585`, isolated volumes & networks; live `deploy-*` containers 100% untouched):

| Verification Item | Measured Result | Status |
| :--- | :--- | :---: |
| Negative safety guards (`6/6`) | `backup.sh` blocked in-repo `--output-dir` & `0644` key; `restore.sh` blocked missing `--yes-i-understand-clean-target` & dirty DB without `--recreate-db`; both `--dry-run` passed | **PASS** |
| Ephemeral stack install via real `scripts/ops/install.sh --offline` | `18.736 s` | **PASS** |
| Real `scripts/ops/backup.sh` (`label=isolated-drill`) | `7.845 s`, encrypted bundle `SHA-256`: `f169a91908c8e9e32f75ced8bde1cfac611f2dad0e7dfb3125ef9dc0c93c3ca0`; transient `staging/transient_drill.tmp` excluded | **PASS** |
| Real `scripts/ops/restore.sh --yes-i-understand-clean-target --recreate-db` (after wiping ephemeral `blobs/*`) | `12.611 s`; `100%` dynamic table parity (`14/14` tables via `pg_tables`); `BLOB_INTEGRITY_PASS: verified=3, missing=0, corrupt=0`; `10001:10001` & `0700`/`0640` + `staging/` restored; dual-role `SQLSTATE 42501` confirmed | **PASS** |
| Post-restore live HTTP downloads (`doc1` PDF, `doc2` PNG `v1` historical & `v2` latest) | `3/3` `200 OK` with exact byte-for-byte & `X-Content-SHA256` match | **PASS** |
| Real `scripts/ops/smoke-check.sh --verify-auth-denial --verify-immutability` | `PASS` (read-only + `401` Default Deny on `/api/v1/me`, `/api/v1/folders`, `/api/v1/folders/tree`, `/api/v1/admin/audit-logs`, external JWT + `42501` immutability) | **PASS** |
| Teardown & Live Stack Isolation | `0` ephemeral containers, `0` ephemeral volumes, temp dir removed, `4/4` live `deploy-*` containers byte-identical before & after | **PASS** |

---

## 4. Phase 4 Isolated Upgrade & Guided Rollback Verification (`Test ID: e5997834`, `SC-004`)

Executed strictly against isolated Compose project `archive-ops-upg-e5997834` (ephemeral port `46565`; live `deploy-*` containers 100% untouched):

| Scenario Tested | Observed Behavior & Journal Proof | Elapsed | Status |
| :--- | :--- | :---: | :---: |
| Missing `--key-file` in `APP_ENV=production` | Fail-closed exit `1` before touching any container | `< 1 s` | **PASS** |
| `--dry-run`, `--offline --dry-run`, `--rollback-branch-a --to-ref 947ca62 --dry-run` | Zero Docker builds, zero container/volume creation (`ops_get_repo_alembic_head` AST resolution → `0004_username_password_auth`) | `< 2 s` | **PASS** |
| **Branch A Failure Path** (`SCHEMA_CHANGED=false` + simulated post-upgrade smoke failure) | Mandatory pre-upgrade backup succeeded (`sha256: 7876bd21...`); `nginx`/`frontend`/`backend` halted immediately (`running=["postgres"]`); JSON journal recorded `outcome=FAILED`, `schema_changed=false`, `recommended_rollback_branch=BRANCH_A`; emitted exact `--rollback-branch-a --to-ref 947ca62 --offline` command | `18.128 s` | **PASS** |
| **Successful Upgrade** (`SCHEMA_CHANGED=false` + real `smoke-check.sh`) | Mandatory pre-upgrade backup succeeded (`sha256: 26cd7959...`); real `smoke-check.sh` passed; JSON journal recorded `outcome=SUCCEEDED`, `schema_changed=false` | `24.242 s` | **PASS** |
| **Branch B Real Schema Migration (`0003_document_lifecycle` → `0004_username_password_auth`) + Failure Path** (`SCHEMA_CHANGED=true`) | Mandatory pre-upgrade backup captured DB at `0003_document_lifecycle` (`sha256: 7ec0c96b...`); dynamically detected `schema_changed=true` and migrated cleanly to `0004_username_password_auth`; on smoke failure halted `nginx`/`frontend`/`backend` (`running=["postgres"]`), forbade blind `alembic downgrade`, wrote JSON journal (`outcome=FAILED`, `pre_alembic_revision=0003_document_lifecycle`, `target_alembic_head=0004_username_password_auth`, `recommended_rollback_branch=BRANCH_B`), and emitted exact `restore.sh --bundle ... --yes-i-understand-clean-target --recreate-db` command | `24.954 s` | **PASS** |
| Teardown & Live Stack Isolation | `0` ephemeral containers, `0` ephemeral volumes, temp dir removed, `4/4` live `deploy-*` containers byte-identical before & after | — | **PASS** |

---

## 5. Empirical Refinements Caught & Fixed During Live Testing

1. **Stdin Isolation in `_lib.sh`**: Added `</dev/null` on `docker compose exec -T` / `run -T` helpers so Docker Compose never consumes caller stdin inside heredocs or loops.
2. **SQL Guard Pattern (`_lib.sh`)**: Expanded `ops_assert_no_forbidden_sql` to catch both `TRUNCATE audit_logs` and `TRUNCATE TABLE [ONLY] [public.]audit_logs`.
3. **Single-Line `IFS` Log Formatting (`_lib.sh`)**: Scoped `local IFS=' '` inside `_ops_emit_log` and `ops_run_mutating` so `[DRY-RUN]` commands render on one clean line despite global `IFS=$'\n\t'`.
4. **Auth-Denial Endpoint Path (`smoke-check.sh`)**: Caught and fixed `/api/v1/audit-logs` → `/api/v1/admin/audit-logs` during the Phase 3 live drill.
5. **Zero-Build `--dry-run` Alembic Resolution (`_lib.sh` + `upgrade.sh`)**: Added pure Python AST `ops_get_repo_alembic_head()` so `upgrade.sh --dry-run` never invokes `docker compose run` (which would otherwise trigger image builds and volume creation on uninitialized projects).
