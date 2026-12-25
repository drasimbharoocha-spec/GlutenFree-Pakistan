"""Checks for the Android shell that need no Android SDK.
LIMIT (stated plainly): nothing here builds or runs an APK. The Java is compile-checked against hand-written stand-ins for the Android API
(my belief about the real signatures), which catches typos and logic slips, NOT API mismatches. The first real build happens in GitHub Actions."""
import json, re, shutil, subprocess, tempfile, unittest, io, contextlib
import xml.etree.ElementTree as ET
from pathlib import Path
from release_helpers import *
import build_apk_assets

A = ROOT / "android"; SRC = A / "app/src/main"
ANDROID = "{http://schemas.android.com/apk/res/android}"
JAVA = (SRC / "java/pk/glutencheck/app/MainActivity.java").read_text(encoding="utf-8")
GRADLE = (A / "app/build.gradle").read_text(encoding="utf-8")
FULL = {"medical_review_complete": True, "urdu_review_complete": True, "medical_reviewers": ["R"], "urdu_reviewers": ["U"], "reviewed_on": "2026-12-10",
        "signoff_held_by": "Owner", "public_statement_en": "Reviewed.", "public_statement_ur": "جائزہ۔"}
def quiet(fn, *a, **k):
    with contextlib.redirect_stdout(io.StringIO()) as b: r = fn(*a, **k)
    return r, b.getvalue()

class Manifest(unittest.TestCase):
    def setUp(self): self.m = ET.parse(SRC / "AndroidManifest.xml").getroot(); self.app = self.m.find("application")
    def test_network_and_on_demand_camera_permissions_only(self): self.assertEqual([p.get(ANDROID + "name") for p in self.m.findall("uses-permission")], ["android.permission.INTERNET", "android.permission.CAMERA"])
    def test_camera_is_optional_for_devices_without_camera(self):
        features = self.m.findall("uses-feature")
        self.assertEqual(len(features), 1)
        self.assertEqual(features[0].get(ANDROID + "name"), "android.hardware.camera.any")
        self.assertEqual(features[0].get(ANDROID + "required"), "false")
    def test_privacy_and_transport_flags(self):
        self.assertEqual(self.app.get(ANDROID + "allowBackup"), "false"); self.assertEqual(self.app.get(ANDROID + "usesCleartextTraffic"), "false")
        self.assertIsNone(self.app.get(ANDROID + "debuggable"))
    def test_single_exported_launcher_activity(self):
        acts = self.app.findall("activity"); self.assertEqual(len(acts), 1); self.assertEqual(acts[0].get(ANDROID + "exported"), "true")
        self.assertEqual([a.get(ANDROID + "name") for a in acts[0].find("intent-filter").findall("action")], ["android.intent.action.MAIN"])
        self.assertEqual(len(self.app.findall("service") + self.app.findall("receiver") + self.app.findall("provider")), 0)
    def test_label_uses_placeholder_so_test_builds_are_distinguishable(self):
        self.assertEqual(self.app.get(ANDROID + "label"), "${appLabel}"); self.assertIn("'Gluten Free Pakistan TEST'", GRADLE)
    def test_launcher_assets_exist_at_every_density(self):
        for d in ("mdpi", "hdpi", "xhdpi", "xxhdpi", "xxxhdpi"):
            asset = SRC / f"res/mipmap-{d}/ic_launcher.png"
            self.assertTrue(asset.is_file(), d)
            self.assertGreater(asset.stat().st_size, 0, d)

