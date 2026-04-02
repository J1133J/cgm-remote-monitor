"""Extract grocery items from an image using Claude Vision API."""

import base64
import json
import re
from pathlib import Path

import anthropic


def normalize_key(name: str) -> str:
    """Lowercase, strip punctuation, collapse spaces — used as DB lookup key."""
    name = name.lower().strip()
    name = re.sub(r"[^a-z0-9 ]", " ", name)
    return re.sub(r"\s+", " ", name).strip()


async def extract_items_from_image(image_bytes: bytes, api_key: str,
                                   media_type: str = "image/jpeg") -> list[dict]:
    """
    Send photo to Claude Vision and get back a structured list of grocery items.

    Returns a list of dicts, each with:
      name      – human-readable item name
      quantity  – integer count (default 1)
      notes     – brand, size, variant, or other qualifiers
      key       – normalized lookup key
    """
    client = anthropic.Anthropic(api_key=api_key)

    image_b64 = base64.standard_b64encode(image_bytes).decode("utf-8")

    prompt = (
        "This image shows a shopping list (handwritten, printed, or a mix). "
        "Extract every item on the list.\n\n"
        "Return ONLY a valid JSON array. Each element must have exactly these keys:\n"
        '  "name"     : string – the cleaned item name (e.g. "organic whole milk")\n'
        '  "quantity" : integer – how many to buy (default 1 if not specified)\n'
        '  "notes"    : string – brand, size, flavour, or other qualifier (empty string if none)\n\n'
        "Do not include any text outside the JSON array."
    )

    message = client.messages.create(
        model="claude-opus-4-6",
        max_tokens=1024,
        messages=[
            {
                "role": "user",
                "content": [
                    {
                        "type": "image",
                        "source": {
                            "type": "base64",
                            "media_type": media_type,
                            "data": image_b64,
                        },
                    },
                    {"type": "text", "text": prompt},
                ],
            }
        ],
    )

    raw = message.content[0].text.strip()

    # Strip markdown fences if Claude wrapped the JSON
    raw = re.sub(r"^```[a-z]*\n?", "", raw)
    raw = re.sub(r"\n?```$", "", raw)

    items = json.loads(raw)

    # Normalise and add lookup key
    cleaned = []
    for item in items:
        name = str(item.get("name", "")).strip()
        if not name:
            continue
        cleaned.append(
            {
                "name": name,
                "quantity": int(item.get("quantity", 1) or 1),
                "notes": str(item.get("notes", "") or ""),
                "key": normalize_key(name),
            }
        )

    return cleaned
