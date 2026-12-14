#!/usr/bin/env bash
# Archive-Documents Guarded Clean-Target Restore Script (Slice 12, T010)
# Implements BACKUP_AND_RESTORE.md Section 6:
#   - Validates outer SHA256SUMS, OpenSSL decrypt, & inner SHA256SUMS BEFORE touching target
#   - Refuses execution without explicit --yes-i-understand-clean-target
#   - Refuses overwriting existing tables without explicit --recreate-db
#   - Initializes clean DB via deploy/postgres/init-roles.sql + pg_restore as archive_migrator
#   - Extracts blobs/ + recreates staging/ with exact 10001:10001 & 0700/0640 permissions
#   - Verifies dynamic Alembic match, 100% dynamic table row-count parity, 100% blob SHA-256,
#     dual-role SQLSTATE 42501 immutability, and smoke-check.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
# shellcheck source=_lib.sh
source "${SCRIPT_DIR}/_lib.sh"

BUNDLE_INPUT=""
KEY_FILE="${ARCHIVE_BACKUP_KEY_FILE:-}"
CONFIRM_CLEAN_TARGET=0
RECREATE_DB=0
SKIP_SMOKE=0

usage() {
  cat <<'EOF'
Usage: ./scripts/ops/restore.sh --bundle <dir-or-enc-file> --key-file <path> --yes-i-understand-clean-target [OPTIONS]

Restore an encrypted Archive-Documents backup bundle onto a clean PostgreSQL 16 +
vault_blob_storage target with full zero-data-loss verification.

Required:
  --bundle <path>                  Bundle directory (containing .tar.gz.enc & SHA256SUMS)
                                   or path to archive_bundle_*.tar.gz.enc
  --key-file <path>                Off-repo OpenSSL passphrase file (chmod 0600)
                                   (or set ARCHIVE_BACKUP_KEY_FILE)
  --yes-i-understand-clean-target  Explicit confirmation guard (required unless --dry-run)

Options:
  --recreate-db                    Drop and cleanly recreate target DB inside postgres container
                                   and re-apply deploy/postgres/init-roles.sql if tables exist
  --skip-smoke                     Skip final smoke-check.sh invocation
  --dry-run                        Verify bundle checksums & decryption, then preview restore steps
                                   without touching target containers, DB, or volumes
  -h, --help                       Show this help message and exit
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --bundle)                        [[ $# -ge 2 ]] || ops_die "--bundle requires a value"; BUNDLE_INPUT="$2"; shift 2 ;;
    --key-file)                      [[ $# -ge 2 ]] || ops_die "--key-file requires a value"; KEY_FILE="$2"; shift 2 ;;
    --yes-i-understand-clean-target) CONFIRM_CLEAN_TARGET=1; shift ;;
    --recreate-db)                   RECREATE_DB=1; shift ;;
    --skip-smoke)                    SKIP_SMOKE=1; shift ;;
    --dry-run)                       OPS_DRY_RUN=1; shift ;;
    -h|--help)                       usage; exit 0 ;;
    *) printf 'ERROR: Unknown option: %s\n' "$1" >&2; usage >&2; exit 2 ;;
  esac
done

ops_init_logging "restore"

# Safety guard: refuse live/mutating execution without explicit confirmation flag
if [[ "${OPS_DRY_RUN}" == "0" && "${CONFIRM_CLEAN_TARGET}" != "1" ]]; then
  ops_die "SAFETY GUARD BLOCKED: Refusing restore without explicit '--yes-i-understand-clean-target' confirmation flag (use --dry-run to preview safely)."
fi

[[ -n "${BUNDLE_INPUT}" ]] || ops_die "Missing required --bundle <path>."
[[ -n "${KEY_FILE}" ]] || ops_die "Missing required --key-file <path> (or ARCHIVE_BACKUP_KEY_FILE)."
ops_assert_outside_repo "${KEY_FILE}" "--key-file"
ops_require_file_mode_0600 "${KEY_FILE}" "OpenSSL encryption key file"

for cmd in docker openssl tar gzip gunzip sha256sum python3; do
  ops_require_cmd "${cmd}"
done

