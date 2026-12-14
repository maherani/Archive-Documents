#!/usr/bin/env bash
# Archive-Documents Version-Aware Upgrade & Safe Guided Rollback Orchestrator (Slice 12, T013)
# Implements DEPLOYMENT_RUNBOOK.md Section 7, DRP.md Scenario 4, and clarified Q3=A:
#   - Mandatory preflight.sh check & mandatory pre-upgrade encrypted backup (backup.sh)
#   - Dynamic version & Alembic schema-delta detection (zero hardcoded revision IDs)
#   - Ordered service stop, conditional `alembic upgrade head`, ordered restart & smoke-check.sh
#   - Out-of-repo JSON upgrade journal (0600)
#   - Fail-safe Guided Rollback on error: halts nginx/frontend/backend immediately (never down -v,
#     never blind alembic downgrade) and prints deterministic Branch A or Branch B commands
#   - Explicit operator-invoked Branch A code-only rollback (`--rollback-branch-a --to-ref <ref>`)

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
# shellcheck source=_lib.sh
source "${SCRIPT_DIR}/_lib.sh"

PREFLIGHT_SCRIPT="${ARCHIVE_PREFLIGHT_SCRIPT:-${SCRIPT_DIR}/preflight.sh}"
BACKUP_SCRIPT="${ARCHIVE_BACKUP_SCRIPT:-${SCRIPT_DIR}/backup.sh}"
SMOKE_SCRIPT="${ARCHIVE_SMOKE_CHECK_SCRIPT:-${SCRIPT_DIR}/smoke-check.sh}"

KEY_FILE="${ARCHIVE_BACKUP_KEY_FILE:-}"
BACKUP_DIR=""
OFFLINE_MODE=0
REQUIRE_FIREWALL=0
ROLLBACK_BRANCH_A=0
ROLLBACK_TO_REF=""

usage() {
  cat <<'EOF'
Usage:
  Upgrade mode:
    ./scripts/ops/upgrade.sh --key-file <path> [OPTIONS]

  Explicit Branch A (code/image-only) rollback mode:
    ./scripts/ops/upgrade.sh --rollback-branch-a --to-ref <git-ref> [--offline] [--dry-run]

Perform a version-aware upgrade of Archive-Documents with mandatory pre-upgrade
encrypted backup, automatic Alembic schema-delta detection, out-of-repo JSON
journaling, post-upgrade smoke verification, and safe guided Branch A/B rollback.

Options:
  --key-file <path>       Off-repo OpenSSL passphrase file (chmod 0600) for mandatory
                          pre-upgrade backup (or set ARCHIVE_BACKUP_KEY_FILE)
  --backup-dir <path>     Out-of-repo base directory for pre-upgrade backup bundle
  --offline               Skip image builds and start containers with --no-build
  --require-firewall      Forward strict :8080 firewall gate to preflight.sh
  --rollback-branch-a     Execute explicit code/image-only rollback (Branch A) to --to-ref
  --to-ref <git-ref>      Target stable Git commit or tag for --rollback-branch-a
  --dry-run               Preview planned upgrade or rollback steps without modifying state
  -h, --help              Show this help message and exit
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --key-file)          [[ $# -ge 2 ]] || ops_die "--key-file requires a value"; KEY_FILE="$2"; shift 2 ;;
    --backup-dir)        [[ $# -ge 2 ]] || ops_die "--backup-dir requires a value"; BACKUP_DIR="$2"; shift 2 ;;
    --offline)           OFFLINE_MODE=1; shift ;;
    --require-firewall)  REQUIRE_FIREWALL=1; shift ;;
    --rollback-branch-a) ROLLBACK_BRANCH_A=1; shift ;;
    --to-ref)            [[ $# -ge 2 ]] || ops_die "--to-ref requires a value"; ROLLBACK_TO_REF="$2"; shift 2 ;;
    --dry-run)           OPS_DRY_RUN=1; shift ;;
    -h|--help)           usage; exit 0 ;;
    *) printf 'ERROR: Unknown option: %s\n' "$1" >&2; usage >&2; exit 2 ;;
  esac
done

ops_init_logging "upgrade"

