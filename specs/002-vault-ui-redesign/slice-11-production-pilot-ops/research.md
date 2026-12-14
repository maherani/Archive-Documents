# Operational Research & Architectural Decisions: Slice 11 — Production Pilot Deployment, Backup/Restore & DRP

**Branch**: `002-vault-ui-redesign` | **Baseline**: `6e9fa2b` | **Date**: 2026-12-14 | **Spec**: [spec.md](spec.md)

This Phase 0 operational research log documents every architecture, security, consistency, restore-drill, disaster-recovery, and repository-hygiene decision for Slice 11 based strictly on read-only inspection of the live codebase at `6e9fa2b`.

---

## R-01: Handling the Fail-Closed `APP_ENV=production` Guard in `backend/app/config.py`

- **Observed Code Fact (`backend/app/config.py:221–265`)**:
  - `Settings.validate_security_posture()` enforces a non-negotiable fail-closed startup check:
    1. If `APP_ENV=production` AND `DEV_JWT_ISSUER_ENABLED=true`, startup terminates immediately with `SecurityConfigurationError`.
    2. Whenever `APP_ENV=production` (or whenever `DEV_JWT_ISSUER_ENABLED=false` in any environment), ALL THREE settings `OIDC_ISSUER`, `OIDC_AUDIENCE`, and `OIDC_JWKS_URI` MUST be non-empty, AND in `APP_ENV=production` `OIDC_JWKS_URI` MUST parse as a valid absolute `http://` or `https://` URL with a non-empty host (`netloc`).
  - Meanwhile, Slice 8 local username/password authentication (`avs_*` opaque sessions via `POST /api/v1/auth/login`) operates independently of OIDC once `Settings` passes startup validation.
- **Decision (Clarified 2026-12-14 — Q1 = Option A)**:
  - Pilot authentication runs strictly on **local username/password (`avs_*` sessions)** without an active external OIDC IdP.
  - `DEPLOYMENT_RUNBOOK.md` MUST mandate `APP_ENV=production` and `DEV_JWT_ISSUER_ENABLED=false` on the Pilot host while supplying syntactically valid non-routable internal fail-closed placeholder values for `OIDC_ISSUER`, `OIDC_AUDIENCE`, and `OIDC_JWKS_URI` so `backend/app/config.py` starts cleanly, external JWTs fail closed, and local `avs_*` sessions work with zero code edits.
  - NEVER recommend `DEV_JWT_ISSUER_ENABLED=true` or `APP_ENV=development` on a pilot/production host.

---

## R-02: Pilot Internal HTTP `:8080` Firewall Posture & Deferred `:443` TLS Reference (Clarified 2026-12-14 — Q4)

