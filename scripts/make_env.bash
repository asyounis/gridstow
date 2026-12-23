#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

python3 -m venv .venv
.venv/bin/python -m pip install -r requirements-dev.txt
npm ci --prefer-offline --no-audit --no-fund
echo "Environment ready. Start Grid Stow with ./scripts/run.bash"
