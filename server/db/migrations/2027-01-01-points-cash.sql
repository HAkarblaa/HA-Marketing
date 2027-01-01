-- النقاط والفلوس (2027-01-01): كل النقاط تتحول فلوس حسب قواعد يحددها الأدمن الرئيسي.
-- لكل نشاط: نقاطه، حده اليومي، كم يوم حتى تثبت، ويتحول فلوس لو لا. سعر النقاط والنصوص كلها قابلة للتعديل.
-- دفتر النقاط ha_points_ledger يسجل كل تغيير بنقاط الحساب (trigger على profiles.points) + مكافآت الدعوات.
-- النقاط القديمة تبقى وتنحسب (قيد legacy ثابت من هسة). يعتمد على 2027-01-01-referral-cash.sql.
begin;
set local lock_timeout = '15s';

create table if not exists public.ha_points_settings (
  id int primary key default 1 check (id = 1),
  rate int not null default 500 check (rate between 0 and 1000000),          -- دينار لكل rate_per نقطة
  rate_per int not null default 1000 check (rate_per between 1 and 1000000),
  min_withdraw int not null default 2000 check (min_withdraw >= 0),
  enabled boolean not null default true,
  min_account_days int not null default 30 check (min_account_days between 0 and 3650),
  min_active_days int not null default 15 check (min_active_days between 0 and 30),
  require_verified boolean not null default true,
  home_title text not null default 'ادعُ صديق واربح',
  home_text text not null default 'كل دعوة {invite} نقطة، كل {per} نقطة = {rate} دينار 💰',
  page_title text not null default 'نقاطك تتحول فلوس حقيقية 💰',
  terms text not null default E'النقاط تثبت بعد المدة المحددة لكل نشاط.\nلازم يكون عمر حسابك {days} يوم على الأقل، وتفتح التطبيق {active} يوم من آخر 30 يوم.\nكل {per} نقطة = {rate} دينار، وأقل سحب {min} نقطة.\nالفلوس توصلك على سوبر كي، ماستر كارد، زين كاش، أو رصيد زين / آسيا.\nكل طلب سحب ينراجع قبل الدفع.\nإذا صار غش النقاط تنراجع، والحساب ما ينحذف.\nالأسعار والشروط ممكن تتغير.',
  updated_at timestamptz not null default now()
);
insert into public.ha_points_settings(id) values (1) on conflict do nothing;
-- ناخذ القيم الحالية من إعدادات الدعوات
update public.ha_points_settings p set rate = r.iqd_per_1000, min_withdraw = r.min_points, enabled = r.enabled
  from public.ha_ref_settings r where r.id = 1 and p.updated_at > now() - interval '1 minute';

create table if not exists public.ha_points_rules (
  key text primary key,
  grp text not null default 'activity' check (grp in ('activity', 'games', 'invite', 'system')),
  icon text not null default '⭐',
  label text not null,
  note text,
  points int not null default 0,           -- النقاط لكل مرة (0 = طافي)
  base int not null default 1,             -- القيمة الأصلية بالكود (للتحويل)
  daily_cap int,                           -- حد يومي (null = بدون)
  confirm_days int not null default 14 check (confirm_days between 0 and 365),
  cash boolean not null default true,
  editable boolean not null default true,  -- false = النقاط محددة باللعبة (بس الثبات والفلوس يتغيرن)
  sort int not null default 0
);
alter table public.ha_points_rules enable row level security;
drop policy if exists ha_points_rules_read on public.ha_points_rules;
create policy ha_points_rules_read on public.ha_points_rules for select using (true);
grant select on public.ha_points_rules to anon, authenticated;