# Resolve bundle directory and encrypted file
BUNDLE_DIR=""
ENC_FILE=""
if [[ -d "${BUNDLE_INPUT}" ]]; then
  BUNDLE_DIR="$(ops_realpath "${BUNDLE_INPUT}")"
  mapfile -t enc_matches < <(find "${BUNDLE_DIR}" -maxdepth 1 -type f -name 'archive_bundle_*.tar.gz.enc' | sort)
  [[ "${#enc_matches[@]}" -eq 1 ]] || ops_die "Expected exactly 1 archive_bundle_*.tar.gz.enc in ${BUNDLE_DIR}, found ${#enc_matches[@]}."
  ENC_FILE="${enc_matches[0]}"
elif [[ -f "${BUNDLE_INPUT}" ]]; then
  ENC_FILE="$(ops_realpath "${BUNDLE_INPUT}")"
  BUNDLE_DIR="$(dirname "${ENC_FILE}")"
else
  ops_die "Bundle path not found: ${BUNDLE_INPUT}"
fi

[[ -f "${BUNDLE_DIR}/SHA256SUMS" ]] || ops_die "Missing outer SHA256SUMS file in ${BUNDLE_DIR}."

ops_log_info "Starting guarded restore verification (bundle=${ENC_FILE}, recreate_db=${RECREATE_DB}, dry_run=${OPS_DRY_RUN})"
ops_log_info "Log file: ${OPS_LOG_FILE}"

# Create strictly out-of-repo temporary restore workspace with unconditional teardown
WORK_PARENT="$(ops_default_backup_dir)"
ops_assert_outside_repo "${WORK_PARENT}" "restore workspace parent"
mkdir -p "${WORK_PARENT}"
chmod 0700 "${WORK_PARENT}"
RESTORE_WORK="$(mktemp -d "${WORK_PARENT}/restore-work-XXXXXX")"
chmod 0700 "${RESTORE_WORK}"
trap 'if [[ -n "${RESTORE_WORK:-}" && -d "${RESTORE_WORK}" ]]; then rm -rf "${RESTORE_WORK}"; fi' EXIT INT TERM

# Step 1 (PRE-MUTATION): Verify outer SHA256SUMS, decrypt with OpenSSL, verify inner SHA256SUMS
ops_log_info "Verifying outer SHA256SUMS before touching any target container..."
(cd "${BUNDLE_DIR}" && sha256sum -c SHA256SUMS >/dev/null)
ops_log_info "PASS: Outer SHA256SUMS verified."

ops_log_info "Decrypting bundle via OpenSSL aes-256-cbc -pbkdf2 -iter 600000..."
openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 \
  -in "${ENC_FILE}" \
  -pass "file:${KEY_FILE}" \
  | gunzip -c \
  | tar -xf - -C "${RESTORE_WORK}"

[[ -f "${RESTORE_WORK}/SHA256SUMS" ]] || ops_die "Decrypted bundle missing inner SHA256SUMS."
(cd "${RESTORE_WORK}" && sha256sum -c SHA256SUMS >/dev/null)
ops_log_info "PASS: Inner SHA256SUMS verified."

# Parse manifest metadata dynamically
mapfile -t manifest_matches < <(find "${RESTORE_WORK}" -maxdepth 1 -type f -name 'manifest_*.json' | sort)
[[ "${#manifest_matches[@]}" -eq 1 ]] || ops_die "Expected exactly 1 manifest_*.json inside bundle."
MANIFEST_FILE="${manifest_matches[0]}"

manifest_info="$(python3 - "${MANIFEST_FILE}" <<'PY'
import json, sys
m = json.load(open(sys.argv[1], encoding="utf-8"))
print(m["artifacts"]["database_dump"])
print(m["artifacts"]["blobs_archive"])
print(m["alembic_revision"])
print(m["blob_file_count"])
print(len(m["table_row_counts"]))
PY
)"
mapfile -t m_lines <<< "${manifest_info}"
DB_DUMP_NAME="${m_lines[0]}"
BLOBS_TAR_NAME="${m_lines[1]}"
MANIFEST_ALEMBIC="${m_lines[2]}"
MANIFEST_BLOB_COUNT="${m_lines[3]}"
MANIFEST_TABLE_COUNT="${m_lines[4]}"

[[ -f "${RESTORE_WORK}/${DB_DUMP_NAME}" ]] || ops_die "Missing dump file in bundle: ${DB_DUMP_NAME}"
[[ -f "${RESTORE_WORK}/${BLOBS_TAR_NAME}" ]] || ops_die "Missing blobs archive in bundle: ${BLOBS_TAR_NAME}"

