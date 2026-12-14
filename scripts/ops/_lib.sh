# Archive-Documents Shared Operator Lifecycle Library (Slice 12, T002)
# Must be sourced by scripts/ops/*.sh — NEVER executed directly.
#
# Guarantees:
# - Strict execution semantics (`set -euo pipefail`, safe IFS, `umask 077`)
# - Out-of-repo timestamped logging with automatic secret-pattern redaction
# - Universal `--dry-run` wrapper (`ops_run_mutating`) for mutating operations
# - Dynamic version-aware discovery (Git SHA/ref, package versions, single linear
#   Alembic head, PostgreSQL public tables, OpenAPI contract counts) with ZERO
#   hardcoded migration IDs, table lists, or contract counts
# - Hard safety guards blocking in-repo backup/log paths, `docker compose down -v`,
#   volume pruning, and destructive SQL against `audit_logs` / `document_versions`

if [[ "${BASH_SOURCE[0]}" == "$0" ]]; then
  printf 'ERROR: %s is a shared library and must be sourced, not executed directly.\n' "${BASH_SOURCE[0]}" >&2
  exit 1
fi

if [[ "${_ARCHIVE_OPS_LIB_LOADED:-0}" == "1" ]]; then
  return 0
fi
_ARCHIVE_OPS_LIB_LOADED=1

set -euo pipefail
IFS=$'\n\t'
umask 077

# ---------------------------------------------------------------------------
# Repository & Runtime Path Resolution (Overridable for Isolated Drills)
# ---------------------------------------------------------------------------
OPS_SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
REPO_ROOT="$(cd "${OPS_SCRIPT_DIR}/../.." && pwd -P)"

ARCHIVE_ENV_FILE="${ARCHIVE_ENV_FILE:-${REPO_ROOT}/deploy/.env}"
ARCHIVE_ENV_EXAMPLE="${ARCHIVE_ENV_EXAMPLE:-${REPO_ROOT}/deploy/.env.example}"
ARCHIVE_COMPOSE_FILE="${ARCHIVE_COMPOSE_FILE:-${REPO_ROOT}/deploy/docker-compose.yml}"
ARCHIVE_COMPOSE_PROJECT="${ARCHIVE_COMPOSE_PROJECT:-}"
ARCHIVE_OPENAPI_CONTRACT="${ARCHIVE_OPENAPI_CONTRACT:-${REPO_ROOT}/specs/001-core-archival-vault/contracts/openapi.yaml}"

OPS_DRY_RUN="${OPS_DRY_RUN:-0}"
OPS_LOG_FILE="${OPS_LOG_FILE:-}"
OPS_CURRENT_SCRIPT="${OPS_CURRENT_SCRIPT:-ops}"

# ---------------------------------------------------------------------------
# Path Canonicalization & Out-of-Repo Safety Guard
# ---------------------------------------------------------------------------
ops_realpath() {
  local target="$1"
  python3 -c 'import os, sys; print(os.path.realpath(sys.argv[1]))' "${target}"
}

ops_assert_outside_repo() {
  local target="$1"
  local label="${2:-path}"
  if [[ -z "${target}" ]]; then
    printf 'ERROR: %s must not be empty.\n' "${label}" >&2
    return 1
  fi
  local resolved_repo resolved_target
  resolved_repo="$(ops_realpath "${REPO_ROOT}")"
  resolved_target="$(ops_realpath "${target}")"
  if [[ "${resolved_target}" == "${resolved_repo}" || "${resolved_target}" == "${resolved_repo}/"* ]]; then
    printf 'ERROR: Refusing %s inside Git repository (%s). Use a restricted path outside %s.\n' \
      "${label}" "${resolved_target}" "${resolved_repo}" >&2
    return 1
  fi
}

ops_default_log_dir() {
  if [[ -n "${ARCHIVE_LOG_DIR:-}" ]]; then
    printf '%s\n' "${ARCHIVE_LOG_DIR}"
    return 0
  fi
  if [[ -d /var/log/archive-documents-ops && -w /var/log/archive-documents-ops ]]; then
    printf '%s\n' "/var/log/archive-documents-ops"
  elif [[ -w /var/log ]]; then
    printf '%s\n' "/var/log/archive-documents-ops"
  else
    printf '%s\n' "${XDG_STATE_HOME:-${HOME}/.local/state}/archive-documents-ops/logs"
  fi
}

