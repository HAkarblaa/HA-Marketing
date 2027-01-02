-- «📔 دفتري»: أموري الشخصية + مجموعات العائلة والأصدقاء (دعوة، دردشة، تقويم، قائمة، مهام بنجوم، تصويت،
-- موقع، طوارئ، أعياد ميلاد) + تذكيرات (daily.mjs كل 5 دقايق يستدعي ha_diary_tick).
begin;
set local lock_timeout = '15s';

-- ===== المجموعات =====
create table if not exists public.ha_circles (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null,
  name text not null,
  icon text not null default '🏠',
  kind text not null default 'family' check (kind in ('family', 'friends', 'other')),
  code text unique,
  chat_id uuid,
  reward text,
  created_at timestamptz not null default now()
);
create table if not exists public.ha_circle_members (
  circle_id uuid not null references public.ha_circles(id) on delete cascade,
  user_id uuid not null,
  role text not null default 'view' check (role in ('owner', 'edit', 'view')),
  status text not null default 'invited' check (status in ('invited', 'active')),
  message text,
  invited_by uuid,
  stars int not null default 0,
  share_loc boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (circle_id, user_id)
);
create index if not exists ha_circle_members_user on public.ha_circle_members(user_id);
alter table public.ha_circles enable row level security;
alter table public.ha_circle_members enable row level security;
revoke all on public.ha_circles, public.ha_circle_members from anon, authenticated;

create or replace function public.ha_circle_role(p_circle uuid) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select role from public.ha_circle_members where circle_id = p_circle and user_id = auth.uid() and status = 'active'
$$;
grant execute on function public.ha_circle_role(uuid) to authenticated;

