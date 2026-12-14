---

description: "Actionable, 6-phase dependency-ordered task list for Feature 002 Slice 12 (Operator Automation & Version-Aware Lifecycle Scripts)"
---

# Tasks: Archival Vault Operator Automation — Slice 12: Operator Automation & Version-Aware Lifecycle Scripts

**Input**: Design documents from `specs/002-vault-ui-redesign/slice-12-operator-scripts/`

**Prerequisites**: `spec.md` (`A1`–`A5`), `plan.md`, `research.md` (`R-01`–`R-07`), `checklists/requirements.md`

**Scope Lock**: Strictly **Slice 12 (`Operator Automation & Version-Aware Lifecycle Scripts`)** across the exact target files defined in `plan.md`: **`scripts/ops/_lib.sh`**, **6 executable lifecycle scripts under `scripts/ops/`** (`preflight.sh`, `install.sh`, `backup.sh`, `restore.sh`, `upgrade.sh`, `smoke-check.sh`), **`scripts/ops/README.md`** (codifying the permanent **Version-Sync & Upgrade Parity Rule**), **1 verification evidence report** (`specs/002-vault-ui-redesign/slice-12-operator-scripts/verification-report.md`), **additive script-invocation updates to the 4 Persian manuals under `docs/operations/`**, and **final bilingual `PROJECT_STATE.md` sync at Gate 5**. **Zero modifications** are permitted to `backend/**` (all application code, Alembic migrations keeping `0004_username_password_auth (head)`, `pyproject.toml`, `alembic.ini`, and all `174` backend tests), `frontend/**` (all UI code, byte-identical `index.css` & `tailwind.config.ts` with `36` locked dark tokens, `package*.json`, and all `160` frontend tests), `deploy/**` (`docker-compose.yml`, `.env.example`, Dockerfiles, `nginx/nginx.conf`, `postgres/init-roles.sql`), `specs/001-core-archival-vault/**` (including frozen `contracts/openapi.yaml` at `30 paths / 37 operations`), closed Slice 1–11 docs, or `.specify/memory/constitution.md`. Zero new Python or `npm` packages may be installed, zero hardcoded secrets may be written, zero third-party DMS/vendor/tool names may appear anywhere, and live database data MUST remain 100% untouched throughout testing.

**Governance Gates**: Every phase MUST satisfy Constitution Gates 3, 4, and 5 before advancing:
- **Gate 3 (Incremental Verification & Human Approval)**: Every phase deliverable MUST pass its syntax, guard, dry-run, or isolated container verification tests; advancing to the next phase is strictly prohibited until explicit approval is granted by the project owner (human) (Principle VI).
- **Gate 4 (Security, Lock & Operational Integrity Verification)**: Zero edits to locked application/deploy/contract/test/constitution files, zero hardcoded secrets, zero secret leakage in logs/`ps`, zero third-party tool/platform names, verified safety guards against `down -v` and `audit_logs`/`document_versions` mutation, and empirical isolated drill proving 0% data loss + `SQLSTATE 42501` immutability (Principle IV).
- **Gate 5 (Documentation & State Sync)**: All 4 operational manuals under `docs/operations/` and bilingual `PROJECT_STATE.md` MUST be synchronized before the final commit without contradicting approved Specifications (Principle VII).

---

## Phase 1: Foundational Shared Library (`scripts/ops/_lib.sh`) & Permanent Version-Sync Policy (`A1`, `A5`)

**Purpose**: Establish the clean baseline at `947ca62`, build the strict, version-aware, secret-redacting shared library `scripts/ops/_lib.sh`, codify the permanent **Version-Sync & Upgrade Parity Rule** in `scripts/ops/README.md`, and verify syntax & safety guards before writing any lifecycle script.