ops_default_backup_dir() {
  if [[ -n "${ARCHIVE_BACKUP_DIR:-}" ]]; then
    printf '%s\n' "${ARCHIVE_BACKUP_DIR}"
    return 0
  fi
  if [[ -d /var/backups/archive-documents && -w /var/backups/archive-documents ]]; then
    printf '%s\n' "/var/backups/archive-documents"
  elif [[ -w /var/backups ]]; then
    printf '%s\n' "/var/backups/archive-documents"
  else
    printf '%s\n' "${HOME}/archive-documents-backups"
  fi
}

ops_default_journal_dir() {
  if [[ -n "${ARCHIVE_JOURNAL_DIR:-}" ]]; then
    printf '%s\n' "${ARCHIVE_JOURNAL_DIR}"
  else
    printf '%s/upgrades\n' "$(ops_default_log_dir)"
  fi
}

# ---------------------------------------------------------------------------
# Secret Redaction & Out-of-Repo Timestamped Logging
# ---------------------------------------------------------------------------
ops_redact_text() {
  python3 -c '
import re, sys
text = sys.stdin.read()
patterns = [
    (r"-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----", "[REDACTED]"),
    (r"\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b", "[REDACTED]"),
    (r"(?i)\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{6,}", r"\1 [REDACTED]"),
    (r"(?im)\b(Authorization|Cookie|Set-Cookie)\s*[:=]\s*[^\r\n;,\"\x27}]+", r"\1: [REDACTED]"),
    (r"(?i)(postgresql(?:\+[a-z0-9_]+)?://[^:/\s@]+:)([^@\s\x27\"`]+)(@)", r"\1[REDACTED]\3"),
    (r"(?i)\b([A-Z0-9_]*(?:PASSWORD|PASSWD|SECRET|TOKEN|API_KEY|PASSPHRASE))\s*[:=]\s*([^\s,;\x27\"}]+)", r"\1=[REDACTED]"),
    (r"scrypt\$v=\d+\$[^\s,;\x27\"]+", "[REDACTED]"),
    (r"\bavs_[A-Za-z0-9_-]{8,}\b", "[REDACTED]"),
]
for pat, repl in patterns:
    text = re.sub(pat, repl, text)
sys.stdout.write(text)
'
}

ops_init_logging() {
  local script_name="${1:-ops}"
  OPS_CURRENT_SCRIPT="${script_name}"
  local log_dir
  log_dir="$(ops_default_log_dir)"
  ops_assert_outside_repo "${log_dir}" "ARCHIVE_LOG_DIR"
  mkdir -p "${log_dir}"
  chmod 0700 "${log_dir}"
  local ts
  ts="$(date -u +%Y%m%dT%H%M%SZ)"
  OPS_LOG_FILE="${log_dir}/${script_name}_${ts}_$$.log"
  : > "${OPS_LOG_FILE}"
  chmod 0600 "${OPS_LOG_FILE}"
}

_ops_emit_log() {
  local level="$1"
  shift
  local IFS=' '
  local raw_msg="$*"
  local safe_msg
  safe_msg="$(printf '%s' "${raw_msg}" | ops_redact_text)"
  local line
  line="[$(date -u +%Y-%m-%dT%H:%M:%SZ)] [${OPS_CURRENT_SCRIPT}] [${level}] ${safe_msg}"
  if [[ -n "${OPS_LOG_FILE}" ]]; then
    printf '%s\n' "${line}" >> "${OPS_LOG_FILE}"
  fi
  if [[ "${level}" == "ERROR" ]]; then
    printf '%s\n' "${line}" >&2
  else
    printf '%s\n' "${line}"
  fi
}

ops_log_info()  { _ops_emit_log "INFO"  "$*"; }
ops_log_warn()  { _ops_emit_log "WARN"  "$*"; }
ops_log_error() { _ops_emit_log "ERROR" "$*"; }

ops_die() {
  ops_log_error "$*"
  exit 1
}

# ---------------------------------------------------------------------------
# Hard Safety Guards
# ---------------------------------------------------------------------------
ops_require_cmd() {
  local cmd="$1"
  command -v "${cmd}" >/dev/null 2>&1 || ops_die "Required command not found on host: ${cmd}"
}

ops_require_file_mode_0600() {
  local file_path="$1"
  local label="${2:-file}"
  [[ -f "${file_path}" ]] || ops_die "Missing required ${label}: ${file_path}"
  local mode
  mode="$(stat -c '%a' "${file_path}")"
  if [[ "${mode}" != "600" && "${mode}" != "400" ]]; then
    ops_die "Insecure permissions on ${label} (${file_path}): mode=${mode} (expected 600 or 400). Run: chmod 0600 '${file_path}'"
  fi
}

