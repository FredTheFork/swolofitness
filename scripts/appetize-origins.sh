#!/usr/bin/env bash
# Normalizes the two public origins that .github/workflows/appetize.yml accepts.
#
# Appetize runs the app in its own cloud, so a build must point at public
# origins. People paste those origins in several shapes:
#
#   wss://abc-3001.app.github.dev      the documented form
#   https://abc-3001.app.github.dev/   copied from the Codespaces Ports panel
#   abc-3001.app.github.dev            the host only
#   realtime_url=wss://abc-3001...     copied from the ./scripts/dev-tunnel output
#   "wss://abc-3001.app.github.dev "   pasted with quotes or whitespace
#
# Every shape of the same URL must give the same build. This file accepts all of
# them and returns one canonical origin, so a correct URL cannot fail on shape.
#
# Source it to use the functions:
#   . scripts/appetize-origins.sh
#   normalize_realtime_origin "https://abc-3001.app.github.dev/"
#   -> wss://abc-3001.app.github.dev
#
# Run it to check the workflow inputs:
#   API_INPUT=... REALTIME_INPUT=... ./scripts/appetize-origins.sh
set -euo pipefail

# Remove leading and trailing whitespace, including a trailing carriage return.
trim_origin() {
  local value="${1:-}"
  value="${value#"${value%%[![:space:]]*}"}"
  value="${value%"${value##*[![:space:]]}"}"
  printf '%s' "$value"
}

# Lowercase ASCII text. CI runs bash 3.2 on macOS, which has no ${value,,}.
lower_origin() {
  printf '%s' "$1" | tr '[:upper:]' '[:lower:]'
}

# Print "<scheme>://<host>" for any accepted shape. The host is lowercased and
# has no path, query, fragment or trailing slash. Return 1 when no host remains.
canonical_origin() {
  local value scheme rest host
  value="$(trim_origin "${1:-}")"
  case "$value" in
    \"*\") value="${value#\"}" && value="${value%\"}" ;;
    \'*\') value="${value#\'}" && value="${value%\'}" ;;
  esac
  value="$(trim_origin "$value")"
  # A pasted line such as "Realtime  wss://abc-3001.app.github.dev": keep the URL.
  case "$value" in
    *[[:space:]]*) value="${value##*[[:space:]]}" ;;
  esac
  # A pasted label such as "realtime_url=wss://...".
  case "$value" in
    api_base_url=* | API_BASE_URL=* | realtime_url=* | REALTIME_URL=*) value="${value#*=}" ;;
  esac
  value="$(trim_origin "$value")"
  [ -n "$value" ] || return 1

  case "$value" in
    *:*)
      scheme="$(lower_origin "${value%%:*}")"
      rest="${value#*:}"
      ;;
    *)
      scheme=""
      rest="$value"
      ;;
  esac
  case "$scheme" in
    https | http | wss | ws | '') ;;
    *)
      # "abc-3001.app.github.dev:443" is a host and port, not a scheme.
      # "ftp://..." is a scheme this workflow does not accept.
      case "$value" in
        *://*) return 1 ;;
        *)
          scheme=""
          rest="$value"
          ;;
      esac
      ;;
  esac
  # Accept one or two missing slashes after the scheme.
  rest="${rest#//}"
  rest="${rest#/}"
  host="$(lower_origin "$rest")"
  host="${host%%/*}"
  host="${host%%\?*}"
  host="${host%%#*}"
  [ -n "$host" ] || return 1
  printf '%s://%s' "$scheme" "$host"
}

# The apps need an https:// API origin. A wss:// origin becomes https://.
normalize_api_origin() {
  local origin scheme host
  origin="$(canonical_origin "${1:-}")" || return 1
  scheme="${origin%%:*}"
  host="${origin#*://}"
  case "$scheme" in
    https | wss | '') scheme=https ;;
    http | ws) scheme=http ;;
  esac
  printf '%s://%s' "$scheme" "$host"
}

# The apps need a wss:// realtime origin. An https:// origin becomes wss://.
normalize_realtime_origin() {
  local origin scheme host
  origin="$(canonical_origin "${1:-}")" || return 1
  scheme="${origin%%:*}"
  host="${origin#*://}"
  case "$scheme" in
    wss | https | '') scheme=wss ;;
    ws | http) scheme=ws ;;
  esac
  printf '%s://%s' "$scheme" "$host"
}

# Print the canonical API origin, or return 1 when it would not be https.
require_api_origin() {
  local origin
  origin="$(normalize_api_origin "${1:-}")" || return 1
  case "$origin" in
    https://?*) printf '%s' "$origin" ;;
    *) return 1 ;;
  esac
}

# Print the canonical realtime origin, or return 1 when it would not be wss.
require_realtime_origin() {
  local origin
  origin="$(normalize_realtime_origin "${1:-}")" || return 1
  case "$origin" in
    wss://?*) printf '%s' "$origin" ;;
    *) return 1 ;;
  esac
}

# Show what was received, escaped for a GitHub annotation, at most 80 characters.
show_origin() {
  local value
  value="$(trim_origin "${1:-}")"
  value="$(printf '%s' "$value" | tr '\n\r' '  ')"
  if [ "${#value}" -gt 80 ]; then
    value="${value:0:80}..."
  fi
  value="${value//'%'/'%25'}"
  printf '%s' "$value"
}

main() {
  local api="" realtime=""

  if [ -n "$(trim_origin "${API_INPUT:-}")" ]; then
    if ! api="$(require_api_origin "${API_INPUT:-}")"; then
      printf '::error title=Input::api_base_url must be an https:// origin; received "%s"\n' \
        "$(show_origin "${API_INPUT:-}")"
      exit 1
    fi
  fi

  if [ -n "$(trim_origin "${REALTIME_INPUT:-}")" ]; then
    if ! realtime="$(require_realtime_origin "${REALTIME_INPUT:-}")"; then
      printf '::error title=Input::realtime_url must be a wss:// origin; received "%s". Use the wss:// origin printed by ./scripts/dev-tunnel or ./scripts/dev-codespace\n' \
        "$(show_origin "${REALTIME_INPUT:-}")"
      exit 1
    fi
  fi

  if [ -n "$api" ] && [ -z "$realtime" ]; then
    printf '::error title=Input::realtime_url is required when api_base_url is set\n'
    exit 1
  fi

  printf 'api_base_url=%s\n' "${api:-<empty: local-only build>}"
  printf 'realtime_url=%s\n' "${realtime:-<empty: local-only build>}"

  if [ -n "${GITHUB_OUTPUT:-}" ]; then
    printf 'api=%s\nrealtime=%s\n' "$api" "$realtime" >>"$GITHUB_OUTPUT"
  fi
  if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
    {
      echo '### Public origins in this build'
      echo ''
      echo "- api_base_url: \`${api:-empty}\`"
      echo "- realtime_url: \`${realtime:-empty}\`"
    } >>"$GITHUB_STEP_SUMMARY"
  fi
}

if [ "${BASH_SOURCE[0]}" = "$0" ]; then
  main "$@"
fi