- [x] T001 Verify clean Slice 12 baseline at commit `947ca62` (read-only): confirm `git rev-parse --short HEAD` is `947ca62`, `git status --short` has zero locked-file edits, `backend/.venv/bin/alembic heads` reports `0004_username_password_auth (head)`, `specs/001-core-archival-vault/contracts/openapi.yaml` remains `30 paths / 37 operations`, and live containers report healthy without mutating live data (`FR-010`)
- [x] T002 Author shared strict library `scripts/ops/_lib.sh` (`chmod 0644`): enforce `set -euo pipefail`, safe `IFS`, `umask 077`, dynamic repo-root & Compose command wrapper (with optional `ARCHIVE_ENV_FILE`, `ARCHIVE_COMPOSE_FILE`, `ARCHIVE_COMPOSE_PROJECT`, `ARCHIVE_BASE_URL` overrides for isolated testing), out-of-repo timestamped logging with non-root fallback (`ARCHIVE_LOG_DIR`, `ARCHIVE_BACKUP_DIR`, `ARCHIVE_JOURNAL_DIR`) and inline secret redaction, `--dry-run` wrapper (`ops_run_mutating`), zero-hardcoding dynamic introspection helpers (`ops_get_git_commit`, `ops_get_app_versions`, `ops_get_target_alembic_head` failing closed on >1 head, `ops_get_live_alembic_current`, `ops_get_public_table_counts_json` via `pg_tables`, `ops_get_expected_openapi_counts` via `openapi.yaml`), and hard safety guards (`ops_assert_outside_repo`, `ops_forbid_destructive_compose`, `ops_require_file_mode_0600`) (`FR-001`, `FR-002`, `SC-001`, `SC-002`)
- [x] T003 [P] Author `scripts/ops/README.md` documenting operator CLI usage, environment variable overrides, safety guarantees, exit codes, and the formal permanent **Version-Sync & Upgrade Parity Rule** (including the trigger matrix mapping future env-var, Alembic, Compose, storage, CLI, and OpenAPI changes to mandatory Gate 4/5 script validation & update obligations) (`FR-009`, `SC-001`)
- [x] T004 Verify Phase 1 foundation: run `bash -n scripts/ops/_lib.sh`, run automated unit tests against `_lib.sh` confirming dynamic version/OpenAPI discovery, in-repo path rejection (`ops_assert_outside_repo`), log secret redaction (`Bearer`, `avs_`, PostgreSQL DSN), and zero locked-file edits (`FR-001`, `FR-002`, `FR-010`, `SC-001`, `SC-002`)

**Human Approval Checkpoint (Gate 3)**: Phase 1 `scripts/ops/_lib.sh`, `scripts/ops/README.md`, and unit/guard test results MUST be reviewed and approved by the project owner (human) before proceeding to Phase 2 (Principle VI).

---

## Phase 2: Pre-Flight Validation, Smoke Verification & Ordered Installation Scripts (`A2` — `US1`)

**Purpose**: Deliver `preflight.sh`, `smoke-check.sh`, and `install.sh` aligned 100% with `DEPLOYMENT_RUNBOOK.md` and `Q1`–`Q5`, verified via syntax checks, negative security fixtures, `--dry-run`, and zero-DB-write live checks.

