-- NOTES 3.0.6: resumable bounded transfers. Apply after notes-backups-v1.sql.
begin;
create table if not exists public.notes_backup_transfers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  device_id uuid not null,
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  bytes integer not null check (bytes between 1 and 50331648),
  part_count integer not null check (part_count between 1 and 512),
  received_bytes integer not null default 0 check (received_bytes between 0 and bytes),
  updated_at timestamptz not null default now(),
  unique(user_id,device_id)
);
create table if not exists public.notes_backup_parts (
  transfer_id uuid not null references public.notes_backup_transfers(id) on delete cascade,
  part_index integer not null check (part_index between 0 and 511),
  body text not null check (octet_length(body) between 1 and 524288),
  primary key(transfer_id,part_index)
);
alter table public.notes_backup_transfers enable row level security;
alter table public.notes_backup_parts enable row level security;
revoke all on public.notes_backup_transfers, public.notes_backup_parts from public,anon,authenticated;

create or replace function public.notes_begin_backup_transfer(p_device uuid,p_sha text,p_bytes integer,p_count integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  u uuid := auth.uid();
  t public.notes_backup_transfers%rowtype;
  b public.notes_backups%rowtype;
  received jsonb;
begin
  if u is null or p_device is null or p_sha is null or p_sha !~ '^[0-9a-f]{64}$' or
     p_bytes is null or p_bytes not between 1 and 50331648 or p_count is null or p_count not between 1 and 512 then
    raise exception 'Invalid transfer';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(u::text || ':transfer',0));
  delete from public.notes_backup_transfers where user_id=u and updated_at<now()-interval '2 days';
  select * into b from public.notes_backups where user_id=u and device_id=p_device order by created_at desc,id desc limit 1;
  if found and b.sha256=p_sha and b.bytes=p_bytes then
    return jsonb_build_object('complete',true,'id',b.id,'created_at',b.created_at,'sha256',b.sha256,'bytes',b.bytes);
  end if;
  select * into t from public.notes_backup_transfers where user_id=u and device_id=p_device for update;
  if found and (t.sha256<>p_sha or t.bytes<>p_bytes or t.part_count<>p_count) then
    delete from public.notes_backup_transfers where id=t.id;
    t.id:=null;
  end if;
  if t.id is null then
    if (select count(*) from public.notes_backup_transfers where user_id=u)>=4 then
      raise exception 'Too many active backup transfers';
    end if;
    insert into public.notes_backup_transfers(user_id,device_id,sha256,bytes,part_count)
    values(u,p_device,p_sha,p_bytes,p_count) returning * into t;
  else
    update public.notes_backup_transfers set updated_at=now() where id=t.id;
  end if;
  select coalesce(jsonb_agg(part_index order by part_index),'[]'::jsonb) into received from public.notes_backup_parts where transfer_id=t.id;
  return jsonb_build_object('complete',false,'id',t.id,'received',received);
end;
$$;

create or replace function public.notes_put_backup_part(p_id uuid,p_index integer,p_part text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  u uuid := auth.uid();
  t public.notes_backup_transfers%rowtype;
  existing text;
  n integer;
begin
  if u is null then raise exception 'Authentication required'; end if;
  select * into t from public.notes_backup_transfers where id=p_id and user_id=u for update;
  if not found or p_index is null or p_index<0 or p_index>=t.part_count then raise exception 'Invalid transfer or part'; end if;
  n:=octet_length(p_part);
  if n is null or n not between 1 and 524288 then raise exception 'Invalid part size'; end if;
  select body into existing from public.notes_backup_parts where transfer_id=p_id and part_index=p_index;
  if found then
    if existing is distinct from p_part then raise exception 'Conflicting part'; end if;
    return jsonb_build_object('index',p_index,'accepted',true);
  end if;
  if t.received_bytes+n>t.bytes then raise exception 'Transfer exceeds expected size'; end if;
  insert into public.notes_backup_parts(transfer_id,part_index,body) values(p_id,p_index,p_part);
  update public.notes_backup_transfers set received_bytes=received_bytes+n,updated_at=now() where id=p_id;
  return jsonb_build_object('index',p_index,'accepted',true);
end;
$$;

create or replace function public.notes_finish_backup_transfer(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  u uuid := auth.uid();
  t public.notes_backup_transfers%rowtype;
  b public.notes_backups%rowtype;
  combined text;
  n integer;
  result jsonb;
begin
  if u is null then raise exception 'Authentication required'; end if;
  select * into t from public.notes_backup_transfers where id=p_id and user_id=u for update;
  if not found then
    select * into b from public.notes_backups where id=p_id and user_id=u;
    if found then return jsonb_build_object('id',b.id,'created_at',b.created_at,'sha256',b.sha256,'bytes',b.bytes); end if;
    raise exception 'Transfer not found';
  end if;
  select count(*),string_agg(body,'' order by part_index) into n,combined from public.notes_backup_parts where transfer_id=p_id;
  if n<>t.part_count or octet_length(combined) is distinct from t.bytes or
     encode(sha256(convert_to(combined,'UTF8')),'hex') is distinct from t.sha256 then
    delete from public.notes_backup_transfers where id=p_id;
    return jsonb_build_object('reset',true,'error','Incomplete or invalid backup');
  end if;
  result:=public.notes_store_backup(t.id,t.device_id,combined,t.sha256);
  delete from public.notes_backup_transfers where id=p_id;
  return result;
end;
$$;

create or replace function public.notes_read_backup_part(p_id uuid,p_offset integer,p_chars integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  u uuid := auth.uid();
  piece text;
  checksum text;
  total integer;
begin
  if u is null or p_offset is null or p_offset not between 0 and 50331648 or p_chars is null or p_chars not between 1 and 131072 then raise exception 'Invalid read'; end if;
  select substring(payload from p_offset+1 for p_chars),sha256,bytes into piece,checksum,total
  from public.notes_backups where id=p_id and user_id=u;
  if not found then raise exception 'Backup not found'; end if;
  return jsonb_build_object('part',piece,'next',p_offset+char_length(piece),'done',char_length(piece)<p_chars,'sha256',checksum,'bytes',total);
end;
$$;
revoke all on function public.notes_begin_backup_transfer(uuid,text,integer,integer) from public,anon,authenticated;
revoke all on function public.notes_put_backup_part(uuid,integer,text) from public,anon,authenticated;
revoke all on function public.notes_finish_backup_transfer(uuid) from public,anon,authenticated;
revoke all on function public.notes_read_backup_part(uuid,integer,integer) from public,anon,authenticated;
grant execute on function public.notes_begin_backup_transfer(uuid,text,integer,integer) to authenticated;
grant execute on function public.notes_put_backup_part(uuid,integer,text) to authenticated;
grant execute on function public.notes_finish_backup_transfer(uuid) to authenticated;
grant execute on function public.notes_read_backup_part(uuid,integer,integer) to authenticated;
commit;
