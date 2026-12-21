"""Build a deployable static site (dist/) and enforce the launch gate.

Channels
  dev      fictional sample data + sample sync feed (for developers only; never deploy)
  preview  real reviewed records; allowed WITHOUT clinical sign-off, but the app shows 'DRAFT / PREVIEW' banners. For reviewers and testers.
  public   real reviewed records; REFUSES to build unless named medical + Urdu reviewers have signed off, a contact address and site URL are set.
"""
import argparse, datetime, json, re, shutil, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import gc_build, import_records

ROOT = gc_build.ROOT

def gate(channel, site, review):
    blockers = []
    if channel in ("preview", "public"):
        if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", site.get("contact_email", "")):
            blockers.append("config/site.json: contact_email is empty or invalid. Users must be able to report errors.")
    if channel == "public":
        if not str(site.get("site_url", "")).startswith("https://"): blockers.append("config/site.json: site_url must be an https:// address.")
        if not review.get("medical_review_complete") or not review.get("medical_reviewers"):
            blockers.append("config/review.json: medical_review_complete is false or no medical_reviewers are named. The Data Pack requires qualified medical review of medical/educational content.")
        if not review.get("urdu_review_complete") or not review.get("urdu_reviewers"):
            blockers.append("config/review.json: urdu_review_complete is false or no urdu_reviewers are named.")
        if not review.get("reviewed_on"): blockers.append("config/review.json: reviewed_on date is missing.")
        if not review.get("signoff_held_by"): blockers.append("config/review.json: signoff_held_by is empty. Someone accountable must hold the signed approvals (essential when a reviewer's identity is withheld).")
        if not (review.get("public_statement_en") and review.get("public_statement_ur")):
            blockers.append("config/review.json: public_statement_en/ur are empty. Users must be told, in both languages, who reviewed the content (or that the reviewer asked not to be named).")
    return blockers

