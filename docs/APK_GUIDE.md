# Gluten Free Pakistan — first build and install

## Web app

The repository contains a public-site deployment workflow. In GitHub, open **Settings → Pages → Build and deployment** and set **Source** to **GitHub Actions** once. The workflow then publishes:

`https://drasimbharoocha-spec.github.io/GlutenFree-Pakistan/`

On Android Chrome, open the website and choose **Add to Home screen**. The PWA works offline after its first load.

## Android APK

The Actions workflow builds a clearly marked **TEST** APK on pushes to `main`.

1. Open **Actions → Build Gluten Free Pakistan APK**.
2. Open the latest successful run.
3. Download the `gluten-free-pakistan-apk` artifact and extract the ZIP.
4. Install `GlutenFreePakistan-TEST.apk` on an Android device.

The TEST APK is for controlled testing, not public distribution. A signed release requires a private keystore and these four Actions secrets: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`. Never commit the keystore or passwords.

## Scan behaviour

Barcode-number lookup works offline when the code exists in the catalogue. Ingredient/allergen label OCR requires internet to load the pinned OCR engine and English model; processing is local to the device and the photo is not uploaded. The extracted text is editable and matched against the ingredient glossary. OCR is not a safety verdict. Urdu OCR and camera barcode recognition are not included.

## Updating

Catalogue changes can be deployed as data updates; an APK reinstall is not needed for data-only changes after hosting is live. App code changes require a new APK.