# Resolve target Alembic head specifically from a one-shot container of the TARGET backend image
# (never exec into an older already-running backend container during an upgrade).
resolve_target_image_alembic_head() {
  local raw
  raw="$(ops_compose run --rm --no-deps -T backend alembic heads </dev/null 2>/dev/null | tr -d '\r')"
  local -a heads=()
  local line rev
  while IFS= read -r line; do
    line="${line#"${line%%[![:space:]]*}"}"
    [[ -z "${line}" ]] && continue
    [[ "${line}" == INFO* || "${line}" == WARN* ]] && continue
    rev="${line%% *}"
    [[ -n "${rev}" ]] && heads+=("${rev}")
  done <<< "${raw}"

  if [[ "${#heads[@]}" -eq 0 ]]; then
    ops_die "Failed to resolve target image Alembic head dynamically (0 heads returned)."
  fi
  if [[ "${#heads[@]}" -gt 1 ]]; then
    ops_die "FAIL-CLOSED: Divergent Alembic heads in target image (${heads[*]}). Resolve before upgrading."
  fi
  printf '%s\n' "${heads[0]}"
}

write_upgrade_journal() {
  local journal_file="$1"
  shift
  python3 - "${journal_file}" "$@" <<'PY'
import json, sys
(
    journal_file,
    upgrade_id,
    started_at,
    completed_at,
    pre_commit,
    post_commit,
    be_ver,
    fe_ver,
    pre_alembic,
    target_alembic,
    schema_changed,
    bundle_dir,
    bundle_sha,
    outcome,
    failure_stage,
    rollback_branch,
) = sys.argv[1:17]
record = {
    "upgrade_id": upgrade_id,
    "started_at_utc": started_at,
    "completed_at_utc": completed_at,
    "pre_git_commit": pre_commit,
    "post_git_commit": post_commit,
    "backend_version": be_ver,
    "frontend_version": fe_ver,
    "pre_alembic_revision": pre_alembic,
    "target_alembic_head": target_alembic,
    "schema_changed": (schema_changed == "true"),
    "pre_upgrade_bundle_dir": bundle_dir,
    "pre_upgrade_bundle_sha256": bundle_sha,
    "outcome": outcome,
    "failure_stage": failure_stage or None,
    "recommended_rollback_branch": rollback_branch or None,
}
with open(journal_file, "w", encoding="utf-8") as fh:
    json.dump(record, fh, indent=2, sort_keys=True)
    fh.write("\n")
PY
  chmod 0600 "${journal_file}"
}

