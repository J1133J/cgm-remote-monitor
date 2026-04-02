#!/usr/bin/env bash
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$APP_DIR"

if [ ! -d venv ]; then
  echo "Virtual environment not found. Run ./setup.sh first."
  exit 1
fi

# shellcheck disable=SC1091
source venv/bin/activate

PORT="${APP_PORT:-8080}"
echo "Starting List Photo Cart App on http://localhost:$PORT"
echo "Press Ctrl+C to stop."
echo ""

python -m uvicorn backend.main:app \
  --host 0.0.0.0 \
  --port "$PORT" \
  --reload \
  --reload-dir backend
