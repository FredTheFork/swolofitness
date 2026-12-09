#!/usr/bin/env bash
# Shared helpers for the SWOLO developer scripts. Source this file; do not run it.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
ENV_FILE="$ROOT/.env.local"
RUN_DIR="$ROOT/.local/run"
LOG_DIR="$ROOT/.local/logs"
COMPOSE_FILE="$ROOT/docker-compose.yml"

if command -v pnpm >/dev/null 2>&1; then
  PNPM=(pnpm)
else
  PNPM=(corepack pnpm)
fi

log() { printf '%s\n' "$*"; }
warn() { printf 'warning: %s\n' "$*" >&2; }
die() { printf 'error: %s\n' "$*" >&2; exit 1; }

require_command() {
  command -v "$1" >/dev/null 2>&1 || die "required command '$1' is not installed"
}

ensure_runtime_dirs() {
  mkdir -p "$RUN_DIR" "$LOG_DIR" "$ROOT/.local/media" "$ROOT/.local/map-fixtures"
}

load_env() {
  [[ -f "$ENV_FILE" ]] || die ".env.local is missing; run ./scripts/dev-up"
  set -a
  # shellcheck disable=SC1090
  source "$ENV_FILE"
  set +a
  export SWOLO_ENV_FILE="$ENV_FILE"
}

have_docker() {
  command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1
}

is_codespace() {
  [[ -n "${CODESPACE_NAME:-}" && -n "${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:-}" ]]
}

codespace_url() {
  local port="$1"
  is_codespace || return 1
  printf 'https://%s-%s.%s' "$CODESPACE_NAME" "$port" "$GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN"
}

codespace_ws_url() {
  local url
  url="$(codespace_url "$1")" || return 1
  printf 'wss://%s' "${url#https://}"
}

# Replace one KEY=value line in an env file without printing or reordering it.
set_env_value() {
  local file="$1" key="$2" value="$3" tmp
  tmp="$(mktemp "${file}.XXXXXX")"
  awk -v key="$key" -v value="$value" '
    index($0, key "=") == 1 { print key "=" value; found = 1; next }
    { print }
    END { if (!found) print key "=" value }
  ' "$file" >"$tmp"
  chmod 600 "$tmp"
  mv "$tmp" "$file"
}

env_file_value() {
  local file="$1" key="$2"
  awk -v key="$key" '
    index($0, key "=") == 1 { value = substr($0, length(key) + 2) }
    END { if (value != "") print value }
  ' "$file"
}

# Align APP_ORIGIN and REALTIME_URL with the Codespaces forwarded ports.
# Returns 0 when it changed the file and 1 when the file was already correct.
sync_codespace_env() {
  local api_port="$1" realtime_port="$2" file="${3:-$ENV_FILE}" changed=1
  is_codespace || return 1
  local api_origin realtime_origin
  api_origin="$(codespace_url "$api_port")" || return 1
  realtime_origin="$(codespace_ws_url "$realtime_port")" || return 1
  if [[ "$(env_file_value "$file" APP_ORIGIN)" != "$api_origin" ]]; then
    set_env_value "$file" APP_ORIGIN "$api_origin"
    changed=0
  fi
  if [[ "$(env_file_value "$file" REALTIME_URL)" != "$realtime_origin" ]]; then
    set_env_value "$file" REALTIME_URL "$realtime_origin"
    changed=0
  fi
  return "$changed"
}

compose() {
  if docker compose version >/dev/null 2>&1; then
    docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" "$@"
  else
    docker-compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" "$@"
  fi
}

require_docker() {
  have_docker || die "Docker Engine is unavailable. Start Docker/Colima/Podman, then rerun this command."
}

pid_running() {
  local pid_file="$1"
  [[ -f "$pid_file" ]] || return 1
  local pid
  pid="$(cat "$pid_file" 2>/dev/null || true)"
  [[ "$pid" =~ ^[0-9]+$ ]] || return 1
  kill -0 "$pid" 2>/dev/null
}

stop_pid() {
  local name="$1"
  local pid_file="$RUN_DIR/$name.pid"
  if pid_running "$pid_file"; then
    local pid
    pid="$(cat "$pid_file")"
    log "stopping $name (pid $pid)"
    kill "$pid" 2>/dev/null || true
    for _ in $(seq 1 40); do
      kill -0 "$pid" 2>/dev/null || break
      sleep 0.25
    done
    if kill -0 "$pid" 2>/dev/null; then
      warn "$name did not exit in 10s; sending SIGKILL to pid $pid"
      kill -9 "$pid" 2>/dev/null || true
    fi
  fi
  rm -f "$pid_file"
}

start_app() {
  local name="$1"
  local directory="$2"
  local entry="$3"
  local pid_file="$RUN_DIR/$name.pid"
  local log_file="$LOG_DIR/$name.log"

  if pid_running "$pid_file"; then
    log "$name already running (pid $(cat "$pid_file"))"
    return 0
  fi
  rm -f "$pid_file"
  : >"$log_file"
  (
    cd "$directory"
    # NestJS source needs TypeScript's design:paramtypes metadata. The API has a
    # loader that emits it; esbuild/tsx does not.
    if [[ -f ts-source-register.mjs ]]; then
      nohup node --import ./ts-source-register.mjs "$entry" >>"$log_file" 2>&1 &
    else
      nohup node --import tsx "$entry" >>"$log_file" 2>&1 &
    fi
    echo "$!" >"$pid_file"
  )
  log "started $name (pid $(cat "$pid_file"), log $log_file)"
}

wait_http() {
  local url="$1"
  local label="$2"
  local attempts="${3:-60}"
  for _ in $(seq 1 "$attempts"); do
    if curl -fsS --max-time 2 "$url" >/dev/null 2>&1; then
      log "$label ready"
      return 0
    fi
    sleep 1
  done
  die "$label did not become ready at $url; inspect .local/logs"
}

wait_postgres() {
  for _ in $(seq 1 60); do
    if compose exec -T postgres pg_isready -U "${POSTGRES_USER:-swolo}" -d "${POSTGRES_DB:-swolo}" >/dev/null 2>&1; then
      log "postgres ready"
      return 0
    fi
    sleep 1
  done
  die "postgres did not become ready; run ./scripts/dev-logs"
}

wait_redis() {
  for _ in $(seq 1 60); do
    if compose exec -T redis redis-cli ping 2>/dev/null | grep -q PONG; then
      log "redis ready"
      return 0
    fi
    sleep 1
  done
  die "redis did not become ready; run ./scripts/dev-logs"
}

wait_worker() {
  local key="swolo:${APP_ENV:-local}:worker:heartbeat"
  for _ in $(seq 1 60); do
    if compose exec -T redis redis-cli EXISTS "$key" 2>/dev/null | grep -q '^1$'; then
      log "worker ready"
      return 0
    fi
    sleep 1
  done
  die "worker heartbeat missing ($key); inspect .local/logs/worker.log"
}

status_is() {
  local url="$1"
  local expected="$2"
  local status
  status="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 3 "$url" || true)"
  [[ "$status" == "$expected" ]]
}
