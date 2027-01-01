-- صديق صار سائق / مقدّم خدمة / صاحب متجر (2027-01-01):
-- مكافأة الداعي ما توصل فوراً: لازم الصديق يستمر يستخدم التطبيق عدد أيام (work_days) وينجز عدد طلبات (work_jobs).
-- وكل طلب يكمله الصديق (رحلة، خدمة، طلب متجر) يعطي الداعي نقاط (قاعدة invite_job) خلال work_job_days يوم من قبوله.
-- كل الأرقام والنصوص يكتبها الأدمن الرئيسي من admin-points.html. يعتمد على 2027-01-01-points-cash.sql.
begin;
set local lock_timeout = '15s';

alter table public.ha_points_settings add column if not exists work_days int not null default 7 check (work_days between 0 and 365);
alter table public.ha_points_settings add column if not exists work_jobs int not null default 3 check (work_jobs between 0 and 1000);
alter table public.ha_points_settings add column if not exists work_job_days int not null default 90 check (work_job_days between 0 and 3650);

insert into public.ha_points_rules(key, grp, icon, label, note, points, base, daily_cap, confirm_days, cash, editable, sort) values
  ('invite_job', 'invite', '✅', 'صديقك الشغيل أنجز طلب', 'كل رحلة أو خدمة أو طلب متجر يكمله، أول {wjobdays} يوم', 10, 10, 50, 14, true, true, 26)
on conflict (key) do nothing;
update public.ha_points_rules set note = 'يستمر {wdays} أيام وينجز {wjobs} طلبات'
  where key in ('invite_shop', 'invite_driver', 'invite_provider') and note is null;

-- النصوص: {wdays} {wjobs} {wjobdays} فوق الموجودة
create or replace function public.ha_pts_fill(p text) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select replace(replace(replace(replace(replace(replace(replace(replace(replace(coalesce(p, ''),
    '{rate}', s.rate::text), '{per}', s.rate_per::text), '{min}', s.min_withdraw::text),
    '{days}', s.min_account_days::text), '{active}', s.min_active_days::text),
    '{invite}', coalesce((select points::text from public.ha_points_rules where key = 'invite_signup'), '0')),
    '{wdays}', s.work_days::text), '{wjobs}', s.work_jobs::text), '{wjobdays}', s.work_job_days::text)
  from public.ha_points_settings s where s.id = 1
$$;

create table if not exists public.ha_pts_work_pending (
  invitee uuid not null,
  rule text not null,
  approved_at timestamptz not null default now(),
  awarded_at timestamptz,
  primary key (invitee, rule)
);
alter table public.ha_pts_work_pending enable row level security;

-- طلبات الصديق المنجزة من تاريخ معيّن
create or replace function public.ha_pts_work_jobs(p_user uuid, p_since timestamptz) returns int
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare n int := 0; x int;
begin
  begin select count(*) into x from public.ha_ride_earnings where driver_id = p_user and finished_at >= p_since; n := n + coalesce(x, 0);
  exception when others then null; end;
  begin select count(*) into x from public.service_requests where provider_id = p_user and status = 'completed' and updated_at >= p_since; n := n + coalesce(x, 0);
  exception when others then null; end;
  begin select count(distinct o.id) into x from public.shop_orders o join public.shop_order_items i on i.order_id = o.id
     where i.seller_user_id = p_user and o.status in ('delivered', 'completed') and o.created_at >= p_since; n := n + coalesce(x, 0);
  exception when others then null; end;
  return n;
end $$;
revoke all on function public.ha_pts_work_jobs(uuid, timestamptz) from public, anon, authenticated;

-- أيام استخدام الصديق للتطبيق من تاريخ معيّن
create or replace function public.ha_pts_work_active(p_user uuid, p_since timestamptz) returns int
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare n int := 0;
begin
  begin
    select count(distinct (started_at at time zone 'Asia/Baghdad')::date)::int into n from public.ha_activity_chunks where user_id = p_user and started_at >= p_since;
  exception when others then n := 0; end;
  if coalesce(n, 0) = 0 then
    select count(distinct (created_at at time zone 'Asia/Baghdad')::date)::int into n from public.ha_points_ledger where user_id = p_user and created_at >= p_since;
  end if;
  return coalesce(n, 0);
end $$;
revoke all on function public.ha_pts_work_active(uuid, timestamptz) from public, anon, authenticated;

