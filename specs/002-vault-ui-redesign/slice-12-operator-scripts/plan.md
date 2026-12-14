# Implementation Plan: Archival Vault Operator Automation — Slice 12: Operator Automation & Version-Aware Lifecycle Scripts

**Branch**: `002-vault-ui-redesign` | **Date**: 2026-12-14 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification `specs/002-vault-ui-redesign/slice-12-operator-scripts/spec.md` (`A1`–`A5`), baseline stable Slice 11 commit `947ca62` (`174` backend tests green, `160` frontend tests across `16` files green, Alembic head `0004_username_password_auth`, frozen OpenAPI locked at `30 paths / 37 operations`, `36` locked `Vault Dark Tokens`, 4 verified Persian operational runbooks under `docs/operations/`, and verified empirical Restore Drill `10b6b4f7`).

> Companion artifacts: [research.md](research.md) · [checklists/requirements.md](checklists/requirements.md) · [tasks.md](tasks.md).

---

## Summary

Slice 12 turns the verified Slice 11 operational manuals into **standardized, strict, safe, and Version-Aware Bash operator scripts** under `scripts/ops/`, enforces a permanent **Version-Sync & Upgrade Parity Rule** for all future releases, and synchronizes `docs/operations/*.md`—all with **zero edits** to `backend/`, `frontend/`, `deploy/`, `specs/001-core-archival-vault/`, closed Slice 1–11 specs, `.specify/memory/constitution.md`, or live production data:

1. **Phase 1 — Strict Shared Foundation & Version-Sync Policy (`A1`)**: Implement `scripts/ops/_lib.sh` (strict Bash mode, secret-redacted out-of-repo logging, `--dry-run` wrapper, dynamic Git/app-version/Alembic-head/public-table/OpenAPI discovery, Compose & env-file isolation overrides, and hard safety guards blocking `down -v`, in-repo output paths, and `audit_logs`/`document_versions` mutation) + `scripts/ops/README.md` codifying the permanent **Version-Sync & Upgrade Parity Rule** + automated guard/syntax verification.
2. **Phase 2 — Pre-Flight, Ordered Install & Smoke Check Automation (`A2`)**: Implement `scripts/ops/preflight.sh`, `scripts/ops/smoke-check.sh` (zero-DB-write default + opt-in `--verify-auth-denial` & `--verify-immutability`), and `scripts/ops/install.sh` (`--dry-run`, `--offline`, `--skip-password-prompt`), verified via `bash -n`, negative fixture tests (zero secret echo), `--dry-run`, and read-only live checks.
3. **Phase 3 — Consistent Encrypted Backup & Clean-Target Restore Automation (`A3`)**: Implement `scripts/ops/backup.sh` (quiesced `backend` pause + `trap` auto-resume, `pg_dump` as `archive_migrator`, GNU `tar --numeric-owner` via `backend` excluding `staging/`, dynamic `pg_tables` manifest, `SHA256SUMS`, `OpenSSL` `aes-256-cbc -pbkdf2 -iter 600000 -salt`, optional `--offhost` `SSH`/`rsync`) and `scripts/ops/restore.sh` (guarded `--yes-i-understand-clean-target`, pre-mutation checksum & decryption check, `init-roles.sql` + `pg_restore`, `10001:10001` & `0700`/`0640` + `staging/` recreation, `100%` dynamic table + blob `SHA-256` + dual-role `42501` verification), proven empirically via an isolated ephemeral container drill (`0%` data loss, `0` live impact).
4. **Phase 4 — Version-Aware Upgrade & Guided Rollback Orchestrator (`A4`)**: Implement `scripts/ops/upgrade.sh` (pre-state capture, mandatory pre-upgrade encrypted `backup.sh`, dynamic `SCHEMA_CHANGED` detection, ordered container upgrade + `alembic upgrade head`, mandatory `smoke-check.sh`, out-of-repo JSON upgrade journal, fail-safe edge traffic stop + deterministic Branch A / Branch B rollback guidance, and explicit `--rollback-branch-a --to-ref <ref>` mode), verified via `--dry-run` + isolated Branch A/B failure-path harness, with all empirical evidence recorded in `specs/002-vault-ui-redesign/slice-12-operator-scripts/verification-report.md`.
5. **Phase 5 — Operational Runbooks Synchronization & Cross-Audit (`A5`)**: Add concise `scripts/ops/*.sh` quick-execution sections to all 4 Persian runbooks under `docs/operations/` while keeping every manual Slice 11 procedure intact, and cross-audit `scripts/ops/*` vs. `docs/operations/*` for `100%` flag/behavior/`Q1`–`Q5` consistency.
6. **Phase 6 — Gate 4 Security/Lock Audit, Non-Regression, Bilingual `PROJECT_STATE.md` Sync & Stable Commit (`Gate 4`, `Gate 5`)**: Verify zero drift across all locked paths, zero secrets, zero third-party tool/platform names, non-regression baseline (`alembic heads`, `ruff`, `mypy`, live `/api/v1/health`), sync English & Persian `PROJECT_STATE.md` (recording Slice 12 + the permanent Version-Sync Rule), close `24/24` tasks, and commit cleanly on `002-vault-ui-redesign`.

