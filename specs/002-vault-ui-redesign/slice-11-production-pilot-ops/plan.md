# Implementation Plan: Archival Vault Production Pilot Readiness — Slice 11: Production Pilot Deployment, Backup/Restore & DRP

**Branch**: `002-vault-ui-redesign` | **Date**: 2026-12-14 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification `specs/002-vault-ui-redesign/slice-11-production-pilot-ops/spec.md` (`O1`–`O4`), baseline stable Slice 10 commit `6e9fa2b` (`174` backend tests green, `160` frontend tests across `16` files green, Alembic head `0004_username_password_auth`, frozen OpenAPI locked at `30 paths / 37 operations`, `36` locked `Vault Dark Tokens`).

> Companion artifacts: [research.md](research.md) · [checklists/requirements.md](checklists/requirements.md) · [tasks.md](tasks.md).

---

## Summary

Slice 11 transforms the verified `6e9fa2b` Archive-Documents release (Slices 1–10 complete) into a **Production Pilot-ready operational package** with **zero application code edits**, **zero `deploy/` edits**, **zero database migrations**, **zero new dependencies**, and **empirical proof of zero-data-loss recovery**:

1. **Phase 1 — Baseline Audit & Safe Root Backup Remediation (`O1`)**: Verify clean baseline locks at `6e9fa2b`, safely relocate the non-empty `471 KB` `backup_pre_0004_20261213_154018.sql` out of the Git working tree into a permission-hardened local archive (`0700`/`0600` + `SHA256SUMS`), dispose strictly verified `0`-byte empty files, and add a `.gitignore` safety rule (explicitly exempting `!deploy/postgres/*.sql`) so backups can never leak into Git.
2. **Phase 2 — DevOps Deployment & Rollback Runbook (`O2` — `docs/operations/DEPLOYMENT_RUNBOOK.md`)**: Author the complete step-by-step operator deployment guide mapped 1-to-1 to `deploy/docker-compose.yml`, `deploy/.env.example`, `deploy/nginx/nginx.conf`, `deploy/postgres/init-roles.sql`, `backend/app/config.py`, and `backend/app/cli/*`, including the clarified Pilot security posture (`APP_ENV=production`, `DEV_JWT_ISSUER_ENABLED=false`, local `avs_*` authentication with non-routable fail-closed internal OIDC placeholders), firewall-restricted internal HTTP `:8080` exposure (with `:443` SSL/TLS explicitly deferred to an optional post-pilot appendix), ordered migration to `0004_username_password_auth (head)`, `Preflight` & `Smoke Test` verification, fail-closed `503 AUDIT_UNAVAILABLE` monitoring, and fast `Rollback` playbooks.
3. **Phase 3 — Consistent Backup/Restore Runbook & Live Isolated Restore Drill (`O3` — `docs/operations/BACKUP_AND_RESTORE.md` + `restore-drill-report.md`)**: Author the coordinated PostgreSQL 16 + `vault_blob_storage` nightly quiesced (`RPO <= 24h`) + pre-upgrade backup, `OpenSSL` AES-256-CBC (`PBKDF2`) encryption, `SSH`/`rsync` off-host transfer, and clean-target restore runbook AND execute a real **Isolated Restore Drill** on ephemeral containers (never touching live data) verifying 100% DB row parity, 100% blob SHA-256 parity, live pre-flight SHA-256 verified file downloads, `0004_username_password_auth (head)` continuity, and `SQLSTATE 42501` immutability triggers.
4. **Phase 4 — Disaster Recovery Plan & Pilot Readiness Checklist (`O4` — `docs/operations/DRP.md` & `docs/operations/PILOT_READINESS_CHECKLIST.md`)**: Author Pilot `RPO`/`RTO` targets + 5-scenario incident recovery playbooks (container crash, disk full, DB failure, post-upgrade defect, full server loss) and the pre-pilot governance checklist (Super Admin setup, group/Group Admin/folder/permission onboarding, full E2E & audit rehearsal, and pilot feedback triage).
5. **Phase 5 — Gate 4 Lock Audit, Bilingual `PROJECT_STATE.md` Sync & Stable Commit (`Gate 4`, `Gate 5`)**: Verify zero drift across all locked application/deploy/test/contract files, zero secrets, zero third-party tool names, sync English & Persian sections of `PROJECT_STATE.md`, close all `20/20` tasks in `tasks.md`, and commit Slice 11 cleanly on `002-vault-ui-redesign`.

---

## Technical Context & Operational Architecture

