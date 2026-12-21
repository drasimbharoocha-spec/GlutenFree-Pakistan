# GlutenCheck Pakistan

An offline-first English/Urdu reference for gluten-related product information in Pakistan, with eight consumer sections: Food & Grocery Products; Restaurants & Outlets; Street Food & Market Food; Medicines & Personal Care; Product Scanner & Search; Learning & Recipes; News & Updates; and My Gluten-Free Life.

## Five information statuses

- `verified_gf` — Verified GF
- `considered_gf` — Evidence-based
- `conditional` — Conditional
- `contains_gluten` — Contains gluten
- `unverified` — Unverified

The build does not require a physician, translator, or independent reviewer sign-off. Every listing is informational, not medical advice or a guarantee of safety. An exact current package and preparation conditions must still be checked. Unknown or conflicting evidence defaults to Unverified.

## Data sources

- `data/workbook_catalogue_*.json.gz`: the imported 246 catalogue/menu/warning rows from the master workbook.
- `data/candidate_catalogue_*.json`: additional products, medicines and outlet research leads. Old research leads default to Unverified unless a specific source label supports another status.
- `data/services.json`: delivery information, not a gluten-safety classification.
- `scripts/build_dist.py`: merges the source catalogue and builds a deployable site without the old medical/Urdu approval gate.

Workbook source labels are retained separately from the app status. The workbook's "Labeled GF" and "Dedicated GF" labels are mapped to Evidence-based, "Naturally GF" to Conditional, "Unsafe / Avoid" entries to Contains gluten, and unclear labels to Unverified. No workbook entry is labelled Verified GF because the workbook does not contain sufficient exact-pack evidence to meet that threshold.

## Images

The app supports an exact product `image_url` and displays a clear placeholder when a matching package photo has not been sourced. Eight exact product images have been matched to their item/variant and have a linked image source. The master workbook itself does not contain embedded product photographs or usable image URLs. Its `Source Image` cells are text references, not image files; they are not treated as product photos. The remaining products still need exact packaging photos. Do not use generated or generic product pictures as substitutes for exact packaging.

## Build

```bash
python3 scripts/build_dist.py --channel preview --out dist
python3 scripts/build_dist.py --channel public --site-url https://OWNER.github.io/REPOSITORY/ --out dist
```

The public build only needs a valid reports email and an HTTPS site URL. The build outputs `dist/` with a static offline-capable web app. The Android WebView shell remains a separate packaging step.

## Current limitations

Manual barcode-number lookup works; camera barcode capture and package OCR are not implemented. OCR must only extract label text; it must never assign a status. News appears when sourced news records are added. Notifications, account sync, full admin editorial screens, and the research/monitoring engine remain future work. The optional Supabase schema is not currently connected to the consumer app.
