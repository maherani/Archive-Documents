# Isolated Restore Drill Evidence Report — Feature 002 Slice 11 (`T009`–`T011`)

**Drill ID**: `10b6b4f7`  
**Execution Window (UTC)**: `2026-12-14T11:36:14Z` → `2026-12-14T11:36:25Z`  
**Branch / Baseline Commit**: `002-vault-ui-redesign` / `6e9fa2b`  
**Runbook Verified**: [docs/operations/BACKUP_AND_RESTORE.md](../../../docs/operations/BACKUP_AND_RESTORE.md)  
**Encryption Engine**: `OpenSSL 3.5.5` (`aes-256-cbc`, `-pbkdf2 -iter 600000 -salt`, ephemeral runtime drill passphrase)  
**Database Engine**: `postgres:16-alpine` initialized cleanly with unmodified `deploy/postgres/init-roles.sql`  
**Overall Verdict**: **PASS — 0% Data Loss Empirically Verified (`14/14` tables, `4/4` version blobs, `4/4` HTTP verified downloads, `4/4` `SQLSTATE 42501` immutability checks, `0` live impact)**

---

## 1. Isolation Guarantee & Zero Impact on Live Stack

All seeding, backup, encryption, destruction, restore, and post-restore verification steps ran exclusively against strictly ephemeral containers (`archive-drill-src-pg-10b6b4f7`, `archive-drill-dst-pg-10b6b4f7`), an ephemeral Docker volume (`archive-drill-vol-10b6b4f7`), and an ephemeral host temp directory (`/tmp/archive-drill-10b6b4f7-*`) bound solely to loopback ephemeral ports with unconditional teardown.

Live container identities and start timestamps were captured immediately before and after the drill:

| Live Container | Container ID (Before == After) | `State.StartedAt` (Before == After) | Live Impact |
| :--- | :--- | :--- | :---: |
| `deploy-postgres-1` | `68a6faef57a6` | `2026-12-14T04:51:40.898831287Z` | Untouched (`0` writes) |
| `deploy-backend-1` | `9a0f6c120c79` | `2026-12-14T06:12:50.747546722Z` | Untouched |
| `deploy-frontend-1` | `706a8c999ebc` | `2026-12-14T06:12:50.246804528Z` | Untouched |
| `deploy-nginx-1` | `3c6c9e12b4f5` | `2026-12-14T04:53:31.041946711Z` | Untouched |

Post-drill cleanup verification:
- Ephemeral `archive-drill-*` containers remaining: **`0`**
- Ephemeral `archive-drill-*` volumes remaining: **`0`**
- Ephemeral temp directory removed: **`true`**

---

## 2. Empirical Duration Measurements (RTO / Quiesce Grounding for `DRP.md`)

| Drill Stage | Measured Elapsed Time | Scope Executed |
| :--- | :---: | :--- |
| **Stage A — Ephemeral Source Init & Seeding** | `5.197 s` | Ephemeral `postgres:16-alpine` + `init-roles.sql`, `alembic upgrade head` (`0004_username_password_auth`), CLI `bootstrap_super_admin` + `set_user_password`, 3 users, 1 group, 4-level folder tree (`depth 0..3`), permission grant, folder request, 3 binary documents across depth `0` & `3` (`PDF`, `PNG v1+v2`, `UTF-8 TXT`), plus dummy `staging/` transient file |
| **Stage A — Consistent Backup, Manifest & OpenSSL Encryption** | **`0.357 s`** | `pg_dump --format=custom --compress=6` (`archive_migrator`) + GNU `tar --numeric-owner` of `blobs/` (`staging/` excluded) + `manifest.json` + inner `SHA256SUMS` verify + `gzip` + `openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt` + outer `SHA256SUMS` |
| **Stage B — Clean Target Provision, Decrypt & Full Restore** | **`2.619 s`** | Brand-new ephemeral `postgres:16-alpine` + `init-roles.sql` (after complete destruction of source container & source blob dir) + outer `SHA256SUMS` verify + OpenSSL decrypt + inner `SHA256SUMS` verify + `pg_restore --exit-on-error` (`archive_migrator`) + `blobs/` extraction + `staging/` recreation (`0700`/`0640`) |

