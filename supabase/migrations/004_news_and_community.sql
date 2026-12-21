-- Migration 004: editorial news, community pulse, saved content and recipes.

create table public.news_publishers (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  website_url text,
  country_code char(2),
  source_quality_notes text,
  is_active boolean not null default true
);

create table public.news_topics (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  name_ur text
);

create table public.news_article_topics (
  news_article_id uuid not null references public.news_articles(id) on delete cascade,
  topic_id uuid not null references public.news_topics(id) on delete cascade,
  primary key(news_article_id, topic_id)
);

create table public.news_regions (
  id uuid primary key default gen_random_uuid(),
  news_article_id uuid not null references public.news_articles(id) on delete cascade,
  country_code char(2),
  city_id uuid references public.cities(id),
  region_label text
);

create table public.news_editorial_reviews (
  id uuid primary key default gen_random_uuid(),
  news_article_id uuid not null references public.news_articles(id) on delete cascade,
  reviewer_id uuid references auth.users(id),
  decision text not null check (decision in ('approved','rejected','needs_revision')),
  notes text,
  reviewed_at timestamptz not null default now()
);

create table public.news_alerts (
  id uuid primary key default gen_random_uuid(),
  news_article_id uuid not null references public.news_articles(id) on delete cascade,
  alert_level text not null check (alert_level in ('normal','important','urgent')),
  trigger_type text not null check (trigger_type in ('recall','manufacturer_change','research','event','other')),
  created_at timestamptz not null default now()
);

create table public.community_posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid references auth.users(id) on delete set null,
  city_id uuid references public.cities(id),
  post_type text not null check (post_type in ('experience','question','recommendation','correction','event')),
  body text not null,
  moderation_state text not null default 'pending' check (moderation_state in ('pending','approved','hidden','removed')),
  disclaimer text not null default 'Community experience is not product verification.',
  created_at timestamptz not null default now()
);

create table public.saved_articles (
  user_id uuid not null references auth.users(id) on delete cascade,
  news_article_id uuid not null references public.news_articles(id) on delete cascade,
  saved_at timestamptz not null default now(),
  primary key(user_id, news_article_id)
);

create table public.recipes (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  title_ur text,
  summary text not null,
  body_markdown text not null,
  review_state public.review_state not null default 'draft',
  medical_review_required boolean not null default false,
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.recipe_ingredients (
  id uuid primary key default gen_random_uuid(),
  recipe_id uuid not null references public.recipes(id) on delete cascade,
  ingredient_name text not null,
  quantity_text text,
  sequence_no integer not null default 0,
  notes text
);

create table public.recipe_instructions (
  id uuid primary key default gen_random_uuid(),
  recipe_id uuid not null references public.recipes(id) on delete cascade,
  instruction_text text not null,
  sequence_no integer not null
);

-- All tables created after RLS bootstrap are protected immediately.
alter table public.news_publishers enable row level security;
alter table public.news_topics enable row level security;
alter table public.news_article_topics enable row level security;
alter table public.news_regions enable row level security;
alter table public.news_editorial_reviews enable row level security;
alter table public.news_alerts enable row level security;
alter table public.community_posts enable row level security;
alter table public.saved_articles enable row level security;
alter table public.recipes enable row level security;
alter table public.recipe_ingredients enable row level security;
alter table public.recipe_instructions enable row level security;

create policy saved_articles_self_read on public.saved_articles
for select to authenticated using (user_id = auth.uid());
create policy saved_articles_self_insert on public.saved_articles
for insert to authenticated with check (user_id = auth.uid());
create policy saved_articles_self_delete on public.saved_articles
for delete to authenticated using (user_id = auth.uid());
-- approved_news_read on news_articles already exists (migration 002, anon + authenticated).
create policy approved_news_translations_read on public.news_translations
for select to anon, authenticated using (exists (
  select 1 from public.news_articles n
  where n.id = news_article_id and n.review_state = 'approved'
));
create policy approved_recipes_read on public.recipes
for select to anon, authenticated using (review_state = 'approved');
create policy approved_recipe_ingredients_read on public.recipe_ingredients
for select to anon, authenticated using (exists (
  select 1 from public.recipes r where r.id = recipe_id and r.review_state = 'approved'
));
create policy approved_recipe_instructions_read on public.recipe_instructions
for select to anon, authenticated using (exists (
  select 1 from public.recipes r where r.id = recipe_id and r.review_state = 'approved'
));
create policy community_read_approved on public.community_posts
for select to authenticated using (moderation_state = 'approved' or author_id = auth.uid());
create policy community_create_own on public.community_posts
for insert to authenticated with check (author_id = auth.uid() and moderation_state = 'pending');
