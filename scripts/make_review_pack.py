"""Generate docs/REVIEW_PACK.md: everything a clinician and an Urdu translator need to review, in one file."""
import json, subprocess, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import gc_build
ROOT = gc_build.ROOT
cats, ings, cities = gc_build.taxonomy()
STR = json.loads(subprocess.check_output(["node", "--input-type=module", "-e", "import {STR} from '" + (ROOT/"client/i18n.js").as_uri() + "'; console.log(JSON.stringify(STR))"]))
pol = json.loads((ROOT/"config/policy.json").read_text(encoding="utf-8"))
rv = json.loads((ROOT/"config/review.json").read_text(encoding="utf-8"))
L = ["# GlutenCheck Pakistan: review pack", "",
"Everything in the app that a medical professional or Urdu translator must approve. **Current state after the review of 2026-12-15, with every reviewer comment applied** (see `docs/CHANGES_AFTER_REVIEW_2026-12-15.md`; the signed, commented original is kept there). English and Urdu were drafted by an AI assistant; anything listed under *open_items* in `config/review.json` was changed or added after review and still needs the reviewers' confirmation.", "",
"## How to sign off", "1. Review the sections below and mark corrections directly in this file (or send an annotated copy).",
"2. When every correction is applied, the **developer** (not the reviewer) records your name and the date in `config/review.json` and sets the flag to `true`.",
"3. The public build refuses to run until both the medical and Urdu flags are true with named reviewers.", "",
"## A. Medical reviewer", "",
"### A1. Questions that need a clinical decision",
"1. **Oats:** the guide says 'do not assume ordinary oats are safe; require specific sourcing and contamination controls'. Is that the wording you want?",
"2. **Classed as 'source unknown' (check the product):** vinegar, modified starch, flavouring, seasoning blends. Acceptable, or should any be reclassified?",
"3. **Classed 'may contain gluten: check the source':** malt (usually barley), dalia (usually cracked wheat), seviyan (usually wheat), soy sauce (usually brewed with wheat). Correct?",
"4. **Loose / open-sack stock** (atta, besan, daal, chana sold loose) is described as higher cross-contact risk than sealed packs. Agree?",
"5. **Review intervals** the build enforces (days between reviews): packaged **{p}**, outlets **{o}**, medicines/cosmetics **{m}**. Engineering defaults; please confirm or change in `config/policy.json`.".format(p=pol["max_days_between_reviews"]["packaged"], o=pol["max_days_between_reviews"]["outlet"], m=pol["max_days_between_reviews"]["medicine"]),
"6. **Evidence rules:** `verified_gf` needs a lab report, manufacturer document or package label; `considered_gf` cannot rest only on social media, retailer listings or consumer reports; medicines/cosmetics need a named medical reviewer. Correct?",
"7. **Disclaimer text** shown at first launch and in the footer (below). Adequate?", "",
"### A2. The five statuses (English / Urdu)", "", "| Status | English label | Definition | اردو |", "|---|---|---|---|"]
for s in ["verified_gf", "considered_gf", "conditional", "contains_gluten", "unverified"]:
    L.append(f"| `{s}` | {STR['en']['status_'+s]} | {STR['en']['def_'+s]} | {STR['ur']['status_'+s]}: {STR['ur']['def_'+s]} |")
L += ["", "### A3. Disclaimer, privacy and terms", "", f"**EN:** {STR['en']['disclaimer']}", "", f"**UR:** {STR['ur']['disclaimer']}", "",
      f"**Medicine note, EN:** {STR['en']['medNote']}", "", f"**Medicine note, UR:** {STR['ur']['medNote']}", "",
      f"**Privacy, EN:** {STR['en']['privacyText']}", "", f"**Terms, EN:** {STR['en']['termsText']}", "", "*(A lawyer should also review the privacy and terms text.)*", "",
      "### A4. Ingredient guide (23 entries)", "", "| Ingredient | اردو | Classification | Note (EN) | Note (UR, draft) | Also written as |", "|---|---|---|---|---|---|"]
for i in ings.values():
    L.append(f"| {i['canonical_name'].replace('_',' ')} | {i['name_ur'] or '**(pending)**'} | `{i['gluten_relevance']}` | {i['note']} | {i['note_ur']} | {', '.join(i['aliases'])} |")
L += ["", "## B. Urdu translator", "",
"1. **`rye`:** no Urdu name is set. `رائی` (rai) means *mustard seed* in Pakistani kitchens and must not be used for rye. Please supply the correct everyday term, if one exists.",
"2. Check every Roman Urdu spelling above is one people actually type (e.g. sooji / suji / semolina, daliya / dalia, sewaiyan / seviyan). Add missing spellings.",
"3. Review the full list of interface strings below. Keep sentences short; the audience includes people reading under stress.",
"4. Gender-neutral phrasing was used where possible (e.g. 'میں نے پڑھ لیا'). Correct anything unnatural.", "",
"### Interface strings", "", "| Key | English | اردو |", "|---|---|---|"]
for k, v in STR["en"].items():
    if k in ("dir",): continue
    L.append(f"| `{k}` | {str(v).replace('|','/')} | {str(STR['ur'].get(k,'**MISSING**')).replace('|','/')} |")
missing = [k for k in STR["en"] if k not in STR["ur"]]
L += ["", f"Urdu keys missing: {missing or 'none'}.", "", "## C. Sign-off record (to be completed by the developer in `config/review.json`)", "",
      "| Role | Name and credentials | Date | Comments |", "|---|---|---|---|", f"| Medical reviewer | {rv['medical_reviewers'][0] if rv.get('medical_reviewers') else ''} | {rv.get('reviewed_on') or ''} | signed approval held by: {rv.get('signoff_held_by') or ''} |", f"| Urdu reviewer | {rv['urdu_reviewers'][0] if rv.get('urdu_reviewers') else ''} | {rv.get('reviewed_on') or ''} | |", "", "### Open items still to confirm", ""] + [f"- {x}" for x in rv.get("open_items", [])]
(ROOT/"docs/REVIEW_PACK.md").write_text("\n".join(L) + "\n", encoding="utf-8")
print(f"review pack: {len(ings)} ingredients, {len(STR['en'])} UI strings, urdu missing {missing or 'none'}")
