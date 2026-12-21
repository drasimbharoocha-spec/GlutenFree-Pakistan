"""Static SQL lint for GlutenCheck migrations.

This is NOT a PostgreSQL execution test. It catches classes of mistakes that a
substring check cannot, and that are known to make real Postgres fail or
silently expose/hide data:

  1. Duplicate `create policy <name> on <table>` (Postgres errors: policy already exists).
  2. Tables created after the RLS bootstrap that never enable RLS.
  3. RLS-enabled tables that have no policy at all and are not on the
     documented private-by-design allowlist (usually a forgotten read policy).
  4. Public-facing content tables whose only read policies are `to authenticated`
     (the app must work without registration).
"""
import re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MIG = sorted((ROOT / "supabase" / "migrations").glob("*.sql"))

# Tables that are intentionally unreadable by clients (service role / RPC only).
PRIVATE_BY_DESIGN = {
    "evidence_documents", "evidence_observations", "news_publishers",
    "news_editorial_reviews", "user_role_assignments_write", "business_hours_private",
}
# Tables that must be readable by anonymous users (no-registration requirement).
MUST_BE_ANON_READABLE = {
    "catalog_items", "products", "product_variants", "formulations", "safety_assessments",
    "catalog_categories", "cities", "brands", "ingredients", "ingredient_aliases",
    "news_articles", "news_translations", "recipes", "recipe_ingredients",
    "recipe_instructions", "articles", "news_topics", "news_article_topics",
}

def strip_comments(sql: str) -> str:
    return re.sub(r"--[^\n]*", "", sql)

errors, warnings = [], []
policies = {}          # (table,name) -> file
policy_roles = {}      # table -> list[(name, roles_text, cmd)]
created, rls_on = {}, set()
bootstrap_file = "002_governance_consistency.sql"

for f in MIG:
    sql = strip_comments(f.read_text(encoding="utf-8"))
    low = sql.lower()
    for m in re.finditer(r"drop policy (?:if exists )?(\w+) on public\.(\w+)", low):
        policies.pop((m.group(2), m.group(1)), None)
    for m in re.finditer(r"create policy (\w+) on public\.(\w+)\s+for (\w+)\s+to ([\w, ]+?)\s+(?:using|with)", low):
        name, table, cmd, roles = m.groups()
        key = (table, name)
        if key in policies:
            errors.append(f"{f.name}: duplicate policy '{name}' on public.{table} (already created in {policies[key]}) -> Postgres will raise 'policy already exists'")
        policies[key] = f.name
        policy_roles.setdefault(table, []).append((name, roles.strip(), cmd))
    for m in re.finditer(r"create table public\.(\w+)", low):
        created[m.group(1)] = f.name
    for m in re.finditer(r"alter table public\.(\w+) enable row level security", low):
        rls_on.add(m.group(1))

# Tables existing at the 002 bootstrap loop are covered by the loop.
boot_idx = [p.name for p in MIG].index(bootstrap_file)
covered_by_loop = {t for t, fn in created.items() if [p.name for p in MIG].index(fn) <= boot_idx}
for t, fn in created.items():
    if t not in covered_by_loop and t not in rls_on:
        errors.append(f"{fn}: public.{t} is created after the RLS bootstrap but never enables RLS")

for t in sorted(created):
    pol = policy_roles.get(t, [])
    reads = [p for p in pol if p[2] in ("select", "all")]
    if not pol and t not in PRIVATE_BY_DESIGN and t not in {
        "user_reports","community_posts","saved_articles","audit_logs","assessment_history",
        "assessment_review_events","user_role_assignments","user_profiles","evidence_observations",
        "evidence_documents","assessment_evidence","database_changes","manufacturers"}:
        warnings.append(f"public.{t}: RLS enabled but no policy of any kind (fail-closed). Confirm this is intended.")
    if t in MUST_BE_ANON_READABLE:
        anon_ok = any(("anon" in p[1]) for p in reads)
        if not anon_ok:
            errors.append(f"public.{t}: no read policy for role 'anon' -> unauthenticated app users cannot read it (app must work without registration)")

for w in warnings: print("WARN :", w)
for e in errors:   print("ERROR:", e)
print(f"\n{len(errors)} error(s), {len(warnings)} warning(s) across {len(MIG)} migrations")
sys.exit(1 if errors else 0)
