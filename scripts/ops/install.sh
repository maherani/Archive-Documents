#!/usr/bin/env bash
# Archive-Documents Ordered Clean Installer (Slice 12, T007)
# Automates DEPLOYMENT_RUNBOOK.md Section 4:
#   preflight -> build (or --offline) -> postgres healthy -> dynamic alembic upgrade head
#   -> backend -> frontend -> nginx -> bootstrap_super_admin -> masked set_user_password
#   -> smoke-check.sh
#
# Per clarified Q2=A: requires operator-prepared deploy/.env (0600) and never auto-mutates
# host firewall rules or silently writes credentials.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
# shellcheck source=_lib.sh
source "${SCRIPT_DIR}/_lib.sh"

OFFLINE_MODE=0
SKIP_PASSWORD_PROMPT=0
REQUIRE_FIREWALL=0

usage() {
  cat <<'EOF'
Usage: ./scripts/ops/install.sh [OPTIONS]

Perform an ordered, version-aware installation of Archive-Documents.
Requires an operator-prepared deploy/.env (chmod 0600) verified by preflight.sh.

Options:
  --dry-run                Preview all mutating steps without altering containers or DB
  --offline                Skip image builds and start containers with --no-build (air-gapped hosts)
  --skip-password-prompt   Skip interactive masked set_user_password prompt after bootstrap
  --require-firewall       Forward strict :8080 firewall gate to preflight.sh
  -h, --help               Show this help message and exit
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --dry-run)              OPS_DRY_RUN=1; shift ;;
    --offline)              OFFLINE_MODE=1; shift ;;
    --skip-password-prompt) SKIP_PASSWORD_PROMPT=1; shift ;;
    --require-firewall)     REQUIRE_FIREWALL=1; shift ;;
    -h|--help)              usage; exit 0 ;;
    *) printf 'ERROR: Unknown option: %s\n' "$1" >&2; usage >&2; exit 2 ;;
  esac
done

ops_init_logging "install"
ops_log_info "Starting Archive-Documents installation (git=$(ops_get_git_commit), backend=$(ops_get_backend_version), frontend=$(ops_get_frontend_version), dry_run=${OPS_DRY_RUN}, offline=${OFFLINE_MODE})"
ops_log_info "Log file: ${OPS_LOG_FILE}"

# Step 1: Mandatory pre-flight check (read-only)
pf_args=()
if [[ "${REQUIRE_FIREWALL}" == "1" ]]; then
  pf_args+=(--require-firewall)
fi
ops_log_info "Running mandatory pre-flight verification..."
"${SCRIPT_DIR}/preflight.sh" ${pf_args[@]+"${pf_args[@]}"}

# Step 2: Build backend & frontend images (unless --offline)
up_extra=()
if [[ "${OFFLINE_MODE}" == "1" ]]; then
  ops_log_info "Offline mode enabled: skipping image build (using pre-loaded local images via --no-build)"
  up_extra+=(--no-build)
else
  ops_run_mutating "Build backend and frontend images" ops_compose build backend frontend
fi

# Step 3: Start PostgreSQL 16 first and wait until healthy
ops_run_mutating "Start postgres service" ops_compose up -d ${up_extra[@]+"${up_extra[@]}"} postgres
if [[ "${OPS_DRY_RUN}" == "0" ]]; then
  ops_wait_postgres_healthy 60
  ops_log_info "PostgreSQL 16 service is healthy."
else
  ops_log_info "[DRY-RUN] Wait up to 60s for postgres healthcheck"
fi

# Step 4: Apply Alembic migrations dynamically to single linear head
if [[ "${OPS_DRY_RUN}" == "0" ]]; then
  target_head="$(ops_get_target_alembic_head)"
  ops_log_info "Resolved dynamic target Alembic head: ${target_head}"
fi
ops_run_mutating "Apply Alembic migrations to head (DATABASE_MIGRATION_URL)" \
  ops_compose run --rm --no-deps -T backend alembic upgrade head
if [[ "${OPS_DRY_RUN}" == "0" ]]; then
  live_current="$(ops_get_live_alembic_current)"
  [[ "${live_current}" == "${target_head}" ]] \
    || ops_die "Post-migration Alembic head mismatch: current='${live_current}' != target='${target_head}'"
  ops_log_info "Verified Alembic revision at head: ${live_current}"
fi

# Step 5: Start backend, frontend, and nginx in strict order
ops_run_mutating "Start backend service"  ops_compose up -d ${up_extra[@]+"${up_extra[@]}"} backend
ops_run_mutating "Start frontend service" ops_compose up -d ${up_extra[@]+"${up_extra[@]}"} frontend
ops_run_mutating "Start nginx edge proxy" ops_compose up -d ${up_extra[@]+"${up_extra[@]}"} nginx

# Step 6: Idempotent audited Super Admin bootstrap (zero password in .env)
ops_run_mutating "Bootstrap initial Super Admin (idempotent)" \
  ops_compose exec -T backend python -m app.cli.bootstrap_super_admin

# Step 7: Audited interactive masked password provisioning (must_change_password=True)
sa_username="$(ops_get_env_value "BOOTSTRAP_SUPER_ADMIN_USERNAME" "${ARCHIVE_ENV_FILE}" 2>/dev/null || true)"
sa_username="${sa_username:-superadmin}"
if [[ "${SKIP_PASSWORD_PROMPT}" == "1" ]]; then
  ops_log_info "Skipping interactive password prompt (--skip-password-prompt). Provision manually via:"
  ops_log_info "  docker compose --env-file deploy/.env -f deploy/docker-compose.yml exec -it backend python -m app.cli.set_user_password --username ${sa_username}"
elif [[ "${OPS_DRY_RUN}" == "1" ]]; then
  ops_log_info "[DRY-RUN] Prompt interactively via audited CLI: python -m app.cli.set_user_password --username ${sa_username}"
elif [[ -t 0 ]]; then
  ops_log_info "Launching interactive masked password setup for Super Admin '${sa_username}' (must_change_password=True)..."
  ops_compose exec -it backend python -m app.cli.set_user_password --username "${sa_username}"
else
  ops_log_warn "Non-interactive stdin detected; skipping set_user_password prompt. Run interactively:"
  ops_log_warn "  docker compose --env-file deploy/.env -f deploy/docker-compose.yml exec -it backend python -m app.cli.set_user_password --username ${sa_username}"
fi

# Step 8: Post-install smoke verification
if [[ "${OPS_DRY_RUN}" == "1" ]]; then
  ops_log_info "[DRY-RUN] Run post-install verification: ${SCRIPT_DIR}/smoke-check.sh"
  ops_log_info "INSTALL DRY-RUN COMPLETE (zero changes made)."
else
  ops_log_info "Running post-install smoke-check..."
  "${SCRIPT_DIR}/smoke-check.sh"
  ops_log_info "INSTALLATION COMPLETED AND VERIFIED SUCCESSFULLY."
fi
