# From this project to an APK anyone can install: step by step

**Cost: free.** GitHub (account, repository, Actions builds, Pages hosting) is free for a public repository. The one possible cost is Google's developer registration (step 8), which you may or may not need.
**Honest status:** the website build and the APK build workflows have **never been run** (no Android tools or network where they were written). Expect to read one or two error messages on the first run and send them to me. Everything *around* them is tested.

## 0. Before you upload anything
* `config/site.json` already holds your contact address **dr.asimbharoocha@gmail.com**. It will be **public** (inside the app and the repository). If you prefer a separate address, change it now.
* Keep the signed, commented review pack (it records the physician's credentials) **offline**, not in the repository. It is deliberately not in this package. If you ever store it in `docs/review_records/`, `.gitignore` keeps `git` from uploading it; the GitHub website upload does **not**, so never drag that folder in. The same goes for any `.jks` key file.
* When you add products, use **codes** ("R01", "R02"), not real names, in the CSV columns `submitted_by`, `approved_by`, `medical_reviewer`. A public repository shows the CSV files. Keep the code-to-name list offline.

## 1. Create the repository
GitHub → New repository → name it e.g. `glutencheck` → **Public** (free Pages hosting needs public) → upload the project files (or `git push`).

## 2. Switch on the free website
Repository → **Settings → Pages → Build and deployment → Source: GitHub Actions**.

## 3. Choose the release channel (Settings → Secrets and variables → Actions → *Variables*)
* `GC_CHANNEL` = `preview` (default): shows a PREVIEW marker; for testers.
* `GC_CHANNEL` = `public`: the real release. The build checks the sign-offs in `config/review.json` and refuses if anything is missing.
* Optional `GC_SITE_URL` if you use your own domain. Otherwise it is derived automatically: `https://<your-github-name>.github.io/<repository>/`.

## 4. Deploy the website
Push to `main` (or Actions → **build-and-deploy** → Run workflow). When it is green, open your site on a phone in Chrome. You can already use it from there (menu → *Add to Home screen*). The APK in the next steps pulls its **data updates from this site**, so the site must be live first.

## 5. Make your signing key (once, on a computer with Java)
`bash scripts/make_keystore.sh` (Windows: use Git Bash). It prints four values: add them under **Settings → Secrets and variables → Actions → Secrets**. **Back up the `.jks` file and the password in two places.** Lose them and you can never update the app for people who already installed it. *Skip this step for now if you only want a test APK.*

## 6. Build the APK
Actions → **build-apk** → Run workflow. Download the file from the finished run's **Artifacts** (unzip it).
* Without the four secrets you get a **TEST** APK (app name "GlutenFree Pakistan TEST"): fine for testers, **do not publish it**.
* With the secrets you get the real signed `GlutenFree-Pakistan-<version>.apk` plus `sha256.txt`.

## 7. Test it on a real phone before telling anyone
1. Install the APK. 2. Open it in **airplane mode**: it must show the acknowledgement screen and the ingredient guide. 3. Switch to Urdu. 4. Go online, tap **Check for updates**: you should see "already up to date". 5. Publish a change (e.g. withdraw a test product), redeploy, tap **Check for updates** on the phone: the change must arrive. (This last test confirms GitHub Pages allows the app to read its data; the repository also ships a `_headers` file that makes Cloudflare Pages work the same way.)

## 8. Android developer verification: decide before you share widely
Google has announced that apps on certified Android phones must come from **registered developers**, and the rules go worldwide starting January 2027, reaching sideloaded installs over the following months. Without registration, people installing your APK will face an extra "advanced" warning flow. Options (check amounts and rules at https://developer.android.com/developer-verification, they change):
| Option | Cost | Effect |
|---|---|---|
| Register the app (full distribution) | one-time fee (documented as $25 when checked) | normal install flow. Needs the signed APK from step 6 to prove ownership |
| Limited distribution (hobbyist) | free | capped number of devices: **not enough for a public app** |
| Google Play Store | Play Console fee and Google's review | most trusted for patients; separate process |
| Do nothing | free | works, but warnings get harsher over 2027 |
For a free app meant for "so many lives", the practical choice is the one-time registration. Payment may need an international-enabled card.

## 9. Share it
Create a **GitHub Release** (tag `v1`): the signed APK and its checksum are attached automatically. Share the release link by WhatsApp, with `docs/PATIENT_INSTALL_GUIDE.md`. Only ever share the official link: copies passed around can be tampered with, which is why the checksum is published.

## 10. Keeping it current
* **Data changes** (new product, correction, withdrawal): edit the CSV → push → the site rebuilds → installed apps update themselves the next time they are online. **No new APK needed.**
* **App changes** (code): run **build-apk** again with the **same key**; the version number rises automatically.

## If a run fails
Open the failing step's log, copy the last 30 lines and send them to me. Likely suspects: Pages not enabled (step 2), missing `config/site.json` email, a Gradle/Android plugin version mismatch.
