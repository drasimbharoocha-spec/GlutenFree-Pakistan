# Gluten Free Pakistan

An offline-first English/Urdu informational reference for gluten-free product and ingredient information in Pakistan. It includes eight consumer sections: Food & Grocery Products; Restaurants & Outlets; Street Food & Market Food; Medicines & Personal Care; Product Scanner & Search; Learning & Recipes; News & Updates; and My Gluten-Free Life.

## Celiac health centre

The Learning section includes a celiac health centre with symptom education, diagnostic testing guidance, accidental gluten exposure advice, ongoing care, Pakistan laboratory and hospital links, patient support organisations, and international clinical resources. It also includes English and Urdu editions/adaptations of the booklet **"سیلیک کی بیماری میں مبتلا بچوں کی غذا کیسی ہونی چاہیے؟ (گلوٹن سے پاک غذا)"**, published by **Atfaal Welfare Society (AWS), Karachi**, with contribution from Dr. Khurram Sajid. Read the English edition in `docs/aws-celiac-child-diet-booklet-english.md`; Urdu source notes and editorial safeguards are in `docs/dr-khurram-sajid-aws-booklet-urdu-notes.md` and `docs/health-centre-editorial-sources.md`.

Medical content is educational and requires periodic review by qualified gastroenterology and dietetic professionals. Lab and hospital listings are based on published service pages and must be reconfirmed directly before a patient visits.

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
The ingredient substitution calculator and full image-based product/variant recognition remain roadmap items: substitutions must be tested per recipe, and a product photograph must not be mistaken for exact pack identity.

## Build

```bash
python scripts/build_dist.py --channel public --site-url https://drasimbharoocha-spec.github.io/GlutenFree-Pakistan/ --out dist
python scripts/build_apk_assets.py --dist dist
```

The Pages workflow deploys the website once GitHub Pages is enabled with **Source: GitHub Actions**. The APK workflow produces a TEST APK on pushes to `main`; a signed release requires a private keystore and GitHub Actions secrets. Do not publish a TEST APK.
