"""SQLite database for preferences, session state, and cached order history."""

import sqlite3
import json
from datetime import datetime
from pathlib import Path
from typing import Optional

DB_PATH = Path.home() / ".list-photo-cart-app" / "data.db"


def get_conn() -> sqlite3.Connection:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(DB_PATH))
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    """Create tables on first run."""
    conn = get_conn()
    c = conn.cursor()
    c.executescript("""
        CREATE TABLE IF NOT EXISTS preferences (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            item_key TEXT NOT NULL UNIQUE,   -- normalized item name used as lookup key
            asin TEXT NOT NULL,
            product_name TEXT NOT NULL,
            product_image TEXT,
            price TEXT,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS order_history (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            asin TEXT NOT NULL,
            product_name TEXT NOT NULL,
            item_key TEXT NOT NULL,          -- normalized name for matching
            order_date TEXT NOT NULL,
            store TEXT                       -- 'whole_foods' or 'amazon_fresh'
        );

        CREATE TABLE IF NOT EXISTS sessions (
            id TEXT PRIMARY KEY,
            image_path TEXT,
            items TEXT NOT NULL DEFAULT '[]',  -- JSON array of item objects
            status TEXT NOT NULL DEFAULT 'pending',
            created_at TEXT NOT NULL
        );
    """)
    conn.commit()
    conn.close()


# ── Preferences ──────────────────────────────────────────────────────────────

def get_preference(item_key: str) -> Optional[dict]:
    conn = get_conn()
    row = conn.execute(
        "SELECT * FROM preferences WHERE item_key = ?", (item_key,)
    ).fetchone()
    conn.close()
    return dict(row) if row else None


def save_preference(item_key: str, asin: str, product_name: str,
                    product_image: str = "", price: str = ""):
    conn = get_conn()
    conn.execute("""
        INSERT INTO preferences (item_key, asin, product_name, product_image, price, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(item_key) DO UPDATE SET
            asin=excluded.asin,
            product_name=excluded.product_name,
            product_image=excluded.product_image,
            price=excluded.price,
            updated_at=excluded.updated_at
    """, (item_key, asin, product_name, product_image, price,
          datetime.utcnow().isoformat()))
    conn.commit()
    conn.close()


def get_all_preferences() -> list[dict]:
    conn = get_conn()
    rows = conn.execute("SELECT * FROM preferences ORDER BY updated_at DESC").fetchall()
    conn.close()
    return [dict(r) for r in rows]


def delete_preference(item_key: str):
    conn = get_conn()
    conn.execute("DELETE FROM preferences WHERE item_key = ?", (item_key,))
    conn.commit()
    conn.close()


# ── Order history ─────────────────────────────────────────────────────────────

def save_order_item(asin: str, product_name: str, item_key: str,
                    order_date: str, store: str = "whole_foods"):
    conn = get_conn()
    conn.execute("""
        INSERT OR IGNORE INTO order_history
            (asin, product_name, item_key, order_date, store)
        VALUES (?, ?, ?, ?, ?)
    """, (asin, product_name, item_key, order_date, store))
    conn.commit()
    conn.close()


def find_in_order_history(item_key: str) -> Optional[dict]:
    """Return the most recent matching order history entry."""
    conn = get_conn()
    row = conn.execute("""
        SELECT * FROM order_history
        WHERE item_key LIKE ?
        ORDER BY order_date DESC LIMIT 1
    """, (f"%{item_key}%",)).fetchone()
    conn.close()
    return dict(row) if row else None


# ── Sessions ──────────────────────────────────────────────────────────────────

def create_session(session_id: str, image_path: str = "") -> dict:
    conn = get_conn()
    now = datetime.utcnow().isoformat()
    conn.execute(
        "INSERT INTO sessions (id, image_path, items, status, created_at) VALUES (?,?,?,?,?)",
        (session_id, image_path, "[]", "pending", now)
    )
    conn.commit()
    conn.close()
    return {"id": session_id, "items": [], "status": "pending", "created_at": now}


def get_session(session_id: str) -> Optional[dict]:
    conn = get_conn()
    row = conn.execute("SELECT * FROM sessions WHERE id=?", (session_id,)).fetchone()
    conn.close()
    if not row:
        return None
    d = dict(row)
    d["items"] = json.loads(d["items"])
    return d


def update_session(session_id: str, items: list = None, status: str = None):
    conn = get_conn()
    if items is not None and status is not None:
        conn.execute(
            "UPDATE sessions SET items=?, status=? WHERE id=?",
            (json.dumps(items), status, session_id)
        )
    elif items is not None:
        conn.execute(
            "UPDATE sessions SET items=? WHERE id=?",
            (json.dumps(items), session_id)
        )
    elif status is not None:
        conn.execute(
            "UPDATE sessions SET status=? WHERE id=?",
            (status, session_id)
        )
    conn.commit()
    conn.close()
