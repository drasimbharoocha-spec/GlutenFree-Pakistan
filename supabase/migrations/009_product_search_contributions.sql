-- Optional consented shared search data. No app-level user identifiers.
create table if not exists public.product_search_contributions(
 id bigint generated always as identity primary key,
 kind text not null check(kind in('barcode','ingredients','product')),
 query_text text not null check(length(query_text) between 1 and 4000),
 barcode text,
 results jsonb not null default '[]'::jsonb check(jsonb_typeof(results)='array'),
 source text not null default 'open_food_facts',
 consent_version text not null,
 created_at timestamptz not null default now(),
 check(barcode is null or barcode ~ '^[0-9]{8,14}$')
);
alter table public.product_search_contributions enable row level security;
revoke all on public.product_search_contributions from anon,authenticated;
create or replace function public.submit_product_search_contribution(p_kind text,p_query text,p_barcode text default null,p_results jsonb default '[]'::jsonb,p_source text default 'open_food_facts',p_consent_version text default null)
returns boolean language plpgsql security definer set search_path=public as $$
begin
 if p_kind not in('barcode','ingredients','product') then raise exception 'invalid contribution type'; end if;
 if p_query is null or length(p_query)<1 or length(p_query)>4000 then raise exception 'invalid query'; end if;
 if p_kind='barcode' and (p_barcode is null or p_barcode !~ '^[0-9]{8,14}$') then raise exception 'invalid barcode'; end if;
 if p_results is null or jsonb_typeof(p_results)<>'array' or jsonb_array_length(p_results)>8 then raise exception 'invalid results'; end if;
 if p_consent_version<>'2026-12-25-v1' then raise exception 'consent version required'; end if;
 insert into public.product_search_contributions(kind,query_text,barcode,results,source,consent_version)
 values(p_kind,p_query,p_barcode,p_results,left(coalesce(p_source,'unknown'),80),p_consent_version);
 return true;
end; $$;
revoke all on function public.submit_product_search_contribution(text,text,text,jsonb,text,text) from public;
grant execute on function public.submit_product_search_contribution(text,text,text,jsonb,text,text) to anon,authenticated;
comment on table public.product_search_contributions is 'Optional consented discovery records, not safety evidence.';
