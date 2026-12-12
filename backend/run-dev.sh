#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

if [[ ! -d .venv ]]; then
  python3 -m venv .venv
fi
# shellcheck source=/dev/null
source .venv/bin/activate
pip install -q -r requirements.txt

export FRONTEND_ORIGIN="${FRONTEND_ORIGIN:-http://localhost:3000}"
exec uvicorn app.main:app --reload --host 0.0.0.0 --port "${PORT:-8000}"