# Build session — 21 December 2026

## Changes made

- Set the user-facing app name to **GlutenFree Pakistan** in the web app, PWA manifest, Android label, test APK label, and patient installation guide.
- Kept the existing Android application ID and Java package (`pk.glutencheck.app`) unchanged so future releases can preserve app identity and upgrade compatibility.
- Removed the medical reviewer's credentials from public review metadata. The reviewer remains described as confidential and unnamed; the signed approval remains offline.
- Added `docs/DATASET_IMPORT_ASSESSMENT.md` to document the uploaded Pakistan master workbook without turning its labels into unsupported safety verdicts.

## Checks run

- Python unit tests: **53 passed**.
- JavaScript logic tests: **26 passed**.
- Preview website build: **passed**; 23 ingredient entries included.
- Android WebView asset packaging: **passed**; packaged preview data for the GitHub Pages URL.

## Not yet verified

- Browser end-to-end tests could not launch because this environment does not have the Playwright Chromium executable installed.
- A real Android APK has not yet been built. This environment has Java but no Gradle installation or Android SDK. The GitHub Actions workflow is configured to build it once the source is in the repository.
- GitHub Pages deployment and online update delivery have not yet been exercised on a live deployment.

## Master workbook handling

The uploaded workbook contains 262 rows across 14 product/warning sheets. It is not imported as approved catalogue data. Existing labels such as `Labeled GF`, `Dedicated GF`, `Naturally GF`, `Verify Label`, and `Unsafe / Avoid` do not, by themselves, provide all exact-variant evidence and independent approval required by the app. Each candidate must be checked before publication. The source workbook is not included in the public project archive because it contains business contact details and unverified classifications.

## Release status

This is a **preview build**, not a public medical release. Several review-pack questions and wording changes remain open for reviewer confirmation. No public release gate was bypassed.
