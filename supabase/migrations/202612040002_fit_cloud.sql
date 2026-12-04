begin;

create table public.fit_cloud_owners (
  user_id uuid primary key references auth.users(id) on delete cascade
);
create table public.fit_cloud_workspaces (
  owner_id uuid primary key references public.fit_cloud_owners(user_id) on delete cascade,
  revision bigint not null default 0 check (revision >= 0),
  updated_at timestamptz
);
create table public.fit_cloud_records (
  owner_id uuid not null references public.fit_cloud_workspaces(owner_id) on delete cascade,
  kind text not null check (kind in ('product','recipe','book-meta','meal','template','goal','position','history','weight','tracker-meta','workout','favorite','shopping-selected','shopping-checked','draft','preferences')),
  id text not null check (char_length(id) between 1 and 256),
  value jsonb not null,
  primary key (owner_id, kind, id),
  check (kind <> 'workout' or id = 'current'),
  check (kind <> 'weight' or (id ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' and jsonb_typeof(value) = 'object' and value ? 'date' and value->>'date' = id))
);
create table public.fit_cloud_receipts (
  owner_id uuid not null references public.fit_cloud_workspaces(owner_id) on delete cascade,
  mutation_id uuid not null,
  expected_revision bigint not null,
  changes_hash bytea not null,
  result jsonb not null,
  primary key (owner_id, mutation_id)
);

alter table public.fit_cloud_owners enable row level security;
alter table public.fit_cloud_workspaces enable row level security;
alter table public.fit_cloud_records enable row level security;
alter table public.fit_cloud_receipts enable row level security;
revoke all on public.fit_cloud_owners, public.fit_cloud_workspaces, public.fit_cloud_records, public.fit_cloud_receipts from public, anon, authenticated;

-- Keep the allowlist inaccessible through the public API, including listing it.
create schema fit_cloud_private;
revoke all on schema fit_cloud_private from public, anon, authenticated;
grant usage on schema fit_cloud_private to authenticated;
create function fit_cloud_private.is_owner() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.fit_cloud_owners where user_id = auth.uid()) $$;
revoke all on function fit_cloud_private.is_owner() from public, anon, authenticated;
grant execute on function fit_cloud_private.is_owner() to authenticated;
grant select on public.fit_cloud_workspaces to authenticated;
create policy fit_cloud_workspace_read on public.fit_cloud_workspaces for select to authenticated
using (owner_id = (select auth.uid()) and (select fit_cloud_private.is_owner()));

create function public.fit_cloud_get() returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare v_owner uuid := auth.uid(); v_result jsonb;
begin
  if v_owner is null or not exists (select 1 from public.fit_cloud_owners where user_id = v_owner) then
    raise exception 'Fit owner access required' using errcode = '42501';
  end if;
  select pg_catalog.jsonb_build_object('revision', w.revision, 'updated_at', w.updated_at,
    'records', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('kind', r.kind, 'id', r.id, 'value', r.value) order by r.kind, r.id)
      from public.fit_cloud_records r where r.owner_id = v_owner), '[]'::jsonb))
    into v_result from public.fit_cloud_workspaces w where w.owner_id = v_owner;
  return coalesce(v_result, '{"revision":0,"updated_at":null,"records":[]}'::jsonb);
end;
$$;

create function public.fit_cloud_apply(p_expected_revision bigint, p_mutation_id uuid, p_changes jsonb) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_owner uuid := auth.uid(); v_revision bigint; v_updated timestamptz;
  v_change jsonb; v_result jsonb; v_receipt public.fit_cloud_receipts%rowtype;
  v_changes_hash bytea;
