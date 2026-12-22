# Archive-Documents Operator Lifecycle Scripts (`scripts/ops/`)

Standardized, strict, lock-in-free, and **Version-Aware** Bash lifecycle scripts aligned 100% with the isolated `deploy/docker-compose.yml` topology and the Slice 11 Persian operational manuals under `docs/operations/`.

---

## 1. Script Inventory

| Script | Mode | Purpose | Mutates State? | Supports `--dry-run` |
| :--- | :---: | :--- | :---: | :---: |
| `scripts/ops/_lib.sh` | `0644` | Shared strict library (`set -euo pipefail`, secret-redacted out-of-repo logging, `--dry-run` engine, dynamic version/Alembic/table/OpenAPI discovery, hard safety guards) | Sourced only | N/A |
| `scripts/ops/preflight.sh` | `0755` | Validates host tools, `deploy/.env` (`0600`, `APP_ENV=production`, `DEV_JWT_ISSUER_ENABLED=false`, fail-closed `OIDC_*`, DSN-safe passwords, canonical `NGINX_HTTP_PORT=8080`), Compose syntax & resolved `nginx` `8080:8080` port-mismatch warning guard, disk headroom, internal port isolation (`5432`/`8000`), internal HTTP `:8080` firewall posture, and `10001:10001` ownership | No (read-only) | N/A |
| `scripts/ops/install.sh` | `0755` | Ordered clean installation (`preflight.sh` → build or `--offline` → `postgres` → dynamic `alembic upgrade head` → `backend`/`frontend`/`nginx` → `bootstrap_super_admin` → masked `set_user_password` → `smoke-check.sh`) | Yes | Yes |
| `scripts/ops/smoke-check.sh` | `0755` | Zero-DB-write default health, security headers, dynamic OpenAPI parity, dynamic Alembic head parity, and `10001:10001` verification, plus opt-in `--verify-auth-denial` and `--verify-immutability` | No (default) | N/A |
| `scripts/ops/backup.sh` | `0755` | Consistent quiesced snapshot (`backend` pause with `trap` auto-resume, `pg_dump --format=custom --compress=6`, GNU `tar --numeric-owner` of `blobs/` excluding `staging/`, dynamic `pg_tables` `manifest.json`, `SHA256SUMS`, `OpenSSL` `aes-256-cbc -pbkdf2 -iter 600000 -salt`, optional `--offhost` `SSH`/`rsync` + remote `SHA256SUMS`) | Brief quiesce + out-of-repo output | Yes |
| `scripts/ops/restore.sh` | `0755` | Guarded clean-target full restore (`--yes-i-understand-clean-target`, pre-mutation checksum & decryption check, `init-roles.sql` + `pg_restore`, `blobs/` + `staging/` with `10001:10001` & `0700`/`0640`, dynamic `100%` table parity, `100%` blob `SHA-256`, dual-role `SQLSTATE 42501`, `smoke-check.sh`) | Yes (guarded) | Yes |
| `scripts/ops/upgrade.sh` | `0755` | Version-aware upgrade orchestrator (pre-state capture → mandatory pre-upgrade encrypted `backup.sh` → dynamic `SCHEMA_CHANGED` detection → ordered deploy & `alembic upgrade head` → `smoke-check.sh` → out-of-repo JSON journal → fail-safe halt + deterministic Branch A / Branch B rollback guidance, plus explicit `--rollback-branch-a`) | Yes | Yes |

---

## 2. Environment Overrides & Out-of-Repo Paths

All logs, backups, temporary staging workspaces, and upgrade journals are strictly enforced **outside the Git repository** (`ops_assert_outside_repo`, `umask 077`, `0700` dirs, `0600` files):

| Variable | Default Behavior | Purpose |
| :--- | :--- | :--- |
| `ARCHIVE_LOG_DIR` | `/var/log/archive-documents-ops` (fallback: `${XDG_STATE_HOME:-$HOME/.local/state}/archive-documents-ops/logs`) | Timestamped, secret-redacted execution logs (`0600`) |
| `ARCHIVE_BACKUP_DIR` | `/var/backups/archive-documents` (fallback: `$HOME/archive-documents-backups`) | Encrypted backup bundles (`archive_bundle_<TS>.tar.gz.enc` + `SHA256SUMS`) |
| `ARCHIVE_JOURNAL_DIR` | `${ARCHIVE_LOG_DIR}/upgrades` | Persistent JSON upgrade journals recording pre/post commits, Alembic states, and rollback branch |
| `ARCHIVE_ENV_FILE` | `<repo>/deploy/.env` | Runtime environment file (`0600` enforced) |
| `ARCHIVE_COMPOSE_FILE` | `<repo>/deploy/docker-compose.yml` | Docker Compose definition |
| `ARCHIVE_COMPOSE_PROJECT` | *(Compose default)* | Optional `-p <project>` isolation for ephemeral drills |
| `ARCHIVE_BASE_URL` | `http://127.0.0.1:${NGINX_HTTP_PORT:-8080}` | Target edge HTTP endpoint for `smoke-check.sh` |
| `ARCHIVE_OPENAPI_CONTRACT` | `<repo>/specs/001-core-archival-vault/contracts/openapi.yaml` | Canonical OpenAPI specification for dynamic count parity |

