-- Apply once in the SQL editor of the existing NOTES Supabase project.
-- Independent, immutable backup history. Does not modify notes_inbox or its policies.
begin;
create table if not exists public.notes_backups (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  device_id uuid not null,
  created_at timestamptz not null default now(),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  bytes integer not null check (bytes > 0 and bytes <= 50331648),
  summary jsonb not null,
  payload text not null
);
create index if not exists notes_backups_owner_time_idx on public.notes_backups(user_id,created_at desc,id desc);
alter table public.notes_backups enable row level security;
revoke all on public.notes_backups from public, anon, authenticated;
grant select on public.notes_backups to authenticated;
drop policy if exists notes_backups_owner_read on public.notes_backups;
create policy notes_backups_owner_read on public.notes_backups for select to authenticated using ((select auth.uid()) = user_id);

create or replace function public.notes_store_backup(p_id uuid, p_device uuid, p_payload text, p_sha text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  owner_id uuid := auth.uid();
  body jsonb;
  size_bytes integer;
  inserted public.notes_backups%rowtype;
  last_copy public.notes_backups%rowtype;
begin
  if owner_id is null or p_id is null or p_device is null then raise exception 'Authentication and identifiers required'; end if;
  if p_sha is null or p_sha !~ '^[0-9a-f]{64}$' then raise exception 'Invalid checksum'; end if;
  size_bytes := octet_length(p_payload);
  if size_bytes is null or size_bytes < 1 or size_bytes > 50331648 then raise exception 'Backup too large or empty'; end if;
  body := p_payload::jsonb;
  if jsonb_typeof(body) is distinct from 'object' or body->>'cloudOwner' is distinct from owner_id::text or
     body->>'schemaVersion' is distinct from '1' or
     jsonb_typeof(body->'notes') is distinct from 'array' or jsonb_typeof(body->'folders') is distinct from 'array' or
     jsonb_typeof(body->'tasks') is distinct from 'array' or jsonb_typeof(body->'trips') is distinct from 'array' or
     jsonb_typeof(body->'received') is distinct from 'array' or jsonb_typeof(body->'attachments') is distinct from 'array' then
    raise exception 'Invalid backup or owner';
  end if;
  -- Serialize concurrent uploads by the same account, not by device.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(owner_id::text,0));
  select * into inserted from public.notes_backups where id=p_id and user_id=owner_id;
  if found then
    if inserted.sha256 is distinct from p_sha then raise exception 'Conflicting backup identifier'; end if;
    return jsonb_build_object('id',inserted.id,'created_at',inserted.created_at,'sha256',inserted.sha256,'bytes',inserted.bytes);
  end if;
  select * into last_copy from public.notes_backups where user_id=owner_id and device_id=p_device order by created_at desc,id desc limit 1;
  if found and last_copy.sha256=p_sha and last_copy.payload=p_payload then
    return jsonb_build_object('id',last_copy.id,'created_at',last_copy.created_at,'sha256',last_copy.sha256,'bytes',last_copy.bytes);
  end if;
  insert into public.notes_backups(id,user_id,device_id,sha256,bytes,summary,payload)
  values(p_id,owner_id,p_device,p_sha,size_bytes,jsonb_build_object('notes',jsonb_array_length(body->'notes'),'tasks',jsonb_array_length(body->'tasks'),'trips',jsonb_array_length(body->'trips'),'attachments',jsonb_array_length(body->'attachments')),p_payload)
  returning * into inserted;
  -- Keep the newest three revisions plus the newest snapshot on six recent UTC days.
  delete from public.notes_backups where user_id=owner_id and id in (
    select ranked.id from (select id,row_number() over(order by created_at desc,id desc) as recent_rank,row_number() over(partition by (created_at at time zone 'UTC')::date order by created_at desc,id desc) as day_rank,dense_rank() over(order by (created_at at time zone 'UTC')::date desc) as day_num from public.notes_backups where user_id=owner_id) ranked
    where ranked.recent_rank>3 and not (ranked.day_rank=1 and ranked.day_num<=6)
  );
  return jsonb_build_object('id',inserted.id,'created_at',inserted.created_at,'sha256',inserted.sha256,'bytes',inserted.bytes);
end;
$$;
revoke all on function public.notes_store_backup(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.notes_store_backup(uuid,uuid,text,text) to authenticated;
commit;
