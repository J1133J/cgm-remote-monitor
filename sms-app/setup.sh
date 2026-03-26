#!/usr/bin/env bash
# One-time setup for the Linux SMS App.
set -e

echo "=== Linux SMS App Setup ==="

# ── 1. Check / install ADB ────────────────────────────────────────────────────
if ! command -v adb &>/dev/null; then
    echo "ADB not found. Installing..."
    if command -v apt-get &>/dev/null; then
        sudo apt-get install -y adb
    elif command -v pacman &>/dev/null; then
        sudo pacman -S --noconfirm android-tools
    elif command -v dnf &>/dev/null; then
        sudo dnf install -y android-tools
    else
        echo "ERROR: Could not install ADB automatically."
        echo "Please install it manually and re-run this script."
        exit 1
    fi
fi
echo "✓ ADB: $(adb version | head -1)"

# ── 2. Python venv ────────────────────────────────────────────────────────────
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
VENV="$SCRIPT_DIR/.venv"

if [ ! -d "$VENV" ]; then
    echo "Creating Python virtual environment..."
    python3 -m venv "$VENV"
fi

echo "Installing Python dependencies..."
"$VENV/bin/pip" install -q --upgrade pip
"$VENV/bin/pip" install -q -r "$SCRIPT_DIR/requirements.txt"
echo "✓ Dependencies installed"

# ── 3. Create launcher ────────────────────────────────────────────────────────
LAUNCHER="$SCRIPT_DIR/sms"
cat > "$LAUNCHER" <<EOF
#!/usr/bin/env bash
exec "$(dirname "\$0")/.venv/bin/python" "$(dirname "\$0")/sms_app.py" "\$@"
EOF
chmod +x "$LAUNCHER"
echo "✓ Launcher created: $LAUNCHER"

# ── 4. Phone instructions ─────────────────────────────────────────────────────
echo ""
echo "=== One-time phone setup ==="
echo ""
echo "USB debugging (recommended — plug phone in via USB):"
echo "  1. Settings → About Phone → tap 'Build Number' 7 times"
echo "  2. Settings → Developer Options → enable 'USB Debugging'"
echo "  3. Plug phone into this computer via USB"
echo "  4. Accept the 'Allow USB Debugging?' prompt on your phone"
echo ""
echo "Wireless ADB (same Wi-Fi network):"
echo "  1. Complete the USB steps above first"
echo "  2. Run:  adb tcpip 5555"
echo "  3. Unplug USB cable"
echo "  4. Find phone IP:  adb shell ip route | awk '{print \$9}'"
echo "  5. Launch with:  ./sms --host <phone-ip>"
echo ""
echo "=== Ready! Run the app with: ==="
echo "  ./sms                        # USB"
echo "  ./sms --host 192.168.1.XX    # wireless"