---

## Technical Context & Script Architecture

```text
scripts/ops/
├── _lib.sh                 # Sourced library (0644) — strict mode, redacting logger, --dry-run,
│                           #   dynamic version/Alembic/table/OpenAPI introspection, safety guards
├── preflight.sh            # (0755) Host tools, deploy/.env (0600, Q1, DSN-safe), ports, Q4 firewall, disk, 10001:10001
├── install.sh              # (0755) preflight -> build|--offline -> postgres -> alembic head -> backend/frontend/nginx
│                           #        -> bootstrap_super_admin -> interactive set_user_password -> smoke-check
├── backup.sh               # (0755) trap-safe backend stop -> pg_dump + GNU tar blobs/ (no staging/)
│                           #        -> dynamic pg_tables manifest + SHA256SUMS -> OpenSSL AES-256-CBC PBKDF2 600k
│                           #        -> optional --offhost SSH/rsync + remote SHA256SUMS
├── restore.sh              # (0755) require --yes-i-understand-clean-target -> verify SHA256SUMS & decrypt BEFORE touch
│                           #        -> clean PG (init-roles.sql) + pg_restore -> blobs/ + staging/ (10001:10001)
│                           #        -> dynamic 100% table parity + 100% blob SHA-256 + dual-role 42501 + smoke-check
├── upgrade.sh              # (0755) preflight -> pre-state capture -> mandatory backup.sh --label pre-upgrade
│                           #        -> dynamic pre vs target Alembic head -> ordered deploy + upgrade head
│                           #        -> smoke-check -> out-of-repo JSON journal -> fail-safe halt + Branch A/B guidance
│                           #        -> explicit --rollback-branch-a --to-ref <ref>
├── smoke-check.sh          # (0755) Read-only default (containers, GET / + headers, /api/v1/health, dynamic OpenAPI,
│                           #        dynamic Alembic head, 10001:10001) + opt-in --verify-auth-denial & --verify-immutability
└── README.md               # Operator CLI reference + Permanent Version-Sync & Upgrade Parity Rule
```

**Version-Aware Data Flow (Zero Hardcoded Version Constants)**:

```text
[Checked-Out Git Repo]
  ├─ git rev-parse / describe     ──► Release Commit & Ref
  ├─ backend/pyproject.toml       ──► Backend Version
  ├─ frontend/package.json        ──► Frontend Version
  ├─ deploy/.env.example          ──► Required Env Variable Keys
  └─ openapi.yaml                 ──► Dynamic Expected (paths, operations)
            │
            ▼
[Running Stack / Ephemeral Drill Stack]
  ├─ backend: alembic heads       ──► Dynamic Single Linear Target Head (fail-closed if >1)
  ├─ backend: alembic current     ──► Dynamic Live DB Revision (drives SCHEMA_CHANGED in upgrade.sh)
  ├─ backend: /openapi.json       ──► Verified == Dynamic Expected (paths, operations)
  └─ postgres: pg_tables (public) ──► Dynamic Public Table Row-Count Inventory (backup.sh == restore.sh)
```

**Constraints (Strict Scope Lock)**:
- **Zero modifications** to: `backend/**` (`0` edits), `frontend/**` (`0` edits), `deploy/**` (`0` edits), `specs/001-core-archival-vault/**` (`0` edits), closed `specs/002-vault-ui-redesign/slice-1-*` through `slice-11-*` (`0` edits), `.specify/memory/constitution.md` (`0` edits), and live database/volumes during testing (`0` mutations).
- Zero new Python or `npm` dependencies; zero external third-party configuration-management, orchestration, backup, or DMS tools.
- Zero hardcoded secrets, real credentials, or private keys in any script, test, log, or doc.

---

## Constitution Check

*Evaluated against `.specify/memory/constitution.md` (`v1.1.0`):*

