"""Dev bundle for client/ (FICTIONAL sample items + sample sync feed). Real builds: scripts/build_dist.py"""
import json, sys
sys.path.insert(0, __import__("os").path.dirname(__file__))
from pathlib import Path
import gc_build
ROOT = gc_build.ROOT
fx = json.loads((ROOT/"client/data/fixtures.json").read_text(encoding="utf-8"))
b = gc_build.make_bundle(fx["items"], fx["brands"], "dev", True, 1, 10, {"medical": False, "urdu": False}, "2026-12-13T09:00:00Z")
(ROOT/"client/data/bundle.json").write_text(json.dumps(b, ensure_ascii=False, indent=1), encoding="utf-8")
print(f"dev bundle: {len(b['categories'])} categories, {len(b['ingredients'])} ingredients, {len(b['cities'])} cities, {len(b['items'])} SAMPLE items")
