import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

def read_json(path):
    return json.loads((ROOT / path).read_text(encoding="utf-8"))

def test_recipe_collection_is_bilingual_and_sourced():
    doc = read_json("data/recipes.json")
    recipes = doc.get("recipes", [])
    assert doc.get("schema_version") == 1
    assert len(recipes) >= 15
    ids = {r["id"] for r in recipes}
    assert len(ids) == len(recipes)
    for recipe in recipes:
        assert recipe.get("title_en") and recipe.get("title_ur")
        assert recipe.get("source_urls")
        assert all(url.startswith("https://") for url in recipe["source_urls"])
        assert recipe.get("status") in {"potential", "conditional", "source_only"}
        if recipe["status"] == "source_only":
            assert not recipe.get("method_en")
        else:
            assert recipe.get("ingredients_en") and recipe.get("method_en")
            assert recipe.get("ingredients_ur") and recipe.get("method_ur")
        assert recipe.get("safety_en") and recipe.get("safety_ur")

def test_health_directory_is_sourced_and_cross_referenced():
    doc = read_json("data/health_directory.json")
    assert doc.get("schema_version") == 1
    assert len(doc.get("doctors", [])) >= 6
    assert len(doc.get("hospitals", [])) >= 3
    assert len(doc.get("labs", [])) >= 5
    assert len(doc.get("tests", [])) >= 4
    lab_ids = {x["id"] for x in doc["labs"]}
    for section in ("doctors", "hospitals", "labs"):
        for entry in doc[section]:
            assert entry.get("url", "").startswith("https://")
    for test in doc["tests"]:
        assert test.get("name") and test.get("purpose")
        assert all(provider in lab_ids for provider in test.get("providers", []))
    assert doc.get("notice_en") and doc.get("notice_ur")

def test_build_and_app_include_new_content():
    build = (ROOT / "scripts/build_dist.py").read_text(encoding="utf-8")
    app = (ROOT / "client/app.js").read_text(encoding="utf-8")
    assert 'bundle["recipes"]' in build and 'bundle["health_directory"]' in build
    assert "function recipeDataCards()" in app
    assert "function healthView()" in app
    assert "state.tab === 'health'" in app

def test_owner_excluded_brands_are_absent_from_built_product_catalogue():
    import sys
    sys.path.insert(0, str(ROOT / "scripts"))
    import build_dist

    exclusions = read_json("data/catalogue_exclusions.json")
    terms = [x.casefold() for x in exclusions["brand_or_product_terms"]]
    brands = {}
    items = build_dist.build_catalogue_records(brands)
    for item in items.values():
        brand = (brands.get(item.get("brand_id")) or {}).get("name", "")
        identity = [item.get("name_en", ""), brand, *(item.get("aliases") or [])]
        assert not any(term in str(value).casefold() for value in identity for term in terms), identity
    assert not any(any(term in str(b.get("name", "")).casefold() for term in terms) for b in brands.values())


def test_finalised_workbook_statuses_and_outlet_directory_are_imported():
    import sys
    sys.path.insert(0, str(ROOT / "scripts"))
    import build_dist

    updates = read_json("data/user_supplied_updates.json")
    brands = {}
    items = build_dist.build_catalogue_records(brands)

    for record in updates.get("products", []) + updates.get("medicines", []):
        item = items.get(record["id"])
        assert item is not None, f"missing finalised workbook item: {record['id']} / {record['name']}"
        assert item["assessment"]["status"] == record["status"], record["name"]

    medicine_names = {x["name_en"] for x in items.values() if x.get("item_type") == "medicine"}
    expected_medicines = [x["name"] for x in updates.get("medicines", []) + updates.get("medicine_additions", [])]
    assert all(name in medicine_names for name in expected_medicines), sorted(set(expected_medicines) - medicine_names)

    outlets = {x["name_en"]: x for x in items.values() if x.get("id", "").startswith("outlet_")}
    assert len(outlets) == 31
    assert "GreenO" in outlets
    assert "Meta Boost Juice Bar" in outlets
    assert all(x["assessment"]["status"] in {"considered_gf", "conditional", "unverified"} for x in outlets.values())


def test_label_gf_is_not_unverified_and_city_selectors_are_touch_enabled():
    import json
    import re
    updates = json.loads((ROOT / "data/user_supplied_updates.json").read_text(encoding="utf-8"))
    labelled = [x for x in updates["products"] if str(x.get("sheet_label", "")).strip().casefold() in {"label gf", "labeled gf", "labelled gf"}]
    assert len(labelled) >= 200
    assert all(x["status"] == "considered_gf" for x in labelled)

    app = (ROOT / "client/app.js").read_text(encoding="utf-8")
    css = (ROOT / "client/styles.css").read_text(encoding="utf-8")
    assert "applyCitySelection(e.target)" in app
    assert "select#citySel, select#eatCitySel" in app
    assert "#citySel{" in css and "pointer-events:auto" in css
    assert ".outlet-city select{" in css and "-webkit-appearance:menulist" in css