| Principle | Gate | Status | Evidence |
| :--- | :--- | :--- | :--- |
| **I. Architectural Independence** | Zero third-party DMS/vendor/orchestration lock-in | **PASS** | Scripts use strictly POSIX/GNU standard host & container utilities (`Bash`, `Docker Compose`, `PostgreSQL`, `Alembic`, `OpenSSL`, `GNU tar`, `sha256sum`, `curl`, `python3`, `SSH`/`rsync`). |
| **II. Isolation, Contract Boundaries & Data Lifecycle Integrity** | Preserve network isolation, frozen contracts, backup/restore & immutability | **PASS** | `deploy/`, `internal_net`, `10001:10001`, dynamic OpenAPI parity, dual-volume atomic snapshots, and dual-role `SQLSTATE 42501` verification are preserved and automated without weakening boundaries. |
| **III. Standard, Stable & Lock-In-Free Stack** | Open standards, zero unnecessary dependencies | **PASS** | `0` new Python or `npm` packages, `0` new containers, full air-gapped `--offline` support reusing existing `backend` image for GNU `tar`. |
| **IV. Enterprise Security, Authentication & Auditability (NON-NEGOTIABLE)** | Zero secrets in Git/logs/`ps`, fail-closed `APP_ENV=production`, immutable audit | **PASS** | Out-of-repo logging with secret redaction, `0600` `deploy/.env` & key checks, `-pass file:` OpenSSL custody, in-memory password inspection, hard guards blocking `down -v` and `audit_logs`/`document_versions` mutation, and fail-closed `upgrade.sh` pre-upgrade backup gate. |
| **V. Strict Spec-Driven Development (NON-NEGOTIABLE)** | Full spec/plan/tasks traceability + permanent Version-Sync parity | **PASS** | All `FR-001`–`FR-010` and `SC-001`–`SC-005` trace 1-to-1 to phased tasks; the permanent **Version-Sync & Upgrade Parity Rule** embeds script parity into every future SDD release cycle. |
| **VI. Incremental Execution & Mandatory Testing** | Automated safety tests + live isolated drill + Gate 3 human checkpoints | **PASS** | 6 gated phases with automated negative guard tests, `--dry-run` checks, live isolated ephemeral `backup.sh`/`restore.sh` zero-data-loss proof, and `upgrade.sh` failure-path verification—each ending at an explicit Gate 3 human approval checkpoint. |
| **VII. Code Transparency & Synchronized Documentation** | Synchronized runbooks + bilingual `PROJECT_STATE.md` | **PASS** | Clean, well-commented Bash scripts, all 4 Persian runbooks under `docs/operations/` updated in Phase 5, and bilingual `PROJECT_STATE.md` synced in Phase 6 (`Gate 5`). |

**Gate Decision**: **PASSED**.

---

## Architecture & Exact File Impact Map

```text
specs/002-vault-ui-redesign/slice-12-operator-scripts/
├── spec.md                                      # Specification (`A1`–`A5`, `FR-001`–`FR-010`, `SC-001`–`SC-005`)
├── checklists/requirements.md                   # Specification quality checklist
├── research.md                                  # Phase 0 architectural & dynamic-introspection decisions (`R-01`–`R-07`)
├── plan.md                                      # This implementation plan
├── tasks.md                                     # 6-phase dependency-ordered checklist (`T001`–`T024`)
└── verification-report.md                       # [NEW in Phase 4] Empirical dry-run, guard & isolated drill evidence

scripts/
└── ops/
    ├── _lib.sh                                  # [NEW in Phase 1] Shared strict Bash library (`0644`)
    ├── README.md                                # [NEW in Phase 1] CLI reference & Version-Sync & Upgrade Parity Rule
    ├── preflight.sh                             # [NEW in Phase 2] Host, env, security & firewall preflight (`0755`)
    ├── smoke-check.sh                           # [NEW in Phase 2] Read-only default + opt-in smoke verifier (`0755`)
    ├── install.sh                               # [NEW in Phase 2] Ordered clean installer (`0755`)
    ├── backup.sh                                # [NEW in Phase 3] Consistent encrypted quiesced backup (`0755`)
    ├── restore.sh                               # [NEW in Phase 3] Guarded clean-target restore & verifier (`0755`)
    └── upgrade.sh                               # [NEW in Phase 4] Version-aware upgrade & guided rollback (`0755`)

docs/operations/
├── DEPLOYMENT_RUNBOOK.md                        # [UPDATED in Phase 5] Quick script invocations + Version-Sync reference
├── BACKUP_AND_RESTORE.md                        # [UPDATED in Phase 5] Quick `backup.sh` / `restore.sh` invocations
├── DRP.md                                       # [UPDATED in Phase 5] Quick `upgrade.sh` / `restore.sh` / `smoke-check.sh` references
└── PILOT_READINESS_CHECKLIST.md                 # [UPDATED in Phase 5] Quick `preflight.sh` / `smoke-check.sh` references

PROJECT_STATE.md                                 # [UPDATED in Phase 6] Bilingual Gate 5 state sync + Version-Sync Rule
```

**Explicitly Untouched**: `backend/**` (`0` edits), `frontend/**` (`0` edits), `deploy/**` (`0` edits), `specs/001-core-archival-vault/**` (`0` edits), closed `specs/002-vault-ui-redesign/slice-1-*`..`slice-11-*` (`0` edits), `.specify/**` (`0` edits unless explicitly expanded via `/speckit-clarify`).