begin
  if v_owner is null or not exists (select 1 from public.fit_cloud_owners where user_id = v_owner) then
    raise exception 'Fit owner access required' using errcode = '42501';
  end if;
  if p_expected_revision is null or p_expected_revision < 0 or p_mutation_id is null
    or p_changes is null or pg_catalog.jsonb_typeof(p_changes) <> 'array' then
    raise exception 'Invalid mutation envelope' using errcode = '22023';
  end if;
  if pg_catalog.jsonb_array_length(p_changes) > 100000 or pg_catalog.octet_length(p_changes::text) > 52428800 then
    raise exception 'Mutation exceeds 100000 records or 50 MiB' using errcode = '22023';
  end if;
  for v_change in select value from pg_catalog.jsonb_array_elements(p_changes) loop
    if pg_catalog.jsonb_typeof(v_change) <> 'object'
      or pg_catalog.jsonb_typeof(v_change->'kind') is distinct from 'string'
      or pg_catalog.jsonb_typeof(v_change->'id') is distinct from 'string'
      or pg_catalog.char_length(v_change->>'id') not between 1 and 256
      or (v_change->>'kind') not in ('product','recipe','book-meta','meal','template','goal','position','history','weight','tracker-meta','workout','favorite','shopping-selected','shopping-checked','draft','preferences')
      or exists (select 1 from pg_catalog.jsonb_object_keys(v_change) k where k not in ('kind','id','value','remove'))
      or (v_change ? 'remove' and v_change->'remove' <> 'true'::jsonb)
      or ((v_change ? 'value') = (v_change ? 'remove')) then
      raise exception 'Invalid record change' using errcode = '22023';
    end if;
    if v_change->>'kind' = 'workout' and v_change->>'id' <> 'current' then
      raise exception 'Active workout id must be current' using errcode = '22023';
    end if;
    if v_change->>'kind' = 'weight' then
      if v_change->>'id' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
        or (v_change->>'id')::date::text <> v_change->>'id'
        or (not (v_change ? 'remove') and (pg_catalog.jsonb_typeof(v_change->'value') is distinct from 'object'
          or v_change->'value'->>'date' is distinct from v_change->>'id')) then
        raise exception 'Weight requires a valid date id matching value.date' using errcode = '22023';
      end if;
    end if;
  end loop;
  if exists (select 1 from pg_catalog.jsonb_array_elements(p_changes) c group by c->>'kind', c->>'id' having pg_catalog.count(*) > 1) then
    raise exception 'Duplicate record keys in mutation' using errcode = '22023';
  end if;
  v_changes_hash := pg_catalog.sha256(pg_catalog.convert_to(p_changes::text, 'UTF8'));

  insert into public.fit_cloud_workspaces(owner_id) values (v_owner) on conflict do nothing;
  select revision, updated_at into v_revision, v_updated from public.fit_cloud_workspaces where owner_id = v_owner for update;
  select * into v_receipt from public.fit_cloud_receipts where owner_id = v_owner and mutation_id = p_mutation_id;
  if found then
    if v_receipt.expected_revision <> p_expected_revision or v_receipt.changes_hash <> v_changes_hash then
      raise exception 'Mutation id already used for different content' using errcode = '22023';
    end if;
    return v_receipt.result;
  end if;
  if v_revision <> p_expected_revision then
    return pg_catalog.jsonb_build_object('applied', false, 'revision', v_revision, 'updated_at', v_updated);
  end if;
  for v_change in select value from pg_catalog.jsonb_array_elements(p_changes) loop
    if v_change ? 'remove' then
      delete from public.fit_cloud_records where owner_id = v_owner and kind = v_change->>'kind' and id = v_change->>'id';
    else
      insert into public.fit_cloud_records(owner_id,kind,id,value) values (v_owner,v_change->>'kind',v_change->>'id',v_change->'value')
      on conflict (owner_id,kind,id) do update set value = excluded.value;
    end if;
  end loop;
  update public.fit_cloud_workspaces set revision = revision + 1, updated_at = pg_catalog.clock_timestamp()
    where owner_id = v_owner returning revision, updated_at into v_revision, v_updated;
  v_result := pg_catalog.jsonb_build_object('applied', true, 'revision', v_revision, 'updated_at', v_updated);
  insert into public.fit_cloud_receipts values (v_owner,p_mutation_id,p_expected_revision,v_changes_hash,v_result);
  return v_result;
end;
$$;
revoke all on function public.fit_cloud_get(), public.fit_cloud_apply(bigint,uuid,jsonb) from public, anon, authenticated;
grant execute on function public.fit_cloud_get(), public.fit_cloud_apply(bigint,uuid,jsonb) to authenticated;

-- Add only our revision signal; do not replace any existing publication members.
do $$ begin
  if exists (select 1 from pg_catalog.pg_publication where pubname = 'supabase_realtime' and not puballtables)
    and not exists (select 1 from pg_catalog.pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'fit_cloud_workspaces') then
    alter publication supabase_realtime add table public.fit_cloud_workspaces;
  end if;
end $$;
commit;
