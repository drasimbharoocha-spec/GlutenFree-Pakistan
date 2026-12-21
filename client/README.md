# Gluten Free Pakistan web client

Offline-first web client. Serve over HTTPS or localhost. On Android Chrome, use **Add to Home screen**.

- `core.js`: search, status and snapshot-sync rules.
- `app.js`: consumer UI, barcode lookup and online label OCR.
- `sw.js`: offline app shell and catalogue cache.
- `data/bundle.json`: generated public catalogue snapshot.

Label OCR downloads a pinned OCR engine and the English language model when used online. The image is processed locally in the browser; it is not uploaded. OCR text can be corrected and compared with known ingredient terms. OCR never assigns a gluten-safety status.

Camera barcode recognition, Urdu OCR, news feed, recipes, notifications, accounts and admin editing are not included in this first build.
