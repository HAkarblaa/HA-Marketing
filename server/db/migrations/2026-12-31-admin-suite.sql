-- 2026-12-31: سجل أعمال الأدمنية + إشعار جماعي لفئة معيّنة + تنبيه التقييمات الواطية + المحفظة.
begin;
set local lock_timeout = '15s';

-- ============ 1) سجل أعمال الأدمنية ============
-- الجدول ha_admin_audit موجود (2026-12-29). نضيف تريغر يسجّل أي تغيير يسويه أدمن على جداول مهمة.
create or replace function public.ha_audit_trg() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare uid uuid := auth.uid(); o jsonb; n jsonb; r jsonb; ch jsonb := '{}'::jsonb; k text; tgt uuid; mode text := coalesce(TG_ARGV[0], 'own');
  keep text[] := array['name','title','full_name','status','kind','code','amount','role_type','section_key','is_active','approval_status','commission_pct','message','body','price','balance','plan_kind','required','employee_status','account_type','is_super_admin','can_manage','note','admin_note','review_note','is_verified','required_plan','discount_value'];
begin
  if uid is null then return null; end if;
  if not exists (select 1 from public.app_admins a where a.user_id = uid and a.is_active) then return null; end if;
  if TG_OP <> 'INSERT' then o := to_jsonb(OLD); end if;
  if TG_OP <> 'DELETE' then n := to_jsonb(NEW); end if;
  r := coalesce(n, o);
  begin
    tgt := coalesce(r->>'user_id', r->>'owner_user_id', r->>'admin_user_id', r->>'customer_id', case when TG_TABLE_NAME = 'profiles' then r->>'id' end)::uuid;
  exception when others then tgt := null; end;
  if mode = 'own' and tgt = uid then return null; end if;
  if TG_OP = 'UPDATE' then
    for k in select jsonb_object_keys(n) loop
      continue when k in ('updated_at', 'last_seen_at', 'points', 'push_sent_at', 'push_attempted_at', 'is_read', 'last_message_at', 'last_message_id');
      if (o->k) is distinct from (n->k) then ch := ch || jsonb_build_object(k, left(coalesce(n->>k, '—'), 120)); end if;
    end loop;
    if ch = '{}'::jsonb then return null; end if;
  else
    select coalesce(jsonb_object_agg(e.key, left(e.value #>> '{}', 120)), '{}'::jsonb) into ch from jsonb_each(r) e where e.key = any(keep);
  end if;
  insert into public.ha_admin_audit(admin_id, action, target, detail)
  values (uid, TG_TABLE_NAME || ':' || lower(TG_OP), tgt, jsonb_build_object('table', TG_TABLE_NAME, 'op', lower(TG_OP), 'id', r->>'id', 'changes', ch));
  return null;
exception when others then return null;
end $$;

do $do$
declare t text; m text;
begin
  foreach t in array array[
    'app_admins:all','app_admin_permissions:all','shop_admin_permissions:all','ha_plan_settings:all','ha_transport_settings:all',
    'home_ticker_news:all','home_slider_images:all','shop_coupons:all','shop_delivery_fees:all','balance_recharge_codes:all','ha_access_codes:all',
    'ha_tournaments:all','service_categories:all','product_categories:all','study_materials:all','study_banners:all',
    'employees:own','profiles:own','ha_user_plans:own','ha_work_docs:own','ha_signup_codes:own','ha_login_codes:own','ha_rentals:own',
    'ha_classifieds:own','transport_profiles:own','transport_directory:own','service_providers:own','shop_businesses:own','products:own',
    'ha_reports:own','role_balances:own','study_access_profiles:own','ha_code_requests:own','password_reset_requests:own','ha_profile_posts:own',
    'shop_orders:own','service_requests:own','ha_wallet_tx:all'] loop
    m := split_part(t, ':', 2); t := split_part(t, ':', 1);
    continue when to_regclass('public.' || t) is null and t <> 'ha_wallet_tx';
    if t = 'ha_wallet_tx' then continue; end if; -- ينضاف تحت بعد ما ينسوى الجدول
    execute format('drop trigger if exists ha_audit on public.%I', t);
    execute format('create trigger ha_audit after insert or update or delete on public.%I for each row execute function public.ha_audit_trg(%L)', t, m);
  end loop;
end $do$;

-- قائمة السجل للأدمن الرئيسي
create or replace function public.ha_admin_audit_list(p_before bigint default null, p_admin uuid default null, p_q text default null, p_limit int default 80) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare out jsonb;
begin
  if not coalesce(public.is_super_admin(), false) then raise exception 'Not allowed'; end if;
  select coalesce(jsonb_agg(x order by x.id desc), '[]'::jsonb) into out from (
    select a.id, a.admin_id, a.action, a.target, a.detail, a.created_at,
           coalesce(pa.full_name, pa.username, pa.phone, '') as admin_name,
           coalesce(pt.full_name, pt.username, pt.phone, '') as target_name
      from public.ha_admin_audit a
      left join public.profiles pa on pa.id = a.admin_id
      left join public.profiles pt on pt.id = a.target
     where (p_before is null or a.id < p_before)
       and (p_admin is null or a.admin_id = p_admin)
       and (coalesce(p_q, '') = '' or a.action ilike '%' || p_q || '%' or a.detail::text ilike '%' || p_q || '%' or pt.full_name ilike '%' || p_q || '%' or pt.phone ilike '%' || p_q || '%')
     order by a.id desc limit greatest(1, least(coalesce(p_limit, 80), 200))) x;
  return out;
end $$;
grant execute on function public.ha_admin_audit_list(bigint, uuid, text, int) to authenticated;

create or replace function public.ha_admin_audit_admins() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select case when coalesce(public.is_super_admin(), false) then coalesce((select jsonb_agg(jsonb_build_object('id', a.user_id, 'name', coalesce(p.full_name, p.username, p.phone, '')) order by p.full_name)
    from public.app_admins a left join public.profiles p on p.id = a.user_id where a.is_active), '[]'::jsonb) else '[]'::jsonb end;
$$;
grant execute on function public.ha_admin_audit_admins() to authenticated;

-- ============ 2) إشعار جماعي لفئة معيّنة ============
alter table public.ha_scheduled_broadcasts add column if not exists audience text not null default 'all';
alter table public.ha_scheduled_broadcasts add column if not exists audience_value text;
alter table public.ha_scheduled_broadcasts add column if not exists sent_count int;

-- الفئات: all | students | teachers | drivers | sellers | providers | gov | inactive | new
create or replace function public.ha_broadcast_targets(p_aud text, p_val text) returns setof uuid
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  case coalesce(p_aud, 'all')
    when 'all' then return query select p.id from public.profiles p;
    when 'gov' then return query select p.id from public.profiles p where p.governorate = p_val;
    when 'inactive' then return query select p.id from public.profiles p where coalesce(p.last_seen_at, p.created_at) < now() - interval '7 days';
    when 'new' then return query select p.id from public.profiles p where p.created_at > now() - interval '7 days';
    when 'students' then return query execute
      'select user_id from public.study_student_profiles union select user_id from public.study_access_profiles where role_type = ''student''';
    when 'teachers' then return query execute 'select user_id from public.study_access_profiles where role_type = ''teacher''';
    when 'drivers' then return query execute 'select user_id from public.transport_profiles where status = ''approved''';
    when 'sellers' then return query execute 'select distinct owner_user_id from public.shop_businesses where owner_user_id is not null and coalesce(is_active, true)';
    when 'providers' then return query execute 'select distinct owner_user_id from public.service_providers where owner_user_id is not null and coalesce(is_active, true)';
    else return;
  end case;
exception when undefined_table or undefined_column then return;
end $$;
revoke all on function public.ha_broadcast_targets(text, text) from public, anon, authenticated;

create or replace function public.ha_broadcast_count(p_audience text, p_value text default null) returns int
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not exists (select 1 from public.app_admins a where a.user_id = auth.uid() and a.is_active) then raise exception 'للإدارة بس' using errcode = '42501'; end if;
  return (select count(distinct t) from public.ha_broadcast_targets(p_audience, p_value) t where t is not null);
end $$;
grant execute on function public.ha_broadcast_count(text, text) to authenticated;

create or replace function public.ha_broadcast_schedule2(p_title text, p_message text, p_link text, p_send_at timestamptz, p_audience text default 'all', p_value text default null) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare rid bigint;
begin
  if not exists (select 1 from public.app_admins a where a.user_id = auth.uid() and a.is_active) then raise exception 'للإدارة بس' using errcode = '42501'; end if;
  if coalesce(p_audience, 'all') not in ('all', 'students', 'teachers', 'drivers', 'sellers', 'providers', 'gov', 'inactive', 'new') then raise exception 'فئة غير معروفة'; end if;
  if p_audience = 'gov' and coalesce(btrim(p_value), '') = '' then raise exception 'اختار المحافظة'; end if;
  if exists (select 1 from public.ha_scheduled_broadcasts where created_by = auth.uid() and created_at > now() - interval '2 minutes') then raise exception 'انتظر دقيقتين بين إشعار وإشعار'; end if;
  insert into public.ha_scheduled_broadcasts(title, message, link, send_at, created_by, audience, audience_value)
    values (btrim(p_title), btrim(p_message), nullif(btrim(coalesce(p_link, '')), ''), coalesce(p_send_at, now()), auth.uid(), coalesce(p_audience, 'all'), nullif(btrim(coalesce(p_value, '')), '')) returning id into rid;
  perform public.ha_broadcast_due();
  return rid;
end $$;
grant execute on function public.ha_broadcast_schedule2(text, text, text, timestamptz, text, text) to authenticated;

create or replace function public.ha_broadcast_due() returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare b record; ch uuid; mid bigint; n int;
begin
  for b in select * from public.ha_scheduled_broadcasts where sent_at is null and send_at <= now() order by send_at limit 3 for update skip locked loop
    update public.ha_scheduled_broadcasts set sent_at = now() where id = b.id;
    begin
      insert into public.notifications(user_id, title, message, link, kind)
        select distinct t, b.title, b.message, coalesce(b.link, 'index.html'), 'broadcast'
          from public.ha_broadcast_targets(coalesce(b.audience, 'all'), b.audience_value) t where t is not null;
      get diagnostics n = row_count;
      update public.ha_scheduled_broadcasts set sent_count = n where id = b.id;
    exception when others then
      raise warning 'broadcast notifications failed: %', sqlerrm;
    end;
    if coalesce(b.audience, 'all') = 'all' then
      select id into ch from public.ha_chat_conversations where kind = 'channel' and handle = 'ha_official';
      if ch is not null then
        insert into public.ha_chat_messages(conversation_id, sender_id, kind, body)
          values (ch, b.created_by, 'text', '📢 ' || b.title || E'\n' || b.message) returning id into mid;
        update public.ha_chat_conversations set last_message_at = now(), last_message_id = mid where id = ch;
      end if;
    end if;
  end loop;
end $$;
revoke all on function public.ha_broadcast_due() from public, anon, authenticated;

-- ============ 3) تقييمات الرحلات + تنبيه التقييمات الواطية ============
create table if not exists public.ha_ride_ratings (
  ride_id text not null,
  rater uuid not null,
  target uuid not null,
  role text not null check (role in ('customer', 'driver')),  -- role = منو قيّم
  rating int not null check (rating between 1 and 5),
  comment text,
  created_at timestamptz not null default now(),
  primary key (ride_id, rater)
);
create index if not exists ha_ride_ratings_target on public.ha_ride_ratings(target, created_at desc);
alter table public.ha_ride_ratings enable row level security;
drop policy if exists rr_read on public.ha_ride_ratings;
create policy rr_read on public.ha_ride_ratings for select to authenticated
  using (rater = auth.uid() or exists (select 1 from public.app_admins a where a.user_id = auth.uid() and a.is_active));
grant select on public.ha_ride_ratings to authenticated;

create table if not exists public.ha_rating_alerts (
  target_type text not null,
  target_key text not null,
  last_at timestamptz not null default now(),
  primary key (target_type, target_key)
);
alter table public.ha_rating_alerts enable row level security;

-- يفحص آخر 5 تقييمات: إذا 3 أو أكثر والمعدل 2.5 أو أقل يبلّغ الأدمن الرئيسي (مرة بالأسبوع لكل واحد)
create or replace function public.ha_rating_check(p_type text, p_key text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare c int; av numeric;
begin
  if p_type = 'driver' then
    select count(*), avg(rating) into c, av from (select rating from public.ha_ride_ratings where target::text = p_key and role = 'customer' order by created_at desc limit 5) x;
  else
    select count(*), avg(rating) into c, av from (select rating from public.app_ratings where target_type = p_type and target_key = p_key order by created_at desc limit 5) x;
  end if;
  if c < 3 or av > 2.5 then return; end if;
  if exists (select 1 from public.ha_rating_alerts where target_type = p_type and target_key = p_key and last_at > now() - interval '7 days') then return; end if;
  insert into public.ha_rating_alerts(target_type, target_key, last_at) values (p_type, p_key, now())
    on conflict (target_type, target_key) do update set last_at = now();
  insert into public.notifications(user_id, title, message, link, kind)
  select a.user_id, 'تقييمات واطية ⭐', 'واحد من ' || case p_type when 'driver' then 'السواق' when 'service_provider' then 'الفنيين' when 'product' then 'المنتجات' when 'rental' then 'الإيجارات' else 'الحسابات' end
         || ' معدل تقييمه ' || round(av, 1) || ' من آخر ' || c || ' تقييمات', 'admin-ratings.html', 'rating_alert'
    from public.app_admins a where a.is_active and a.is_super_admin;
exception when others then null;
end $$;
revoke all on function public.ha_rating_check(text, text) from public, anon, authenticated;

create or replace function public.ha_rating_trg() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if TG_TABLE_NAME = 'ha_ride_ratings' then
    if NEW.role = 'customer' and NEW.rating <= 2 then perform public.ha_rating_check('driver', NEW.target::text); end if;
  elsif NEW.rating <= 2 then
    perform public.ha_rating_check(NEW.target_type, NEW.target_key);
  end if;
  return null;
exception when others then return null;
end $$;
drop trigger if exists ha_rating_alert on public.ha_ride_ratings;
create trigger ha_rating_alert after insert or update on public.ha_ride_ratings for each row execute function public.ha_rating_trg();
do $do$ begin
  if to_regclass('public.app_ratings') is not null then
    execute 'drop trigger if exists ha_rating_alert on public.app_ratings';
    execute 'create trigger ha_rating_alert after insert or update of rating on public.app_ratings for each row execute function public.ha_rating_trg()';
  end if;
end $do$;

-- تقييم رحلة (الزبون يقيّم السائق أو السائق يقيّم الزبون). target = حساب الطرف الثاني
create or replace function public.ha_ride_rate(p_ride text, p_target uuid, p_role text, p_rating int, p_comment text default null) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if coalesce(p_ride, '') = '' or length(p_ride) > 80 or p_target is null or p_target = auth.uid() then return false; end if;
  if p_role not in ('customer', 'driver') or p_rating not between 1 and 5 then raise exception 'بيانات غلط'; end if;
  insert into public.ha_ride_ratings(ride_id, rater, target, role, rating, comment)
  values (p_ride, auth.uid(), p_target, p_role, p_rating, left(nullif(btrim(coalesce(p_comment, '')), ''), 500))
  on conflict (ride_id, rater) do update set rating = excluded.rating, comment = excluded.comment, created_at = now();
  return true;
end $$;
grant execute on function public.ha_ride_rate(text, uuid, text, int, text) to authenticated;

-- قائمة الأسوأ تقييماً (معدل آخر 10، بشرط 3 تقييمات أو أكثر)
create or replace function public.ha_admin_low_ratings(p_max numeric default 3.5) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare out jsonb; app jsonb := '[]'::jsonb;
begin
  if not coalesce(public.is_super_admin(), false) then raise exception 'Not allowed'; end if;
  begin
    execute $q$
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select target_type as type, target_key as key, count(*) as n, round(avg(rating), 2) as avg,
               max(created_at) as last_at,
               (select jsonb_agg(jsonb_build_object('r', r2.rating, 'c', r2.comment, 'at', r2.created_at) order by r2.created_at desc)
                  from (select rating, comment, created_at from public.app_ratings r3 where r3.target_type = r.target_type and r3.target_key = r.target_key and coalesce(r3.comment, '') <> '' order by created_at desc limit 3) r2) as comments
          from (select *, row_number() over (partition by target_type, target_key order by created_at desc) rn from public.app_ratings) r
         where rn <= 10 group by target_type, target_key having count(*) >= 3 and avg(rating) <= $1) x $q$ into app using p_max;
  exception when others then app := '[]'::jsonb; end;
  select coalesce(jsonb_agg(x), '[]'::jsonb) || app into out from (
    select 'driver' as type, target::text as key, count(*) as n, round(avg(rating), 2) as avg, max(created_at) as last_at,
           (select jsonb_agg(jsonb_build_object('r', r2.rating, 'c', r2.comment, 'at', r2.created_at) order by r2.created_at desc)
              from (select rating, comment, created_at from public.ha_ride_ratings r3 where r3.target = r.target and r3.role = 'customer' and coalesce(r3.comment, '') <> '' order by created_at desc limit 3) r2) as comments
      from (select *, row_number() over (partition by target order by created_at desc) rn from public.ha_ride_ratings where role = 'customer') r
     where rn <= 10 group by target having count(*) >= 3 and avg(rating) <= p_max) x;
  -- الأسماء
  select coalesce(jsonb_agg(e || jsonb_build_object('name', public.ha_rating_target_name(e->>'type', e->>'key')) order by (e->>'avg')::numeric), '[]'::jsonb)
    into out from jsonb_array_elements(out) e;
  return out;
end $$;
grant execute on function public.ha_admin_low_ratings(numeric) to authenticated;

create or replace function public.ha_rating_target_name(p_type text, p_key text) returns text
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v text;
begin
  begin
    if p_type in ('driver', 'person') then select coalesce(full_name, username, phone) into v from public.profiles where id = p_key::uuid;
    elsif p_type = 'service_provider' then execute 'select coalesce(full_name, name) from public.service_providers where id::text = $1' into v using p_key;
    elsif p_type = 'product' then execute 'select name from public.products where id::text = $1' into v using p_key;
    elsif p_type = 'rental' then execute 'select title from public.ha_rentals where id::text = $1' into v using p_key;
    end if;
  exception when others then v := null; end;
  return coalesce(v, p_key);
end $$;
revoke all on function public.ha_rating_target_name(text, text) from public, anon;
grant execute on function public.ha_rating_target_name(text, text) to authenticated;

-- ============ 4) المحفظة ============
create table if not exists public.ha_wallets (
  user_id uuid primary key,
  balance bigint not null default 0 check (balance >= 0),
  updated_at timestamptz not null default now()
);
create table if not exists public.ha_wallet_tx (
  id bigserial primary key,
  user_id uuid not null,
  amount bigint not null,           -- + داخل / - طالع
  fee bigint not null default 0,    -- عمولة التطبيق (بس على المستلم)
  balance_after bigint not null,
  kind text not null check (kind in ('topup', 'adjust', 'pay', 'receive', 'refund')),
  pay_kind text,                    -- taxi | delivery | shop | service | transfer
  ref text,
  counterparty uuid,
  note text,
  created_by uuid,
  created_at timestamptz not null default now()
);
create index if not exists ha_wallet_tx_user on public.ha_wallet_tx(user_id, id desc);
create unique index if not exists ha_wallet_tx_ref on public.ha_wallet_tx(user_id, kind, ref) where ref is not null;
alter table public.ha_wallets enable row level security;
alter table public.ha_wallet_tx enable row level security;
drop policy if exists w_own on public.ha_wallets;
create policy w_own on public.ha_wallets for select to authenticated using (user_id = auth.uid() or coalesce(public.is_super_admin(), false));
drop policy if exists wt_own on public.ha_wallet_tx;
create policy wt_own on public.ha_wallet_tx for select to authenticated using (user_id = auth.uid() or coalesce(public.is_super_admin(), false));
grant select on public.ha_wallets, public.ha_wallet_tx to authenticated;
drop trigger if exists ha_audit on public.ha_wallet_tx;
create trigger ha_audit after insert on public.ha_wallet_tx for each row when (NEW.kind in ('topup', 'adjust')) execute function public.ha_audit_trg('all');

