# Implementation status (2026-12-16)

| Area | State | Evidence |
|---|---|---|
| Web app (offline, English + Urdu/RTL) | **Working** | `tests/e2e.py` 27, `tests/e2e_prod.py` 23 (real Chromium) |
| Android-style in-app behaviour (bundled start, hosted updates, tamper rejection) | **Working in simulation** | `tests/e2e_native.py` 13 |
| Safety logic, snapshot validation | **Working**, mutation-checked | `tests/core.test.mjs` 26 |
| Reviewer CSV pipeline, launch gate, packaging | **Working** | `tests/test_importer.py`, `test_build_gate.py`, `test_android_project.py` (53 total) |
| Android project (WebView shell) | **Written; Java compile-checked against stand-ins only** | `tests/test_android_project.py`. **Never built into an APK** |
| GitHub workflows (site, APK) | Written, **never run** | `.github/workflows/` |
| Medical and Urdu review | **Recorded 15 Dec 2026** (reviewer identity withheld), comments applied, **open items to confirm** | `config/review.json`, `docs/review_records/` |
| Real product records | **None yet** | `data/reviewed/` empty |
| Postgres schema + pgTAP tests | Written, **never executed**; not needed for v1 | `supabase/` |
| Camera scanning, accounts, news, iOS | Not started | |

Run everything: `bash scripts/run_checks.sh`.
