-- NOTES ChatGPT bridge. Run once in the existing Supabase SQL Editor.
-- No changes to notes_inbox or backups. All access goes through scoped RPCs.
begin;
create table if not exists public.notes_chat_links (
 owner uuid primary key references auth.users(id) on delete cascade,
 key_hash text unique not null, device uuid not null, synced_at timestamptz
);
create table if not exists public.notes_chat_mirror (
 owner uuid not null references public.notes_chat_links(owner) on delete cascade,
 id text not null, title text not null, body text not null, revision text not null,
 can_replace boolean not null, primary key(owner,id)
);
create table if not exists public.notes_chat_commands (
 id uuid primary key default gen_random_uuid(), owner uuid not null references public.notes_chat_links(owner) on delete cascade,
 request_id text not null, kind text not null check(kind in ('create','edit')),
 note_id text not null, args jsonb not null, state text not null default 'pending' check(state in ('pending','applied','conflict')),
 created_at timestamptz not null default now(), finished_at timestamptz,
 unique(owner,request_id)
);
create unique index if not exists notes_chat_one_pending on public.notes_chat_commands(owner,note_id) where state='pending';
alter table public.notes_chat_links enable row level security;
alter table public.notes_chat_mirror enable row level security;
alter table public.notes_chat_commands enable row level security;
revoke all on public.notes_chat_links,public.notes_chat_mirror,public.notes_chat_commands from public,anon,authenticated;

