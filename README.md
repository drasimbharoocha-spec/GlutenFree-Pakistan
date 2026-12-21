# Gluten Free Pakistan

An offline-first English/Urdu informational reference for gluten-free product and ingredient information in Pakistan. It includes eight consumer sections: Food & Grocery Products; Restaurants & Outlets; Street Food & Market Food; Medicines & Personal Care; Product Scanner & Search; Learning & Recipes; News & Updates; and My Gluten-Free Life.

## Five information statuses

- `verified_gf` — Verified GF
- `considered_gf` — Evidence-based / Labeled GF
- `conditional` — Conditional
- `contains_gluten` — Contains gluten
- `unverified` — Unverified

**Labeled GF** means the manufacturer, package label or exact product listing identifies that product as gluten-free. It records the claim; it is not independent certification. A status applies to the exact listed item, not every product from the same brand.

The app is informational, not medical advice or a guarantee of safety. Check the current pack, its allergen statement and cross-contact risk. Never stop prescribed medication because of an app listing.

## Data sources

- `data/workbook_catalogue_*.json.gz`: the original master workbook plus the additional product rows gathered in the updated workbook.
- `data/workbook_overrides.json`: status corrections from the user's latest edited workbook.
- `data/candidate_catalogue_*.json`: earlier medicines and outlet research leads.
- `data/services.json`: service details only; no prices are displayed.

The application bundle does not expose retail prices. Exact ingredients, allergens, barcodes and pack photos are displayed only when they are recorded; missing information is not invented.

## Scan

Barcode-number lookup is available offline when a matching barcode is in the catalogue. Online label scanning lets a user photograph or select an ingredient/allergen panel. A pinned OCR engine reads English text in the browser/on-device; the photo is not uploaded. The extracted text can be corrected and compared with the ingredient glossary. OCR is not a safety verdict. Urdu OCR and camera barcode recognition are not part of this first release.

## Build

```bash
python scripts/build_dist.py --channel public --site-url https://drasimbharoocha-spec.github.io/GlutenFree-Pakistan/ --out dist
python scripts/build_apk_assets.py --dist dist
```

The Pages workflow deploys the website once GitHub Pages is enabled with **Source: GitHub Actions**. The APK workflow produces a TEST APK on pushes to `main`; a signed release requires a private keystore and GitHub Actions secrets. Do not publish a TEST APK.
