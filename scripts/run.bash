#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

if [[ ! -x .venv/bin/python ]]; then
    echo "Run ./scripts/make_env.bash first." >&2
    exit 1
fi
export HOST=127.0.0.1 PYTHON=.venv/bin/python
unset FORWARDED_ALLOW_IPS
exec ./scripts/start.bash