# ===========================================================================
# MODE A: Explicit Operator-Invoked Branch A Rollback (Code/Image-Only)
# ===========================================================================
if [[ "${ROLLBACK_BRANCH_A}" == "1" ]]; then
  [[ -n "${ROLLBACK_TO_REF}" ]] || ops_die "--rollback-branch-a requires --to-ref <git-ref>."
  ops_require_cmd git
  ops_require_cmd docker

  resolved_target_sha="$(git -C "${REPO_ROOT}" rev-parse --short --verify "${ROLLBACK_TO_REF}^{commit}" 2>/dev/null || true)"
  [[ -n "${resolved_target_sha}" ]] || ops_die "Target Git ref '${ROLLBACK_TO_REF}' does not resolve to a valid commit."

  ops_log_info "Starting explicit Branch A code-only rollback to ${ROLLBACK_TO_REF} (${resolved_target_sha}, offline=${OFFLINE_MODE}, dry_run=${OPS_DRY_RUN})"
  ops_log_info "Log file: ${OPS_LOG_FILE}"

  if [[ "${OPS_DRY_RUN}" == "1" ]]; then
    ops_log_info "[DRY-RUN] Verify clean tracked working tree before git checkout"
    ops_log_info "[DRY-RUN] Stop nginx, frontend, and backend (postgres & persistent volumes untouched; NEVER down -v)"
    ops_log_info "[DRY-RUN] git -C ${REPO_ROOT} checkout ${ROLLBACK_TO_REF} (${resolved_target_sha})"
    if [[ "${OFFLINE_MODE}" == "1" ]]; then
      ops_log_info "[DRY-RUN] Offline mode: skip build (assume pre-loaded images for ${resolved_target_sha})"
    else
      ops_log_info "[DRY-RUN] Rebuild backend and frontend images for ${resolved_target_sha}"
    fi
    ops_log_info "[DRY-RUN] Verify live alembic current matches target image alembic head (fail closed to Branch B if schema differs)"
    ops_log_info "[DRY-RUN] Start backend, frontend, and nginx in order and execute smoke-check.sh"
    ops_log_info "BRANCH A ROLLBACK DRY-RUN COMPLETE (zero changes made)."
    exit 0
  fi

  if [[ -n "$(git -C "${REPO_ROOT}" diff --name-only)" ]]; then
    ops_die "Working tree has uncommitted modifications; stash or resolve tracked edits before Branch A checkout."
  fi

  ops_log_info "Stopping nginx, frontend, and backend (volumes preserved untouched)..."
  ops_compose stop nginx frontend backend </dev/null || true

  ops_log_info "Checking out target ref ${ROLLBACK_TO_REF} (${resolved_target_sha})..."
  git -C "${REPO_ROOT}" checkout "${ROLLBACK_TO_REF}"

  up_extra=()
  if [[ "${OFFLINE_MODE}" == "1" ]]; then
    up_extra+=(--no-build)
  else
    ops_log_info "Building backend and frontend images for ${resolved_target_sha}..."
    ops_compose build backend frontend </dev/null
  fi

  ops_wait_postgres_healthy 30
  live_rev="$(ops_get_live_alembic_current)"
  target_rev="$(resolve_target_image_alembic_head)"
  if [[ "${live_rev}" != "${target_rev}" ]]; then
    ops_die "SAFETY GUARD BLOCKED: Live DB revision (${live_rev}) != target ref Alembic head (${target_rev}). Branch A code-only rollback is unsafe; use Branch B restore.sh with your pre-upgrade backup bundle!"
  fi

  ops_compose up -d ${up_extra[@]+"${up_extra[@]}"} --no-deps backend </dev/null
  ops_compose up -d ${up_extra[@]+"${up_extra[@]}"} --no-deps frontend </dev/null
  ops_compose up -d ${up_extra[@]+"${up_extra[@]}"} --no-deps nginx </dev/null

  BASE_URL="$(ops_get_base_url)"
  ready=0
  for _ in $(seq 1 25); do
    if curl -fsS "${BASE_URL}/api/v1/health" >/dev/null 2>&1; then
      ready=1
      break
    fi
    sleep 1
  done
  [[ "${ready}" == "1" ]] || ops_die "Branch A rollback health readiness timed out at ${BASE_URL}/api/v1/health."

  "${SMOKE_SCRIPT}"
  ops_log_info "BRANCH A ROLLBACK TO ${resolved_target_sha} COMPLETED AND VERIFIED."
  exit 0
fi

# ===========================================================================
# MODE B: Standard Version-Aware Upgrade with Mandatory Pre-Upgrade Backup
# ===========================================================================
STARTED_AT="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
UPGRADE_ID="upg_$(date -u +%Y%m%dT%H%M%SZ)_$$"

# Resolve and guard out-of-repo backup & journal directories
if [[ -z "${BACKUP_DIR}" ]]; then
  BACKUP_DIR="$(ops_default_backup_dir)"
fi
ops_assert_outside_repo "${BACKUP_DIR}" "--backup-dir"

JOURNAL_DIR="$(ops_default_journal_dir)"
ops_assert_outside_repo "${JOURNAL_DIR}" "ARCHIVE_JOURNAL_DIR"
mkdir -p "${JOURNAL_DIR}"
chmod 0700 "${JOURNAL_DIR}"
JOURNAL_FILE="${JOURNAL_DIR}/${UPGRADE_ID}.json"

# Fail-closed guard: mandatory --key-file for pre-upgrade encrypted backup
[[ -n "${KEY_FILE}" ]] || ops_die "FAIL-CLOSED: Mandatory pre-upgrade encrypted backup requires --key-file <path> (or ARCHIVE_BACKUP_KEY_FILE)."
ops_assert_outside_repo "${KEY_FILE}" "--key-file"
ops_require_file_mode_0600 "${KEY_FILE}" "OpenSSL encryption key file"

