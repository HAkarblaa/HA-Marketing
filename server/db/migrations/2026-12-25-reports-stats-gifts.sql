-- HA Marketing — الإبلاغ والإشراف (مطلوب من Google Play لتطبيقات المحادثة)، لوحة أرقام للإدارة، والهدايا. ينعاد بأمان.
begin;

-- ========== الإبلاغ ==========
create table if not exists public.ha_reports (
  id bigserial primary key,
  reporter uuid not null,
  target_type text not null check (target_type in ('user','message','story','conversation')),
  target_id text not null,
  target_user uuid,
  reason text not null check (reason in ('spam','abuse','sexual','violence','scam','fake','other')),
  details text check (char_length(details) <= 500),
  snapshot jsonb,
  status text not null default 'open' check (status in ('open','actioned','dismissed')),
  action text,
  handled_by uuid,
  handled_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists ha_reports_status on public.ha_reports(status, created_at desc);
alter table public.ha_reports enable row level security;

alter table public.profiles add column if not exists chat_banned_until timestamptz;

create or replace function public.ha_is_admin() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.app_admins a where a.user_id = auth.uid() and a.is_active);
$$;

create or replace function public.ha_report(p_type text, p_id text, p_reason text, p_details text default null) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.ha_chat_me(); tu uuid; snap jsonb; rid bigint;
begin
  if (select count(*) from public.ha_reports where reporter = me and created_at > now() - interval '1 hour') >= 15 then
    raise exception 'بلّغت هواية، حاول بعدين';
  end if;
  if p_type = 'message' then
    select m.sender_id, jsonb_build_object('kind', m.kind, 'body', left(m.body, 1000), 'meta', m.meta - 'path', 'conversation_id', m.conversation_id, 'at', m.created_at)
      into tu, snap from public.ha_chat_messages m where m.id = p_id::bigint and public.ha_chat_is_member(m.conversation_id);
    if snap is null then raise exception 'الرسالة مو موجودة'; end if;
  elsif p_type = 'story' then
    select s.user_id, jsonb_build_object('kind', s.kind, 'body', s.body, 'path', s.path, 'at', s.created_at)
      into tu, snap from public.ha_stories s where s.id = p_id::uuid and public.ha_story_can_see(s.user_id);
    if snap is null then raise exception 'الستوري مو موجودة'; end if;
  elsif p_type = 'user' then
    tu := p_id::uuid; snap := public.ha_chat_profile(tu);
    if snap is null then raise exception 'المستخدم مو موجود'; end if;
  elsif p_type = 'conversation' then
    if not public.ha_chat_is_member(p_id::uuid) then raise exception 'مو عضو' using errcode = '42501'; end if;
    select jsonb_build_object('title', c.title, 'kind', c.kind, 'handle', c.handle) into snap from public.ha_chat_conversations c where c.id = p_id::uuid;
  else raise exception 'نوع غير صحيح';
  end if;
  if tu = me then raise exception 'ما تكدر تبلّغ على نفسك'; end if;
  insert into public.ha_reports(reporter, target_type, target_id, target_user, reason, details, snapshot)
    values (me, p_type, p_id, tu, p_reason, nullif(btrim(coalesce(p_details,'')),''), snap) returning id into rid;
  -- إشعار للإدارة
  begin
    insert into public.notifications(user_id, title, message, link, kind)
      select a.user_id, 'بلاغ جديد 🚩', 'وصل بلاغ جديد يحتاج مراجعة', 'admin-reports.html', 'report' from public.app_admins a where a.is_active;
  exception when others then null;
  end;
  return rid;
end $$;

create or replace function public.ha_reports_list(p_status text default 'open') returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not public.ha_is_admin() then raise exception 'للإدارة بس' using errcode = '42501'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'type', r.target_type, 'target_id', r.target_id, 'reason', r.reason,
      'details', r.details, 'snapshot', r.snapshot, 'status', r.status, 'action', r.action, 'at', r.created_at,
      'reporter', public.ha_chat_profile(r.reporter), 'target', case when r.target_user is not null then public.ha_chat_profile(r.target_user) end,
      'target_reports', (select count(*) from public.ha_reports x where x.target_user = r.target_user),
      'banned_until', (select chat_banned_until from public.profiles p where p.id = r.target_user)) order by r.created_at desc), '[]')
    from (select * from public.ha_reports where status = coalesce(p_status, status) order by created_at desc limit 200) r);
end $$;