-- ===== كل عناصر الدفتر =====
-- kind: measure, appt, med, med_log, note, fin, debt, goal, timetable, homework, shop, task, poll
create table if not exists public.ha_diary (
  id bigserial primary key,
  owner uuid not null default auth.uid(),
  kind text not null,
  title text,
  at timestamptz,
  data jsonb not null default '{}'::jsonb,
  circles uuid[] not null default '{}',
  people uuid[] not null default '{}',
  can_edit boolean not null default false,
  remind_all boolean not null default true,
  remind_min int,
  repeat text not null default 'none' check (repeat in ('none', 'daily', 'weekly', 'monthly', 'yearly')),
  done boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists ha_diary_owner on public.ha_diary(owner, kind, at desc);
create index if not exists ha_diary_circles on public.ha_diary using gin (circles);
create index if not exists ha_diary_at on public.ha_diary(at) where at is not null;
alter table public.ha_diary enable row level security;
grant select, insert, update, delete on public.ha_diary to authenticated;
grant usage, select on sequence public.ha_diary_id_seq to authenticated;

create or replace function public.ha_diary_visible(p_circles uuid[], p_people uuid[]) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select auth.uid() = any(coalesce(p_people, '{}'))
      or exists (select 1 from public.ha_circle_members m where m.user_id = auth.uid() and m.status = 'active' and m.circle_id = any(coalesce(p_circles, '{}')))
$$;
create or replace function public.ha_diary_editable(p_circles uuid[], p_people uuid[]) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select auth.uid() = any(coalesce(p_people, '{}'))
      or exists (select 1 from public.ha_circle_members m where m.user_id = auth.uid() and m.status = 'active' and m.role in ('owner', 'edit') and m.circle_id = any(coalesce(p_circles, '{}')))
$$;
grant execute on function public.ha_diary_visible(uuid[], uuid[]), public.ha_diary_editable(uuid[], uuid[]) to authenticated;

drop policy if exists d_sel on public.ha_diary;
drop policy if exists d_ins on public.ha_diary;
drop policy if exists d_upd on public.ha_diary;
drop policy if exists d_del on public.ha_diary;
create policy d_sel on public.ha_diary for select to authenticated using (owner = auth.uid() or public.ha_diary_visible(circles, people));
create policy d_ins on public.ha_diary for insert to authenticated with check (owner = auth.uid());
create policy d_upd on public.ha_diary for update to authenticated using (owner = auth.uid() or (can_edit and public.ha_diary_editable(circles, people)))
  with check (owner = auth.uid() or (can_edit and public.ha_diary_editable(circles, people)));
create policy d_del on public.ha_diary for delete to authenticated using (owner = auth.uid());

create or replace function public.ha_diary_touch() returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  if tg_op = 'UPDATE' and new.owner is distinct from old.owner then new.owner := old.owner; end if;
  return new;
end $$;
drop trigger if exists ha_diary_touch on public.ha_diary;
create trigger ha_diary_touch before insert or update on public.ha_diary for each row execute function public.ha_diary_touch();

-- أعياد الميلاد (كل واحد يحط عيد ميلاده، ويطلع لأعضاء مجموعاته)
create table if not exists public.ha_my_birthday (user_id uuid primary key, day date not null, updated_at timestamptz not null default now());
alter table public.ha_my_birthday enable row level security;
revoke all on public.ha_my_birthday from anon, authenticated;

-- آخر موقع (للمجموعات الي الشخص مفعّل بيها «وين صار»)
create table if not exists public.ha_circle_loc (user_id uuid primary key, lat double precision, lng double precision, at timestamptz not null default now());
alter table public.ha_circle_loc enable row level security;
revoke all on public.ha_circle_loc from anon, authenticated;

create table if not exists public.ha_diary_rlog (entry_id bigint not null, ref text not null, primary key (entry_id, ref), at timestamptz not null default now());
alter table public.ha_diary_rlog enable row level security;
revoke all on public.ha_diary_rlog from anon, authenticated;

-- ===== مساعدات =====
create or replace function public.ha_circle_newcode() returns text
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare a text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; c text; i int;
begin
  loop
    c := 'F';
    for i in 1..6 loop c := c || substr(a, 1 + floor(random() * length(a))::int, 1); end loop;
    exit when not exists (select 1 from public.ha_circles where code = c);
  end loop;
  return c;
end $$;
revoke all on function public.ha_circle_newcode() from public, anon, authenticated;

create or replace function public.ha_circle_say(p_circle uuid, p_body text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare c uuid; mid bigint;
begin
  select chat_id into c from public.ha_circles where id = p_circle;
  if c is null then return; end if;
  begin
    insert into public.ha_chat_messages(conversation_id, sender_id, kind, body) values (c, auth.uid(), 'text', left(p_body, 1000)) returning id into mid;
    update public.ha_chat_conversations set last_message_at = now(), last_message_id = mid where id = c;
  exception when others then null; end;
end $$;
revoke all on function public.ha_circle_say(uuid, text) from public, anon, authenticated;

create or replace function public.ha_circle_notify(p_circle uuid, p_title text, p_msg text, p_link text, p_skip_me boolean default true) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid;
begin
  for u in select user_id from public.ha_circle_members where circle_id = p_circle and status = 'active' and (not p_skip_me or user_id <> coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000')) loop
    begin insert into public.notifications(user_id, title, message, link, kind) values (u, p_title, p_msg, p_link, 'diary'); exception when others then null; end;
  end loop;
end $$;
revoke all on function public.ha_circle_notify(uuid, text, text, text, boolean) from public, anon, authenticated;

-- ===== المجموعات: إنشاء، قائمة، تفاصيل =====
create or replace function public.ha_circle_create(p_name text, p_icon text default '🏠', p_kind text default 'family') returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); c uuid; cid uuid;
begin
  if me is null then raise exception 'سجّل دخول أولاً'; end if;
  if coalesce(btrim(p_name), '') = '' then raise exception 'اكتب اسم المجموعة'; end if;
  if (select count(*) from public.ha_circles where owner = me) >= 10 then raise exception 'وصلت 10 مجموعات'; end if;
  insert into public.ha_chat_conversations(kind, title, about, created_by) values ('group', left(coalesce(p_icon, '🏠') || ' ' || btrim(p_name), 80), 'مجموعة دفتري', me) returning id into c;
  insert into public.ha_chat_members(conversation_id, user_id, role) values (c, me, 'owner');
  insert into public.ha_circles(owner, name, icon, kind, code, chat_id)
  values (me, left(btrim(p_name), 60), coalesce(nullif(p_icon, ''), '🏠'), case when p_kind in ('family', 'friends', 'other') then p_kind else 'other' end, public.ha_circle_newcode(), c)
  returning id into cid;
  insert into public.ha_circle_members(circle_id, user_id, role, status) values (cid, me, 'owner', 'active');
  return jsonb_build_object('ok', true, 'id', cid);
end $$;
grant execute on function public.ha_circle_create(text, text, text) to authenticated;

create or replace function public.ha_circles_mine() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'circles', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'icon', c.icon, 'kind', c.kind, 'role', m.role, 'chat_id', c.chat_id,
        'members', (select count(*) from public.ha_circle_members x where x.circle_id = c.id and x.status = 'active'),
        'avatars', (select jsonb_agg(coalesce(p.full_name, p.username)) from (select user_id from public.ha_circle_members x where x.circle_id = c.id and x.status = 'active' limit 5) y join public.profiles p on p.id = y.user_id)
      ) order by c.created_at) from public.ha_circles c join public.ha_circle_members m on m.circle_id = c.id and m.user_id = auth.uid() and m.status = 'active'), '[]'::jsonb),
    'invites', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'icon', c.icon, 'role', m.role, 'message', m.message,
        'from', (select coalesce(full_name, username) from public.profiles where id = m.invited_by),
        'members', (select count(*) from public.ha_circle_members x where x.circle_id = c.id and x.status = 'active')))
      from public.ha_circles c join public.ha_circle_members m on m.circle_id = c.id and m.user_id = auth.uid() and m.status = 'invited'), '[]'::jsonb))