PRE_GIT_SHA="$(ops_get_git_commit)"
BE_VER="$(ops_get_backend_version)"
FE_VER="$(ops_get_frontend_version)"

ops_log_info "Starting version-aware upgrade (id=${UPGRADE_ID}, git=${PRE_GIT_SHA}, backend=${BE_VER}, frontend=${FE_VER}, offline=${OFFLINE_MODE}, dry_run=${OPS_DRY_RUN})"
ops_log_info "Log file: ${OPS_LOG_FILE}"
ops_log_info "Journal file: ${JOURNAL_FILE}"

# Step 1: Mandatory pre-flight check
pf_args=()
if [[ "${REQUIRE_FIREWALL}" == "1" ]]; then
  pf_args+=(--require-firewall)
fi
ops_log_info "Running mandatory pre-flight verification..."
"${PREFLIGHT_SCRIPT}" ${pf_args[@]+"${pf_args[@]}"}

# Step 2: Capture live pre-upgrade Alembic revision
PRE_ALEMBIC_REV=""
if ops_compose ps -q --status running postgres </dev/null 2>/dev/null | grep -q .; then
  ops_wait_postgres_healthy 20
  PRE_ALEMBIC_REV="$(ops_get_live_alembic_current)"
fi
ops_log_info "Captured pre-upgrade baseline: git=${PRE_GIT_SHA}, live_alembic='${PRE_ALEMBIC_REV:-<uninitialized>}'"

# Step 3: Dry-run preview path (strictly zero state mutations, zero container/volume creation)
if [[ "${OPS_DRY_RUN}" == "1" ]]; then
  target_preview="$(ops_get_repo_alembic_head)"
  schema_preview="false"
  if [[ -n "${PRE_ALEMBIC_REV}" && "${PRE_ALEMBIC_REV}" != "${target_preview}" ]]; then
    schema_preview="true"
  fi
  ops_log_info "[DRY-RUN] Target Alembic head preview: ${target_preview} (schema_changed=${schema_preview})"
  ops_log_info "[DRY-RUN] Execute mandatory pre-upgrade encrypted backup:"
  "${BACKUP_SCRIPT}" --key-file "${KEY_FILE}" --output-dir "${BACKUP_DIR}" --label "pre-upgrade" --dry-run
  if [[ "${OFFLINE_MODE}" == "1" ]]; then
    ops_log_info "[DRY-RUN] Offline mode: skip image build (use pre-loaded images with --no-build)"
  else
    ops_log_info "[DRY-RUN] Build updated backend and frontend images: ops_compose build backend frontend"
  fi
  ops_log_info "[DRY-RUN] Stop nginx, frontend, and backend (postgres & persistent volumes untouched)"
  if [[ "${schema_preview}" == "true" ]]; then
    ops_log_info "[DRY-RUN] Apply Alembic migrations (${PRE_ALEMBIC_REV} -> ${target_preview}): ops_compose run --rm --no-deps -T backend alembic upgrade head"
  else
    ops_log_info "[DRY-RUN] Re-check target image Alembic head after build and apply alembic upgrade head ONLY if head != ${PRE_ALEMBIC_REV:-<none>}"
  fi
  ops_log_info "[DRY-RUN] Start backend -> frontend -> nginx in strict order"
  ops_log_info "[DRY-RUN] Run post-upgrade verification: ${SMOKE_SCRIPT}"
  ops_log_info "[DRY-RUN] Persist upgrade journal at ${JOURNAL_FILE} (on any failure: halt nginx/frontend/backend & emit Branch A/B guided rollback)"
  ops_log_info "UPGRADE DRY-RUN COMPLETE (zero changes made)."
  exit 0
fi

# Step 4: Mandatory pre-upgrade consistent encrypted backup (Q2/Q3)
ops_log_info "Executing mandatory pre-upgrade consistent encrypted backup..."
backup_out="$("${BACKUP_SCRIPT}" --key-file "${KEY_FILE}" --output-dir "${BACKUP_DIR}" --label "pre-upgrade")"
printf '%s\n' "${backup_out}"

