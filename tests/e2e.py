"""End-to-end browser test (headless Chromium): offline behaviour, sync, RTL, safety display.
Run: python3 tests/e2e.py   (serves client/ on localhost:8765)"""
import http.server, socketserver, threading, sys, os, json
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]; CLIENT = ROOT/"client"; SHOTS = ROOT/"docs"/"screenshots"; SHOTS.mkdir(parents=True, exist_ok=True)
class H(http.server.SimpleHTTPRequestHandler):
    def __init__(s,*a,**k): super().__init__(*a, directory=str(CLIENT), **k)
    def log_message(s,*a): pass
socketserver.TCPServer.allow_reuse_address = True
srv = socketserver.TCPServer(("127.0.0.1", 8765), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = "http://127.0.0.1:8765/index.html"
results = []
def check(name, cond, extra=""):
    results.append((name, bool(cond))); print(("PASS " if cond else "FAIL ") + name + (f"  [{extra}]" if (extra and not cond) else ""))

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, locale="en-GB")
    page = ctx.new_page(); errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    # The browser logs a console error for the sync fetch we deliberately fail while offline; nothing else is tolerated.
    state = {"offline": False}
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" and not (state["offline"] and "ERR_" in m.text) else None)
    page.goto(URL); page.wait_for_selector("[data-ack]")
    check("first-run acknowledgement is shown before the app is usable", page.is_visible("#ack"))
    page.screenshot(path=str(SHOTS/"00_ack_en.png"))
    page.click("[data-ack]"); page.wait_for_selector(".card")
    check("acknowledgement dismisses", not page.is_visible("#ack"))
    page.wait_for_function("document.querySelector('#banners')?.textContent.includes('changes applied')", timeout=8000)
    check("sample-data banner is visible", "SAMPLE DATA" in page.inner_text("#banners"))
    check("sync applied the 3 effective changes (1 stale replay ignored)", "3 changes applied" in page.inner_text("#banners"), page.inner_text("#banners"))
    page.screenshot(path=str(SHOTS/"01_home_en.png"))

    # withdrawal visible in list and detail, old status not shown
    choc = page.locator(".card", has_text="Sample Chocolate Bar")
    check("withdrawn product still listed with a Withdrawn badge", "Withdrawn" in choc.inner_text())
    check("withdrawn product does not show a gluten-free badge", "gluten-free" not in choc.inner_text().lower().replace("not suitable",""), choc.inner_text())
    check("new product arrived through sync", page.locator(".card", has_text="Flour Blend").count() == 1)

    # variants by country
    page.fill("#q", "chawal ke crackers")
    card = page.locator(".card").first
    check("Roman Urdu search finds product; list says Varies by variant", "Varies by variant" in card.inner_text(), card.inner_text())
    card.click(); page.wait_for_selector(".target")
    txt = page.inner_text("#view")
    check("detail shows both manufacturing countries", "Pakistan" in txt and "Malaysia" in txt)
    check("detail shows Verified for PK pack and Not suitable for MY pack", "Verified gluten-free" in txt and "Not suitable: contains gluten" in txt)
    check("detail shows evidence list", "Laboratory report" in txt and "Manufacturer document" in txt)
    page.screenshot(path=str(SHOTS/"02_detail_variants_en.png"), full_page=True)
    page.go_back()

    # updated assessment from feed replaced older one
    page.fill("#q", "biryani masala"); page.locator(".card").first.click(); page.wait_for_selector(".target")
    t = page.inner_text("#view")
    check("feed update applied (masala now Cross-contamination risk, stale replay ignored)", "Cross-contamination risk" in t and "STALE REPLAY" not in t, t[:300])
    page.go_back()

    # ingredient search
    page.fill("#q", "maida")
    t = page.inner_text("#view")
    check("maida search shows ingredient warning and product that lists it", "Contains gluten" in t and "Sample Pakora Mix" in t)

    # barcode: unknown is never 'safe'
    page.fill("#q", ""); page.click("[data-tab=scan]"); page.fill("#bc", "9990000000099"); page.click("[data-scan]")
    check("unknown barcode says not in database, not safe/unsafe", "does not mean the product is safe or unsafe" in page.inner_text("#view"))
    page.fill("#bc", "9990000000028"); page.click("[data-scan]")
    check("exact barcode returns the Malaysian variant", "Malaysia" in page.inner_text("#view"))

    # medicine: unverified is not unsafe, plus do-not-stop note
    page.click("[data-tab=browse]"); page.fill("#q", "tablet"); page.locator(".card").first.click(); page.wait_for_selector(".target")
    t = page.inner_text("#view")
    check("medicine shows Insufficient information + do-not-stop note", "Insufficient information" in t and "Do not stop a prescribed medicine" in t)
    page.go_back(); page.fill("#q", "")

    # city filter
    page.select_option("#citySel", "c_lahore"); page.fill("#q", "orange juice")
    check("Karachi-only outlet hidden when Lahore selected", page.locator(".card", has_text="Orange Juice").count() == 0)
    page.select_option("#citySel", "c_karachi")
    check("Karachi outlet visible when Karachi selected", page.locator(".card", has_text="Orange Juice").count() == 1)
    page.select_option("#citySel", ""); page.fill("#q", "")

    # ---------- OFFLINE ----------
    page.evaluate("navigator.serviceWorker.ready.then(()=>true)")
    ctx.set_offline(True); state['offline'] = True
    page.reload(); page.wait_for_selector(".card", timeout=8000)
    check("offline: app shell and data load after reload", page.locator(".card").count() >= 8)
    check("offline: withdrawal from earlier sync persisted", "Withdrawn" in page.locator(".card", has_text="Sample Chocolate Bar").inner_text())
    page.fill("#q", "sooji"); 
    check("offline: Roman Urdu ingredient search works", "Semolina" in page.inner_text("#view") or "سوجی" in page.inner_text("#view"))
    page.fill("#q", ""); page.click("[data-sync]"); page.wait_for_timeout(500)
    check("offline: sync fails gracefully with a clear message", "Offline" in page.inner_text("#banners"), page.inner_text("#banners"))
    page.screenshot(path=str(SHOTS/"03_offline_en.png"))

    # ---------- URDU / RTL (still offline) ----------
    page.click("#langBtn"); page.wait_for_function("document.documentElement.lang === 'ur'")
    check("Urdu: document direction is rtl", page.evaluate("document.documentElement.dir") == "rtl")
    check("Urdu: UI strings are Urdu (tab labels)", "براؤز" in page.inner_text("#tabs"))
    page.fill("#q", "رائس کریکرز")
    check("Urdu-script search finds the same product", page.locator(".card").count() >= 1 and "کریکرز" in page.inner_text("#view"))
    page.locator(".card").first.click(); page.wait_for_selector(".target")
    page.screenshot(path=str(SHOTS/"04_detail_variants_ur.png"), full_page=True)
    page.go_back(); page.fill("#q", ""); page.click("[data-tab=about]")
    page.screenshot(path=str(SHOTS/"05_about_ur.png"), full_page=True)

    # persistence: language survives reload
    page.reload(); page.wait_for_selector(".card, .banner")
    check("language preference persists across reload", page.evaluate("document.documentElement.lang") == "ur")
    check("no uncaught page errors or console errors", not errors, "; ".join(errors)[:300])
    b.close()

srv.shutdown()
failed = [n for n, ok in results if not ok]
print(f"\n{len(results)-len(failed)}/{len(results)} browser checks passed"); sys.exit(1 if failed else 0)
