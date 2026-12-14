# Technical Research & Architectural Decisions: Slice 12 — Operator Automation & Version-Aware Lifecycle Scripts

**Branch**: `002-vault-ui-redesign` | **Baseline**: `947ca62` | **Date**: 2026-12-14 | **Spec**: [spec.md](spec.md)

This Phase 0 research log documents every architectural, security, dynamic-introspection, isolation, error-handling, and SDD version-synchronization decision for Slice 12 based strictly on read-only inspection of the repository at commit `947ca62`.

---

## R-01: Strictly Standard Shell Architecture (`GNU Bash` + Built-In Host/Container Primitives)

- **Observed Host & Stack Fact (`947ca62`)**:
  - Host runtime has `GNU Bash 5.3.9`, `Docker Engine` + `Docker Compose v2`, `OpenSSL 3.5.5`, `Python 3`, `GNU tar 1.35`, `curl`, `rsync`, `sha256sum`, `stat`, `find`, and `git`—with zero external configuration-management or scripting tools required (and `shellcheck` is not installed on the host, so `bash -n` plus automated negative/functional test scripts provide deterministic verification).
  - `postgres:16-alpine` ships BusyBox `tar` (without GNU `--numeric-owner`), whereas the built `backend` image (`python:3.12-slim`) ships `GNU tar 1.35`, `alembic`, `find`, `stat`, and `python3`—and is guaranteed to exist on air-gapped hosts loaded via `docker load`.
- **Decision**:
  - Author all scripts in strict `#!/usr/bin/env bash` sourcing `scripts/ops/_lib.sh` (`set -euo pipefail`, `IFS=$'\n\t'`, `umask 077`).
  - Use `python3` (host or `backend` container) for JSON parsing/generation (`manifest.json`, upgrade journal, OpenAPI count parsing) so scripts have zero dependency on optional third-party CLI utilities.
  - Perform all `vault_blob_storage` archival and restore operations strictly through the `backend` Compose service (`tar --numeric-owner`, `chown -R 10001:10001`, `chmod 0700`/`0640`) for 100% air-gapped compatibility.
- **Alternatives Considered**:
  - Writing a Python CLI package inside `backend/` — rejected because Slice 12 enforces zero edits to `backend/` and operators must be able to run `preflight.sh` / `install.sh` directly on a fresh Linux host without activating a backend virtualenv.
  - Adopting external automation or orchestration tools — rejected under Constitution Principles I & III.

---

## R-02: Zero-Hardcoding Version-Aware Introspection Engine (`_lib.sh`)

- **Observed Fact**:
  - Hardcoding `0004_username_password_auth`, a static 14-table SQL union, or literal `30` / `37` OpenAPI counts inside operational scripts causes silent drift or false failures the moment Slice 13+ or Feature `003`/`004` adds a migration, a new table, or an approved API contract change.
- **Decision**:
  - Implement five dynamic introspection helpers inside `scripts/ops/_lib.sh`:
    1. `ops_get_git_commit()` / `ops_get_git_ref()`: reads `git -C "$REPO_ROOT" rev-parse --short HEAD` and `describe --tags --always` (falling back gracefully to `unknown` if deployed from a source tarball without `.git`).
    2. `ops_get_app_versions()`: dynamically reads `version` from `backend/pyproject.toml` and `frontend/package.json` via `python3`.
    3. `ops_get_target_alembic_head()` & `ops_get_live_alembic_current()`: runs `alembic heads` inside `backend` (failing closed if `heads` returns `0` or `>1` branches!) and compares against `alembic current` (stripped cleanly of `(head)` suffix and `\r`).
    4. `ops_get_public_table_counts_json()`: queries PostgreSQL's `pg_tables WHERE schemaname = 'public' AND tablename <> 'alembic_version' ORDER BY tablename` via a safe dynamic `PL/pgSQL` `DO`/query block (or `psql` + `format('SELECT count(*) FROM %I.%I', schemaname, tablename)`) returning exact JSON counts for EVERY current and future public application table automatically!
    5. `ops_get_expected_openapi_counts()`: parses `specs/001-core-archival-vault/contracts/openapi.yaml` (or `ARCHIVE_OPENAPI_CONTRACT` override if a future major contract version is introduced) via `python3` to compute expected `(paths, operations)` dynamically and verify exact parity against live `http://127.0.0.1:8000/openapi.json` inside `backend`.