def load_candidate_items(brands):
    """Load research/workbook records as explicit pending-review candidates.
    Candidate records never receive a safety verdict and remain visible as pending.
    """
    cols = ["id","name","type","category","brand","pack","group","sheet","sheet_label","sheet_type","note","sources","aliases","cities","outlet"]
    items = {}
    for path in sorted((ROOT / "data").glob("candidate_catalogue_*.json")):
        payload = json.loads(path.read_text(encoding="utf-8"))
        if payload.get("schema_version") != 1:
            raise ValueError(f"{path}: unsupported candidate schema")
        for raw in payload.get("records", []):
            r = dict(zip(payload.get("columns", cols), raw)) if isinstance(raw, list) else raw
            rid, name = r.get("id"), r.get("name")
            if not rid or not name:
                raise ValueError(f"{path}: candidate requires id and name")
            brand_name = (r.get("brand") or "").strip()
            brand_id = None
            if brand_name:
                brand_id = "b_" + re.sub(r"[^a-z0-9]+", "_", brand_name.lower()).strip("_")[:48]
                brands.setdefault(brand_id, {"id": brand_id, "name": brand_name, "name_ur": None})
            item = {
                "id": rid, "item_type": r.get("type") or "food_product",
                "category": r.get("category") or "food", "version": 1,
                "name_en": name, "name_ur": None,
                "aliases": r.get("aliases") or [], "description": "",
                "review_state": "pending",
                "candidate": {
                    "group": r.get("group") or "product",
                    "pack": r.get("pack") or "",
                    "source_sheet": r.get("sheet") or "",
                    "source_label": r.get("sheet_label") or "",
                    "source_type": r.get("sheet_type") or "",
                    "note": r.get("note") or "",
                    "sources": r.get("sources") or []
                },
                "variants": []
            }
            if brand_id: item["brand_id"] = brand_id
            if r.get("cities"): item["cities"] = r["cities"]
            outlet = r.get("outlet")
            if outlet:
                if isinstance(outlet, list):
                    business, branch, address, shared = (outlet + [None] * 4)[:4]
                    item["outlet"] = {"business": business or brand_name, "branch": branch or "",
                                      "address": address or "", "shared_equipment": True if shared == "yes" else False if shared == "no" else None}
                elif isinstance(outlet, dict):
                    item["outlet"] = outlet
            if rid in items:
                raise ValueError(f"duplicate candidate id: {rid}")
            items[rid] = item
    return items


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--channel", choices=["dev", "preview", "public"], required=True)
    ap.add_argument("--out", default=str(ROOT / "dist"))
    ap.add_argument("--site", default=str(ROOT / "config/site.json")); ap.add_argument("--review", default=str(ROOT / "config/review.json"))
    ap.add_argument("--reviewed-dir", default=str(ROOT / "data/reviewed")); ap.add_argument("--policy", default=None)
    ap.add_argument("--site-url", default="", help="overrides config/site.json (the CI derives it from the GitHub Pages address)")
    ap.add_argument("--version", type=int, default=None); ap.add_argument("--today", default=None)
    a = ap.parse_args(argv)
    today = datetime.date.fromisoformat(a.today) if a.today else datetime.date.today()
    now = datetime.datetime.now(datetime.timezone.utc)
    site = json.loads(Path(a.site).read_text(encoding="utf-8")); review = json.loads(Path(a.review).read_text(encoding="utf-8"))

    if a.site_url: site["site_url"] = a.site_url if a.site_url.endswith("/") else a.site_url + "/"
    blockers = gate(a.channel, site, review)
    for item in review.get("open_items", []):
        if a.channel != "dev": print("OPEN ITEM (does not block):", item)
    if a.channel == "dev":
        fx = json.loads((ROOT / "client/data/fixtures.json").read_text(encoding="utf-8")); items, brands, audit, warnings = fx["items"], fx["brands"], [], []
        sample, cursor = True, 10
    else:
        items, brands, errors, warnings, audit = import_records.run(a.reviewed_dir, a.policy, today)
        for e in errors: blockers.append("record error: " + e)
        sample, cursor = False, 0
    if a.channel != "dev":
        candidate_items = load_candidate_items(brands)
        items.update(candidate_items)
        print(f"Loaded {len(candidate_items)} pending-review candidate records (no safety verdicts).")
    for w in warnings: print("WARN :", w)
    if blockers:
        for b in blockers: print("BLOCKED:", b)
        print(f"\nBuild refused ({len(blockers)} blocker(s)). Nothing was written."); return 1

    version = a.version or int(now.strftime("%Y%m%d%H%M"))
    bundle = gc_build.make_bundle(items, brands, a.channel, sample, version, cursor,
                                  {"medical": bool(review.get("medical_review_complete")), "urdu": bool(review.get("urdu_review_complete")), "reviewed_on": review.get("reviewed_on"),
                                   "statement": {"en": review.get("public_statement_en", ""), "ur": review.get("public_statement_ur", "")}}, now.strftime("%Y-%m-%dT%H:%M:%SZ"))
    out = Path(a.out)
    if out.exists(): shutil.rmtree(out)
    shutil.copytree(ROOT / "client", out, ignore=shutil.ignore_patterns("data", "README.md", "__pycache__"))
    (out / "data").mkdir()
    (out / "data/bundle.json").write_text(json.dumps(bundle, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    if a.channel == "dev": shutil.copy(ROOT / "client/data/changes.json", out / "data/changes.json")
    cfg = {k: site.get(k, "") for k in ("contact_email", "site_url", "organisation")}; cfg["channel"] = a.channel
    (out / "config.json").write_text(json.dumps(cfg, ensure_ascii=False), encoding="utf-8")
    sw = (out / "sw.js").read_text(encoding="utf-8"); assert "const VERSION = 'dev';" in sw
    (out / "sw.js").write_text(sw.replace("const VERSION = 'dev';", f"const VERSION = '{version}';"), encoding="utf-8")
    if audit:
        Path(ROOT / "build").mkdir(exist_ok=True)
        (ROOT / "build/audit_log.json").write_text(json.dumps({"version": version, "records": audit}, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"built {a.channel} v{version}: {len(items)} item(s), {len(bundle['ingredients'])} ingredients -> {out}")
    return 0

if __name__ == "__main__": sys.exit(main())
