"""Static contract checks only; these do not replace PostgreSQL execution."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MIGRATIONS = ROOT / "supabase" / "migrations"

required = {
    "001_foundation.sql": ["create table public.safety_assessments", "create table public.database_changes"],
    "002_governance_consistency.sql": [
        "assessment_variant_matches_catalogue", "assessment_formulation_matches_variant",
        "one_published_assessment_per_target", "submitter cannot approve own assessment",
        "create or replace function public.publish_assessment", "enable row level security",
    ],
    "003_catalogue_and_evidence.sql": [
        "create table public.product_origins", "create table public.allergen_declarations",
        "create table public.business_verifications", "enable row level security",
    ],
    "004_news_and_community.sql": [
        "create table public.news_publishers", "create table public.community_posts",
        "create table public.recipes",
    ],
    "005_taxonomy_seed.sql": ["on conflict (code) do nothing", "on conflict (canonical_name) do nothing"],
    "006_offline_sync.sql": ["create or replace function public.get_sync_changes", "'withdraw'"],
    "007_multilingual_search.sql": ["create extension if not exists pg_trgm", "create or replace function public.search_catalog"],
    "008_hardening.sql": ["assessment_submitted_requires_author", "guard_assessment_immutable",
        "published_formulation_ingredients_read", "business_verification_menu_matches_branch", "create or replace function public.search_catalog"],
}

for filename, fragments in required.items():
    path = MIGRATIONS / filename
    assert path.exists(), f"Missing migration: {filename}"
    content = path.read_text(encoding="utf-8").lower()
    for fragment in fragments:
        assert fragment.lower() in content, f"{filename}: missing contract fragment {fragment!r}"

files = sorted(p.name for p in MIGRATIONS.glob("*.sql"))
assert files == [f"{i:03d}_{name}.sql" for i, name in enumerate([
    "foundation", "governance_consistency", "catalogue_and_evidence",
    "news_and_community", "taxonomy_seed", "offline_sync", "multilingual_search", "hardening"
], start=1)], files

print(f"PASS: {len(required)} migration files present; required contract fragments found.")
print("LIMIT: static text checks only; PostgreSQL/Supabase migration execution was not performed.")
