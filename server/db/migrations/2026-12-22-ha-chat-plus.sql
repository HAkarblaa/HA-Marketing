-- HA Marketing — ميزات الرسائل الجديدة (2026-12-22)
-- صح واحد/صحين/صحين زرق، تفاعلات، رسائل تختفي، موقع مباشر، تحدي XO، بروفايل وآخر ظهور،
-- ستوري، نقاط ومستويات، كروب لكل صف، قناة الإعلانات الرسمية، إشعارات مجدولة.
-- ينعاد بأمان.
begin;

-- ========== 1) علامات الاستلام ==========
alter table public.ha_chat_members add column if not exists last_delivered_message_id bigint not null default 0;

create or replace function public.ha_chat_mark_read(conv uuid, upto bigint) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.ha_chat_me();
begin
  update public.ha_chat_members set last_read_message_id = greatest(last_read_message_id, coalesce(upto,0)),
    last_delivered_message_id = greatest(last_delivered_message_id, coalesce(upto,0))
    where conversation_id = conv and user_id = me and last_read_message_id < coalesce(upto,0);
end $$;

-- «وصلت»: يتسجل لمن يكون الشخص متصل (أي صفحة بالموقع أو وصول الإشعار لتلفونه)
create or replace function public.ha_chat_deliver_for(uid uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update public.ha_chat_members m set last_delivered_message_id = c.last_message_id
    from public.ha_chat_conversations c
    where c.id = m.conversation_id and m.user_id = uid and c.last_message_id is not null
      and m.last_delivered_message_id < c.last_message_id;
end $$;
revoke all on function public.ha_chat_deliver_for(uuid) from public, anon, authenticated;

create or replace function public.ha_chat_mark_delivered() returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.ha_chat_me();
begin
  perform public.ha_chat_deliver_for(me);
  perform public.ha_chat_purge_expired();
end $$;

create or replace function public.ha_chat_mark_delivered_native(p_token text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare uid uuid;
begin
  if coalesce(length(p_token), 0) < 20 then return false; end if;
  select t.user_id into uid from public.push_tokens t where t.token = p_token and t.enabled limit 1;
  if uid is null then return false; end if;
  perform public.ha_chat_deliver_for(uid);
  return true;
end $$;
revoke all on function public.ha_chat_mark_delivered_native(text) from public;
grant execute on function public.ha_chat_mark_delivered_native(text) to anon, authenticated;

-- ========== 2) رسائل تختفي ==========
alter table public.ha_chat_conversations add column if not exists disappear_seconds int;
alter table public.ha_chat_messages add column if not exists expires_at timestamptz;
create index if not exists ha_chat_messages_expires on public.ha_chat_messages(expires_at) where expires_at is not null;

create or replace function public.ha_chat_msg_defaults() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare s int;
begin
  select disappear_seconds into s from public.ha_chat_conversations where id = new.conversation_id;
  if s is not null and s > 0 and new.kind not in ('system','call') then new.expires_at := now() + make_interval(secs => s); end if;
  return new;
end $$;
drop trigger if exists ha_chat_msg_defaults on public.ha_chat_messages;
create trigger ha_chat_msg_defaults before insert on public.ha_chat_messages for each row execute function public.ha_chat_msg_defaults();

create or replace function public.ha_chat_purge_expired() returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare r record;
begin
  for r in select id, meta from public.ha_chat_messages where expires_at < now() and deleted_at is null limit 300 loop
    if r.meta ? 'path' then delete from storage.objects where bucket_id = 'ha-chat' and name = r.meta->>'path'; end if;
    update public.ha_chat_messages set body = null, meta = '{}'::jsonb, deleted_at = now() where id = r.id;
  end loop;
  delete from public.ha_stories where expires_at < now() - interval '1 day';
end $$;
revoke all on function public.ha_chat_purge_expired() from public, anon, authenticated;

create or replace function public.ha_chat_set_disappear(conv uuid, p_seconds int) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.ha_chat_me(); k text; r text; label text;
begin
  select kind into k from public.ha_chat_conversations where id = conv;
  r := public.ha_chat_role(conv);
  if r is null then raise exception 'مو عضو' using errcode = '42501'; end if;
  if k in ('group','channel') and r not in ('owner','admin') then raise exception 'بس المشرفين يغيّرون هذا'; end if;
  if p_seconds is not null and p_seconds not in (86400, 604800, 7776000) then raise exception 'مدة غير صحيحة'; end if;
  update public.ha_chat_conversations set disappear_seconds = p_seconds where id = conv;
  label := case p_seconds when 86400 then '24 ساعة' when 604800 then '7 أيام' when 7776000 then '90 يوم' end;
  insert into public.ha_chat_messages(conversation_id, sender_id, kind, body)
    values (conv, me, 'system', case when p_seconds is null then '⏱️ ' || coalesce(public.ha_chat_profile(me)->>'name','') || ' طفّى الرسائل اللي تختفي'
                                     else '⏱️ ' || coalesce(public.ha_chat_profile(me)->>'name','') || ' شغّل الرسائل اللي تختفي بعد ' || label end);
end $$;

drop policy if exists ha_chat_messages_read on public.ha_chat_messages;
create policy ha_chat_messages_read on public.ha_chat_messages for select to authenticated
  using (public.ha_chat_is_member(conversation_id) and (expires_at is null or expires_at > now()));

-- ========== 3) أنواع رسائل جديدة (تحدي لعبة) ==========
alter table public.ha_chat_messages drop constraint if exists ha_chat_messages_kind_check;
alter table public.ha_chat_messages add constraint ha_chat_messages_kind_check
  check (kind in ('text','image','voice','video','file','location','order','contact','call','system','game'));

