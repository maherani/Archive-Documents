#!/usr/bin/env bash
# Archive-Documents Smoke & Integrity Verification Script (Slice 12, T006)
# Default mode is strictly ZERO-DB-WRITE (safe for live production verification).
# Dynamic version-aware checks: resolves expected OpenAPI counts from checked-out
# contract and expected Alembic head from `alembic heads` (zero hardcoded constants).

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
# shellcheck source=_lib.sh
source "${SCRIPT_DIR}/_lib.sh"

VERIFY_AUTH_DENIAL=0
VERIFY_IMMUTABILITY=0

usage() {
  cat <<'EOF'
Usage: ./scripts/ops/smoke-check.sh [OPTIONS]

Verify running Archive-Documents stack health, security headers, dynamic OpenAPI
contract parity, dynamic Alembic head continuity, and 10001:10001 storage ownership.

Default mode performs strictly ZERO writes to PostgreSQL (safe on live stacks).

Options:
  --verify-auth-denial   Also probe unauthenticated 401 Default Deny & fail-closed
                         external JWT rejection (writes AUTH_FAILURE audit entries)
  --verify-immutability  Also verify SQLSTATE 42501 immutability on audit_logs &
                         document_versions under both migration and runtime roles
  -h, --help             Show this help message and exit

Environment overrides:
  ARCHIVE_BASE_URL          Target edge HTTP URL (default: http://127.0.0.1:<NGINX_HTTP_PORT>)
  ARCHIVE_ENV_FILE          Path to runtime .env file (default: deploy/.env)
  ARCHIVE_COMPOSE_PROJECT   Optional Compose project isolation name
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --verify-auth-denial)  VERIFY_AUTH_DENIAL=1; shift ;;
    --verify-immutability) VERIFY_IMMUTABILITY=1; shift ;;
    -h|--help) usage; exit 0 ;;
    *) printf 'ERROR: Unknown option: %s\n' "$1" >&2; usage >&2; exit 2 ;;
  esac
done

ops_init_logging "smoke-check"
BASE_URL="$(ops_get_base_url)"

ops_log_info "Starting smoke-check against ${BASE_URL} (git=$(ops_get_git_commit), backend=$(ops_get_backend_version), frontend=$(ops_get_frontend_version))"
ops_log_info "Log file: ${OPS_LOG_FILE}"

# 1. Verify all 4 containers are running and postgres is healthy
for svc in postgres backend frontend nginx; do
  cid="$(ops_compose ps -q --status running "${svc}" 2>/dev/null || true)"
  [[ -n "${cid}" ]] || ops_die "Service '${svc}' is not running."
done
ops_wait_postgres_healthy 10
ops_log_info "PASS: All 4 isolated services running (postgres healthy)"

# 2. Verify GET / returns 200 and mandatory offline security headers
root_headers="$(curl -fsS -D - -o /dev/null "${BASE_URL}/" | tr -d '\r')"
printf '%s\n' "${root_headers}" | grep -qE '^HTTP/[0-9.]+ 200 ' || ops_die "GET / did not return HTTP 200"
printf '%s\n' "${root_headers}" | grep -iq '^X-Content-Type-Options: nosniff$' || ops_die "Missing header X-Content-Type-Options: nosniff"
printf '%s\n' "${root_headers}" | grep -iq '^X-Frame-Options: DENY$' || ops_die "Missing header X-Frame-Options: DENY"
printf '%s\n' "${root_headers}" | grep -iq '^Referrer-Policy: no-referrer$' || ops_die "Missing header Referrer-Policy: no-referrer"
printf '%s\n' "${root_headers}" | grep -iq "^Content-Security-Policy:.*default-src 'self'.*frame-ancestors 'none'" || ops_die "Missing strict offline Content-Security-Policy header"
ops_log_info "PASS: GET / returned 200 with required offline security headers"

# 3. Verify GET /api/v1/health returns 200 {"status":"ok"}
health_body="$(curl -fsS "${BASE_URL}/api/v1/health")"
python3 -c 'import json,sys; d=json.loads(sys.argv[1]); assert d.get("status") == "ok", d' "${health_body}" \
  || ops_die "GET /api/v1/health payload invalid: ${health_body}"
ops_log_info "PASS: GET /api/v1/health returned 200 {\"status\":\"ok\"}"

