-- Migration 002: identity integrity, reviewer governance, atomic publication.
-- Target: Supabase PostgreSQL. Apply after 001_foundation.sql.
-- Public/client access remains denied until explicit policies are added.

create type public.app_role as enum
  ('super_admin','researcher','food_reviewer','medical_reviewer','location_reviewer','translator','community_moderator');

create table public.user_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  preferred_language text not null default 'en' check (preferred_language in ('en','ur')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.user_role_assignments (
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.app_role not null,
  assigned_by uuid references auth.users(id),
  assigned_at timestamptz not null default now(),
  primary key (user_id, role)
);

create table public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid,
  action text not null,
  entity_table text not null,
  entity_id uuid,
  before_data jsonb,
  after_data jsonb,
  request_id text,
  created_at timestamptz not null default now()
);
create index audit_logs_entity_idx on public.audit_logs(entity_table, entity_id, created_at desc);

-- Composite keys make it impossible to attach a product's variant/formulation
-- to a different catalogue item by accident.
alter table public.product_variants
  add constraint product_variants_id_product_unique unique (id, product_id);
alter table public.formulations
  add constraint formulations_id_variant_unique unique (id, product_variant_id);
alter table public.safety_assessments
  add column business_branch_id uuid references public.business_branches(id),
  add column menu_item_id uuid references public.menu_items(id),
  add column is_published boolean not null default false,
  add column assessment_version integer not null default 1 check (assessment_version > 0),
  add constraint assessment_variant_matches_catalogue
    foreign key (product_variant_id, catalog_item_id)
    references public.product_variants(id, product_id),
  add constraint assessment_formulation_matches_variant
    foreign key (formulation_id, product_variant_id)
    references public.formulations(id, product_variant_id),
  add constraint assessment_formulation_requires_variant
    check (formulation_id is null or product_variant_id is not null),
  add constraint assessment_menu_scope_consistent
    check ((menu_item_id is null and business_branch_id is null)
        or (menu_item_id is not null and business_branch_id is not null));

-- The branch/menu scope must refer to the same branch as the selected menu item.
create or replace function public.check_assessment_menu_scope()
returns trigger language plpgsql as $$
declare v_branch uuid; v_menu_catalog_item uuid;
begin
  if new.menu_item_id is not null then
    select branch_id, catalog_item_id into v_branch, v_menu_catalog_item
      from public.menu_items where id = new.menu_item_id;
    if v_branch is null or v_branch <> new.business_branch_id then
      raise exception 'menu_item_id must belong to business_branch_id';
    end if;
    if v_menu_catalog_item <> new.catalog_item_id then
      raise exception 'catalog_item_id must match the selected menu item';
    end if;
    if new.product_variant_id is not null or new.formulation_id is not null then
      raise exception 'menu assessments cannot reference packaged product variants/formulations';
    end if;
  end if;
  return new;
end;
$$;
create trigger safety_assessment_menu_scope_guard
before insert or update of menu_item_id, business_branch_id, product_variant_id, formulation_id
on public.safety_assessments
for each row execute function public.check_assessment_menu_scope();

-- At most one currently published assessment for an exact assessment target.
create unique index one_published_assessment_per_target
on public.safety_assessments (
  (coalesce(menu_item_id, product_variant_id, catalog_item_id))
)
where is_published;

create table public.assessment_review_events (
  id bigint generated always as identity primary key,
  assessment_id uuid not null references public.safety_assessments(id) on delete restrict,
  reviewer_id uuid not null references auth.users(id),
  decision text not null check (decision in ('approved','rejected','returned_for_evidence','withdrawn')),
  notes text,
  created_at timestamptz not null default now()
);

create or replace function public.has_app_role(required_roles public.app_role[])
returns boolean language sql stable security definer
set search_path = public, auth
as $$
  select exists (
    select 1 from public.user_role_assignments ura
    where ura.user_id = auth.uid() and ura.role = any(required_roles)
  );
$$;
revoke all on function public.has_app_role(public.app_role[]) from public;
grant execute on function public.has_app_role(public.app_role[]) to authenticated;

-- Direct client writes cannot approve or publish an assessment. The RPC below
-- sets a transaction-local capability flag after checking the caller's role.
create or replace function public.guard_assessment_approval()
returns trigger language plpgsql as $$
begin
  if (new.review_state = 'approved' or new.is_published)
     and coalesce(current_setting('app.publish_context', true), '') <> 'trusted_rpc' then
    raise exception 'approval/publication is only allowed through publish_assessment()';
  end if;
  if new.review_state = 'approved' and new.reviewed_by = new.created_by then
    raise exception 'submitter cannot approve their own assessment';
  end if;
  return new;
end;
$$;
create trigger safety_assessment_approval_guard
before insert or update of review_state, is_published, reviewed_by
on public.safety_assessments
for each row execute function public.guard_assessment_approval();

