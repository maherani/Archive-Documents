# Quickstart & Local Validation Guide: Core Archival Vault (Feature 001)

**Feature Branch**: `001-core-archival-vault`
**Date**: 2026-11-29
**Related Artifacts**: [spec.md](spec.md) | [plan.md](plan.md) | [data-model.md](data-model.md) | [contracts/openapi.yaml](contracts/openapi.yaml)

This guide describes how to launch, validate, and test the standalone Feature 001 stack locally
with **zero external systems, zero external IdP (no Keycloak), zero MinIO/S3, and zero AI
services**.

---

## 1. Prerequisites

- Docker Engine & Docker Compose plugin (v2+)
- Python 3.12+ (for local backend test execution outside containers, optional when running inside Docker)
- Node.js 20 LTS (for local frontend test execution outside containers, optional when running inside Docker)
- No internet connectivity is required once base container images and dependencies are built.

---

## 2. Environment Configuration (Zero Hardcoded Secrets)

1. Copy the runtime template:
   ```bash
   cp deploy/.env.example deploy/.env
   ```
2. Populate local development values in `deploy/.env` (never commit `deploy/.env` to Git):
   - `APP_ENV=development`
   - `POSTGRES_DB`, `POSTGRES_MIGRATION_USER`, `POSTGRES_MIGRATION_PASSWORD`, `POSTGRES_RUNTIME_USER`, `POSTGRES_RUNTIME_PASSWORD`, `DATABASE_MIGRATION_URL`, and `DATABASE_URL`
   - **Password safety note**: Avoid URL/Compose-breaking special characters (`@`, `:`, `/`, `?`, `#`, `%`, `$`) in PostgreSQL passwords because they are embedded directly in `DATABASE_URL` / `DATABASE_MIGRATION_URL`.
   - Wrap any value containing spaces in double quotes (e.g., `BOOTSTRAP_SUPER_ADMIN_DISPLAY_NAME="System Administrator"`).
   - `STORAGE_BACKEND=local_isolated` and `LOCAL_STORAGE_ROOT=/var/lib/archive-vault`
   - `MAX_UPLOAD_SIZE_BYTES=52428800` (50 MB default baseline)
   - `ALLOWED_CONTENT_TYPES=...` (default allowlist per [research.md](research.md))
   - `DEV_JWT_ISSUER_ENABLED=true` (strictly for local dev/test; refused at startup if `APP_ENV=production`)
   - `OIDC_ISSUER=http://dev-local-issuer.internal` and `OIDC_AUDIENCE=archive-documents`
   - `BOOTSTRAP_SUPER_ADMIN_SUBJECT` (initial external OIDC `sub`, e.g., `super-admin-1`), `BOOTSTRAP_SUPER_ADMIN_USERNAME`, and `BOOTSTRAP_SUPER_ADMIN_DISPLAY_NAME="System Administrator"`

---

## 3. Launch Isolated Local Stack

Always pass `--env-file deploy/.env` to Docker Compose (no `source deploy/.env` is required on the host shell):

```bash
docker compose -f deploy/docker-compose.yml --env-file deploy/.env up --build -d
```

Run Alembic migrations directly inside the `backend` container (`/app/alembic.ini` and `/app/alembic` are baked into the image for UID `10001`), bootstrap the initial Super Admin idempotently, and verify container health:

```bash
docker compose -f deploy/docker-compose.yml --env-file deploy/.env exec backend alembic upgrade head
docker compose -f deploy/docker-compose.yml --env-file deploy/.env exec backend python -m app.cli.bootstrap_super_admin
curl -fsS http://localhost:8080/api/v1/health
```

**Expected Outcome**:
- Nginx serves the Persian RTL frontend at `http://localhost:8080/` and proxies `/api/v1/*` to FastAPI.
- PostgreSQL 16 and the isolated file volume are reachable only on `internal_net` (not exposed on public host ports).

---

## 4. Verify Mandatory Fail-Closed Production Guard

Confirm that enabling the Dev/Test Local JWT Issuer in production causes immediate fatal startup
refusal:

```bash
docker compose -f deploy/docker-compose.yml --env-file deploy/.env run --rm \
  -e APP_ENV=production \
  -e DEV_JWT_ISSUER_ENABLED=true \
  backend python -m app.main
```

**Expected Outcome**: Non-zero exit code with a clear fatal configuration error message before any
HTTP listener binds.

---

## 5. End-to-End Validation Scenarios (API & UI)

Issue a genuine RS256 development JWT for the bootstrapped Super Admin (or any created test user `external_subject`) via the non-production-only local token helper (`POST /api/v1/dev/token`, strictly disabled with `404` when `APP_ENV=production` and verified through the exact production `OIDC / JWT` verification pipeline):

```bash
curl -fsS -X POST http://localhost:8080/api/v1/dev/token \
  -H "Content-Type: application/json" \
  -d '{"subject":"super-admin-1","ttl_seconds":28800}'
```