ops_forbid_destructive_compose() {
  local has_down=0
  local has_vol_flag=0
  local prev=""
  local arg
  for arg in "$@"; do
    case "${arg}" in
      down) has_down=1 ;;
      -v|--volumes|-*v*)
        if [[ "${arg}" == -* && "${arg}" != --* || "${arg}" == "--volumes" ]]; then
          has_vol_flag=1
        fi
        ;;
    esac
    if [[ "${prev}" == "volume" && ( "${arg}" == "prune" || "${arg}" == "rm" ) ]]; then
      ops_die "SAFETY GUARD BLOCKED: Destructive Docker volume command ('volume ${arg}') is prohibited."
    fi
    if [[ "${prev}" == "system" && "${arg}" == "prune" ]]; then
      ops_die "SAFETY GUARD BLOCKED: 'docker system prune' is prohibited in operator scripts."
    fi
    prev="${arg}"
  done
  if [[ "${has_down}" == "1" && "${has_vol_flag}" == "1" ]]; then
    ops_die "SAFETY GUARD BLOCKED: 'docker compose down -v / --volumes' is strictly prohibited to protect persistent archival volumes."
  fi
}

ops_assert_no_forbidden_sql() {
  local sql="$1"
  if python3 -c '
import re, sys
sql = sys.argv[1]
if re.search(r"(?is)\b(?:truncate(?:\s+table)?|delete\s+from|drop\s+table(?:\s+if\s+exists)?)\s+(?:only\s+)?(?:public\.)?(audit_logs|document_versions)\b", sql):
    sys.exit(1)
if re.search(r"(?is)\b(disable\s+trigger|drop\s+trigger)\b.*(audit_logs|document_versions|immutable)", sql):
    sys.exit(1)
' "${sql}"; then
    return 0
  else
    ops_die "SAFETY GUARD BLOCKED: Destructive SQL targeting immutable audit_logs/document_versions or immutability triggers is strictly prohibited."
  fi
}

# ---------------------------------------------------------------------------
# Compose Wrapper & Universal --dry-run Execution Wrapper
# ---------------------------------------------------------------------------
ops_compose() {
  ops_forbid_destructive_compose "$@"
  local -a cmd=(docker compose)
  if [[ -n "${ARCHIVE_COMPOSE_PROJECT}" ]]; then
    cmd+=(-p "${ARCHIVE_COMPOSE_PROJECT}")
  fi
  if [[ -r "${ARCHIVE_ENV_FILE}" ]]; then
    cmd+=(--env-file "${ARCHIVE_ENV_FILE}")
  fi
  cmd+=(-f "${ARCHIVE_COMPOSE_FILE}")
  cmd+=("$@")
  "${cmd[@]}"
}

ops_run_mutating() {
  local description="$1"
  shift
  if [[ "${OPS_DRY_RUN}" == "1" ]]; then
    local IFS=' '
    ops_log_info "[DRY-RUN] ${description}: $*"
    return 0
  fi
  ops_log_info "[EXEC] ${description}"
  "$@"
}

# ---------------------------------------------------------------------------
# Safe In-Memory .env Reader (Never sources untrusted files into Bash)
# ---------------------------------------------------------------------------
ops_get_env_value() {
  local key="$1"
  local env_file="${2:-${ARCHIVE_ENV_FILE}}"
  [[ -r "${env_file}" ]] || return 1
  python3 -c '
import sys
target_key, path = sys.argv[1], sys.argv[2]
val = None
with open(path, encoding="utf-8") as fh:
    for raw in fh:
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        k = k.strip()
        if k.startswith("export "):
            k = k[len("export "):].strip()
        if k != target_key:
            continue
        v = v.strip()
        if len(v) >= 2 and ((v[0] == v[-1] == "\"") or (v[0] == v[-1] == "\x27")):
            v = v[1:-1]
        val = v
if val is None:
    sys.exit(1)
sys.stdout.write(val)
' "${key}" "${env_file}"
}

ops_get_base_url() {
  if [[ -n "${ARCHIVE_BASE_URL:-}" ]]; then
    printf '%s\n' "${ARCHIVE_BASE_URL%/}"
    return 0
  fi
  local port=""
  port="$(ops_get_env_value "NGINX_HTTP_PORT" "${ARCHIVE_ENV_FILE}" 2>/dev/null || true)"
  port="${port:-8080}"
  printf 'http://127.0.0.1:%s\n' "${port}"
}