-- إذا كمّل الشروط: الداعي ياخذ المكافأة
create or replace function public.ha_pts_work_check(p_user uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare w record; s public.ha_points_settings;
begin
  select * into s from public.ha_points_settings where id = 1;
  for w in select * from public.ha_pts_work_pending where invitee = p_user and awarded_at is null for update skip locked loop
    if public.ha_pts_work_active(p_user, w.approved_at) >= s.work_days and public.ha_pts_work_jobs(p_user, w.approved_at) >= s.work_jobs then
      if public.ha_pts_invite_bonus(p_user, w.rule, w.rule || ':' || p_user)
         or exists (select 1 from public.ha_points_ledger where rule = w.rule and ref = w.rule || ':' || p_user) then
        update public.ha_pts_work_pending set awarded_at = now() where invitee = p_user and rule = w.rule;
      end if;
    end if;
  end loop;
end $$;
revoke all on function public.ha_pts_work_check(uuid) from public, anon, authenticated;

-- قبول الصديق: المحل والسائق ومقدّم الخدمة ينتظرون الشروط، المدرّس مثل قبل
create or replace function public.ha_pts_role_trg() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid; ok boolean := false; k text := TG_ARGV[0]; inv uuid; added boolean; s public.ha_points_settings; r public.ha_points_rules; nm text;
begin
  begin
    if TG_TABLE_NAME = 'shop_businesses' then u := new.owner_user_id; ok := lower(coalesce(new.approval_status, '')) in ('approved', 'active');
    elsif TG_TABLE_NAME = 'transport_profiles' then u := new.user_id; ok := lower(coalesce(new.status, '')) in ('approved', 'active');
    elsif TG_TABLE_NAME = 'service_providers' then u := new.owner_user_id; ok := coalesce(new.is_active, false);
    elsif TG_TABLE_NAME = 'study_teachers' then u := new.user_id; ok := coalesce(new.is_approved, false);
    end if;
    if not ok or u is null then return new; end if;
    if k not in ('invite_shop', 'invite_driver', 'invite_provider') then
      perform public.ha_pts_invite_bonus(u, k, k || ':' || u);
      return new;
    end if;
    select inviter into inv from public.ha_referrals where invitee = u and status in ('pending', 'credited');
    if inv is null then return new; end if;
    select * into r from public.ha_points_rules where key = k;
    if not found or r.points <= 0 then return new; end if;
    if exists (select 1 from public.ha_points_ledger where rule = k and ref = k || ':' || u) then return new; end if;
    insert into public.ha_pts_work_pending(invitee, rule) values (u, k) on conflict do nothing returning true into added;
    if coalesce(added, false) then
      select * into s from public.ha_points_settings where id = 1;
      nm := coalesce((select coalesce(full_name, username) from public.profiles where id = u), 'صديقك');
      perform public.ha_try_notify(inv, '👏 ' || nm || ': ' || r.label,
        '+' || r.points || ' نقطة توصلك لما يستمر ' || s.work_days || ' أيام وينجز ' || s.work_jobs || ' طلبات.', 'general');
    end if;
    perform public.ha_pts_work_check(u);
  exception when others then null; end;
  return new;
end $$;

-- كل طلب يكمله الصديق
create or replace function public.ha_pts_job_done(p_user uuid, p_ref text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare inv uuid; r public.ha_points_rules; s public.ha_points_settings; today int;
begin
  if p_user is null then return; end if;
  if not exists (select 1 from public.ha_pts_work_pending where invitee = p_user) then return; end if;
  select * into s from public.ha_points_settings where id = 1;
  select * into r from public.ha_points_rules where key = 'invite_job';
  select inviter into inv from public.ha_referrals where invitee = p_user and status in ('pending', 'credited');
  if inv is not null and found and r.points > 0
     and exists (select 1 from public.ha_pts_work_pending where invitee = p_user and approved_at > now() - make_interval(days => s.work_job_days)) then
    select coalesce(sum(points), 0) into today from public.ha_points_ledger
     where user_id = inv and rule = 'invite_job' and created_at >= date_trunc('day', now() at time zone 'Asia/Baghdad') at time zone 'Asia/Baghdad';
    if r.daily_cap is null or today + r.points <= r.daily_cap then
      insert into public.ha_points_ledger(user_id, rule, points, ref, matures_at)
        values (inv, 'invite_job', r.points, p_ref || ':' || p_user, now() + make_interval(days => r.confirm_days))
        on conflict do nothing;
    end if;
  end if;
  perform public.ha_pts_work_check(p_user);
end $$;
revoke all on function public.ha_pts_job_done(uuid, text) from public, anon, authenticated;

create or replace function public.ha_pts_job_trg() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare sid uuid;
begin
  begin
    if TG_TABLE_NAME = 'ha_ride_earnings' then
      perform public.ha_pts_job_done(new.driver_id, 'ride:' || new.ride_id);
    elsif TG_TABLE_NAME = 'service_requests' then
      if new.status = 'completed' and coalesce(old.status, '') <> 'completed' then
        perform public.ha_pts_job_done(new.provider_id, 'svc:' || new.id);
      end if;
    elsif TG_TABLE_NAME = 'shop_orders' then
      if new.status in ('delivered', 'completed') and coalesce(old.status, '') not in ('delivered', 'completed') then
        for sid in select distinct seller_user_id from public.shop_order_items where order_id = new.id and seller_user_id is not null loop
          perform public.ha_pts_job_done(sid, 'shop:' || new.id);
        end loop;
      end if;
    elsif TG_TABLE_NAME = 'ha_activity_chunks' then
      if exists (select 1 from public.ha_pts_work_pending where invitee = new.user_id and awarded_at is null) then
        perform public.ha_pts_work_check(new.user_id);
      end if;
    end if;
  exception when others then null; end;
  return new;
end $$;

do $$ begin
  if to_regclass('public.ha_ride_earnings') is not null then
    execute 'drop trigger if exists ha_pts_job on public.ha_ride_earnings';
    execute 'create trigger ha_pts_job after insert on public.ha_ride_earnings for each row execute function public.ha_pts_job_trg()';
  end if;
  if to_regclass('public.service_requests') is not null then
    execute 'drop trigger if exists ha_pts_job on public.service_requests';
    execute 'create trigger ha_pts_job after update of status on public.service_requests for each row execute function public.ha_pts_job_trg()';
  end if;
  if to_regclass('public.shop_orders') is not null then
    execute 'drop trigger if exists ha_pts_job on public.shop_orders';
    execute 'create trigger ha_pts_job after update of status on public.shop_orders for each row execute function public.ha_pts_job_trg()';
  end if;
  if to_regclass('public.ha_activity_chunks') is not null then
    execute 'drop trigger if exists ha_pts_job on public.ha_activity_chunks';
    execute 'create trigger ha_pts_job after insert on public.ha_activity_chunks for each row execute function public.ha_pts_job_trg()';
  end if;
end $$;

-- الداعي يشوف تقدّم أصدقائه الشغيلة
create or replace function public.ha_my_work_invites() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('name', coalesce(p.full_name, p.username, 'صديق'), 'icon', ru.icon, 'label', ru.label, 'points', ru.points,
      'active', public.ha_pts_work_active(w.invitee, w.approved_at), 'jobs', public.ha_pts_work_jobs(w.invitee, w.approved_at),
      'need_days', s.work_days, 'need_jobs', s.work_jobs, 'done', w.awarded_at is not null, 'at', w.approved_at) order by w.approved_at desc), '[]'::jsonb)
  from public.ha_pts_work_pending w
  join public.ha_referrals rf on rf.invitee = w.invitee and rf.inviter = auth.uid()
  join public.ha_points_rules ru on ru.key = w.rule
  left join public.profiles p on p.id = w.invitee
  cross join public.ha_points_settings s
  where s.id = 1
