-- Migration 006: monotonic change feed, deactivation/withdrawal tombstones,
-- and bounded incremental sync RPC.

alter table public.database_changes
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists checksum text;

create index if not exists database_changes_entity_idx
  on public.database_changes(entity_type, entity_id, change_id desc);

create or replace function public.get_sync_changes(p_after_change_id bigint default 0, p_limit integer default 500)
returns table (
  change_id bigint,
  entity_type text,
  entity_id uuid,
  operation public.change_operation,
  entity_version integer,
  payload jsonb,
  published_at timestamptz,
  minimum_app_version text
)
language plpgsql stable security definer
set search_path = public
as $$
begin
  if p_after_change_id < 0 then raise exception 'cursor must be non-negative'; end if;
  if p_limit < 1 or p_limit > 2000 then raise exception 'limit must be between 1 and 2000'; end if;
  return query
    select dc.change_id, dc.entity_type, dc.entity_id, dc.operation,
           dc.entity_version, dc.payload, dc.published_at, dc.minimum_app_version
    from public.database_changes dc
    where dc.change_id > p_after_change_id
    order by dc.change_id asc
    limit p_limit;
end;
$$;
revoke all on function public.get_sync_changes(bigint,integer) from public;
grant execute on function public.get_sync_changes(bigint,integer) to anon, authenticated;

-- The sync RPC exposes only rows intentionally inserted into the feed by
-- trusted publication workflows. Never place private evidence documents or
-- source contact details in payload JSON.

create or replace function public.enqueue_catalog_withdrawal(
  p_entity_type text,
  p_entity_id uuid,
  p_entity_version integer,
  p_reason text
) returns bigint
language plpgsql security definer
set search_path = public
as $$
declare v_change_id bigint;
begin
  if not public.has_app_role(array['super_admin']::public.app_role[]) then
    raise exception 'super-admin permission required';
  end if;
  if nullif(trim(p_reason),'') is null then raise exception 'withdrawal reason is required'; end if;
  if p_entity_type = 'safety_assessment' then
    update public.safety_assessments
      set is_published = false, review_state = 'withdrawn'
      where id = p_entity_id;
  elsif p_entity_type = 'catalog_item' then
    update public.catalog_items set publication_state = 'withdrawn', updated_at = now()
      where id = p_entity_id;
  elsif p_entity_type = 'product_variant' then
    update public.product_variants set is_active = false where id = p_entity_id;
  elsif p_entity_type = 'business_branch' then
    update public.business_branches set is_active = false where id = p_entity_id;
  else
    raise exception 'unsupported withdrawal entity type';
  end if;
  insert into public.database_changes(entity_type,entity_id,operation,entity_version,payload)
  values (p_entity_type,p_entity_id,'withdraw',p_entity_version,
          jsonb_build_object('reason',p_reason,'withdrawn_at',now()))
  returning database_changes.change_id into v_change_id;
  insert into public.audit_logs(actor_id,action,entity_table,entity_id,after_data)
  values (auth.uid(),'withdrawal_tombstone','database_changes',p_entity_id,
          jsonb_build_object('change_id',v_change_id,'entity_type',p_entity_type,'reason',p_reason));
  return v_change_id;
end;
$$;
revoke all on function public.enqueue_catalog_withdrawal(text,uuid,integer,text) from public;
grant execute on function public.enqueue_catalog_withdrawal(text,uuid,integer,text) to authenticated;
