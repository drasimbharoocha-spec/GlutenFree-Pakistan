"""Shared build logic: taxonomy from the SQL seed (single source) + draft Urdu notes."""
import json, re
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
CITIES = [("karachi","Karachi","کراچی","Sindh"),("lahore","Lahore","لاہور","Punjab"),("islamabad","Islamabad","اسلام آباد","ICT"),
          ("rawalpindi","Rawalpindi","راولپنڈی","Punjab"),("faisalabad","Faisalabad","فیصل آباد","Punjab"),("multan","Multan","ملتان","Punjab"),
          ("peshawar","Peshawar","پشاور","Khyber Pakhtunkhwa"),("hyderabad","Hyderabad","حیدرآباد","Sindh"),("quetta","Quetta","کوئٹہ","Balochistan")]

def taxonomy():
    sql = re.sub(r"--[^\n]*", "", (ROOT/"supabase/migrations/005_taxonomy_seed.sql").read_text(encoding="utf-8"))
    cat_part, rest = sql.split("insert into public.ingredients", 1)
    ing_part, alias_part = rest.split("insert into public.ingredient_aliases", 1)
    categories = {}
    for m in re.finditer(r"\('([a-z_]+)','([^']+)','([^']+)',array\[([^\]]*)\]", cat_part):
        code, en, ur, applies = m.groups()
        categories[code] = {"id": code, "name_en": en, "name_ur": ur, "applies_to": re.findall(r"'([a-z_]+)'", applies)}
    notes_ur = json.loads((ROOT/"data/ingredient_notes_ur.json").read_text(encoding="utf-8"))["notes"]
    ingredients = {}
    for m in re.finditer(r"\('([a-z_]+)',(null|'[^']*'),'([a-z_]+)','([^']*)'\)", ing_part):
        name, ur, rel, note = m.groups()
        ingredients[name] = {"id": name, "canonical_name": name, "name_ur": None if ur == "null" else ur.strip("'"),
                             "gluten_relevance": rel, "note": note, "note_ur": notes_ur.get(name), "aliases": []}
    for m in re.finditer(r"\('([a-z_]+)','([^']+)','([A-Za-z-]+)','([A-Za-z]+)'\)", alias_part):
        ingredients[m.group(1)]["aliases"].append(m.group(2))
    missing = [k for k, v in ingredients.items() if not v["note_ur"]]
    assert not missing, f"missing Urdu note draft for: {missing}"
    cities = {f"c_{c[0]}": {"id": f"c_{c[0]}", "name_en": c[1], "name_ur": c[2], "province": c[3]} for c in CITIES}
    return categories, ingredients, cities

def make_bundle(items, brands, channel, sample, version, cursor, review, now_iso):
    categories, ingredients, cities = taxonomy()
    return {"schema_version": 1, "version": version, "channel": channel, "sample": sample, "generated_at": now_iso, "synced_at": None,
            "cursor": cursor, "review": review, "cities": cities, "categories": categories, "ingredients": ingredients,
            "brands": brands, "items": items}