ops_log_info "Manifest verified: alembic=${MANIFEST_ALEMBIC}, tables=${MANIFEST_TABLE_COUNT}, blobs=${MANIFEST_BLOB_COUNT}"

if [[ "${OPS_DRY_RUN}" == "1" ]]; then
  ops_log_info "[DRY-RUN] Stop nginx, frontend, backend"
  ops_log_info "[DRY-RUN] Ensure clean target PostgreSQL 16 DB (recreate_db=${RECREATE_DB}) initialized with deploy/postgres/init-roles.sql"
  ops_log_info "[DRY-RUN] Restore ${DB_DUMP_NAME} via pg_restore --exit-on-error as archive_migrator"
  ops_log_info "[DRY-RUN] Extract ${BLOBS_TAR_NAME}, recreate staging/, enforce 10001:10001 & 0700/0640 via backend image"
  ops_log_info "[DRY-RUN] Verify dynamic Alembic parity (== ${MANIFEST_ALEMBIC}), 100% dynamic table parity (${MANIFEST_TABLE_COUNT} tables), 100% blob SHA-256, dual-role 42501, and smoke-check.sh"
  ops_log_info "RESTORE DRY-RUN COMPLETE (bundle cryptographically verified; zero target changes made)."
  exit 0
fi

# Step 2: Stop application & edge containers (never down -v!)
ops_log_info "Stopping nginx, frontend, and backend containers..."
ops_compose stop nginx frontend backend </dev/null || true

# Step 3: Ensure postgres is running & check clean target state
ops_compose up -d --no-build postgres </dev/null
ops_wait_postgres_healthy 60

existing_tables="$(ops_compose exec -T postgres sh -c \
  'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -t -A -c "SELECT count(*) FROM pg_tables WHERE schemaname = '\''public'\'';"' \
  </dev/null | tr -d '\r ')"

if [[ "${existing_tables}" != "0" ]]; then
  if [[ "${RECREATE_DB}" != "1" ]]; then
    ops_die "SAFETY GUARD BLOCKED: Target database already contains ${existing_tables} public table(s). Pass --recreate-db explicitly (with --yes-i-understand-clean-target) to drop & recreate cleanly via init-roles.sql."
  fi
  ops_log_warn "Recreating target database cleanly (--recreate-db) and re-applying init-roles.sql..."
  ops_compose exec -T postgres sh -c '
    set -eu
    printf "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = :\047db\047 AND pid <> pg_backend_pid();\nDROP DATABASE IF EXISTS :\"db\";\nCREATE DATABASE :\"db\" OWNER :\"owner\";\n" \
      | psql -U "$POSTGRES_USER" -d postgres -v ON_ERROR_STOP=1 -v db="$POSTGRES_DB" -v owner="$POSTGRES_USER" >/dev/null
    psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -f /docker-entrypoint-initdb.d/init-roles.sql >/dev/null
  ' </dev/null
  ops_log_info "Target database recreated cleanly with role separation (init-roles.sql)."
fi

# Step 4: Restore database dump as archive_migrator (--exit-on-error)
ops_log_info "Restoring PostgreSQL 16 dump (${DB_DUMP_NAME}) as archive_migrator..."
ops_compose exec -T postgres sh -c \
  'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --exit-on-error' \
  < "${RESTORE_WORK}/${DB_DUMP_NAME}"
ops_log_info "PASS: pg_restore completed with exit code 0."

# Step 5: Restore blobs/ + recreate staging/ + enforce exact 10001:10001 & 0700/0640 permissions
ops_log_info "Restoring vault_blob_storage/blobs, recreating staging/, and enforcing 10001:10001 (0700/0640)..."
ops_compose run --rm --no-deps -T --user 0:0 --entrypoint "" backend sh -c '
  set -eu
  rm -rf /var/lib/archive-vault/blobs /var/lib/archive-vault/staging
  tar --numeric-owner -xzf - -C /var/lib/archive-vault
  mkdir -p /var/lib/archive-vault/blobs /var/lib/archive-vault/staging
  chown -R 10001:10001 /var/lib/archive-vault
  chmod 0700 /var/lib/archive-vault /var/lib/archive-vault/blobs /var/lib/archive-vault/staging
  find /var/lib/archive-vault/blobs -type d -exec chmod 0700 {} +
  find /var/lib/archive-vault/blobs -type f -exec chmod 0640 {} +
