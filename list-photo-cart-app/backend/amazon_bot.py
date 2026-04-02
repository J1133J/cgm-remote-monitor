"""
Amazon browser automation via Playwright.

Flow:
  1. AmazonBot.start()  – launches browser (visible so the user can complete 2-FA)
  2. AmazonBot.login()  – navigates to sign-in, fills creds, waits for the user to finish MFA
  3. AmazonBot.save_session() / AmazonBot.load_session()  – persist cookies
  4. AmazonBot.scrape_order_history()  – cache past Whole Foods / Fresh orders
  5. AmazonBot.search(item)  – return top results from Whole Foods storefront
  6. AmazonBot.add_to_cart(asin)  – open product page and click Add to Cart
  7. AmazonBot.close()
"""

import asyncio
import json
import urllib.parse
from pathlib import Path
from typing import Optional

from playwright.async_api import async_playwright, Browser, BrowserContext, Page

SESSION_FILE = Path.home() / ".list-photo-cart-app" / "amazon_session.json"


class AmazonBot:
    def __init__(self, email: str, password: str, headless: bool = False):
        self.email = email
        self.password = password
        self.headless = headless
        self._playwright = None
        self.browser: Optional[Browser] = None
        self.context: Optional[BrowserContext] = None
        self.page: Optional[Page] = None
        self.logged_in = False

    # ── Lifecycle ─────────────────────────────────────────────────────────────

    async def start(self):
        self._playwright = await async_playwright().start()
        self.browser = await self._playwright.chromium.launch(
            headless=self.headless,
            args=["--disable-blink-features=AutomationControlled"],
        )
        # Restore saved cookies if available
        storage = {}
        if SESSION_FILE.exists():
            try:
                storage = json.loads(SESSION_FILE.read_text())
            except Exception:
                pass

        self.context = await self.browser.new_context(
            storage_state=storage if storage else None,
            viewport={"width": 1280, "height": 800},
            user_agent=(
                "Mozilla/5.0 (X11; Linux x86_64) "
                "AppleWebKit/537.36 (KHTML, like Gecko) "
                "Chrome/124.0.0.0 Safari/537.36"
            ),
        )
        self.page = await self.context.new_page()

    async def close(self):
        if self.context:
            await self.save_session()
        if self.browser:
            await self.browser.close()
        if self._playwright:
            await self._playwright.stop()

    # ── Session persistence ───────────────────────────────────────────────────

    async def save_session(self):
        if self.context:
            state = await self.context.storage_state()
            SESSION_FILE.parent.mkdir(parents=True, exist_ok=True)
            SESSION_FILE.write_text(json.dumps(state))

    def has_saved_session(self) -> bool:
        return SESSION_FILE.exists() and SESSION_FILE.stat().st_size > 10

    # ── Login ─────────────────────────────────────────────────────────────────

    async def is_signed_in(self) -> bool:
        await self.page.goto("https://www.amazon.com/", wait_until="domcontentloaded")
        # Signed-in users see "Hello, <name>" in the nav
        text = await self.page.inner_text("#nav-link-accountList-nav-line-1")
        return "hello" in text.lower() or "account" in text.lower()

    async def login(self) -> bool:
        """
        Attempt login. Returns True when the user is fully signed in.
        For 2-FA the browser stays visible so the user can complete it.
        """
        if self.has_saved_session():
            try:
                if await self.is_signed_in():
                    self.logged_in = True
                    return True
            except Exception:
                pass  # session expired – fall through to fresh login

        await self.page.goto(
            "https://www.amazon.com/ap/signin?"
            "openid.pape.max_auth_age=0&"
            "openid.ns=http%3A%2F%2Fspecs.openid.net%2Fauth%2F2.0&"
            "openid.mode=checkid_setup&"
            "openid.ns.pape=http%3A%2F%2Fspecs.openid.net%2Fextensions%2Fpape%2F1.0",
            wait_until="domcontentloaded",
        )

        # Fill e-mail
        await self.page.fill("#ap_email", self.email)
        await self.page.click("#continue")
        await self.page.wait_for_load_state("domcontentloaded")

        # Fill password
        try:
            await self.page.fill("#ap_password", self.password)
            await self.page.click("#signInSubmit")
        except Exception:
            pass  # some flows skip straight to password

        # Wait up to 2 minutes for MFA / CAPTCHA completion
        try:
            await self.page.wait_for_url("https://www.amazon.com/**", timeout=120_000)
        except Exception:
            pass

        self.logged_in = await self.is_signed_in()
        if self.logged_in:
            await self.save_session()
        return self.logged_in

    # ── Product search ────────────────────────────────────────────────────────

    async def search(self, query: str, limit: int = 8) -> list[dict]:
        """
        Search Amazon Whole Foods / Fresh storefront and return product cards.
        Each card: {asin, name, price, image, url}
        """
        encoded = urllib.parse.quote_plus(query)
        # Try Whole Foods first, fall back to Amazon Fresh
        for store_id in ("wholefoods", "amazonfresh"):
            url = f"https://www.amazon.com/s?k={encoded}&i={store_id}"
            await self.page.goto(url, wait_until="domcontentloaded")
            await asyncio.sleep(1)

            results = await self._extract_search_results(limit)
            if results:
                return results

        return []

    async def _extract_search_results(self, limit: int) -> list[dict]:
        results = []
        cards = await self.page.query_selector_all(
            '[data-component-type="s-search-result"]'
        )
        for card in cards[:limit]:
            try:
                asin = await card.get_attribute("data-asin") or ""
                if not asin:
                    continue

                name_el = await card.query_selector("h2 a span")
                name = (await name_el.inner_text()).strip() if name_el else ""
                if not name:
                    continue

                price_whole = await card.query_selector(".a-price-whole")
                price_frac = await card.query_selector(".a-price-fraction")
                if price_whole:
                    pw = (await price_whole.inner_text()).replace(",", "").strip()
                    pf = (await price_frac.inner_text()).strip() if price_frac else "00"
                    price = f"${pw}.{pf}"
                else:
                    price = ""

                img_el = await card.query_selector(".s-image")
                image = await img_el.get_attribute("src") if img_el else ""

                results.append(
                    {
                        "asin": asin,
                        "name": name,
                        "price": price,
                        "image": image,
                        "url": f"https://www.amazon.com/dp/{asin}",
                    }
                )
            except Exception:
                continue
        return results

    # ── Add to cart ───────────────────────────────────────────────────────────

    async def add_to_cart(self, asin: str, quantity: int = 1) -> tuple[bool, str]:
        """
        Open the product page and click Add to Cart.
        Returns (success, message).
        """
        await self.page.goto(
            f"https://www.amazon.com/dp/{asin}", wait_until="domcontentloaded"
        )
        await asyncio.sleep(1)

        # Handle quantity
        if quantity > 1:
            try:
                qty_sel = await self.page.query_selector("#quantity")
                if qty_sel:
                    await qty_sel.select_option(str(min(quantity, 10)))
            except Exception:
                pass

        # Click Add to Cart
        btn = await self.page.query_selector("#add-to-cart-button")
        if not btn:
            btn = await self.page.query_selector('[name="submit.add-to-cart"]')
        if not btn:
            return False, "Add to Cart button not found"

        await btn.click()
        await self.page.wait_for_load_state("domcontentloaded")
        await asyncio.sleep(1)

        # Confirm success
        page_text = await self.page.inner_text("body")
        if (
            "added to cart" in page_text.lower()
            or "cart" in self.page.url.lower()
        ):
            return True, "Added successfully"

        return False, "Could not confirm item was added to cart"

    # ── Order history ─────────────────────────────────────────────────────────

    async def scrape_order_history(self, max_pages: int = 5) -> list[dict]:
        """
        Scrape recent Amazon orders for Whole Foods / Fresh items.
        Returns list of {asin, product_name, order_date}.
        """
        orders = []
        for page_num in range(max_pages):
            start_index = page_num * 10
            url = (
                "https://www.amazon.com/gp/your-account/order-history"
                f"?opt=ab&digitalOrders=0&unifiedOrders=0"
                f"&orderFilter=months-6&startIndex={start_index}"
            )
            await self.page.goto(url, wait_until="domcontentloaded")
            await asyncio.sleep(1)

            # Find Whole Foods / Amazon Fresh order groups
            order_cards = await self.page.query_selector_all(".order")
            if not order_cards:
                break

            for card in order_cards:
                try:
                    sold_by = await card.inner_text()
                    if "whole foods" not in sold_by.lower() and "fresh" not in sold_by.lower():
                        continue

                    date_el = await card.query_selector(".order-info .value span")
                    order_date = (await date_el.inner_text()).strip() if date_el else ""

                    items = await card.query_selector_all(".shipment .item-box")
                    for item in items:
                        name_el = await item.query_selector(".yohtmlc-product-title")
                        link_el = await item.query_selector("a[href*='/dp/']")
                        if not name_el or not link_el:
                            continue
                        name = (await name_el.inner_text()).strip()
                        href = await link_el.get_attribute("href") or ""
                        asin_match = __import__("re").search(r"/dp/([A-Z0-9]{10})", href)
                        if asin_match:
                            orders.append(
                                {
                                    "asin": asin_match.group(1),
                                    "product_name": name,
                                    "order_date": order_date,
                                }
                            )
                except Exception:
                    continue

            # Check for next page
            next_btn = await self.page.query_selector(".a-pagination .a-last a")
            if not next_btn:
                break

        return orders