$$;
grant execute on function public.ha_my_work_invites() to authenticated;

-- الأدمن يكتب اسم ونص كل نشاط
create or replace function public.ha_admin_points_text(p_key text, p_label text, p_note text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not coalesce(public.is_super_admin(), false) then raise exception 'Not allowed'; end if;
  update public.ha_points_rules set label = coalesce(nullif(btrim(left(coalesce(p_label, ''), 80)), ''), label),
    note = nullif(btrim(left(coalesce(p_note, ''), 200)), '')
  where key = p_key;
  return found;
end $$;
grant execute on function public.ha_admin_points_text(text, text, text) to authenticated;

create or replace function public.ha_admin_points_work(p_days int, p_jobs int, p_job_days int) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not coalesce(public.is_super_admin(), false) then raise exception 'Not allowed'; end if;
  update public.ha_points_settings set work_days = greatest(0, least(365, coalesce(p_days, work_days))),
    work_jobs = greatest(0, least(1000, coalesce(p_jobs, work_jobs))),
    work_job_days = greatest(0, least(3650, coalesce(p_job_days, work_job_days))), updated_at = now() where id = 1;
  return true;
end $$;
grant execute on function public.ha_admin_points_work(int, int, int) to authenticated;

-- النصوص توصل للناس معبّاية بالأرقام
do $$
declare src text;
begin
  src := pg_get_functiondef('public.ha_my_points()'::regprocedure);
  if position('ha_pts_fill(note)' in src) = 0 and position('''note'', note,' in src) > 0 then
    execute replace(src, '''note'', note,', '''note'', public.ha_pts_fill(note),');
  end if;
  src := pg_get_functiondef('public.ha_my_ref()'::regprocedure);
  if position('ha_pts_fill(note)' in src) = 0 and position('''label'', label, ''points'', points, ''days'', confirm_days) order by sort) from public.ha_points_rules where grp = ''invite''' in src) > 0 then
    execute replace(src, '''label'', label, ''points'', points, ''days'', confirm_days) order by sort) from public.ha_points_rules where grp = ''invite''',
      '''label'', label, ''note'', public.ha_pts_fill(note), ''points'', points, ''days'', confirm_days) order by sort) from public.ha_points_rules where grp = ''invite''');
  end if;
end $$;

commit;
notify pgrst, 'reload schema';