- [x] T005 [P] [US1] Implement `scripts/ops/preflight.sh` (`chmod 0755`): validate required host commands, `deploy/.env` presence & `0600` mode, dynamic required keys parsed from `deploy/.env.example`, `Q1` production posture (`APP_ENV=production`, `DEV_JWT_ISSUER_ENABLED=false`, valid absolute `OIDC_JWKS_URI` & non-empty `OIDC_ISSUER`/`OIDC_AUDIENCE`), in-memory DSN-safe password checks (forbidding `@ : / ? # % $` and distinct migration/runtime passwords with zero secret echo), `docker compose config --quiet`, disk headroom thresholds (`Warning >= 75%`, `Fail >= 85%`), internal port `5432`/`8000` non-exposure, `Q4` `:8080` firewall awareness (`--require-firewall` strict flag), and running-stack `10001:10001` (`0700`) check (`FR-003`, `SC-001`, `SC-002`)
- [x] T006 [P] [US1] Implement `scripts/ops/smoke-check.sh` (`chmod 0755`): default strictly zero-DB-write checks (`4` containers `Up` & `postgres (healthy)`, `GET /` `200` + offline Nginx security headers, `GET /api/v1/health` `200 {"status":"ok"}`, dynamic live OpenAPI path/operation count parity against checked-out `openapi.yaml`, dynamic `alembic current == alembic heads`, and `/var/lib/archive-vault/{blobs,staging}` `10001:10001` `0700` check), plus explicit opt-in flags `--verify-auth-denial` (`401` on protected routes & external JWT) and `--verify-immutability` (dual-role `SQLSTATE 42501` check via rolled-back `DO` block) (`FR-002`, `FR-005`, `SC-001`)
- [x] T007 [US1] Implement `scripts/ops/install.sh` (`chmod 0755`): support `--dry-run`, `--offline` (`--no-build`), `--skip-password-prompt`, and `--help`; enforce `preflight.sh` gate -> build images (unless `--offline`) -> `up -d postgres` & wait `healthy` -> dynamic `alembic upgrade head` & verify `current == head` -> ordered `up -d backend`, `frontend`, `nginx` -> idempotent `python -m app.cli.bootstrap_super_admin` -> interactive masked `python -m app.cli.set_user_password` (unless `--skip-password-prompt`) -> conclude with `smoke-check.sh` (`FR-004`, `SC-001`)
- [x] T008 [US1] Verify Phase 2 scripts: run `bash -n` on all 3 scripts, test `preflight.sh` against negative temp `.env` fixtures (`0644` mode, `APP_ENV=development`, `DEV_JWT_ISSUER_ENABLED=true`, DSN-breaking `@` password, identical passwords) confirming non-zero exit & zero secret echo, run `install.sh --dry-run` (and `--offline --dry-run`), and run default read-only `smoke-check.sh` against the live running stack confirming `PASS` with zero writes to live DB (`FR-003`, `FR-004`, `FR-005`, `SC-001`, `SC-002`)

**Human Approval Checkpoint (Gate 3)**: Completed `preflight.sh`, `smoke-check.sh`, `install.sh`, and Phase 2 test outputs MUST be reviewed and approved by the project owner (human) before proceeding to Phase 3 (Principle VI).

---

## Phase 3: Consistent Encrypted Backup & Clean-Target Restore Scripts (`A3` — `US2`)

**Purpose**: Deliver `backup.sh` and `restore.sh` aligned 100% with `BACKUP_AND_RESTORE.md` (`Q2`, `Q3`) and prove them empirically through a live ephemeral isolated Compose drill with zero live impact.

