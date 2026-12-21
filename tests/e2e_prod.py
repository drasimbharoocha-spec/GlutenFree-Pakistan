"""End-to-end test of the REAL release path: reviewer CSV -> importer -> dist/ -> browser, then a second release pushed to an already-installed app.
Run: python3 tests/e2e_prod.py"""
import http.server, socketserver, threading, sys, tempfile, json
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from release_helpers import row, gtin, make_release, ROOT
from playwright.sync_api import sync_playwright

SHOTS = ROOT / "docs/screenshots"; SHOTS.mkdir(parents=True, exist_ok=True)
tmp = Path(tempfile.mkdtemp()); DIST = tmp / "dist"
A_PK = row()
A_MY = row(manufacturing_country="MY", barcode=gtin("599000000002"), status="contains_gluten", ev1_type="package_label", ev1_title="Ingredient panel photo",
           ingredients_text="rice flour, barley malt extract", rationale="Barley malt extract is listed.", rationale_ur="اجزاء میں جو کا مالٹ ایکسٹریکٹ درج ہے۔")
JUICE = row(record_id="sample-juice", item_type="menu_item", category="restaurant", brand="", brand_ur="", name_en="Fresh Orange Juice (Sample Bar)", name_ur="تازہ سنگترے کا جوس",
            variant_name="", pack_size="", market_country="", manufacturing_country="", barcode="", ingredients_text="", allergen_text="", status="conditional",
            conditions="Ask for no biscuit topping.", conditions_ur="بسکٹ والی ٹاپنگ نہ ڈلوائیں۔", limitations="This branch only.", outlet_business="Sample Bar", outlet_branch="Clifton",
            outlet_address="Sample address", cities="karachi", shared_equipment="yes", reviewed_at="2026-12-10", next_review_at="2027-01-10", ev1_type="other", ev1_title="Visit note", ev1_date="2026-12-09")
GONE = row(record_id="sample-removed", name_en="Sample Removed Product", name_ur="", variant_name="Std", barcode=gtin("599000000003"), status="considered_gf",
           ev1_type="celiac_organisation", ev1_title="Society list", ingredients_text="maize flour, salt", brand="Other Brand", brand_ur="")

class H(http.server.SimpleHTTPRequestHandler):
    def __init__(s, *a, **k): super().__init__(*a, directory=str(DIST), **k)
    def log_message(s, *a): pass
    def end_headers(s): s.send_header("Cache-Control", "no-cache"); super().end_headers()

results = []
def check(name, cond, extra=""):
    results.append(bool(cond)); print(("PASS " if cond else "FAIL ") + name + (f"  [{extra}]" if (extra and not cond) else ""))