# 4. Dynamic OpenAPI contract parity inside backend container (zero hardcoded counts)
IFS=' ' read -r exp_paths exp_ops <<< "$(ops_get_expected_openapi_counts)"
live_openapi="$(ops_compose exec -T backend python -c '
import json, urllib.request
with urllib.request.urlopen("http://127.0.0.1:8000/openapi.json", timeout=5) as r:
    doc = json.loads(r.read().decode())
paths = doc.get("paths", {})
methods = {"get", "put", "post", "delete", "options", "head", "patch", "trace"}
ops = sum(1 for p in paths.values() if isinstance(p, dict) for k in p if k.lower() in methods)
print(f"{len(paths)} {ops}")
' </dev/null | tr -d '\r')"
IFS=' ' read -r live_paths live_ops <<< "${live_openapi}"
if [[ "${live_paths}" != "${exp_paths}" || "${live_ops}" != "${exp_ops}" ]]; then
  ops_die "OpenAPI parity mismatch: live=(${live_paths} paths / ${live_ops} ops) != contract=(${exp_paths} paths / ${exp_ops} ops)"
fi
ops_log_info "PASS: Live OpenAPI matches repo contract dynamically (${live_paths} paths / ${live_ops} operations)"

# 5. Dynamic Alembic head continuity (zero hardcoded revision IDs)
target_head="$(ops_get_target_alembic_head)"
live_current="$(ops_get_live_alembic_current)"
if [[ -z "${live_current}" || "${live_current}" != "${target_head}" ]]; then
  ops_die "Alembic revision mismatch: live='${live_current}' != target_head='${target_head}'"
fi
ops_log_info "PASS: Dynamic Alembic continuity verified (${live_current} == head)"

# 6. Isolated storage ownership & modes (10001:10001, 0700)
stat_out="$(ops_compose exec -T backend stat -c '%a %u:%g %n' \
  /var/lib/archive-vault /var/lib/archive-vault/blobs /var/lib/archive-vault/staging </dev/null)"
printf '%s\n' "${stat_out}" | grep -q '^700 10001:10001 /var/lib/archive-vault$' \
  && printf '%s\n' "${stat_out}" | grep -q '^700 10001:10001 /var/lib/archive-vault/blobs$' \
  && printf '%s\n' "${stat_out}" | grep -q '^700 10001:10001 /var/lib/archive-vault/staging$' \
  || ops_die "Isolated storage ownership/mode check failed: ${stat_out}"
ops_log_info "PASS: Isolated storage verified (700 10001:10001 on root, blobs, staging)"

# 7. Optional opt-in Default Deny & Fail-Closed external JWT probes
if [[ "${VERIFY_AUTH_DENIAL}" == "1" ]]; then
  for ep in /api/v1/me /api/v1/folders /api/v1/folders/tree /api/v1/admin/audit-logs; do
    code="$(curl -sS -o /dev/null -w '%{http_code}' "${BASE_URL}${ep}")"
    [[ "${code}" == "401" ]] || ops_die "Default Deny failed on ${ep}: expected 401, got ${code}"
  done
  ext_code="$(curl -sS -o /dev/null -w '%{http_code}' -H 'Authorization: Bearer invalid.external.jwt' "${BASE_URL}/api/v1/me")"
  [[ "${ext_code}" == "401" ]] || ops_die "Fail-closed external JWT probe failed: expected 401, got ${ext_code}"
  ops_log_info "PASS: Default Deny (401 on 4 protected endpoints) and fail-closed external JWT verified"
fi

# 8. Optional opt-in dual-role SQLSTATE 42501 immutability verification
if [[ "${VERIFY_IMMUTABILITY}" == "1" ]]; then
  imm_out="$(ops_verify_immutability_42501 2>&1)"
  printf '%s\n' "${imm_out}" | grep -q 'audit_logs immutable (SQLSTATE=42501)' \
    && printf '%s\n' "${imm_out}" | grep -q 'document_versions immutable (SQLSTATE=42501)' \
    || ops_die "Immutability 42501 verification failed: ${imm_out}"
  ops_log_info "PASS: Dual-role SQLSTATE 42501 immutability verified on audit_logs and document_versions"
fi

ops_log_info "SMOKE-CHECK PASSED."
