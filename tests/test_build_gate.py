import io, json, contextlib, tempfile, unittest
from pathlib import Path
import sys
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import build_dist

def quiet(fn, *args):
    with contextlib.redirect_stdout(io.StringIO()) as stream:
        code = fn(*args)
    return code, stream.getvalue()

class CatalogueBuildTests(unittest.TestCase):
    def test_five_status_mapping(self):
        self.assertEqual(build_dist.status_from_label("Dedicated GF"), "considered_gf")
        self.assertEqual(build_dist.status_from_label("Labeled GF"), "considered_gf")
        self.assertEqual(build_dist.status_from_label("Naturally GF"), "conditional")
        self.assertEqual(build_dist.status_from_label("Unsafe / Avoid"), "contains_gluten")
        self.assertEqual(build_dist.status_from_label("Check Label"), "unverified")
        self.assertEqual(build_dist.status_from_label("", "verified_gf"), "verified_gf")

    def test_build_has_no_medical_or_urdu_review_gate(self):
        self.assertEqual(build_dist.gate("public", {
            "contact_email":"test@example.org", "site_url":"https://example.org/app/"
        }), [])
        self.assertEqual(build_dist.gate("public", {
            "contact_email":"test@example.org", "site_url":"http://example.org/"
        })[0].split(":")[0], "config/site.json")
        self.assertEqual(build_dist.gate("preview", {
            "contact_email":"test@example.org", "site_url":""
        }), [])

    def test_workbook_catalogue_is_imported_with_five_statuses(self):
        items = build_dist.build_catalogue_records({})
        self.assertGreaterEqual(len(items), 478)
        names = {x['name_en'] for x in items.values()}
        self.assertFalse(names.intersection({'Gold Flour Blend (Rice, Corn, Split Chickpeas)', 'Platinum Flour Blend (White Rice, Quinoa, Sorghum)', 'Silk Flour (Sorghum)', 'Salanty'}))
        statuses = {x["assessment"]["status"] for x in items.values()}
        self.assertTrue(statuses.issubset(build_dist.STATUSES))
        self.assertIn("wb_apple_cinnamon_cookies_nutri_gluten_naheed_100g", items)
        self.assertEqual(items["wb_apple_cinnamon_cookies_nutri_gluten_naheed_100g"]["assessment"]["status"], "verified_gf")
        by_name = {x["name_en"]: x for x in items.values()}
        self.assertEqual(by_name["Standard Low Cost Cocoa Powder"]["assessment"]["status"], "verified_gf")
        self.assertEqual(by_name["Nestle Cerelac Rice"]["assessment"]["status"], "contains_gluten")
        self.assertFalse(any("price_pkr" in (x.get("catalogue") or {}) for x in items.values()))
        self.assertEqual(items["wb_vital_wheat_gluten_powder_daraz_gf_search_tags_1kg"]["assessment"]["status"], "contains_gluten")
        self.assertTrue(all("review_state" not in x for x in items.values()))
        self.assertTrue(all("evidence" in x["assessment"] for x in items.values()))
        self.assertTrue(items["wb_organic_gluten_free_flour_organic_reana_foods_daraz_"]["image_url"].startswith("https://"))
        self.assertTrue(items["wb_cake_rusk_original_nutri_gluten_naheed_165g_8_pk"]["image_url"].startswith("https://"))
        self.assertTrue(items["wb_emco_gf_granola_hazelnut_honey_emco_fresh_basket_340"]["image_url"].startswith("https://"))
        self.assertTrue(items["wb_noms_nachos_cheddar_jalapeno_homemade_cuisine_hmc_1_"]["image_url"].startswith("https://"))
        self.assertTrue(items["wb_noms_nachos_thai_sweet_chilli_homemade_cuisine_hmc_1"]["image_url"].startswith("https://"))
        self.assertGreaterEqual(sum(bool(x.get("image_url")) for x in items.values()), 8)
        self.assertTrue(items["wb_burger_buns_infinite_gluten_free_pack_of_2"]["image_url"].startswith("data:image/webp;base64,"))
        self.assertGreaterEqual(sum(str(x.get("image_url", "")).startswith("data:image/webp;base64,") for x in items.values()), 42)
        self.assertTrue(items["wb_mini_chicken_pizza_6_baked_infinite_gluten_free_6_in"]["image_url"].startswith("data:image/webp;base64,"))
        self.assertTrue(items["wb_cookie_drops_double_chocolate_cup_infinite_gluten_fr"]["image_url"].startswith("data:image/webp;base64,"))
        self.assertTrue(items["wb_salted_caramel_sundae_infinite_gluten_free_1_serving"]["image_url"].startswith("data:image/webp;base64,"))
        print("Matched embedded product thumbnails:", [(rid, x["name_en"]) for rid, x in items.items() if x.get("image_url", "").startswith("data:image/webp;base64,")])
        self.assertTrue(any(x["name_en"] == "Lals Chocolate - Pure Dark 56%" and x.get("image_url") for x in items.values()))
        lals = next(x for x in items.values() if x["name_en"] == "Lals Chocolate - Pure Dark 56%")
        self.assertEqual(lals["assessment"]["status"], "verified_gf")
        self.assertTrue(any("lalschocolates.com" in (e.get("url") or "") for e in lals["assessment"]["evidence"]))

    def test_public_build_requires_no_review_signoff(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            site = root / "site.json"
            site.write_text(json.dumps({
                "contact_email":"test@example.org",
                "site_url":"https://example.org/gf/",
                "organisation":"Test"
            }), encoding="utf-8")
            out = root / "dist"
            code, log = quiet(build_dist.main, [
                "--channel","public","--out",str(out),"--site",str(site),"--version","4242"
            ])
            self.assertEqual(code, 0, log)
            bundle = json.loads((out / "data/bundle.json").read_text(encoding="utf-8"))
            self.assertFalse(bundle["sample"])
            self.assertEqual(bundle["version"],4242)
            self.assertGreaterEqual(len(bundle["items"]),246)
            self.assertEqual(len(bundle["services"]),2)
            self.assertIsInstance(bundle.get("news"), list)
            self.assertIsInstance(bundle.get("news_sources"), list)
            self.assertGreaterEqual(len(bundle["news_sources"]), 10)
            config = json.loads((out / "config.json").read_text(encoding="utf-8"))
            self.assertEqual(config["remote_base"], "https://example.org/gf/")
            self.assertIn("supabase_url", config)
            self.assertIn("supabase_anon_key", config)
            self.assertFalse(bundle["review"]["medical"])
            self.assertTrue((out / "index.html").exists())

    def test_online_actions_are_delegated_and_scanner_has_no_brand_sponsorship(self):
        app = (ROOT / "client/app.js").read_text(encoding="utf-8")
        self.assertIn("[data-online-products],[data-online-barcode],[data-online-ingredients]", app)
        self.assertIn("data-community-optin", app)
        self.assertNotIn("Lal’s", app)
        self.assertIn("scanPackLabel", app)
        self.assertIn("home-pill-grid .home-pill{flex:0 0 min(78%,290px)", (ROOT / "client/styles.css").read_text(encoding="utf-8"))

    def test_scanner_camera_is_explicit_and_exact_variant_only(self):
        app = (ROOT / "client/app.js").read_text(encoding="utf-8")
        self.assertIn("@zxing/browser@0.2.1", app)
        self.assertIn("data-start-barcode", app)
        self.assertIn("lookupBarcode(state.db, digits)", app)
        self.assertIn("stopBarcodeScan(false)", app)
        self.assertIn("document.hidden", app)
        self.assertIn("scanNotProductBarcode", app)
    def test_preview_contact_email_is_the_only_preview_gate(self):
        self.assertTrue(any("contact_email" in x for x in build_dist.gate("preview", {"contact_email":""})))
        self.assertEqual(build_dist.gate("preview", {"contact_email":"test@example.org"}), [])

if __name__ == "__main__":
    unittest.main()