---

## 3. Non-Negotiable Safety Invariants

1. **Zero Destructive Volume Actions**: `ops_forbid_destructive_compose` blocks `docker compose down -v`, `--volumes`, `volume rm/prune`, and `system prune` at runtime.
2. **Zero Audit or Version Mutation**: `ops_assert_no_forbidden_sql` blocks `TRUNCATE`, `DELETE FROM`, `DROP TABLE`, or trigger tampering against `audit_logs` and `document_versions` (`SQLSTATE 42501` remains permanently intact).
3. **Zero In-Repo Artifacts**: `ops_assert_outside_repo` rejects any backup, staging, log, or journal path resolving inside the Git working tree (including via symlinks or `..`).
4. **Zero Secret Leakage**: `deploy/.env` is read strictly in memory via Python without shell `source`; OpenSSL keys are passed strictly via `-pass file:<path>` (`0600` enforced, never visible in `ps`); all log lines pass through `ops_redact_text` (`Bearer`, `avs_`, JWTs, PostgreSQL DSN passwords, `PASSWORD=`, `scrypt$v=...`).
5. **Version-Aware Dynamic Discovery**: Zero hardcoded Alembic revision IDs, zero static PostgreSQL table lists, and zero hardcoded OpenAPI path/operation counts exist as runtime assertions anywhere in `scripts/ops/*.sh`.

---

## 4. Permanent Governance Rule: `Version-Sync & Upgrade Parity Rule`

> **Mandatory Permanent SDD Lifecycle Requirement**: Every future slice, feature, patch, or major release of **Archive-Documents** MUST treat `scripts/ops/` as a first-class operational deliverable governed by Constitution Principles IV, V, VI, and VII. No future release may pass **Gate 4 (Security & Audit Verification)** or **Gate 5 (Documentation & State Sync)** until the impact matrix below has been evaluated and satisfied.

### Trigger Matrix & Mandatory Actions for All Future Releases

| Change Introduced in a Future Slice / Release | Automatic Coverage via Version-Aware Discovery | Mandatory Gate 4 / Gate 5 Action Required Before Commit |
| :--- | :--- | :--- |
| **New Alembic migration (`0005_*`, ...)** | `alembic heads` / `alembic current` and `upgrade.sh` `SCHEMA_CHANGED` detection adapt automatically | Verify single linear head (`alembic heads` count == `1`); confirm `upgrade.sh --dry-run` detects delta; if migration alters roles, triggers, or `SECURITY DEFINER` routines, update `restore.sh` & re-run isolated restore drill. |
| **New PostgreSQL public table** | `backup.sh` and `restore.sh` auto-discover all public tables via `pg_tables` | Confirm `backup.sh` + `restore.sh` isolated drill reports `100%` parity including the new table; if the new table is immutable (`42501`), add it to `ops_verify_immutability_42501`. |
| **New or changed env variable in `deploy/.env.example` or `backend/app/config.py`** | `preflight.sh` reads required keys dynamically from `deploy/.env.example` | Add any new fail-closed validation rules to `preflight.sh`; update `docs/operations/DEPLOYMENT_RUNBOOK.md` env matrix. |
| **Change to `deploy/docker-compose.yml`, Dockerfiles, `nginx.conf`, or ports/volumes** | Compose wrapper uses live `deploy/docker-compose.yml` | Update service lists/healthchecks/port-isolation checks in `preflight.sh`, `install.sh`, `upgrade.sh`, and `smoke-check.sh`; update `docs/operations/*.md`. |
| **Change to archival storage layout, ownership (`10001:10001`), or permissions (`0700`/`0640`)** | None (must be explicitly synchronized) | Update `preflight.sh`, `smoke-check.sh`, `backup.sh`, and `restore.sh` atomically and prove via isolated restore drill. |
| **Approved change to OpenAPI contract (`openapi.yaml` or new versioned contract)** | `smoke-check.sh` dynamically parses `ARCHIVE_OPENAPI_CONTRACT` | Confirm `smoke-check.sh` live OpenAPI count parity passes; if contract path changes, update default `ARCHIVE_OPENAPI_CONTRACT` in `_lib.sh`. |
| **New or changed operator CLI under `backend/app/cli/`** | None (must be explicitly synchronized) | Update `install.sh` / `upgrade.sh` invocations and `docs/operations/DEPLOYMENT_RUNBOOK.md`. |
| **Pure application/UI change with none of the above** | Fully covered automatically | Run `bash -n scripts/ops/*.sh` and read-only `./scripts/ops/smoke-check.sh` during Gate 4 to confirm zero operational regression. |

### Exit Codes

- `0`: Operation and all required verification assertions succeeded.
- `1`: Validation, safety guard, runtime, or post-verification failure (inspect stderr and the out-of-repo log file path printed at startup).
- `2`: Invalid CLI usage or missing required arguments (run with `--help`).