- **Alternatives Considered**:
  - Storing hardcoded version constants in a separate `scripts/ops/version.env` file — rejected as error-prone duplication when authoritative metadata already lives in Git, `pyproject.toml`, `package.json`, `alembic`, `pg_tables`, and `openapi.yaml`.

---

## R-03: Out-of-Repo Logging, Secret Redaction & Non-Root Host Ergonomics

- **Observed Fact**:
  - Slice 11 Phase 1 established strict Git backup/log hygiene (`.gitignore` blocks `*.sql`, `*.dump`, `*.tar.gz.enc`, `backups/`, `*.log`), and operators may run scripts either as `root` or as a non-root deploy user in the `docker` group.
- **Decision**:
  - Default host directories in `_lib.sh` (all overridable via env vars):
    - `ARCHIVE_LOG_DIR`: defaults to `/var/log/archive-documents-ops` if writable (or creatable), otherwise `${XDG_STATE_HOME:-$HOME/.local/state}/archive-documents-ops/logs`.
    - `ARCHIVE_BACKUP_DIR`: defaults to `/var/backups/archive-documents` if writable, otherwise `$HOME/archive-documents-backups`.
    - `ARCHIVE_JOURNAL_DIR`: defaults to `${ARCHIVE_LOG_DIR}/upgrades`.
  - Enforce `ops_assert_outside_repo "<path>"` using canonical realpath (`python3 -c 'os.path.realpath(...)'`) on every log, staging, backup, restore-work, and journal directory—immediately aborting if ANY path resolves inside `$REPO_ROOT`.
  - Enforce `umask 077` (`0700` dirs, `0600` log/journal/bundle files) and pass every log line through an inline secret-redaction filter scrubbing `Bearer ...`, `avs_...`, `postgresql(+asyncpg)://user:pass@`, `PASSWORD=...`, and `PASS=...` before writing to disk.
  - Never enable `set -x` on credential-bearing blocks and always pass OpenSSL passphrases strictly via `-pass file:<key_file>` (`0600` checked by `_lib.sh`).

---

## R-04: Non-Bypassable Safety Guards & `--dry-run` Semantics

- **Decision**:
  - Every mutating script (`install.sh`, `backup.sh`, `restore.sh`, `upgrade.sh`) MUST accept `--dry-run`:
    - In `--dry-run` mode, read-only introspection (`git`, `alembic heads`, `preflight.sh` checks, `stat`, checksum validation) executes normally while every mutating command goes through `ops_run_mutating(...)`, which logs `[DRY-RUN] <command>` and returns `0` without changing containers, volumes, databases, or files.
  - Explicit destructive guards:
    - Hard static & runtime prohibition against `docker compose down -v`, `docker volume rm` (on live volumes), `docker volume prune`, or `TRUNCATE`/`DELETE` on `audit_logs`/`document_versions`.
    - `restore.sh` requires `--yes-i-understand-clean-target`, validates outer `SHA256SUMS` + OpenSSL decryption + inner `SHA256SUMS` **before** touching any container or DB, and refuses restoring onto a non-empty DB containing `alembic_version` or `audit_logs` unless `--recreate-db` is also explicitly passed.
    - `upgrade.sh` enforces mandatory `backup.sh --label pre-upgrade` before modifying running containers, refusing to run without `--key-file` when `APP_ENV=production`.
    - `backup.sh` registers an `EXIT`/`INT`/`TERM` `trap` immediately before `docker compose stop backend` guaranteeing `backend` restarts and unencrypted temp staging directories are removed on any abnormal exit.

