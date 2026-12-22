#!/usr/bin/env bash
# Archive-Documents Pre-Flight Host & Security Validator (Slice 12, T005)
# Strictly read-only: validates host tools, deploy/.env (0600, Q1, DSN-safe),
# Compose config, disk headroom, internal port isolation, Q4 :8080 firewall
# posture, and running storage ownership (10001:10001 / 0700).

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
# shellcheck source=_lib.sh
source "${SCRIPT_DIR}/_lib.sh"

REQUIRE_FIREWALL=0

usage() {
  cat <<'EOF'
Usage: ./scripts/ops/preflight.sh [OPTIONS]

Read-only pre-flight verification for Archive-Documents Pilot / Production hosts.

Options:
  --require-firewall   Fail closed if host firewall restriction on HTTP :8080 cannot be confirmed
  -h, --help           Show this help message and exit

Environment overrides:
  ARCHIVE_ENV_FILE     Path to runtime .env file (default: deploy/.env)
  ARCHIVE_COMPOSE_FILE Path to docker-compose.yml (default: deploy/docker-compose.yml)
  ARCHIVE_LOG_DIR      Out-of-repo log directory
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --require-firewall) REQUIRE_FIREWALL=1; shift ;;
    -h|--help) usage; exit 0 ;;
    *) printf 'ERROR: Unknown option: %s\n' "$1" >&2; usage >&2; exit 2 ;;
  esac
done

ops_init_logging "preflight"

FAIL_COUNT=0
WARN_COUNT=0

pf_pass() { ops_log_info "PASS: $*"; }
pf_warn() { WARN_COUNT=$((WARN_COUNT + 1)); ops_log_warn "WARN: $*"; }
pf_fail() { FAIL_COUNT=$((FAIL_COUNT + 1)); ops_log_error "FAIL: $*"; }

ops_log_info "Starting pre-flight check (git=$(ops_get_git_commit), backend=$(ops_get_backend_version), frontend=$(ops_get_frontend_version))"
ops_log_info "Log file: ${OPS_LOG_FILE}"

# 1. Host prerequisite commands
for cmd in docker openssl curl tar gzip sha256sum python3 stat find; do
  if command -v "${cmd}" >/dev/null 2>&1; then
    pf_pass "Host command available: ${cmd}"
  else
    pf_fail "Missing required host command: ${cmd}"
  fi
done

if docker compose version >/dev/null 2>&1; then
  pf_pass "Docker Compose v2 available: $(docker compose version --short 2>/dev/null || echo ok)"
else
  pf_fail "Docker Compose v2 plugin ('docker compose') is unavailable"
fi

# 2. Required repository files
if [[ -r "${ARCHIVE_COMPOSE_FILE}" && -r "${ARCHIVE_ENV_EXAMPLE}" && -r "${ARCHIVE_OPENAPI_CONTRACT}" ]]; then
  pf_pass "Compose file, .env.example, and OpenAPI contract readable"
else
  pf_fail "Missing readable Compose file, .env.example, or OpenAPI contract"
fi

# 3. Runtime deploy/.env existence and 0600 permissions
ENV_READABLE=0
if [[ -f "${ARCHIVE_ENV_FILE}" ]]; then
  env_mode="$(stat -c '%a' "${ARCHIVE_ENV_FILE}")"
  if [[ "${env_mode}" == "600" || "${env_mode}" == "400" ]]; then
    pf_pass "Runtime env file permissions hardened: ${ARCHIVE_ENV_FILE} (mode ${env_mode})"
    ENV_READABLE=1
  else
    pf_fail "Insecure permissions on ${ARCHIVE_ENV_FILE}: mode=${env_mode} (expected 600 or 400; run chmod 0600)"
    ENV_READABLE=1
  fi
else
  pf_fail "Missing runtime env file: ${ARCHIVE_ENV_FILE} (copy deploy/.env.example and harden with chmod 0600)"
fi

# 4. In-memory zero-echo validation of deploy/.env against deploy/.env.example & Q1 security posture
if [[ "${ENV_READABLE}" == "1" ]]; then
  env_check_output=""
  if env_check_output="$(python3 - "${ARCHIVE_ENV_EXAMPLE}" "${ARCHIVE_ENV_FILE}" <<'PY'
import re, sys
from urllib.parse import urlparse

example_path, env_path = sys.argv[1], sys.argv[2]

def parse_env(path: str) -> dict[str, str]:
    data: dict[str, str] = {}
    with open(path, encoding="utf-8") as fh:
        for raw in fh:
            line = raw.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            k = k.strip()
            if k.startswith("export "):
                k = k[len("export "):].strip()
            v = v.strip()
            if len(v) >= 2 and ((v[0] == v[-1] == '"') or (v[0] == v[-1] == "'")):
                v = v[1:-1]
            data[k] = v
    return data