$$;
grant execute on function public.ha_circles_mine() to authenticated;

create or replace function public.ha_circle_get(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare c record; r text := public.ha_circle_role(p_id);
begin
  if r is null then return jsonb_build_object('error', 'مو عضو'); end if;
  select * into c from public.ha_circles where id = p_id;
  return jsonb_build_object('id', c.id, 'name', c.name, 'icon', c.icon, 'kind', c.kind, 'chat_id', c.chat_id, 'reward', c.reward, 'role', r, 'me', auth.uid(),
    'code', case when r in ('owner', 'edit') then c.code end,
    'members', coalesce((select jsonb_agg(jsonb_build_object('user_id', m.user_id, 'name', coalesce(p.full_name, p.username), 'username', p.username, 'avatar', p.avatar_url,
        'role', m.role, 'status', m.status, 'stars', m.stars, 'share_loc', m.share_loc,
        'loc', case when m.share_loc and m.status = 'active' then (select jsonb_build_object('lat', l.lat, 'lng', l.lng, 'at', l.at) from public.ha_circle_loc l where l.user_id = m.user_id) end,
        'birthday', (select to_char(b.day, 'MM-DD') from public.ha_my_birthday b where b.user_id = m.user_id and m.status = 'active')
      ) order by (m.role = 'owner') desc, m.created_at) from public.ha_circle_members m left join public.profiles p on p.id = m.user_id where m.circle_id = p_id), '[]'::jsonb));
end $$;
grant execute on function public.ha_circle_get(uuid) to authenticated;

-- ===== الدعوة =====
create or replace function public.ha_circle_invite(p_id uuid, p_users text[], p_role text default 'view', p_message text default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); c record; t text; u uuid; n int := 0; bad text[] := '{}'; nm text; conv uuid;
begin
  if public.ha_circle_role(p_id) not in ('owner', 'edit') then raise exception 'ما عندك صلاحية تدعو'; end if;
  select * into c from public.ha_circles where id = p_id;
  select coalesce(full_name, username) into nm from public.profiles where id = me;
  foreach t in array coalesce(p_users, '{}') loop
    t := btrim(t); if t = '' then continue; end if;
    select id into u from public.profiles where lower(username) = lower(ltrim(t, '@')) or (public.ha_chat_norm_phone(t) is not null and length(public.ha_chat_norm_phone(t)) >= 11 and public.ha_chat_norm_phone(phone) = public.ha_chat_norm_phone(t)) limit 1;
    if u is null or u = me then bad := bad || t; continue; end if;
    if exists (select 1 from public.ha_circle_members where circle_id = p_id and user_id = u and status = 'active') then continue; end if;
    insert into public.ha_circle_members(circle_id, user_id, role, status, message, invited_by)
    values (p_id, u, case when p_role in ('edit', 'view') then p_role else 'view' end, 'invited', left(p_message, 300), me)
    on conflict (circle_id, user_id) do update set role = excluded.role, message = excluded.message, invited_by = me, created_at = now();
    begin
      insert into public.notifications(user_id, title, message, link, kind)
      values (u, '💌 ' || nm || ' يدعوك لـ«' || c.name || '»', coalesce(nullif(btrim(p_message), ''), 'انضم لمجموعة دفتري'), 'diary.html#invites', 'diary');
    exception when others then null; end;
    begin
      conv := public.ha_chat_open_direct(u);
      perform public.ha_chat_send(conv, 'text', '💌 دعوتك لمجموعة ' || c.icon || ' «' || c.name || '» بدفتري' || coalesce(E'\n' || nullif(btrim(p_message), ''), '') || E'\nافتح «📔 دفتري» ووافق على الدعوة.', '{}'::jsonb, null);
    exception when others then null; end;
    n := n + 1;
  end loop;
  return jsonb_build_object('ok', true, 'sent', n, 'not_found', bad);
end $$;
grant execute on function public.ha_circle_invite(uuid, text[], text, text) to authenticated;

create or replace function public.ha_circle_answer(p_id uuid, p_accept boolean) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); c record; nm text;
begin
  select * into c from public.ha_circles where id = p_id;
  if not exists (select 1 from public.ha_circle_members where circle_id = p_id and user_id = me and status = 'invited') then return jsonb_build_object('error', 'ماكو دعوة'); end if;
  if not coalesce(p_accept, false) then
    delete from public.ha_circle_members where circle_id = p_id and user_id = me;
    return jsonb_build_object('ok', true);
  end if;
  update public.ha_circle_members set status = 'active' where circle_id = p_id and user_id = me;
  if c.chat_id is not null then insert into public.ha_chat_members(conversation_id, user_id, role) values (c.chat_id, me, 'member') on conflict do nothing; end if;
  select coalesce(full_name, username) into nm from public.profiles where id = me;
  perform public.ha_circle_say(p_id, '👋 ' || nm || ' انضم للمجموعة');
  return jsonb_build_object('ok', true, 'id', p_id);
