import csv, json, sys, tempfile
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import import_records as ir, build_dist

def gtin(base12):
    total = sum(int(c) * (3 if i % 2 else 1) for i, c in enumerate(base12)); return base12 + str((10 - total % 10) % 10)

def row(**kw):
    r = {c: "" for c in ir.COLUMNS}
    r.update(record_id="sample-crackers", item_type="food_product", category="snacks", brand="Sample Foods", brand_ur="سیمپل فوڈز", name_en="Sample Rice Crackers",
             name_ur="نمونہ رائس کریکرز", variant_name="Original 100g", pack_size="100 g", market_country="PK", manufacturing_country="PK",
             barcode=gtin("599000000001"), ingredients_text="rice flour, salt", allergen_text="No allergens declared.", status="verified_gf",
             rationale="Sample rationale.", rationale_ur="نمونہ وجہ۔", reviewed_at="2026-12-01", next_review_at="2027-03-01",
             ev1_type="manufacturer_document", ev1_title="Sample letter", ev1_date="2026-11-20", submitted_by="Ayesha Khan", approved_by="Dr Bilal Ahmed")
    r.update(kw); return r

def make_release(tmp, records, version, channel="preview", review=None, site=None, out=None):
    tmp = Path(tmp); (tmp / "reviewed").mkdir(parents=True, exist_ok=True)
    for old in (tmp / "reviewed").glob("*.csv"): old.unlink()
    with open(tmp / "reviewed/records.csv", "w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, fieldnames=ir.COLUMNS); w.writeheader(); [w.writerow(r) for r in records]
    (tmp / "site.json").write_text(json.dumps(site or {"contact_email": "reports@example.org", "site_url": "https://example.org/gc", "organisation": "Test Org"}))
    (tmp / "review.json").write_text(json.dumps(review or {"medical_review_complete": False, "urdu_review_complete": False, "medical_reviewers": [], "urdu_reviewers": [], "reviewed_on": None}))
    out = out or tmp / "dist"
    code = build_dist.main(["--channel", channel, "--out", str(out), "--site", str(tmp / "site.json"), "--review", str(tmp / "review.json"),
                            "--reviewed-dir", str(tmp / "reviewed"), "--version", str(version), "--today", "2026-12-15"])
    return code, Path(out)