example = parse_env(example_path)
actual = parse_env(env_path)

errors: list[str] = []
warnings: list[str] = []

# Every key declared in deploy/.env.example must be present in deploy/.env
missing_keys = [k for k in example if k not in actual]
if missing_keys:
    errors.append(f"Missing required env keys from deploy/.env.example: {', '.join(missing_keys)}")

# Q1 Fail-Closed production posture
app_env = actual.get("APP_ENV", "").strip().lower()
if app_env != "production":
    errors.append(f"APP_ENV must be 'production' on Pilot/Production hosts (found: {app_env or '<empty>'})")

dev_jwt = actual.get("DEV_JWT_ISSUER_ENABLED", "").strip().lower()
if dev_jwt != "false":
    errors.append("DEV_JWT_ISSUER_ENABLED must be 'false' when APP_ENV=production")

for oidc_key in ("OIDC_ISSUER", "OIDC_AUDIENCE", "OIDC_JWKS_URI"):
    if not actual.get(oidc_key, "").strip():
        errors.append(f"{oidc_key} must be non-empty when APP_ENV=production (use non-routable fail-closed placeholder in Pilot)")

jwks_uri = actual.get("OIDC_JWKS_URI", "").strip()
if jwks_uri:
    parsed = urlparse(jwks_uri)
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        errors.append("OIDC_JWKS_URI must be a valid absolute http:// or https:// URL with non-empty host")

# Super Admin bootstrap password must NOT be stored in deploy/.env
if actual.get("BOOTSTRAP_SUPER_ADMIN_PASSWORD", "").strip():
    errors.append("BOOTSTRAP_SUPER_ADMIN_PASSWORD must not be stored in deploy/.env; use audited CLI set_user_password")

# Separate DB roles & DSN-safe high-entropy passwords (checked strictly in memory; zero values printed)
mig_user = actual.get("POSTGRES_MIGRATION_USER", "").strip()
run_user = actual.get("POSTGRES_RUNTIME_USER", "").strip()
mig_pw = actual.get("POSTGRES_MIGRATION_PASSWORD", "")
run_pw = actual.get("POSTGRES_RUNTIME_PASSWORD", "")
db_name = actual.get("POSTGRES_DB", "").strip()

if not db_name:
    errors.append("POSTGRES_DB must be non-empty")
if not mig_user or not run_user:
    errors.append("POSTGRES_MIGRATION_USER and POSTGRES_RUNTIME_USER must both be set")
elif mig_user == run_user:
    errors.append("POSTGRES_MIGRATION_USER and POSTGRES_RUNTIME_USER must be distinct roles")

bad_chars = set("@:/?#%$")
for label, pw in (("POSTGRES_MIGRATION_PASSWORD", mig_pw), ("POSTGRES_RUNTIME_PASSWORD", run_pw)):
    if not pw or "CHANGE_ME" in pw.upper():
        errors.append(f"{label} must be set to a real CSPRNG value (placeholder detected)")
    elif len(pw) < 16:
        errors.append(f"{label} is shorter than minimum 16 characters")
    elif any(ch in bad_chars for ch in pw):
        errors.append(f"{label} contains DSN/Compose-breaking special character(s) from '@ : / ? # % $'")

if mig_pw and run_pw and mig_pw == run_pw:
    errors.append("POSTGRES_MIGRATION_PASSWORD and POSTGRES_RUNTIME_PASSWORD must be distinct")

for url_key, expected_user in (("DATABASE_MIGRATION_URL", mig_user), ("DATABASE_URL", run_user)):
    url_val = actual.get(url_key, "").strip()
    if not (url_val.startswith("postgresql+asyncpg://") or url_val.startswith("postgresql://")):
        errors.append(f"{url_key} must use postgresql+asyncpg:// or postgresql:// scheme")
    elif expected_user and f"://{expected_user}:" not in url_val:
        errors.append(f"{url_key} does not reference expected role '{expected_user}'")

# Upload policy checks
max_bytes_raw = actual.get("MAX_UPLOAD_SIZE_BYTES", "").strip()
if not max_bytes_raw.isdigit() or int(max_bytes_raw) <= 0:
    errors.append("MAX_UPLOAD_SIZE_BYTES must be a positive integer")
elif int(max_bytes_raw) > 52428800:
    warnings.append("MAX_UPLOAD_SIZE_BYTES exceeds 50 MB baseline (ensure deploy/nginx/nginx.conf client_max_body_size 55m headroom)")

if not actual.get("ALLOWED_CONTENT_TYPES", "").strip():
    errors.append("ALLOWED_CONTENT_TYPES must be non-empty")

