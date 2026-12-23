#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

if [[ ! -x node_modules/.bin/vite ]]; then
    echo "Run ./scripts/make_env.bash first to install dependencies." >&2
    exit 1
fi
exec npm run dev -- --host 127.0.0.1 --port "${PORT:-8765}" --strictPort