-- حركة داخلية (ما تنطلب من برّه)
create or replace function public.ha_wallet_move(p_user uuid, p_amount bigint, p_kind text, p_pay_kind text, p_ref text, p_cp uuid, p_note text, p_fee bigint default 0) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare b bigint;
begin
  insert into public.ha_wallets(user_id) values (p_user) on conflict do nothing;
  select balance into b from public.ha_wallets where user_id = p_user for update;
  if b + p_amount < 0 then raise exception 'الرصيد ما يكفي'; end if;
  update public.ha_wallets set balance = b + p_amount, updated_at = now() where user_id = p_user;
  insert into public.ha_wallet_tx(user_id, amount, fee, balance_after, kind, pay_kind, ref, counterparty, note, created_by)
  values (p_user, p_amount, coalesce(p_fee, 0), b + p_amount, p_kind, p_pay_kind, p_ref, p_cp, left(p_note, 200), auth.uid());
  return b + p_amount;
end $$;
revoke all on function public.ha_wallet_move(uuid, bigint, text, text, text, uuid, text, bigint) from public, anon, authenticated;

create or replace function public.ha_wallet_me() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'balance', coalesce((select balance from public.ha_wallets where user_id = auth.uid()), 0),
    'tx', coalesce((select jsonb_agg(x order by x.id desc) from (
      select t.id, t.amount, t.fee, t.balance_after, t.kind, t.pay_kind, t.note, t.created_at,
             coalesce(p.full_name, p.username, '') as cp_name
        from public.ha_wallet_tx t left join public.profiles p on p.id = t.counterparty
       where t.user_id = auth.uid() order by t.id desc limit 60) x), '[]'::jsonb));
