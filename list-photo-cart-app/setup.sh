#!/usr/bin/env bash
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$APP_DIR"

echo "====================================="
echo "  List Photo Cart App — Setup"
echo "====================================="

# ── Python check ──────────────────────────────────────────────────────────────
if ! command -v python3 &>/dev/null; then
  echo "❌ Python 3 is required. Install it and re-run this script."
  exit 1
fi
PYTHON_VER=$(python3 -c "import sys; print(f'{sys.version_info.major}.{sys.version_info.minor}')")
echo "✅ Python $PYTHON_VER found"

# ── Virtual environment ───────────────────────────────────────────────────────
if [ ! -d venv ]; then
  echo "Creating virtual environment…"
  python3 -m venv venv
fi
# shellcheck disable=SC1091
source venv/bin/activate

# ── Dependencies ──────────────────────────────────────────────────────────────
echo "Installing Python dependencies…"
pip install --quiet --upgrade pip
pip install --quiet -r requirements.txt

# ── Playwright ────────────────────────────────────────────────────────────────
echo "Installing Playwright browser (Chromium)…"
playwright install chromium
playwright install-deps chromium 2>/dev/null || true   # may need sudo on some distros

# ── Data directory ────────────────────────────────────────────────────────────
mkdir -p "$HOME/.list-photo-cart-app/uploads"

# ── .env ──────────────────────────────────────────────────────────────────────
if [ ! -f "$APP_DIR/.env" ]; then
  cp "$APP_DIR/.env.example" "$APP_DIR/.env"
  echo ""
  echo "⚠️  Created .env — please fill in your credentials:"
  echo "     $APP_DIR/.env"
  echo ""
fi

echo ""
echo "✅ Setup complete!"
echo ""
echo "Next steps:"
echo "  1. Edit .env with your ANTHROPIC_API_KEY and Amazon credentials."
echo "  2. Run:  ./run.sh"
echo "  3. Open: http://localhost:8080"
echo "  4. Go to Setup tab → click 'Login to Amazon' to authenticate."
echo ""