-- ========== 4) التفاعلات (❤️😂👍…) ==========
create table if not exists public.ha_chat_reactions (
  message_id bigint not null references public.ha_chat_messages(id) on delete cascade,
  user_id uuid not null,
  emoji text not null check (char_length(emoji) between 1 and 16),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id)
);
alter table public.ha_chat_reactions enable row level security;
drop policy if exists ha_chat_reactions_read on public.ha_chat_reactions;
create policy ha_chat_reactions_read on public.ha_chat_reactions for select to authenticated
  using (exists (select 1 from public.ha_chat_messages m where m.id = message_id and public.ha_chat_is_member(m.conversation_id)));
grant select on public.ha_chat_reactions to authenticated;

create or replace function public.ha_chat_react(p_id bigint, p_emoji text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.ha_chat_me(); conv uuid;
begin
  select conversation_id into conv from public.ha_chat_messages where id = p_id and deleted_at is null;
  if conv is null or not public.ha_chat_is_member(conv) then raise exception 'مو عضو' using errcode = '42501'; end if;
  if p_emoji is null or p_emoji = '' then delete from public.ha_chat_reactions where message_id = p_id and user_id = me; return; end if;
  if p_emoji not in ('❤️','😂','👍','😮','😢','🙏','🔥','👏') then raise exception 'تفاعل غير مدعوم'; end if;
  insert into public.ha_chat_reactions(message_id, user_id, emoji) values (p_id, me, p_emoji)
    on conflict (message_id, user_id) do update set emoji = excluded.emoji, created_at = now();
end $$;

-- ========== 5) الموقع المباشر ==========
create or replace function public.ha_chat_live_location(p_id bigint, p_lat float8, p_lng float8, p_stop boolean default false) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.ha_chat_me();
begin
  if p_stop then
    update public.ha_chat_messages set meta = meta || jsonb_build_object('live', false, 'until', now())
      where id = p_id and sender_id = me and kind = 'location';
    return;
  end if;
  if p_lat not between -90 and 90 or p_lng not between -180 and 180 then raise exception 'موقع غير صحيح'; end if;
  update public.ha_chat_messages set meta = meta || jsonb_build_object('lat', round(p_lat::numeric, 6), 'lng', round(p_lng::numeric, 6), 'at', now())
    where id = p_id and sender_id = me and kind = 'location' and (meta->>'live')::boolean is true
      and coalesce((meta->>'until')::timestamptz, now()) > now();
end $$;

-- ========== 6) تحدي XO داخل المحادثة ==========
create or replace function public.ha_chat_game_move(p_id bigint, p_cell int) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.ha_chat_me(); m record; g jsonb; b text; mark text; w text; lines int[][] := array[
  [1,2,3],[4,5,6],[7,8,9],[1,4,7],[2,5,8],[3,6,9],[1,5,9],[3,5,7]]; l int[];