Copy the returned `access_token` value (without the `Bearer ` prefix) into the login input at `http://localhost:8080/` to enter the Persian RTL Super Admin & Vault panel. Because the development RS256 keypair is ephemeral in container memory, re-run the command above if the `backend` container restarts.

Using RS256 tokens for test actors (`super_admin`, `group_admin_a`, `user_read_a`, `user_write_b`, `user_multi_ab`), verify:

1. **Identity Boundary & Default Deny (`FR-001`, `FR-016`)**:
   - Call `GET /api/v1/documents` without a bearer token → `401 Unauthorized` + `AUTH_FAILURE` row in `audit_logs`.
2. **Users, Groups & Multi-Group Membership (`FR-002`–`FR-007`)**:
   - As `super_admin`, create Group A and Group B, assign `group_admin_a` as Group Admin of Group A, add `user_multi_ab` to both Group A and Group B, and add `group_admin_a` as a regular member of Group B.
   - Verify `group_admin_a` can inspect Group A's members/activity/documents via `/api/v1/group-admin/groups/{group_a_id}/*`, receives `404` on Group B's `/group-admin/` endpoints (treated strictly as a regular member in Group B), and receives `403` when attempting to add/remove members or assign permissions.
3. **Folder Hierarchy, Persian/Arabic Duplicate Prevention & Approval Workflow (`FR-008`–`FR-011`)**:
   - As `super_admin`, create root folder `Fold A` and grant Group A `READ` and Group B `WRITE` on `Fold A`.
   - As `group_admin_a`, submit a folder request under `Fold A` with Arabic characters (`ك`/`ي`); as `super_admin`, approve it (optionally adjusting the name) and verify a second sibling request differing only by `ك/ک` or `ي/ی` fails with `409 Conflict`.
   - Verify `group_admin_a` cannot submit a request targeting root (`422`/`404`) or a folder outside Group A's permissions (`404` zero existence leakage).
4. **Atomic Upload, `libmagic` Validation, Informational Classification Level & Auto-Tagging (`FR-017`–`FR-021`, `FR-026`–`FR-028`)**:
   - As `user_write_b`, upload a valid PDF into `Fold A / Fold B` with mandatory upload metadata (`document_number`, `document_date`, `document_source`, `classification_level=RESTRICTED`, optional `description`) → `201 Created`, locked System Tags `["Fold A", "Fold B"]`, SHA-256 digest persisted.
   - Attempt uploading a renamed executable script (`fake.pdf`) or empty file → `415`/`422` atomic rejection with zero DB rows and zero files left in `<storage_root>/blobs/`.
   - As `user_read_a` (`READ` only on `Fold A`), verify download of the `RESTRICTED`-labeled document succeeds (`200 OK` — Classification Level is informational only), attempting upload into `Fold A` fails with `403 Forbidden` (actor has `READ` visibility but lacks `WRITE`), and requesting an unauthorized folder/document outside Group A fails with `404 Not Found` (zero existence leakage).
   - As `super_admin`, rename `Fold A`, move `Fold B` under another parent, or move an individual document via `PATCH /api/v1/admin/documents/{id}/move` → verify all affected folders and documents automatically reflect updated System Tags.
5. **Optimistic Version Concurrency & Integrity Mismatch Detection (`FR-022`, `FR-025`)**:
   - Submit two concurrent `POST /api/v1/documents/{id}/versions` requests both carrying `expected_version=1` → one returns `201 Created` (`v2`) and the other returns `409 Conflict` (`code: VERSION_CONFLICT`) with zero orphaned blob.
   - Flip a byte in a test blob directly on the test volume and request download → blocked with `500 INTEGRITY_VERIFICATION_FAILED` (zero corrupted bytes returned) + `INTEGRITY_VERIFICATION_FAILURE` Audit Log entry.
6. **RTL / Jalali Tabular Panel & Multi-Tag `AND` Search (`FR-029`–`FR-030`)**:
   - Open `http://localhost:8080/` in a browser, verify RTL Persian layout and Jalali dates, search with Persian/Arabic normalized metadata and `?tags=Fold+A&tags=Fold+B` (`AND` semantics), and confirm zero unauthorized items or totals appear.
7. **Audit Log Immutability & Fail-Closed Guarantee (`FR-031`–`FR-034`)**:
   - Query `GET /api/v1/admin/audit-logs` as `super_admin` → verify all actions (success & denied) are recorded with zero tokens/credentials/payloads.
   - Attempt direct SQL `UPDATE` or `DELETE` on `audit_logs` → rejected by PostgreSQL trigger (`42501`).

---

## 6. Automated Test Suite Execution

Run backend unit, integration, security, concurrency, and OpenAPI contract suites:

```bash
docker compose -f deploy/docker-compose.yml exec backend pytest -v
```

Run frontend RTL/Jalali/UI unit and component tests:

```bash
docker compose -f deploy/docker-compose.yml exec frontend npm test -- --run
```

**Expected Outcome**: 100% of backend and frontend tests pass with zero external network or AI
service connectivity.
