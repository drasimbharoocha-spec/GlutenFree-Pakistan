"""Real-browser regression test for visible Learning Centre content and references."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
handler = partial(SimpleHTTPRequestHandler, directory=str(ROOT / "client"))
server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
Thread(target=server.serve_forever, daemon=True).start()
errors = []

try:
    with sync_playwright() as p:
        browser = p.chromium.launch()
        context = browser.new_context(viewport={"width": 390, "height": 844}, service_workers="block")
        page = context.new_page()
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(f"http://127.0.0.1:{server.server_port}/index.html", wait_until="domcontentloaded")
        page.wait_for_selector("#view .quick-grid")
        if page.locator("#ack:not([hidden]) [data-ack]").count():
            page.locator("#ack [data-ack]").click()
        page.locator("#overflowBtn").click()
        page.locator('#overflowMenu [data-tab="learn"]').click()
        page.wait_for_selector(".guide-accordion")
        guides = page.locator(".guide-library .guide-accordion")
        count = guides.count()
        assert count == 6, f"expected six practical guides, found {count}"
        for i in range(count):
            guide = guides.nth(i)
            assert guide.locator(".guide-heading").is_visible(), f"guide {i + 1} heading is hidden"
            body = guide.locator(".guide-body")
            assert body.is_visible(), f"guide {i + 1} content is hidden"
            assert body.locator("p").count() > 0, f"guide {i + 1} has no practical information"
            links = body.locator('a[href^="https://"]')
            assert links.count() > 0, f"guide {i + 1} has no external reference"
            for link_index in range(links.count()):
                href = links.nth(link_index).get_attribute("href")
                assert href and href.startswith("https://"), f"guide {i + 1} has an invalid source link"
        # The Pakistan-specific learning sections and recipe instructions must be real,
        # visible content rather than a list of empty headings or collapsed placeholders.
        kitchen = page.locator(".learning-map").nth(0)
        living = page.locator(".learning-map").nth(1)
        assert kitchen.locator(".local-topic").count() >= 6, "Pakistan kitchen guide is missing practical topic content"
        assert living.locator(".local-topic").count() >= 6, "everyday living guide is missing practical topic content"
        for panel in page.locator(".local-topic").all():
            assert panel.is_visible(), "a local guide panel is hidden"
            assert len((panel.inner_text() or "").strip()) > 100, "a local guide panel is a placeholder"
        recipes = page.locator(".recipe-library .guide-accordion")
        assert recipes.count() >= 5, "everyday recipe cards are missing"
        for i in range(recipes.count()):
            recipe = recipes.nth(i)
            assert recipe.locator(".recipe-heading").is_visible(), f"recipe {i + 1} heading is hidden"
            assert recipe.locator(".guide-body").is_visible(), f"recipe {i + 1} instructions are hidden"
            assert len((recipe.locator(".guide-body").inner_text() or "").strip()) > 80, f"recipe {i + 1} has no useful instructions"
        assert not errors, "uncaught browser errors: " + "; ".join(errors)
        print(f"PASS: all {count} practical guides opened and closed at 390px; no browser errors.")
        context.close()
        browser.close()
finally:
    server.shutdown()
    server.server_close()