- **Observed Code Fact (`deploy/docker-compose.yml`, `deploy/nginx/nginx.conf`, `backend/app/infrastructure/auth/rate_limiter.py`)**:
  - The internal `nginx` container binds `${NGINX_HTTP_PORT:-8080}:8080` over HTTP, sets `client_max_body_size 55m`, disables request buffering (`proxy_request_buffering off`), sets `120s` read/send timeouts, emits strict offline security headers (`Content-Security-Policy: default-src 'self'`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`), and forwards `X-Real-IP` / `X-Forwarded-For` / `X-Forwarded-Proto` to `backend:8000`.
  - Slice 8's login rate limiter reads `X-Real-IP` to enforce per-IP sliding-window limits (`20` requests / `60` seconds).
- **Decision (Clarified 2026-12-14 — Q4 = Deferred SSL/TLS `:443` for Pilot)**:
  - Keep `deploy/docker-compose.yml` and `deploy/nginx/nginx.conf` **100% unmodified** (zero lock drift).
  - Do **NOT** require or configure SSL/TLS on port `443` during the initial Pilot phase.
  - Document the active Pilot network posture in `DEPLOYMENT_RUNBOOK.md`:
    1. Serve the Pilot directly through `deploy/nginx` on HTTP `:8080` (`NGINX_HTTP_PORT=8080`), strictly restricted via host firewall (`ufw`/`nftables`) to authorized internal Pilot client subnets/IPs (NEVER exposed to untrusted/public networks; PostgreSQL and `vault_blob_storage` remain strictly on `internal_net`).
    2. Include a clear internal-network plaintext-HTTP risk acceptance note in `DEPLOYMENT_RUNBOOK.md` and `PILOT_READINESS_CHECKLIST.md` confirming traffic stays inside the trusted internal network until TLS is activated post-pilot.
    3. Place TLS 1.2+/1.3 (`:443`) strictly in a concise, clearly labeled **Optional Future Post-Pilot Hardening Appendix** (never a Pilot launch blocker).

---

## R-03: Consistent Dual-Volume Backup Strategy (`postgres_data` + `vault_blob_storage`)

- **Observed Code Fact (`backend/app/infrastructure/storage/local_isolated.py`, `backend/app/application/document_service.py`, `backend/app/application/document_lifecycle_service.py`, `deploy/postgres/init-roles.sql`)**:
  - Persistent archival state resides in TWO Docker named volumes:
    1. `postgres_data`: PostgreSQL 16 database owned by `archive_migrator`, queried at runtime by least-privilege `archive_runtime`, protected by `trg_audit_logs_immutable` & `trg_document_versions_immutable` (`SQLSTATE 42501`) and `SECURITY DEFINER` `purge_soft_deleted_document(uuid)`.
    2. `vault_blob_storage` (`/var/lib/archive-vault`): owned by `UID:GID 10001:10001`; committed blobs live strictly under `blobs/<h0:2>/<h2:4>/<uuid>` (`0700` dirs, `0640` files); `staging/` holds transient uploads only.
  - Upload order: stage file -> promote to `blobs/` -> commit PostgreSQL transaction (rollback deletes committed blob).
  - Stage-2 permanent purge order: commit PostgreSQL purge -> delete unreferenced blobs strictly post-commit.
- **Decision (Clarified 2026-12-14 — Q2 = Option A, Q3 = Option A)**:
  - **Primary Pilot Procedure (Nightly Quiesced Maintenance Snapshot — `RPO <= 24 hours` + Mandatory Pre-Upgrade Snapshot)**:
    1. Brief quiesce: `docker compose -f deploy/docker-compose.yml stop backend` (typically `< 30` seconds for pilot storage sizes; PostgreSQL stays running on `internal_net`).
    2. Run logical PostgreSQL dump as `archive_migrator`: `pg_dump -U "${POSTGRES_MIGRATION_USER}" -d "${POSTGRES_DB}" --format=custom --compress=6` capturing complete schema, sequences, functions (`purge_soft_deleted_document`), triggers, `GRANT`s to `archive_runtime`, and all rows including `audit_logs` and `auth_sessions`.
    3. Archive `vault_blob_storage/blobs` via an ephemeral helper container (`tar --numeric-owner -czf blobs_<ts>.tar.gz -C /var/lib/archive-vault blobs`), preserving exact `10001:10001` ownership and `0700`/`0640` permissions while excluding transient `staging/`.
    4. Resume immediately: `docker compose -f deploy/docker-compose.yml start backend`.
    5. Generate `manifest_<ts>.json` (timestamp, Git commit SHA, `alembic current`, table row counts, blob file count) and `SHA256SUMS`.
    6. Encrypt bundle at rest using **`OpenSSL`** (`openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt`) with off-host/off-repo passphrase custody, transfer off-host via `SSH`/`rsync` (or `scp`) to a secondary internal server or NAS, and verify remote `SHA256SUMS`.
  - **Secondary Non-Default Fallback (Online Ordered MVCC Snapshot)**: Document briefly as a fallback when a maintenance pause is infeasible (requires administrative freeze on Stage-2 permanent purges + strictly taking `pg_dump` BEFORE `blobs/` tar).

---

## R-04: Live Isolated Restore Drill Design (Phase 3 Proof of Zero Data Loss)

- **Decision**: During Phase 3, execute an end-to-end **Isolated Restore Drill** using strictly ephemeral containers (`postgres:16-alpine` + isolated temp blob directory + backend FastAPI app pointing to the ephemeral containers, with `trap cleanup EXIT`), leaving live `deploy-postgres-1` and `vault_blob_storage` **100% untouched**:
  1. **Seed Source Ephemeral Stack**: Start ephemeral PostgreSQL 16 (initialized with `deploy/postgres/init-roles.sql`), run `alembic upgrade head` (`0004_username_password_auth`), bootstrap Super Admin + local password (`set_user_password`), create a group, a multi-level folder tree (`depth 0..3`), a Group Admin, a Regular User, upload real binary documents (PDF + PNG/TXT) across root and deep leaf folders, upload a second immutable version (`v2`), and verify `audit_logs` records exist.
  2. **Execute Exact Runbook Backup**: Capture `pg_dump --format=custom`, tar `blobs/` (excluding `staging/`), generate `manifest` + `SHA256SUMS`, encrypt with ephemeral drill passphrase via `openssl enc -aes-256-cbc -pbkdf2`, verify checksums, and destroy the source container & source blob directory!
  3. **Execute Exact Runbook Restore onto Clean Target**: Start a brand-new ephemeral PostgreSQL 16 container (initialized with `deploy/postgres/init-roles.sql`), decrypt & verify `SHA256SUMS`, run `pg_restore` as `archive_migrator`, extract `blobs/` + recreate `staging/` (`0700`) with exact permissions, and start backend verification against the restored DB + restored blobs!
  4. **Verify 100% Zero-Data-Loss Assertions**:
     - `alembic current` == `0004_username_password_auth (head)`
     - 100% exact row-count parity across `users`, `groups`, `group_memberships`, `folders`, `folder_closure`, `group_folder_permissions`, `documents`, `document_versions`, `system_tags`, `document_system_tags`, `audit_logs`
     - 100% `document_versions.storage_key` existence & recomputed SHA-256 match (`0` missing, `0` corrupt)
     - Real HTTP checks: `GET /api/v1/health` (`200`), real local login (`POST /api/v1/auth/login`), deep folder tree (`GET /api/v1/folders/tree`), AND real document download (`GET /api/v1/documents/{id}/download`) returning `200` + exact byte-for-byte payload match through pre-flight SHA-256 verification!
     - Immutability trigger check: attempting `DELETE FROM audit_logs` and `DELETE FROM document_versions` as both `archive_runtime` and `archive_migrator` fails with `SQLSTATE 42501`!
     - Measure and record exact backup & restore elapsed times in `specs/002-vault-ui-redesign/slice-11-production-pilot-ops/restore-drill-report.md`.

---

## R-05: Pilot `RPO` / `RTO` Objectives & 5-Scenario Disaster Recovery Matrix

- **Decision**: Define explicit, realistic, verifiable Pilot targets in `docs/operations/DRP.md`:
  - **Pilot `RPO` (Recovery Point Objective)**:
    - **Standard Pilot Tier**: `<= 24 hours` (nightly encrypted consistent off-host snapshot + mandatory ad-hoc pre-upgrade snapshot before any maintenance/release change).
    - **Tightened Pilot Option**: `<= 4–6 hours` (configurable by scheduling 4x/day backups during active office hours without architectural changes).
  - **Pilot `RTO` (Recovery Time Objective)**:
    - **Tier A — Service/Container Crash (`backend` / `frontend` / `nginx`)**: `<= 15 minutes`
    - **Tier B — Disk Exhaustion (`ENOSPC`) / Faulty Upgrade Rollback**: `<= 30–60 minutes`
    - **Tier C — Database Corruption / Role Breakage (Full DB + Blob Restore on Same Host)**: `<= 60 minutes`
    - **Tier D — Complete Host / Server Loss (Fresh Linux Host Provisioning + Full Off-Host Restore)**: `<= 4 hours`
  - Every scenario in `DRP.md` MUST follow a uniform 5-part structure: (1) Detection & Symptoms, (2) Severity & Target `RPO`/`RTO`, (3) Immediate Containment (explicitly forbidding `audit_logs` truncation or trigger bypass), (4) Step-by-Step Recovery Commands, and (5) Mandatory Post-Recovery Verification & Sign-Off.

---

## R-06: Safe Remediation of Untracked Root Backup Files (`backup_pre_0004_*.sql`)

- **Observed Fact**:
  - `backup_pre_0004_20261213_153706.sql`: `0 bytes` (empty failed dump)
  - `backup_pre_0004_20261213_153734.sql`: `0 bytes` (empty failed dump)
  - `backup_pre_0004_20261213_154018.sql`: `482,221 bytes` (`471 KB` real pre-`0004` PostgreSQL SQL dump)
- **Decision (Phase 1 — Executed ONLY After User Approval)**:
  1. Never delete the valid `471 KB` backup (`backup_pre_0004_20261213_154018.sql`).
  2. Create a local host-only archive directory outside the Git repository (`/home/alborz/archive-documents-backups/pre-0004-legacy/`, mode `0700`), move `backup_pre_0004_20261213_154018.sql` there with `chmod 0600`, compute and store `SHA256SUMS` alongside a concise `INVENTORY.txt` note, and verify source & target SHA-256 match before removing the two strictly verified `0`-byte empty files from the repo root.
  3. Add a targeted protective block to `.gitignore` (`*.sql`, `*.dump`, `*.tar.gz.enc`, `backups/`) in Phase 1 (strictly keeping `deploy/postgres/init-roles.sql` tracked and explicitly exempted via `!deploy/postgres/*.sql`!) so future backup files can never pollute `git status` or risk accidental commit.

---

## R-07: Documentation Structure, Language Policy & Zero-Code-Drift Scope Lock

- **Decision**:
  - **Spec Kit artifacts** (`specs/002-vault-ui-redesign/slice-11-production-pilot-ops/*.md`): **English** (Constitution Artifact Language Policy).
  - **Operator runbooks** (`docs/operations/DEPLOYMENT_RUNBOOK.md`, `BACKUP_AND_RESTORE.md`, `DRP.md`, `PILOT_READINESS_CHECKLIST.md`): **Clear Persian prose** paired with exact English commands, filenames, environment variables, SQL states, and HTTP status codes so Iranian DevOps and archive administrators can execute every step unambiguously during live deployments or emergencies.
  - **Zero third-party product/platform references**: Refer strictly to standard open protocols/utilities actually used by the stack (`Docker`, `PostgreSQL 16`, `Nginx`, `Alembic`, `OpenSSL`, `GPG`, `SSH`/`SCP`/`rsync`, `TLS 1.2/1.3`, `SHA-256`) and never reference off-the-shelf DMS products or external vendor platforms.
  - **Strict Code & Lock Freeze**: Zero edits to `backend/`, `frontend/`, `deploy/`, `specs/001-core-archival-vault/`, closed Slice 1–10 specs, `package*.json`, `pyproject.toml`, `alembic/versions/*`, `index.css`, `tailwind.config.ts`, or any of the `174` backend + `160` frontend tests.