- [x] T009 [P] [US2] Implement `scripts/ops/backup.sh` (`chmod 0755`): support `--key-file <path>`, `--output-dir <path>` (enforced strictly outside Git repo via `ops_assert_outside_repo`), `--label <tag>`, `--offhost`, `--remote-target <user@host:/dir>`, `--ssh-key <path>`, `--dry-run`, and `--help`; enforce `0600` key-file check, install `EXIT`/`INT`/`TERM` `trap` restarting `backend` & cleaning temp staging dir before stopping `backend`, dump PostgreSQL via `pg_dump --format=custom --compress=6` as `archive_migrator`, archive `blobs/` via `backend` image GNU `tar --numeric-owner` (excluding `staging/`), collect dynamic `pg_tables` row counts + Git/app/Alembic metadata into `manifest_<TS>.json` + inner `SHA256SUMS`, restart `backend` & check `/api/v1/health`, encrypt via `OpenSSL` `aes-256-cbc -pbkdf2 -iter 600000 -salt -pass file:<key>`, emit outer `SHA256SUMS` (`0600`), wipe unencrypted staging, and optionally execute `SSH`/`rsync` + remote `sha256sum -c SHA256SUMS` (`FR-002`, `FR-006`, `SC-001`, `SC-002`)
- [x] T010 [P] [US2] Implement `scripts/ops/restore.sh` (`chmod 0755`): support `--bundle <path>`, `--key-file <path>`, `--yes-i-understand-clean-target`, `--recreate-db`, `--skip-smoke`, `--dry-run`, and `--help`; refuse execution without `--yes-i-understand-clean-target`; verify outer `SHA256SUMS`, decrypt via `OpenSSL` `aes-256-cbc -pbkdf2 -iter 600000`, and verify inner `SHA256SUMS` BEFORE stopping or touching any service; verify clean target DB (or drop/recreate DB + re-run `deploy/postgres/init-roles.sql` when `--recreate-db` is set); run `pg_restore --exit-on-error` as `archive_migrator`; restore `blobs/` + recreate `staging/` with `chown -R 10001:10001` & `0700`/`0640` via `backend` image (`--user 0:0`); start `backend`/`frontend`/`nginx`; verify dynamic `alembic current` == manifest, `100%` dynamic table row-count parity across every table in `manifest.json`, `100%` `document_versions.storage_key` existence & recomputed `SHA-256` match, dual-role `SQLSTATE 42501` immutability, and `smoke-check.sh`; clean up decrypted temp files unconditionally (`FR-002`, `FR-007`, `SC-001`, `SC-002`)
- [x] T011 [US2] Execute Phase 3 negative guard tests (`backup.sh` rejecting in-repo `--output-dir` and loose key file, `restore.sh` rejecting missing `--yes-i-understand-clean-target`, `--dry-run` on both) AND execute a **live isolated ephemeral container E2E test** invoking the real `scripts/ops/backup.sh` and `scripts/ops/restore.sh` against an isolated ephemeral Compose project (`-p archive-ops-drill-*`, never touching live `deploy-*` containers or volumes), proving `0%` data loss (`100%` dynamic table parity, `100%` blob `SHA-256`, `staging/` excluded, `10001:10001` ownership, `SQLSTATE 42501` under both roles) and full teardown cleanup (`FR-006`, `FR-007`, `SC-002`, `SC-003`)
- [x] T012 [US2] Reconcile `scripts/ops/backup.sh`, `scripts/ops/restore.sh`, and `scripts/ops/_lib.sh` with any empirical edge case discovered during the Phase 3 isolated drill and verify `bash -n`, `0` secrets, `0` third-party tool names, and `0` locked-file diffs (`FR-010`, `SC-001`, `SC-003`)

**Human Approval Checkpoint (Gate 3)**: Completed `backup.sh`, `restore.sh`, and Phase 3 live isolated drill proof MUST be reviewed and approved by the project owner (human) before proceeding to Phase 4 (Principle VI).

---

## Phase 4: Version-Aware Upgrade & Safe Rollback Orchestrator (`A4` — `US3`)

**Purpose**: Deliver `scripts/ops/upgrade.sh` with mandatory pre-upgrade backup, dynamic schema-change detection, out-of-repo upgrade journaling, and deterministic Branch A/B rollback handling, then verify and document all empirical script test evidence.