-- إجراء الإدارة: تجاهل، حذف المحتوى، إيقاف المراسلة 7 أيام أو 30 يوم، أو رفع الإيقاف
create or replace function public.ha_report_action(p_id bigint, p_action text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare r record;
begin
  if not public.ha_is_admin() then raise exception 'للإدارة بس' using errcode = '42501'; end if;
  select * into r from public.ha_reports where id = p_id;
  if r.id is null then raise exception 'البلاغ مو موجود'; end if;
  if p_action = 'delete' then
    if r.target_type = 'message' then
      update public.ha_chat_messages set body = null, meta = '{}'::jsonb, deleted_at = now() where id = r.target_id::bigint;
    elsif r.target_type = 'story' then
      delete from public.ha_stories where id = r.target_id::uuid;
    end if;
  elsif p_action in ('ban7','ban30') and r.target_user is not null then
    update public.profiles set chat_banned_until = now() + case p_action when 'ban7' then interval '7 days' else interval '30 days' end where id = r.target_user;
  elsif p_action = 'unban' and r.target_user is not null then
    update public.profiles set chat_banned_until = null where id = r.target_user;
  elsif p_action <> 'dismiss' then raise exception 'إجراء غير صحيح';
  end if;
  update public.ha_reports set status = case when p_action = 'dismiss' then 'dismissed' else 'actioned' end,
    action = p_action, handled_by = auth.uid(), handled_at = now() where id = p_id;
end $$;

-- الموقوف ما يكدر يدز رسائل ولا ستوري
create or replace function public.ha_chat_ban_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := coalesce(to_jsonb(new)->>'sender_id', to_jsonb(new)->>'user_id')::uuid;
begin
  if u is not null and exists (select 1 from public.profiles p where p.id = u and p.chat_banned_until > now()) then
    raise exception 'حسابك موقوف عن المراسلة مؤقتاً بسبب بلاغات' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists ha_chat_ban_guard on public.ha_chat_messages;
create trigger ha_chat_ban_guard before insert on public.ha_chat_messages for each row when (new.kind <> 'system') execute function public.ha_chat_ban_guard();
drop trigger if exists ha_story_ban_guard on public.ha_stories;
create trigger ha_story_ban_guard before insert on public.ha_stories for each row execute function public.ha_chat_ban_guard();

-- ========== لوحة الأرقام ==========
create or replace function public.ha_admin_stats() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare j jsonb := '{}'; v bigint;
begin
  if not public.ha_is_admin() then raise exception 'للإدارة بس' using errcode = '42501'; end if;
  j := j || jsonb_build_object(
    'users', (select count(*) from auth.users),
    'active_today', (select count(*) from public.profiles where last_seen_at > now() - interval '24 hours'),
    'active_week', (select count(*) from public.profiles where last_seen_at > now() - interval '7 days'),
    'online_now', (select count(*) from public.profiles where last_seen_at > now() - interval '5 minutes'),
    'new_week', (select count(*) from auth.users where created_at > now() - interval '7 days'),
    'messages_today', (select count(*) from public.ha_chat_messages where created_at > now() - interval '24 hours' and kind <> 'system'),
    'messages_week', (select count(*) from public.ha_chat_messages where created_at > now() - interval '7 days' and kind <> 'system'),
    'calls_today', (select count(*) from public.ha_chat_calls where created_at > now() - interval '24 hours'),
    'stories_live', (select count(*) from public.ha_stories where expires_at > now()),
    'groups', (select count(*) from public.ha_chat_conversations where kind in ('group','channel')),
    'follows', (select count(*) from public.ha_follows),
    'open_reports', (select count(*) from public.ha_reports where status = 'open'),
    'push_devices', (select count(*) from public.push_tokens where enabled));
  -- الألعاب (إذا جداولها موجودة)
  begin execute 'select count(*) from public.ha_ludo_rooms where created_at > now() - interval ''24 hours''' into v; j := j || jsonb_build_object('ludo_today', v); exception when others then null; end;
  begin execute 'select count(*) from public.ha_chess_rooms where created_at > now() - interval ''24 hours''' into v; j := j || jsonb_build_object('chess_today', v); exception when others then null; end;
  begin execute 'select count(*) from public.ha_domino_rooms where created_at > now() - interval ''24 hours''' into v; j := j || jsonb_build_object('domino_today', v); exception when others then null; end;
  begin execute 'select count(*) from public.ha_dama_rooms where created_at > now() - interval ''24 hours''' into v; j := j || jsonb_build_object('dama_today', v); exception when others then null; end;
  -- آخر 14 يوم: نشطين ورسائل
  j := j || jsonb_build_object('daily', (select coalesce(jsonb_agg(jsonb_build_object('day', d::date,
      'messages', (select count(*) from public.ha_chat_messages m where m.created_at >= d and m.created_at < d + interval '1 day' and m.kind <> 'system'),
      'new_users', (select count(*) from auth.users u where u.created_at >= d and u.created_at < d + interval '1 day')) order by d), '[]')
    from generate_series(date_trunc('day', now()) - interval '13 days', date_trunc('day', now()), interval '1 day') d));
  return j;
end $$;

-- ========== الهدايا (تنشرى بالنقاط) ==========
alter table public.ha_chat_messages drop constraint if exists ha_chat_messages_kind_check;
alter table public.ha_chat_messages add constraint ha_chat_messages_kind_check
  check (kind in ('text','image','voice','video','file','location','order','contact','call','system','game','gift'));
alter table public.profiles add column if not exists gifts_received int not null default 0;

create or replace function public.ha_gift_catalog() returns jsonb
language sql immutable as $$
  select '[{"id":"rose","emoji":"🌹","name":"وردة","cost":5},{"id":"heart","emoji":"💖","name":"قلب","cost":10},
           {"id":"coffee","emoji":"☕","name":"قهوة","cost":15},{"id":"cake","emoji":"🎂","name":"كيكة","cost":25},
           {"id":"trophy","emoji":"🏆","name":"كأس","cost":40},{"id":"crown","emoji":"👑","name":"تاج","cost":60},
           {"id":"car","emoji":"🏎️","name":"سيارة","cost":100},{"id":"diamond","emoji":"💎","name":"ألماس","cost":150}]'::jsonb;
