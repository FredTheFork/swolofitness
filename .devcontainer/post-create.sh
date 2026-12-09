#!/usr/bin/env bash
# Runs once when a GitHub Codespace is created. Safe to run again by hand.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

# dev-up generates local secrets with openssl. Install it only if missing.
if ! command -v openssl >/dev/null 2>&1; then
  sudo apt-get update
  sudo apt-get install -y --no-install-recommends openssl
fi

# Corepack reads the pinned pnpm version from package.json. No global install
# and no sudo are needed.
export COREPACK_ENABLE_DOWNLOAD_PROMPT=0
corepack pnpm install --frozen-lockfile

echo ""
echo "SWOLO dependencies are installed."
echo "Run ./scripts/dev-codespace to start the backend and share the two app ports."
