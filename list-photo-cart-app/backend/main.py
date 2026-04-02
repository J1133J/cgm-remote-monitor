"""
FastAPI backend for the List Photo Cart App.

Endpoints:
  POST /api/upload              – Upload image → parse items → check preferences
  GET  /api/session/{id}        – Fetch session state
  POST /api/search              – Search Amazon for a specific item
  POST /api/confirm             – Finalise item choices and add all to cart
  GET  /api/cart-progress/{id}  – SSE stream of cart-addition progress
  GET  /api/preferences         – List all saved preferences
  DELETE /api/preferences/{key} – Remove a preference
  POST /api/setup/test          – Verify credentials (launch browser login)
  GET  /api/health              – Liveness check
"""

import asyncio
import json
import mimetypes
import os
import uuid
from pathlib import Path
from typing import AsyncGenerator

import aiofiles
from dotenv import load_dotenv
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from .amazon_bot import AmazonBot
from .database import (
    create_session,
    delete_preference,
    find_in_order_history,
    get_all_preferences,
    get_preference,
    get_session,
    init_db,
    save_order_item,
    save_preference,
    update_session,
)
from .image_parser import extract_items_from_image, normalize_key

# ── Config ────────────────────────────────────────────────────────────────────

load_dotenv()

ANTHROPIC_API_KEY = os.getenv("ANTHROPIC_API_KEY", "")
AMAZON_EMAIL = os.getenv("AMAZON_EMAIL", "")
AMAZON_PASSWORD = os.getenv("AMAZON_PASSWORD", "")
UPLOAD_DIR = Path.home() / ".list-photo-cart-app" / "uploads"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

FRONTEND_DIR = Path(__file__).parent.parent / "frontend"

# Shared bot instance (one browser session at a time)
_bot: AmazonBot | None = None
_bot_lock = asyncio.Lock()

# In-memory SSE queues keyed by session_id
_progress_queues: dict[str, asyncio.Queue] = {}

# ── App setup ─────────────────────────────────────────────────────────────────

