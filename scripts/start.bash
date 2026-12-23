#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
# Use the hosting platform's Python by default. Keep one ASGI process so
# admission limits apply across all requests to this instance.
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
proxy=(--no-proxy-headers)
if [[ -n "${FORWARDED_ALLOW_IPS:-}" ]]; then
    proxy=(--proxy-headers --forwarded-allow-ips "$FORWARDED_ALLOW_IPS")
fi
exec "${PYTHON:-python3}" -m uvicorn src.app:app \
    --host "${HOST:-0.0.0.0}" --port "${PORT:-8765}" --workers 1 \
    --no-access-log --no-server-header --ws none --limit-concurrency 128 \
    --timeout-graceful-shutdown 65 "${proxy[@]}"
