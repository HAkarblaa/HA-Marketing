-- ===================================================================
-- HA Marketing: المراسلة والاتصال (مثل الواتساب/التلكرام)
-- محادثات خاصة، مجموعات، قنوات، دعم، مكالمات صوت/فيديو، سجل مكالمات.
-- ينعاد بأمان (idempotent). كل الكتابة تمر عبر دوال تفحص الصلاحيات.
-- ===================================================================
begin;

-- ---------- الجداول ----------
create table if not exists public.ha_chat_conversations (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('direct','group','channel','support')),
  title text check (char_length(title) <= 80),
  about text check (char_length(about) <= 500),
  avatar_url text check (char_length(avatar_url) <= 500),
  handle text unique check (handle ~ '^[a-z][a-z0-9_]{3,31}$'),
  is_public boolean not null default false,
  direct_key text unique,
  created_by uuid,
  created_at timestamptz not null default now(),
  last_message_at timestamptz not null default now(),
  last_message_id bigint
);
create table if not exists public.ha_chat_members (
  conversation_id uuid not null references public.ha_chat_conversations(id) on delete cascade,
  user_id uuid not null,
  role text not null default 'member' check (role in ('owner','admin','member')),
  joined_at timestamptz not null default now(),
  last_read_message_id bigint not null default 0,
  muted_until timestamptz,
  archived boolean not null default false,
  pinned boolean not null default false,
  primary key (conversation_id, user_id)
);
create index if not exists ha_chat_members_user on public.ha_chat_members(user_id);
create table if not exists public.ha_chat_messages (
  id bigserial primary key,
  conversation_id uuid not null references public.ha_chat_conversations(id) on delete cascade,
  sender_id uuid,
  kind text not null check (kind in ('text','image','voice','video','file','location','order','contact','call','system')),
  body text check (char_length(body) <= 4000),
  meta jsonb not null default '{}'::jsonb,
  reply_to bigint,
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  deleted_at timestamptz
);
create index if not exists ha_chat_messages_conv on public.ha_chat_messages(conversation_id, id desc);
create index if not exists ha_chat_messages_sender on public.ha_chat_messages(sender_id, created_at desc);
create table if not exists public.ha_chat_blocks (
  blocker uuid not null, blocked uuid not null, created_at timestamptz not null default now(),
  primary key (blocker, blocked)
);
create table if not exists public.ha_chat_calls (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.ha_chat_conversations(id) on delete cascade,
  started_by uuid not null,
  media text not null check (media in ('voice','video')),
  status text not null default 'ringing' check (status in ('ringing','active','ended','missed','declined','cancelled')),
  created_at timestamptz not null default now(),
  answered_at timestamptz,
  ended_at timestamptz
);
create index if not exists ha_chat_calls_conv on public.ha_chat_calls(conversation_id, created_at desc);
create table if not exists public.ha_chat_call_participants (
  call_id uuid not null references public.ha_chat_calls(id) on delete cascade,
  user_id uuid not null,
  state text not null default 'ringing' check (state in ('ringing','joined','left','declined','missed')),
  joined_at timestamptz,
  left_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (call_id, user_id)
);
create index if not exists ha_chat_call_participants_user on public.ha_chat_call_participants(user_id, updated_at desc);
create table if not exists public.ha_chat_call_signals (
  id bigserial primary key,
  call_id uuid not null references public.ha_chat_calls(id) on delete cascade,
  from_user uuid not null,
  to_user uuid not null,
  kind text not null check (kind in ('offer','answer','ice','bye')),
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists ha_chat_call_signals_to on public.ha_chat_call_signals(to_user, id);

-- ---------- دوال مساعدة ----------
create or replace function public.ha_chat_me() returns uuid
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare uid uuid := auth.uid();
begin
  if uid is null or coalesce(auth.jwt()->>'is_anonymous','false') = 'true'
     or not exists (select 1 from public.profiles p where p.id = uid) then
    raise exception 'سجّل دخول بحسابك حتى تستعمل الرسائل' using errcode = '42501';
  end if;
  return uid;
end $$;

create or replace function public.ha_chat_is_member(conv uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.ha_chat_members m where m.conversation_id = conv and m.user_id = auth.uid());
$$;

create or replace function public.ha_chat_role(conv uuid) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select m.role from public.ha_chat_members m where m.conversation_id = conv and m.user_id = auth.uid();
$$;

create or replace function public.ha_chat_try_uuid(t text) returns uuid
language plpgsql immutable as $$
begin return t::uuid; exception when others then return null; end $$;

create or replace function public.ha_chat_norm_phone(t text) returns text
language sql immutable as $$
  select case when d = '' then null
              when d like '964%' then d
              when d like '0%' then '964' || substr(d, 2)
              when d like '7%' and length(d) = 10 then '964' || d
              else d end
  from (select regexp_replace(coalesce(t,''), '\D', '', 'g') d) x;
$$;

create or replace function public.ha_chat_profile(uid uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('id', p.id, 'name', coalesce(nullif(p.full_name,''), p.username, 'مستخدم'),
    'username', p.username, 'avatar', p.avatar_url, 'type', p.account_type, 'role', p.employee_role,
    'admin', exists (select 1 from public.app_admins a where a.user_id = p.id and a.is_active))
  from public.profiles p where p.id = uid;
$$;

create or replace function public.ha_chat_blocked_between(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.ha_chat_blocks k where (k.blocker = a and k.blocked = b) or (k.blocker = b and k.blocked = a));
$$;

-- ---------- الصلاحيات (RLS) ----------
alter table public.ha_chat_conversations enable row level security;
alter table public.ha_chat_members enable row level security;
alter table public.ha_chat_messages enable row level security;
alter table public.ha_chat_blocks enable row level security;
alter table public.ha_chat_calls enable row level security;
alter table public.ha_chat_call_participants enable row level security;
alter table public.ha_chat_call_signals enable row level security;

drop policy if exists ha_chat_conv_read on public.ha_chat_conversations;
create policy ha_chat_conv_read on public.ha_chat_conversations for select to authenticated
  using (public.ha_chat_is_member(id) or (is_public and kind in ('group','channel')));
drop policy if exists ha_chat_members_read on public.ha_chat_members;
create policy ha_chat_members_read on public.ha_chat_members for select to authenticated
  using (user_id = auth.uid() or (public.ha_chat_is_member(conversation_id) and (
    (select c.kind from public.ha_chat_conversations c where c.id = conversation_id) <> 'channel'
    or public.ha_chat_role(conversation_id) in ('owner','admin'))));
drop policy if exists ha_chat_messages_read on public.ha_chat_messages;
create policy ha_chat_messages_read on public.ha_chat_messages for select to authenticated
  using (public.ha_chat_is_member(conversation_id));
drop policy if exists ha_chat_blocks_read on public.ha_chat_blocks;
create policy ha_chat_blocks_read on public.ha_chat_blocks for select to authenticated using (blocker = auth.uid());
drop policy if exists ha_chat_calls_read on public.ha_chat_calls;
create policy ha_chat_calls_read on public.ha_chat_calls for select to authenticated
  using (public.ha_chat_is_member(conversation_id));
drop policy if exists ha_chat_call_participants_read on public.ha_chat_call_participants;
create policy ha_chat_call_participants_read on public.ha_chat_call_participants for select to authenticated
  using (user_id = auth.uid() or exists (select 1 from public.ha_chat_calls c where c.id = call_id and public.ha_chat_is_member(c.conversation_id)));
drop policy if exists ha_chat_call_signals_read on public.ha_chat_call_signals;
create policy ha_chat_call_signals_read on public.ha_chat_call_signals for select to authenticated
  using (to_user = auth.uid() or from_user = auth.uid());

revoke all on public.ha_chat_conversations, public.ha_chat_members, public.ha_chat_messages, public.ha_chat_blocks,
  public.ha_chat_calls, public.ha_chat_call_participants, public.ha_chat_call_signals from anon, authenticated;
grant select on public.ha_chat_conversations, public.ha_chat_members, public.ha_chat_messages, public.ha_chat_blocks,
  public.ha_chat_calls, public.ha_chat_call_participants, public.ha_chat_call_signals to authenticated;

-- ---------- البحث ----------
create or replace function public.ha_chat_search_people(q text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare me uuid := public.ha_chat_me(); t text := btrim(coalesce(q,'')); ph text; res jsonb;
begin
  if char_length(t) < 2 then return '[]'::jsonb; end if;
  ph := public.ha_chat_norm_phone(t);
  if t ~ '^[+0-9 ()-]{8,}$' and ph ~ '^9647[0-9]{9}$' then
    -- رقم الموبايل: تطابق كامل بس، حتى محد يكدر يدوّر على أرقام الناس
    select coalesce(jsonb_agg(public.ha_chat_profile(p.id)), '[]') into res
    from public.profiles p
    where public.ha_chat_norm_phone(p.phone) = ph and p.id <> me
      and not exists (select 1 from public.ha_chat_blocks k where k.blocker = p.id and k.blocked = me);
  else
    t := regexp_replace(lower(ltrim(t,'@')), '([%_\\])', '\\\1', 'g');
    select coalesce(jsonb_agg(public.ha_chat_profile(x.id)), '[]') into res from (
      select p.id from public.profiles p
      where p.id <> me
        and (lower(p.username) like t || '%' or lower(p.full_name) like '%' || t || '%')
        and not exists (select 1 from public.ha_chat_blocks k where k.blocker = p.id and k.blocked = me)
      order by (lower(p.username) = t) desc, (lower(p.username) like t || '%') desc, p.full_name
      limit 20) x;
  end if;
  return res;
end $$;

create or replace function public.ha_chat_search_public(q text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare t text := lower(btrim(ltrim(coalesce(q,''),'@')));
begin
  perform public.ha_chat_me();
  if char_length(t) < 2 then return '[]'::jsonb; end if;
  t := regexp_replace(t, '([%_\\])', '\\\1', 'g');
  return (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'kind', c.kind, 'title', c.title, 'about', c.about,
      'avatar', c.avatar_url, 'handle', c.handle, 'members', (select count(*) from public.ha_chat_members m where m.conversation_id = c.id),
      'joined', public.ha_chat_is_member(c.id))), '[]')
    from (select * from public.ha_chat_conversations c where c.is_public and c.kind in ('group','channel')
          and (c.handle like t || '%' or lower(c.title) like '%' || t || '%') order by c.last_message_at desc limit 20) c);
end $$;

-- ---------- فتح وإنشاء المحادثات ----------
create or replace function public.ha_chat_open_direct(other uuid) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.ha_chat_me(); k text; cid uuid;
begin
  if other is null or other = me or not exists (select 1 from public.profiles p where p.id = other) then
    raise exception 'المستخدم مو موجود';
  end if;
  if public.ha_chat_blocked_between(me, other) then raise exception 'ما تكدر تراسل هذا المستخدم'; end if;
  k := least(me::text, other::text) || ':' || greatest(me::text, other::text);
  select id into cid from public.ha_chat_conversations where direct_key = k;
  if cid is null then
    insert into public.ha_chat_conversations(kind, direct_key, created_by) values ('direct', k, me)
      on conflict (direct_key) do nothing returning id into cid;
    if cid is null then select id into cid from public.ha_chat_conversations where direct_key = k; end if;
  end if;
  insert into public.ha_chat_members(conversation_id, user_id, role) values (cid, me, 'member'), (cid, other, 'member')
    on conflict do nothing;
  update public.ha_chat_members set archived = false where conversation_id = cid and user_id = me;
  return cid;
end $$;

create or replace function public.ha_chat_open_support() returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.ha_chat_me(); cid uuid;
begin
  select id into cid from public.ha_chat_conversations where kind = 'support' and created_by = me;
  if cid is null then
    insert into public.ha_chat_conversations(kind, title, created_by) values ('support', 'دعم HA Marketing', me) returning id into cid;
    insert into public.ha_chat_members(conversation_id, user_id, role) values (cid, me, 'member');
  end if;
  -- كل مشرف فعّال يكون بمحادثة الدعم
  insert into public.ha_chat_members(conversation_id, user_id, role)
    select cid, a.user_id, 'admin' from public.app_admins a where a.is_active and a.user_id <> me
    on conflict do nothing;
  return cid;
end $$;

create or replace function public.ha_chat_create(p_kind text, p_title text, p_about text default null,
  p_members uuid[] default '{}', p_public boolean default false, p_handle text default null) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.ha_chat_me(); cid uuid; h text := nullif(lower(btrim(coalesce(p_handle,''))),'');
begin
  if p_kind not in ('group','channel') then raise exception 'نوع غير صحيح'; end if;
  if char_length(btrim(coalesce(p_title,''))) < 2 then raise exception 'اكتب اسم المجموعة'; end if;
  if coalesce(array_length(p_members,1),0) > 500 then raise exception 'عدد الأعضاء كثير'; end if;
  if p_public and h is null then raise exception 'المجموعة العامة تحتاج معرّف (يوزر)'; end if;
  insert into public.ha_chat_conversations(kind, title, about, is_public, handle, created_by)
    values (p_kind, btrim(p_title), nullif(btrim(coalesce(p_about,'')),''), coalesce(p_public,false), h, me) returning id into cid;
  insert into public.ha_chat_members(conversation_id, user_id, role) values (cid, me, 'owner');
  insert into public.ha_chat_members(conversation_id, user_id, role)
    select cid, u, 'member' from unnest(coalesce(p_members,'{}')) u
    where u <> me and exists (select 1 from public.profiles p where p.id = u) and not public.ha_chat_blocked_between(me, u)
    on conflict do nothing;
  insert into public.ha_chat_messages(conversation_id, sender_id, kind, body)
    values (cid, me, 'system', case p_kind when 'channel' then 'انصنعت القناة' else 'انصنعت المجموعة' end);
  return cid;
exception when unique_violation then raise exception 'هذا المعرّف مأخوذ، اختار غيره';
end $$;

create or replace function public.ha_chat_update_info(conv uuid, p_title text, p_about text, p_avatar text, p_public boolean, p_handle text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.ha_chat_me(); h text := nullif(lower(btrim(coalesce(p_handle,''))),'');
begin
  if public.ha_chat_role(conv) not in ('owner','admin') then raise exception 'بس المشرفين يكدرون يعدّلون'; end if;
  if (select kind from public.ha_chat_conversations where id = conv) not in ('group','channel') then raise exception 'ما ينعدّل'; end if;
  if p_public and h is null then raise exception 'المجموعة العامة تحتاج معرّف (يوزر)'; end if;
  update public.ha_chat_conversations set title = coalesce(nullif(btrim(p_title),''), title), about = nullif(btrim(coalesce(p_about,'')),''),
    avatar_url = nullif(btrim(coalesce(p_avatar,'')),''), is_public = coalesce(p_public, is_public), handle = h where id = conv;
exception when unique_violation then raise exception 'هذا المعرّف مأخوذ، اختار غيره';
end $$;

create or replace function public.ha_chat_add_members(conv uuid, p_members uuid[]) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.ha_chat_me(); n int;
begin
  if public.ha_chat_role(conv) not in ('owner','admin') then raise exception 'بس المشرفين يضيفون أعضاء'; end if;
  if (select kind from public.ha_chat_conversations where id = conv) not in ('group','channel') then raise exception 'ما ينضاف أعضاء هنا'; end if;
  insert into public.ha_chat_members(conversation_id, user_id, role)
    select conv, u, 'member' from unnest(coalesce(p_members,'{}')) u
    where exists (select 1 from public.profiles p where p.id = u) and not public.ha_chat_blocked_between(me, u)
    on conflict do nothing;
  get diagnostics n = row_count;
  if n > 0 then insert into public.ha_chat_messages(conversation_id, sender_id, kind, body) values (conv, me, 'system', 'انضاف ' || n || ' عضو'); end if;
  return n;
end $$;

create or replace function public.ha_chat_join(conv uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.ha_chat_me();
begin
  if not exists (select 1 from public.ha_chat_conversations c where c.id = conv and c.is_public and c.kind in ('group','channel')) then
    raise exception 'المجموعة مو عامة';
  end if;
  insert into public.ha_chat_members(conversation_id, user_id, role) values (conv, me, 'member') on conflict do nothing;
end $$;

create or replace function public.ha_chat_leave(conv uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.ha_chat_me(); r text := public.ha_chat_role(conv); k text;
begin
  select kind into k from public.ha_chat_conversations where id = conv;
  if k not in ('group','channel') then raise exception 'ما تكدر تطلع من هاي المحادثة، تكدر تأرشفها'; end if;
  delete from public.ha_chat_members where conversation_id = conv and user_id = me;
  if r = 'owner' then
    update public.ha_chat_members set role = 'owner' where conversation_id = conv and user_id = (
      select user_id from public.ha_chat_members where conversation_id = conv order by (role = 'admin') desc, joined_at limit 1);
  end if;
  if not exists (select 1 from public.ha_chat_members where conversation_id = conv) then
    delete from public.ha_chat_conversations where id = conv;
  end if;
end $$;

create or replace function public.ha_chat_remove_member(conv uuid, target uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.ha_chat_me(); tr text;
begin
  select role into tr from public.ha_chat_members where conversation_id = conv and user_id = target;
  if public.ha_chat_role(conv) not in ('owner','admin') or tr = 'owner' or (tr = 'admin' and public.ha_chat_role(conv) <> 'owner') then
    raise exception 'ما عندك صلاحية';
  end if;
  delete from public.ha_chat_members where conversation_id = conv and user_id = target;
end $$;

create or replace function public.ha_chat_set_admin(conv uuid, target uuid, make_admin boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.ha_chat_me();
  if public.ha_chat_role(conv) <> 'owner' then raise exception 'بس صاحب المجموعة'; end if;
  update public.ha_chat_members set role = case when make_admin then 'admin' else 'member' end
    where conversation_id = conv and user_id = target and role <> 'owner';
end $$;

create or replace function public.ha_chat_set_prefs(conv uuid, p_muted_until timestamptz, p_archived boolean, p_pinned boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.ha_chat_me();
begin
  update public.ha_chat_members set muted_until = p_muted_until, archived = coalesce(p_archived, archived), pinned = coalesce(p_pinned, pinned)
    where conversation_id = conv and user_id = me;
end $$;

create or replace function public.ha_chat_block(target uuid, do_block boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.ha_chat_me();
begin
  if do_block then insert into public.ha_chat_blocks(blocker, blocked) values (me, target) on conflict do nothing;
  else delete from public.ha_chat_blocks where blocker = me and blocked = target; end if;
end $$;

-- ---------- الرسائل ----------
create or replace function public.ha_chat_send(conv uuid, p_kind text, p_body text default null, p_meta jsonb default '{}', p_reply_to bigint default null)
returns public.ha_chat_messages
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.ha_chat_me(); c record; r text; other uuid; msg public.ha_chat_messages;
begin
  select * into c from public.ha_chat_conversations where id = conv;
  r := public.ha_chat_role(conv);
  if c.id is null or r is null then raise exception 'مو عضو بهاي المحادثة' using errcode = '42501'; end if;
  if p_kind not in ('text','image','voice','video','file','location','order','contact') then raise exception 'نوع رسالة غير صحيح'; end if;
  if c.kind = 'channel' and r not in ('owner','admin') then raise exception 'بس مشرفين القناة ينشرون'; end if;
  if c.kind = 'direct' then
    select user_id into other from public.ha_chat_members where conversation_id = conv and user_id <> me limit 1;
    if public.ha_chat_blocked_between(me, other) then raise exception 'ما تكدر تراسل هذا المستخدم'; end if;
  end if;
  if p_kind = 'text' and char_length(btrim(coalesce(p_body,''))) = 0 then raise exception 'الرسالة فارغة'; end if;
  if pg_column_size(coalesce(p_meta,'{}'::jsonb)) > 4096 then raise exception 'بيانات الرسالة كبيرة'; end if;
  if p_kind in ('image','voice','video','file') and not (coalesce(p_meta->>'path','') like conv::text || '/' || me::text || '/%') then
    raise exception 'ملف غير صحيح';
  end if;
  if (select count(*) from public.ha_chat_messages m where m.sender_id = me and m.created_at > now() - interval '10 seconds') >= 20 then
    raise exception 'دزيت رسائل هواية بسرعة، انتظر شوية';
  end if;
  if p_reply_to is not null and not exists (select 1 from public.ha_chat_messages m where m.id = p_reply_to and m.conversation_id = conv) then
    p_reply_to := null;
  end if;
  insert into public.ha_chat_messages(conversation_id, sender_id, kind, body, meta, reply_to)
    values (conv, me, p_kind, nullif(btrim(coalesce(p_body,'')),''), coalesce(p_meta,'{}'::jsonb), p_reply_to) returning * into msg;
  update public.ha_chat_conversations set last_message_at = msg.created_at, last_message_id = msg.id where id = conv;
  update public.ha_chat_members set last_read_message_id = msg.id, archived = false where conversation_id = conv and user_id = me;
  update public.ha_chat_members set archived = false where conversation_id = conv and archived;
  return msg;
end $$;

create or replace function public.ha_chat_edit(p_id bigint, p_body text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.ha_chat_me();
begin
  if char_length(btrim(coalesce(p_body,''))) = 0 then raise exception 'الرسالة فارغة'; end if;
  update public.ha_chat_messages set body = btrim(p_body), edited_at = now()
    where id = p_id and sender_id = me and kind = 'text' and deleted_at is null and created_at > now() - interval '48 hours';
  if not found then raise exception 'ما تنعدّل هاي الرسالة'; end if;
end $$;

create or replace function public.ha_chat_delete(p_id bigint) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.ha_chat_me(); m record;
begin
  select * into m from public.ha_chat_messages where id = p_id;
  if m.id is null or m.deleted_at is not null then return; end if;
  if m.sender_id <> me and coalesce(public.ha_chat_role(m.conversation_id),'') not in ('owner','admin') then
    raise exception 'ما تكدر تحذف هاي الرسالة';
  end if;
  if m.sender_id = me or (select kind from public.ha_chat_conversations where id = m.conversation_id) in ('group','channel') then
    update public.ha_chat_messages set body = null, meta = '{}'::jsonb, deleted_at = now() where id = p_id;
    if m.meta ? 'path' then delete from storage.objects where bucket_id = 'ha-chat' and name = m.meta->>'path'; end if;
  end if;
end $$;

create or replace function public.ha_chat_mark_read(conv uuid, upto bigint) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.ha_chat_me();
begin
  update public.ha_chat_members set last_read_message_id = greatest(last_read_message_id, coalesce(upto,0))
    where conversation_id = conv and user_id = me and last_read_message_id < coalesce(upto,0);
end $$;

-- قائمة المحادثات مع آخر رسالة وعدد غير المقروءة
create or replace function public.ha_chat_list() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare me uuid := public.ha_chat_me();
begin
  return (select coalesce(jsonb_agg(row order by (row->>'pinned')::boolean desc, row->>'last_at' desc), '[]') from (
    select jsonb_build_object(
      'id', c.id, 'kind', c.kind, 'handle', c.handle, 'is_public', c.is_public, 'about', c.about,
      'title', case when c.kind = 'direct' then coalesce(o.p->>'name','مستخدم')
                    when c.kind = 'support' and c.created_by <> me then 'دعم: ' || coalesce(public.ha_chat_profile(c.created_by)->>'name','')
                    else c.title end,
      'avatar', case when c.kind = 'direct' then o.p->>'avatar' else c.avatar_url end,
      'peer', o.p, 'role', m.role, 'muted', m.muted_until is not null and m.muted_until > now(),
      'archived', m.archived, 'pinned', m.pinned, 'last_at', c.last_message_at,
      'peer_read', o.last_read,
      'last', (select jsonb_build_object('id', x.id, 'kind', x.kind, 'body', left(x.body, 120), 'sender', x.sender_id,
                 'deleted', x.deleted_at is not null, 'meta', x.meta - 'path', 'at', x.created_at,
                 'sender_name', case when x.sender_id = me then null else public.ha_chat_profile(x.sender_id)->>'name' end)
               from public.ha_chat_messages x where x.id = c.last_message_id),
      'unread', (select count(*) from public.ha_chat_messages x where x.conversation_id = c.id and x.id > m.last_read_message_id
                 and x.sender_id is distinct from me and x.kind <> 'system'),
      'members', case when c.kind in ('group','channel') then (select count(*) from public.ha_chat_members z where z.conversation_id = c.id) end
    ) row
    from public.ha_chat_members m
    join public.ha_chat_conversations c on c.id = m.conversation_id
    left join lateral (select public.ha_chat_profile(z.user_id) p, z.last_read_message_id last_read
                       from public.ha_chat_members z where z.conversation_id = c.id and z.user_id <> me and c.kind = 'direct' limit 1) o on true
    where m.user_id = me
      and (c.kind <> 'direct' or c.last_message_id is not null or c.created_by = me)
  ) t);
end $$;

create or replace function public.ha_chat_unread_total() returns int
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(sum((select count(*) from public.ha_chat_messages x where x.conversation_id = m.conversation_id
      and x.id > m.last_read_message_id and x.sender_id is distinct from auth.uid() and x.kind <> 'system')), 0)::int
  from public.ha_chat_members m where m.user_id = auth.uid() and (m.muted_until is null or m.muted_until < now());
$$;

-- أعضاء المحادثة مع أسمائهم (للمجموعات وعلامات القراءة)
create or replace function public.ha_chat_members_info(conv uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare me uuid := public.ha_chat_me(); k text;
begin
  if not public.ha_chat_is_member(conv) then raise exception 'مو عضو' using errcode = '42501'; end if;
  select kind into k from public.ha_chat_conversations where id = conv;
  if k = 'channel' and public.ha_chat_role(conv) not in ('owner','admin') then
    return (select coalesce(jsonb_agg(public.ha_chat_profile(m.user_id) || jsonb_build_object('member_role', m.role)), '[]')
            from public.ha_chat_members m where m.conversation_id = conv and (m.role in ('owner','admin') or m.user_id = me));
  end if;
  return (select coalesce(jsonb_agg(public.ha_chat_profile(m.user_id) || jsonb_build_object('member_role', m.role,
      'last_read', m.last_read_message_id) order by (m.role = 'owner') desc, (m.role = 'admin') desc), '[]')
    from public.ha_chat_members m where m.conversation_id = conv);
end $$;

-- طلباتي الأخيرة (حتى تنشارك بالمحادثة)
create or replace function public.ha_chat_my_orders() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare me uuid := public.ha_chat_me();
begin
  return (select coalesce(jsonb_agg(x order by x->>'at' desc), '[]') from (
    (select jsonb_build_object('src','orders','id',o.id::text,'title', coalesce(nullif(o.order_type,''), o.department, 'طلب'),
        'status', o.status, 'at', o.created_at) x from public.orders o where o.customer_id = me or o.assigned_employee_id = me order by o.created_at desc limit 10)
    union all
    (select jsonb_build_object('src','shop','id',s.id::text,'title','طلب متجر بـ ' || coalesce(s.total,0)::text || ' د.ع',
        'status', s.status, 'at', s.created_at) from public.shop_orders s where s.customer_id = me order by s.created_at desc limit 10)
    union all
    (select jsonb_build_object('src','service','id',v.id::text,'title','طلب خدمة','status', v.status, 'at', v.created_at)
        from public.service_orders v where v.user_id = me or v.employee_id = me order by v.created_at desc limit 10)
  ) t);
end $$;

-- ---------- المكالمات ----------
create or replace function public.ha_chat_call_start(conv uuid, p_media text) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.ha_chat_me(); c record; cid uuid; other uuid;
begin
  select * into c from public.ha_chat_conversations where id = conv;
  if c.id is null or not public.ha_chat_is_member(conv) then raise exception 'مو عضو' using errcode = '42501'; end if;
  if c.kind = 'channel' then raise exception 'ما تصير مكالمات بالقنوات'; end if;
  if p_media not in ('voice','video') then raise exception 'نوع مكالمة غير صحيح'; end if;
  if c.kind = 'direct' then
    select user_id into other from public.ha_chat_members where conversation_id = conv and user_id <> me limit 1;
    if public.ha_chat_blocked_between(me, other) then raise exception 'ما تكدر تتصل بهذا المستخدم'; end if;
  end if;
  if (select count(*) from public.ha_chat_calls x where x.started_by = me and x.created_at > now() - interval '1 minute') >= 5 then
    raise exception 'انتظر شوية قبل مكالمة ثانية';
  end if;
  -- مكالمة شغّالة بنفس المحادثة؟ انضم إلها بدل ما تفتح وحدة جديدة
  select id into cid from public.ha_chat_calls where conversation_id = conv and status in ('ringing','active')
    and created_at > now() - interval '3 hours' order by created_at desc limit 1;
  if cid is not null then
    insert into public.ha_chat_call_participants(call_id, user_id, state, joined_at) values (cid, me, 'joined', now())
      on conflict (call_id, user_id) do update set state = 'joined', joined_at = coalesce(public.ha_chat_call_participants.joined_at, now()), left_at = null, updated_at = now();
    return cid;
  end if;
  insert into public.ha_chat_calls(conversation_id, started_by, media) values (conv, me, p_media) returning id into cid;
  insert into public.ha_chat_call_participants(call_id, user_id, state, joined_at) values (cid, me, 'joined', now());
  insert into public.ha_chat_call_participants(call_id, user_id, state)
    select cid, m.user_id, 'ringing' from public.ha_chat_members m where m.conversation_id = conv and m.user_id <> me
      and (m.muted_until is null or m.muted_until < now()) limit 200;
  insert into public.ha_chat_messages(conversation_id, sender_id, kind, body, meta)
    values (conv, me, 'call', case p_media when 'video' then 'مكالمة فيديو' else 'مكالمة صوتية' end, jsonb_build_object('call_id', cid, 'media', p_media));
  update public.ha_chat_conversations set last_message_at = now(), last_message_id = currval('public.ha_chat_messages_id_seq') where id = conv;
  return cid;
end $$;

create or replace function public.ha_chat_call_update(p_call uuid, p_state text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.ha_chat_me(); c record; joined int;
begin
  select * into c from public.ha_chat_calls where id = p_call;
  if c.id is null or not public.ha_chat_is_member(c.conversation_id) then raise exception 'مو عضو' using errcode = '42501'; end if;
  if p_state not in ('joined','left','declined') then raise exception 'حالة غير صحيحة'; end if;
  if p_state = 'joined' and c.status in ('ended','missed','declined','cancelled') then raise exception 'المكالمة انتهت'; end if;
  if p_state = 'joined' and (select count(*) from public.ha_chat_call_participants where call_id = p_call and state = 'joined' and user_id <> me) >= 8 then
    raise exception 'المكالمة ممتلئة (8 أشخاص)';
  end if;
  insert into public.ha_chat_call_participants(call_id, user_id, state, joined_at, left_at)
    values (p_call, me, p_state, case when p_state = 'joined' then now() end, case when p_state <> 'joined' then now() end)
  on conflict (call_id, user_id) do update set state = excluded.state,
    joined_at = case when excluded.state = 'joined' then coalesce(public.ha_chat_call_participants.joined_at, now()) else public.ha_chat_call_participants.joined_at end,
    left_at = case when excluded.state <> 'joined' then now() else null end, updated_at = now();
  select count(*) into joined from public.ha_chat_call_participants where call_id = p_call and state = 'joined';
  if p_state = 'joined' and c.status = 'ringing' and joined >= 2 then
    update public.ha_chat_calls set status = 'active', answered_at = now() where id = p_call;
  elsif joined = 0 or (joined = 1 and p_state <> 'joined' and not exists (
      select 1 from public.ha_chat_call_participants where call_id = p_call and state = 'ringing')) then
    update public.ha_chat_calls set status = case when answered_at is not null then 'ended'
                                                  when p_state = 'declined' then 'declined'
                                                  when started_by = me then 'cancelled' else 'missed' end,
      ended_at = now() where id = p_call and status in ('ringing','active');
    update public.ha_chat_call_participants set state = case when state = 'ringing' then 'missed' else 'left' end,
      left_at = coalesce(left_at, now()), updated_at = now() where call_id = p_call and state in ('ringing','joined');
  end if;
  return (select to_jsonb(x) from public.ha_chat_calls x where x.id = p_call);
end $$;

create or replace function public.ha_chat_call_signal(p_call uuid, p_to uuid, p_kind text, p_payload jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.ha_chat_me();
begin
  if p_kind not in ('offer','answer','ice','bye') then raise exception 'إشارة غير صحيحة'; end if;
  if pg_column_size(coalesce(p_payload,'{}'::jsonb)) > 20000 then raise exception 'إشارة كبيرة'; end if;
  if not exists (select 1 from public.ha_chat_call_participants where call_id = p_call and user_id = me and state = 'joined')
     or not exists (select 1 from public.ha_chat_call_participants where call_id = p_call and user_id = p_to) then
    raise exception 'مو بالمكالمة' using errcode = '42501';
  end if;
  insert into public.ha_chat_call_signals(call_id, from_user, to_user, kind, payload) values (p_call, me, p_to, p_kind, coalesce(p_payload,'{}'));
  delete from public.ha_chat_call_signals where created_at < now() - interval '1 day';
end $$;

-- سجل المكالمات
create or replace function public.ha_chat_calls_log() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare me uuid := public.ha_chat_me();
begin
  return (select coalesce(jsonb_agg(x order by x->>'at' desc), '[]') from (
    select jsonb_build_object('id', c.id, 'conversation_id', c.conversation_id, 'media', c.media, 'status', c.status,
      'outgoing', c.started_by = me, 'my_state', p.state, 'at', c.created_at,
      'duration', case when c.answered_at is not null then extract(epoch from coalesce(c.ended_at, now()) - c.answered_at)::int end,
      'kind', v.kind,
      'title', case when v.kind = 'direct' then (select public.ha_chat_profile(z.user_id)->>'name' from public.ha_chat_members z where z.conversation_id = v.id and z.user_id <> me limit 1) else v.title end,
      'avatar', case when v.kind = 'direct' then (select public.ha_chat_profile(z.user_id)->>'avatar' from public.ha_chat_members z where z.conversation_id = v.id and z.user_id <> me limit 1) else v.avatar_url end) x
    from public.ha_chat_call_participants p
    join public.ha_chat_calls c on c.id = p.call_id
    join public.ha_chat_conversations v on v.id = c.conversation_id
    where p.user_id = me order by c.created_at desc limit 100) t);
end $$;

-- المكالمات اللي ترن عليّ هسه
create or replace function public.ha_chat_ringing() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare me uuid := public.ha_chat_me();
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'conversation_id', c.conversation_id, 'media', c.media, 'kind', v.kind,
      'from', public.ha_chat_profile(c.started_by), 'title', case when v.kind = 'direct' then null else v.title end)), '[]')
    from public.ha_chat_call_participants p join public.ha_chat_calls c on c.id = p.call_id
    join public.ha_chat_conversations v on v.id = c.conversation_id
    where p.user_id = me and p.state = 'ringing' and c.status in ('ringing','active') and c.created_at > now() - interval '60 seconds');
end $$;

-- ---------- تنفيذ الدوال ----------
do $$ declare f record; begin
  for f in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname like 'ha\_chat\_%' loop
    execute format('revoke all on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
end $$;

-- ---------- الملفات (صور، صوت، ملفات) — خاصة بأعضاء المحادثة ----------
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('ha-chat', 'ha-chat', false, 26214400,
  array['image/jpeg','image/png','image/webp','image/gif','audio/webm','audio/ogg','audio/mpeg','audio/mp4','audio/aac','audio/wav',
        'video/mp4','video/webm','video/quicktime','application/pdf','application/zip','text/plain',
        'application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists ha_chat_files_insert on storage.objects;
create policy ha_chat_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'ha-chat' and split_part(name,'/',2) = auth.uid()::text
              and public.ha_chat_is_member(public.ha_chat_try_uuid(split_part(name,'/',1))));
drop policy if exists ha_chat_files_read on storage.objects;
create policy ha_chat_files_read on storage.objects for select to authenticated
  using (bucket_id = 'ha-chat' and public.ha_chat_is_member(public.ha_chat_try_uuid(split_part(name,'/',1))));

-- ---------- الوقت الحقيقي ----------
select realtime.enable('public.ha_chat_messages');
select realtime.enable('public.ha_chat_members');
select realtime.enable('public.ha_chat_conversations');
select realtime.enable('public.ha_chat_calls');
select realtime.enable('public.ha_chat_call_participants');
select realtime.enable('public.ha_chat_call_signals');

-- ---------- إشعارات التلفون (رسالة جديدة / مكالمة واردة) ----------
create or replace function public.ha_chat_push_trigger() returns trigger
language plpgsql security definer set search_path = public, net, pg_temp as $$
begin
  if tg_table_name = 'ha_chat_messages' then
    if new.kind <> 'system' then
      perform net.http_post(url := 'https://marketing.hakrb.cc/functions/v1/ha-chat-push',
        body := jsonb_build_object('message_id', new.id), timeout_milliseconds := 15000);
    end if;
  elsif tg_table_name = 'ha_chat_calls' then
    perform net.http_post(url := 'https://marketing.hakrb.cc/functions/v1/ha-chat-push',
      body := jsonb_build_object('call_id', new.id), timeout_milliseconds := 15000);
  end if;
  return new;
exception when others then return new;
end $$;
drop trigger if exists ha_chat_messages_push on public.ha_chat_messages;
create trigger ha_chat_messages_push after insert on public.ha_chat_messages for each row execute function public.ha_chat_push_trigger();
drop trigger if exists ha_chat_calls_push on public.ha_chat_calls;
create trigger ha_chat_calls_push after insert on public.ha_chat_calls for each row execute function public.ha_chat_push_trigger();
revoke all on function public.ha_chat_push_trigger() from public, anon, authenticated;

notify pgrst, 'reload schema';
commit;
