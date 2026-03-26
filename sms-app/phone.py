"""
ADB backend for reading and sending SMS via a connected Android phone.

Requirements:
  - ADB installed on Linux (apt install adb / pacman -S android-tools)
  - USB debugging enabled on the Android phone (or wireless ADB)
  - Phone trusted / USB debugging authorized

Usage:
  phone = Phone()
  phone.connect()                          # auto-detects connected device
  threads = phone.list_threads()
  msgs    = phone.get_messages(thread_id)
  phone.send_sms("+15551234567", "Hello!")
"""

import subprocess
import json
import re
from dataclasses import dataclass, field
from typing import Optional


# ──────────────────────────────────────────────────────────────────────────────
# Data models
# ──────────────────────────────────────────────────────────────────────────────

@dataclass
class Message:
    id: str
    thread_id: str
    address: str          # phone number or contact name
    body: str
    date_ms: int          # epoch milliseconds
    is_sent: bool         # True = outgoing, False = incoming
    read: bool


@dataclass
class Thread:
    thread_id: str
    address: str          # primary contact number(s)
    snippet: str          # last message preview
    date_ms: int
    message_count: int
    unread_count: int
    messages: list[Message] = field(default_factory=list)


# ──────────────────────────────────────────────────────────────────────────────
# Phone class
# ──────────────────────────────────────────────────────────────────────────────

class ADBError(Exception):
    pass