begin
  select * into m from public.ha_chat_messages where id = p_id and kind = 'game' and deleted_at is null for update;
  if m.id is null or not public.ha_chat_is_member(m.conversation_id) then raise exception 'مو عضو' using errcode = '42501'; end if;
  g := m.meta;
  if g->>'winner' is not null then raise exception 'اللعبة خلصت'; end if;
  -- أول واحد غير المتحدّي يضغط يصير O
  if g->>'o' is null and me::text <> g->>'x' then g := g || jsonb_build_object('o', me); end if;
  if g->>'turn' <> me::text and not (g->>'turn' = 'o' and g->>'o' = me::text) then raise exception 'مو دورك'; end if;
  if p_cell not between 1 and 9 then raise exception 'خانة غير صحيحة'; end if;
  b := g->>'board';
  if substr(b, p_cell, 1) <> '.' then raise exception 'الخانة مأخوذة'; end if;
  mark := case when me::text = g->>'x' then 'X' else 'O' end;
  b := overlay(b placing mark from p_cell for 1);
  foreach l slice 1 in array lines loop
    if substr(b,l[1],1) <> '.' and substr(b,l[1],1) = substr(b,l[2],1) and substr(b,l[2],1) = substr(b,l[3],1) then w := substr(b,l[1],1); end if;
  end loop;
  if w is null and position('.' in b) = 0 then w := 'draw'; end if;
  g := g || jsonb_build_object('board', b, 'turn', case when mark = 'X' then coalesce(g->>'o','o') else g->>'x' end);
  if w is not null then g := g || jsonb_build_object('winner', w); end if;
  update public.ha_chat_messages set meta = g, edited_at = now() where id = p_id;
  if w in ('X','O') then perform public.ha_points_add(me, 'game_win', 5, 30); end if;
end $$;

create or replace function public.ha_chat_game_new(conv uuid) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.ha_chat_me(); mid bigint;
begin
  if public.ha_chat_role(conv) is null then raise exception 'مو عضو' using errcode = '42501'; end if;
  if (select kind from public.ha_chat_conversations where id = conv) = 'channel' then raise exception 'ما ينلعب بالقناة'; end if;
  insert into public.ha_chat_messages(conversation_id, sender_id, kind, body, meta)
    values (conv, me, 'game', 'تحدي XO ❌⭕', jsonb_build_object('game','xo','board','.........','x', me, 'turn', 'o'))
    returning id into mid;
  update public.ha_chat_conversations set last_message_at = now(), last_message_id = mid where id = conv;
  update public.ha_chat_members set last_read_message_id = mid where conversation_id = conv and user_id = me;
  return mid;
end $$;

-- ========== 7) النقاط والمستويات ==========
alter table public.profiles add column if not exists points int not null default 0;
create table if not exists public.ha_points_daily (
  user_id uuid not null, day date not null default current_date, reason text not null, n int not null default 0,
  primary key (user_id, day, reason)
);
alter table public.ha_points_daily enable row level security;

create or replace function public.ha_points_add(uid uuid, p_reason text, p_points int, p_daily_cap int) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare got int;
begin
  if uid is null then return; end if;
  insert into public.ha_points_daily(user_id, day, reason, n) values (uid, current_date, p_reason, 0) on conflict do nothing;
  update public.ha_points_daily set n = n + p_points where user_id = uid and day = current_date and reason = p_reason and n + p_points <= p_daily_cap
    returning n into got;
  if got is not null then update public.profiles set points = points + p_points where id = uid; end if;
end $$;
revoke all on function public.ha_points_add(uuid, text, int, int) from public, anon, authenticated;

create or replace function public.ha_points_on_message() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.sender_id is not null and new.kind not in ('system','call') then perform public.ha_points_add(new.sender_id, 'message', 1, 40); end if;
  return new;
end $$;
drop trigger if exists ha_points_on_message on public.ha_chat_messages;
create trigger ha_points_on_message after insert on public.ha_chat_messages for each row execute function public.ha_points_on_message();

create or replace function public.ha_level(p int) returns int language sql immutable as $$
  select least(50, 1 + floor(sqrt(greatest(coalesce(p,0),0) / 20.0))::int) $$;

-- ========== 8) البروفايل: نبذة، آخر ظهور، المستوى ==========
alter table public.profiles add column if not exists bio text check (char_length(bio) <= 160);
alter table public.profiles add column if not exists show_last_seen boolean not null default true;
alter table public.profiles add column if not exists last_seen_at timestamptz;

