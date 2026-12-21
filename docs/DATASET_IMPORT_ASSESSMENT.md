# Master catalogue import and status mapping

The uploaded master workbook contains **248 actual data rows**. A previous 262 figure counted 14 summary rows as data. The 248 rows reconcile as follows:

| Record type | Count | Treatment |
|---|---:|---|
| Packaged-product rows in the 12 main catalogue sheets | 237 | Imported as food/product records |
| Custom / made-to-order items in Shipping & Custom | 3 | Imported as outlet/menu-item records |
| Avoid - Warnings records | 6 | Imported with Contains gluten where the workbook explicitly says Unsafe / Avoid and names the gluten source |
| Delivery-service rows | 2 | Kept in a separate services list; not assigned a food-safety status |
| **Total** | **248** | |

## Five-status mapping

| Original workbook label | App status | Rationale |
|---|---|---|
| Dedicated GF / Labeled GF / Labelled GF / Explicitly GF / Certified GF | `considered_gf` (Evidence-based) | Retains the source claim as evidence, but does not claim independent exact-package verification. |
| Naturally GF | `conditional` (Conditional) | Plain ingredients may be gluten-free; processing, packaging and preparation conditions still matter. |
| Unsafe / Avoid | `contains_gluten` (Contains gluten) | The six rows name wheat, barley malt, wheat biscuit/flour, or similar gluten sources. |
| Verify Label / Check Label / blank / unclear | `unverified` (Unverified) | The exact formulation or package evidence is insufficient or uncertain. |
| No rows | `verified_gf` (Verified GF) | No row in the workbook meets the product-specific evidence threshold for this status. |

The app preserves the original source sheet, source label, notes, pack size, listed price, and textual image reference separately from the five public statuses. It does not convert a textual image reference into a photo URL.

## Additional research leads

The earlier research candidate files remain in the repository and are merged with the workbook at build time. They include packaged food, medicines, and outlet/menu leads. Entries without a recorded exact-variant claim and useful evidence default to Unverified. Medicine records are not treatment recommendations; they do not instruct users to start, stop, or change medication.

## Scope boundary

The public/preview consumer build no longer requires physician review, Urdu reviewer sign-off, or two-person product approvals. The app is an informational reference and displays a conspicuous disclaimer. The optional backend governance schema and any future editorial workflows are separate from this static consumer build.