class Phone:
    def __init__(self, serial: Optional[str] = None):
        """
        serial: ADB device serial (optional — uses the only connected device
                if omitted, or pass "host:port" for wireless ADB).
        """
        self.serial = serial
        self._adb_prefix: list[str] = []

    # ── connection ────────────────────────────────────────────────────────────

    def connect(self, host: Optional[str] = None, port: int = 5555) -> str:
        """
        Connect to the phone.

        If `host` is given, attempt wireless ADB connection first
        (e.g. host="192.168.1.42").  Otherwise expect a USB-attached device.

        Returns a status string.
        """
        if host:
            target = f"{host}:{port}"
            result = self._run_raw(["adb", "connect", target])
            if "connected" not in result.lower():
                raise ADBError(f"Wireless ADB connection failed: {result}")
            self.serial = target

        # Build prefix for all subsequent adb calls
        self._adb_prefix = ["adb"]
        if self.serial:
            self._adb_prefix += ["-s", self.serial]

        # Verify device is accessible
        devices = self._run_raw(["adb", "devices"])
        status = self._shell("echo ok").strip()
        if status != "ok":
            raise ADBError("Device not responding. Is USB debugging enabled and authorized?")

        return f"Connected ({self.serial or 'default device'})"

    # ── public SMS API ────────────────────────────────────────────────────────

    def list_threads(self, limit: int = 30) -> list[Thread]:
        """Return the `limit` most-recent SMS/MMS conversation threads."""
        # Query the SMS content provider threads table
        raw = self._content_query(
            "content://mms-sms/conversations?simple=true",
            sort="date DESC",
            limit=limit,
        )
        threads = []
        for row in raw:
            threads.append(Thread(
                thread_id=row.get("_id", ""),
                address=row.get("recipient_ids", row.get("address", "unknown")),
                snippet=self._clean(row.get("snippet", "")),
                date_ms=int(row.get("date", 0)),
                message_count=int(row.get("msg_count", 0)),
                unread_count=int(row.get("unread_count", 0)),
            ))
        return threads

    def get_messages(self, thread_id: str, limit: int = 50) -> list[Message]:
        """Return up to `limit` messages for the given thread, oldest first."""
        raw = self._content_query(
            "content://sms",
            where=f"thread_id={thread_id}",
            sort="date ASC",
            limit=limit,
        )
        messages = []
        for row in raw:
            msg_type = int(row.get("type", 1))
            # SMS type 1 = INBOX, 2 = SENT
            messages.append(Message(
                id=row.get("_id", ""),
                thread_id=thread_id,
                address=row.get("address", ""),
                body=self._clean(row.get("body", "")),
                date_ms=int(row.get("date", 0)),
                is_sent=(msg_type == 2),
                read=(row.get("read", "0") == "1"),
            ))
        return messages

    def send_sms(self, number: str, text: str) -> None:
        """Send an SMS to `number` with body `text` using the phone's SIM."""
        # Escape special shell characters in the message body
        safe_text = text.replace("'", "\\'").replace('"', '\\"')
        # Use Android's am (Activity Manager) to fire the SMS intent via the
        # built-in messaging app — works on stock Android without root.
        cmd = (
            f"am start -a android.intent.action.SENDTO "
            f"-d sms:{number} "
            f"--es sms_body \"{safe_text}\" "
            f"--ez exit_on_sent true"
        )
        self._shell(cmd)
        # Note: the message is handed off to the default SMS app on the phone.
        # For fully automated (no UI) sending, root or an SMS API app is needed.

    def send_sms_direct(self, number: str, text: str) -> None:
        """
        Send SMS directly via Android's internal service (requires the
        'com.android.phone' process, available on most devices without root).
        Falls back gracefully if unavailable.
        """
        # Escape for shell
        safe_number = re.sub(r"[^+0-9]", "", number)
        safe_text = text.replace("'", "\'")
        script = (
            f"service call isms 5 s16 com.android.providers.telephony "
            f"i32 0 s16 'null' s16 '{safe_number}' s16 'null' "
            f"s16 '{safe_text}' s16 'null' s16 'null'"
        )
        result = self._shell(script)
        if "result" not in result.lower():
            raise ADBError(
                "Direct SMS send failed. Try send_sms() (UI method) instead."
            )

    def get_own_number(self) -> str:
        """
        Attempt to retrieve the SIM phone number stored on the device.
        Returns empty string if unavailable (many carriers don't provision it).
        """
        result = self._shell(
            "service call iphonesubinfo 15 | "
            "grep -oP \"'[^']+'\\.\" | tr -d \"'. \" | tr -d '\\n'"
        )
        return result.strip() or "<unknown — check phone settings>"

    # ── internal helpers ──────────────────────────────────────────────────────

    def _shell(self, cmd: str) -> str:
        full = self._adb_prefix + ["shell", cmd]
        return self._run_raw(full)

    def _run_raw(self, args: list[str]) -> str:
        try:
            result = subprocess.run(
                args,
                capture_output=True,
                text=True,
                timeout=15,
            )
            if result.returncode != 0 and result.stderr:
                raise ADBError(result.stderr.strip())
            return result.stdout
        except FileNotFoundError:
            raise ADBError(
                "adb not found. Install it with:\n"
                "  sudo apt install adb          (Debian/Ubuntu)\n"
                "  sudo pacman -S android-tools  (Arch)\n"
                "  sudo dnf install android-tools (Fedora)"
            )
        except subprocess.TimeoutExpired:
            raise ADBError("ADB command timed out.")

    def _content_query(
        self,
        uri: str,
        where: Optional[str] = None,
        sort: str = "date DESC",
        limit: int = 50,
    ) -> list[dict]:
        """Run `adb shell content query` and parse the rows into dicts."""
        cmd = f"content query --uri {uri} --sort '{sort}'"
        if where:
            cmd += f" --where '{where}'"
        raw = self._shell(cmd)
        return self._parse_content_rows(raw, limit)

    @staticmethod
    def _parse_content_rows(raw: str, limit: int) -> list[dict]:
        """
        Parse the text output of `adb shell content query`.

        Each row looks like:
          Row: 0 _id=42, address=+15551234, body=Hello, date=1700000000000, ...
        """
        rows = []
        for line in raw.splitlines():
            line = line.strip()
            if not line.startswith("Row:"):
                continue
            # Strip "Row: N " prefix
            line = re.sub(r"^Row:\s*\d+\s*", "", line)
            row: dict = {}
            # Split on ", key=" boundaries
            parts = re.split(r",\s*(?=\w+=)", line)
            for part in parts:
                if "=" in part:
                    k, _, v = part.partition("=")
                    row[k.strip()] = v.strip()
            if row:
                rows.append(row)
            if len(rows) >= limit:
                break
        return rows

    @staticmethod
    def _clean(text: str) -> str:
        """Remove control characters that break terminal rendering."""
        return re.sub(r"[\x00-\x08\x0b-\x1f\x7f]", "", text)