create or replace function public.ha_chat_profile(uid uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('id', p.id, 'name', coalesce(nullif(p.full_name,''), p.username, 'مستخدم'),
    'username', p.username, 'avatar', p.avatar_url, 'type', p.account_type, 'role', p.employee_role,
    'admin', exists (select 1 from public.app_admins a where a.user_id = p.id and a.is_active),
    'bio', p.bio, 'level', public.ha_level(p.points), 'points', p.points,
    'last_seen', case when p.show_last_seen then p.last_seen_at end)
  from public.profiles p where p.id = uid;
$$;

create or replace function public.ha_set_profile_extra(p_bio text, p_show_last_seen boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then raise exception 'سجّل دخول' using errcode = '42501'; end if;
  update public.profiles set bio = nullif(btrim(left(coalesce(p_bio,''), 160)), ''), show_last_seen = coalesce(p_show_last_seen, true)
    where id = auth.uid();
end $$;

-- «أنا متصل»: يتنادى من أي صفحة كل دقيقة تقريباً
create or replace function public.ha_touch_seen() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); ch uuid;
begin
  if me is null or not exists (select 1 from public.profiles where id = me) then return null; end if;
  update public.profiles set last_seen_at = now() where id = me;
  perform public.ha_chat_deliver_for(me);
  perform public.ha_points_add(me, 'daily', 2, 2);
  -- قناة الإعلانات الرسمية: كل المستخدمين مشتركين
  select id into ch from public.ha_chat_conversations where kind = 'channel' and handle = 'ha_official';
  if ch is not null then
    insert into public.ha_chat_members(conversation_id, user_id, role)
      values (ch, me, case when exists (select 1 from public.app_admins a where a.user_id = me and a.is_active) then 'admin' else 'member' end)
      on conflict do nothing;
  end if;
  perform public.ha_broadcast_due();
  return jsonb_build_object('points', (select points from public.profiles where id = me));
end $$;

-- ========== 9) قناة الإعلانات الرسمية ==========
do $$
declare owner uuid; ch uuid;
begin
  if not exists (select 1 from public.ha_chat_conversations where kind = 'channel' and handle = 'ha_official') then
    select user_id into owner from public.app_admins where is_active order by 1 limit 1;
    if owner is not null then
      insert into public.ha_chat_conversations(kind, title, about, is_public, handle, created_by)
        values ('channel', 'HA Marketing الرسمية 📢', 'أخبار وإعلانات HA Marketing', true, 'ha_official', owner) returning id into ch;
      insert into public.ha_chat_members(conversation_id, user_id, role) select ch, user_id, 'admin' from public.app_admins where is_active on conflict do nothing;
      update public.ha_chat_members set role = 'owner' where conversation_id = ch and user_id = owner;
    end if;
  end if;
end $$;

-- ========== 10) إشعارات جماعية مجدولة (للإدارة) ==========
create table if not exists public.ha_scheduled_broadcasts (
  id bigserial primary key,
  title text not null check (char_length(title) between 2 and 120),
  message text not null check (char_length(message) between 2 and 1000),
  link text,
  send_at timestamptz not null,
  sent_at timestamptz,
  created_by uuid not null,
  created_at timestamptz not null default now()
);
alter table public.ha_scheduled_broadcasts enable row level security;
drop policy if exists ha_sched_admin_read on public.ha_scheduled_broadcasts;
create policy ha_sched_admin_read on public.ha_scheduled_broadcasts for select to authenticated
  using (exists (select 1 from public.app_admins a where a.user_id = auth.uid() and a.is_active));
grant select on public.ha_scheduled_broadcasts to authenticated;

create or replace function public.ha_broadcast_schedule(p_title text, p_message text, p_link text, p_send_at timestamptz) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare rid bigint;
begin
  if not exists (select 1 from public.app_admins a where a.user_id = auth.uid() and a.is_active) then raise exception 'للإدارة بس' using errcode = '42501'; end if;
  insert into public.ha_scheduled_broadcasts(title, message, link, send_at, created_by)
    values (btrim(p_title), btrim(p_message), nullif(btrim(coalesce(p_link,'')),''), coalesce(p_send_at, now()), auth.uid()) returning id into rid;
  perform public.ha_broadcast_due();
  return rid;
end $$;

create or replace function public.ha_broadcast_cancel(p_id bigint) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not exists (select 1 from public.app_admins a where a.user_id = auth.uid() and a.is_active) then raise exception 'للإدارة بس' using errcode = '42501'; end if;
  delete from public.ha_scheduled_broadcasts where id = p_id and sent_at is null;