**Target Runtime Topology (Unmodified from `6e9fa2b`)**:
- `postgres` (`postgres:16-alpine`, `internal_net` only, named volume `postgres_data`, `archive_migrator` + least-privilege `archive_runtime`, triggers `trg_audit_logs_immutable` & `trg_document_versions_immutable` raising `42501`, Alembic head `0004_username_password_auth`).
- `backend` (Python 3.12-slim + `libmagic1`, non-root `UID:GID 10001:10001`, `edge_net` + `internal_net`, named volume `vault_blob_storage` at `/var/lib/archive-vault/{blobs,staging}` with `0700`/`0640` permissions, pre-flight SHA-256 downloads, fail-closed `503 AUDIT_UNAVAILABLE`).
- `frontend` (offline Vite bundle served by unprivileged read-only Nginx UID `101`, `edge_net` only, `0` external CDN URLs, `36` locked `Vault Dark Tokens`).
- `nginx` (unprivileged Nginx reverse proxy on `edge_net`, `${NGINX_HTTP_PORT:-8080}:8080`, `client_max_body_size 55m`, `proxy_request_buffering off`, strict offline CSP; accessed directly over HTTP `:8080` strictly within a firewall-restricted internal pilot network, with `:443` TLS explicitly deferred to post-pilot hardening).

**Pilot `RPO` / `RTO` Baseline Architecture**:

| Recovery Tier | Incident Scope | Pilot `RPO` | Pilot `RTO` | Primary Recovery Path |
| :--- | :--- | :--- | :--- | :--- |
| **Tier A** | Single container crash (`backend`, `frontend`, `nginx`) | `0` (zero data loss) | `<= 15 min` | Container restart / rebuild + `/api/v1/health` & smoke test |
| **Tier B** | Disk exhaustion (`ENOSPC`) or faulty release rollback | `0` (code rollback) / pre-upgrade snapshot | `<= 30–60 min` | Safe staging/log reclaim + volume expansion OR tag rollback + pre-upgrade restore |
| **Tier C** | Database corruption, bad migration, or role/permission breakage | `<= 24 h` (or pre-change snapshot) | `<= 60 min` | Clean DB re-init (`init-roles.sql`) + `pg_restore` + blob sync + full SHA-256 verify |
| **Tier D** | Complete host/server hardware or OS loss | `<= 24 h` (nightly encrypted off-host bundle) | `<= 4 hours` | Provision fresh Linux host + deploy `6e9fa2b` + decrypt & restore off-host bundle + E2E verify |

**Isolated Restore Drill Verification Architecture (Phase 3)**:

```text
[Ephemeral Source PG16 + Temp Blob Dir]
  ├─ init-roles.sql + alembic upgrade head (0004)
  ├─ Seed: Super Admin + password, Group, Group Admin, Regular User,
  │        4-level folder tree, PDF + PNG documents (v1 + v2), audit_logs
  └─ Run exact BACKUP_AND_RESTORE.md backup:
       ├─ pg_dump --format=custom (as archive_migrator)
       ├─ tar --numeric-owner blobs/ (excluding staging/)
       ├─ manifest.json + SHA256SUMS
       └─ openssl enc -aes-256-cbc -pbkdf2 (ephemeral runtime drill key)
            │
            ▼  (Destroy source container & source blob dir)
[Ephemeral Target PG16 + Empty Temp Blob Dir]
  ├─ init-roles.sql (fresh roles)
  ├─ Decrypt + verify SHA256SUMS
  ├─ pg_restore (as archive_migrator) + extract blobs/ + recreate staging/ (0700)
  └─ Verify against Target via FastAPI TestClient / HTTP:
       ├─ alembic current == 0004_username_password_auth (head)
       ├─ 100% row-count parity across all archival tables
       ├─ 100% document_versions.storage_key existence & SHA-256 match
       ├─ GET /api/v1/health (200), login (200), GET /api/v1/folders/tree (200)
       ├─ GET /api/v1/documents/{id}/download (200, byte-for-byte match)
       └─ DELETE FROM audit_logs / document_versions -> SQLSTATE 42501
```

**Constraints (Strict Scope Lock)**:
- **Zero modifications** to: `backend/**` (all application code, migrations, `pyproject.toml`, `alembic.ini`, and all `174` tests), `frontend/**` (all source code, `index.css`, `tailwind.config.ts`, `package*.json`, and all `160` tests), `deploy/**` (`docker-compose.yml`, `.env.example`, Dockerfiles, `nginx/nginx.conf`, `postgres/init-roles.sql`), `specs/001-core-archival-vault/**` (`openapi.yaml` locked at `30 paths / 37 operations`), closed `specs/002-vault-ui-redesign/slice-1-*` through `slice-10-*`, and `.specify/memory/constitution.md`.
- Zero new Python or `npm` dependencies.
- Zero hardcoded secrets, real tokens, real passwords, or private keys in any tracked file.
- Zero third-party DMS, vendor platform, or external tool names in any document.