PRE_BUNDLE_DIR=""
PRE_BUNDLE_SHA=""
while IFS= read -r line; do
  if [[ "${line}" == *BACKUP_BUNDLE_DIR=* ]]; then
    PRE_BUNDLE_DIR="${line##*BACKUP_BUNDLE_DIR=}"
  elif [[ "${line}" == *BACKUP_BUNDLE_SHA256=* ]]; then
    PRE_BUNDLE_SHA="${line##*BACKUP_BUNDLE_SHA256=}"
  fi
done <<< "${backup_out}"
[[ -n "${PRE_BUNDLE_DIR}" && -d "${PRE_BUNDLE_DIR}" ]] || ops_die "Pre-upgrade backup did not emit a valid BACKUP_BUNDLE_DIR."
ops_log_info "Pre-upgrade backup secured: dir=${PRE_BUNDLE_DIR}, sha256=${PRE_BUNDLE_SHA}"

# Step 5: Build updated images (unless --offline)
up_extra=()
if [[ "${OFFLINE_MODE}" == "1" ]]; then
  ops_log_info "Offline mode enabled: skipping image build (--no-build)."
  up_extra+=(--no-build)
else
  ops_log_info "Building updated backend and frontend images..."
  ops_compose build backend frontend </dev/null
fi

# Step 6: Dynamic schema-delta detection from the TARGET backend image
TARGET_ALEMBIC_HEAD="$(resolve_target_image_alembic_head)"
SCHEMA_CHANGED="false"
if [[ "${PRE_ALEMBIC_REV}" != "${TARGET_ALEMBIC_HEAD}" ]]; then
  SCHEMA_CHANGED="true"
  ops_log_info "Schema migration delta detected: '${PRE_ALEMBIC_REV:-<none>}' -> '${TARGET_ALEMBIC_HEAD}' (SCHEMA_CHANGED=true)"
else
  ops_log_info "No schema migration delta detected: '${PRE_ALEMBIC_REV}' == '${TARGET_ALEMBIC_HEAD}' (SCHEMA_CHANGED=false)"
fi

# Guided Rollback failure handler (Q3=A: halt traffic immediately, preserve volumes, emit deterministic commands)
handle_upgrade_failure() {
  local stage="$1"
  local branch="BRANCH_A"
  if [[ "${SCHEMA_CHANGED}" == "true" ]]; then
    branch="BRANCH_B"
  fi

  ops_log_error "UPGRADE FAILED at stage '${stage}'. Halting nginx, frontend, and backend immediately to protect archival integrity..."
  ops_compose stop nginx frontend backend </dev/null >/dev/null 2>&1 || true

  local failed_at
  failed_at="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  write_upgrade_journal \
    "${JOURNAL_FILE}" "${UPGRADE_ID}" "${STARTED_AT}" "${failed_at}" \
    "${PRE_GIT_SHA}" "$(ops_get_git_commit)" "${BE_VER}" "${FE_VER}" \
    "${PRE_ALEMBIC_REV}" "${TARGET_ALEMBIC_HEAD}" "${SCHEMA_CHANGED}" \
    "${PRE_BUNDLE_DIR}" "${PRE_BUNDLE_SHA}" "FAILED" "${stage}" "${branch}"

  ops_log_error "Upgrade failure journal written to: ${JOURNAL_FILE}"
  ops_log_error "========================================================================="
  if [[ "${branch}" == "BRANCH_A" ]]; then
    ops_log_error "GUIDED ROLLBACK REQUIRED: BRANCH A (Code/Image-Only — No Schema Change)"
    ops_log_error "Edge & application containers are STOPPED; postgres & persistent volumes are intact."
    ops_log_error "DO NOT run 'docker compose down -v'."
    ops_log_error "Execute to restore the previous release cleanly:"
    ops_log_error "  ./scripts/ops/upgrade.sh --rollback-branch-a --to-ref ${PRE_GIT_SHA}$( [[ "${OFFLINE_MODE}" == "1" ]] && printf ' --offline' )"
  else
    ops_log_error "GUIDED ROLLBACK REQUIRED: BRANCH B (Schema-Aware Point-in-Time Restore)"
    ops_log_error "Edge & application containers are STOPPED; postgres & persistent volumes are intact."
    ops_log_error "DO NOT run 'docker compose down -v' and DO NOT run blind 'alembic downgrade' (42501 triggers)."
    ops_log_error "Execute step-by-step using your verified pre-upgrade backup bundle:"
    ops_log_error "  1. git checkout ${PRE_GIT_SHA}"
    ops_log_error "  2. ./scripts/ops/restore.sh --bundle '${PRE_BUNDLE_DIR}' --key-file '${KEY_FILE}' --yes-i-understand-clean-target --recreate-db"
  fi
  ops_log_error "========================================================================="
  exit 1
}

