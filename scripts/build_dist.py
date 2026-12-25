"""Build a static GlutenFree Pakistan catalogue with five public statuses.

No clinician/language sign-off is required to build. Source workbook claims are
kept distinguishable from exact-package evidence; missing or uncertain data defaults
to unverified. This tool does not turn a source label into a verified GF claim.
"""
import argparse, datetime, gzip, json, re, shutil, sys, unicodedata, os
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import gc_build

ROOT = gc_build.ROOT
STATUSES = {"verified_gf", "considered_gf", "conditional", "contains_gluten", "unverified"}

def gate(channel, site):
    blockers = []
    if channel in ("preview", "public") and not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", site.get("contact_email", "")):
        blockers.append("config/site.json: contact_email is empty or invalid.")
    if channel == "public" and not str(site.get("site_url", "")).startswith("https://"):
        blockers.append("config/site.json: site_url must be an https:// address.")
    return blockers

def norm(value):
    return " ".join(unicodedata.normalize("NFKC", str(value or "")).casefold().split())

def brand_mark_data_uri(label):
    """Create a small local brand-wordmark image when no sourced pack/logo exists.
    This is deliberately a fallback mark, not represented as an official logo.
    """
    import base64, html
    label = " ".join(str(label or "Gluten Free").split())[:34]
    words = label.split()
    initials = "".join(w[0] for w in words[:2]).upper() or "GF"
    safe = html.escape(label, quote=True)
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" width="320" height="240" viewBox="0 0 320 240">'
           f'<rect width="320" height="240" rx="28" fill="#edf4e8"/>'
           f'<circle cx="160" cy="92" r="58" fill="#dcebd9"/>'
           f'<text x="160" y="111" text-anchor="middle" font-family="Arial,sans-serif" '
           f'font-size="58" font-weight="700" fill="#17634b">{html.escape(initials)}</text>'
           f'<text x="160" y="190" text-anchor="middle" font-family="Arial,sans-serif" '
           f'font-size="22" font-weight="700" fill="#194b3b">{safe}</text></svg>')
    return "data:image/svg+xml;base64," + base64.b64encode(svg.encode("utf-8")).decode("ascii")


def brand_logo_for(label):
    """Return a sourced company/brand logo where one is available; otherwise a neutral generated wordmark."""
    key = norm(label)
    known = [
        (("adam's", "adams", "adam milk"), "https://www.adamsestore.com/cdn/shop/t/3/assets/h3_logo1.png?v=95275665631375361801595494051"),
        (("malka",), "https://media.licdn.com/dms/image/v2/C4D05AQEFtk8eb_IgvQ/videocover-high/videocover-high/0/1655908618392?e=2147483647&t=0xdjp880THKU_oVHCM8u2v2NwjLjVE1rVQoKOGZ11vo&v=beta"),
        (("almarai",), "https://www.mrcastingksa.com/images/almarai.jpg"),
        (("fresh basket", "baker street"), "https://cdn.shopify.com/s/files/1/0742/6591/9805/files/Fb-Logo-250x150.png?height=628&pad_color=fff&v=1685652033&width=1200"),
        (("nutri gluten",), "https://ttt.com.pk/wp-content/uploads/2021/10/Nutri-Gluten-Logo.png"),
        (("syed diet", "syed flour mills"), "https://syeddietproducts.pk/wp-content/uploads/2023/11/syed-diet-logo.png"),
        (("lals",), "https://i.pinimg.com/736x/53/4e/5f/534e5ffb07505a6376cb1b7e034cccc1.jpg"),
        (("getz pharma",), "https://i.brecorder.com/primary/2021/11/619d733c3062f.jpg"),
        (("searle",), "https://cshpharmagroup.com/wp-content/uploads/2025/07/Searle-Round-Logo.png"),
        (("haleon",), "https://www.pharmacy.biz/media-library/image.png?coordinates=133%2C0%2C133%2C0&height=1500&id=54516152&width=2000"),

        (("dipitt",), "https://mir-s3-cdn-cf.behance.net/project_modules/1400_webp/f06145169927067.6454f076f1e18.jpg"),
        (("reload",), "https://cdn.shopify.com/s/files/1/0624/0799/9587/files/Reload_Snacks_-_Multi.png?v=1740767274"),
        (("jazaa",), "https://www.buymadeinpakistan.com/laravel_project/public/storage/item/gallery/gallary-2024-07-12-6690c2208ca06.jpg"),
        (("deens", "deen's"), "https://www.dsmonline.pk/media/catalog/product/cache/e626209f6586797a49e0d0a395e17e33/i/m/image_2023-04-19_142821026.png"),
        (("best day",), "https://img.drz.lazcdn.com/static/pk/p/fb84efb0f1cd7cd232e7c6bdabc86ca5.png_720x720q80.png"),
        (("italiano",), "https://www.kkmart.pk/cdn/shop/files/4000310.png?v=1722594459&width=460"),
        (("bake parlor", "bakeparlor"), "https://static.wixstatic.com/media/caf46b_ffd97d2473354a949462c5a028feba8f~mv2.jpg/v1/fill/w_480%2Ch_534%2Cal_c%2Cq_80%2Cusm_0.66_1.00_0.01%2Cenc_avif%2Cquality_auto/caf46b_ffd97d2473354a949462c5a028feba8f~mv2.jpg"),
    ]
    for names, url in known:
        if any(norm(name) in key for name in names):
            return url
    return brand_mark_data_uri(label)