- [x] T013 [US3] Implement `scripts/ops/upgrade.sh` (`chmod 0755`): support `--key-file <path>`, `--backup-dir <path>`, `--offline`, `--dry-run`, `--rollback-branch-a --to-ref <git-ref>`, and `--help`; in standard upgrade mode: run `preflight.sh` -> record pre-upgrade Git SHA, backend/frontend versions, and live `alembic current` -> enforce mandatory pre-upgrade encrypted backup via `backup.sh --label pre-upgrade` (failing closed in `production` without `--key-file`) -> build updated images unless `--offline` -> resolve target `alembic heads` dynamically and set `SCHEMA_CHANGED=true|false` -> stop `nginx`/`frontend`/`backend` -> run `alembic upgrade head` if `SCHEMA_CHANGED=true` -> start `backend` -> `frontend` -> `nginx` -> run `smoke-check.sh` -> persist JSON upgrade journal in `ARCHIVE_JOURNAL_DIR`; on any migration or smoke failure: immediately stop `nginx`/`frontend`/`backend` (never `down -v`, never blind `alembic downgrade`), persist `outcome=FAILED` to journal, and print exact Branch A (`upgrade.sh --rollback-branch-a --to-ref <pre_sha>`) or Branch B (`git checkout <pre_sha>` + `restore.sh --bundle <path> ...`) commands (`FR-002`, `FR-008`, `SC-001`, `SC-004`)
- [x] T014 [US3] Test `scripts/ops/upgrade.sh`: verify `bash -n`, test fail-closed refusal without `--key-file` in `production`, verify `--dry-run` (and `--offline --dry-run`) output & out-of-repo logging, and run an isolated ephemeral harness verifying both simulated Branch A (`SCHEMA_CHANGED=false`) and Branch B (`SCHEMA_CHANGED=true`) post-upgrade smoke failures (confirming edge traffic halt, untouched volumes, valid JSON upgrade journal, and exact Branch A/B rollback command emission) plus `--rollback-branch-a --dry-run` (`FR-008`, `SC-002`, `SC-004`)
- [x] T015 [US3] Record complete empirical verification evidence from Phases 1–4 (`bash -n` matrix, negative safety-guard tests, live read-only `smoke-check.sh`, isolated `backup.sh` + `restore.sh` zero-data-loss proof, `upgrade.sh` Branch A/B failure-path & journal proof, and live container untouched proof) in `specs/002-vault-ui-redesign/slice-12-operator-scripts/verification-report.md` (`SC-001`, `SC-002`, `SC-003`, `SC-004`)
- [x] T016 [US3] Audit `scripts/ops/upgrade.sh` and `verification-report.md` for `0` hardcoded secrets, `0` hardcoded migration/table/OpenAPI runtime assertions, `0` third-party tool/platform names, and `0` locked-file diffs (`FR-002`, `FR-010`, `SC-001`, `SC-005`)

**Human Approval Checkpoint (Gate 3)**: Completed `upgrade.sh`, Phase 4 test evidence in `verification-report.md`, and audit results MUST be reviewed and approved by the project owner (human) before proceeding to Phase 5 (Principle VI).

---

## Phase 5: Operational Runbooks Synchronization & Cross-Parity Audit (`A5` — `US4`)

**Purpose**: Align all 4 Slice 11 Persian operational manuals under `docs/operations/` with `scripts/ops/*.sh` and the permanent **Version-Sync & Upgrade Parity Rule** without removing or contradicting any existing manual procedure.

- [x] T017 [P] [US4] Update `docs/operations/DEPLOYMENT_RUNBOOK.md` and `docs/operations/PILOT_READINESS_CHECKLIST.md` additively with concise Persian quick-execution callouts referencing `./scripts/ops/preflight.sh`, `./scripts/ops/install.sh` (`--dry-run` / `--offline`), `./scripts/ops/upgrade.sh` (`--rollback-branch-a`), `./scripts/ops/smoke-check.sh`, and `scripts/ops/README.md` (Version-Sync Rule) while preserving all existing manual commands verbatim (`FR-009`, `SC-005`)
- [x] T018 [P] [US4] Update `docs/operations/BACKUP_AND_RESTORE.md` and `docs/operations/DRP.md` additively with concise Persian quick-execution callouts referencing `./scripts/ops/backup.sh` (`--offhost`, `--dry-run`), `./scripts/ops/restore.sh` (`--yes-i-understand-clean-target`, `--recreate-db`, `--dry-run`), and `./scripts/ops/upgrade.sh` (`Branch A` / `Branch B`) aligned 100% with `Q2`–`Q4` while preserving all existing manual commands verbatim (`FR-009`, `SC-005`)
- [x] T019 [US4] Cross-audit all 7 files under `scripts/ops/` against all 4 manuals under `docs/operations/`: verify 100% flag/argument/path parity, valid relative links, `bash -n` syntax on all scripts & manual bash blocks, `0` hardcoded secrets, `0` third-party tool/platform names, and `0` modifications to locked files (`FR-009`, `FR-010`, `SC-005`)

