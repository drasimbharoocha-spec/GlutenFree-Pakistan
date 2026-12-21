"""Every safety rule the importer claims to enforce, proven by a record that breaks it."""
import sys, json, datetime, unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import import_records as ir

TODAY = datetime.date(2026, 12, 15)
POLICY = json.loads((Path(__file__).resolve().parents[1] / "config/policy.json").read_text())
def gtin(base12):
    total = sum(int(c) * (3 if i % 2 else 1) for i, c in enumerate(base12)); return base12 + str((10 - total % 10) % 10)

def row(**kw):
    r = {c: "" for c in ir.COLUMNS}
    r.update(record_id="sample-crackers", item_type="food_product", category="snacks", brand="Sample Foods", name_en="Sample Crackers",
             variant_name="Original", pack_size="100 g", market_country="PK", manufacturing_country="PK", barcode=gtin("599000000001"),
             ingredients_text="rice flour, salt", allergen_text="No allergens declared.", status="verified_gf", rationale="Sample.",
             reviewed_at="2026-12-01", next_review_at="2027-03-01", ev1_type="manufacturer_document", ev1_title="Letter", ev1_date="2026-11-20",
             submitted_by="Ayesha", approved_by="Dr Bilal")
    r.update(kw); r["_where"] = "test row"; return r

def build(*rows): return ir.build_items(list(rows), POLICY, TODAY)
def errs(*rows): return build(*rows)[2]
def has(errors, text): return any(text in e for e in errors)