end $$;

-- يرسل المستحق: إشعار لكل مستخدم (يطلع على التلفون) ومنشور بقناة الإعلانات
create or replace function public.ha_broadcast_due() returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare b record; ch uuid; mid bigint;
begin
  for b in select * from public.ha_scheduled_broadcasts where sent_at is null and send_at <= now() order by send_at limit 3 for update skip locked loop
    update public.ha_scheduled_broadcasts set sent_at = now() where id = b.id;
    begin
      insert into public.notifications(user_id, title, message, link, kind)
        select p.id, b.title, b.message, coalesce(b.link, 'index.html'), 'broadcast' from public.profiles p;
    exception when others then
      raise warning 'broadcast notifications failed: %', sqlerrm;
    end;
    select id into ch from public.ha_chat_conversations where kind = 'channel' and handle = 'ha_official';
    if ch is not null then
      insert into public.ha_chat_messages(conversation_id, sender_id, kind, body)
        values (ch, b.created_by, 'text', '📢 ' || b.title || E'\n' || b.message) returning id into mid;
      update public.ha_chat_conversations set last_message_at = now(), last_message_id = mid where id = ch;
    end if;
  end loop;
end $$;
revoke all on function public.ha_broadcast_due() from public, anon, authenticated;

-- ========== 11) كروب لكل صف دراسي ==========
create or replace function public.ha_chat_class_group(p_class uuid) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.ha_chat_me(); cls record; cid uuid; v_handle text := 'class_' || replace(p_class::text, '-', '');
begin
  select * into cls from public.study_classes where id = p_class;
  if cls.id is null then raise exception 'الصف مو موجود'; end if;
  if cls.teacher_user_id <> me and not exists (select 1 from public.study_class_members where class_id = p_class and student_user_id = me)
     and not exists (select 1 from public.app_admins a where a.user_id = me and a.is_active) then
    raise exception 'مو عضو بهذا الصف' using errcode = '42501';
  end if;
  select c.id into cid from public.ha_chat_conversations c where c.handle = v_handle;
  if cid is null then
    insert into public.ha_chat_conversations(kind, title, about, is_public, handle, created_by)
      values ('group', '🎓 ' || coalesce(cls.class_name, 'صف دراسي'), 'كروب الصف: ' || coalesce(cls.subject, ''), false, v_handle, cls.teacher_user_id)
      returning id into cid;
    insert into public.ha_chat_members(conversation_id, user_id, role) values (cid, cls.teacher_user_id, 'owner') on conflict do nothing;
  end if;
  insert into public.ha_chat_members(conversation_id, user_id, role)
    select cid, m.student_user_id, 'member' from public.study_class_members m
    where m.class_id = p_class and m.student_user_id is not null and exists (select 1 from public.profiles p where p.id = m.student_user_id)
    on conflict do nothing;
  insert into public.ha_chat_members(conversation_id, user_id, role) values (cid, me, 'member') on conflict do nothing;
  return cid;
end $$;

-- ========== 12) الستوري (الحالات) ==========
create table if not exists public.ha_stories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  kind text not null check (kind in ('text','image')),
  body text check (char_length(body) <= 300),
  path text,
  bg text check (bg ~ '^#[0-9a-fA-F]{6}$'),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours'
);
create index if not exists ha_stories_user on public.ha_stories(user_id, created_at desc);
create table if not exists public.ha_story_views (
  story_id uuid not null references public.ha_stories(id) on delete cascade,
  viewer uuid not null, seen_at timestamptz not null default now(),
  primary key (story_id, viewer)
);
alter table public.ha_stories enable row level security;
alter table public.ha_story_views enable row level security;