> Note: Pilot hosts with larger document archives scale backup/restore times linearly with blob volume size and disk I/O throughput; these measurements validate that metadata dump/restore, `OpenSSL` PBKDF2 (`600,000` iterations) key derivation, role initialization, and post-restore checks complete within seconds of baseline overhead, well inside Pilot `RTO` targets (`<= 60 min` same-host DB+blob restore).

---

## 3. Backup Artifact Integrity Summary

| Artifact / Check | Measured Value | Status |
| :--- | :--- | :---: |
| PostgreSQL custom dump (`db_<ts>.dump`) | `66,414` bytes (`--format=custom --compress=6`) | PASS |
| Blobs archive (`blobs_<ts>.tar.gz`) | `677` bytes (`4` blob files, `0` `staging/` files) | PASS |
| Encrypted bundle (`archive_bundle_<ts>.tar.gz.enc`) | `16,464` bytes (`0600`) | PASS |
| Encrypted bundle `SHA-256` | `20d1f7efada009c8bf919eb4b09fd6fa6e9357920b75f491bb5398e08c18dd27` | VERIFIED (`sha256sum -c`) |
| Transient `staging/` file excluded from backup | `staging/transient-should-not-backup.tmp` absent from `tar -tzf` | PASS |
| Source container & source blob directory destroyed prior to Stage B | `docker rm -f` + `rmtree(src-vault)` verified | PASS |
| Container volume restore ownership proof (`deploy-backend` `--user 0:0`) | `/var/lib/archive-vault`, `blobs/`, `staging/` = `0700 10001:10001`; `4/4` blobs = `0640 10001:10001` | PASS |

---

## 4. Schema Continuity & 100% Table Row-Count Parity (`14/14` Tables)

- **Pre-Backup Alembic Current**: `0004_username_password_auth (head)`
- **Post-Restore Alembic Current**: `0004_username_password_auth (head)` (**EXACT MATCH**)

| Archival Table | Pre-Backup Rows | Post-Restore Rows (Before HTTP Checks) | Parity |
| :--- | :---: | :---: | :---: |
| `users` | `3` | `3` | **100% MATCH** |
| `groups` | `1` | `1` | **100% MATCH** |
| `group_memberships` | `2` | `2` | **100% MATCH** |
| `folders` | `4` | `4` | **100% MATCH** |
| `folder_closure` | `10` | `10` | **100% MATCH** |
| `folder_creation_requests` | `1` | `1` | **100% MATCH** |
| `group_folder_permissions` | `1` | `1` | **100% MATCH** |
| `documents` | `3` | `3` | **100% MATCH** |
| `document_versions` | `4` | `4` | **100% MATCH** |
| `system_tags` | `4` | `4` | **100% MATCH** |
| `folder_system_tags` | `6` | `6` | **100% MATCH** |
| `document_system_tags` | `9` | `9` | **100% MATCH** |
| `audit_logs` | `22` | `22` | **100% MATCH** |
| `auth_sessions` | `3` | `3` | **100% MATCH** |

---

## 5. Blob SHA-256 Parity & Live Application HTTP Verification

### 5.1 Direct DB-to-Filesystem Blob Audit

- `document_versions` rows audited: **`4`**
- Files present at exact `storage_key` path: **`4 / 4`** (`0` missing)
- Exact byte size & recomputed `SHA-256` match: **`4 / 4`** (`0` corrupt)

### 5.2 End-to-End FastAPI Verification Against Restored Target

All requests executed against the real `create_app()` FastAPI application configured with `APP_ENV=production`, `DEV_JWT_ISSUER_ENABLED=false`, and the restored ephemeral target DB (`archive_runtime`) + restored ephemeral blob directory:

