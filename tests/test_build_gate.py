import json, tempfile, unittest, io, contextlib
from pathlib import Path
from release_helpers import *

FULL = {"medical_review_complete": True, "urdu_review_complete": True, "medical_reviewers": ["Dr Example"], "urdu_reviewers": ["Translator Example"], "reviewed_on": "2026-12-10",
        "signoff_held_by": "Owner Example", "public_statement_en": "Reviewed by a physician who asked not to be named.", "public_statement_ur": "جائزہ لیا گیا۔"}
def quiet(fn, *a, **k):
    with contextlib.redirect_stdout(io.StringIO()) as buf: r = fn(*a, **k)
    return r, buf.getvalue()

class Gate(unittest.TestCase):
    def setUp(self): self.t = tempfile.TemporaryDirectory(); self.tmp = Path(self.t.name)
    def tearDown(self): self.t.cleanup()
    def test_public_refused_without_medical_and_urdu_signoff_and_writes_nothing(self):
        (code, out), log = quiet(make_release, self.tmp, [row()], 1, channel="public")
        self.assertEqual(code, 1); self.assertFalse(out.exists()); self.assertIn("medical_review_complete", log); self.assertIn("urdu_review_complete", log)
    def test_public_refused_if_flag_true_but_nobody_named(self):
        r = {**FULL, "medical_reviewers": []}
        (code, out), _ = quiet(make_release, self.tmp, [row()], 1, channel="public", review=r); self.assertEqual(code, 1)
    def test_withheld_reviewer_identity_needs_an_accountable_custodian_and_a_public_statement(self):
        for missing in ("signoff_held_by", "public_statement_en", "public_statement_ur"):
            r = {**FULL, missing: ""}
            (code, _), log = quiet(make_release, self.tmp, [row()], 1, channel="public", review=r); self.assertEqual(code, 1, missing); self.assertIn(missing.rsplit("_", 1)[0] if missing.startswith("public_statement") else missing, log)
    def test_public_statement_reaches_the_bundle(self):
        (code, out), _ = quiet(make_release, self.tmp, [row()], 9, channel="public", review=FULL); self.assertEqual(code, 0)
        rv = json.loads((out / "data/bundle.json").read_text(encoding="utf-8"))["review"]
        self.assertEqual(rv["reviewed_on"], "2026-12-10"); self.assertIn("asked not to be named", rv["statement"]["en"]); self.assertNotIn("Dr Example", json.dumps(rv))
    def test_site_url_override_is_used_and_normalised(self):
        site = {"contact_email": "a@b.org", "site_url": ""}
        (code, _), _ = quiet(make_release, self.tmp, [row()], 1, channel="public", review=FULL, site=site); self.assertEqual(code, 1)   # no https url anywhere
        out = self.tmp / "o"
        code, _ = quiet(build_dist.main, ["--channel", "public", "--out", str(out), "--site", str(self.tmp / "site.json"), "--review", str(self.tmp / "review.json"),
                                          "--reviewed-dir", str(self.tmp / "reviewed"), "--site-url", "https://user.github.io/gc", "--today", "2026-12-15"])
        self.assertEqual(code, 0); self.assertEqual(json.loads((out / "config.json").read_text())["site_url"], "https://user.github.io/gc/")
    def test_public_refused_without_https_site_url(self):
        (code, _), log = quiet(make_release, self.tmp, [row()], 1, channel="public", review=FULL, site={"contact_email": "a@b.org", "site_url": "http://x"}); self.assertEqual(code, 1); self.assertIn("https", log)
    def test_public_builds_when_signed_off(self):
        (code, out), _ = quiet(make_release, self.tmp, [row()], 7, channel="public", review=FULL); self.assertEqual(code, 0)
        b = json.loads((out / "data/bundle.json").read_text(encoding="utf-8")); self.assertEqual(b["channel"], "public"); self.assertTrue(b["review"]["medical"] and b["review"]["urdu"])
    def test_preview_needs_contact_but_not_signoff(self):
        (code, _), log = quiet(make_release, self.tmp, [row()], 1, site={"contact_email": ""}); self.assertEqual(code, 1); self.assertIn("contact_email", log)
        (code, out), _ = quiet(make_release, self.tmp, [row()], 1); self.assertEqual(code, 0)
        self.assertFalse(json.loads((out / "data/bundle.json").read_text(encoding="utf-8"))["review"]["medical"])   # app will show the DRAFT banner
    def test_invalid_record_blocks_every_channel(self):
        bad = row(approved_by="Ayesha Khan")   # self-approval
        for ch in ("preview", "public"):
            (code, out), log = quiet(make_release, self.tmp, [bad], 1, channel=ch, review=FULL); self.assertEqual(code, 1); self.assertIn("must not approve", log)
    def test_dist_contents(self):
        (code, out), _ = quiet(make_release, self.tmp, [row()], 4242)
        self.assertTrue((out / "index.html").exists() and (out / "config.json").exists())
        self.assertIn("'4242'", (out / "sw.js").read_text()); self.assertNotIn("const VERSION = 'dev'", (out / "sw.js").read_text())
        for leak in ("fixtures.json", "changes.json"): self.assertFalse(list(out.rglob(leak)), leak)
        everything = "".join(p.read_text(encoding="utf-8", errors="ignore") for p in out.rglob("*") if p.is_file() and p.suffix in (".json", ".js", ".html"))
        self.assertNotIn("Ayesha", everything); self.assertNotIn("Dr Bilal", everything); self.assertNotIn("Sample Chocolate", everything)
        self.assertFalse(list(out.rglob("audit*")), "audit log must never be inside the deployable folder")
        self.assertTrue((ROOT / "build/audit_log.json").exists())
        b = json.loads((out / "data/bundle.json").read_text(encoding="utf-8")); self.assertFalse(b["sample"]); self.assertEqual(b["version"], 4242)
    def test_empty_catalogue_builds(self):
        (code, out), _ = quiet(make_release, self.tmp, [], 5); self.assertEqual(code, 0)
        b = json.loads((out / "data/bundle.json").read_text(encoding="utf-8")); self.assertEqual(b["items"], {}); self.assertGreaterEqual(len(b["ingredients"]), 20)
    def test_dev_channel_is_sample_only(self):
        (code, out), _ = quiet(make_release, self.tmp, [], 1, channel="dev", site={"contact_email": ""})
        self.assertEqual(code, 0); self.assertTrue(json.loads((out / "data/bundle.json").read_text(encoding="utf-8"))["sample"])
    def test_shipped_config_records_the_review_and_still_requires_site_url(self):
        # the real repo config now carries the 2026-12-15 sign-off: a public build must succeed once a site URL is supplied, and fail without one
        out = self.tmp / "real"
        c, log = quiet(build_dist.main, ["--channel", "public", "--out", str(out), "--reviewed-dir", str(self.tmp / "none")]); self.assertEqual(c, 1); self.assertIn("site_url", log); self.assertNotIn("medical_review_complete", log)
        c, log = quiet(build_dist.main, ["--channel", "public", "--out", str(out), "--reviewed-dir", str(self.tmp / "none"), "--site-url", "https://x.github.io/gc/"])
        self.assertEqual(c, 0); self.assertIn("OPEN ITEM", log)

if __name__ == "__main__": unittest.main()
