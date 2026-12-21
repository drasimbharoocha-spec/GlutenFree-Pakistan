# Master database import assessment

The uploaded workbook contains **262 rows** across 14 catalogue/warning sheets. This is a source inventory only; no row has been promoted into the live catalogue.

## Why it is not imported directly

- The workbook has product/store names, pack sizes, prices, notes and coarse labels, but generally does not provide the exact package evidence, dated evidence references, exact manufacturing-country/variant proof, or two-person review record required by the catalogue importer.
- Labels such as “Labeled GF”, “Dedicated GF”, “Naturally GF”, “Verify Label” and “Unsafe / Avoid” are not automatically equivalent to the app’s five assessment states.
- Automatically converting those labels into app verdicts would create unsupported safety claims.
- Blank-status rows and shipping/custom-order rows need separate treatment from packaged products.

## Workbook inventory

| Sheet | Rows | Existing labels |
|---|---:|---|
| Bakery & Cookies | 30 | Dedicated GF: 18; Labeled GF: 10; Verify Label: 1; (blank): 1 |
| Cakes & Desserts | 37 | Dedicated GF: 25; Labeled GF: 11; (blank): 1 |
| Breads & Pizzas | 19 | Dedicated GF: 17; Labeled GF: 1; (blank): 1 |
| Premixes & Baking | 13 | Dedicated GF: 9; Verify Label: 2; Labeled GF: 1; (blank): 1 |
| Flours & Grains | 34 | Labeled GF: 13; Verify Label: 8; Dedicated GF: 5; Naturally GF: 4; Certified GF: 3; (blank): 1 |
| Frozen & Savories | 22 | Dedicated GF: 20; Labeled GF: 1; (blank): 1 |
| Chocolates & Conf | 34 | Verify Label: 20; Check Label: 5; Labeled GF: 3; Dedicated GF: 3; Explicitly GF: 2; (blank): 1 |
| Dairy & Cheese | 28 | Naturally GF: 13; Verify Label: 11; Check Label: 2; Dedicated GF: 1; (blank): 1 |
| Jams & Spreads | 11 | Verify Label: 8; Labeled GF: 2; (blank): 1 |
| Drinks & Juices | 9 | Verify Label: 5; Naturally GF: 3; (blank): 1 |
| Baby Food | 6 | Verify Label: 3; Check Label: 2; (blank): 1 |
| Sauces & Granola | 6 | Dedicated GF: 2; Labeled GF: 2; Verify Label: 1; (blank): 1 |
| Shipping & Custom | 6 | (blank): 3; Dedicated GF: 3 |
| Avoid - Warnings | 7 | Unsafe / Avoid: 6; (blank): 1 |

## Next safe step

Treat every workbook row as a **candidate for review**, not a published verdict. Convert each candidate into the project CSV schema only after checking its exact variant, country of manufacture, current package label/manufacturer evidence, and independent submitter/approver. Keep the original workbook out of the public repository unless its business contact details are intentionally approved for publication.
