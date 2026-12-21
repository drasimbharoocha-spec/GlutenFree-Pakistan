# Launch checklist

This is an informational reference, not medical advice and not a guarantee of product safety. The consumer build does not require physician review, translator sign-off or an approval workflow.

| # | Task | Current state |
|---|---|---|
| 1 | Confirm reports email in `config/site.json` | Set |
| 2 | Populate exact package photos and match each photo to its variant / market | Outstanding |
| 3 | Review item names, pack sizes, source notes and five-status mappings against current packaging | Ongoing content maintenance |
| 4 | Run unit tests and build a preview site | To run after the current changes are merged |
| 5 | Enable GitHub Pages and publish the static site | Not verified for this revision |
| 6 | Build a fresh Android APK and test offline on a physical device | Not done for this revision |
| 7 | Add dated product/news update records and withdrawal notices | Future content work |

## Build commands

```bash
python3 -m unittest discover -s tests -p "test_*.py"
node --test tests/core.test.mjs
python3 scripts/build_dist.py --channel preview --out dist
python3 scripts/build_dist.py --channel public --site-url https://OWNER.github.io/REPOSITORY/ --out dist
```

## Known product limitations

- A product image must show the exact brand, variant and market. A generic photo, AI-generated package, or image of a similar flavour is not acceptable.
- Blank ingredient, allergen, manufacturer-claim, barcode, country or last-checked fields are displayed as Not recorded rather than guessed.
- Manual barcode number lookup exists. Camera barcode scanning and OCR are not implemented yet. OCR may extract label text but must never decide or modify a product status.
- Restaurant assessment remains branch/menu-item specific. Preparation and shared-equipment details are shown only when supplied.
- Medicine entries are informational formulation leads, never directions to change treatment.
- News and community opinions must remain clearly attributed; no news feed is currently populated.
- Notifications, accounts, a full Admin dashboard and the Intelligence monitoring engine remain future work.
