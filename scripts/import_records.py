"""Validate reviewed product records (CSV) against the Data Pack safety rules and convert them to catalogue items.

Nothing reaches the app unless every rule passes. Errors name the file, row and rule.
Reviewer names are written ONLY to the internal audit log, never to the public bundle.
"""
import csv, hashlib, json, re, sys, datetime
from pathlib import Path
from collections import defaultdict
sys.path.insert(0, str(Path(__file__).resolve().parent))
import gc_build

ROOT = gc_build.ROOT
STATUSES = ["verified_gf", "considered_gf", "conditional", "contains_gluten", "unverified"]
ITEM_TYPES = {"food_product", "menu_item", "street_food", "medicine", "cosmetic", "personal_care"}
PACKAGED = {"food_product", "medicine", "cosmetic", "personal_care"}
OUTLET = {"menu_item", "street_food"}
MEDICAL = {"medicine", "cosmetic", "personal_care"}
EVIDENCE_TYPES = ["lab_report", "manufacturer_document", "package_label", "qualified_professional", "celiac_organisation",
                  "community_resource", "public_social_media", "retailer_listing", "consumer_report", "other"]
COLUMNS = ["record_id", "item_type", "category", "brand", "brand_ur", "name_en", "name_ur", "aliases", "cities",
           "outlet_business", "outlet_branch", "outlet_address", "shared_equipment",
           "variant_name", "flavour", "pack_size", "barcode", "market_country", "manufacturing_country",
           "ingredients_text", "allergen_text", "manufacturer_claim", "cross_contact",
           "status", "rationale", "rationale_ur", "conditions", "conditions_ur", "limitations", "limitations_ur",
           "reviewed_at", "next_review_at",
           "ev1_type", "ev1_title", "ev1_url", "ev1_date", "ev2_type", "ev2_title", "ev2_url", "ev2_date", "ev3_type", "ev3_title", "ev3_url", "ev3_date",
           "submitted_by", "approved_by", "medical_reviewer", "withdrawn_reason", "withdrawn_reason_ur", "withdrawn_on"]

def sha(*parts, n=10): return hashlib.sha1("|".join(parts).encode("utf-8")).hexdigest()[:n]
def slug(s): return re.sub(r"[^a-z0-9]+", "_", s.lower()).strip("_") or "x"
def iso(s):
    try: return datetime.date.fromisoformat(s)
    except Exception: return None

def gtin_ok(code):
    if not re.fullmatch(r"\d{8}|\d{12,14}", code): return False
    d = [int(c) for c in code]
    total = sum(x * (3 if i % 2 == 0 else 1) for i, x in enumerate(reversed(d[:-1])))
    return (10 - total % 10) % 10 == d[-1]

def load_rows(paths):
    rows = []
    for p in paths:
        with open(p, encoding="utf-8-sig", newline="") as f:
            rd = csv.DictReader(f)
            missing = [c for c in COLUMNS if c not in (rd.fieldnames or [])]
            if missing: raise SystemExit(f"{p}: missing columns {missing}")
            for i, r in enumerate(rd, start=2):
                r = {k: (v or "").strip() for k, v in r.items() if k}
                if any(r.values()): r["_where"] = f"{Path(p).name} row {i}"; rows.append(r)
    return rows