app = FastAPI(title="List Photo Cart App", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
async def startup():
    init_db()


# ── Helper: get/create bot ────────────────────────────────────────────────────

async def get_bot() -> AmazonBot:
    global _bot
    async with _bot_lock:
        if _bot is None:
            if not AMAZON_EMAIL or not AMAZON_PASSWORD:
                raise HTTPException(
                    status_code=400,
                    detail="Amazon credentials not configured. Edit .env and restart.",
                )
            _bot = AmazonBot(AMAZON_EMAIL, AMAZON_PASSWORD, headless=False)
            await _bot.start()
        return _bot


# ── Request/Response models ───────────────────────────────────────────────────

class SearchRequest(BaseModel):
    query: str
    session_id: str | None = None


class ItemChoice(BaseModel):
    key: str             # normalized item key
    name: str            # human-readable name from parsed list
    quantity: int = 1
    asin: str            # chosen ASIN
    product_name: str
    product_image: str = ""
    price: str = ""
    save_preference: bool = True


class ConfirmRequest(BaseModel):
    session_id: str
    choices: list[ItemChoice]  # items that needed user selection


# ── Endpoints ─────────────────────────────────────────────────────────────────

@app.get("/api/health")
async def health():
    return {"status": "ok"}


# ── Upload & parse ────────────────────────────────────────────────────────────

@app.post("/api/upload")
async def upload_image(file: UploadFile = File(...)):
    """
    Accept an image of a grocery list.
    1. Save to disk.
    2. Use Claude Vision to extract items.
    3. Check each item against preference DB / order history.
    4. Return session with items split into auto-add vs needs-selection.
    """
    if not ANTHROPIC_API_KEY:
        raise HTTPException(
            status_code=400, detail="ANTHROPIC_API_KEY not set in .env"
        )

    # Save upload
    ext = Path(file.filename or "img.jpg").suffix or ".jpg"
    session_id = uuid.uuid4().hex
    save_path = UPLOAD_DIR / f"{session_id}{ext}"

    async with aiofiles.open(save_path, "wb") as f:
        content = await file.read()
        await f.write(content)

    # Detect MIME type
    media_type, _ = mimetypes.guess_type(str(save_path))
    if not media_type or not media_type.startswith("image/"):
        media_type = "image/jpeg"

    # Parse with Claude Vision
    try:
        raw_items = await extract_items_from_image(content, ANTHROPIC_API_KEY, media_type)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Image parsing failed: {e}")

    if not raw_items:
        raise HTTPException(
            status_code=422,
            detail="No grocery items found in the image. Please try a clearer photo.",
        )

    # Enrich each item with preference / order-history data
    items = []
    for item in raw_items:
        key = item["key"]
        pref = get_preference(key)
        history = find_in_order_history(key) if not pref else None

        enriched = {**item, "status": "pending", "search_results": []}

        if pref:
            enriched["status"] = "auto"
            enriched["asin"] = pref["asin"]
            enriched["product_name"] = pref["product_name"]
            enriched["product_image"] = pref["product_image"]
            enriched["price"] = pref["price"]
        elif history:
            enriched["status"] = "auto"
            enriched["asin"] = history["asin"]
            enriched["product_name"] = history["product_name"]
            enriched["product_image"] = ""
            enriched["price"] = ""
        else:
            enriched["status"] = "needs_selection"

        items.append(enriched)

    create_session(session_id, str(save_path))
    update_session(session_id, items=items, status="awaiting_confirmation")

    return {
        "session_id": session_id,
        "items": items,
        "auto_count": sum(1 for i in items if i["status"] == "auto"),
        "selection_count": sum(1 for i in items if i["status"] == "needs_selection"),
    }


# ── Get session ───────────────────────────────────────────────────────────────

@app.get("/api/session/{session_id}")
async def get_session_route(session_id: str):
    session = get_session(session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
    return session


# ── Amazon search ─────────────────────────────────────────────────────────────

@app.post("/api/search")
async def search_item(req: SearchRequest):
    """Search Amazon Whole Foods for a query. Returns up to 8 product cards."""
    bot = await get_bot()
    if not bot.logged_in:
        ok = await bot.login()
        if not ok:
            raise HTTPException(
                status_code=401,
                detail="Amazon login failed. Check credentials or complete 2-FA in the browser window.",
            )
    results = await bot.search(req.query)
    return {"results": results}


# ── Confirm & add to cart ─────────────────────────────────────────────────────

@app.post("/api/confirm")
async def confirm_and_add(req: ConfirmRequest):
    """
    Merge user-selected choices back into the session, save preferences,
    then kick off background cart-addition.
    """
    session = get_session(req.session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")

    # Build a lookup of user choices by key
    choice_map = {c.key: c for c in req.choices}

    items = session["items"]
    for item in items:
        key = item["key"]
        if key in choice_map:
            c = choice_map[key]
            item["asin"] = c.asin
            item["product_name"] = c.product_name
            item["product_image"] = c.product_image
            item["price"] = c.price
            item["status"] = "auto"
            if c.save_preference:
                save_preference(key, c.asin, c.product_name, c.product_image, c.price)

    update_session(req.session_id, items=items, status="adding_to_cart")

    # Create SSE queue and launch background task
    q: asyncio.Queue = asyncio.Queue()
    _progress_queues[req.session_id] = q
    asyncio.create_task(_add_items_to_cart(req.session_id, items, q))

    return {"status": "started", "total": len(items)}


async def _add_items_to_cart(session_id: str, items: list, queue: asyncio.Queue):
    """Background task: iterate items and add each to Amazon cart."""
    try:
        bot = await get_bot()
        if not bot.logged_in:
            await bot.login()

        total = len(items)
        results = []

        for idx, item in enumerate(items):
            asin = item.get("asin", "")
            name = item["name"]

            if not asin:
                msg = {"type": "item", "index": idx, "total": total,
                       "name": name, "success": False, "error": "No product selected"}
                await queue.put(msg)
                results.append({**item, "cart_status": "skipped"})
                continue

            await queue.put(
                {"type": "item_start", "index": idx, "total": total, "name": name}
            )

            try:
                ok, detail = await bot.add_to_cart(asin, item.get("quantity", 1))
                status = "added" if ok else "failed"
                await queue.put(
                    {"type": "item", "index": idx, "total": total,
                     "name": name, "success": ok, "error": "" if ok else detail}
                )
                results.append({**item, "cart_status": status, "cart_detail": detail})
            except Exception as e:
                await queue.put(
                    {"type": "item", "index": idx, "total": total,
                     "name": name, "success": False, "error": str(e)}
                )
                results.append({**item, "cart_status": "error", "cart_detail": str(e)})

            # Small delay to look human
            await asyncio.sleep(0.8)

        update_session(session_id, items=results, status="complete")
        await queue.put({"type": "done", "total": total,
                         "added": sum(1 for r in results if r.get("cart_status") == "added")})

    except Exception as e:
        await queue.put({"type": "error", "message": str(e)})
        update_session(session_id, status="error")
    finally:
        _progress_queues.pop(session_id, None)


# ── SSE progress stream ───────────────────────────────────────────────────────

@app.get("/api/cart-progress/{session_id}")
async def cart_progress(session_id: str):
    """Server-Sent Events endpoint – streams cart addition progress."""
    queue = _progress_queues.get(session_id)
    if not queue:
        # Session may have already completed; return final status
        session = get_session(session_id)
        if session and session.get("status") == "complete":
            async def done_stream() -> AsyncGenerator[str, None]:
                yield f"data: {json.dumps({'type': 'already_done'})}\n\n"
            return StreamingResponse(done_stream(), media_type="text/event-stream")
        raise HTTPException(status_code=404, detail="No active cart operation")

    async def event_generator() -> AsyncGenerator[str, None]:
        while True:
            try:
                msg = await asyncio.wait_for(queue.get(), timeout=30)
                yield f"data: {json.dumps(msg)}\n\n"
                if msg.get("type") in ("done", "error"):
                    break
            except asyncio.TimeoutError:
                yield "data: {\"type\":\"heartbeat\"}\n\n"

    return StreamingResponse(event_generator(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


# ── Preferences CRUD ──────────────────────────────────────────────────────────

@app.get("/api/preferences")
async def list_preferences():
    return {"preferences": get_all_preferences()}


@app.delete("/api/preferences/{item_key}")
async def remove_preference(item_key: str):
    delete_preference(item_key)
    return {"deleted": item_key}


# ── Amazon login / setup ──────────────────────────────────────────────────────

@app.post("/api/setup/login")
async def trigger_login():
    """
    Launch the Amazon login flow (opens a browser window).
    The user completes MFA manually, then the session is saved.
    """
    global _bot
    async with _bot_lock:
        if _bot:
            await _bot.close()
        _bot = AmazonBot(AMAZON_EMAIL, AMAZON_PASSWORD, headless=False)
        await _bot.start()
        ok = await _bot.login()
    return {"success": ok, "message": "Logged in" if ok else "Login incomplete – check browser"}


@app.post("/api/setup/sync-history")
async def sync_order_history():
    """Scrape Amazon order history and cache Whole Foods items as preferences."""
    bot = await get_bot()
    if not bot.logged_in:
        ok = await bot.login()
        if not ok:
            raise HTTPException(status_code=401, detail="Not logged in to Amazon")

    orders = await bot.scrape_order_history(max_pages=5)
    for o in orders:
        key = normalize_key(o["product_name"])
        save_order_item(o["asin"], o["product_name"], key, o["order_date"])

    return {"synced": len(orders), "message": f"Cached {len(orders)} past order items"}


# ── Serve frontend ────────────────────────────────────────────────────────────

app.mount("/static", StaticFiles(directory=str(FRONTEND_DIR)), name="static")


@app.get("/")
async def serve_frontend():
    return FileResponse(str(FRONTEND_DIR / "index.html"))


@app.get("/{path:path}")
async def catch_all(path: str):
    fp = FRONTEND_DIR / path
    if fp.exists():
        return FileResponse(str(fp))
    return FileResponse(str(FRONTEND_DIR / "index.html"))