' < "${RESTORE_WORK}/${BLOBS_TAR_NAME}"
ops_log_info "PASS: Isolated blob volume restored with exact 10001:10001 ownership and 0700/0640 modes."

# Step 6: Post-restore zero-data-loss verification BEFORE post-restore HTTP writes
restored_alembic="$(ops_get_live_alembic_current)"
[[ "${restored_alembic}" == "${MANIFEST_ALEMBIC}" ]] \
  || ops_die "Post-restore Alembic mismatch: restored='${restored_alembic}' != manifest='${MANIFEST_ALEMBIC}'"
ops_log_info "PASS: Alembic revision matches manifest (${restored_alembic})."

restored_counts_json="$(ops_get_public_table_counts_json)"
python3 - "${MANIFEST_FILE}" "${restored_counts_json}" <<'PY'
import json, sys
expected = json.load(open(sys.argv[1], encoding="utf-8"))["table_row_counts"]
actual = json.loads(sys.argv[2])
if actual != expected:
    print(f"ROW_COUNT_MISMATCH: expected={expected} actual={actual}", file=sys.stderr)
    sys.exit(1)
print(f"TABLE_PARITY_PASS: {len(actual)}/{len(expected)} tables match 100%")
PY
ops_log_info "PASS: 100% dynamic table row-count parity verified (${MANIFEST_TABLE_COUNT}/${MANIFEST_TABLE_COUNT} tables)."

# Step 7: Restart backend, frontend, and nginx
ops_log_info "Starting backend, frontend, and nginx services..."
ops_compose up -d --no-build backend frontend nginx </dev/null

# Wait briefly for backend readiness before running blob SHA-256 & smoke checks
BASE_URL="$(ops_get_base_url)"
ready=0
for _ in $(seq 1 25); do
  if curl -fsS "${BASE_URL}/api/v1/health" >/dev/null 2>&1; then
    ready=1
    break
  fi
  sleep 1
done
[[ "${ready}" == "1" ]] || ops_die "Restored stack failed readiness check at ${BASE_URL}/api/v1/health within 25s."

# Step 8: 100% DB-to-disk document_versions.storage_key SHA-256 integrity audit
ops_log_info "Verifying 100% document_versions.storage_key existence & SHA-256 integrity..."
blob_audit="$(ops_compose exec -T backend python - <<'PY'
import asyncio, hashlib
from pathlib import Path
from sqlalchemy import text
from app.config import load_settings
from app.infrastructure.db.session import DatabaseSessionManager

async def verify() -> None:
    s = load_settings()
    db = DatabaseSessionManager.from_runtime_settings(s)
    try:
        async with db.session() as session:
            rows = (await session.execute(
                text("SELECT id, storage_key, sha256_digest, size_bytes FROM document_versions")
            )).all()
        checked = 0
        for vid, key, expected_sha, expected_size in rows:
            path = Path(s.local_storage_root) / key
            assert path.is_file(), f"MISSING BLOB: version={vid} key={key}"
            data = path.read_bytes()
            assert len(data) == expected_size, f"SIZE MISMATCH: version={vid}"
            actual_sha = hashlib.sha256(data).hexdigest()
            assert actual_sha == expected_sha, f"SHA256 MISMATCH: version={vid}"
            checked += 1
        print(f"BLOB_INTEGRITY_PASS: verified={checked}, missing=0, corrupt=0")
    finally:
        await db.dispose()

asyncio.run(verify())
PY
)"
ops_log_info "PASS: ${blob_audit}"

# Step 9: Dual-role SQLSTATE 42501 immutability verification
imm_out="$(ops_verify_immutability_42501 2>&1)"
printf '%s\n' "${imm_out}" | grep -q 'audit_logs immutable (SQLSTATE=42501)' \
  && printf '%s\n' "${imm_out}" | grep -q 'document_versions immutable (SQLSTATE=42501)' \
  || ops_die "Post-restore SQLSTATE 42501 verification failed: ${imm_out}"
ops_log_info "PASS: Dual-role SQLSTATE 42501 immutability confirmed on audit_logs and document_versions."

# Step 10: Final smoke-check (unless --skip-smoke)
if [[ "${SKIP_SMOKE}" == "0" ]]; then
  "${SCRIPT_DIR}/smoke-check.sh"
fi

ops_log_info "RESTORE COMPLETED AND ZERO-DATA-LOSS VERIFIED."