end $$;
grant execute on function public.ha_circle_answer(uuid, boolean) to authenticated;

-- انضمام بكود العائلة (F…): الي يدخل بالكود يصير عضو «يشوف بس»
create or replace function public.ha_circle_join(p_code text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); c record; nm text;
begin
  if me is null then return jsonb_build_object('why', 'login'); end if;
  select * into c from public.ha_circles where code = upper(btrim(p_code));
  if not found then return jsonb_build_object('error', 'الكود غلط'); end if;
  if exists (select 1 from public.ha_circle_members where circle_id = c.id and user_id = me and status = 'active') then return jsonb_build_object('ok', true, 'already', true, 'id', c.id); end if;
  insert into public.ha_circle_members(circle_id, user_id, role, status) values (c.id, me, 'view', 'active')
  on conflict (circle_id, user_id) do update set status = 'active';
  if c.chat_id is not null then insert into public.ha_chat_members(conversation_id, user_id, role) values (c.chat_id, me, 'member') on conflict do nothing; end if;
  select coalesce(full_name, username) into nm from public.profiles where id = me;
  perform public.ha_circle_say(c.id, '👋 ' || nm || ' انضم بالكود');
  return jsonb_build_object('ok', true, 'id', c.id, 'name', c.name);
end $$;
grant execute on function public.ha_circle_join(text) to authenticated;

create or replace function public.ha_circle_code_info(p_code text) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('type', 'circle', 'name', c.name, 'icon', c.icon, 'owner', (select coalesce(full_name, username) from public.profiles where id = c.owner),
    'members', (select count(*) from public.ha_circle_members m where m.circle_id = c.id and m.status = 'active'))
  from public.ha_circles c where c.code = upper(btrim(p_code))
$$;
grant execute on function public.ha_circle_code_info(text) to anon, authenticated;

