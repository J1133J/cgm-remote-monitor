#!/usr/bin/env python3
"""
Linux SMS App — read and send texts from your Android phone over ADB.

Usage:
  python sms_app.py                      # auto-detect USB phone
  python sms_app.py --host 192.168.1.42  # wireless ADB
  python sms_app.py --serial DEVICE_ID   # specific device
"""

import argparse
import sys
from datetime import datetime

from textual import on
from textual.app import App, ComposeResult
from textual.binding import Binding
from textual.containers import Horizontal, Vertical, ScrollableContainer
from textual.reactive import reactive
from textual.widgets import (
    Footer,
    Header,
    Input,
    Label,
    ListItem,
    ListView,
    Static,
)
from textual.css.query import NoMatches

from phone import Phone, Thread, Message, ADBError


# ──────────────────────────────────────────────────────────────────────────────
# Helpers
# ──────────────────────────────────────────────────────────────────────────────

def fmt_date(ms: int) -> str:
    if not ms:
        return ""
    dt = datetime.fromtimestamp(ms / 1000)
    now = datetime.now()
    if dt.date() == now.date():
        return dt.strftime("%H:%M")
    if (now - dt).days < 7:
        return dt.strftime("%a %H:%M")
    return dt.strftime("%b %d")


def fmt_number(addr: str) -> str:
    """Compact display for phone numbers."""
    addr = addr.strip()
    if addr.startswith("+1") and len(addr) == 12:
        return f"({addr[2:5]}) {addr[5:8]}-{addr[8:]}"
    return addr


# ──────────────────────────────────────────────────────────────────────────────
# Widgets
# ──────────────────────────────────────────────────────────────────────────────

class ThreadItem(ListItem):
    def __init__(self, thread: Thread) -> None:
        super().__init__()
        self.thread = thread

    def compose(self) -> ComposeResult:
        unread = f" [{self.thread.unread_count}]" if self.thread.unread_count else ""
        name = fmt_number(self.thread.address)
        yield Label(f"[b]{name}[/b]{unread}", classes="thread-name")
        yield Label(self.thread.snippet[:60], classes="thread-snippet")
        yield Label(fmt_date(self.thread.date_ms), classes="thread-date")


class MessageBubble(Static):
    def __init__(self, msg: Message) -> None:
        direction = "sent" if msg.is_sent else "received"
        ts = fmt_date(msg.date_ms)
        # Use markup-safe escaping
        body = msg.body.replace("[", "\\[")
        content = f"{body}\n[dim]{ts}[/dim]"
        super().__init__(content, classes=f"bubble {direction}")


class ComposeBar(Horizontal):
    """Bottom bar with text input and send button."""

    def compose(self) -> ComposeResult:
        yield Input(placeholder="Type a message…", id="compose-input")
        yield Label("[b] Send [/b]", id="send-btn", classes="send-btn")


# ──────────────────────────────────────────────────────────────────────────────
# Main App
# ──────────────────────────────────────────────────────────────────────────────

