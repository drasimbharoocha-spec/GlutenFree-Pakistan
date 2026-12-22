#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
python3 tests/test_build_gate.py
node --test tests/core.test.mjs tests/substitutions.test.mjs
node --input-type=module --check < client/app.js
node --input-type=module --check < client/core.js
python3 scripts/build_dist.py --channel public --site-url "https://drasimbharoocha-spec.github.io/GlutenFree-Pakistan/" --out /tmp/glutencheck-public-build
echo "Validated consumer app and static catalogue build. APK and camera/OCR device testing are separate."