create or replace function public.ha_circle_member_set(p_id uuid, p_user uuid, p_role text, p_remove boolean default false) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare c record;
begin
  select * into c from public.ha_circles where id = p_id;
  if p_user = auth.uid() and p_remove then
    if c.owner = auth.uid() then raise exception 'إنت صاحب المجموعة'; end if;
    delete from public.ha_circle_members where circle_id = p_id and user_id = p_user;
    if c.chat_id is not null then delete from public.ha_chat_members where conversation_id = c.chat_id and user_id = p_user; end if;
    return jsonb_build_object('ok', true);
  end if;
  if public.ha_circle_role(p_id) <> 'owner' or p_user = c.owner then raise exception 'بس صاحب المجموعة'; end if;
  if p_remove then
    delete from public.ha_circle_members where circle_id = p_id and user_id = p_user;
    if c.chat_id is not null then delete from public.ha_chat_members where conversation_id = c.chat_id and user_id = p_user; end if;
  else
    update public.ha_circle_members set role = case when p_role in ('edit', 'view') then p_role else role end where circle_id = p_id and user_id = p_user;
  end if;
  return jsonb_build_object('ok', true);
end $$;
grant execute on function public.ha_circle_member_set(uuid, uuid, text, boolean) to authenticated;

create or replace function public.ha_circle_set_reward(p_id uuid, p_reward text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if public.ha_circle_role(p_id) not in ('owner', 'edit') then raise exception 'ما عندك صلاحية'; end if;
  update public.ha_circles set reward = left(p_reward, 200) where id = p_id;
  return jsonb_build_object('ok', true);
end $$;
grant execute on function public.ha_circle_set_reward(uuid, text) to authenticated;

-- ===== عناصر المجموعة: غرض، مهمة، تصويت، موعد =====
create or replace function public.ha_circle_post(p_id uuid, p_kind text, p_title text, p_data jsonb default '{}'::jsonb, p_at timestamptz default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare r text := public.ha_circle_role(p_id); nid bigint; nm text; msg text; asg text;
begin
  if r is null then raise exception 'مو عضو'; end if;
  if p_kind not in ('shop', 'task', 'poll', 'appt') then raise exception 'نوع غلط'; end if;
  if p_kind in ('task', 'poll', 'appt') and r = 'view' then raise exception 'صلاحيتك تشوف بس'; end if;
  if coalesce(btrim(p_title), '') = '' then raise exception 'اكتب شي'; end if;
  insert into public.ha_diary(owner, kind, title, at, data, circles, can_edit, remind_min, repeat)
  values (auth.uid(), p_kind, left(btrim(p_title), 200), p_at, coalesce(p_data, '{}'::jsonb), array[p_id], p_kind in ('shop', 'appt'),
          case when p_kind = 'appt' then coalesce((p_data->>'remind')::int, 60) end,
          case when p_kind = 'appt' and p_data->>'repeat' in ('daily', 'weekly', 'monthly', 'yearly') then p_data->>'repeat' else 'none' end)
  returning id into nid;
  select coalesce(full_name, username) into nm from public.profiles where id = auth.uid();
  if p_kind = 'task' then select coalesce(full_name, username) into asg from public.profiles where id = nullif(p_data->>'assignee', '')::uuid; end if;
  msg := case p_kind
    when 'shop' then '🛒 ' || nm || ' ضاف للقائمة: ' || p_title
    when 'task' then '✅ مهمة جديدة' || coalesce(' لـ' || asg, '') || ': ' || p_title || coalesce(' (⭐ ' || (p_data->>'stars') || ')', '')
    when 'poll' then '📊 تصويت: ' || p_title || E'\n' || (select string_agg('• ' || x, E'\n') from jsonb_array_elements_text(coalesce(p_data->'options', '[]'::jsonb)) x) || E'\nصوّت من «📔 دفتري»'
    else '📅 موعد جديد: ' || p_title || coalesce(' · ' || to_char(p_at at time zone 'Asia/Baghdad', 'YYYY-MM-DD HH24:MI'), '') end;
  perform public.ha_circle_say(p_id, msg);
  if p_kind = 'task' and nullif(p_data->>'assignee', '') is not null then
    begin insert into public.notifications(user_id, title, message, link, kind) values ((p_data->>'assignee')::uuid, '✅ عندك مهمة', p_title, 'diary.html#c=' || p_id, 'diary'); exception when others then null; end;
  end if;
  return jsonb_build_object('ok', true, 'id', nid);
end $$;
grant execute on function public.ha_circle_post(uuid, text, text, jsonb, timestamptz) to authenticated;

create or replace function public.ha_circle_toggle(p_item bigint) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare d record; cid uuid; st int; nm text;
begin
  select * into d from public.ha_diary where id = p_item;
  if not found or d.kind not in ('shop', 'task') then raise exception 'مو موجود'; end if;
  cid := d.circles[1];
  if public.ha_circle_role(cid) is null then raise exception 'مو عضو'; end if;
  if d.kind = 'task' and nullif(d.data->>'assignee', '') is not null and (d.data->>'assignee')::uuid <> auth.uid() and public.ha_circle_role(cid) = 'view' then raise exception 'مو مهمتك'; end if;
  update public.ha_diary set done = not done where id = p_item;
  if d.kind = 'task' and not d.done then
    st := greatest(0, least(100, coalesce((d.data->>'stars')::int, 1)));
    update public.ha_circle_members set stars = stars + st where circle_id = cid and user_id = coalesce(nullif(d.data->>'assignee', '')::uuid, auth.uid());
    select coalesce(full_name, username) into nm from public.profiles where id = auth.uid();
    perform public.ha_circle_say(cid, '🌟 ' || nm || ' خلّص: ' || d.title || ' (+' || st || ' ⭐)');
  elsif d.kind = 'task' and d.done then
    st := greatest(0, least(100, coalesce((d.data->>'stars')::int, 1)));
    update public.ha_circle_members set stars = greatest(0, stars - st) where circle_id = cid and user_id = coalesce(nullif(d.data->>'assignee', '')::uuid, auth.uid());
  end if;
  return jsonb_build_object('ok', true);
end $$;
grant execute on function public.ha_circle_toggle(bigint) to authenticated;

create or replace function public.ha_circle_vote(p_item bigint, p_option int) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare d record;
begin
  select * into d from public.ha_diary where id = p_item and kind = 'poll';
  if not found or public.ha_circle_role(d.circles[1]) is null then raise exception 'مو موجود'; end if;
  if p_option < 0 or p_option >= jsonb_array_length(coalesce(d.data->'options', '[]'::jsonb)) then raise exception 'خيار غلط'; end if;
  update public.ha_diary set data = jsonb_set(data, '{votes}', coalesce(data->'votes', '{}'::jsonb) || jsonb_build_object(auth.uid()::text, p_option)) where id = p_item;
  return jsonb_build_object('ok', true);
end $$;
grant execute on function public.ha_circle_vote(bigint, int) to authenticated;

create or replace function public.ha_circle_reset_stars(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if public.ha_circle_role(p_id) not in ('owner', 'edit') then raise exception 'ما عندك صلاحية'; end if;
  update public.ha_circle_members set stars = 0 where circle_id = p_id;
  return jsonb_build_object('ok', true);
end $$;
grant execute on function public.ha_circle_reset_stars(uuid) to authenticated;

-- ===== الموقع والطوارئ وعيد الميلاد =====
create or replace function public.ha_circle_share_loc(p_id uuid, p_on boolean) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update public.ha_circle_members set share_loc = coalesce(p_on, false) where circle_id = p_id and user_id = auth.uid() and status = 'active';
  return jsonb_build_object('ok', true);
end $$;
grant execute on function public.ha_circle_share_loc(uuid, boolean) to authenticated;

create or replace function public.ha_circle_loc_set(p_lat double precision, p_lng double precision) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null or p_lat is null or p_lng is null then return jsonb_build_object('ok', false); end if;
  insert into public.ha_circle_loc(user_id, lat, lng, at) values (auth.uid(), p_lat, p_lng, now())
  on conflict (user_id) do update set lat = excluded.lat, lng = excluded.lng, at = now();
  return jsonb_build_object('ok', true);
end $$;
grant execute on function public.ha_circle_loc_set(double precision, double precision) to authenticated;

create or replace function public.ha_circle_sos(p_lat double precision default null, p_lng double precision default null, p_note text default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); nm text; c record; n int := 0; link text; u uuid;
begin
  if me is null then raise exception 'سجّل دخول أولاً'; end if;
  if exists (select 1 from public.ha_diary_rlog where entry_id = 0 and ref = 'sos:' || me || ':' || to_char(now(), 'YYYYMMDDHH24MI')) then return jsonb_build_object('ok', true, 'again', true); end if;
  insert into public.ha_diary_rlog(entry_id, ref) values (0, 'sos:' || me || ':' || to_char(now(), 'YYYYMMDDHH24MI')) on conflict do nothing;
  if p_lat is not null then perform public.ha_circle_loc_set(p_lat, p_lng); end if;
  select coalesce(full_name, username) into nm from public.profiles where id = me;
  link := case when p_lat is not null then 'https://www.openstreetmap.org/?mlat=' || p_lat || '&mlon=' || p_lng || '#map=17/' || p_lat || '/' || p_lng end;
  for c in select ci.* from public.ha_circles ci join public.ha_circle_members m on m.circle_id = ci.id and m.user_id = me and m.status = 'active' where ci.kind = 'family' loop
    perform public.ha_circle_say(c.id, '🆘 ' || nm || ' يحتاج مساعدة!' || coalesce(' ' || nullif(btrim(p_note), ''), '') || coalesce(E'\n📍 ' || link, ''));
    for u in select user_id from public.ha_circle_members where circle_id = c.id and status = 'active' and user_id <> me loop
      begin insert into public.notifications(user_id, title, message, link, kind) values (u, '🆘 ' || nm || ' يحتاج مساعدة', coalesce(nullif(btrim(p_note), ''), 'اضغط حتى تشوف موقعه'), coalesce(link, 'diary.html#c=' || c.id), 'sos'); exception when others then null; end;
      n := n + 1;
    end loop;
  end loop;
  return jsonb_build_object('ok', true, 'sent', n);
end $$;
grant execute on function public.ha_circle_sos(double precision, double precision, text) to authenticated;

create or replace function public.ha_my_birthday_set(p_day date) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_day is null then delete from public.ha_my_birthday where user_id = auth.uid();
  else insert into public.ha_my_birthday(user_id, day) values (auth.uid(), p_day) on conflict (user_id) do update set day = excluded.day, updated_at = now(); end if;
  return jsonb_build_object('ok', true);
end $$;
grant execute on function public.ha_my_birthday_set(date) to authenticated;

create or replace function public.ha_my_birthday_get() returns date
language sql stable security definer set search_path = public, pg_temp as $$ select day from public.ha_my_birthday where user_id = auth.uid() $$;
grant execute on function public.ha_my_birthday_get() to authenticated;

-- أعياد ميلاد أعضاء مجموعاتي
create or replace function public.ha_circle_birthdays() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(distinct jsonb_build_object('user_id', b.user_id, 'name', coalesce(p.full_name, p.username), 'md', to_char(b.day, 'MM-DD'), 'year', extract(year from b.day)::int)), '[]'::jsonb)
  from public.ha_my_birthday b join public.profiles p on p.id = b.user_id
  where b.user_id <> auth.uid() and exists (
    select 1 from public.ha_circle_members a join public.ha_circle_members o on o.circle_id = a.circle_id
    where a.user_id = auth.uid() and a.status = 'active' and o.user_id = b.user_id and o.status = 'active')
$$;
grant execute on function public.ha_circle_birthdays() to authenticated;

-- صور ألبوم المجموعة = صور دردشتها
create or replace function public.ha_circle_album(p_id uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('path', m.meta->>'path', 'at', m.created_at, 'by', (select coalesce(full_name, username) from public.profiles where id = m.sender_id)) order by m.id desc), '[]'::jsonb)
  from (select * from public.ha_chat_messages where conversation_id = (select chat_id from public.ha_circles where id = p_id) and kind = 'image' and deleted_at is null order by id desc limit 120) m
  where public.ha_circle_role(p_id) is not null
$$;
grant execute on function public.ha_circle_album(uuid) to authenticated;

-- ===== التذكيرات (كل 5 دقايق) =====
create or replace function public.ha_diary_tick() returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare d record; n int := 0; nxt timestamptz; u uuid; t text; lbl text; today date := (now() at time zone 'Asia/Baghdad')::date; tm text;
begin
  -- مواعيد وامتحانات (مع التكرار)
  for d in select * from public.ha_diary where kind = 'appt' and at is not null and not done and at > now() - interval '370 days' loop
    nxt := d.at;
    if d.repeat <> 'none' then
      while nxt < now() - interval '1 minute' loop
        nxt := nxt + case d.repeat when 'daily' then interval '1 day' when 'weekly' then interval '7 days' when 'monthly' then interval '1 month' else interval '1 year' end;
      end loop;
    end if;
    if nxt - make_interval(mins => coalesce(d.remind_min, 60)) <= now() and nxt > now() - interval '5 minutes' then
      t := 'appt:' || to_char(nxt, 'YYYYMMDDHH24MI');
      if not exists (select 1 from public.ha_diary_rlog where entry_id = d.id and ref = t) then
        insert into public.ha_diary_rlog(entry_id, ref) values (d.id, t);
        lbl := to_char(nxt at time zone 'Asia/Baghdad', 'HH24:MI');
        for u in select d.owner union select x from unnest(d.people) x union
                 select m.user_id from public.ha_circle_members m where d.remind_all and m.status = 'active' and m.circle_id = any(d.circles) loop
          begin insert into public.notifications(user_id, title, message, link, kind) values (u, '⏰ ' || d.title, 'الموعد ' || case when nxt::date = now()::date then 'اليوم ' else to_char(nxt at time zone 'Asia/Baghdad', 'YYYY-MM-DD ') end || lbl, 'diary.html#appts', 'diary'); exception when others then null; end;
          n := n + 1;
        end loop;
      end if;
    end if;
  end loop;
  -- الأدوية: كل وقت بيومه
  tm := to_char(now() at time zone 'Asia/Baghdad', 'HH24:MI');
  for d in select * from public.ha_diary where kind = 'med' and not done loop
    if (d.data->>'until') is not null and (d.data->>'until')::date < today then continue; end if;
    for t in select jsonb_array_elements_text(coalesce(d.data->'times', '[]'::jsonb)) loop
      if t <= tm and t > to_char((now() - interval '15 minutes') at time zone 'Asia/Baghdad', 'HH24:MI') then
        if not exists (select 1 from public.ha_diary_rlog where entry_id = d.id and ref = 'med:' || today || ':' || t) then
          insert into public.ha_diary_rlog(entry_id, ref) values (d.id, 'med:' || today || ':' || t);
          begin insert into public.notifications(user_id, title, message, link, kind) values (d.owner, '💊 وقت ' || d.title, coalesce(d.data->>'dose', '') || ' · ' || t, 'diary.html#meds', 'diary'); exception when others then null; end;
          n := n + 1;
        end if;
      end if;
    end loop;
  end loop;
  -- أعياد ميلاد أعضاء المجموعات: يوم قبل، الساعة 8 المسا
  if tm >= '20:00' then
    for d in select b.user_id, coalesce(p.full_name, p.username) nm from public.ha_my_birthday b join public.profiles p on p.id = b.user_id
             where to_char(b.day, 'MM-DD') = to_char(today + 1, 'MM-DD') loop
      if exists (select 1 from public.ha_diary_rlog where entry_id = 0 and ref = 'bd:' || d.user_id || ':' || today) then continue; end if;
      insert into public.ha_diary_rlog(entry_id, ref) values (0, 'bd:' || d.user_id || ':' || today);
      for u in select distinct o.user_id from public.ha_circle_members a join public.ha_circle_members o on o.circle_id = a.circle_id
               where a.user_id = d.user_id and a.status = 'active' and o.status = 'active' and o.user_id <> d.user_id loop
        begin insert into public.notifications(user_id, title, message, link, kind) values (u, '🎂 باچر عيد ميلاد ' || d.nm, 'هنّيه برسالة 💬', 'messages.html?to=' || d.user_id, 'diary'); exception when others then null; end;
        n := n + 1;
      end loop;
    end loop;
  end if;
  delete from public.ha_diary_rlog where at < now() - interval '400 days';
  return n;
end $$;
revoke all on function public.ha_diary_tick() from public, anon, authenticated;

commit;
notify pgrst, 'reload schema';
