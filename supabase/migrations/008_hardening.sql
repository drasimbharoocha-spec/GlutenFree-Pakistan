-- Migration 008: hardening from the static audit (see docs/AUDIT_2026-12-13.md).
-- STATUS: written without access to a PostgreSQL server. It has NOT been executed.
-- Run supabase/tests/*.test.sql against a disposable database before trusting it.

-- ---------------------------------------------------------------------------
-- 1. Provenance is mandatory: a submitted/approved assessment must have an author.
--    Otherwise "submitter cannot approve own assessment" compares NULL = uid and passes.
-- ---------------------------------------------------------------------------
alter table public.safety_assessments
  add constraint assessment_submitted_requires_author
  check (review_state not in ('submitted','approved') or created_by is not null);

-- Urdu text for the safety-critical sentences. Without these, conditions such as
-- "ask for no biscuit topping" could only ever be shown in English.
alter table public.safety_assessments
  add column rationale_ur text,
  add column conditions_ur text,
  add column limitations_ur text;

-- ---------------------------------------------------------------------------
-- 2. Approved assessments are immutable. 002 only guarded review_state /
--    is_published / reviewed_by, so a privileged UPDATE of `status` or `rationale`
--    on a published row would have been a silent change to a safety decision.
--    Correct a decision by submitting and publishing a new assessment.
-- ---------------------------------------------------------------------------
create or replace function public.guard_assessment_immutable()
returns trigger language plpgsql as $$
begin
  if old.review_state = 'approved'
     and coalesce(current_setting('app.publish_context', true), '') <> 'trusted_rpc'
     and ( new.status                is distinct from old.status
        or new.rationale             is distinct from old.rationale
        or new.limitations           is distinct from old.limitations
        or new.conditions            is distinct from old.conditions
        or new.rationale_ur          is distinct from old.rationale_ur
        or new.limitations_ur        is distinct from old.limitations_ur
        or new.conditions_ur         is distinct from old.conditions_ur
        or new.catalog_item_id       is distinct from old.catalog_item_id
        or new.product_variant_id    is distinct from old.product_variant_id
        or new.formulation_id        is distinct from old.formulation_id
        or new.menu_item_id          is distinct from old.menu_item_id
        or new.business_branch_id    is distinct from old.business_branch_id ) then
    raise exception 'approved assessments are immutable; submit and publish a new assessment instead';
  end if;
  return new;
end;
$$;
create trigger safety_assessment_immutable_guard
before update on public.safety_assessments
for each row execute function public.guard_assessment_immutable();

-- ---------------------------------------------------------------------------
-- 3. Evidence source visibility. The 002 policy compared
--    `ae.evidence_source_id = id`; inside that subquery the unqualified `id`
--    binds to safety_assessments.id, so the condition could never be true and
--    no evidence source was ever publicly visible.
--    Also restrict anonymous/authenticated clients to non-sensitive columns:
--    credibility_notes / access_notes / created_by stay internal.
-- ---------------------------------------------------------------------------
drop policy published_evidence_sources_read on public.evidence_sources;
create policy published_evidence_sources_read on public.evidence_sources
for select to anon, authenticated using (exists (
  select 1
  from public.assessment_evidence ae
  join public.safety_assessments sa on sa.id = ae.assessment_id
  where ae.evidence_source_id = evidence_sources.id and sa.is_published
));
revoke select on public.evidence_sources from anon, authenticated;
grant select (id, evidence_type, publisher_or_author, source_title, source_url,
              source_date, retrieved_at, source_country)
  on public.evidence_sources to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Missing read policies (fail-closed in 002-004 meant the app could not show
--    ingredient lists, medicine/cosmetic details or news topics at all).
-- ---------------------------------------------------------------------------
create policy published_formulation_ingredients_read on public.formulation_ingredients
for select to anon, authenticated using (exists (
  select 1
  from public.formulations f
  join public.product_variants pv on pv.id = f.product_variant_id
  join public.catalog_items ci on ci.id = pv.product_id
  where f.id = formulation_id and ci.publication_state = 'approved'
));
create policy published_medicine_details_read on public.medicine_details
for select to anon, authenticated using (exists (
  select 1 from public.catalog_items ci
  where ci.id = catalog_item_id and ci.publication_state = 'approved'
));
create policy published_cosmetic_details_read on public.cosmetic_details
for select to anon, authenticated using (exists (
  select 1 from public.catalog_items ci
  where ci.id = catalog_item_id and ci.publication_state = 'approved'
));
create policy news_topics_read on public.news_topics
for select to anon, authenticated using (true);
create policy approved_news_article_topics_read on public.news_article_topics
for select to anon, authenticated using (exists (
  select 1 from public.news_articles n where n.id = news_article_id and n.review_state = 'approved'
));
create policy approved_news_regions_read on public.news_regions
for select to anon, authenticated using (exists (
  select 1 from public.news_articles n where n.id = news_article_id and n.review_state = 'approved'
));
create policy approved_news_alerts_read on public.news_alerts
for select to anon, authenticated using (exists (
  select 1 from public.news_articles n where n.id = news_article_id and n.review_state = 'approved'
));

-- ---------------------------------------------------------------------------
-- 5. Businesses can be deactivated, and everything beneath them disappears
--    from public reads. Preparation conditions are safety-relevant editorial
--    content: drafts must never be public (003 added review_state but 002's
--    policy ignored it).
-- ---------------------------------------------------------------------------
alter table public.businesses add column is_active boolean not null default true;
-- Urdu interpretation notes for the ingredient guide (draft text lives in data/ingredient_notes_ur.json until reviewed).
alter table public.ingredients add column interpretation_notes_ur text;

drop policy active_businesses_read on public.businesses;
create policy active_businesses_read on public.businesses
for select to anon, authenticated using (is_active);

drop policy active_branches_read on public.business_branches;
create policy active_branches_read on public.business_branches
for select to anon, authenticated using (is_active and exists (
  select 1 from public.businesses b where b.id = business_id and b.is_active
));

drop policy active_menu_items_read on public.menu_items;
create policy active_menu_items_read on public.menu_items
for select to anon, authenticated using (is_active and exists (
  select 1 from public.business_branches bb join public.businesses b on b.id = bb.business_id
  where bb.id = branch_id and bb.is_active and b.is_active
));

drop policy menu_preparation_conditions_read on public.preparation_conditions;
create policy menu_preparation_conditions_read on public.preparation_conditions
for select to anon, authenticated using (review_state = 'approved' and exists (
  select 1 from public.menu_items mi
  join public.business_branches bb on bb.id = mi.branch_id
  join public.businesses b on b.id = bb.business_id
  where mi.id = menu_item_id and mi.is_active and bb.is_active and b.is_active
));

drop policy published_business_hours_read on public.business_hours;
create policy published_business_hours_read on public.business_hours
for select to anon, authenticated using (exists (
  select 1 from public.business_branches bb join public.businesses b on b.id = bb.business_id
  where bb.id = branch_id and bb.is_active and b.is_active
));

-- ---------------------------------------------------------------------------
-- 6. Cross-entity consistency that composite keys can enforce.
-- ---------------------------------------------------------------------------
alter table public.menu_items
  add constraint menu_items_id_branch_unique unique (id, branch_id);
-- A menu-item verification must belong to the branch it claims to verify.
alter table public.business_verifications
  add constraint business_verification_menu_matches_branch
  foreign key (menu_item_id, branch_id) references public.menu_items(id, branch_id);
-- A product image attached to a variant must be an image of that variant's product.
alter table public.catalog_images
  add constraint catalog_images_variant_matches_item
  foreign key (product_variant_id, catalog_item_id) references public.product_variants(id, product_id);

-- ---------------------------------------------------------------------------
-- 7. Search that matches the product requirement: English name, Urdu name,
--    aliases (case-insensitive; this is where Roman Urdu spellings live),
--    brand name and exact barcode. LIKE wildcards in user input are escaped.
-- ---------------------------------------------------------------------------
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
  with q as (
    select trim(p_query) as raw,
           lower(trim(p_query)) as low,
           '%' || replace(replace(replace(lower(trim(p_query)), '\', '\\'), '%', '\%'), '_', '\_') || '%' as pattern
  )
  select ci.id, ci.item_type, ci.canonical_name, ci.canonical_name_ur, ci.category_id,
         greatest(
           similarity(lower(ci.canonical_name), q.low),
           coalesce(similarity(ci.canonical_name_ur, q.raw), 0::real),
           case when exists (select 1 from unnest(ci.search_aliases) a where lower(a) = q.low) then 1.0::real else 0::real end,
           case when exists (select 1 from public.product_variants pv
                             where pv.product_id = ci.id and pv.barcode = q.raw) then 1.0::real else 0::real end,
           case when exists (select 1 from public.products p join public.brands b on b.id = p.brand_id
                             where p.catalog_item_id = ci.id and lower(b.name) = q.low) then 0.9::real else 0::real end
         )::real as match_score
  from public.catalog_items ci, q
  where ci.publication_state = 'approved'
    and length(q.raw) > 0
    and ( lower(ci.canonical_name) % q.low
       or lower(ci.canonical_name) like q.pattern
       or ci.canonical_name_ur like q.pattern
       or exists (select 1 from unnest(ci.search_aliases) a where lower(a) like q.pattern)
       or exists (select 1 from public.product_variants pv where pv.product_id = ci.id and pv.barcode = q.raw)
       or exists (select 1 from public.products p join public.brands b on b.id = p.brand_id
                  where p.catalog_item_id = ci.id and lower(b.name) like q.pattern) )
  order by match_score desc, ci.canonical_name
  limit greatest(1, least(p_limit, 100));
$$;
revoke all on function public.search_catalog(text,integer) from public;
grant execute on function public.search_catalog(text,integer) to anon, authenticated;
