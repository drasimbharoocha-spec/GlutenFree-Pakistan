#!/usr/bin/env bash
set -e
cd "$(dirname "$0")/.."
python3 scripts/build_bundle.py
python3 tests/check_schema_contract.py | head -1
python3 tests/lint_sql.py | tail -1
python3 -m unittest discover -s tests -p "test_*.py" 2>&1 | tail -3
node --test tests/core.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)"
python3 tests/e2e.py | tail -1        # needs: pip install playwright && playwright install chromium
python3 tests/e2e_prod.py | tail -1
python3 tests/e2e_native.py | tail -1
python3 scripts/make_review_pack.py
echo "NOT RUN HERE: supabase test db (needs Docker + Supabase CLI; the backend is optional for the v1 static launch)"