---

## R-05: Deterministic Compose Override Support for Isolated Script Verification

- **Observed Fact**:
  - Live containers (`deploy-postgres-1`, `deploy-backend-1`, `deploy-frontend-1`, `deploy-nginx-1`) run continuously on the host, and Slice 12 MUST NEVER touch live database data or live volumes during testing.
- **Decision**:
  - Allow `_lib.sh` to accept optional environment overrides strictly for isolated drill/test harnesses:
    - `ARCHIVE_ENV_FILE` (default: `${REPO_ROOT}/deploy/.env`)
    - `ARCHIVE_COMPOSE_FILE` (default: `${REPO_ROOT}/deploy/docker-compose.yml`)
    - `ARCHIVE_COMPOSE_PROJECT` (optional `-p <project>` flag for Compose isolation)
    - `ARCHIVE_BASE_URL` (default: `http://127.0.0.1:${NGINX_HTTP_PORT:-8080}`)
  - This enables Phase 3 and Phase 4 verification drills to run the **EXACT unmodified `backup.sh`, `restore.sh`, `smoke-check.sh`, and `upgrade.sh` scripts** against an isolated ephemeral Compose project (`-p archive-ops-drill-<id>`) with zero live stack impact!

---

## R-06: Safe Guided Rollback Posture in `upgrade.sh` (Branch A vs. Branch B)

- **Decision**:
  - When `upgrade.sh` detects a failure during migration or post-upgrade `smoke-check.sh`:
    1. Immediately halt `nginx`, `frontend`, and `backend` (`docker compose stop nginx frontend backend`) while keeping `postgres` and both persistent volumes intact (`0` destructive volume commands).
    2. Record `outcome: "FAILED"` and `recommended_rollback_branch: "BRANCH_A" | "BRANCH_B"` in the out-of-repo upgrade journal.
    3. Print the exact deterministic recovery sequence:
       - **Branch A (`SCHEMA_CHANGED=false`)**: `./scripts/ops/upgrade.sh --rollback-branch-a --to-ref <pre_git_commit>` (which checks out `<pre_git_commit>`, rebuilds/loads images, restarts `backend` → `frontend` → `nginx`, and runs `smoke-check.sh` without touching DB/volumes).
       - **Branch B (`SCHEMA_CHANGED=true`)**: explicitly forbids blind `alembic downgrade` and outputs the exact `git checkout <pre_git_commit>` + `./scripts/ops/restore.sh --bundle <pre_upgrade_bundle> --key-file <key_file> --yes-i-understand-clean-target --recreate-db` sequence.
- **Rationale**: Halting traffic immediately protects archival integrity while avoiding hazardous unattended `git checkout` or volume/DB replacement during an unexpected failure.

---

## R-07: Codifying the Permanent `Version-Sync & Upgrade Parity Rule`

- **Observed Fact**:
  - `.specify/memory/constitution.md` (`v1.1.0`) requires a separate formal bilingual amendment process and explicit approval to modify constitutional text.
  - Meanwhile, operational governance and SDD task checklists live in `scripts/ops/README.md`, `docs/operations/*.md`, and bilingual `PROJECT_STATE.md`.
- **Decision**:
  - Keep `.specify/memory/constitution.md` and `.specify/` **100% untouched** by default (preserving Slice 11's strict `.specify/` lock; optional `.specify/templates/tasks-template.md` encoding can be opted in via `/speckit-clarify` if desired by the project owner).
  - Codify the permanent **Version-Sync & Upgrade Parity Rule** formally in `scripts/ops/README.md` (with a crisp Trigger Matrix covering: new/changed env vars, new Alembic migrations, Compose/network/volume changes, storage path/permission changes, OpenAPI contract updates, and CLI entrypoint changes -> mandatory verification steps in Gate 4 & Gate 5 of every future slice), cross-link it from all 4 Persian runbooks under `docs/operations/`, and record it permanently in both English and Persian sections of `PROJECT_STATE.md`.