# Step 7: Controlled service stop, conditional Alembic migration, and ordered restart
ops_log_info "Stopping nginx, frontend, and backend for controlled cutover..."
ops_compose stop nginx frontend backend </dev/null || true
ops_compose up -d ${up_extra[@]+"${up_extra[@]}"} postgres </dev/null
ops_wait_postgres_healthy 60

if [[ "${SCHEMA_CHANGED}" == "true" ]]; then
  ops_log_info "Applying Alembic migrations (${PRE_ALEMBIC_REV:-<none>} -> ${TARGET_ALEMBIC_HEAD})..."
  if ! ops_compose run --rm --no-deps -T backend alembic upgrade head </dev/null; then
    handle_upgrade_failure "alembic_upgrade_head"
  fi
  post_rev="$(ops_get_live_alembic_current)"
  if [[ "${post_rev}" != "${TARGET_ALEMBIC_HEAD}" ]]; then
    ops_log_error "Post-migration Alembic mismatch: current='${post_rev}' != target='${TARGET_ALEMBIC_HEAD}'"
    handle_upgrade_failure "alembic_verify_head"
  fi
  ops_log_info "PASS: Database migrated cleanly to ${post_rev}."
fi

ops_log_info "Starting upgraded backend, frontend, and nginx services in order..."
if ! ops_compose up -d ${up_extra[@]+"${up_extra[@]}"} --no-deps backend </dev/null; then
  handle_upgrade_failure "start_backend"
fi
if ! ops_compose up -d ${up_extra[@]+"${up_extra[@]}"} --no-deps frontend </dev/null; then
  handle_upgrade_failure "start_frontend"
fi
if ! ops_compose up -d ${up_extra[@]+"${up_extra[@]}"} --no-deps nginx </dev/null; then
  handle_upgrade_failure "start_nginx"
fi

# Wait briefly for backend HTTP readiness before smoke-check
BASE_URL="$(ops_get_base_url)"
ready=0
for _ in $(seq 1 25); do
  if curl -fsS "${BASE_URL}/api/v1/health" >/dev/null 2>&1; then
    ready=1
    break
  fi
  sleep 1
done
if [[ "${ready}" != "1" ]]; then
  ops_log_error "Upgraded stack failed readiness check at ${BASE_URL}/api/v1/health within 25s."
  handle_upgrade_failure "health_readiness"
fi

# Step 8: Mandatory post-upgrade smoke verification
ops_log_info "Executing mandatory post-upgrade smoke-check..."
if ! "${SMOKE_SCRIPT}"; then
  handle_upgrade_failure "post_upgrade_smoke_check"
fi

# Step 9: Persist SUCCEEDED upgrade journal
COMPLETED_AT="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
POST_GIT_SHA="$(ops_get_git_commit)"
write_upgrade_journal \
  "${JOURNAL_FILE}" "${UPGRADE_ID}" "${STARTED_AT}" "${COMPLETED_AT}" \
  "${PRE_GIT_SHA}" "${POST_GIT_SHA}" "${BE_VER}" "${FE_VER}" \
  "${PRE_ALEMBIC_REV}" "${TARGET_ALEMBIC_HEAD}" "${SCHEMA_CHANGED}" \
  "${PRE_BUNDLE_DIR}" "${PRE_BUNDLE_SHA}" "SUCCEEDED" "" ""

ops_log_info "UPGRADE_JOURNAL_FILE=${JOURNAL_FILE}"
ops_log_info "UPGRADE COMPLETED AND VERIFIED SUCCESSFULLY (schema_changed=${SCHEMA_CHANGED}, alembic=${TARGET_ALEMBIC_HEAD})."