insert into public.ha_points_rules(key, grp, icon, label, note, points, base, daily_cap, confirm_days, cash, editable, sort) values
  ('daily',        'activity', '📅', 'فتح التطبيق', 'مرة باليوم', 2, 2, 2, 30, true, true, 1),
  ('message',      'activity', '💬', 'رسالة', null, 1, 1, 40, 30, false, true, 2),
  ('story',        'activity', '📸', 'ستوري', null, 5, 5, 15, 30, false, true, 3),
  ('followed',     'activity', '👤', 'متابع جديد', null, 2, 2, 40, 30, false, true, 4),
  ('study',        'activity', '⏱️', 'دراسة بالمؤقت', 'كل 5 دقايق', 1, 1, 60, 14, true, true, 5),
  ('quiz',         'activity', '❓', 'جواب صح ببنك الأسئلة', null, 1, 1, 30, 14, true, true, 6),
  ('flash',        'activity', '🧠', 'بطاقات الحفظ', null, 1, 1, 20, 14, true, true, 7),
  ('game_win',     'games',    '❌', 'فوز XO بالدردشة', null, 5, 5, 30, 14, false, true, 8),
  ('mission',      'games',    '🎯', 'المهام اليومية', 'حسب المهمة', 0, 0, null, 14, true, false, 9),
  ('wheel',        'games',    '🎡', 'العجلة', 'حسب الحظ', 0, 0, null, 30, false, false, 10),
  ('league',       'games',    '🏆', 'الدوري الأسبوعي', 'حسب المركز', 0, 0, null, 7, true, false, 11),
  ('tournament',   'games',    '🏟️', 'البطولات', 'حسب المركز', 0, 0, null, 7, true, false, 12),
  ('gift_recv',    'games',    '💖', 'هدية توصلك', 'نص قيمتها', 0, 0, null, 30, false, false, 13),
  ('gift_spend',   'system',   '🌹', 'هدية تدزها', 'تنقص من النقاط', 0, 0, null, 0, true, false, 14),
  ('invite_gift',  'invite',   '🎁', 'هدية الصديق الجديد', 'مرة وحدة', 50, 50, null, 30, true, true, 20),
  ('invite_signup','invite',   '👤', 'صديق سجّل وفعّل حسابه', null, 50, 50, null, 30, true, true, 21),
  ('invite_shop',  'invite',   '🏪', 'صديق فتح محل وانقبل', null, 200, 200, null, 60, true, true, 22),
  ('invite_driver','invite',   '🚕', 'صديق صار سائق وانقبل', null, 150, 150, null, 60, true, true, 23),
  ('invite_provider','invite', '🛠️', 'صديق صار مقدّم خدمة', null, 150, 150, null, 60, true, true, 24),
  ('invite_teacher','invite',  '👨‍🏫', 'صديق صار مدرّس', null, 150, 150, null, 60, true, true, 25),
  ('legacy',       'system',   '🗂️', 'نقاطك قبل النظام', null, 0, 0, null, 0, true, false, 90),
  ('other',        'system',   '✳️', 'أخرى', 'تعديل من الإدارة', 0, 0, null, 0, false, false, 91),
  ('withdraw',     'system',   '💸', 'سحب', null, 0, 0, null, 0, true, false, 92)
on conflict (key) do nothing;

create table if not exists public.ha_points_ledger (
  id bigserial primary key,
  user_id uuid not null,
  rule text not null,
  points int not null,
  ref text,
  status text not null default 'ok' check (status in ('ok', 'void')),
  created_at timestamptz not null default now(),
  matures_at timestamptz not null default now()
);
create index if not exists ha_points_ledger_user on public.ha_points_ledger(user_id, created_at desc);
create unique index if not exists ha_points_ledger_ref on public.ha_points_ledger(rule, ref) where ref is not null;
alter table public.ha_points_ledger enable row level security;
drop policy if exists ha_points_ledger_own on public.ha_points_ledger;
create policy ha_points_ledger_own on public.ha_points_ledger for select to authenticated using (user_id = auth.uid());
grant select on public.ha_points_ledger to authenticated;

do $$ begin
  if to_regproc('public.ha_audit_trg') is not null then
    execute 'drop trigger if exists ha_audit on public.ha_points_settings';
    execute 'create trigger ha_audit after update on public.ha_points_settings for each row execute function public.ha_audit_trg(''all'')';
    execute 'drop trigger if exists ha_audit on public.ha_points_rules';
    execute 'create trigger ha_audit after insert or update or delete on public.ha_points_rules for each row execute function public.ha_audit_trg(''all'')';
  end if;
end $$;

