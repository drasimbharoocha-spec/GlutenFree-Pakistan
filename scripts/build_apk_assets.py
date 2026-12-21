"""Copy the built site (dist/) into the Android project and point the app at the hosted site for data updates.

The APK carries a full copy of the site, so it works offline from the first launch. When online it checks the hosted
site for a newer data snapshot (same validation as the web app). It never downloads code, only data.
"""
import argparse, json, shutil, sys
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]

def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--dist", default=str(ROOT / "dist"))
    ap.add_argument("--out", default=str(ROOT / "android/app/src/main/assets/www"))
    ap.add_argument("--remote-base", default=None, help="override; default is site_url from the built config")
    ap.add_argument("--allow-http", action="store_true", help="tests only")
    ap.add_argument("--allow-no-updates", action="store_true", help="build an APK that can never receive data updates")
    a = ap.parse_args(argv)
    dist, out = Path(a.dist), Path(a.out)
    if not (dist / "data/bundle.json").exists(): print("ERROR: run scripts/build_dist.py first (no dist/data/bundle.json)."); return 1
    bundle = json.loads((dist / "data/bundle.json").read_text(encoding="utf-8"))
    if bundle.get("channel") == "dev" or bundle.get("sample"):
        print("ERROR: refusing to package sample/dev data into an APK."); return 1
    cfg = json.loads((dist / "config.json").read_text(encoding="utf-8"))
    remote = a.remote_base if a.remote_base is not None else cfg.get("site_url", "")
    if remote:
        remote = remote if remote.endswith("/") else remote + "/"
        if not (remote.startswith("https://") or (a.allow_http and remote.startswith("http://"))):
            print(f"ERROR: remote_base must be https:// (got {remote!r})."); return 1
    elif not a.allow_no_updates:
        print("ERROR: no site_url, so the APK could never receive data updates. Set site_url (or GC_SITE_URL) or pass --allow-no-updates."); return 1
    else: print("WARN : this APK will not receive data updates.")
    if out.exists(): shutil.rmtree(out)
    shutil.copytree(dist, out, ignore=shutil.ignore_patterns("sw.js", "_headers", "audit*", "*.INTERNAL*"))
    cfg.update({"native": True, "remote_base": remote})
    (out / "config.json").write_text(json.dumps(cfg, ensure_ascii=False), encoding="utf-8")
    size = sum(p.stat().st_size for p in out.rglob("*") if p.is_file())
    print(f"packaged {bundle['channel']} data v{bundle['version']} ({size // 1024} KB) -> {out}; updates from {remote or '(none)'}")
    return 0

if __name__ == "__main__": sys.exit(main())
