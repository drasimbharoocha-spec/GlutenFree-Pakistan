-- Migration 007: practical multilingual lookup primitives.

create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;

create index if not exists catalog_items_name_trgm_idx
  on public.catalog_items using gin (canonical_name extensions.gin_trgm_ops);
create index if not exists ingredient_name_trgm_idx
  on public.ingredients using gin (canonical_name extensions.gin_trgm_ops);
create index if not exists ingredient_alias_trgm_idx
  on public.ingredient_aliases using gin (alias extensions.gin_trgm_ops);
create index if not exists product_variants_barcode_lookup_idx
  on public.product_variants(barcode) where barcode is not null;

create or replace function public.search_catalog(p_query text, p_limit integer default 30)
returns table (
  catalog_item_id uuid,
  item_type public.catalog_item_type,
  canonical_name text,
  canonical_name_ur text,
  category_id uuid,
  match_score real
)
language sql stable security invoker
set search_path = public, extensions
as $$
  select ci.id, ci.item_type, ci.canonical_name, ci.canonical_name_ur,
         ci.category_id,
         greatest(similarity(ci.canonical_name, p_query),
                  case when ci.search_aliases @> array[p_query] then 1.0 else 0.0 end) as match_score
  from public.catalog_items ci
  where ci.publication_state = 'approved'
    and (ci.canonical_name % p_query or ci.canonical_name ilike '%' || p_query || '%'
         or ci.search_aliases @> array[p_query])
  order by match_score desc, ci.canonical_name
  limit greatest(1, least(p_limit, 100));
$$;
revoke all on function public.search_catalog(text,integer) from public;
grant execute on function public.search_catalog(text,integer) to anon, authenticated;
