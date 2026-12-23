#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

npm ci --include=dev --prefer-offline --no-audit --no-fund
echo "Dependencies installed. Start Grid Stow with ./scripts/run.bash"
