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

The scanner supports both manual barcode entry and live camera barcode reading. Camera access is requested only after the user taps **Scan barcode with camera**. On Android, the WebView permission handler accepts only the app's own HTTPS asset origin and only the video-capture permission; it does not grant microphone access. Scanning stops when the user leaves the scan screen or backgrounds the app.

The camera is analysed locally. A recognised EAN/UPC-style product number is checked against the local catalogue for an exact variant. A match opens the corresponding catalogue record and its existing evidence status; an unknown number remains unknown. It does not automatically query a third-party product database or infer safety from the barcode.

Online label scanning lets a user photograph or select an ingredient/allergen panel. A pinned OCR engine reads English text in the browser/on-device; the photo is not uploaded. The extracted text can be corrected and compared with the ingredient glossary. OCR is not a safety verdict. Urdu OCR is not included.

The camera barcode reader uses the MIT-licensed `@zxing/browser` 0.2.1 package, loaded only when the user starts camera scanning. The app otherwise does not initialise the camera.

## Online product discovery and shared contributions

The scanner and search screens can query the free Open Food Facts public API for exact barcode lookups and product/ingredient text searches. Online matches are discovery leads only: they are labelled as third-party records and never change a catalogue safety status. Confirm the exact brand, variant, market and current package; missing or conflicting data remains unknown.

Shared search contributions are optional and off by default. Users enable them in More → How to read the statuses → Privacy. With consent enabled, submitted search text, barcode and a small set of returned product fields may be stored in the shared contribution table. OCR photos are not submitted. The app does not intentionally attach a name, email, phone number, precise location or persistent device ID. Open Food Facts and hosting providers may process ordinary connection metadata such as IP addresses under their own policies. Turning the option off stops future contributions; it does not retract past contributions automatically.

Backend setup required before shared collection is live:
1. Apply `supabase/migrations/009_product_search_contributions.sql` after migrations 001–008.
2. Add `supabase_url` and the public `supabase_anon_key` to `client/config.json` (the anon key is designed to be public; never put a service-role key in the app).
3. Add GitHub Actions secrets `GC_SUPABASE_URL` and `GC_SUPABASE_ANON_KEY` so website/APK builds can include the public project connection settings. Never use a service-role key in the app.\n4. To apply migrations, add `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD` and `SUPABASE_PROJECT_REF` as repository Actions secrets, then manually run **Apply Supabase database migrations**. Review the remote migration history first; this workflow applies all local migrations not recorded as applied.\n5. Review rate limiting, retention and privacy-request handling before enabling public collection. This migration intentionally exposes only an insert RPC and no client read access. Search contributions are not evidence and cannot publish or change product assessments.

## News and source policy

The News & Updates section is built from a source registry in `data/news_sources.json`.
The Pages workflow refreshes selected public feeds daily and on each deployment:

- Pakistan: DRAP medicine recalls and rapid alerts; Punjab Food Authority alerts; Sindh Food Authority press releases; NIH Pakistan Public Health Bulletin.
- Celiac organisations and research: Celiac Disease Foundation and PubMed search results; Beyond Celiac research news; Coeliac UK food alerts.
- International product and food safety notices: US FDA food-safety and food-allergy feeds; Gluten-Free Certification Organization safety alerts.

Only concise headlines, short summaries, dates and links are included. Full articles are not republished.
US and UK alerts are clearly marked by market and must not be interpreted as Pakistani recall notices. DRAP notices concern medicines, not food. Community reports are reserved for separately identified, source-checked submissions; they are not mixed into official alerts.

## User functions and current boundaries

The mobile navigation prioritises Home, Products, Eat, Scan and More. The More area retains street-food/market guidance, medicines and personal care, ingredient guidance, learning, news, saved products and the household pantry.
Users can keep an on-device pantry and shopping list, save products and articles, search exact catalogue entries, use manual barcode-number lookup, and read English ingredient-label text from a selected photo. The OCR image is processed on-device and is not uploaded.
The product-change link opens an email draft and asks the reporter to attach the current label or menu evidence. It is not yet a server-side moderation queue.
The Kitchen Converter is implemented in the app and includes ingredient swaps, quantity scaling and recipe-tray functions. Its ratios are kitchen starting points, not universal baking guarantees; test each recipe and verify all ingredients and cross-contact controls. Full image-based product/variant recognition remains a roadmap item. The recipe library currently has English-only instructions; Urdu mode labels this limitation rather than silently implying a translation.

## Build

```bash
python scripts/build_dist.py --channel public --site-url https://drasimbharoocha-spec.github.io/GlutenFree-Pakistan/ --out dist
python scripts/build_apk_assets.py --dist dist
```

The Pages workflow deploys the website once GitHub Pages is enabled with **Source: GitHub Actions**. The APK workflow produces a TEST APK on pushes to `main`; a signed release requires a private keystore and GitHub Actions secrets. Do not publish a TEST APK.

## Retailer catalogue additions

The Naheed and Springs research files are imported into the generated catalogue by `scripts/build_dist.py`:

- `data/naheed_gluten_free_additions.json` contains Naheed retailer-listed candidate SKUs, including Reload, Nature's Hug, EGF, The Earth's, Syed Flour Mills, Nutri Gluten and Reana Foods.
- `data/springs_gluten_free_additions.json` contains exact gluten-free products identified in accessible Springs Karachi Foodpanda storefront listings.

These retailer claims map to `considered_gf` (Evidence-based / Labeled GF), not `verified_gf`. A retailer category or title is not a substitute for checking the current pack, full ingredients, allergen statement, manufacturing controls and cross-contact risk. Product photos are exact pack images only where a reliable source exists; otherwise the app explicitly uses a brand-mark fallback rather than pretending it is a pack photo. Retailer links are provided as discovery links and stock/availability may change.