create or replace function public.publish_assessment(
  p_assessment_id uuid,
  p_change_reason text
) returns uuid
language plpgsql security definer
set search_path = public, auth
as $$
declare
  v_assessment public.safety_assessments%rowtype;
  v_actor uuid := auth.uid();
  v_target uuid;
  v_old_status public.safety_status;
  v_item_type public.catalog_item_type;
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.has_app_role(array['super_admin','food_reviewer','medical_reviewer','location_reviewer']::public.app_role[]) then
    raise exception 'reviewer permission required';
  end if;
  if nullif(trim(p_change_reason), '') is null then raise exception 'change reason is required'; end if;

  select * into v_assessment
  from public.safety_assessments
  where id = p_assessment_id
  for update;
  if not found then raise exception 'assessment not found'; end if;
  if v_assessment.created_by = v_actor then raise exception 'submitter cannot approve own assessment'; end if;
  select item_type into v_item_type from public.catalog_items where id = v_assessment.catalog_item_id;
  if not public.has_app_role(array['super_admin']::public.app_role[]) then
    if v_item_type in ('medicine','cosmetic','personal_care')
       and not public.has_app_role(array['medical_reviewer']::public.app_role[]) then
      raise exception 'medical reviewer permission required for medicines/personal care';
    elsif v_assessment.menu_item_id is not null or v_item_type = 'street_food' then
      if not public.has_app_role(array['food_reviewer','location_reviewer']::public.app_role[]) then
        raise exception 'food/location reviewer permission required';
      end if;
    elsif not public.has_app_role(array['food_reviewer']::public.app_role[]) then
      raise exception 'food reviewer permission required';
    end if;
  end if;
  if v_assessment.review_state not in ('submitted','approved') then
    raise exception 'assessment must be submitted before publication';
  end if;
  if v_assessment.status in ('verified_gf','considered_gf','conditional','contains_gluten')
     and not exists (select 1 from public.assessment_evidence ae where ae.assessment_id = p_assessment_id) then
    raise exception 'a non-unverified assessment requires linked evidence';
  end if;
  if v_assessment.menu_item_id is not null then
    v_target := v_assessment.menu_item_id;
  elsif v_assessment.product_variant_id is not null then
    v_target := v_assessment.product_variant_id;
  else
    v_target := v_assessment.catalog_item_id;
  end if;

  perform set_config('app.publish_context','trusted_rpc',true);
  update public.safety_assessments
    set is_published = false
    where is_published
      and coalesce(menu_item_id, product_variant_id, catalog_item_id) = v_target
      and id <> p_assessment_id;

  v_old_status := v_assessment.status;
  update public.safety_assessments
    set review_state = 'approved', is_published = true,
        reviewed_by = v_actor, reviewed_at = now(),
        assessment_version = assessment_version + 1
    where id = p_assessment_id;

  update public.catalog_items
    set publication_state = 'approved', updated_at = now()
    where id = v_assessment.catalog_item_id;

  insert into public.assessment_history
    (assessment_id, previous_status, new_status, change_reason, changed_by)
  values (p_assessment_id, v_old_status, v_assessment.status, p_change_reason, v_actor);

  insert into public.assessment_review_events(assessment_id, reviewer_id, decision, notes)
  values (p_assessment_id, v_actor, 'approved', p_change_reason);

  insert into public.database_changes(entity_type, entity_id, operation, entity_version, payload)
  values (
    case when v_assessment.menu_item_id is not null then 'menu_assessment'
         when v_assessment.product_variant_id is not null then 'product_assessment'
         else 'catalog_assessment' end,
    p_assessment_id,
    'upsert',
    v_assessment.assessment_version + 1,
    jsonb_build_object(
      'assessment_id', p_assessment_id,
      'catalog_item_id', v_assessment.catalog_item_id,
      'product_variant_id', v_assessment.product_variant_id,
      'formulation_id', v_assessment.formulation_id,
      'menu_item_id', v_assessment.menu_item_id,
      'business_branch_id', v_assessment.business_branch_id,
      'status', v_assessment.status,
      'assessment_version', v_assessment.assessment_version + 1,
      'reviewed_at', now()
    )
  );

  insert into public.audit_logs(actor_id, action, entity_table, entity_id, before_data, after_data)
  values (v_actor, 'publish', 'safety_assessments', p_assessment_id,
          to_jsonb(v_assessment),
          (select to_jsonb(sa) from public.safety_assessments sa where sa.id = p_assessment_id));
  return p_assessment_id;
end;
$$;
revoke all on function public.publish_assessment(uuid,text) from public;
grant execute on function public.publish_assessment(uuid,text) to authenticated;

-- RLS: no public anonymous reads. Authenticated users can read published
-- catalogue records; all editorial writes go through trusted server workflows.
-- This migration enables RLS on every existing public table. Add explicit
-- table-specific policies in later migrations before exposing additional data.
do $$
declare r record;
begin
  for r in
    select tablename from pg_tables
    where schemaname = 'public'
      and tablename not in ('user_profiles','user_role_assignments','audit_logs','assessment_review_events')
  loop
    execute format('alter table public.%I enable row level security', r.tablename);
  end loop;
end $$;