# ---------------------------------------------------------------------------
# Version-Aware Dynamic Introspection (Zero Hardcoded Version Constants)
# ---------------------------------------------------------------------------
ops_get_git_commit() {
  git -C "${REPO_ROOT}" rev-parse --short HEAD 2>/dev/null || printf 'unknown\n'
}

ops_get_git_ref() {
  git -C "${REPO_ROOT}" describe --tags --always 2>/dev/null || ops_get_git_commit
}

ops_get_backend_version() {
  python3 -c '
import re, sys
path = sys.argv[1]
try:
    import tomllib
    with open(path, "rb") as fh:
        data = tomllib.load(fh)
    print(data["project"]["version"])
except Exception:
    txt = open(path, encoding="utf-8").read()
    m = re.search(r"(?m)^version\s*=\s*\"([^\"]+)\"", txt)
    print(m.group(1) if m else "unknown")
' "${REPO_ROOT}/backend/pyproject.toml"
}

ops_get_frontend_version() {
  python3 -c '
import json, sys
with open(sys.argv[1], encoding="utf-8") as fh:
    print(json.load(fh).get("version", "unknown"))
' "${REPO_ROOT}/frontend/package.json"
}

ops_get_expected_openapi_counts() {
  [[ -r "${ARCHIVE_OPENAPI_CONTRACT}" ]] || ops_die "OpenAPI contract file not readable: ${ARCHIVE_OPENAPI_CONTRACT}"
  python3 -c '
import re, sys
path = sys.argv[1]
methods = {"get", "put", "post", "delete", "options", "head", "patch", "trace"}
try:
    import yaml
    with open(path, encoding="utf-8") as fh:
        doc = yaml.safe_load(fh)
    paths = doc.get("paths", {}) or {}
    ops = sum(1 for p in paths.values() if isinstance(p, dict) for k in p if k.lower() in methods)
    print(f"{len(paths)} {ops}")
except ImportError:
    in_paths = False
    path_count = 0
    op_count = 0
    with open(path, encoding="utf-8") as fh:
        for raw in fh:
            if raw.startswith("paths:"):
                in_paths = True
                continue
            if in_paths and raw and not raw[0].isspace() and not raw.startswith("#"):
                break
            if not in_paths:
                continue
            if re.match(r"^  /[^:\s]+:\s*$", raw):
                path_count += 1
            else:
                m = re.match(r"^    ([a-zA-Z]+):\s*$", raw)
                if m and m.group(1).lower() in methods:
                    op_count += 1
    print(f"{path_count} {op_count}")
' "${ARCHIVE_OPENAPI_CONTRACT}"
}

_ops_backend_is_running() {
  local cid
  cid="$(ops_compose ps -q --status running backend 2>/dev/null || true)"
  [[ -n "${cid}" ]]
}

_ops_run_alembic_cmd() {
  if _ops_backend_is_running; then
    ops_compose exec -T backend alembic "$@" </dev/null
  else
    ops_compose run --rm --no-deps -T backend alembic "$@" </dev/null
  fi
}

ops_get_repo_alembic_head() {
  # Pure read-only static AST resolution of the checked-out repository's linear Alembic head.
  # Never invokes Docker, never builds images, never creates volumes (100% safe in --dry-run).
  local versions_dir="${REPO_ROOT}/backend/alembic/versions"
  [[ -d "${versions_dir}" ]] || ops_die "Alembic versions directory not found: ${versions_dir}"
  python3 - "${versions_dir}" <<'PY'
import ast, pathlib, sys

versions_dir = pathlib.Path(sys.argv[1])
revs: set[str] = set()
parents: set[str] = set()

for py_file in sorted(versions_dir.glob("*.py")):
    if py_file.name == "__init__.py":
        continue
    tree = ast.parse(py_file.read_text(encoding="utf-8"), filename=str(py_file))
    rev = None
    down = None
    for node in tree.body:
        target_name = None
        value_node = None
        if isinstance(node, ast.Assign) and len(node.targets) == 1 and isinstance(node.targets[0], ast.Name):
            target_name, value_node = node.targets[0].id, node.value
        elif isinstance(node, ast.AnnAssign) and isinstance(node.target, ast.Name) and node.value is not None:
            target_name, value_node = node.target.id, node.value
        if target_name == "revision":
            rev = ast.literal_eval(value_node)
        elif target_name == "down_revision":
            down = ast.literal_eval(value_node)
    if not isinstance(rev, str) or not rev.strip():
        continue
    revs.add(rev.strip())
    if isinstance(down, str) and down.strip():
        parents.add(down.strip())
    elif isinstance(down, (tuple, list)):
        for item in down:
            if isinstance(item, str) and item.strip():
                parents.add(item.strip())

heads = sorted(revs - parents)
if len(heads) == 0:
    print("ERROR: 0 Alembic heads found in repository", file=sys.stderr)
    sys.exit(1)
if len(heads) > 1:
    print(f"ERROR: Divergent Alembic heads in repository: {', '.join(heads)}", file=sys.stderr)
    sys.exit(1)
print(heads[0])
PY
}