| Check | Endpoint | Observed Result | Status |
| :--- | :--- | :--- | :---: |
| Readiness & Storage Check | `GET /api/v1/health` | `200 {"status": "ok"}` | **PASS** |
| Local User Login (`pilot_user`) | `POST /api/v1/auth/login` | `200 OK` (`avs_*` opaque session issued) | **PASS** |
| 4-Level Deep Folder Tree | `GET /api/v1/folders/tree` | `200 OK` (`nodes=4`, `depths=[0, 1, 2, 3]`) | **PASS** |
| Root PDF Download (`v1`, `depth 0`) | `GET /api/v1/documents/{doc1_id}/download` | `200 OK`, `145` bytes, `X-Content-SHA256` (`87e85c40ce1433da...`) byte-for-byte match | **PASS** |
| Deep Leaf PNG Historical (`v1`, `depth 3`) | `GET /api/v1/documents/{doc2_id}/versions/{v1_id}/download` | `200 OK`, `73` bytes, `X-Content-SHA256` (`8cdfd59f2c935993...`) byte-for-byte match | **PASS** |
| Deep Leaf PNG Latest (`v2`, `depth 3`) | `GET /api/v1/documents/{doc2_id}/download` | `200 OK`, `73` bytes, `X-Content-SHA256` (`407311015893df67...`) byte-for-byte match | **PASS** |
| Deep Leaf UTF-8 Memo (`v1`, `depth 3`) | `GET /api/v1/documents/{doc3_id}/download` | `200 OK`, `78` bytes, `X-Content-SHA256` (`ce318bf2274d77c9...`) byte-for-byte match | **PASS** |

---

## 6. Post-Restore Immutability Trigger Verification (`SQLSTATE 42501`)

Direct `DELETE` attempts executed against both immutable tables under both PostgreSQL roles on the restored database:

| PostgreSQL Role | Target Table | Operation | Observed Database Response | Status |
| :--- | :--- | :--- | :--- | :---: |
| `archive_runtime` | `audit_logs` | `DELETE FROM audit_logs` | `SQLSTATE 42501` (`insufficient_privilege`) | **PASS** |
| `archive_runtime` | `document_versions` | `DELETE FROM document_versions` | `SQLSTATE 42501` (`insufficient_privilege`) | **PASS** |
| `archive_migrator` | `audit_logs` | `DELETE FROM audit_logs` | `SQLSTATE 42501` (`insufficient_privilege`) | **PASS** |
| `archive_migrator` | `document_versions` | `DELETE FROM document_versions` | `SQLSTATE 42501` (`insufficient_privilege`) | **PASS** |

---

## 7. Runbook Reconciliation Notes (`T012`)

During live drill execution, the following concrete operational refinements were verified and reconciled directly into `docs/operations/BACKUP_AND_RESTORE.md`:
1. **GNU `tar --numeric-owner` via `deploy-backend` image**: Verified that `postgres:16-alpine` ships BusyBox `tar` (without GNU `--numeric-owner`), whereas `deploy-backend` ships GNU `tar 1.35` and is already present on air-gapped hosts; the runbook standardizes blob archival and `--user 0:0` volume restore (`10001:10001`, `0700`/`0640`) on `deploy-backend`.
2. **Dual-Role `42501` Post-Restore Verification**: Extended Section 6 Step 5 of `BACKUP_AND_RESTORE.md` to test `SQLSTATE 42501` rejection on `audit_logs` and `document_versions` under **both** `archive_migrator` and `archive_runtime` (matching the empirical drill).
3. **`pg_restore --exit-on-error` Compatibility**: Confirmed cleanly that restoring a `pg_dump --format=custom --compress=6` archive created by `archive_migrator` onto a fresh database initialized with `deploy/postgres/init-roles.sql` succeeds with exit code `0`, restores `purge_soft_deleted_document(uuid)` (`SECURITY DEFINER`), restores all `archive_runtime` grants, and activates both immutability triggers automatically after `COPY`.