create or replace function public.notes_chat_connect(p_code text,p_device uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare u uuid:=auth.uid(); h text;
begin
 if u is null or p_device is null or p_code is null or p_code !~ '^[a-f0-9]{64}$' then raise exception 'Invalid pairing'; end if;
 h:=encode(sha256(convert_to(p_code,'UTF8')),'hex');
 -- Never silently move a link to a different device or key; disconnect first.
 insert into public.notes_chat_links(owner,key_hash,device) values(u,h,p_device)
 on conflict(owner) do nothing;
 if not exists(select 1 from public.notes_chat_links where owner=u and key_hash=h and device=p_device) then
  raise exception 'Disconnect existing link before pairing';
 end if;
 return jsonb_build_object('connected',true);
end $$;
create or replace function public.notes_chat_disconnect(p_device uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 delete from public.notes_chat_links where owner=auth.uid() and device=p_device;
 if not found then raise exception 'This device is not connected'; end if;
 return jsonb_build_object('disconnected',true);
end $$;
create or replace function public.notes_chat_sync(p_device uuid,p_notes jsonb,p_ack jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare u uuid:=auth.uid(); r jsonb;
begin
 if u is null then raise exception 'Authentication required'; end if;
 perform 1 from public.notes_chat_links where owner=u and device=p_device for update;
 if not found then raise exception 'This device is not connected'; end if;
 if jsonb_typeof(p_notes) is distinct from 'array' or jsonb_typeof(p_ack) is distinct from 'array'
 or jsonb_array_length(p_notes)>2000 or octet_length(p_notes::text)>4000000 or jsonb_array_length(p_ack)>200 then raise exception 'Invalid or oversized sync'; end if;
 for r in select value from jsonb_array_elements(p_notes) loop
  if coalesce(r->>'id','') !~ '^[A-Za-z0-9_.-]{1,200}$' or coalesce(r->>'revision','') !~ '^[a-f0-9]{64}$'
  or jsonb_typeof(r->'title') is distinct from 'string' or jsonb_typeof(r->'body') is distinct from 'string'
  or jsonb_typeof(r->'can_replace') is distinct from 'boolean' or length(r->>'title')>1000 or length(r->>'body')>200000
  then raise exception 'Invalid note snapshot'; end if;
 end loop;
 delete from public.notes_chat_mirror where owner=u;
 insert into public.notes_chat_mirror(owner,id,title,body,revision,can_replace)
 select u,x->>'id',x->>'title',x->>'body',x->>'revision',(x->>'can_replace')::boolean from jsonb_array_elements(p_notes)x;
 for r in select value from jsonb_array_elements(p_ack) loop
  if coalesce(r->>'state','') not in ('applied','conflict') or coalesce(r->>'id','') !~ '^[a-f0-9-]{36}$' then raise exception 'Invalid acknowledgement'; end if;
  update public.notes_chat_commands set state=r->>'state',finished_at=now(),args='{}'::jsonb
  where owner=u and id=(r->>'id')::uuid and state='pending';
 end loop;
 update public.notes_chat_links set synced_at=now() where owner=u;
 return jsonb_build_object('pending',coalesce((select jsonb_agg(to_jsonb(c)-'owner' order by c.created_at,c.id)
   from (select * from public.notes_chat_commands where owner=u and state='pending' order by created_at,id limit 100)c),'[]'::jsonb));
end $$;

create or replace function public.notes_chat_tool(p_key text,p_action text,p_args jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare u uuid; ts timestamptz; c public.notes_chat_commands%rowtype; n public.notes_chat_mirror%rowtype;
        target text; req text; mode text; payload jsonb;
begin
 if p_key is null or p_key !~ '^[a-f0-9]{64}$' then raise exception 'Invalid bridge key'; end if;
 select owner,synced_at into u,ts from public.notes_chat_links
 where key_hash=encode(sha256(convert_to(p_key,'UTF8')),'hex') for update;
 if u is null then return jsonb_build_object('connected',false,'message','Pair NOTES in Settings first'); end if;
 if p_action='status' then return jsonb_build_object('connected',true,'last_sync',ts,'pending',(select count(*) from public.notes_chat_commands where owner=u and state='pending')); end if;
 if p_action='search' then
  return jsonb_build_object('last_sync',ts,'notes',coalesce((select jsonb_agg(to_jsonb(x)) from
    (select id,title,revision,left(body,180) as preview from public.notes_chat_mirror where owner=u
     and (strpos(lower(title),lower(coalesce(p_args->>'query','')))>0 or strpos(lower(body),lower(coalesce(p_args->>'query','')))>0 or coalesce(p_args->>'query','')='')
     order by title,id limit 30)x),'[]'::jsonb));
 end if;
 if p_action='get' then
  select * into n from public.notes_chat_mirror where owner=u and id=p_args->>'id';
  if not found then raise exception 'Note not found in last sync'; end if;
  return to_jsonb(n)-'owner'||jsonb_build_object('last_sync',ts);
 end if;
 if p_action='operation' then
  select * into c from public.notes_chat_commands where owner=u and id::text=p_args->>'id';
  if not found then raise exception 'Operation not found'; end if;
  return to_jsonb(c)-'owner'-'args';
 end if;
 if p_action not in ('create','edit') then raise exception 'Unsupported action'; end if;
 req:=p_args->>'request_id';
 if coalesce(req,'') !~ '^[A-Za-z0-9_.-]{8,100}$' then raise exception 'request_id required'; end if;
 select * into c from public.notes_chat_commands where owner=u and request_id=req;
 if found then return to_jsonb(c)-'owner'-'args'; end if;
 if (select count(*) from public.notes_chat_commands where owner=u and state='pending')>=100 then raise exception 'Pending queue full'; end if;
 if p_action='create' then
  if jsonb_typeof(p_args->'title') is distinct from 'string' or length(btrim(p_args->>'title')) not between 1 and 1000
   or jsonb_typeof(p_args->'body') is distinct from 'string' or length(p_args->>'body')>200000 then raise exception 'Invalid note'; end if;
  target:=gen_random_uuid()::text;
  payload:=jsonb_build_object('title',p_args->>'title','body',p_args->>'body');
 else
  target:=p_args->>'id'; mode:=p_args->>'mode';
  select * into n from public.notes_chat_mirror where owner=u and id=target;
  if not found or p_args->>'revision' is distinct from n.revision then raise exception 'Note changed; read it again'; end if;
  if mode is null or mode not in ('rename','append','replace_body') or jsonb_typeof(p_args->'value') is distinct from 'string'
  or length(p_args->>'value')>200000 or (mode='rename' and length(btrim(p_args->>'value')) not between 1 and 1000)
  or (mode='replace_body' and not n.can_replace) or (mode='append' and length(n.body)+length(p_args->>'value')+1>200000)
  then raise exception 'Invalid edit or note contains formatting/attachments'; end if;
  payload:=jsonb_build_object('revision',n.revision,'mode',mode,'value',p_args->>'value');
 end if;
 insert into public.notes_chat_commands(owner,request_id,kind,note_id,args)
 values(u,req,p_action,target,payload) returning * into c;
 return to_jsonb(c)-'owner'-'args';
end $$;
revoke all on function public.notes_chat_connect(text,uuid),public.notes_chat_disconnect(uuid),public.notes_chat_sync(uuid,jsonb,jsonb),public.notes_chat_tool(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.notes_chat_connect(text,uuid),public.notes_chat_disconnect(uuid),public.notes_chat_sync(uuid,jsonb,jsonb) to authenticated;
grant execute on function public.notes_chat_tool(text,text,jsonb) to anon,authenticated;
commit;