code, _ = make_release(tmp, [A_PK, A_MY, JUICE, GONE], 1001); assert code == 0
socketserver.TCPServer.allow_reuse_address = True
srv = socketserver.TCPServer(("127.0.0.1", 8766), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = "http://127.0.0.1:8766/index.html"

with sync_playwright() as p:
    b = p.chromium.launch(); ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, locale="en-GB")
    page = ctx.new_page(); errors = []; st = {"offline": False}
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" and not (st["offline"] and "ERR_" in m.text) and "404" not in m.text else None)
    page.goto(URL); page.click("[data-ack]"); page.wait_for_selector(".card")
    bnr = page.inner_text("#banners"); head = page.inner_text("header")
    check("real release: no SAMPLE DATA banner", "SAMPLE DATA" not in bnr)
    check("preview release: PREVIEW marker and DRAFT medical banner are shown", "PREVIEW" in head and "DRAFT CONTENT" in bnr, head + bnr)
    check("three real catalogue entries listed", page.locator(".card").count() == 3, str(page.locator(".card").count()))
    page.screenshot(path=str(SHOTS/"06_release_home_en.png"))

    page.click("[data-tab=ing]")
    t = page.inner_text("#view")
    check("Ingredients guide: dangerous terms first, incl. Pakistani words", t.index("Contains gluten") < t.index("May contain gluten") and all(w in t for w in ["atta", "maida", "semolina", "dalia", "seviyan"]))
    check("Ingredients guide shows Roman Urdu spellings", "sooji" in t and "daliya" in t and "sewaiyan" in t)
    check("loose-stock caution present for besan/daal/chana", t.count("Loose or open-sack") >= 3, str(t.count("Loose or open-sack")))
    page.screenshot(path=str(SHOTS/"07_ingredient_guide_en.png"), full_page=True)
    page.fill("#q", "rai")
    t = page.inner_text("#view"); check("'rai' finds mustard seed, not rye", "mustard seed" in t.lower() and "Rye" not in t)
    page.fill("#q", "")

    page.click("[data-tab=browse]"); page.fill("#q", "chawal"); page.fill("#q", "rice crackers"); page.locator(".card").first.click(); page.wait_for_selector(".target")
    t = page.inner_text("#view")
    check("CSV-imported product: PK verified and MY not suitable, shown separately", "Verified gluten-free" in t and "Not suitable: contains gluten" in t and "Pakistan" in t and "Malaysia" in t)
    check("report-a-problem link is a mailto to the configured contact", "mailto:reports@example.org" in page.locator("a.btn").first.get_attribute("href"))
    bundle_text = page.evaluate("fetch('data/bundle.json').then(r=>r.text())")
    check("reviewer names are NOT in the public bundle", "Ayesha" not in bundle_text and "Bilal" not in bundle_text)
    check("audit log is not publicly reachable", page.evaluate("fetch('audit_log.json').then(r=>r.status)") == 404)
    page.go_back(); page.fill("#q", "")
    page.click("[data-tab=scan]"); page.fill("#bc", A_MY["barcode"]); page.click("[data-scan]")
    check("barcode from CSV resolves to the Malaysian variant", "Malaysia" in page.inner_text("#view"))

    # ----- Urdu content from the guide -----
    page.click("#langBtn"); page.wait_for_function("document.documentElement.lang==='ur'"); page.click("[data-tab=ing]")
    t = page.inner_text("#view")
    check("Urdu ingredient notes shown (maida)", "میدہ گندم کا باریک آٹا ہے۔" in t)
    check("Urdu mustard/rye warning present", "سرسوں جیسا بیج" in t)
    check("Urdu draft banner shown while Urdu review is incomplete", "مسودہ" in page.inner_text("#banners"))
    page.screenshot(path=str(SHOTS/"08_ingredient_guide_ur.png"), full_page=True)
    page.click("#langBtn"); page.wait_for_function("document.documentElement.lang==='en'")

    # ----- SECOND RELEASE pushed to an already-installed app -----
    page.evaluate("navigator.serviceWorker.ready.then(()=>true)")
    withdrawn_juice = {**JUICE, "withdrawn_reason": "Branch closed for renovation; preparation unknown.", "withdrawn_on": "2026-12-14"}
    code, _ = make_release(tmp, [A_PK, A_MY, withdrawn_juice], 1002); assert code == 0      # 'sample-removed' deleted from the sheet; juice withdrawn
    page.click("[data-tab=browse]"); page.click("[data-sync]")
    page.wait_for_function("document.querySelector('#banners').textContent.includes('latest version')", timeout=8000)
    check("release 2 reaches the installed app via Check for updates", True)
    gone = page.locator(".card", has_text="Sample Removed Product")
    check("a product deleted from the sheet is KEPT and shown as Withdrawn (never silently deleted)", gone.count() == 1 and "Withdrawn" in gone.inner_text())
    gone.click(); page.wait_for_selector(".target")
    check("removed-product detail says do not assume it is safe", "Do not assume it is safe" in page.inner_text("#view"))
    page.go_back()
    j = page.locator(".card", has_text="Orange Juice")
    check("explicitly withdrawn outlet item shows Withdrawn badge", "Withdrawn" in j.inner_text())
    j.click(); page.wait_for_selector(".target"); check("withdrawal reason from the sheet is displayed", "Branch closed for renovation" in page.inner_text("#view")); page.go_back()
    page.screenshot(path=str(SHOTS/"09_release2_withdrawals_en.png"), full_page=True)

    # ----- offline after update -----
    ctx.set_offline(True); st["offline"] = True
    page.reload(); page.wait_for_selector(".card", timeout=8000)
    check("offline after update: withdrawals still visible", page.locator(".card", has_text="Withdrawn").count() >= 2)
    page.click("[data-tab=ing]"); check("offline: ingredient guide works", "atta" in page.inner_text("#view"))
    check("no uncaught errors", not errors, "; ".join(errors)[:300]); b.close()

srv.shutdown(); bad = results.count(False)
print(f"\n{len(results)-bad}/{len(results)} release-path checks passed"); sys.exit(1 if bad else 0)
