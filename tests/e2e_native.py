"""Simulates the Android app: bundled files on one origin (the 'APK'), hosted releases on another (the 'website').
Checks offline-from-first-launch, in-app data updates, rejection of tampered updates, and no service worker inside the app.
Run: python3 tests/e2e_native.py"""
import http.server, socketserver, threading, sys, tempfile, json
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from release_helpers import row, gtin, make_release, ROOT
import build_apk_assets
from playwright.sync_api import sync_playwright

FULL = {"medical_review_complete": True, "urdu_review_complete": True, "medical_reviewers": ["R"], "urdu_reviewers": ["U"], "reviewed_on": "2026-12-10",
        "signoff_held_by": "Owner", "public_statement_en": "Medical content reviewed by a physician who asked not to be named.", "public_statement_ur": "جائزہ لیا گیا۔"}
tmp = Path(tempfile.mkdtemp()); APK, WEB = tmp / "apk_www", tmp / "web"
PK = row(); MY = row(manufacturing_country="MY", barcode=gtin("599000000002"), status="contains_gluten", ev1_type="package_label", ev1_title="Panel", ingredients_text="rice flour, barley malt")
OLD = row(record_id="sample-old", name_en="Sample Old Product", name_ur="", variant_name="Std", barcode=gtin("599000000003"), status="considered_gf", ev1_type="celiac_organisation", ev1_title="List", brand="Other", brand_ur="")
NEW = row(record_id="sample-new", name_en="Sample New Product", name_ur="", variant_name="Std", barcode=gtin("599000000004"), brand="Other", brand_ur="")

class Handler(http.server.SimpleHTTPRequestHandler):
    root = None
    def __init__(s, *a, **k): super().__init__(*a, directory=str(s.root), **k)
    def log_message(s, *a): pass
    def end_headers(s): s.send_header("Cache-Control", "no-store"); s.send_header("Access-Control-Allow-Origin", "*"); super().end_headers()
def serve(root, port):
    h = type("H", (Handler,), {"root": root}); socketserver.TCPServer.allow_reuse_address = True
    srv = socketserver.TCPServer(("127.0.0.1", port), h); threading.Thread(target=srv.serve_forever, daemon=True).start(); return srv

results = []
def check(name, cond, extra=""):
    results.append(bool(cond)); print(("PASS " if cond else "FAIL ") + name + (f"  [{extra}]" if (extra and not cond) else ""))

# release 1 goes into the "APK"; release 2 is published on the "website"
code, d1 = make_release(tmp / "r1", [PK, MY, OLD], 2001, channel="public", review=FULL); assert code == 0
assert build_apk_assets.main(["--dist", str(d1), "--out", str(APK), "--remote-base", "http://127.0.0.1:8768/", "--allow-http"]) == 0
code, _ = make_release(tmp / "r1w", [PK, MY, OLD], 2001, channel="public", review=FULL, out=WEB); assert code == 0   # the website starts on the same release as the app
srv_apk, srv_web = serve(APK, 8767), serve(WEB, 8768)

with sync_playwright() as p:
    b = p.chromium.launch(); ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2)
    ua = ctx.new_page().evaluate("navigator.userAgent"); ctx.close()
    ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, user_agent=ua + " GlutenCheckAndroid/1", locale="en-GB")
    page = ctx.new_page(); errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto("http://127.0.0.1:8767/index.html"); page.click("[data-ack]"); page.wait_for_selector(".card")
    page.wait_for_timeout(600)
    old = page.locator(".card", has_text="Sample Old Product")
    check("app starts from its bundled data (release 1) and lists its products", old.count() == 1 and "Withdrawn" not in old.inner_text())
    check("no service worker is registered inside the app", page.evaluate("navigator.serviceWorker.getRegistrations().then(r => r.length)") == 0)
    check("a signed-off release shows no DRAFT banner, no PREVIEW marker", "DRAFT" not in page.inner_text("#banners") and "PREVIEW" not in page.inner_text("header"))
    page.click("[data-tab=about]")
    t = page.inner_text("#view")
    check("About shows the content-review statement and the privacy text", "asked not to be named" in t and "no accounts" in t)
    check("report link points to the configured address", "mailto:reports@example.org" in (page.locator("#view a").first.get_attribute("href") or ""))
    page.screenshot(path=str(ROOT / "docs/screenshots/10_app_about_en.png"), full_page=True)
    page.click("[data-tab=browse]")

    # ---- the website publishes release 2; the app picks it up ----
    code, _ = make_release(tmp / "r2", [PK, MY, NEW], 2002, channel="public", review=FULL, out=WEB); assert code == 0
    page.click("[data-sync]"); page.wait_for_function("document.querySelector('#banners').textContent.includes('latest version')", timeout=8000)
    check("update pulled from the hosted origin: new product appears", page.locator(".card", has_text="Sample New Product").count() == 1)
    check("product removed upstream is KEPT and shown as Withdrawn", old.count() == 1 and "Withdrawn" in old.inner_text())

    # ---- tampered updates are rejected, saved data untouched ----
    bundle = json.loads((WEB / "data/bundle.json").read_text(encoding="utf-8"))
    bundle["version"] = 2003; bundle["channel"] = "preview"
    (WEB / "data/bundle.json").write_text(json.dumps(bundle, ensure_ascii=False), encoding="utf-8")
    page.click("[data-sync]"); page.wait_for_function("document.querySelector('#banners').textContent.includes('rejected')", timeout=8000)
    check("a downgrade from public to preview data is rejected with a clear message", True)
    bundle["channel"] = "public"; bundle["version"] = 2004
    bundle["items"]["sample-crackers"]["variants"][0]["assessment"]["evidence"] = []
    (WEB / "data/bundle.json").write_text(json.dumps(bundle, ensure_ascii=False), encoding="utf-8")
    page.click("[data-sync]"); page.wait_for_function("document.querySelector('#banners').textContent.includes('rejected')", timeout=8000)
    page.fill("#q", "rice crackers"); page.locator(".card").first.click(); page.wait_for_selector(".target")
    check("a claim stripped of its evidence is rejected; the user still sees the evidence", "Manufacturer document" in page.inner_text("#view"))
    page.go_back(); page.fill("#q", "")
    (WEB / "data/bundle.json").write_text("<html>Please log in to the Wi-Fi</html>", encoding="utf-8")
    page.click("[data-sync]"); page.wait_for_function("document.querySelector('#banners').textContent.includes('Offline')", timeout=8000)
    check("a captive-portal page instead of data is treated as 'no connection', not as data", page.locator(".card").count() >= 3)

    # ---- offline ----
    srv_web.shutdown(); srv_web.server_close()
    page.click("[data-sync]"); page.wait_for_function("document.querySelector('#banners').textContent.includes('Offline')", timeout=8000)
    check("with the website unreachable the app keeps working from saved data", page.locator(".card", has_text="Sample Old Product").count() == 1)
    page.reload(); page.wait_for_selector(".card"); page.wait_for_timeout(500)   # restart the app while the website is down (the APK's own files are local)
    check("restart with the website unreachable still shows all saved products", page.locator(".card").count() >= 3 and page.locator(".card", has_text="Sample New Product").count() == 1)
    check("no uncaught errors", not errors, "; ".join(errors)[:300]); b.close()
srv_apk.shutdown(); bad = results.count(False)
print(f"\n{len(results)-bad}/{len(results)} in-app (Android-style) checks passed"); sys.exit(1 if bad else 0)