class Rules(unittest.TestCase):
    def test_good_record_passes_and_hides_reviewer_names(self):
        items, brands, errors, warnings, audit = build(row())
        self.assertEqual(errors, [])
        v = items["sample-crackers"]["variants"][0]
        self.assertEqual((v["market_country"], v["manufacturing_country"]), ("PK", "PK"))
        self.assertEqual(v["assessment"]["formulation_id"], v["formulation"]["id"])
        public = json.dumps([items, brands], ensure_ascii=False)
        self.assertNotIn("Ayesha", public); self.assertNotIn("Dr Bilal", public)
        self.assertEqual(audit[0]["submitted_by"], "Ayesha")
    def test_verified_needs_evidence(self): self.assertTrue(has(errs(row(ev1_type="", ev1_title="", ev1_date="")), "requires at least one evidence"))
    def test_verified_needs_strong_evidence(self): self.assertTrue(has(errs(row(ev1_type="consumer_report")), "verified_gf requires evidence of type"))
    def test_verified_on_a_package_label_alone_needs_the_printed_claim_or_certification(self):
        label = dict(ev1_type="package_label", ev1_title="Pack photo showing GLUTEN FREE certification mark")
        self.assertTrue(has(errs(row(**label)), "manufacturer_claim"))
        self.assertEqual(errs(row(**label, manufacturer_claim="Certified gluten-free mark printed on pack")), [])
        self.assertEqual(errs(row()), [])   # a manufacturer document does not need the extra field
    def test_verified_needs_ingredients_and_allergens(self): self.assertTrue(has(errs(row(allergen_text="")), "printed ingredient list and allergen"))
    def test_considered_cannot_rest_on_social_media_alone(self): self.assertTrue(has(errs(row(status="considered_gf", ev1_type="public_social_media")), "cannot rest only on"))
    def test_submitter_cannot_approve_own(self): self.assertTrue(has(errs(row(approved_by="ayesha")), "must not approve their own"))
    def test_medicine_requires_medical_reviewer(self):
        r = row(item_type="medicine", category="medicine"); self.assertTrue(has(errs(r), "require a medical_reviewer"))
        self.assertEqual(errs(row(item_type="medicine", category="medicine", medical_reviewer="Dr Sana")), [])
        self.assertTrue(has(errs(row(item_type="medicine", category="medicine", medical_reviewer="Ayesha")), "must differ from the submitter"))
    def test_exact_variant_identity_required(self):
        self.assertTrue(has(errs(row(manufacturing_country="")), "manufacturing_country is required"))
        self.assertTrue(has(errs(row(market_country="pk")), "2-letter ISO"))
        self.assertTrue(has(errs(row(pack_size="")), "pack_size is required"))
    def test_barcode_check_digit_and_uniqueness(self):
        self.assertTrue(has(errs(row(barcode="5990000000019")), "fails the GTIN check digit"))
        a, b = row(), row(record_id="other-product", name_en="Other")
        self.assertTrue(has(errs(a, b), "already used"))
    def test_two_countries_are_two_variants_with_own_verdicts(self):
        pk = row(); my = row(manufacturing_country="MY", barcode=gtin("599000000002"), status="contains_gluten", ev1_type="package_label",
                             ingredients_text="rice flour, barley malt extract")
        items, _, errors, _, _ = build(pk, my)
        self.assertEqual(errors, [])
        vs = items["sample-crackers"]["variants"]
        self.assertEqual({v["manufacturing_country"]: v["assessment"]["status"] for v in vs}, {"PK": "verified_gf", "MY": "contains_gluten"})
        self.assertNotEqual(vs[0]["id"], vs[1]["id"])
    def test_duplicate_variant(self): self.assertTrue(has(errs(row(), row(barcode="")), "duplicate variant"))
    def test_conditional_needs_conditions(self): self.assertTrue(has(errs(row(status="conditional")), "requires explicit conditions"))
    def test_unverified_needs_no_evidence(self): self.assertEqual(errs(row(status="unverified", ev1_type="", ev1_title="", ev1_date="")), [])
    def test_outlet_rules(self):
        o = dict(item_type="menu_item", category="restaurant", brand="", variant_name="", pack_size="", market_country="", manufacturing_country="", barcode="",
                 ingredients_text="", allergen_text="", status="conditional", conditions="Ask for no topping", outlet_business="Sample Bar", outlet_branch="Branch",
                 outlet_address="Addr", cities="karachi", limitations="Branch only", next_review_at="2027-01-10", ev1_type="other")
        self.assertEqual(errs(row(**o)), [])
        self.assertTrue(has(errs(row(**{**o, "limitations": ""})), "require limitations"))
        self.assertTrue(has(errs(row(**{**o, "cities": ""})), "cities is required"))
        self.assertTrue(has(errs(row(**{**o, "cities": "atlantis"})), "unknown city"))
        self.assertTrue(has(errs(row(**{**o, "next_review_at": "2027-03-01"})), "exceeds the 45-day limit"))
    def test_category_must_fit_item_type(self): self.assertTrue(has(errs(row(category="restaurant")), "does not apply"))
    def test_unknown_category_and_type(self):
        self.assertTrue(has(errs(row(category="nonsense")), "unknown category")); self.assertTrue(has(errs(row(item_type="car")), "item_type must be"))
    def test_dates(self):
        self.assertTrue(has(errs(row(next_review_at="2026-11-01")), "must be after reviewed_at"))
        self.assertTrue(has(errs(row(reviewed_at="2027-01-01", next_review_at="2027-02-01")), "in the future"))
        self.assertTrue(has(errs(row(ev1_date="soon")), "ev1_date must be"))
    def test_overdue_is_a_warning_not_a_blocker(self):
        r = build(row(reviewed_at="2026-06-01", next_review_at="2026-09-01"))
        self.assertEqual(r[2], []); self.assertTrue(any("overdue" in w for w in r[3]))
    def test_withdrawal_needs_date_and_is_kept_in_catalogue(self):
        self.assertTrue(has(errs(row(withdrawn_reason="Recall")), "withdrawn_on"))
        items = build(row(withdrawn_reason="Recall notice", withdrawn_on="2026-12-10"))[0]
        self.assertEqual(items["sample-crackers"]["withdrawn"]["reason"], "Recall notice")
    def test_rows_of_one_record_must_agree(self): self.assertTrue(has(errs(row(), row(name_en="Different", variant_name="B", barcode="")), "name_en differs"))
    def test_missing_urdu_on_safety_text_warns(self):
        w = build(row(status="contains_gluten", ev1_type="package_label"))[3]; self.assertTrue(any("no Urdu text" in x for x in w))
    def test_bad_url_rejected(self): self.assertTrue(has(errs(row(ev1_url="ftp://x")), "must start with http"))
    def test_gtin_helper(self):
        self.assertTrue(ir.gtin_ok("4006381333931")); self.assertFalse(ir.gtin_ok("4006381333932")); self.assertFalse(ir.gtin_ok("123"))

if __name__ == "__main__": unittest.main()