class SMSApp(App):
    CSS = """
    Screen {
        layout: horizontal;
    }

    /* ── sidebar ── */
    #sidebar {
        width: 32;
        border-right: solid $primary;
    }
    #sidebar-header {
        background: $primary;
        color: $text;
        padding: 0 1;
        height: 3;
        content-align: center middle;
    }
    ThreadItem {
        padding: 0 1;
        height: 4;
    }
    ThreadItem > .thread-name {
        text-style: bold;
    }
    ThreadItem > .thread-snippet {
        color: $text-muted;
        overflow: hidden;
    }
    ThreadItem > .thread-date {
        color: $text-muted;
        text-align: right;
    }
    ThreadItem:focus, ThreadItem.-highlight {
        background: $accent;
    }

    /* ── chat pane ── */
    #chat-pane {
        layout: vertical;
    }
    #chat-header {
        background: $surface;
        border-bottom: solid $primary;
        padding: 0 2;
        height: 3;
        content-align: left middle;
    }
    #messages {
        height: 1fr;
        padding: 1 2;
    }
    .bubble {
        margin: 0 0 1 0;
        padding: 0 1;
        max-width: 60%;
        border: round $surface;
    }
    .sent {
        align: right middle;
        background: $success-darken-2;
        margin-left: 40%;
    }
    .received {
        align: left middle;
        background: $surface;
        margin-right: 40%;
    }

    /* ── compose bar ── */
    ComposeBar {
        height: 3;
        border-top: solid $primary;
        padding: 0 1;
        align: left middle;
    }
    #compose-input {
        width: 1fr;
    }
    .send-btn {
        background: $success;
        color: $text;
        padding: 0 2;
        margin-left: 1;
        border: none;
    }
    .send-btn:hover {
        background: $success-lighten-1;
    }

    /* ── status bar ── */
    #status {
        background: $warning;
        color: black;
        padding: 0 1;
        height: 1;
    }
    """

    BINDINGS = [
        Binding("ctrl+r", "refresh", "Refresh"),
        Binding("ctrl+n", "new_conversation", "New"),
        Binding("escape", "focus_threads", "Threads"),
        Binding("ctrl+q", "quit", "Quit"),
    ]

    current_thread: reactive[Thread | None] = reactive(None)

    def __init__(self, phone: Phone) -> None:
        super().__init__()
        self.phone = phone
        self._threads: list[Thread] = []
        self.title = "SMS"

    # ── layout ───────────────────────────────────────────────────────────────

    def compose(self) -> ComposeResult:
        yield Header(show_clock=True)
        with Horizontal():
            with Vertical(id="sidebar"):
                yield Label("Conversations", id="sidebar-header")
                yield ListView(id="thread-list")
            with Vertical(id="chat-pane"):
                yield Label("Select a conversation", id="chat-header")
                yield ScrollableContainer(id="messages")
                yield ComposeBar()
        yield Footer()

    # ── lifecycle ─────────────────────────────────────────────────────────────

    def on_mount(self) -> None:
        self.load_threads()

    # ── data loading ──────────────────────────────────────────────────────────

    def load_threads(self) -> None:
        try:
            self._threads = self.phone.list_threads(limit=40)
        except ADBError as e:
            self.notify(str(e), severity="error", timeout=10)
            return

        thread_list = self.query_one("#thread-list", ListView)
        thread_list.clear()
        for t in self._threads:
            thread_list.append(ThreadItem(t))

    def load_messages(self, thread: Thread) -> None:
        try:
            messages = self.phone.get_messages(thread.thread_id, limit=60)
        except ADBError as e:
            self.notify(str(e), severity="error", timeout=8)
            return

        messages_pane = self.query_one("#messages", ScrollableContainer)
        messages_pane.remove_children()
        for msg in messages:
            messages_pane.mount(MessageBubble(msg))
        # Scroll to bottom
        self.call_after_refresh(messages_pane.scroll_end, animate=False)

        # Update header
        header = self.query_one("#chat-header", Label)
        header.update(f"[b]{fmt_number(thread.address)}[/b]")

    # ── events ────────────────────────────────────────────────────────────────

    @on(ListView.Selected, "#thread-list")
    def on_thread_selected(self, event: ListView.Selected) -> None:
        item = event.item
        if isinstance(item, ThreadItem):
            self.current_thread = item.thread
            self.load_messages(item.thread)
            # Focus compose input
            try:
                self.query_one("#compose-input", Input).focus()
            except NoMatches:
                pass

    @on(Input.Submitted, "#compose-input")
    def on_compose_submitted(self, event: Input.Submitted) -> None:
        self._send_message(event.value)
        event.input.value = ""

    @on(Label.Clicked, "#send-btn")
    def on_send_clicked(self) -> None:
        inp = self.query_one("#compose-input", Input)
        self._send_message(inp.value)
        inp.value = ""

    def _send_message(self, text: str) -> None:
        text = text.strip()
        if not text or self.current_thread is None:
            return
        number = self.current_thread.address.split()[0]  # handle multi-recipient
        try:
            self.phone.send_sms(number, text)
            self.notify(f"Message sent to {fmt_number(number)}", timeout=3)
            # Reload messages after a short delay so the sent message appears
            self.set_timer(1.5, lambda: self.load_messages(self.current_thread))
        except ADBError as e:
            self.notify(f"Send failed: {e}", severity="error", timeout=8)

    # ── actions ───────────────────────────────────────────────────────────────

    def action_refresh(self) -> None:
        self.load_threads()
        if self.current_thread:
            self.load_messages(self.current_thread)
        self.notify("Refreshed", timeout=2)

    def action_new_conversation(self) -> None:
        self.notify(
            "Type a number in the compose bar and prefix it with 'TO:<number>: '",
            timeout=5,
        )

    def action_focus_threads(self) -> None:
        self.query_one("#thread-list", ListView).focus()


# ──────────────────────────────────────────────────────────────────────────────
# Entry point
# ──────────────────────────────────────────────────────────────────────────────

def main() -> None:
    parser = argparse.ArgumentParser(
        description="Linux SMS App — text from your Android phone via ADB",
    )
    parser.add_argument("--host", help="Phone IP for wireless ADB (e.g. 192.168.1.42)")
    parser.add_argument("--port", type=int, default=5555, help="Wireless ADB port (default 5555)")
    parser.add_argument("--serial", help="ADB device serial number")
    args = parser.parse_args()

    phone = Phone(serial=args.serial)

    print("Connecting to phone via ADB…")
    try:
        status = phone.connect(host=args.host, port=args.port)
        print(status)
    except ADBError as e:
        print(f"\nERROR: {e}\n", file=sys.stderr)
        print("Troubleshooting steps:", file=sys.stderr)
        print("  1. Enable Developer Options on your phone", file=sys.stderr)
        print("     (Settings → About Phone → tap Build Number 7 times)", file=sys.stderr)
        print("  2. Enable USB Debugging in Developer Options", file=sys.stderr)
        print("  3. Plug phone in via USB and accept the auth prompt on the phone", file=sys.stderr)
        print("  4. For wireless: run `adb tcpip 5555` first, then use --host <phone-ip>", file=sys.stderr)
        sys.exit(1)

    own_number = phone.get_own_number()
    if own_number:
        print(f"Your number: {own_number}")

    app = SMSApp(phone)
    app.run()


if __name__ == "__main__":
    main()
