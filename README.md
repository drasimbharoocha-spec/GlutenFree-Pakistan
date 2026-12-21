# GlutenFree Pakistan

A free, offline-first reference for people with celiac disease in Pakistan and their families. English and Urdu. Web app + Android APK.

* **Start here:** `docs/APK_GUIDE.md` (free hosting + APK step by step), `docs/LAUNCH_CHECKLIST.md`, `docs/IMPLEMENTATION_STATUS.md`.
* `client/` the app (no build step). `android/` the APK shell. `scripts/build_dist.py` builds the site and enforces the launch gate.
* `templates/` + `scripts/import_records.py`: reviewers add products from a spreadsheet, no code.
* `docs/REVIEW_PACK.md`: the content as reviewed. `docs/PATIENT_INSTALL_GUIDE.md`: how families install the APK.
* `docs/GlutenCheck_Pakistan_Data_Pack.md`: product rules. `docs/AUDIT_2026-12-13.md`: defects found in the first backend. `supabase/`: optional future database (never executed).