-- يشوف الستوري: صاحبها، وأي شخص عنده محادثة خاصة وياه
create or replace function public.ha_story_can_see(owner uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select owner = auth.uid() or exists (
    select 1 from public.ha_chat_members a join public.ha_chat_members b on b.conversation_id = a.conversation_id
    join public.ha_chat_conversations c on c.id = a.conversation_id
    where c.kind = 'direct' and a.user_id = auth.uid() and b.user_id = owner
      and not public.ha_chat_blocked_between(auth.uid(), owner));
$$;

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('ha-stories', 'ha-stories', false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists ha_stories_insert on storage.objects;
create policy ha_stories_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'ha-stories' and split_part(name, '/', 1) = auth.uid()::text);
drop policy if exists ha_stories_read on storage.objects;
create policy ha_stories_read on storage.objects for select to authenticated
  using (bucket_id = 'ha-stories' and public.ha_story_can_see(public.ha_chat_try_uuid(split_part(name, '/', 1))));
drop policy if exists ha_stories_delete on storage.objects;
create policy ha_stories_delete on storage.objects for delete to authenticated
  using (bucket_id = 'ha-stories' and split_part(name, '/', 1) = auth.uid()::text);

create or replace function public.ha_story_post(p_kind text, p_body text, p_path text, p_bg text) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.ha_chat_me(); sid uuid;
begin
  if p_kind = 'text' and char_length(btrim(coalesce(p_body,''))) = 0 then raise exception 'اكتب شي'; end if;
  if p_kind = 'image' and not (coalesce(p_path,'') like me::text || '/%') then raise exception 'صورة غير صحيحة'; end if;
  if (select count(*) from public.ha_stories where user_id = me and created_at > now() - interval '24 hours') >= 30 then raise exception 'وصلت الحد اليومي'; end if;
  insert into public.ha_stories(user_id, kind, body, path, bg) values (me, p_kind, nullif(btrim(coalesce(p_body,'')),''), p_path, coalesce(p_bg, '#0f62c9'))
    returning id into sid;
  perform public.ha_points_add(me, 'story', 5, 15);
  return sid;
end $$;

create or replace function public.ha_story_delete(p_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.ha_chat_me(); s record;
begin
  select * into s from public.ha_stories where id = p_id and user_id = me;
  if s.id is null then return; end if;
  if s.path is not null then delete from storage.objects where bucket_id = 'ha-stories' and name = s.path; end if;
  delete from public.ha_stories where id = p_id;
end $$;

create or replace function public.ha_story_view(p_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.ha_chat_me(); owner uuid;
begin
  select user_id into owner from public.ha_stories where id = p_id and expires_at > now();
  if owner is null or owner = me or not public.ha_story_can_see(owner) then return; end if;
  insert into public.ha_story_views(story_id, viewer) values (p_id, me) on conflict do nothing;
end $$;

-- الستوريات الفعّالة: أنا أول شي، وبعدين الأصدقاء (اللي ما شفتهم أول)
create or replace function public.ha_story_feed() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare me uuid := public.ha_chat_me();
begin
  return (select coalesce(jsonb_agg(u order by (u->>'me')::boolean desc, (u->>'unseen')::boolean desc, u->>'last' desc), '[]') from (
    select jsonb_build_object('user', public.ha_chat_profile(s.user_id), 'me', s.user_id = me,
      'last', max(s.created_at),
      'unseen', bool_or(s.user_id <> me and not exists (select 1 from public.ha_story_views v where v.story_id = s.id and v.viewer = me)),
      'items', jsonb_agg(jsonb_build_object('id', s.id, 'kind', s.kind, 'body', s.body, 'path', s.path, 'bg', s.bg, 'at', s.created_at,
          'seen', exists (select 1 from public.ha_story_views v where v.story_id = s.id and v.viewer = me),
          'views', case when s.user_id = me then (select count(*) from public.ha_story_views v where v.story_id = s.id) end)
        order by s.created_at)) u
    from public.ha_stories s
    where s.expires_at > now() and public.ha_story_can_see(s.user_id)
    group by s.user_id) t);
end $$;

create or replace function public.ha_story_viewers(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare me uuid := public.ha_chat_me();
begin
  if not exists (select 1 from public.ha_stories where id = p_id and user_id = me) then return '[]'; end if;
  return (select coalesce(jsonb_agg(public.ha_chat_profile(v.viewer) || jsonb_build_object('at', v.seen_at) order by v.seen_at desc), '[]')
          from public.ha_story_views v where v.story_id = p_id);
end $$;

-- ========== 13) القائمة والأعضاء مع «وصلت» والمدة ==========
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
      'last_read', m.last_read_message_id, 'last_delivered', m.last_delivered_message_id)
      order by (m.role = 'owner') desc, (m.role = 'admin') desc), '[]')
    from public.ha_chat_members m where m.conversation_id = conv);
end $$;

select realtime.enable('public.ha_chat_reactions');

notify pgrst, 'reload schema';
commit;