ops_get_target_alembic_head() {
  local raw
  raw="$(_ops_run_alembic_cmd heads 2>/dev/null | tr -d '\r')"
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
    ops_die "Failed to resolve target Alembic head dynamically (0 heads returned)."
  fi
  if [[ "${#heads[@]}" -gt 1 ]]; then
    ops_die "FAIL-CLOSED: Divergent Alembic heads detected (${heads[*]}). Resolve branch heads before migrating."
  fi
  printf '%s\n' "${heads[0]}"
}

ops_get_live_alembic_current() {
  local raw
  raw="$(_ops_run_alembic_cmd current 2>/dev/null | tr -d '\r' || true)"
  local line rev=""
  while IFS= read -r line; do
    line="${line#"${line%%[![:space:]]*}"}"
    [[ -z "${line}" ]] && continue
    [[ "${line}" == INFO* || "${line}" == WARN* ]] && continue
    rev="${line%% *}"
  done <<< "${raw}"
  printf '%s\n' "${rev}"
}

ops_get_public_table_counts_json() {
  # Dynamically discovers EVERY public application table (excluding alembic_version)
  # so future slices adding tables are automatically inventoried & verified.
  ops_compose exec -T postgres sh -c '
    psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -t -A -v ON_ERROR_STOP=1 -c "
      SELECT COALESCE(json_object_agg(tbl, cnt ORDER BY tbl), '\''{}'\''::json)
      FROM (
        SELECT tablename AS tbl,
               (xpath(
                 '\''/row/cnt/text()'\'',
                 query_to_xml(
                   format('\''SELECT count(*) AS cnt FROM %I.%I'\'', schemaname, tablename),
                   false,
                   true,
                   '\'''\''
                 )
               ))[1]::text::bigint AS cnt
        FROM pg_tables
        WHERE schemaname = '\''public'\''
          AND tablename <> '\''alembic_version'\''
      ) s;
    "
  ' </dev/null | tr -d '\r'
}

ops_wait_postgres_healthy() {
  local timeout_sec="${1:-60}"
  local elapsed=0
  while (( elapsed < timeout_sec )); do
    if ops_compose exec -T postgres sh -c 'pg_isready -U "$POSTGRES_USER" -d "$POSTGRES_DB"' </dev/null >/dev/null 2>&1; then
      return 0
    fi
    sleep 1
    elapsed=$((elapsed + 1))
  done
  ops_die "Timed out waiting ${timeout_sec}s for postgres service to become ready."
}

ops_verify_immutability_42501() {
  # Proves SQLSTATE 42501 rejection on audit_logs & document_versions under BOTH
  # migration and least-privilege runtime roles without deleting any rows.
  ops_compose exec -T postgres sh -c '
    set -eu
    for role_pair in "${POSTGRES_USER}:${POSTGRES_PASSWORD}" "${POSTGRES_RUNTIME_USER}:${POSTGRES_RUNTIME_PASSWORD}"; do
      ROLE="${role_pair%%:*}"
      PW="${role_pair#*:}"
      PGPASSWORD="${PW}" psql -h 127.0.0.1 -U "${ROLE}" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -c "
        DO \$\$
        BEGIN
          BEGIN
            DELETE FROM audit_logs;
            RAISE EXCEPTION '\''FAIL: audit_logs delete succeeded for %'\'', current_user;
          EXCEPTION WHEN insufficient_privilege THEN
            RAISE NOTICE '\''PASS (%): audit_logs immutable (SQLSTATE=%)'\'', current_user, SQLSTATE;
          END;
          BEGIN
            DELETE FROM document_versions;
            RAISE EXCEPTION '\''FAIL: document_versions delete succeeded for %'\'', current_user;
          EXCEPTION WHEN insufficient_privilege THEN
            RAISE NOTICE '\''PASS (%): document_versions immutable (SQLSTATE=%)'\'', current_user, SQLSTATE;
          END;
        END \$\$;
      "
    done
  ' </dev/null
}
