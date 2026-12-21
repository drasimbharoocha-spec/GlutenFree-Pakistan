#!/usr/bin/env bash
# Creates the app's private SIGNING KEY. Run ONCE, on your own computer (needs Java's `keytool`; on Windows use Git Bash).
# The key is the app's identity: every future update must be signed with it. Never share it. Never commit it.
set -e
KS=glutencheck-release.jks
[ -e "$KS" ] && { echo "$KS already exists. Refusing to overwrite your key."; exit 1; }
read -r -s -p "Choose a strong password (write it down): " PW; echo
keytool -genkeypair -keystore "$KS" -alias glutencheck -keyalg RSA -keysize 4096 -validity 10000 \
        -storepass "$PW" -keypass "$PW" -dname "CN=GlutenCheck Pakistan, O=GlutenCheck Pakistan, C=PK"
echo
echo "Add these FOUR secrets in GitHub: repository > Settings > Secrets and variables > Actions > New repository secret"
echo "  ANDROID_KEYSTORE_PASSWORD = the password you just typed"
echo "  ANDROID_KEY_PASSWORD      = the same password"
echo "  ANDROID_KEY_ALIAS         = glutencheck"
echo "  ANDROID_KEYSTORE_BASE64   = the long text printed below (one line)"
echo; (base64 -w0 "$KS" 2>/dev/null || base64 "$KS" | tr -d '\n'); echo; echo
echo "BACK UP $KS AND the password in TWO safe places (not in the repository). If either is lost you can never update the app for people who already installed it."