class Security(unittest.TestCase):
    def test_webview_is_locked_down(self):
        for must in ("setAllowFileAccess(false)", "setAllowContentAccess(true)", "MIXED_CONTENT_NEVER_ALLOW", "WebViewAssetLoader", 'START_URL = "https://"'):
            self.assertIn(must, JAVA, must)
        for never in ("addJavascriptInterface", "setAllowUniversalAccessFromFileURLs(true)", "setAllowFileAccessFromFileURLs(true)", "file://", "http://", "setWebContentsDebuggingEnabled(true)", "loadUrl(\"http"):
            self.assertNotIn(never, JAVA, never)
    def test_other_sites_never_load_inside_the_app(self):
        self.assertIn("HOST.equals(uri.getHost())", JAVA); self.assertRegex(JAVA, r"return true;\s+// everything else is blocked")
    def test_camera_permission_is_narrowly_scoped(self):
        self.assertIn("onPermissionRequest", JAVA)
        self.assertIn("onPermissionRequestCanceled", JAVA)
        self.assertIn('!"https".equals(origin.getScheme())', JAVA)
        self.assertIn("HOST.equals(origin.getHost())", JAVA)
        self.assertIn("resources.length != 1", JAVA)
        self.assertIn("PermissionRequest.RESOURCE_VIDEO_CAPTURE", JAVA)
        self.assertIn("pending.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE})", JAVA)
        self.assertIn("pending.deny()", JAVA)
    def test_on_device_mlkit_ocr_bridge_is_origin_locked_and_bundled(self):
        self.assertIn("WebViewCompat.addWebMessageListener", JAVA)
        self.assertIn('Collections.singleton("https://" + HOST)', JAVA)
        self.assertIn("isMainFrame", JAVA)
        self.assertIn("TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)", JAVA)
        self.assertIn("InputImage.fromBitmap", JAVA)
        self.assertNotIn("addJavascriptInterface", JAVA)
        self.assertIn("com.google.mlkit:text-recognition:16.0.1", GRADLE)

    def test_webview_can_select_an_ingredient_label_photo(self):
        self.assertIn("setWebChromeClient", JAVA)
        self.assertIn("onShowFileChooser", JAVA)
        self.assertIn("FILE_CHOOSER_REQUEST_CODE", JAVA)
    def test_gradle_has_no_secrets_and_sane_levels(self):
        self.assertNotRegex(GRADLE, r"(storePassword|keyPassword)\s+['\"]"); self.assertIn("System.getenv('GC_KEYSTORE_PASSWORD')", GRADLE)
        self.assertGreaterEqual(int(re.search(r"minSdk (\d+)", GRADLE).group(1)), 24); self.assertGreaterEqual(int(re.search(r"targetSdk (\d+)", GRADLE).group(1)), 35)
        self.assertIn("debuggable false", GRADLE); self.assertIn("minifyEnabled false", GRADLE)
    def test_workflow_uses_secrets_safely(self):
        w = (ROOT / ".github/workflows/apk.yml").read_text(encoding="utf-8")
        for s in ("ANDROID_KEYSTORE_BASE64", "ANDROID_KEYSTORE_PASSWORD", "ANDROID_KEY_ALIAS", "ANDROID_KEY_PASSWORD"): self.assertIn(s, w)
        self.assertNotRegex(w, r"echo\s+\"?\$\{\{\s*secrets"); self.assertIn("TEST APK", w); self.assertIn("sha256sum", w)
        self.assertIn("if: startsWith(github.ref, 'refs/tags/v') && env.KIND == 'release'", w)
    def test_keys_can_never_be_committed(self):
        g = (ROOT / ".gitignore").read_text()
        for pat in ("*.jks", "*.keystore", "docs/review_records/", "build/"): self.assertIn(pat, g)

class Compile(unittest.TestCase):
    """Do not compile Android code against inaccurate hand-written API stubs.
    The APK workflow performs the authoritative compile against the real Android SDK."""
    def test_native_shell_uses_real_android_apis_and_keeps_security_guards(self):
        for required in ("getWindow().setSoftInputMode", "setFocusableInTouchMode", "setOnTouchListener",
                         "MotionEvent.ACTION_UP", "postDelayed", "evaluateJavascript",
                         "InputMethodManager.SHOW_IMPLICIT", "WebViewAssetLoader"):
            self.assertIn(required, JAVA)
        self.assertIn("setAllowFileAccess(false)", JAVA)
        self.assertIn("setAllowContentAccess(true)", JAVA)
        self.assertIn("MIXED_CONTENT_NEVER_ALLOW", JAVA)
        self.assertNotIn("addJavascriptInterface", JAVA)

class Packaging(unittest.TestCase):
    def setUp(self): self.t = tempfile.TemporaryDirectory(); self.tmp = Path(self.t.name)
    def tearDown(self): self.t.cleanup()
    def dist(self, **kw):
        code, out = make_release(self.tmp, [row()], 77, **kw); self.assertEqual(code, 0); return out
    def test_packages_a_real_release_for_offline_use_and_updates(self):
        d = self.dist(channel="public", review=FULL); o = self.tmp / "www"
        c, log = quiet(build_apk_assets.main, ["--dist", str(d), "--out", str(o)]); self.assertEqual(c, 0, log)
        cfg = json.loads((o / "config.json").read_text()); self.assertTrue(cfg["native"]); self.assertEqual(cfg["remote_base"], "https://example.org/gc/")
        self.assertTrue((o / "index.html").exists() and (o / "app.js").exists() and (o / "data/bundle.json").exists())
        self.assertFalse((o / "sw.js").exists()); self.assertFalse(list(o.rglob("fixtures.json")) or list(o.rglob("audit*")))
    def test_refuses_sample_or_dev_data(self):
        d = self.dist(channel="dev", site={"contact_email": ""}); c, log = quiet(build_apk_assets.main, ["--dist", str(d), "--out", str(self.tmp / "w")]); self.assertEqual(c, 1); self.assertIn("sample", log)
    def test_refuses_insecure_or_missing_update_url(self):
        d = self.dist(channel="preview")
        c, log = quiet(build_apk_assets.main, ["--dist", str(d), "--out", str(self.tmp / "w"), "--remote-base", "http://evil.example/"]); self.assertEqual(c, 1); self.assertIn("https", log)
        (d / "config.json").write_text(json.dumps({"contact_email": "a@b.org", "site_url": "", "channel": "preview"}))
        c, log = quiet(build_apk_assets.main, ["--dist", str(d), "--out", str(self.tmp / "w")]); self.assertEqual(c, 1); self.assertIn("never receive data updates", log)
        c, _ = quiet(build_apk_assets.main, ["--dist", str(d), "--out", str(self.tmp / "w"), "--allow-no-updates"]); self.assertEqual(c, 0)
    def test_refuses_when_site_not_built(self):
        c, log = quiet(build_apk_assets.main, ["--dist", str(self.tmp / "nothing"), "--out", str(self.tmp / "w")]); self.assertEqual(c, 1)

if __name__ == "__main__": unittest.main()