---

## Constitution Check

*Evaluated against `.specify/memory/constitution.md` (`v1.1.0`):*

| Principle | Gate | Status | Evidence |
| :--- | :--- | :--- | :--- |
| **I. Architectural Independence** | Zero off-the-shelf DMS/vendor backup lock-in | **PASS** | Backup, encryption, off-host transfer, and DRP use strictly open standard utilities (`pg_dump`/`pg_restore`, `tar`, `sha256sum`, `OpenSSL`/`GPG`, `SSH`/`rsync`) with zero proprietary vendor lock-in. |
| **II. Isolation, Contract Boundaries & Data Lifecycle Integrity** | Preserve network isolation, frozen contracts, backup/recovery & immutability | **PASS** | `deploy/`, `internal_net`, non-root volumes, frozen `30/37` OpenAPI, and DB immutability triggers (`42501`) remain 100% intact; dual-volume consistent backup & Restore Drill explicitly uphold Constitution Principle II data lifecycle guarantees. |
| **III. Standard, Stable & Lock-In-Free Stack** | Open standards, zero unnecessary dependencies | **PASS** | `0` new Python or `npm` packages, `0` new containers, `0` external CDN dependencies; offline air-gapped image transfer supported. |
| **IV. Enterprise Security, Authentication & Auditability (NON-NEGOTIABLE)** | Zero secrets in Git, fail-closed `APP_ENV=production`, immutable audit | **PASS** | Phase 1 removes untracked SQL dumps from repo root and hardens `.gitignore`; `DEPLOYMENT_RUNBOOK.md` enforces `APP_ENV=production` / `DEV_JWT_ISSUER_ENABLED=false` and `0600` `deploy/.env`; `BACKUP_AND_RESTORE.md` mandates encryption at rest with off-host key custody; `DRP.md` explicitly prohibits truncating `audit_logs` or bypassing triggers during emergencies. |
| **V. Strict Spec-Driven Development (NON-NEGOTIABLE)** | Full spec/plan/tasks traceability; zero scope drift | **PASS** | Every deliverable (`DEPLOYMENT_RUNBOOK.md`, `BACKUP_AND_RESTORE.md`, `DRP.md`, `PILOT_READINESS_CHECKLIST.md`, `restore-drill-report.md`) maps directly to `FR-001`–`FR-011` and `SC-001`–`SC-005` with zero code edits. |
| **VI. Incremental Execution & Mandatory Testing** | Verified Restore Drill + human approval checkpoints across all 5 phases | **PASS** | Live Isolated Restore Drill empirically proves 0% data loss in Phase 3; every phase ends at an explicit Gate 3 human approval checkpoint before advancing. |
| **VII. Code Transparency & Synchronized Documentation** | Accurate runbooks matching reality + bilingual `PROJECT_STATE.md` sync | **PASS** | Every command/env var verified directly against `6e9fa2b` code; bilingual `PROJECT_STATE.md` synced in Phase 5 (`Gate 5`). |

**Gate Decision**: **PASSED**.

---

## Architecture & Exact File Impact Map

```text
specs/002-vault-ui-redesign/slice-11-production-pilot-ops/
├── spec.md                                      # Specification + read-only operational audit at 6e9fa2b
├── checklists/requirements.md                   # Specification quality checklist
├── research.md                                  # Phase 0 operational decisions (R-01..R-07)
├── plan.md                                      # This file
├── tasks.md                                     # 5-phase dependency-ordered checklist (T001..T020)
└── restore-drill-report.md                      # [NEW in Phase 3] Empirical Isolated Restore Drill proof

docs/
└── operations/
    ├── DEPLOYMENT_RUNBOOK.md                    # [NEW in Phase 2] DevOps deployment, firewall, migrations, smoke & rollback
    ├── BACKUP_AND_RESTORE.md                    # [NEW in Phase 3] Consistent dual-volume backup, encryption & restore
    ├── DRP.md                                   # [NEW in Phase 4] Pilot RPO/RTO & 5-scenario incident playbooks
    └── PILOT_READINESS_CHECKLIST.md             # [NEW in Phase 4] Pre-pilot RBAC, E2E rehearsal & feedback gate

.gitignore                                       # [MODIFIED in Phase 1 — additive 6-line backup-hygiene guard only]
PROJECT_STATE.md                                 # [MODIFIED in Phase 5 — Gate 5 bilingual state sync]
```

**Explicitly Untouched**: `backend/**` (`0` edits), `frontend/**` (`0` edits), `deploy/**` (`0` edits), `specs/001-core-archival-vault/**` (`0` edits), `specs/002-vault-ui-redesign/slice-1-*..slice-10-*` (`0` edits).