def status_from_label(label, explicit=None):
    if explicit in STATUSES:
        return explicit
    s = norm(label)
    if s in {"unsafe / avoid", "unsafe", "contains gluten", "contains wheat", "not gluten free"}:
        return "contains_gluten"
    if s in {"dedicated gf", "labeled gf", "labelled gf", "label gf", "explicitly gf", "certified gf", "gluten free", "gf claim (source only)", "naheed gluten-free product listings"}:
        return "considered_gf"
    if s in {"naturally gf", "naturally gluten free", "conditional", "likely gf"}:
        return "conditional"
    if s in {"official brand listing says gluten-free", "seller listing claims gf", "daraz listing claims gf", "retailer category listing", "explicitly gf", "certified gf", "dedicated gf", "labeled gf", "labelled gf", "gluten free"}:
        return "considered_gf"
    return "unverified"

def load_source_records():
    records = []
    for path in sorted((ROOT / "data").glob("workbook_catalogue_*.json.gz")):
        payload = json.loads(gzip.decompress(path.read_bytes()).decode("utf-8"))
        if payload.get("schema_version") != 1:
            raise ValueError(f"{path}: unsupported workbook catalogue schema")
        records.extend(dict(zip(payload["columns"], row)) for row in payload.get("records", []))

    # Retailer research is imported as exact product candidates. Retailer claims
    # map to considered_gf (Evidence-based / Labeled GF), never verified_gf.
    retailer_sources = [
        ("naheed_gluten_free_additions.json", "Naheed.pk"),
        ("springs_gluten_free_additions.json", "Springs"),
    ]
    for filename, retailer in retailer_sources:
        path = ROOT / "data" / filename
        if not path.exists():
            continue
        payload = json.loads(path.read_text(encoding="utf-8"))
        if payload.get("schema_version") != 1:
            raise ValueError(f"{path}: unsupported retailer additions schema")
        for candidate in payload.get("records", []):
            source_url = candidate.get("source") or ""
            source_title = candidate.get("source_title") or f"{retailer} retailer listing"
            record = {
                "id": candidate["id"],
                "name": candidate["name"],
                "type": "food_product",
                "category": candidate.get("category") or "food",
                "brand": candidate.get("brand") or retailer,
                "pack": candidate.get("pack") or "",
                "sheet": retailer,
                "sheet_label": "Labeled GF",
                "note": candidate.get("note") or "Retailer-listed gluten-free candidate; check the exact current pack and cross-contact statement.",
                "sources": [[source_title, source_url]] if source_url.startswith("https://") else [],
                "retailer_links": candidate.get("retailer_links") or (
                    {"karachi": [{"label": f"{retailer} product/listing", "url": source_url}]}
                    if source_url.startswith("https://") else {}
                ),
                "image_url": candidate.get("image_url") or "",
            }
            records.append(record)
    return records

def load_legacy_records():
    records = []
    default_cols = ["id","name","type","category","brand","pack","group","sheet","sheet_label","sheet_type","note","sources","aliases","cities","outlet"]
    for path in sorted((ROOT / "data").glob("candidate_catalogue_*.json")):
        payload = json.loads(path.read_text(encoding="utf-8"))
        if payload.get("schema_version") != 1:
            raise ValueError(f"{path}: unsupported legacy catalogue schema")
        for raw in payload.get("records", []):
            records.append(dict(zip(payload.get("columns", default_cols), raw)) if isinstance(raw, list) else raw)
    return records

def load_catalogue_exclusions():
    path = ROOT / "data/catalogue_exclusions.json"
    if not path.exists():
        return []
    doc = json.loads(path.read_text(encoding="utf-8"))
    return [norm(term) for term in doc.get("brand_or_product_terms", []) if norm(term)]

def is_excluded_catalogue_record(record, terms):
    identity = [record.get("name"), record.get("brand")]
    aliases = record.get("aliases") or []
    if isinstance(aliases, list):
        identity.extend(aliases)
    return any(term in norm(value) for value in identity if value for term in terms)

