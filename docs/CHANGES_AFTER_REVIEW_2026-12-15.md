# What changed after the review of 15 December 2026

For the reviewers to confirm in a few minutes. Left column: your comment. Right column: exactly what was done.

## Medical reviewer's comments
| Comment | Change made |
|---|---|
| A1.1 Oats: "Yes unless confirmed by manufacturer label or some food authority" | Oats note now ends: *do not assume ordinary oats are safe **unless the manufacturer label or a recognised food authority confirms they are gluten-free**.* (English and Urdu) |
| A1.2 Source-unknown group: "Yes unless confirmed…" | Kept as unconfirmed. Added to vinegar, modified starch, flavouring, seasoning: *Unless the manufacturer label or a recognised food authority confirms otherwise, treat it as unconfirmed.* (English and Urdu) |
| A1.3 "May contain gluten": "Yes unless confirmed…" | Same sentence added to malt, dalia, seviyan, soy sauce. |
| A1.4 Loose / open-sack stock | Agreed: no change. |
| A1.5 Review intervals (120 / 45 / 120 days) | **No comment was given.** Defaults kept in `config/policy.json`. Please confirm or change. |
| A1.6 Evidence rules: *verified*: "manufacturer claim or certified label is sufficient" | The importer now accepts `verified_gf` on a package label **if the printed gluten-free claim or certification is recorded** in `manufacturer_claim`. Lab reports and manufacturer documents still suffice on their own. Medicines/cosmetics still need a named medical reviewer. |
| A2 *conditional*: "call it Cross Contamination Risk" | The status is **displayed** as "Cross-contamination risk" / "ملاوٹ (کراس کنٹیمینیشن) کا خطرہ". Internal code name unchanged. **The definition text was not changed** ("Suitable only if the stated ingredients, preparation or handling conditions are met"). Please confirm label and definition read well together; the Urdu label is new. |
| A1.7 Disclaimer adequacy | **No comment was given.** Text unchanged. Please confirm. |
| A3 "Sufficient as per Pakistani law" | Recorded. Note: this is a comment, not a lawyer's review. |

## Urdu reviewer's comments
| Comment | Change made |
|---|---|
| Rye in Urdu: "رئی / دیو گندم" | Rye's Urdu name is now `رئی / دیو گندم`, both added as search terms. The warning that `رائی` (rai) means mustard seed is kept, because the two words differ by one letter. **Note:** Rekhta's dictionary glosses `دیو گندم` as "Ergot of Rye" (the fungus-infected grain), so please confirm it is the best everyday term for rye. |
| Add Roman Urdu: soojhi, sujhi, saviyan | Added (semolina: soojhi, sujhi; seviyan: saviyan). |
| Interface strings | No corrections given: kept. Two strings changed for other reasons: the barcode help text no longer says camera scanning "will arrive with the Android app" (it is planned for a later version); one new heading, "Content review". |

## Added after the review (new text, not yet seen by the reviewers)
1. **"Content review" statement** shown in the app's About tab, in English and Urdu (text is in `config/review.json`). It says the medical content was reviewed on 15 December 2026 by a physician who asked not to be named, with the signed approval held by the project owner. **Publish it only if it is true.**
2. An update-safety check in the app: downloaded updates are rejected if malformed, if they claim a status without evidence, or if they would downgrade a reviewed public release.
3. Privacy: the commented review pack records the physician's credentials. It is not part of this package; keep it offline and out of any public repository.
