-- HA Marketing — المتابعة (مثل الانستغرام)، إخفاء الرقم، طلبات المراسلة، وقائمة المحظورين. ينعاد بأمان.
begin;

-- ========== الإعدادات بالبروفايل ==========
alter table public.profiles add column if not exists hide_phone boolean not null default false;
alter table public.profiles add column if not exists dm_policy text not null default 'everyone';
alter table public.profiles drop constraint if exists profiles_dm_policy_check;
alter table public.profiles add constraint profiles_dm_policy_check check (dm_policy in ('everyone','requests'));

create or replace function public.ha_set_privacy(p_hide_phone boolean, p_dm_policy text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then raise exception 'سجّل دخول' using errcode = '42501'; end if;
  if p_dm_policy is not null and p_dm_policy not in ('everyone','requests') then raise exception 'اختيار غير صحيح'; end if;
  update public.profiles set hide_phone = coalesce(p_hide_phone, hide_phone), dm_policy = coalesce(p_dm_policy, dm_policy) where id = auth.uid();
end $$;

-- ========== المتابعة ==========
create table if not exists public.ha_follows (
  follower uuid not null,
  followee uuid not null,
  created_at timestamptz not null default now(),
  primary key (follower, followee),
  check (follower <> followee)
);
create index if not exists ha_follows_followee on public.ha_follows(followee, created_at desc);
alter table public.ha_follows enable row level security;
drop policy if exists ha_follows_read on public.ha_follows;
create policy ha_follows_read on public.ha_follows for select to authenticated using (true);
grant select on public.ha_follows to authenticated;

create or replace function public.ha_follow(target uuid, do_follow boolean) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.ha_chat_me(); added int;
begin
  if target is null or target = me or not exists (select 1 from public.profiles where id = target) then raise exception 'المستخدم مو موجود'; end if;
  if do_follow then
    if public.ha_chat_blocked_between(me, target) then raise exception 'ما تكدر تتابع هذا المستخدم'; end if;
    insert into public.ha_follows(follower, followee) values (me, target) on conflict do nothing;
    get diagnostics added = row_count;
    if added > 0 then
      perform public.ha_points_add(target, 'followed', 2, 40);
      begin
        insert into public.notifications(user_id, title, message, link, kind)
          values (target, 'متابع جديد 👤', coalesce(public.ha_chat_profile(me)->>'name', 'شخص') || ' صار يتابعك', 'messages.html?profile=' || me, 'follow');
      exception when others then null;
      end;
    end if;
  else
    delete from public.ha_follows where follower = me and followee = target;
  end if;
  return public.ha_chat_profile(target);
end $$;

create or replace function public.ha_follow_list(target uuid, p_kind text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.ha_chat_me();
  if p_kind = 'followers' then
    return (select coalesce(jsonb_agg(public.ha_chat_profile(f.follower) order by f.created_at desc), '[]') from (select * from public.ha_follows where followee = target order by created_at desc limit 300) f);
  end if;
  return (select coalesce(jsonb_agg(public.ha_chat_profile(f.followee) order by f.created_at desc), '[]') from (select * from public.ha_follows where follower = target order by created_at desc limit 300) f);
end $$;

-- إذا انحظر واحد تنشال المتابعة بين الاثنين
create or replace function public.ha_follow_on_block() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  delete from public.ha_follows where (follower = new.blocker and followee = new.blocked) or (follower = new.blocked and followee = new.blocker);
  return new;
end $$;
drop trigger if exists ha_follow_on_block on public.ha_chat_blocks;
create trigger ha_follow_on_block after insert on public.ha_chat_blocks for each row execute function public.ha_follow_on_block();

-- البروفايل مع المتابعين
create or replace function public.ha_chat_profile(uid uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('id', p.id, 'name', coalesce(nullif(p.full_name,''), p.username, 'مستخدم'),
    'username', p.username, 'avatar', p.avatar_url, 'type', p.account_type, 'role', p.employee_role,
    'admin', exists (select 1 from public.app_admins a where a.user_id = p.id and a.is_active),
    'bio', p.bio, 'level', public.ha_level(p.points), 'points', p.points,
    'last_seen', case when p.show_last_seen then p.last_seen_at end,
    'followers', (select count(*) from public.ha_follows f where f.followee = p.id),
    'following', (select count(*) from public.ha_follows f where f.follower = p.id),
    'i_follow', exists (select 1 from public.ha_follows f where f.follower = auth.uid() and f.followee = p.id),
    'follows_me', exists (select 1 from public.ha_follows f where f.follower = p.id and f.followee = auth.uid()),
    'blocked', exists (select 1 from public.ha_chat_blocks k where k.blocker = auth.uid() and k.blocked = p.id),
    'dm', p.dm_policy)
  from public.profiles p where p.id = uid;
$$;

-- ========== إخفاء الرقم: البحث بالرقم ما يلكى المخفي ==========
create or replace function public.ha_chat_search_people(q text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare me uuid := public.ha_chat_me(); t text := btrim(coalesce(q,'')); ph text; res jsonb;
begin
  if char_length(t) < 2 then return '[]'::jsonb; end if;
  ph := public.ha_chat_norm_phone(t);
  if t ~ '^[+0-9 ()-]{8,}$' and ph ~ '^9647[0-9]{9}$' then
    select coalesce(jsonb_agg(public.ha_chat_profile(p.id)), '[]') into res
    from public.profiles p
    where public.ha_chat_norm_phone(p.phone) = ph and p.id <> me and not p.hide_phone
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

-- ========== طلبات المراسلة ==========
alter table public.ha_chat_members add column if not exists is_request boolean not null default false;

create or replace function public.ha_chat_open_direct(other uuid) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.ha_chat_me(); k text; cid uuid; req boolean;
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
  -- إذا الشخص مختار «طلبات المراسلة» وما يتابعك: توصله كطلب، مو بالمحادثات مباشرة
  req := (select p.dm_policy = 'requests' from public.profiles p where p.id = other)
         and not exists (select 1 from public.ha_follows f where f.follower = other and f.followee = me)
         and not exists (select 1 from public.app_admins a where a.user_id = me and a.is_active);
  insert into public.ha_chat_members(conversation_id, user_id, role) values (cid, me, 'member') on conflict do nothing;
  insert into public.ha_chat_members(conversation_id, user_id, role, is_request) values (cid, other, 'member', coalesce(req, false)) on conflict do nothing;
  update public.ha_chat_members set archived = false, is_request = false where conversation_id = cid and user_id = me;
  return cid;
end $$;

create or replace function public.ha_chat_request_answer(conv uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.ha_chat_me();
begin
  if not exists (select 1 from public.ha_chat_members where conversation_id = conv and user_id = me and is_request) then return; end if;
  if p_accept then
    update public.ha_chat_members set is_request = false where conversation_id = conv and user_id = me;
  else
    delete from public.ha_chat_members where conversation_id = conv and user_id = me;
  end if;
end $$;

-- لمن أرد على الطلب برسالة، ينقبل تلقائياً
create or replace function public.ha_chat_accept_on_reply() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.sender_id is not null then
    update public.ha_chat_members set is_request = false where conversation_id = new.conversation_id and user_id = new.sender_id and is_request;
  end if;
  return new;
end $$;
drop trigger if exists ha_chat_accept_on_reply on public.ha_chat_messages;
create trigger ha_chat_accept_on_reply after insert on public.ha_chat_messages for each row execute function public.ha_chat_accept_on_reply();

-- المحظورين عندي
create or replace function public.ha_chat_blocked_list() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(public.ha_chat_profile(k.blocked) order by k.created_at desc), '[]') from public.ha_chat_blocks k where k.blocker = auth.uid();
$$;

-- القائمة: نضيف «طلب» لكل محادثة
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
      'archived', m.archived, 'pinned', m.pinned, 'last_at', c.last_message_at, 'request', m.is_request,
      'peer_read', o.last_read, 'peer_delivered', o.last_delivered, 'disappear', c.disappear_seconds,
      'last', (select jsonb_build_object('id', x.id, 'kind', x.kind, 'body', left(x.body, 120), 'sender', x.sender_id,
                 'deleted', x.deleted_at is not null, 'meta', x.meta - 'path', 'at', x.created_at,
                 'sender_name', case when x.sender_id = me then null else public.ha_chat_profile(x.sender_id)->>'name' end)
               from public.ha_chat_messages x where x.id = c.last_message_id and (x.expires_at is null or x.expires_at > now())),
      'unread', (select count(*) from public.ha_chat_messages x where x.conversation_id = c.id and x.id > m.last_read_message_id
                 and x.sender_id is distinct from me and x.kind <> 'system' and (x.expires_at is null or x.expires_at > now())),
      'members', case when c.kind in ('group','channel') then (select count(*) from public.ha_chat_members z where z.conversation_id = c.id) end
    ) row
    from public.ha_chat_members m
    join public.ha_chat_conversations c on c.id = m.conversation_id
    left join lateral (select public.ha_chat_profile(z.user_id) p, z.last_read_message_id last_read, z.last_delivered_message_id last_delivered
                       from public.ha_chat_members z where z.conversation_id = c.id and z.user_id <> me and c.kind = 'direct' limit 1) o on true
    where m.user_id = me
      and (c.kind <> 'direct' or c.last_message_id is not null or c.created_by = me)
  ) t);
end $$;

-- عدد غير المقروءة ما يحسب الطلبات
create or replace function public.ha_chat_unread_total() returns int
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(sum((select count(*) from public.ha_chat_messages x where x.conversation_id = m.conversation_id
      and x.id > m.last_read_message_id and x.sender_id is distinct from auth.uid() and x.kind <> 'system'
      and (x.expires_at is null or x.expires_at > now()))), 0)::int
  from public.ha_chat_members m where m.user_id = auth.uid() and not m.is_request and (m.muted_until is null or m.muted_until < now());
$$;

notify pgrst, 'reload schema';
commit;