$$;
grant execute on function public.ha_wallet_me() to authenticated;

-- البحث عن المستلم: رقم الهاتف كامل أو اسم المستخدم بالضبط (حتى ما تنكشف الحسابات)
create or replace function public.ha_wallet_find(p_q text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare q text := btrim(coalesce(p_q, '')); d text; r record;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  d := regexp_replace(translate(q, '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789'), '\D', '', 'g');
  if d ~ '^07\d{9}$' then d := '964' || substring(d from 2);
  elsif d ~ '^7\d{9}$' then d := '964' || d;
  elsif d ~ '^09\d{9}$' then d := '98' || substring(d from 2);
  elsif d ~ '^00' then d := substring(d from 3); end if;
  select id, coalesce(full_name, username) as name, username, avatar_url into r from public.profiles
   where (length(d) >= 11 and phone = d) or (q <> '' and lower(username) = lower(ltrim(q, '@'))) limit 1;
  if r.id is null or r.id = auth.uid() then return null; end if;
  return jsonb_build_object('id', r.id, 'name', r.name, 'username', r.username, 'avatar_url', r.avatar_url);
end $$;
grant execute on function public.ha_wallet_find(text) to authenticated;

-- دفع / تحويل. p_kind: taxi | delivery | shop | service | transfer. p_ref يمنع الدفع مرتين لنفس الشي
create or replace function public.ha_wallet_pay(p_to uuid, p_amount bigint, p_kind text default 'transfer', p_ref text default null, p_note text default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); pct numeric := 0; fee bigint := 0; bal bigint; nm text; v_ref text := nullif(left(btrim(coalesce(p_ref, '')), 80), '');
begin
  if me is null then raise exception 'Not signed in'; end if;
  if p_to is null or p_to = me then raise exception 'المستلم غلط'; end if;
  if not exists (select 1 from public.profiles where id = p_to) then raise exception 'المستلم مو موجود'; end if;
  if p_amount is null or p_amount < 250 or p_amount > 5000000 then raise exception 'المبلغ لازم بين 250 و 5,000,000 د.ع'; end if;
  if coalesce(p_kind, 'transfer') not in ('taxi', 'delivery', 'shop', 'service', 'transfer') then raise exception 'نوع غلط'; end if;
  if v_ref is not null and exists (select 1 from public.ha_wallet_tx t where t.user_id = me and t.kind = 'pay' and t.ref = v_ref) then
    return jsonb_build_object('ok', true, 'already', true, 'balance', (select balance from public.ha_wallets where user_id = me));
  end if;
  if (select count(*) from public.ha_wallet_tx where user_id = me and kind = 'pay' and created_at > now() - interval '1 day') >= 30 then raise exception 'وصلت حد الدفعات اليومي'; end if;
  if p_kind in ('taxi', 'delivery') then select coalesce(commission_pct, 0) into pct from public.ha_transport_settings where id = 1; end if;
  fee := round(p_amount * coalesce(pct, 0) / 100);
  select coalesce(full_name, username, '') into nm from public.profiles where id = me;
  bal := public.ha_wallet_move(me, -p_amount, 'pay', p_kind, v_ref, p_to, p_note);
  perform public.ha_wallet_move(p_to, p_amount - fee, 'receive', p_kind, v_ref, me, p_note, fee);
  begin
    insert into public.notifications(user_id, title, message, link, kind)
    values (p_to, 'وصلتك فلوس 💳', coalesce(nullif(nm, ''), 'مستخدم') || ' دفعلك ' || to_char(p_amount - fee, 'FM999,999,999') || ' د.ع بالمحفظة', 'wallet.html', 'wallet');
  exception when others then null; end;
  return jsonb_build_object('ok', true, 'balance', bal, 'fee', fee);
end $$;
grant execute on function public.ha_wallet_pay(uuid, bigint, text, text, text) to authenticated;

-- الأدمن الرئيسي: شحن أو تعديل رصيد (موجب = شحن، سالب = سحب)
create or replace function public.ha_admin_wallet_add(p_user uuid, p_amount bigint, p_note text default null) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare b bigint;
begin
  if not coalesce(public.is_super_admin(), false) then raise exception 'Not allowed'; end if;
  if p_amount is null or p_amount = 0 or abs(p_amount) > 50000000 then raise exception 'المبلغ غلط'; end if;
  if not exists (select 1 from public.profiles where id = p_user) then raise exception 'الحساب مو موجود'; end if;
  b := public.ha_wallet_move(p_user, p_amount, case when p_amount > 0 then 'topup' else 'adjust' end, null, null, null, coalesce(nullif(btrim(p_note), ''), case when p_amount > 0 then 'شحن من الإدارة' else 'سحب من الإدارة' end));
  begin
    insert into public.notifications(user_id, title, message, link, kind)
    values (p_user, case when p_amount > 0 then 'انشحنت محفظتك 💳' else 'تعديل على محفظتك' end,
            case when p_amount > 0 then 'انضاف ' else 'انسحب ' end || to_char(abs(p_amount), 'FM999,999,999') || ' د.ع. رصيدك هسه ' || to_char(b, 'FM999,999,999') || ' د.ع', 'wallet.html', 'wallet');
  exception when others then null; end;
  return b;
end $$;
grant execute on function public.ha_admin_wallet_add(uuid, bigint, text) to authenticated;

create or replace function public.ha_admin_wallet_overview(p_q text default null) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare q text := btrim(coalesce(p_q, '')); d text; out jsonb;
begin
  if not coalesce(public.is_super_admin(), false) then raise exception 'Not allowed'; end if;
  d := regexp_replace(translate(q, '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789'), '\D', '', 'g');
  if d ~ '^0\d{10}$' then d := substring(d from 2); end if;
  select jsonb_build_object(
    'total', (select coalesce(sum(balance), 0) from public.ha_wallets),
    'wallets', (select count(*) from public.ha_wallets where balance > 0),
    'topup_30', (select coalesce(sum(amount), 0) from public.ha_wallet_tx where kind = 'topup' and created_at > now() - interval '30 days'),
    'paid_30', (select coalesce(-sum(amount), 0) from public.ha_wallet_tx where kind = 'pay' and created_at > now() - interval '30 days'),
    'fees_30', (select coalesce(sum(fee), 0) from public.ha_wallet_tx where kind = 'receive' and created_at > now() - interval '30 days'),
    'users', case when q = '' then '[]'::jsonb else coalesce((select jsonb_agg(x) from (
        select p.id, coalesce(p.full_name, p.username, '') as name, p.phone, p.username, coalesce(w.balance, 0) as balance
          from public.profiles p left join public.ha_wallets w on w.user_id = p.id
         where (length(d) >= 4 and p.phone like '%' || d || '%') or p.full_name ilike '%' || q || '%' or p.username ilike '%' || ltrim(q, '@') || '%'
         order by w.balance desc nulls last limit 20) x), '[]'::jsonb) end,
    'recent', coalesce((select jsonb_agg(x order by x.id desc) from (
        select t.id, t.user_id, t.amount, t.fee, t.kind, t.pay_kind, t.note, t.created_at,
               coalesce(p.full_name, p.username, p.phone, '') as name, coalesce(c.full_name, c.username, '') as cp_name
          from public.ha_wallet_tx t left join public.profiles p on p.id = t.user_id left join public.profiles c on c.id = t.counterparty
         order by t.id desc limit 60) x), '[]'::jsonb)
  ) into out;
  return out;
end $$;
grant execute on function public.ha_admin_wallet_overview(text) to authenticated;

commit;
notify pgrst, 'reload schema';
