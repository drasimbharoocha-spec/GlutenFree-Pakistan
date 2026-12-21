-- GlutenCheck Pakistan
-- Migration 001: foundational catalogue, evidence, assessments and sync.
-- This is a build foundation, not a production-ready celiac safety policy.
-- Apply in a disposable Supabase project first and run the test checklist.

create extension if not exists pgcrypto;

create type public.catalog_item_type as enum
  ('food_product','ingredient','menu_item','street_food','medicine','cosmetic','personal_care');
create type public.safety_status as enum
  ('verified_gf','considered_gf','conditional','contains_gluten','unverified');
create type public.evidence_type as enum
  ('lab_report','manufacturer_document','package_label','qualified_professional',
   'celiac_organisation','community_resource','public_social_media','retailer_listing','consumer_report','other');
create type public.review_state as enum ('draft','submitted','approved','rejected','withdrawn');
create type public.change_operation as enum ('upsert','deactivate','withdraw');

create table public.cities (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  name_ur text,
  province text,
  country_code char(2) not null default 'PK',
  slug text not null unique,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.manufacturers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  country_code char(2),
  website_url text,
  contact_notes text,
  created_at timestamptz not null default now()
);

create table public.brands (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  name_ur text,
  manufacturer_id uuid references public.manufacturers(id),
  website_url text,
  created_at timestamptz not null default now()
);
create index brands_name_idx on public.brands using gin (to_tsvector('simple', name));

create table public.catalog_categories (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid references public.catalog_categories(id),
  code text not null unique,
  name text not null,
  name_ur text,
  applies_to public.catalog_item_type[] not null default '{}',
  sort_order integer not null default 0,
  is_active boolean not null default true
);

create table public.catalog_items (
  id uuid primary key default gen_random_uuid(),
  item_type public.catalog_item_type not null,
  category_id uuid references public.catalog_categories(id),
  canonical_name text not null,
  canonical_name_ur text,
  description text,
  search_aliases text[] not null default '{}',
  identity_notes text,
  publication_state public.review_state not null default 'draft',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index catalog_items_name_idx on public.catalog_items using gin (to_tsvector('simple', canonical_name));
create index catalog_items_aliases_idx on public.catalog_items using gin (search_aliases);

create table public.products (
  catalog_item_id uuid primary key references public.catalog_items(id) on delete cascade,
  brand_id uuid references public.brands(id),
  manufacturer_id uuid references public.manufacturers(id),
  product_family text
);

create table public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(catalog_item_id) on delete cascade,
  variant_name text not null,
  flavour text,
  pack_size text,
  barcode text,
  market_country char(2),
  manufacturing_country char(2),
  importer_name text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint product_variants_identity_unique
    unique nulls not distinct (product_id, variant_name, market_country, manufacturing_country)
);
create index product_variants_barcode_idx on public.product_variants(barcode);

create table public.formulations (
  id uuid primary key default gen_random_uuid(),
  product_variant_id uuid not null references public.product_variants(id) on delete cascade,
  version_label text,
  effective_from date,
  effective_to date,
  source_label_date date,
  original_ingredient_text text,
  original_allergen_text text,
  manufacturer_gf_claim text,
  cross_contact_statement text,
  is_current boolean not null default true,
  created_at timestamptz not null default now(),
  check (effective_to is null or effective_from is null or effective_to >= effective_from)
);
create unique index one_current_formulation_per_variant
  on public.formulations(product_variant_id) where is_current;

create table public.ingredients (
  id uuid primary key default gen_random_uuid(),
  canonical_name text not null unique,
  name_ur text,
  gluten_relevance text not null default 'unknown'
    check (gluten_relevance in ('contains_gluten','potential_source','naturally_gf_ingredient','not_gluten_related','unknown')),
  interpretation_notes text
);

create table public.ingredient_aliases (
  id uuid primary key default gen_random_uuid(),
  ingredient_id uuid not null references public.ingredients(id) on delete cascade,
  alias text not null,
  language_code text not null default 'en',
  script text,
  unique (alias, language_code)
);

create table public.formulation_ingredients (
  id uuid primary key default gen_random_uuid(),
  formulation_id uuid not null references public.formulations(id) on delete cascade,
  ingredient_id uuid references public.ingredients(id),
  printed_text text not null,
  sequence_no integer not null default 0,
  interpretation_confidence numeric(4,3) check (interpretation_confidence between 0 and 1),
  is_ambiguous boolean not null default false
);
create index formulation_ingredients_formulation_idx on public.formulation_ingredients(formulation_id);

create table public.evidence_sources (
  id uuid primary key default gen_random_uuid(),
  evidence_type public.evidence_type not null,
  publisher_or_author text,
  source_title text,
  source_url text,
  source_date date,
  retrieved_at timestamptz not null default now(),
  source_country char(2),
  credibility_notes text,
  access_notes text,
  created_by uuid,
  created_at timestamptz not null default now()
);

create table public.evidence_documents (
  id uuid primary key default gen_random_uuid(),
  evidence_source_id uuid not null references public.evidence_sources(id) on delete cascade,
  storage_path text,
  mime_type text,
  file_hash text,
  document_description text,
  rights_basis text,
  created_at timestamptz not null default now()
);

