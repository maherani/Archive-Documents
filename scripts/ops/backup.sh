#!/usr/bin/env bash
# Archive-Documents Consistent Encrypted Backup Script (Slice 12, T009)
# Implements BACKUP_AND_RESTORE.md (Q2 & Q3):
#   - Nightly quiesced maintenance snapshot (brief backend pause with trap auto-resume)
#   - PostgreSQL 16 custom dump (--format=custom --compress=6) as archive_migrator
#   - GNU tar --numeric-owner of vault_blob_storage/blobs via backend image (excluding staging/)
#   - Dynamic pg_tables row-count manifest.json + inner SHA256SUMS
#   - OpenSSL aes-256-cbc -pbkdf2 -iter 600000 -salt encryption (off-repo key file)
#   - Outer SHA256SUMS + optional --offhost SSH/rsync transfer with remote checksum verify

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
# shellcheck source=_lib.sh
source "${SCRIPT_DIR}/_lib.sh"

KEY_FILE="${ARCHIVE_BACKUP_KEY_FILE:-}"
OUTPUT_DIR=""
LABEL="nightly"
OFFHOST=0
REMOTE_TARGET=""
SSH_KEY=""
SKIP_HEALTH_CHECK=0

usage() {
  cat <<'EOF'
Usage: ./scripts/ops/backup.sh --key-file <path> [OPTIONS]

Create a consistent, encrypted, integrity-verified dual-volume backup bundle
(PostgreSQL 16 + vault_blob_storage/blobs, excluding staging/).

Required:
  --key-file <path>            Path to off-repo OpenSSL passphrase file (chmod 0600)
                               (or set ARCHIVE_BACKUP_KEY_FILE)

Options:
  --output-dir <path>          Out-of-repo base directory for bundles
                               (default: /var/backups/archive-documents or ~/archive-documents-backups)
  --label <tag>                Backup label (default: nightly; e.g. pre-upgrade, manual)
  --offhost                    Transfer encrypted bundle & SHA256SUMS via SSH/rsync and verify remotely
  --remote-target <u@h:/dir>   Remote SSH/rsync destination base directory (required with --offhost)
  --ssh-key <path>             SSH private key for off-host transfer (chmod 0600, outside repo)
  --skip-health-check          Skip HTTP /api/v1/health wait after restarting backend
  --dry-run                    Preview all actions without pausing backend or writing backup files
  -h, --help                   Show this help message and exit
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --key-file)          [[ $# -ge 2 ]] || ops_die "--key-file requires a value"; KEY_FILE="$2"; shift 2 ;;
    --output-dir)        [[ $# -ge 2 ]] || ops_die "--output-dir requires a value"; OUTPUT_DIR="$2"; shift 2 ;;
    --label)             [[ $# -ge 2 ]] || ops_die "--label requires a value"; LABEL="$2"; shift 2 ;;
    --offhost)           OFFHOST=1; shift ;;
    --remote-target)     [[ $# -ge 2 ]] || ops_die "--remote-target requires a value"; REMOTE_TARGET="$2"; shift 2 ;;
    --ssh-key)           [[ $# -ge 2 ]] || ops_die "--ssh-key requires a value"; SSH_KEY="$2"; shift 2 ;;
    --skip-health-check) SKIP_HEALTH_CHECK=1; shift ;;
    --dry-run)           OPS_DRY_RUN=1; shift ;;
    -h|--help)           usage; exit 0 ;;
    *) printf 'ERROR: Unknown option: %s\n' "$1" >&2; usage >&2; exit 2 ;;
  esac
done

ops_init_logging "backup"

# Validate label format (alphanumeric, hyphen, underscore only)
if [[ ! "${LABEL}" =~ ^[A-Za-z0-9_-]{1,40}$ ]]; then
  ops_die "Invalid --label '${LABEL}' (allowed: 1-40 alphanumeric, hyphen, underscore characters)."
fi

# Resolve and validate output directory strictly outside Git repository
if [[ -z "${OUTPUT_DIR}" ]]; then
  OUTPUT_DIR="$(ops_default_backup_dir)"
fi
ops_assert_outside_repo "${OUTPUT_DIR}" "--output-dir"

# Validate encryption key file (must exist, be outside Git repo, and have 0600/0400 mode)
[[ -n "${KEY_FILE}" ]] || ops_die "Missing required --key-file <path> (or ARCHIVE_BACKUP_KEY_FILE)."
ops_assert_outside_repo "${KEY_FILE}" "--key-file"
ops_require_file_mode_0600 "${KEY_FILE}" "OpenSSL encryption key file"

# Validate off-host parameters if enabled
if [[ "${OFFHOST}" == "1" ]]; then
  ops_require_cmd ssh
  ops_require_cmd rsync
  [[ -n "${REMOTE_TARGET}" ]] || ops_die "--offhost requires --remote-target <user@host:/dir>"
  [[ "${REMOTE_TARGET}" == *:* ]] || ops_die "--remote-target must have format user@host:/path"
  [[ -n "${SSH_KEY}" ]] || ops_die "--offhost requires --ssh-key <path>"
  ops_assert_outside_repo "${SSH_KEY}" "--ssh-key"
  ops_require_file_mode_0600 "${SSH_KEY}" "SSH transfer key"
fi

for cmd in docker openssl tar gzip sha256sum python3; do
  ops_require_cmd "${cmd}"
done

TS="$(date -u +%Y%m%dT%H%M%SZ)"
GIT_SHA="$(ops_get_git_commit)"
BE_VER="$(ops_get_backend_version)"
FE_VER="$(ops_get_frontend_version)"
OUT_BUNDLE_DIR="${OUTPUT_DIR}/bundles/${TS}_${LABEL}"
ENC_FILE="${OUT_BUNDLE_DIR}/archive_bundle_${TS}.tar.gz.enc"

ops_log_info "Starting consistent backup (label=${LABEL}, ts=${TS}, git=${GIT_SHA}, backend=${BE_VER}, frontend=${FE_VER}, dry_run=${OPS_DRY_RUN})"
ops_log_info "Log file: ${OPS_LOG_FILE}"

if [[ "${OPS_DRY_RUN}" == "1" ]]; then
  ops_log_info "[DRY-RUN] Verify postgres service health"
  ops_log_info "[DRY-RUN] Create out-of-repo staging & bundle dirs under ${OUTPUT_DIR} (mode 0700)"
  ops_log_info "[DRY-RUN] Quiesce backend service (with unconditional trap auto-restart)"
  ops_log_info "[DRY-RUN] Dump PostgreSQL via pg_dump --format=custom --compress=6 as archive_migrator -> db_${TS}.dump"
  ops_log_info "[DRY-RUN] Archive /var/lib/archive-vault/blobs via backend GNU tar --numeric-owner (excluding staging/) -> blobs_${TS}.tar.gz"
  ops_log_info "[DRY-RUN] Collect dynamic public table row counts (pg_tables) & Alembic revision -> manifest_${TS}.json + inner SHA256SUMS"
  ops_log_info "[DRY-RUN] Restart backend immediately and verify /api/v1/health"
  ops_log_info "[DRY-RUN] Encrypt bundle via OpenSSL aes-256-cbc -pbkdf2 -iter 600000 -salt -> ${ENC_FILE} + outer SHA256SUMS (0600)"
  ops_log_info "[DRY-RUN] Remove unencrypted staging workspace"
  if [[ "${OFFHOST}" == "1" ]]; then
    ops_log_info "[DRY-RUN] Transfer ${ENC_FILE} and SHA256SUMS via SSH/rsync to ${REMOTE_TARGET}/${TS}_${LABEL}/ and verify remote SHA256SUMS"
  fi
  ops_log_info "BACKUP DRY-RUN COMPLETE (zero changes made)."
  exit 0
fi

# Ensure postgres is healthy before starting quiesce window
ops_wait_postgres_healthy 20

mkdir -p "${OUTPUT_DIR}" "${OUT_BUNDLE_DIR}"
chmod 0700 "${OUTPUT_DIR}" "${OUT_BUNDLE_DIR}"
WORK_DIR="$(mktemp -d "${OUTPUT_DIR}/staging-${TS}-XXXXXX")"
chmod 0700 "${WORK_DIR}"

BACKEND_WAS_RUNNING=0
if _ops_backend_is_running; then
  BACKEND_WAS_RUNNING=1
fi
BACKEND_PAUSED=0

cleanup_on_exit() {
  local exit_code=$?
  if [[ "${BACKEND_PAUSED}" == "1" && "${BACKEND_WAS_RUNNING}" == "1" ]]; then
    ops_log_warn "Trap invoked: resuming backend service to guarantee availability..."
    ops_compose start backend </dev/null >/dev/null 2>&1 || true
    BACKEND_PAUSED=0
  fi
  if [[ -n "${WORK_DIR:-}" && -d "${WORK_DIR}" ]]; then
    rm -rf "${WORK_DIR}"
  fi
  return "${exit_code}"
}
trap cleanup_on_exit EXIT INT TERM

# Step 1: Brief quiesced pause of backend (postgres stays running on internal_net)
if [[ "${BACKEND_WAS_RUNNING}" == "1" ]]; then
  ops_log_info "Pausing backend briefly for atomic dual-volume snapshot..."
  ops_compose stop backend </dev/null
  BACKEND_PAUSED=1
else
  ops_log_warn "Backend container was already stopped; proceeding with consistent snapshot."
fi

# Step 2: PostgreSQL 16 custom dump as archive_migrator
ops_log_info "Dumping PostgreSQL 16 database (custom format, compress=6)..."
ops_compose exec -T postgres sh -c \
  'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom --compress=6 --no-password' \
  </dev/null > "${WORK_DIR}/db_${TS}.dump"
chmod 0600 "${WORK_DIR}/db_${TS}.dump"
[[ -s "${WORK_DIR}/db_${TS}.dump" ]] || ops_die "PostgreSQL dump produced an empty file."

# Step 3: Archive blobs/ using backend image's GNU tar --numeric-owner (excluding staging/)
ops_log_info "Archiving vault_blob_storage/blobs (GNU tar --numeric-owner, excluding staging/)..."
ops_compose run --rm --no-deps -T --entrypoint "" backend \
  tar --numeric-owner -czf - -C /var/lib/archive-vault blobs \
  </dev/null > "${WORK_DIR}/blobs_${TS}.tar.gz"
chmod 0600 "${WORK_DIR}/blobs_${TS}.tar.gz"

# Guarantee staging/ did not leak into blobs archive
tar_listing="$(tar -tzf "${WORK_DIR}/blobs_${TS}.tar.gz")"
if printf '%s\n' "${tar_listing}" | grep -qE '(^|/)staging(/|$)'; then
  ops_die "SAFETY CHECK FAILED: staging/ directory leaked into blobs archive!"
fi
BLOB_FILE_COUNT="$(printf '%s\n' "${tar_listing}" | awk 'NF && !/\/$/' | wc -l | tr -d ' ')"

# Step 4: Collect dynamic point-in-time metadata BEFORE restarting backend
ALEMBIC_REV="$(ops_get_live_alembic_current)"
[[ -n "${ALEMBIC_REV}" ]] || ops_die "Could not determine live Alembic revision during backup."
ROW_COUNTS_JSON="$(ops_get_public_table_counts_json)"

# Step 5: Resume backend immediately
if [[ "${BACKEND_WAS_RUNNING}" == "1" ]]; then
  ops_log_info "Resuming backend service..."
  ops_compose start backend </dev/null
  BACKEND_PAUSED=0
fi

# Wait briefly for backend health if running & not skipped
if [[ "${BACKEND_WAS_RUNNING}" == "1" && "${SKIP_HEALTH_CHECK}" == "0" ]]; then
  BASE_URL="$(ops_get_base_url)"
  health_ok=0
  for _ in $(seq 1 25); do
    if curl -fsS "${BASE_URL}/api/v1/health" >/dev/null 2>&1; then
      health_ok=1
      break
    fi
    sleep 1
  done
  if [[ "${health_ok}" == "1" ]]; then
    ops_log_info "Backend resumed cleanly (${BASE_URL}/api/v1/health -> 200)."
  else
    ops_log_warn "Backend restarted, but ${BASE_URL}/api/v1/health did not respond 200 within 25s (inspect logs)."
  fi
fi

# Step 6: Generate manifest_<TS>.json and inner SHA256SUMS
TS="${TS}" LABEL="${LABEL}" GIT_SHA="${GIT_SHA}" BE_VER="${BE_VER}" FE_VER="${FE_VER}" \
ALEMBIC_REV="${ALEMBIC_REV}" BLOB_FILE_COUNT="${BLOB_FILE_COUNT}" ROW_COUNTS_JSON="${ROW_COUNTS_JSON}" \
python3 - <<'PY' > "${WORK_DIR}/manifest_${TS}.json"
import json, os

manifest = {
    "timestamp_utc": os.environ["TS"],
    "label": os.environ["LABEL"],
    "git_commit": os.environ["GIT_SHA"],
    "backend_version": os.environ["BE_VER"],
    "frontend_version": os.environ["FE_VER"],
    "alembic_revision": os.environ["ALEMBIC_REV"],
    "backup_mode": "quiesced_maintenance_snapshot",
    "artifacts": {
        "database_dump": f"db_{os.environ['TS']}.dump",
        "blobs_archive": f"blobs_{os.environ['TS']}.tar.gz",
    },
    "blob_file_count": int(os.environ["BLOB_FILE_COUNT"]),
    "table_row_counts": json.loads(os.environ["ROW_COUNTS_JSON"]),
}
print(json.dumps(manifest, indent=2, sort_keys=True))
PY
chmod 0600 "${WORK_DIR}/manifest_${TS}.json"

(
  cd "${WORK_DIR}"
  sha256sum "db_${TS}.dump" "blobs_${TS}.tar.gz" "manifest_${TS}.json" > SHA256SUMS
  chmod 0600 SHA256SUMS
  sha256sum -c SHA256SUMS >/dev/null
)
ops_log_info "Inner SHA256SUMS generated and verified (alembic=${ALEMBIC_REV}, blobs=${BLOB_FILE_COUNT})."

# Step 7: Package & encrypt via OpenSSL aes-256-cbc -pbkdf2 -iter 600000 -salt
tar -cf "${WORK_DIR}/archive_bundle_${TS}.tar" -C "${WORK_DIR}" \
  "db_${TS}.dump" "blobs_${TS}.tar.gz" "manifest_${TS}.json" SHA256SUMS

gzip -c "${WORK_DIR}/archive_bundle_${TS}.tar" \
  | openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt \
      -pass "file:${KEY_FILE}" \
      -out "${ENC_FILE}"
chmod 0600 "${ENC_FILE}"

(
  cd "${OUT_BUNDLE_DIR}"
  sha256sum "$(basename "${ENC_FILE}")" > SHA256SUMS
  chmod 0600 SHA256SUMS
  sha256sum -c SHA256SUMS >/dev/null
)
OUTER_SHA256="$(awk '{print $1}' "${OUT_BUNDLE_DIR}/SHA256SUMS")"
ops_log_info "Encrypted bundle verified: ${ENC_FILE} (sha256=${OUTER_SHA256})"

# Remove unencrypted staging workspace immediately
rm -rf "${WORK_DIR}"
WORK_DIR=""

# Step 8: Optional off-host SSH/rsync transfer with mandatory remote SHA256SUMS verification
if [[ "${OFFHOST}" == "1" ]]; then
  remote_host="${REMOTE_TARGET%%:*}"
  remote_base="${REMOTE_TARGET#*:}"
  remote_dest="${remote_base%/}/${TS}_${LABEL}"
  ops_log_info "Transferring encrypted bundle off-host via SSH/rsync to ${remote_host}:${remote_dest}..."
  ssh -i "${SSH_KEY}" -o BatchMode=yes -o StrictHostKeyChecking=accept-new \
    "${remote_host}" "mkdir -p '${remote_dest}' && chmod 0700 '${remote_dest}'"
  rsync -avz --chmod=F600 -e "ssh -i ${SSH_KEY} -o BatchMode=yes" \
    "${ENC_FILE}" "${OUT_BUNDLE_DIR}/SHA256SUMS" \
    "${remote_host}:${remote_dest}/"
  ssh -i "${SSH_KEY}" -o BatchMode=yes \
    "${remote_host}" "cd '${remote_dest}' && sha256sum -c SHA256SUMS"
  ops_log_info "Off-host transfer and remote SHA256SUMS verification PASSED."
fi

ops_log_info "BACKUP_BUNDLE_DIR=${OUT_BUNDLE_DIR}"
ops_log_info "BACKUP_BUNDLE_PATH=${ENC_FILE}"
ops_log_info "BACKUP_BUNDLE_SHA256=${OUTER_SHA256}"
ops_log_info "BACKUP_ALEMBIC_REV=${ALEMBIC_REV}"
ops_log_info "BACKUP COMPLETED SUCCESSFULLY."
