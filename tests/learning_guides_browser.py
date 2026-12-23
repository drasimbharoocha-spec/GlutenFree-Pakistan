"""Real-browser regression test for learning-page guide accordions."""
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
        guides = page.locator(".guide-accordion")
        count = guides.count()
        assert page.evaluate("typeof window.toggleLearningGuide") == "function", "current guide handler did not load"
        assert count >= 5, f"expected at least five practical guides, found {count}"
        for i in range(count):
            details = guides.nth(i)
            summary = details.locator(":scope > .guide-summary")
            summary.click()
            assert "is-open" in (details.get_attribute("class") or ""), f"guide {i + 1} did not open"
            assert details.locator(".guide-body").is_visible(), f"guide {i + 1} body is not visible"
            summary.click()
            assert "is-open" not in (details.get_attribute("class") or ""), f"guide {i + 1} did not close"
        assert not errors, "uncaught browser errors: " + "; ".join(errors)
        print(f"PASS: all {count} practical guides opened and closed at 390px; no browser errors.")
        context.close()
        browser.close()
finally:
    server.shutdown()
    server.server_close()
