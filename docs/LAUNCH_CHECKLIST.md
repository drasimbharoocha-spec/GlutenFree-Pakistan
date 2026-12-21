# Launch checklist (updated 2026-12-16)

**Free route chosen:** website on **GitHub Pages** (public repository, free) + **APK** built free by GitHub Actions + data updates delivered through the website. Fallback host if traffic ever outgrows GitHub's soft limits: **Cloudflare Pages** (free plan, unlimited bandwidth). Full walk-through: `docs/APK_GUIDE.md`.

| # | Who | What | Status |
|---|---|---|---|
| 1 | You | Reports address in `config/site.json` | **Done**: dr.asimbharoocha@gmail.com (public) |
| 2 | Physician | Medical review of the review pack | **Done 15 Dec 2026** (identity withheld; signed approval held by you), with **open items** below |
| 3 | Urdu reviewer | Urdu review | **Done 15 Dec 2026** (Dr. Asim Bharoocha) |
| 4 | Reviewers | Confirm the open items in `config/review.json` (see `docs/CHANGES_AFTER_REVIEW_2026-12-15.md`) | **To do** (about 10 minutes) |
| 5 | You | Create public GitHub repository, enable Pages (Actions), upload project **without** `docs/review_records/` | To do |
| 6 | You | Run **build-and-deploy**; open the site on a phone | To do |
| 7 | You | Make the signing key (`scripts/make_keystore.sh`), add the 4 secrets | To do |
| 8 | You | Run **build-apk**; test on a real phone, airplane mode first | To do |
| 9 | You | Decide on Android developer registration (APK_GUIDE step 8) | To do before wide sharing |
| 10 | Reviewer pairs | Add first products (`templates/…CSV`, reviewer **codes** not names); the importer enforces the rules | To do: the app launches with **no products** until this is done |
| 11 | You | GitHub Release `v1`; share link + `docs/PATIENT_INSTALL_GUIDE.md` | To do |

## Open items (do not block the build, but should be confirmed)
Listed in `config/review.json` → `open_items`: review intervals and disclaimer wording had no comment; the renamed status and its Urdu label; new sentences added after review; the "Content review" statement; the Urdu term for rye.

## After launch
* Monthly re-review of items (the app shows "Review date has passed" on overdue ones).
* **Withdraw something urgently:** set `withdrawn_reason` and `withdrawn_on` on its CSV row, push. Withdrawals are never blocked by the build. Installed apps show a red warning the next time they are online. Anything *deleted* from the sheet is kept on phones, marked withdrawn.
* Treat any "this is not gluten-free" email as urgent.
* The record of who submitted/approved each entry is written to `build/audit_log.json` on the machine that runs the build (not by GitHub). Keep a copy, or run the importer locally before pushing.

## How to announce
"A free reference for people with celiac disease in Pakistan. Every entry shows its evidence and review date. Always check the pack. Not medical advice." Never say "safe", "approved" or "certified"; never list a brand, only exact products and countries of manufacture.

## Limits of v1
No products until reviewers add them; no camera barcode scanning (type the number); no accounts, community or news; English and Urdu; Pakistan only; iPhone users can use the website but there is no iOS app.