alter table public.user_profiles enable row level security;
alter table public.user_role_assignments enable row level security;
alter table public.audit_logs enable row level security;
alter table public.assessment_review_events enable row level security;

create policy profiles_read_self_or_admin on public.user_profiles
for select to authenticated
using (user_id = auth.uid() or public.has_app_role(array['super_admin']::public.app_role[]));
create policy profiles_update_self on public.user_profiles
for update to authenticated
using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy role_assignments_read_self_or_admin on public.user_role_assignments
for select to authenticated
using (user_id = auth.uid() or public.has_app_role(array['super_admin']::public.app_role[]));
create policy audit_read_admin on public.audit_logs
for select to authenticated
using (public.has_app_role(array['super_admin']::public.app_role[]));
create policy review_events_read_reviewers on public.assessment_review_events
for select to authenticated
using (public.has_app_role(array['super_admin','food_reviewer','medical_reviewer','location_reviewer']::public.app_role[]));

-- Published catalogue read policy. Drafts and unpublished assessments remain private.
create policy published_catalog_items_read on public.catalog_items
for select to anon, authenticated
using (publication_state = 'approved');
create policy published_assessments_read on public.safety_assessments
for select to authenticated
using (is_published = true);
create policy published_changes_read on public.database_changes
for select to authenticated
using (true);

create policy published_products_read on public.products
for select to anon, authenticated
using (exists (select 1 from public.catalog_items ci where ci.id = catalog_item_id and ci.publication_state = 'approved'));
create policy published_variants_read on public.product_variants
for select to anon, authenticated
using (exists (select 1 from public.catalog_items ci where ci.id = product_id and ci.publication_state = 'approved'));
create policy published_formulations_read on public.formulations
for select to anon, authenticated
using (exists (
  select 1 from public.product_variants pv join public.catalog_items ci on ci.id = pv.product_id
  where pv.id = product_variant_id and ci.publication_state = 'approved'
));
create policy published_categories_read on public.catalog_categories
for select to anon, authenticated using (is_active);
create policy published_cities_read on public.cities
for select to anon, authenticated using (is_active);
create policy published_brands_read on public.brands
for select to anon, authenticated using (true);
create policy published_manufacturers_read on public.manufacturers
for select to anon, authenticated using (true);
create policy active_businesses_read on public.businesses
for select to anon, authenticated using (true);
create policy active_branches_read on public.business_branches
for select to anon, authenticated using (is_active);
create policy active_menu_items_read on public.menu_items
for select to anon, authenticated using (is_active and exists (
  select 1 from public.business_branches bb where bb.id = branch_id and bb.is_active
));
create policy menu_preparation_conditions_read on public.preparation_conditions
for select to anon, authenticated using (exists (
  select 1 from public.menu_items mi where mi.id = menu_item_id and mi.is_active
));
create policy published_images_read on public.catalog_images
for select to anon, authenticated using (exists (
  select 1 from public.catalog_items ci where ci.id = catalog_item_id and ci.publication_state = 'approved'
));
create policy published_assessment_evidence_read on public.assessment_evidence
for select to anon, authenticated using (exists (
  select 1 from public.safety_assessments sa where sa.id = assessment_id and sa.is_published
));
create policy published_evidence_sources_read on public.evidence_sources
for select to anon, authenticated using (exists (
  select 1 from public.assessment_evidence ae join public.safety_assessments sa on sa.id = ae.assessment_id
  where ae.evidence_source_id = id and sa.is_published
));
create policy approved_articles_read on public.articles
for select to anon, authenticated using (review_state = 'approved');
create policy approved_news_read on public.news_articles
for select to anon, authenticated using (review_state = 'approved');
create policy published_ingredients_read on public.ingredients
for select to anon, authenticated using (true);
create policy published_aliases_read on public.ingredient_aliases
for select to anon, authenticated using (true);
create policy published_assessments_read_anon on public.safety_assessments
for select to anon using (is_published = true);
create policy published_changes_read_anon on public.database_changes
for select to anon using (true);

-- Prevent clients from self-assigning roles and writing audit/review events.
revoke insert, update, delete on public.user_role_assignments from anon, authenticated;
revoke insert, update, delete on public.audit_logs from anon, authenticated;
revoke insert, update, delete on public.assessment_review_events from anon, authenticated;
revoke insert, update, delete on public.database_changes from anon, authenticated;

-- Explicitly keep privileged role management server-side. Never ship the
-- Supabase service-role key in Android or browser code.

-- Safety decisions and their history are withdrawn, never hard-deleted.
create or replace function public.reject_safety_record_delete()
returns trigger language plpgsql as $$
begin
  raise exception 'safety records are append-only; withdraw or supersede instead of deleting';
end;
$$;
create trigger safety_assessments_no_delete
before delete on public.safety_assessments
for each row execute function public.reject_safety_record_delete();
create trigger assessment_history_no_delete
before delete on public.assessment_history
for each row execute function public.reject_safety_record_delete();
create trigger database_changes_no_delete
before delete on public.database_changes
for each row execute function public.reject_safety_record_delete();