**Human Approval Checkpoint (Gate 3)**: Synchronized `docs/operations/*.md` manuals and cross-parity audit results MUST be reviewed and approved by the project owner (human) before proceeding to Phase 6 (Principle VI).

---

## Phase 6: Gate 4 Final Audit, Non-Regression, Bilingual `PROJECT_STATE.md` Sync & Stable Commit (`Gate 4`, `Gate 5`)

**Purpose**: Complete Constitution Gates 4 and 5, prove zero drift against `947ca62`, sync bilingual `PROJECT_STATE.md` (including the permanent Version-Sync & Upgrade Parity Rule), close `24/24` tasks, and commit Slice 12 cleanly on `002-vault-ui-redesign`.

- [x] T020 Execute full Gate 4 Security, Lock & Hygiene Audit against commit `947ca62`: confirm `git diff --name-only 947ca62 -- backend/ frontend/ deploy/ specs/001-core-archival-vault/ specs/002-vault-ui-redesign/slice-1-* .. slice-11-* .specify/memory/constitution.md` is completely empty (`0` modified locked files), `0` hardcoded secrets, `0` third-party tool/platform names, `0` prohibited `down -v` / `audit_logs` deletion commands, `0` hardcoded runtime version/migration assertions in `scripts/ops/*.sh`, executable bits (`0755` scripts, `0644` `_lib.sh`), and `0` untracked `.sql`/temp files in repo root (`FR-002`, `FR-010`, `SC-001`, `SC-002`, `SC-005`)
- [x] T021 Confirm baseline non-regression integrity at `947ca62` (`backend/.venv/bin/alembic heads` == `0004_username_password_auth (head)`, `backend/.venv/bin/ruff check app tests` `0` issues, `backend/.venv/bin/mypy app` `0` errors across `74` files, live `/api/v1/health` `200`, and `./scripts/ops/smoke-check.sh` read-only `PASS` with zero live DB writes) (`FR-010`, `SC-005`)
- [x] T022 Synchronize bilingual `PROJECT_STATE.md` (English + Persian sections per Constitution Principle VII & Gate 5) documenting Slice 12 completion, the `scripts/ops/` suite, empirical verification evidence, the permanent **Version-Sync & Upgrade Parity Rule** for all future slices/versions, and updated next steps (`FR-009`, `Gate 5`)
- [x] T023 Mark all `24/24` tasks `- [x]` in `specs/002-vault-ui-redesign/slice-12-operator-scripts/tasks.md` and inspect `git status --short` + `git diff --cached --name-status` confirming clean staging with zero sensitive or temporary files (`Gate 5`)
- [x] T024 Commit Slice 12 cleanly on branch `002-vault-ui-redesign` (`feat(ops): implement slice 12 version-aware operator lifecycle scripts`) after human approval and report commit hash, `git log -n 2 --oneline`, and clean `git status --short` (`Gate 5`)

---

## Dependencies & Execution Order

- **Phase 1 (`T001`–`T004`)** blocks all subsequent phases because every lifecycle script depends on `scripts/ops/_lib.sh`.
- **Phase 2 (`T005`–`T008`)** delivers MVP verification & installation (`preflight.sh`, `smoke-check.sh`, `install.sh`), which `upgrade.sh` (Phase 4) invokes as entry/exit gates.
- **Phase 3 (`T009`–`T012`)** delivers `backup.sh` and `restore.sh`, which `upgrade.sh` (Phase 4) invokes for mandatory pre-upgrade snapshots and Branch B rollback.
- **Phase 4 (`T013`–`T016`)** integrates Phases 1–3 into `upgrade.sh` and completes full empirical verification (`verification-report.md`).
- **Phase 5 (`T017`–`T019`)** aligns `docs/operations/*.md` with the finalized CLI flags of all 6 scripts.
- **Phase 6 (`T020`–`T024`)** closes Gate 4, Gate 5, bilingual `PROJECT_STATE.md`, and the final Slice 12 commit.