def build_items(rows, policy, today):
    categories, _, cities = gc_build.taxonomy()
    errors, warnings, audit = [], [], []
    items, brands, groups = {}, {}, defaultdict(list)
    for r in rows: groups[r["record_id"]].append(r)
    seen_barcodes, seen_variants = {}, set()
    strong = set(policy["strong_evidence_types_for_verified"]); weak = set(policy["weak_only_evidence_types"])

    for rid, rs in groups.items():
        w0 = rs[0]["_where"]
        def err(r, msg): errors.append(f"{r['_where']} [{rid}]: {msg}")
        if not re.fullmatch(r"[a-z0-9][a-z0-9_-]{2,60}", rid or ""): errors.append(f"{w0}: record_id must be lowercase letters/digits/_/- (3-61 chars), got {rid!r}"); continue
        first = rs[0]; itype = first["item_type"]
        if itype not in ITEM_TYPES: err(first, f"item_type must be one of {sorted(ITEM_TYPES)}"); continue
        if first["category"] not in categories: err(first, f"unknown category {first['category']!r}")
        elif itype not in categories[first["category"]]["applies_to"]: err(first, f"category {first['category']!r} does not apply to {itype}")
        if not first["name_en"]: err(first, "name_en is required")
        for r in rs[1:]:
            for f in ("item_type", "category", "name_en", "brand"):
                if r[f] != first[f]: err(r, f"{f} differs from the first row of this record")
        if itype in OUTLET and len(rs) > 1: err(rs[1], "menu/street items take exactly one row")
        grp = "outlet" if itype in OUTLET else ("medicine" if itype in MEDICAL else "packaged")

        brand_id = None
        if first["brand"]:
            brand_id = "b_" + slug(first["brand"]); brands.setdefault(brand_id, {"id": brand_id, "name": first["brand"], "name_ur": first["brand_ur"] or None})
        elif itype == "food_product": warnings.append(f"{w0} [{rid}]: no brand given")

        city_ids = []
        for c in [x.strip() for x in first["cities"].split("|") if x.strip()]:
            cid = c if c.startswith("c_") else "c_" + c.lower()
            if cid not in cities: err(first, f"unknown city {c!r}")
            else: city_ids.append(cid)
        item = {"id": rid, "item_type": itype, "category": first["category"], "version": 1, "name_en": first["name_en"], "name_ur": first["name_ur"] or None,
                "aliases": [a.strip() for a in first["aliases"].split("|") if a.strip()], "description": "", "variants": []}
        if brand_id: item["brand_id"] = brand_id
        if city_ids: item["cities"] = city_ids
        if itype in OUTLET:
            for f in ("outlet_business", "outlet_branch", "outlet_address"):
                if not first[f]: err(first, f"{f} is required for {itype}")
            if not city_ids: err(first, "cities is required for outlet items")
            se = first["shared_equipment"].lower()
            if se not in ("yes", "no", "unknown", ""): err(first, "shared_equipment must be yes/no/unknown")
            item["outlet"] = {"business": first["outlet_business"], "branch": first["outlet_branch"], "address": first["outlet_address"],
                              "shared_equipment": True if se == "yes" else False if se == "no" else None}
        withdrawn = [r for r in rs if r["withdrawn_reason"]]
        if withdrawn:
            w = withdrawn[0]; d = iso(w["withdrawn_on"])
            if not d: err(w, "withdrawn_on (YYYY-MM-DD) is required with withdrawn_reason")
            else: item["withdrawn"] = {"reason": w["withdrawn_reason"], **({"reason_ur": w["withdrawn_reason_ur"]} if w["withdrawn_reason_ur"] else {}), "at": d.isoformat()}

        for r in rs:
            n0 = len(errors)
            st = r["status"]
            if st not in STATUSES: err(r, f"status must be one of {STATUSES}"); continue
            if not r["rationale"]: err(r, "rationale is required")
            rv, nx = iso(r["reviewed_at"]), iso(r["next_review_at"])
            if not rv or not nx: err(r, "reviewed_at and next_review_at must be YYYY-MM-DD")
            else:
                if rv > today: err(r, "reviewed_at is in the future")
                if nx <= rv: err(r, "next_review_at must be after reviewed_at")
                cap = policy["max_days_between_reviews"][grp]
                if (nx - rv).days > cap: err(r, f"review interval {(nx - rv).days} days exceeds the {cap}-day limit for {grp} items")
                if nx < today: warnings.append(f"{r['_where']} [{rid}]: review is overdue (next_review_at {nx})")
            sub, app = r["submitted_by"], r["approved_by"]
            if not sub or not app: err(r, "submitted_by and approved_by are required")
            elif sub.lower() == app.lower(): err(r, "the submitter must not approve their own assessment")
            if itype in MEDICAL:
                mr = r["medical_reviewer"]
                if not mr: err(r, f"{itype} entries require a medical_reviewer")
                elif mr.lower() == sub.lower(): err(r, "medical_reviewer must differ from the submitter")
            ev = []
            for k in (1, 2, 3):
                t, ti, u, d = (r[f"ev{k}_{x}"] for x in ("type", "title", "url", "date"))
                if not any((t, ti, u, d)): continue
                if t not in EVIDENCE_TYPES: err(r, f"ev{k}_type must be one of {EVIDENCE_TYPES}"); continue
                if not ti: err(r, f"ev{k}_title is required")
                if not iso(d): err(r, f"ev{k}_date must be YYYY-MM-DD")
                if u and not re.match(r"https?://", u): err(r, f"ev{k}_url must start with http:// or https://")
                ev.append({"type": t, "title": ti, "url": u or None, "date": d})
            types = {e["type"] for e in ev}
            if st != "unverified" and not ev: err(r, f"status {st} requires at least one evidence source")
            if st == "verified_gf":
                if not (types & strong): err(r, f"verified_gf requires evidence of type {sorted(strong)}")
                elif not (types & {"lab_report", "manufacturer_document"}) and not r["manufacturer_claim"]:
                    err(r, "verified_gf resting on a package label alone requires manufacturer_claim: the printed gluten-free claim or certification (medical reviewer rule: a manufacturer claim or certified label is sufficient)")
                if not r["ingredients_text"] or not r["allergen_text"]: err(r, "verified_gf requires the printed ingredient list and allergen statement")
            if st == "considered_gf":
                if ev and types <= weak: err(r, f"considered_gf cannot rest only on {sorted(weak)} evidence")
                if grp == "packaged" and not r["ingredients_text"]: err(r, "considered_gf requires the printed ingredient list")
            if st == "conditional" and not r["conditions"]: err(r, "conditional requires explicit conditions")
            if grp == "outlet" and not r["limitations"]: err(r, "outlet items require limitations (menus and preparation change)")
            if st in ("conditional", "contains_gluten") and (r["conditions"] or r["limitations"] or r["rationale"]) and not (r["conditions_ur"] or r["rationale_ur"]):
                warnings.append(f"{r['_where']} [{rid}]: no Urdu text, so Urdu users will see English for this safety-critical note")

            variant = None
            if itype in PACKAGED:
                for f in ("variant_name", "pack_size", "market_country", "manufacturing_country"):
                    if not r[f]: err(r, f"{f} is required for {itype} (exact variant identity)")
                for f in ("market_country", "manufacturing_country"):
                    if r[f] and not re.fullmatch(r"[A-Z]{2}", r[f]): err(r, f"{f} must be a 2-letter ISO code in capitals, e.g. PK")
                key = (rid, r["variant_name"].lower(), r["market_country"], r["manufacturing_country"])
                if key in seen_variants: err(r, "duplicate variant (same name, market and manufacturing country)")
                seen_variants.add(key)
                if r["barcode"]:
                    if not gtin_ok(r["barcode"]): err(r, f"barcode {r['barcode']!r} fails the GTIN check digit (typo?)")
                    elif r["barcode"] in seen_barcodes: err(r, f"barcode already used by {seen_barcodes[r['barcode']]}")
                    else: seen_barcodes[r["barcode"]] = r["_where"]
                vid = "v_" + sha(rid, r["variant_name"].lower(), r["market_country"], r["manufacturing_country"])
                fid = "f_" + sha(vid, r["ingredients_text"].lower(), r["allergen_text"].lower())
                variant = {"id": vid, "name": r["variant_name"], "pack_size": r["pack_size"], "barcode": r["barcode"] or None,
                           "market_country": r["market_country"], "manufacturing_country": r["manufacturing_country"], "is_active": True,
                           "formulation": {"id": fid, "ingredients_text": r["ingredients_text"], "allergen_text": r["allergen_text"],
                                           "manufacturer_claim": r["manufacturer_claim"] or None, "cross_contact": r["cross_contact"] or None}}
                if r["flavour"]: variant["flavour"] = r["flavour"]
            if len(errors) > n0: continue
            asm = {"id": "a_" + sha(variant["id"] if variant else rid, r["reviewed_at"]), "version": 1, "status": st, "rationale": r["rationale"],
                   "conditions": r["conditions"] or None, "limitations": r["limitations"] or None, "reviewed_at": r["reviewed_at"], "next_review_at": r["next_review_at"], "evidence": ev}
            for f in ("rationale", "conditions", "limitations"):
                if r[f + "_ur"]: asm[f + "_ur"] = r[f + "_ur"]
            if variant: asm["formulation_id"] = variant["formulation"]["id"]; variant["assessment"] = asm; item["variants"].append(variant)
            else: item["assessment"] = asm
            audit.append({"record": rid, "where": r["_where"], "status": st, "submitted_by": sub, "approved_by": app, "medical_reviewer": r["medical_reviewer"] or None})
        items[rid] = item
    return items, brands, errors, warnings, audit

def run(reviewed_dir, policy_path=None, today=None):
    policy = json.loads(Path(policy_path or ROOT/"config/policy.json").read_text(encoding="utf-8"))
    paths = sorted(Path(reviewed_dir).glob("*.csv"))
    rows = load_rows(paths) if paths else []
    return build_items(rows, policy, today or datetime.date.today())

if __name__ == "__main__":
    d = sys.argv[1] if len(sys.argv) > 1 else str(ROOT/"data/reviewed")
    items, brands, errors, warnings, audit = run(d)
    for w in warnings: print("WARN :", w)
    for e in errors: print("ERROR:", e)
    print(f"{len(items)} item(s), {len(errors)} error(s), {len(warnings)} warning(s)"); sys.exit(1 if errors else 0)