if not actual.get("BOOTSTRAP_SUPER_ADMIN_SUBJECT", "").strip() or "CHANGE_ME" in actual.get("BOOTSTRAP_SUPER_ADMIN_SUBJECT", "").upper():
    warnings.append("BOOTSTRAP_SUPER_ADMIN_SUBJECT still contains empty or CHANGE_ME placeholder")

# Reverse proxy HTTP edge port validation (canonical fixed default: 8080)
nginx_port_raw = actual.get("NGINX_HTTP_PORT", "").strip()
if not nginx_port_raw:
    warnings.append("NGINX_HTTP_PORT is empty in deploy/.env (falling back to 8080; set NGINX_HTTP_PORT=8080 explicitly)")
elif not nginx_port_raw.isdigit() or not (1 <= int(nginx_port_raw) <= 65535):
    errors.append(f"NGINX_HTTP_PORT must be a valid TCP port 1..65535 (canonical: 8080; found: '{nginx_port_raw}')")
elif nginx_port_raw != "8080":
    warnings.append(f"NGINX_HTTP_PORT in deploy/.env is '{nginx_port_raw}' (differs from canonical 8080; align host firewall and client URLs or restore NGINX_HTTP_PORT=8080)")

for w in warnings:
    print(f"WARN:{w}")
for e in errors:
    print(f"FAIL:{e}")
sys.exit(1 if errors else 0)
PY
)"; then
    while IFS= read -r line; do
      [[ -z "${line}" ]] && continue
      if [[ "${line}" == WARN:* ]]; then
        pf_warn "${line#WARN:}"
      fi
    done <<< "${env_check_output}"
    pf_pass "Runtime env policy, Q1 production guard, and DSN-safe credentials validated (zero secret echo)"
  else
    while IFS= read -r line; do
      [[ -z "${line}" ]] && continue
      if [[ "${line}" == FAIL:* ]]; then
        pf_fail "${line#FAIL:}"
      elif [[ "${line}" == WARN:* ]]; then
        pf_warn "${line#WARN:}"
      fi
    done <<< "${env_check_output}"
  fi
fi

# 5. Compose syntax, substitution & canonical nginx :8080 port guard (zero secret printing)
RESOLVED_NGINX_PORT=""
if [[ "${ENV_READABLE}" == "1" ]]; then
  if ops_compose config --quiet >/dev/null 2>&1; then
    pf_pass "Docker Compose configuration syntax validated cleanly"
    port_check_output=""
    if port_check_output="$(ops_compose config --format json 2>/dev/null | python3 -c '
import json, sys

cfg = json.load(sys.stdin)
ports = cfg.get("services", {}).get("nginx", {}).get("ports") or []
if not ports:
    print("FAIL:Resolved Compose nginx service declares no published HTTP port (expected 8080:8080)")
    sys.exit(1)

published_ports = []
mismatches = []
for entry in ports:
    if isinstance(entry, dict):
        pub = str(entry.get("published", "")).strip()
        tgt = str(entry.get("target", "")).strip()
    else:
        parts = str(entry).split(":")
        pub = parts[-2] if len(parts) >= 2 else ""
        tgt = parts[-1]
    if pub:
        published_ports.append(pub)
    if pub != "8080" or tgt != "8080":
        mismatches.append((pub or "<unset>") + ":" + (tgt or "<unset>"))

primary_pub = published_ports[0] if published_ports else "8080"
print("PORT:" + primary_pub)
if mismatches:
    print("WARN:Resolved Compose nginx port mapping is " + ", ".join(mismatches) + " (differs from canonical 8080:8080; verify NGINX_HTTP_PORT=8080 and host firewall rules before deployment)")
else:
    print("PASS:Resolved Compose nginx port mapping matches canonical 8080:8080 (NGINX_HTTP_PORT=8080)")
')"; then
      while IFS= read -r line; do
        [[ -z "${line}" ]] && continue
        if [[ "${line}" == PORT:* ]]; then
          RESOLVED_NGINX_PORT="${line#PORT:}"
        elif [[ "${line}" == PASS:* ]]; then
          pf_pass "${line#PASS:}"
        elif [[ "${line}" == WARN:* ]]; then
          pf_warn "${line#WARN:}"
        fi
      done <<< "${port_check_output}"
    else
      saw_port_fail=0
      while IFS= read -r line; do
        [[ -z "${line}" ]] && continue
        if [[ "${line}" == FAIL:* ]]; then
          pf_fail "${line#FAIL:}"
          saw_port_fail=1
        fi
      done <<< "${port_check_output}"
      if [[ "${saw_port_fail}" == "0" ]]; then
        pf_fail "Unable to inspect resolved nginx port mapping via 'docker compose config --format json'"
      fi
    fi
  else
    pf_fail "Docker Compose configuration validation failed ('docker compose config --quiet')"
  fi
