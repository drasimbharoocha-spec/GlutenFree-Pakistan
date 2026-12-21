-- Migration 003: provenance, formulation declarations, branch verification,
-- user corrections, and versioned source observations.

create table public.product_origins (
  id uuid primary key default gen_random_uuid(),
  product_variant_id uuid not null references public.product_variants(id) on delete cascade,
  market_country char(2) not null,
  manufacturing_country char(2),
  importer_name text,
  distribution_notes text,
  valid_from date,
  valid_to date,
  source_evidence_id uuid references public.evidence_sources(id) on delete set null,
  check (valid_to is null or valid_from is null or valid_to >= valid_from)
);

create table public.product_availability (
  id uuid primary key default gen_random_uuid(),
  product_variant_id uuid not null references public.product_variants(id) on delete cascade,
  city_id uuid references public.cities(id),
  retailer_name text,
  availability_status text not null check (availability_status in ('available','seasonal','discontinued','unknown')),
  checked_at timestamptz not null default now(),
  source_evidence_id uuid references public.evidence_sources(id) on delete set null
);

create table public.allergen_declarations (
  id uuid primary key default gen_random_uuid(),
  formulation_id uuid not null references public.formulations(id) on delete cascade,
  allergen_name text not null,
  declaration_type text not null check (declaration_type in ('contains','may_contain','free_from_claim','not_declared')),
  exact_label_text text,
  created_at timestamptz not null default now()
);

create table public.label_claims (
  id uuid primary key default gen_random_uuid(),
  formulation_id uuid not null references public.formulations(id) on delete cascade,
  claim_type text not null,
  exact_claim_text text not null,
  language_code text not null default 'en',
  evidence_source_id uuid references public.evidence_sources(id) on delete set null
);

create table public.evidence_observations (
  id uuid primary key default gen_random_uuid(),
  evidence_source_id uuid not null references public.evidence_sources(id) on delete cascade,
  subject_type text not null,
  subject_id uuid not null,
  observation_type text not null,
  observed_value jsonb not null,
  confidence numeric(4,3) check (confidence between 0 and 1),
  extracted_by text not null default 'human' check (extracted_by in ('human','ocr','ai','import')),
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.business_verifications (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.business_branches(id) on delete cascade,
  verification_scope text not null check (verification_scope in ('branch','menu_item','process')),
  menu_item_id uuid references public.menu_items(id) on delete cascade,
  preparation_notes text,
  cross_contact_controls text,
  verified_at timestamptz not null default now(),
  expires_at timestamptz,
  verified_by uuid references auth.users(id),
  evidence_source_id uuid references public.evidence_sources(id) on delete set null,
  review_state public.review_state not null default 'draft',
  check ((verification_scope = 'menu_item' and menu_item_id is not null)
      or (verification_scope <> 'menu_item' and menu_item_id is null))
);

create table public.business_hours (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.business_branches(id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),
  opens_at time,
  closes_at time,
  is_closed boolean not null default false,
  check (is_closed or (opens_at is not null and closes_at is not null))
);

create table public.change_alerts (
  id uuid primary key default gen_random_uuid(),
  catalog_item_id uuid references public.catalog_items(id) on delete cascade,
  product_variant_id uuid references public.product_variants(id) on delete cascade,
  alert_type text not null check (alert_type in ('formulation_change','recall','label_mismatch','withdrawal','branch_change','user_correction','other')),
  severity text not null check (severity in ('info','warning','critical')),
  title text not null,
  details text not null,
  source_evidence_id uuid references public.evidence_sources(id) on delete set null,
  review_state public.review_state not null default 'draft',
  created_at timestamptz not null default now(),
  check (catalog_item_id is not null or product_variant_id is not null)
);

-- Assessment identity should not be inferred from a brand. Every product
-- assessment must resolve to a specific catalogue item and (where relevant)
-- exact variant/formulation; branch assessments resolve to a menu item.
create index evidence_observations_subject_idx on public.evidence_observations(subject_type, subject_id, created_at desc);
create index business_verifications_branch_idx on public.business_verifications(branch_id, verified_at desc);
create index change_alerts_variant_idx on public.change_alerts(product_variant_id, created_at desc);

-- RLS is already enabled by migration 002. These tables remain inaccessible to
-- clients until a deliberate policy is added. This is fail-closed by design.


-- Preparation instructions are safety-relevant editorial content.
alter table public.preparation_conditions add column review_state public.review_state not null default 'draft';

-- Fail-closed RLS for newly introduced provenance tables.
alter table public.product_origins enable row level security;
alter table public.product_availability enable row level security;
alter table public.allergen_declarations enable row level security;
alter table public.label_claims enable row level security;
alter table public.evidence_observations enable row level security;
alter table public.business_verifications enable row level security;
alter table public.business_hours enable row level security;
alter table public.change_alerts enable row level security;
alter table public.user_reports add column author_id uuid references auth.users(id);
alter table public.user_reports enable row level security;

create policy published_product_origins_read on public.product_origins
for select to anon, authenticated using (exists (
  select 1 from public.product_variants pv join public.catalog_items ci on ci.id = pv.product_id
  where pv.id = product_variant_id and ci.publication_state = 'approved'
));
create policy published_product_availability_read on public.product_availability
for select to anon, authenticated using (exists (
  select 1 from public.product_variants pv join public.catalog_items ci on ci.id = pv.product_id
  where pv.id = product_variant_id and ci.publication_state = 'approved'
));
create policy published_allergen_declarations_read on public.allergen_declarations
for select to anon, authenticated using (exists (
  select 1 from public.formulations f join public.product_variants pv on pv.id = f.product_variant_id
  join public.catalog_items ci on ci.id = pv.product_id
  where f.id = formulation_id and ci.publication_state = 'approved'
));
create policy published_label_claims_read on public.label_claims
for select to anon, authenticated using (exists (
  select 1 from public.formulations f join public.product_variants pv on pv.id = f.product_variant_id
  join public.catalog_items ci on ci.id = pv.product_id
  where f.id = formulation_id and ci.publication_state = 'approved'
));
create policy published_business_hours_read on public.business_hours
for select to anon, authenticated using (exists (
  select 1 from public.business_branches bb where bb.id = branch_id and bb.is_active
));
create policy published_business_verifications_read on public.business_verifications
for select to anon, authenticated using (review_state = 'approved' and (expires_at is null or expires_at > now()));
create policy user_reports_create_own on public.user_reports
for insert to authenticated with check (author_id = auth.uid() and status = 'new');
create policy user_reports_read_own on public.user_reports
for select to authenticated using (author_id = auth.uid() or public.has_app_role(array['super_admin','researcher','food_reviewer','medical_reviewer','location_reviewer']::public.app_role[]));
create policy published_change_alerts_read on public.change_alerts
for select to anon, authenticated using (review_state = 'approved');
-- Evidence observations remain reviewer-only: extracted text may contain
-- unpublished label details or sensitive source notes.