-- ===== النقاط القديمة تبقى (مرة وحدة) =====
insert into public.ha_points_ledger(user_id, rule, points, ref, created_at, matures_at)
  select id, 'legacy', points, 'legacy', now(), now() from public.profiles where coalesce(points, 0) > 0
  on conflict do nothing;
-- نقاط الدعوات المحسوبة قبل (ما كانت بنقاط الحساب)
insert into public.ha_points_ledger(user_id, rule, points, ref, created_at, matures_at)
  select inviter, 'invite_signup', cash_points, 'inv:' || invitee, coalesce(credited_at, now()), coalesce(credited_at, now())
  from public.ha_referrals where status = 'credited' and cash_points > 0
  on conflict do nothing;

-- ===== كل تغيير بنقاط الحساب ينكتب بالدفتر =====
create or replace function public.ha_pts_on_change() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare d int := coalesce(new.points, 0) - coalesce(old.points, 0); k text := coalesce(nullif(current_setting('ha.pr', true), ''), 'other'); cd int;
begin
  if d = 0 then return new; end if;
  select confirm_days into cd from public.ha_points_rules where key = k;
  if not found then k := 'other'; cd := 0; end if;
  insert into public.ha_points_ledger(user_id, rule, points, matures_at)
    values (new.id, k, d, now() + make_interval(days => case when d < 0 then 0 else coalesce(cd, 0) end));
  return new;
end $$;
drop trigger if exists ha_pts_on_change on public.profiles;
create trigger ha_pts_on_change after update of points on public.profiles for each row
  when (coalesce(new.points, 0) is distinct from coalesce(old.points, 0)) execute function public.ha_pts_on_change();

-- النقاط العامة تمر من هنا: القاعدة تحدد النقاط والحد اليومي
create or replace function public.ha_points_add(uid uuid, p_reason text, p_points int, p_daily_cap int) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare got int; r public.ha_points_rules; pts int := p_points; cap int := p_daily_cap;
begin
  if uid is null then return; end if;
  select * into r from public.ha_points_rules where key = p_reason;
  if found and r.editable then
    if r.points <= 0 then return; end if;
    pts := greatest(1, round(p_points::numeric * r.points / greatest(r.base, 1)))::int;
    cap := coalesce(r.daily_cap, 1000000);
  end if;
  insert into public.ha_points_daily(user_id, day, reason, n) values (uid, current_date, p_reason, 0) on conflict do nothing;
  update public.ha_points_daily set n = n + pts where user_id = uid and day = current_date and reason = p_reason and n + pts <= cap
    returning n into got;
  if got is not null then
    perform set_config('ha.pr', p_reason, true);
    update public.profiles set points = points + pts where id = uid;
  end if;
end $$;
revoke all on function public.ha_points_add(uuid, text, int, int) from public, anon, authenticated;