$$;

create or replace function public.ha_send_gift(conv uuid, p_gift text) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.ha_chat_me(); g jsonb; cost int; other uuid; mid bigint; k text;
begin
  select x into g from jsonb_array_elements(public.ha_gift_catalog()) x where x->>'id' = p_gift;
  if g is null then raise exception 'هدية غير موجودة'; end if;
  cost := (g->>'cost')::int;
  select kind into k from public.ha_chat_conversations where id = conv;
  if public.ha_chat_role(conv) is null then raise exception 'مو عضو' using errcode = '42501'; end if;
  if k <> 'direct' then raise exception 'الهدايا بالمحادثات الخاصة بس'; end if;
  select user_id into other from public.ha_chat_members where conversation_id = conv and user_id <> me limit 1;
  if public.ha_chat_blocked_between(me, other) then raise exception 'ما تكدر تراسل هذا المستخدم'; end if;
  update public.profiles set points = points - cost where id = me and points >= cost;
  if not found then raise exception 'نقاطك ما تكفي. تحتاج % نقطة', cost; end if;
  update public.profiles set gifts_received = gifts_received + 1, points = points + (cost / 2) where id = other;
  insert into public.ha_chat_messages(conversation_id, sender_id, kind, body, meta)
    values (conv, me, 'gift', g->>'emoji' || ' ' || (g->>'name'), jsonb_build_object('gift', g->>'id', 'emoji', g->>'emoji', 'name', g->>'name', 'cost', cost))
    returning id into mid;
  update public.ha_chat_conversations set last_message_at = now(), last_message_id = mid where id = conv;
  update public.ha_chat_members set last_read_message_id = mid where conversation_id = conv and user_id = me;
  return mid;
end $$;

-- البروفايل مع الهدايا
create or replace function public.ha_chat_profile(uid uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('id', p.id, 'name', coalesce(nullif(p.full_name,''), p.username, 'مستخدم'),
    'username', p.username, 'avatar', p.avatar_url, 'type', p.account_type, 'role', p.employee_role,
    'admin', exists (select 1 from public.app_admins a where a.user_id = p.id and a.is_active),
    'bio', p.bio, 'level', public.ha_level(p.points), 'points', p.points, 'gifts', p.gifts_received,
    'last_seen', case when p.show_last_seen then p.last_seen_at end,
    'followers', (select count(*) from public.ha_follows f where f.followee = p.id),
    'following', (select count(*) from public.ha_follows f where f.follower = p.id),
    'i_follow', exists (select 1 from public.ha_follows f where f.follower = auth.uid() and f.followee = p.id),
    'follows_me', exists (select 1 from public.ha_follows f where f.follower = p.id and f.followee = auth.uid()),
    'blocked', exists (select 1 from public.ha_chat_blocks k where k.blocker = auth.uid() and k.blocked = p.id),
    'dm', p.dm_policy)
  from public.profiles p where p.id = uid;
$$;

notify pgrst, 'reload schema';
commit;