create table public.safety_assessments (
  id uuid primary key default gen_random_uuid(),
  catalog_item_id uuid not null references public.catalog_items(id) on delete cascade,
  product_variant_id uuid references public.product_variants(id) on delete cascade,
  formulation_id uuid references public.formulations(id) on delete cascade,
  status public.safety_status not null default 'unverified',
  rationale text not null,
  identity_confidence numeric(4,3) check (identity_confidence between 0 and 1),
  ingredient_review text,
  allergen_review text,
  cross_contact_review text,
  manufacturer_claim_review text,
  limitations text,
  conditions text,
  review_state public.review_state not null default 'draft',
  reviewed_by uuid,
  reviewed_at timestamptz,
  next_review_at timestamptz,
  created_by uuid,
  created_at timestamptz not null default now(),
  check (review_state <> 'approved' or (reviewed_by is not null and reviewed_at is not null))
);
create index assessments_item_latest_idx on public.safety_assessments(catalog_item_id, created_at desc);
create index assessments_variant_latest_idx on public.safety_assessments(product_variant_id, created_at desc);

create table public.assessment_evidence (
  assessment_id uuid not null references public.safety_assessments(id) on delete cascade,
  evidence_source_id uuid not null references public.evidence_sources(id) on delete restrict,
  supports_or_conflicts text not null default 'supports'
    check (supports_or_conflicts in ('supports','conflicts','context')),
  notes text,
  primary key (assessment_id, evidence_source_id)
);

create table public.assessment_history (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.safety_assessments(id) on delete cascade,
  previous_status public.safety_status,
  new_status public.safety_status not null,
  change_reason text not null,
  changed_by uuid,
  changed_at timestamptz not null default now()
);

create table public.catalog_images (
  id uuid primary key default gen_random_uuid(),
  catalog_item_id uuid not null references public.catalog_items(id) on delete cascade,
  product_variant_id uuid references public.product_variants(id) on delete cascade,
  image_kind text not null check (image_kind in ('front','back','ingredients','allergen_panel','barcode','menu','outlet','other')),
  storage_path text not null,
  alt_text text,
  rights_basis text,
  uploaded_by uuid,
  created_at timestamptz not null default now()
);

create table public.businesses (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  business_type text not null,
  website_url text,
  created_at timestamptz not null default now()
);

create table public.business_branches (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  city_id uuid references public.cities(id),
  branch_name text,
  address text not null,
  latitude double precision,
  longitude double precision,
  phone text,
  is_active boolean not null default true,
  last_checked_at timestamptz
);

create table public.menu_items (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.business_branches(id) on delete cascade,
  catalog_item_id uuid not null references public.catalog_items(id),
  menu_name text not null,
  menu_description text,
  availability_notes text,
  is_active boolean not null default true
);

create table public.preparation_conditions (
  id uuid primary key default gen_random_uuid(),
  menu_item_id uuid not null references public.menu_items(id) on delete cascade,
  condition_type text not null,
  condition_text text not null,
  must_be_followed boolean not null default true
);

create table public.medicine_details (
  catalog_item_id uuid primary key references public.catalog_items(id) on delete cascade,
  active_ingredient text,
  dosage_form text,
  manufacturer_id uuid references public.manufacturers(id),
  market_country char(2),
  formulation_notes text
);

create table public.cosmetic_details (
  catalog_item_id uuid primary key references public.catalog_items(id) on delete cascade,
  manufacturer_id uuid references public.manufacturers(id),
  market_country char(2),
  product_use text,
  ingestion_likelihood text check (ingestion_likelihood in ('negligible','possible','likely','unknown'))
);

create table public.articles (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  summary text not null,
  body_markdown text,
  content_type text not null,
  original_url text,
  publisher text,
  published_at timestamptz,
  language_code text not null default 'en',
  medical_review_required boolean not null default false,
  review_state public.review_state not null default 'draft',
  created_at timestamptz not null default now()
);

create table public.news_articles (
  id uuid primary key default gen_random_uuid(),
  headline text not null,
  summary text not null,
  why_it_matters text,
  content_type text not null check (content_type in
    ('pakistan_news','global_news','research','product_launch','manufacturer_update',
     'restaurant_food','blog_article','community_pulse','event','regulation')),
  publisher text,
  original_url text not null,
  image_storage_path text,
  published_at timestamptz,
  region_country char(2),
  editorial_label text not null check (editorial_label in ('verified_reporting','research_update','community_opinion')),
  review_state public.review_state not null default 'draft',
  created_at timestamptz not null default now()
);
create unique index news_original_url_unique on public.news_articles(original_url);

create table public.news_translations (
  id uuid primary key default gen_random_uuid(),
  news_article_id uuid not null references public.news_articles(id) on delete cascade,
  language_code text not null,
  headline text not null,
  summary text not null,
  why_it_matters text,
  unique (news_article_id, language_code)
);

create table public.user_reports (
  id uuid primary key default gen_random_uuid(),
  catalog_item_id uuid references public.catalog_items(id),
  product_variant_id uuid references public.product_variants(id),
  business_branch_id uuid references public.business_branches(id),
  report_type text not null,
  report_text text not null,
  image_storage_path text,
  status text not null default 'new' check (status in ('new','triaged','resolved','dismissed')),
  created_at timestamptz not null default now()
);

create table public.database_changes (
  change_id bigint generated always as identity primary key,
  entity_type text not null,
  entity_id uuid not null,
  operation public.change_operation not null default 'upsert',
  entity_version integer not null default 1,
  payload jsonb,
  published_at timestamptz not null default now(),
  minimum_app_version text
);
create index database_changes_published_idx on public.database_changes(change_id);

-- Basic updated_at helper.
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
create trigger catalog_items_set_updated_at
before update on public.catalog_items
for each row execute function public.set_updated_at();

-- Security note:
-- RLS is intentionally not enabled in this first foundation migration because
-- safe role mapping depends on the deployment's Auth/user provisioning model.
-- Before any public deployment, add and test RLS on every exposed table,
-- define reviewer roles in trusted server-side claims/profile tables, and
-- ensure only authorised publishing functions can set review_state='approved'.
-- Never expose service-role keys in Android or web clients.