-- الدوال اللي تزيد النقاط مباشرة: نعلّمها شنو السبب
do $$
declare f record; src text;
begin
  for f in select * from (values
      ('ha_mission_claim(text)', 'update public.profiles set points = points +', 'mission'),
      ('ha_wheel_spin()', 'update public.profiles set points = points +', 'wheel'),
      ('ha_league_award_due()', 'update public.profiles set points = points +', 'league'),
      ('ha_tm_advance(bigint)', 'update public.profiles set points = points +', 'tournament'),
      ('ha_send_gift(uuid,text)', 'update public.profiles set points = points - cost', 'gift_spend'),
      ('ha_send_gift(uuid,text)', 'update public.profiles set gifts_received', 'gift_recv'),
      ('ha_ref_claim(text)', 'update public.profiles set points = coalesce(points, 0) + 50', 'invite_gift')
    ) as t(fn, pat, reason) loop
    begin
      src := pg_get_functiondef(('public.' || f.fn)::regprocedure);
    exception when others then continue; end;
    if position('ha.pr'',''' || f.reason in src) > 0 then continue; end if;
    if position(f.pat in src) = 0 then continue; end if;
    src := replace(src, f.pat, 'perform set_config(''ha.pr'',''' || f.reason || ''',true); ' || f.pat);
    execute src;
  end loop;
end $$;

-- ===== الحالة: جاهزة / تنتظر / للألعاب بس =====
create or replace function public.ha_pts_state(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare s public.ha_points_settings; ready bigint; pend bigint; game bigint; wd bigint; age int; act int; ver boolean; nxt timestamptz;
begin
  select * into s from public.ha_points_settings where id = 1;
  select coalesce(sum(l.points) filter (where r.cash and l.matures_at <= now()), 0),
         coalesce(sum(l.points) filter (where r.cash and l.matures_at > now()), 0),
         coalesce(sum(l.points) filter (where not coalesce(r.cash, false)), 0),
         min(l.matures_at) filter (where r.cash and l.matures_at > now())
    into ready, pend, game, nxt
    from public.ha_points_ledger l left join public.ha_points_rules r on r.key = l.rule
   where l.user_id = p_user and l.status = 'ok' and l.rule <> 'withdraw';
  select coalesce(sum(points), 0) into wd from public.ha_ref_payouts where user_id = p_user and status in ('pending', 'paid');
  select greatest(0, extract(day from now() - created_at))::int into age from auth.users where id = p_user;
  begin
    select count(distinct (started_at at time zone 'Asia/Baghdad')::date)::int into act from public.ha_activity_chunks where user_id = p_user and started_at > now() - interval '30 days';
  exception when others then act := null; end;
  if act is null or act = 0 then
    select count(distinct (created_at at time zone 'Asia/Baghdad')::date)::int into act from public.ha_points_ledger where user_id = p_user and created_at > now() - interval '30 days';
  end if;
  ver := not exists (select 1 from public.ha_signup_codes where user_id = p_user and status <> 'verified');
  return jsonb_build_object('ready', greatest(0, ready - wd), 'pending', pend, 'game', game, 'withdrawn', wd,
    'total', greatest(0, ready - wd) + pend + game, 'next', nxt,
    'age', coalesce(age, 0), 'active', coalesce(act, 0), 'verified', ver,
    'age_ok', coalesce(age, 0) >= s.min_account_days, 'active_ok', coalesce(act, 0) >= s.min_active_days, 'verified_ok', ver or not s.require_verified);
end $$;
revoke all on function public.ha_pts_state(uuid) from public, anon, authenticated;

-- نصوص فيها {rate} {per} {min} {days} {active} {invite}
create or replace function public.ha_pts_fill(p text) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select replace(replace(replace(replace(replace(replace(coalesce(p, ''),
    '{rate}', s.rate::text), '{per}', s.rate_per::text), '{min}', s.min_withdraw::text),
    '{days}', s.min_account_days::text), '{active}', s.min_active_days::text),
    '{invite}', coalesce((select points::text from public.ha_points_rules where key = 'invite_signup'), '0'))
  from public.ha_points_settings s where s.id = 1
$$;

-- للكل (حتى الواجهة الرئيسية بدون تسجيل)
create or replace function public.ha_points_public() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('rate', s.rate, 'per', s.rate_per, 'min', s.min_withdraw, 'enabled', s.enabled,
    'home_title', public.ha_pts_fill(s.home_title), 'home_text', public.ha_pts_fill(s.home_text),
    'page_title', public.ha_pts_fill(s.page_title), 'terms', public.ha_pts_fill(s.terms),
    'invite', (select points from public.ha_points_rules where key = 'invite_signup'))
  from public.ha_points_settings s where s.id = 1
$$;
grant execute on function public.ha_points_public() to anon, authenticated;

create or replace function public.ha_my_points() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'سجّل دخول أولاً'; end if;
  return public.ha_points_public() || jsonb_build_object(
    'state', public.ha_pts_state(me),
    'min_account_days', (select min_account_days from public.ha_points_settings where id = 1),
    'min_active_days', (select min_active_days from public.ha_points_settings where id = 1),
    'rules', coalesce((select jsonb_agg(jsonb_build_object('key', key, 'grp', grp, 'icon', icon, 'label', label, 'note', note, 'points', points, 'cap', daily_cap, 'days', confirm_days, 'cash', cash, 'editable', editable) order by sort)
       from public.ha_points_rules where grp <> 'system' and (points > 0 or not editable)), '[]'::jsonb),
    'recent', coalesce((select jsonb_agg(jsonb_build_object('rule', l.rule, 'label', coalesce(r.label, l.rule), 'icon', coalesce(r.icon, '⭐'), 'points', l.points, 'at', l.created_at,
        'ready', l.matures_at <= now(), 'matures', l.matures_at, 'cash', coalesce(r.cash, false)) order by l.created_at desc)
       from (select * from public.ha_points_ledger where user_id = me and status = 'ok' order by created_at desc limit 30) l left join public.ha_points_rules r on r.key = l.rule), '[]'::jsonb));
end $$;
grant execute on function public.ha_my_points() to authenticated;

-- ===== الدعوات: مكافآت حسب نوع الصديق =====
create or replace function public.ha_pts_invite_bonus(p_invitee uuid, p_rule text, p_ref text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare inv uuid; r public.ha_points_rules; nm text; rid bigint;
begin
  select inviter into inv from public.ha_referrals where invitee = p_invitee and status in ('pending', 'credited');
  if inv is null then return false; end if;
  select * into r from public.ha_points_rules where key = p_rule;
  if not found or r.points <= 0 then return false; end if;
  insert into public.ha_points_ledger(user_id, rule, points, ref, matures_at)
    values (inv, p_rule, r.points, p_ref, now() + make_interval(days => r.confirm_days))
    on conflict do nothing returning id into rid;
  if rid is null then return false; end if;
  nm := coalesce((select coalesce(full_name, username) from public.profiles where id = p_invitee), 'صديقك');
  perform public.ha_try_notify(inv, '🎉 +' || r.points || ' نقطة', nm || ': ' || r.label || '. تثبت بعد ' || r.confirm_days || ' يوم.', 'general');
  return true;
end $$;
revoke all on function public.ha_pts_invite_bonus(uuid, text, text) from public, anon, authenticated;

-- تسجيل وتفعيل الصديق
create or replace function public.ha_ref_credit(p_invitee uuid) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare r public.ha_referrals; pts int;
begin
  select * into r from public.ha_referrals where invitee = p_invitee for update;
  if not found or r.status <> 'pending' then return false; end if;
  if not exists (select 1 from public.ha_signup_codes where user_id = p_invitee and status = 'verified') then return false; end if;
  select points into pts from public.ha_points_rules where key = 'invite_signup';
  update public.ha_referrals set status = 'credited', cash_points = coalesce(pts, 0), credited_at = now() where invitee = p_invitee;
  perform public.ha_pts_invite_bonus(p_invitee, 'invite_signup', 'inv:' || p_invitee);
  return true;
end $$;
revoke all on function public.ha_ref_credit(uuid) from public, anon, authenticated;

-- موافقة الإدارة على الصديق كمحل / سائق / مقدّم خدمة / مدرّس
create or replace function public.ha_pts_role_trg() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid; ok boolean := false; k text := TG_ARGV[0];
begin
  begin
    if TG_TABLE_NAME = 'shop_businesses' then u := new.owner_user_id; ok := lower(coalesce(new.approval_status, '')) in ('approved', 'active');
    elsif TG_TABLE_NAME = 'transport_profiles' then u := new.user_id; ok := lower(coalesce(new.status, '')) in ('approved', 'active');
    elsif TG_TABLE_NAME = 'service_providers' then u := new.owner_user_id; ok := coalesce(new.is_active, false);
    elsif TG_TABLE_NAME = 'study_teachers' then u := new.user_id; ok := coalesce(new.is_approved, false);
    end if;
    if ok and u is not null then perform public.ha_pts_invite_bonus(u, k, k || ':' || u); end if;
  exception when others then null; end;
  return new;
end $$;
do $$ begin
  if to_regclass('public.shop_businesses') is not null then
    execute 'drop trigger if exists ha_pts_role on public.shop_businesses';
    execute 'create trigger ha_pts_role after insert or update on public.shop_businesses for each row execute function public.ha_pts_role_trg(''invite_shop'')';
  end if;
  if to_regclass('public.transport_profiles') is not null then
    execute 'drop trigger if exists ha_pts_role on public.transport_profiles';
    execute 'create trigger ha_pts_role after insert or update on public.transport_profiles for each row execute function public.ha_pts_role_trg(''invite_driver'')';
  end if;
  if to_regclass('public.service_providers') is not null then
    execute 'drop trigger if exists ha_pts_role on public.service_providers';
    execute 'create trigger ha_pts_role after insert or update on public.service_providers for each row execute function public.ha_pts_role_trg(''invite_provider'')';
  end if;
  if to_regclass('public.study_teachers') is not null then
    execute 'drop trigger if exists ha_pts_role on public.study_teachers';
    execute 'create trigger ha_pts_role after insert or update on public.study_teachers for each row execute function public.ha_pts_role_trg(''invite_teacher'')';
  end if;
end $$;

-- مراجعة الأدمن لصديق: يلغي/يرجّع كل مكافآته
create or replace function public.ha_admin_ref_review(p_invitee uuid, p_reject boolean) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare r public.ha_referrals; pts int;
begin
  if not coalesce(public.is_super_admin(), false) then raise exception 'Not allowed'; end if;
  select * into r from public.ha_referrals where invitee = p_invitee for update;
  if not found or r.status = 'legacy' then return false; end if;
  if p_reject then
    update public.ha_referrals set status = 'rejected', cash_points = 0, reviewed_by = auth.uid() where invitee = p_invitee;
    update public.ha_points_ledger set status = 'void' where user_id = r.inviter and ref like '%' || p_invitee::text and rule like 'invite_%';
  elsif r.status = 'rejected' then
    select points into pts from public.ha_points_rules where key = 'invite_signup';
    if exists (select 1 from public.ha_signup_codes where user_id = p_invitee and status = 'verified') then
      update public.ha_referrals set status = 'credited', cash_points = coalesce(pts, 0), credited_at = coalesce(credited_at, now()), reviewed_by = auth.uid() where invitee = p_invitee;
    else
      update public.ha_referrals set status = 'pending', reviewed_by = auth.uid() where invitee = p_invitee;
    end if;
    update public.ha_points_ledger set status = 'ok' where user_id = r.inviter and ref like '%' || p_invitee::text and rule like 'invite_%';
  end if;
  return true;
end $$;
grant execute on function public.ha_admin_ref_review(uuid, boolean) to authenticated;

-- ===== الرصيد والسحب من الدفتر =====
create or replace function public.ha_ref_balance(p_user uuid) returns int
language sql stable security definer set search_path = public, pg_temp as $$
  select (public.ha_pts_state(p_user)->>'ready')::int
$$;
revoke all on function public.ha_ref_balance(uuid) from public, anon, authenticated;

create or replace function public.ha_ref_payout_request(p_points int, p_method text, p_account text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); s public.ha_points_settings; st jsonb; bal int; amt int; acc text := btrim(coalesce(p_account, '')); nm text;
begin
  if me is null then raise exception 'سجّل دخول أولاً'; end if;
  select * into s from public.ha_points_settings where id = 1;
  if not s.enabled then raise exception 'السحب متوقف هسة'; end if;
  if p_method not in ('superkey', 'mastercard', 'zaincash', 'zain', 'asia') then raise exception 'اختار طريقة الاستلام'; end if;
  if char_length(acc) < 4 or char_length(acc) > 60 then raise exception 'اكتب الرقم صح'; end if;
  perform pg_advisory_xact_lock(hashtext('ha_ref_payout:' || me::text));
  if exists (select 1 from public.ha_ref_payouts where user_id = me and status = 'pending') then raise exception 'عندك طلب سحب ينتظر'; end if;
  st := public.ha_pts_state(me);
  if not (st->>'age_ok')::boolean then raise exception 'لازم عمر حسابك % يوم (هسة %)', s.min_account_days, st->>'age'; end if;
  if not (st->>'active_ok')::boolean then raise exception 'لازم تفتح التطبيق % يوم من آخر 30 (هسة %)', s.min_active_days, st->>'active'; end if;
  if not (st->>'verified_ok')::boolean then raise exception 'فعّل حسابك أولاً'; end if;
  bal := (st->>'ready')::int;
  if p_points is null or p_points < s.min_withdraw then raise exception 'أقل سحب % نقطة', s.min_withdraw; end if;
  if p_points > bal then raise exception 'الجاهز للسحب % نقطة بس', bal; end if;
  amt := (p_points::bigint * s.rate / s.rate_per)::int;
  insert into public.ha_ref_payouts(user_id, points, amount, method, account) values (me, p_points, amt, p_method, acc);
  select coalesce(full_name, username, phone, 'مستخدم') into nm from public.profiles where id = me;
  begin
    insert into public.notifications(user_id, title, message, link, kind)
    select a.user_id, '💸 طلب سحب نقاط', nm || ' طلب ' || amt || ' د.ع', 'admin-ref-payouts.html', 'general'
      from public.app_admins a where a.is_active and a.is_super_admin;
  exception when others then null; end;
  return jsonb_build_object('ok', true, 'amount', amt);
end $$;
grant execute on function public.ha_ref_payout_request(int, text, text) to authenticated;

-- صفحة الدعوة القديمة (ha_my_ref) تقرا من النظام الجديد
create or replace function public.ha_my_ref() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); c text; a text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; b bytea; i int; s public.ha_points_settings; st jsonb;
begin
  if me is null then raise exception 'سجّل دخول أولاً'; end if;
  select code into c from public.ha_ref_codes where user_id = me;
  while c is null loop
    b := uuid_send(gen_random_uuid()); c := '';
    for i in 0..5 loop c := c || substr(a, (get_byte(b, i) % 31) + 1, 1); end loop;
    begin insert into public.ha_ref_codes(user_id, code) values (me, c);
    exception when unique_violation then select code into c from public.ha_ref_codes where user_id = me; end;
  end loop;
  select * into s from public.ha_points_settings where id = 1;
  st := public.ha_pts_state(me);
  return jsonb_build_object('code', c,
    'count', (select count(*) from public.ha_referrals where inviter = me and status = 'credited'),
    'waiting', (select count(*) from public.ha_referrals where inviter = me and status = 'pending'),
    'points', (st->>'ready')::int, 'pending_points', (st->>'pending')::int, 'state', st,
    'per_invite', (select points from public.ha_points_rules where key = 'invite_signup'),
    'rate', (s.rate::bigint * 1000 / s.rate_per)::int, 'min', s.min_withdraw, 'enabled', s.enabled,
    'terms', public.ha_pts_fill(s.terms), 'page_title', public.ha_pts_fill(s.page_title),
    'bonus', coalesce((select jsonb_agg(jsonb_build_object('icon', icon, 'label', label, 'points', points, 'days', confirm_days) order by sort) from public.ha_points_rules where grp = 'invite' and key <> 'invite_gift' and points > 0), '[]'::jsonb),
    'pending_payout', exists (select 1 from public.ha_ref_payouts where user_id = me and status = 'pending'),
    'friends', coalesce((select jsonb_agg(jsonb_build_object('name', coalesce(p.full_name, p.username, 'صديق'), 'at', r.created_at, 'status', r.status,
        'pts', coalesce((select sum(l.points) from public.ha_points_ledger l where l.user_id = me and l.status = 'ok' and l.rule like 'invite_%' and l.ref like '%' || r.invitee::text), 0),
        'tags', coalesce((select jsonb_agg(jsonb_build_object('label', ru.label, 'icon', ru.icon, 'points', l.points, 'ready', l.matures_at <= now())) from public.ha_points_ledger l join public.ha_points_rules ru on ru.key = l.rule where l.user_id = me and l.status = 'ok' and l.rule like 'invite_%' and l.ref like '%' || r.invitee::text), '[]'::jsonb)) order by r.created_at desc)
       from (select * from public.ha_referrals where inviter = me order by created_at desc limit 50) r left join public.profiles p on p.id = r.invitee), '[]'::jsonb),
    'payouts', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'points', points, 'amount', amount, 'method', method, 'status', status, 'at', created_at, 'note', note) order by created_at desc)
       from (select * from public.ha_ref_payouts where user_id = me order by created_at desc limit 10) x), '[]'::jsonb));
end $$;
grant execute on function public.ha_my_ref() to authenticated;

-- ===== الأدمن =====
create or replace function public.ha_admin_points_get() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare s public.ha_points_settings; tot bigint; rdy bigint; wd bigint;
begin
  if not coalesce(public.is_super_admin(), false) then raise exception 'Not allowed'; end if;
  select * into s from public.ha_points_settings where id = 1;
  select coalesce(sum(l.points) filter (where r.cash), 0), coalesce(sum(l.points) filter (where r.cash and l.matures_at <= now()), 0)
    into tot, rdy from public.ha_points_ledger l left join public.ha_points_rules r on r.key = l.rule where l.status = 'ok';
  select coalesce(sum(points), 0) into wd from public.ha_ref_payouts where status in ('pending', 'paid');
  return jsonb_build_object('settings', to_jsonb(s),
    'rules', coalesce((select jsonb_agg(to_jsonb(r) order by r.sort) from public.ha_points_rules r where r.key not in ('withdraw')), '[]'::jsonb),
    'stats', jsonb_build_object('cash_points', tot - wd, 'ready', greatest(0, rdy - wd), 'value', ((tot - wd) * s.rate / s.rate_per),
      'ready_value', (greatest(0, rdy - wd) * s.rate / s.rate_per),
      'pending_payouts', (select count(*) from public.ha_ref_payouts where status = 'pending'),
      'paid', (select coalesce(sum(amount), 0) from public.ha_ref_payouts where status = 'paid'),
      'last30', (select jsonb_agg(jsonb_build_object('rule', k, 'points', n) order by n desc) from (select l.rule k, sum(l.points) n from public.ha_points_ledger l where l.created_at > now() - interval '30 days' and l.status = 'ok' and l.points > 0 group by 1) x)));
end $$;
grant execute on function public.ha_admin_points_get() to authenticated;

create or replace function public.ha_admin_points_settings(p jsonb) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not coalesce(public.is_super_admin(), false) then raise exception 'Not allowed'; end if;
  update public.ha_points_settings set
    rate = coalesce((p->>'rate')::int, rate), rate_per = coalesce(nullif((p->>'rate_per')::int, 0), rate_per),
    min_withdraw = coalesce((p->>'min_withdraw')::int, min_withdraw), enabled = coalesce((p->>'enabled')::boolean, enabled),
    min_account_days = coalesce((p->>'min_account_days')::int, min_account_days), min_active_days = coalesce((p->>'min_active_days')::int, min_active_days),
    require_verified = coalesce((p->>'require_verified')::boolean, require_verified),
    home_title = coalesce(left(p->>'home_title', 80), home_title), home_text = coalesce(left(p->>'home_text', 200), home_text),
    page_title = coalesce(left(p->>'page_title', 120), page_title), terms = coalesce(left(p->>'terms', 3000), terms),
    updated_at = now() where id = 1;
  -- إعدادات الدعوات القديمة تمشي ويّاه
  update public.ha_ref_settings set iqd_per_1000 = (select (rate::bigint * 1000 / rate_per)::int from public.ha_points_settings where id = 1),
    min_points = (select min_withdraw from public.ha_points_settings where id = 1), enabled = (select enabled from public.ha_points_settings where id = 1),
    per_invite = coalesce((select points from public.ha_points_rules where key = 'invite_signup'), per_invite) where id = 1;
  return true;
end $$;
grant execute on function public.ha_admin_points_settings(jsonb) to authenticated;

create or replace function public.ha_admin_points_rule(p_key text, p_points int, p_cap int, p_days int, p_cash boolean, p_label text default null) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not coalesce(public.is_super_admin(), false) then raise exception 'Not allowed'; end if;
  update public.ha_points_rules set
    points = case when editable then greatest(0, coalesce(p_points, points)) else points end,
    daily_cap = case when editable then case when p_cap is null or p_cap <= 0 then null else p_cap end else daily_cap end,
    confirm_days = greatest(0, least(365, coalesce(p_days, confirm_days))), cash = coalesce(p_cash, cash),
    label = coalesce(nullif(btrim(coalesce(p_label, '')), ''), label)
  where key = p_key;
  if p_key = 'invite_signup' then update public.ha_ref_settings set per_invite = greatest(0, coalesce(p_points, per_invite)) where id = 1; end if;
  return found;
end $$;
grant execute on function public.ha_admin_points_rule(text, int, int, int, boolean, text) to authenticated;

commit;
notify pgrst, 'reload schema';