fi

# 6. Internal port isolation check (postgres:5432 & backend:8000 must NEVER be published on host)
if [[ "${ENV_READABLE}" == "1" ]]; then
  if python3 - "${ARCHIVE_COMPOSE_FILE}" <<'PY'
import sys
# Verify compose file contains no host port publishing for postgres or backend
text = open(sys.argv[1], encoding="utf-8").read()
# Also check running containers via caller; here inspect compose text structurally
import re
for svc in ("postgres", "backend"):
    m = re.search(rf"(?ms)^  {svc}:\n(.*?)(?=^  [a-zA-Z0-9_-]+:|\Z)", text)
    if m and re.search(r"(?m)^    ports:", m.group(1)):
        print(f"Service '{svc}' declares host ports in compose file")
        sys.exit(1)
PY
  then
    pf_pass "Compose topology confirms zero host port publication for postgres (5432) and backend (8000)"
  else
    pf_fail "Internal service (postgres or backend) exposes host ports in compose definition"
  fi
fi

# 7. Host disk headroom check (Warning >= 75%, Fail >= 85%)
disk_pct="$(df -P "${REPO_ROOT}" | awk 'NR==2 {gsub(/%/, "", $5); print $5}')"
if [[ "${disk_pct}" =~ ^[0-9]+$ ]]; then
  if (( disk_pct >= 85 )); then
    pf_fail "Host disk usage critical on ${REPO_ROOT}: ${disk_pct}% (>= 85%)"
  elif (( disk_pct >= 75 )); then
    pf_warn "Host disk usage elevated on ${REPO_ROOT}: ${disk_pct}% (75%-84%)"
  else
    pf_pass "Host disk headroom healthy on ${REPO_ROOT}: ${disk_pct}% used (< 75%)"
  fi
fi

# 8. Pilot internal HTTP :8080 firewall awareness (Q4)
http_port="${RESOLVED_NGINX_PORT:-${NGINX_HTTP_PORT:-$(ops_get_env_value "NGINX_HTTP_PORT" "${ARCHIVE_ENV_FILE}" 2>/dev/null || echo "8080")}}"
http_port="${http_port:-8080}"
fw_verified=0
if command -v iptables >/dev/null 2>&1 && iptables -S DOCKER-USER >/dev/null 2>&1; then
  if iptables -S DOCKER-USER | grep -qE "dport ${http_port}\b.*(DROP|REJECT)"; then
    fw_verified=1
    pf_pass "Host DOCKER-USER firewall rule detected restricting TCP port ${http_port}"
  fi
fi
if [[ "${fw_verified}" == "0" ]]; then
  msg="Could not confirm active DOCKER-USER firewall restriction on TCP port ${http_port} (requires root/sudo or host network firewall; see DEPLOYMENT_RUNBOOK.md Section 3.2)"
  if [[ "${REQUIRE_FIREWALL}" == "1" ]]; then
    pf_fail "${msg}"
  else
    pf_warn "${msg}"
  fi
fi

# 9. Running-stack storage ownership check (10001:10001 & 0700) when backend is already up
if [[ "${ENV_READABLE}" == "1" ]] && _ops_backend_is_running; then
  stat_out="$(ops_compose exec -T backend stat -c '%a %u:%g %n' \
    /var/lib/archive-vault /var/lib/archive-vault/blobs /var/lib/archive-vault/staging </dev/null 2>/dev/null || true)"
  if printf '%s\n' "${stat_out}" | grep -q '^700 10001:10001 /var/lib/archive-vault$' \
    && printf '%s\n' "${stat_out}" | grep -q '^700 10001:10001 /var/lib/archive-vault/blobs$' \
    && printf '%s\n' "${stat_out}" | grep -q '^700 10001:10001 /var/lib/archive-vault/staging$'; then
    pf_pass "Running backend isolated storage ownership & modes verified (700 10001:10001)"
  else
    pf_fail "Running backend isolated storage ownership/mode mismatch (expected 700 10001:10001 on root, blobs, staging)"
  fi
else
  ops_log_info "INFO: backend container not running; skipping live storage stat (will be verified post-install)"
fi

ops_log_info "Pre-flight summary: failures=${FAIL_COUNT}, warnings=${WARN_COUNT}"
if (( FAIL_COUNT > 0 )); then
  ops_die "PRE-FLIGHT FAILED (${FAIL_COUNT} failure(s), ${WARN_COUNT} warning(s)). Resolve all FAIL items before deploying."
fi
ops_log_info "PRE-FLIGHT PASSED (0 failures, ${WARN_COUNT} warning(s))."