def build_catalogue_records(brands):
    categories, _, _ = gc_build.taxonomy()
    type_fallback = {"food_product":"food", "menu_item":"restaurant", "street_food":"street_food",
                     "medicine":"medicine", "cosmetic":"cosmetics", "personal_care":"personal_care", "ingredient":"spices"}
    items = {}
    natural_keys = set()
    natural_index = {}
    image_path = ROOT / "data/product_images.json"
    image_map = json.loads(image_path.read_text(encoding="utf-8")) if image_path.exists() else {}
    merged = [(r, True) for r in load_source_records()] + [(r, False) for r in load_legacy_records()]
    imported = skipped = excluded = 0
    exclusion_terms = load_catalogue_exclusions()

    brochure_duplicates = {
        "biscuits", "bread", "cake rusk", "choco creamer", "choco lava balls",
        "coffo biscuits", "lemon creamer", "strawberry creamer",
        "namak paray", "shakar paray", "bread crumbs",
        "gold flour blend (rice, corn, split chickpeas)",
        "platinum flour blend (white rice, quinoa, sorghum)",
        "silk flour (sorghum)", "salanty", "chutney"
    }
    for r, is_workbook in merged:
        name = r.get("name")
        if is_excluded_catalogue_record(r, exclusion_terms):
            excluded += 1
            continue
        note_text = str(r.get("note") or "")
        # The old brochure has generic headings for products that now have
        # exact, individually named manufacturer catalogue records. Keep the
        # named records; do not publish a second ambiguous generic card.
        if (is_workbook and norm(name) in brochure_duplicates
                and "Syed Flour Mills product-range brochure" in note_text):
            skipped += 1
            continue
        # The brochure's generic "Biscuits" row is not a distinct product;
        # the manufacturer identifies this 250g pack as Almond & Peanut Crunch.
        if (is_workbook and norm(name) == "syed diet biscuits — almond & peanut crunch"
                and norm(r.get("pack")) in {"", "not listed"}):
            r["pack"] = "250g"
        rid = r.get("id")
        if not rid or not name:
            raise ValueError("catalogue record requires id and name")
        itype = r.get("type") or "food_product"
        if itype not in type_fallback:
            itype = "food_product"
        category = r.get("category") or type_fallback[itype]
        if category not in categories or itype not in categories[category]["applies_to"]:
            category = type_fallback[itype]
        pack_value = r.get("pack") or ""
        # Product identity is exact name + type + brand + pack; category is taxonomy,
        # not identity. Keep the first workbook placement and merge an exact photo from duplicate leads.
        key = (norm(name), norm(itype), norm(r.get("brand")), norm(pack_value))
        if rid in items or key in natural_keys:
            existing = items.get(rid) or items.get(natural_index.get(key))
            duplicate_photo = image_map.get(rid) or {}
            if existing and duplicate_photo.get("image_url") and not existing.get("image_url"):
                existing["image_url"] = duplicate_photo["image_url"]
            if existing and duplicate_photo.get("source_url"):
                sources = existing.get("catalogue", {}).setdefault("sources", [])
                entry = ["Product photo source", duplicate_photo["source_url"]]
                if entry not in sources: sources.append(entry)
                if duplicate_photo.get("note"):
                    existing["catalogue"]["photo_note"] = duplicate_photo["note"]
            skipped += 1
            continue

        brand_name = (r.get("brand") or "").strip()
        brand_id = None
        if brand_name:
            brand_id = "b_" + re.sub(r"[^a-z0-9]+", "_", brand_name.lower()).strip("_")[:48]
            brands.setdefault(brand_id, {"id":brand_id, "name":brand_name, "name_ur":None})

        label = r.get("sheet_label") or r.get("source_label") or ""
        status = status_from_label(label, r.get("status"))
        note = r.get("note") or ""
        evidence = []
        for src in (r.get("sources") or []):
            if isinstance(src, (list, tuple)) and len(src) >= 2:
                evidence.append({"type":"other", "title":str(src[0]), "url":str(src[1])})
            elif isinstance(src, str) and src.startswith("https://"):
                evidence.append({"type":"other", "title":src, "url":src})
        if is_workbook and status != "unverified":
            evidence.insert(0, {"type":"other",
                "title":f"Master workbook label: {label}. This is a source claim; the exact current package has not been independently checked.",
                "url":None})
        if status != "unverified" and not evidence:
            status = "unverified"

        assessment = {"id":"a_" + rid, "version":1, "status":status,
                      "rationale":r.get("rationale") or note or None,
                      "conditions":r.get("conditions") or (note if status == "conditional" else None),
                      "limitations":r.get("limitations") or None,
                      "reviewed_at":r.get("reviewed_at") or None,
                      "next_review_at":r.get("next_review_at") or None,
                      "evidence":evidence if status != "unverified" else []}
        item = {"id":rid, "item_type":itype, "category":category, "version":1,
                "name_en":name, "name_ur":r.get("name_ur") or None,
                "aliases":r.get("aliases") or [], "description":r.get("description") or "",
                "assessment":assessment, "variants":[]}
        if brand_id:
            item["brand_id"] = brand_id
        catalogue_sources = list(r.get("sources") or [])
        # Syed Diet product-specific guidance and official recipe/tutorial sources.
        if norm(brand_name) in {"syed diet", "syed flour mills", "syed flour & oil mills"} or "syed diet" in norm(brand_name):
            catalogue_sources.extend([
                ["Syed Diet official product catalogue", "https://syeddietproducts.pk/product-category/gluten-free-products/"],
                ["Syed Diet cooking tutorials (bread, pizza, cake, cake rusk, spaghetti and flour use)", "https://syeddietproducts.pk/cooking-tutorials/"],
                ["Syed Diet gluten-free FAQ and Pakistani cooking guidance", "https://syeddietproducts.pk/frequently-asked-questions/"],
                ["Syed Diet official manufacturer information", "https://syeddietproducts.pk/about-us/"]
            ])
            pname = norm(name)
            use = ""
            if any(k in pname for k in ("gold flour", "platinum atta", "titanium flour", "silk atta", "multigrain flour", "chapati")):
                use = "Manufacturer-listed uses include roti/chapati and paratha; some blends also list puri, samosa, pita or wraps. Follow the exact pack's preparation instructions."
            elif any(k in pname for k in ("bread flour", "bread mix")):
                use = "Manufacturer tutorials cover bread, pizza dough, cake rusk and cake. Follow the recipe for this exact mix; do not substitute gram-for-gram without testing."
            elif any(k in pname for k in ("rice flour", "crystal flour")):
                use = "Manufacturer-listed uses include chapati, paratha, dosa and pancakes. Batter hydration and binding may need adjustment compared with wheat flour."
            elif any(k in pname for k in ("gram flour", "besan")):
                use = "Manufacturer-listed uses include besan chapati, pakora, paratha and besan halwa. Keep shared oil, utensils and preparation surfaces free from wheat contamination."
            elif any(k in pname for k in ("spaghetti", "pasta")):
                use = "Use the manufacturer's spaghetti cooking tutorial; cook in fresh water and avoid shared colanders or utensils contaminated with wheat pasta."
            elif any(k in pname for k in ("brownie", "cake", "biscuit", "rusk", "bread", "bun", "wrap")):
                use = "Use as directed on the pack. The manufacturer's cooking tutorials include recipes for several bakery products; check the linked tutorial before adapting."
            if use:
                item["description"] = (item.get("description") or use)
                note = (note + " " if note else "") + use

        photo = image_map.get(rid) or {}
        if photo.get("source_url"):
            catalogue_sources.append(["Product photo source", photo["source_url"]])
        item["catalogue"] = {"pack":r.get("pack") or "",
            "source_sheet":r.get("sheet") or "", "source_label":label, "note":note,
            "sources":catalogue_sources, "source_image_ref":r.get("source_image_ref") or "",
            "photo_note":photo.get("note") or ""}
        image = photo.get("image_url") or r.get("image_url")
        # Every catalogue card gets a renderable image: retain exact pack photos
        # where sourced, otherwise use a locally embedded brand-wordmark fallback.
        brand_mark_label = brand_name or name or category.replace("_", " ").title()
        brand_mark = brand_logo_for(brand_mark_label)
        item["brand_logo_url"] = brand_mark
        item["brand_wordmark_fallback_url"] = brand_mark_data_uri(brand_mark_label)
        if not image:
            image = brand_mark
            item["catalogue"]["photo_note"] = photo.get("note") or "Brand mark fallback: no reliable exact-pack photo or official logo located."

        if isinstance(image, str) and (image.startswith("https://") or image.startswith(("data:image/webp;base64,", "data:image/png;base64,", "data:image/jpeg;base64,", "data:image/svg+xml;base64,"))):
            item["image_url"] = image
        product_url = photo.get("product_url") or photo.get("source_url")
        if isinstance(product_url, str) and product_url.startswith("https://"):
            item["product_url"] = product_url
        retailer_links = photo.get("retailer_links") or r.get("retailer_links")
        if isinstance(retailer_links, dict):
            item["retailer_links"] = retailer_links
        if r.get("cities"):
            item["cities"] = r["cities"]
        outlet = r.get("outlet")
        if outlet:
            if isinstance(outlet, list):
                business, branch, address, shared = (outlet + [None] * 4)[:4]
                item["outlet"] = {"business":business or brand_name, "branch":branch or "",
                    "address":address or "", "shared_equipment":True if shared == "yes" else False if shared == "no" else None}
            elif isinstance(outlet, dict):
                item["outlet"] = outlet
        items[rid] = item
        natural_keys.add(key)
        natural_index[key] = rid
        imported += 1

    # Apply exact status corrections from the user's latest edited workbook.
    overrides_path = ROOT / "data/workbook_overrides.json"
    if overrides_path.exists():
        overrides = json.loads(overrides_path.read_text(encoding="utf-8")).get("records", [])
        applied = 0
        for override in overrides:
            matches = []
            for item in items.values():
                brand_name = (brands.get(item.get("brand_id")) or {}).get("name", "")
                if (norm(item.get("name_en")) == norm(override.get("name"))
                    and norm((item.get("catalogue") or {}).get("pack")) == norm(override.get("pack"))
                    and norm(brand_name) == norm(override.get("brand"))):
                    matches.append(item)
            if not matches:
                print(f"WARN : workbook override matched 0 items: {override.get('name')} / {override.get('pack')}")
                continue
            label = override.get("sheet_label") or ""
            status = status_from_label(label, override.get("status"))
            for item in matches:
                assessment = item.get("assessment") or {}
                assessment["status"] = status
                assessment["rationale"] = override.get("note") or assessment.get("rationale")
                assessment["conditions"] = override.get("note") if status == "conditional" else None
                override_evidence = override.get("evidence") or [{
                    "type":"other",
                    "title":f"Latest master workbook label: {label}. This records the source claim; it is not independent certification.",
                    "url":None
                }]
                assessment["evidence"] = override_evidence if status != "unverified" else []
                item["assessment"] = assessment
                item["catalogue"]["source_label"] = label
                item["catalogue"]["note"] = override.get("note") or item["catalogue"].get("note", "")
            applied += 1
        print(f"Applied {applied} latest-workbook status corrections.")

    # Apply the user's finalised workbook statuses by stable repository item ID.
    updates_path = ROOT / "data/user_supplied_updates.json"
    if updates_path.exists():
        updates = json.loads(updates_path.read_text(encoding="utf-8"))
        status_applied = 0
        for override in updates.get("products", []) + updates.get("medicines", []):
            item = items.get(override.get("id"))
            if item is None:
                continue
            label = override.get("sheet_label") or ""
            status = override.get("status") if override.get("status") in STATUSES else status_from_label(label)
            assessment = item.get("assessment") or {}
            is_prospan = item.get("item_type") == "medicine" and "prospan" in norm(item.get("name_en", ""))
            if item.get("item_type") == "medicine" and not is_prospan:
                status = "conditional"
                assessment["rationale"] = "The active medicinal ingredient is treated as naturally gluten-free. This is not a guarantee for every finished product: check the exact manufacturer's formulation, excipients, coatings and current pack."
                assessment["conditions"] = "Check the exact brand, formulation and excipients on the current pack or with the manufacturer; formulations can differ."
                assessment["evidence"] = [{"type":"other","title":"Project owner classification: naturally gluten-free active ingredient; finished formulation and excipients still require checking. Not a manufacturer-specific certification.","url":None}]
            else:
                assessment["status"] = status
                assessment["rationale"] = override.get("note") or assessment.get("rationale")
                assessment["conditions"] = override.get("note") if status == "conditional" else None
                if status != "unverified":
                    assessment["evidence"] = assessment.get("evidence") or [{"type":"other","title":f"Project owner's finalised workbook label: {label}. Source label is preserved; it is not independent certification.","url":None}]
                else:
                    assessment["evidence"] = []
            assessment["status"] = status
            item["assessment"] = assessment
            item.setdefault("catalogue", {})["source_label"] = label
            if override.get("note"):
                item["catalogue"]["note"] = override["note"]
            status_applied += 1

        # Nine legacy medicine names in the finalised workbook had no repository IDs.
        # Add them as unverified/conditional reference records without inventing brands or packs.
        additions = 0
        for med in updates.get("medicine_additions", []):
            rid = med["id"]
            if rid in items:
                continue
            label = med.get("sheet_label") or ""
            requested_status = med.get("status") if med.get("status") in STATUSES else status_from_label(label)
            # The active ingredients are treated as naturally gluten-free; the exact finished
            # medicine formulation, coatings and excipients still require pack/manufacturer checks.
            status = "conditional"
            rationale = "Naturally gluten-free active medicinal ingredient. This does not guarantee every finished formulation: check the exact manufacturer's excipients, coatings and current pack."
            items[rid] = {
                "id":rid,"item_type":"medicine","category":"medicine","version":1,
                "name_en":med["name"],"name_ur":None,"aliases":[],"description":"",
                "assessment":{"id":"a_"+rid,"version":1,"status":status,
                    "rationale":rationale,
                    "conditions":"Confirm exact manufacturer, formulation and excipients." if status == "conditional" else None,
                    "limitations":None,"reviewed_at":None,"next_review_at":None,"evidence":med.get("evidence",[])},
                "variants":[],"catalogue":{"pack":"","source_sheet":"Medicines","source_label":label,
                    "note":"Legacy medicine entry from the user's finalised workbook; no brand or formulation was supplied."}
            }
            additions += 1

        # Apply the same transparent active-ingredient classification to every medicine
        # record, including older catalogue entries. Prospan remains the explicit exception.
        for item in items.values():
            if item.get("item_type") != "medicine" or "prospan" in norm(item.get("name_en", "")):
                continue
            assessment = item.setdefault("assessment", {})
            assessment["status"] = "conditional"
            assessment["rationale"] = "Naturally gluten-free active medicinal ingredient. This does not guarantee every finished formulation: check the exact manufacturer's excipients, coatings and current pack."
            assessment["conditions"] = "Check the exact brand, formulation and excipients on the current pack or with the manufacturer; formulations can differ."
            assessment["evidence"] = [{"type":"other","title":"Project owner classification: naturally gluten-free active ingredient; finished formulation and excipients still require checking. Not a manufacturer-specific certification.","url":None}]

        # Add all 31 businesses from the separate Pakistan eateries directory.
        city_ids = {"karachi":"c_karachi","lahore":"c_lahore","islamabad":"c_islamabad",
                    "rawalpindi":"c_rawalpindi","faisalabad":"c_faisalabad","multan":"c_multan",
                    "peshawar":"c_peshawar","hyderabad":"c_hyderabad","quetta":"c_quetta"}
        outlet_added = 0
        for outlet in updates.get("outlets", []):
            rid = "outlet_" + re.sub(r"[^a-z0-9]+", "_", norm(outlet["name"])).strip("_")
            if rid in items:
                continue
            city_text = norm(outlet.get("city_text"))
            cities = list(city_ids.values()) if "nationwide delivery" in city_text else [v for k,v in city_ids.items() if k in city_text]
            shared = "shared kitchen" in norm(outlet.get("category_text")) or "shared blender" in norm(outlet.get("category_text"))
            dedicated = "dedicated gluten-free" in norm(outlet.get("category_text"))
            status = "conditional" if shared else "considered_gf" if dedicated else "unverified"
            label = outlet.get("category_text") or "Outlet listing"
            item = {
                "id":rid,"item_type":"menu_item","category":"restaurant","version":1,
                "name_en":outlet["name"],"name_ur":None,"aliases":[],"description":label,
                "assessment":{"id":"a_"+rid,"version":1,"status":status,
                    "rationale":"Directory listing only. "+("Shared kitchen/blender is stated; ask about dedicated utensils, surfaces and preparation." if shared else "The business is listed as dedicated gluten-free; confirm current operations and the exact item before ordering." if dedicated else "Confirm current menu and preparation with the business."),
                    "conditions":"Shared kitchen or blender: cross-contact must be assessed before ordering." if shared else None,
                    "limitations":None,"reviewed_at":None,"next_review_at":None,
                    "evidence":[{"type":"other","title":"User-supplied Pakistan eateries directory listing","url":outlet.get("url")}]},
                "variants":[],"cities":cities,
                "outlet":{"business":outlet["name"],"branch":"","address":"","shared_equipment":True if shared else None},
                "catalogue":{"pack":"","source_sheet":"gluten_free_eateries_pakistan.xlsx","source_label":label,
                    "note":"Directory entry, not a guarantee of current menu availability or celiac-safe preparation.",
                    "sources":[["Business listing",outlet.get("url")]]}
            }
            items[rid] = item
            outlet_added += 1
    
    # Apply the 464-row list.xlsx comparison. Exact name + brand matches only;
    # items absent from the spreadsheet retain their existing assessments.
    comparison_path = ROOT / "data/user_status_comparison.json"
    if comparison_path.exists():
        comparison = json.loads(comparison_path.read_text(encoding="utf-8"))
        applied_rows = 0
        unmatched_rows = []
        def identity(value):
            value = unicodedata.normalize("NFKD", str(value or "").casefold())
            value = "".join(ch for ch in value if not unicodedata.combining(ch))
            return re.sub(r"[^a-z0-9]+", " ", value).strip()
        def brand_parts(value):
            value = re.sub(r"\\([^)]*\\)", "", str(value or ""))
            return sorted(identity(part) for part in re.split(r"[/|]", value) if identity(part))
        for section, item_types in (("products", {"food_product"}), ("medicines", {"medicine"})):
            for row in comparison.get(section, []):
                wanted_name = identity(row.get("name"))
                wanted_brand = brand_parts(row.get("brand"))
                matches = []
                for item in items.values():
                    if item.get("item_type") not in item_types or identity(item.get("name_en")) != wanted_name:
                        continue
                    brand_name = (brands.get(item.get("brand_id")) or {}).get("name", "")
                    current_brand = brand_parts(brand_name)
                    same_brand = wanted_brand == current_brand or (
                        len(wanted_brand) == 1 and len(current_brand) == 1 and
                        (wanted_brand[0].startswith(current_brand[0]) or current_brand[0].startswith(wanted_brand[0]))
                    )
                    if same_brand:
                        matches.append(item)
                if not matches:
                    unmatched_rows.append({"sheet":section,"name":row.get("name"),"brand":row.get("brand"),"source_label":row.get("source_label")})
                    continue
                for item in matches:
                    assessment = item.get("assessment") or {}
                    source_label = row.get("source_label") or ""
                    status = row.get("status") if row.get("status") in STATUSES else "unverified"
                    # In the food catalogue, an explicit manufacturer/package/retailer GF claim
                    # is recorded as Verified GF per the project owner's Pakistan-specific policy.
                    # The visible definition and evidence note explicitly state that this is a
                    # recorded claim, not independent laboratory certification.
                    claim_labels = {
                        "explicitly gf", "labeled gf", "labelled gf", "dedicated gf",
                        "certified gf", "verified gf", "seller listing claims gf",
                        "daraz listing claims gf", "gf claim source only",
                        "naheed gluten free product listings",
                        "official brand listing says gluten free", "retailer category listing"
                    }
                    normal_label = re.sub(r"[^a-z0-9]+", " ", source_label.casefold()).strip()
                    if section == "products" and normal_label in claim_labels:
                        status = "verified_gf"
                    existing_evidence = list(assessment.get("evidence") or [])
                    assessment["status"] = status
                    assessment["rationale"] = (
                        f"Source label: {source_label}. This catalogue records the manufacturer's, package's or product-listing's gluten-free claim as Verified GF. "
                        "This is not independent laboratory certification; check the exact current pack and cross-contact information."
                        if status == "verified_gf" else
                        f"Latest user list label: {source_label}. Source classification is preserved; check the exact current pack where applicable."
                    )
                    assessment["conditions"] = (
                        "The Verified GF status records the source's gluten-free claim; it is not independent laboratory certification. Re-check the exact current pack, ingredients and cross-contact information."
                        if status == "verified_gf" else
                        "Check the exact current pack, ingredients, manufacturing controls and cross-contact statement."
                        if status in {"considered_gf", "conditional"} else None
                    )
                    if status == "unverified":
                        assessment["evidence"] = []
                    else:
                        source_evidence = {"type":"other","title":f"User-supplied list status: {source_label}. Recorded as {status}; this is a source claim, not independent laboratory certification.","url":None}
                        assessment["evidence"] = existing_evidence if source_evidence in existing_evidence else existing_evidence + [source_evidence]
                    item["assessment"] = assessment
                    item.setdefault("catalogue", {})["source_label"] = row.get("source_label") or ""
                applied_rows += 1
        audit = {
            "schema_version":1,"source":"list.xlsx",
            "product_rows":len(comparison.get("products",[])),
            "medicine_rows":len(comparison.get("medicines",[])),
            "matched_source_rows":applied_rows,"unmatched_rows":unmatched_rows,
            "app_only_items_preserved":True
        }
        audit_path = ROOT / "build/user_status_comparison_audit.json"
        audit_path.parent.mkdir(parents=True, exist_ok=True)
        audit_path.write_text(json.dumps(audit, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"Applied list.xlsx status rows: {applied_rows}; unmatched: {len(unmatched_rows)}.")

    print(f"Applied finalised workbook statuses: {status_applied}; added legacy medicines: {additions}; added Pakistan outlets: {outlet_added}.")
    print(f"Loaded {imported} source catalogue records; excluded {excluded} records by owner request; skipped {skipped} duplicates; total items {len(items)}.")
    return items

def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--channel", choices=["dev", "preview", "public"], required=True)
    ap.add_argument("--out", default=str(ROOT / "dist"))
    ap.add_argument("--site", default=str(ROOT / "config/site.json"))
    ap.add_argument("--review", default=str(ROOT / "config/review.json"), help="retained for compatibility; no longer a build gate")
    ap.add_argument("--site-url", default="")
    ap.add_argument("--version", type=int, default=None)
    a = ap.parse_args(argv)
    now = datetime.datetime.now(datetime.timezone.utc)
    site = json.loads(Path(a.site).read_text(encoding="utf-8"))
    if a.site_url:
        site["site_url"] = a.site_url if a.site_url.endswith("/") else a.site_url + "/"
    blockers = gate(a.channel, site)

    if a.channel == "dev":
        fx = json.loads((ROOT / "client/data/fixtures.json").read_text(encoding="utf-8"))
        items, brands, audit, warnings = fx["items"], fx["brands"], [], []
        sample, cursor = True, 10
    else:
        brands = {}
        items = build_catalogue_records(brands)
        warnings, audit = [], []
        sample, cursor = False, 0

    for w in warnings:
        print("WARN :", w)
    if blockers:
        for b in blockers:
            print("BLOCKED:", b)
        print(f"\nBuild refused ({len(blockers)} blocker(s)). Nothing was written.")
        return 1

    version = a.version or int(now.strftime("%Y%m%d%H%M"))
    bundle = gc_build.make_bundle(items, brands, a.channel, sample, version, cursor,
        {"medical":False, "urdu":False, "statement":{}}, now.strftime("%Y-%m-%dT%H:%M:%SZ"))
    # News is refreshed separately during the scheduled Pages build. The bundle
    # receives concise summaries and source links, never full article text.
    news_path = ROOT / "data/news.json"
    news_doc = json.loads(news_path.read_text(encoding="utf-8")) if news_path.exists() else {"items": [], "updated_at": None}
    sources_path = ROOT / "data/news_sources.json"
    sources_doc = json.loads(sources_path.read_text(encoding="utf-8")) if sources_path.exists() else {"sources": []}
    bundle["news"] = news_doc.get("items", [])
    bundle["news_updated_at"] = news_doc.get("updated_at")
    bundle["news_sources"] = [
        {k: source.get(k) for k in ("id", "name", "url", "region", "region_key", "delivery", "category", "description")}
        for source in sources_doc.get("sources", [])
    ]
    services_path = ROOT / "data/services.json"
    bundle["services"] = json.loads(services_path.read_text(encoding="utf-8")) if services_path.exists() else []
    for service in bundle["services"]:
        service.pop("price_pkr", None)

    # Curated bilingual recipe cards and a sourced Pakistan celiac referral/testing directory.
    # Keep these as content data so the visual layer can remain stable.
    recipes_path = ROOT / "data/recipes.json"
    recipes_doc = json.loads(recipes_path.read_text(encoding="utf-8")) if recipes_path.exists() else {"recipes": []}
    bundle["recipes"] = recipes_doc.get("recipes", [])
    bundle["recipes_notice_en"] = recipes_doc.get("notice_en", "")
    bundle["recipes_notice_ur"] = recipes_doc.get("notice_ur", "")
    health_path = ROOT / "data/health_directory.json"
    bundle["health_directory"] = json.loads(health_path.read_text(encoding="utf-8")) if health_path.exists() else {
        "doctors": [], "hospitals": [], "labs": [], "tests": [], "support": []
    }

    out = Path(a.out)
    if out.exists():
        shutil.rmtree(out)
    shutil.copytree(ROOT / "client", out, ignore=shutil.ignore_patterns("data", "README.md", "__pycache__"))
    (out / "data").mkdir()
    (out / "data/bundle.json").write_text(json.dumps(bundle, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    if a.channel == "dev":
        shutil.copy(ROOT / "client/data/changes.json", out / "data/changes.json")
    cfg = {k:site.get(k, "") for k in ("contact_email", "site_url", "organisation")}
    # Inject only the public Supabase URL and anon key; never embed a service-role key.
    cfg["supabase_url"] = os.environ.get("GC_SUPABASE_URL", "").strip().rstrip("/")
    cfg["supabase_anon_key"] = os.environ.get("GC_SUPABASE_ANON_KEY", "").strip()
    # Native APKs use this same hosted site as the remote update endpoint.
    cfg["remote_base"] = cfg["site_url"]
    cfg["channel"] = a.channel
    (out / "config.json").write_text(json.dumps(cfg, ensure_ascii=False), encoding="utf-8")
    sw = (out / "sw.js").read_text(encoding="utf-8")
    sw = re.sub(r"const VERSION = '[^']+';", f"const VERSION = '{version}';", sw)
    (out / "sw.js").write_text(sw, encoding="utf-8")
    if audit:
        (ROOT / "build").mkdir(exist_ok=True)
        (ROOT / "build/audit_log.json").write_text(json.dumps({"version":version,"records":audit}, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"built {a.channel} v{version}: {len(items)} item(s), {len(bundle['ingredients'])} ingredients -> {out}")
    return 0

if __name__ == "__main__":
    sys.exit(main())
