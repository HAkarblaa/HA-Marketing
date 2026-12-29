-- الدفعة 5: ملخص اليوم للأدمن الرئيسي (بصفحة التقرير اليومي + إشعار كل يوم الساعة 9 بالليل بتوقيت بغداد)
begin;

create table if not exists public.ha_daily_push_log (
  day date primary key,
  sent_at timestamptz not null default now(),
  summary jsonb
);
alter table public.ha_daily_push_log enable row level security;

-- يحسب أرقام اليوم. كل رقم بوحده حتى إذا جدول ناقص ما يوكف الباقي.
create or replace function public.ha_day_numbers(p_day date) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare a timestamptz := (p_day::timestamp at time zone 'Asia/Baghdad'); b timestamptz := a + interval '1 day';
  out jsonb := '{}'::jsonb; n bigint; q text; k text;
  qs text[][] := array[
    ['new_users',    'select count(*) from auth.users where created_at >= $1 and created_at < $2 and not coalesce(is_anonymous,false) and deleted_at is null'],
    ['active',       'select count(*) from public.profiles where last_seen_at >= $1 and last_seen_at < $2'],
    ['messages',     'select count(*) from public.ha_chat_messages where created_at >= $1 and created_at < $2'],
    ['calls',        'select count(*) from public.ha_chat_calls where created_at >= $1 and created_at < $2'],
    ['games',        'select count(*) from public.ha_game_results where created_at >= $1 and created_at < $2'],
    ['shop_orders',  'select count(*) from public.shop_orders where created_at >= $1 and created_at < $2'],
    ['service_orders','select count(*) from public.service_requests where created_at >= $1 and created_at < $2'],
    ['rentals_new',  'select count(*) from public.ha_rentals where created_at >= $1 and created_at < $2'],
    ['codes_used',   'select count(*) from public.ha_access_code_uses where used_at >= $1 and used_at < $2'],
    ['code_requests','select count(*) from public.ha_code_requests where created_at >= $1 and created_at < $2'],
    ['referrals',    'select count(*) from public.ha_referrals where created_at >= $1 and created_at < $2'],
    ['suggestions',  'select count(*) from public.user_suggestions where created_at >= $1 and created_at < $2'],
    ['reports',      'select count(*) from public.ha_reports where created_at >= $1 and created_at < $2'],
    ['bans',         'select count(*) from public.ha_admin_audit where action = ''ban'' and created_at >= $1 and created_at < $2'],
    ['pending_rentals','select count(*) from public.ha_rentals where status = ''pending'''],
    ['pending_codes','select count(*) from public.ha_code_requests where status = ''pending''']
  ];
  i int;
begin
  for i in 1..array_length(qs, 1) loop
    k := qs[i][1]; q := qs[i][2];
    begin
      if position('$1' in q) > 0 then execute q into n using a, b; else execute q into n; end if;
      out := out || jsonb_build_object(k, n);
    exception when others then null;
    end;
  end loop;
  return out || jsonb_build_object('day', p_day);
end $$;
revoke all on function public.ha_day_numbers(date) from public, anon, authenticated;

create or replace function public.ha_admin_day_summary(p_day date default null) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare d date := coalesce(p_day, (now() at time zone 'Asia/Baghdad')::date);
begin
  if auth.uid() is null or not coalesce(public.is_super_admin(), false) then raise exception 'Super Admin only'; end if;
  return jsonb_build_object('today', public.ha_day_numbers(d), 'yesterday', public.ha_day_numbers(d - 1));
end $$;
grant execute on function public.ha_admin_day_summary(date) to authenticated;

-- يناديها السيرفر نفسه (مو المستخدمين) مرة وحدة باليوم
create or replace function public.ha_admin_daily_push() returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare d date := (now() at time zone 'Asia/Baghdad')::date; s jsonb; t text;
begin
  insert into public.ha_daily_push_log(day) values (d) on conflict do nothing;
  if not found then return false; end if;
  s := public.ha_day_numbers(d);
  t := '👥 ' || coalesce(s->>'new_users','0') || ' جدد • 🟢 ' || coalesce(s->>'active','0') || ' نشطين • 💬 ' || coalesce(s->>'messages','0') || ' رسالة'
    || ' • 🎮 ' || coalesce(s->>'games','0') || ' لعبة • 🛒 ' || coalesce(s->>'shop_orders','0') || ' طلب تسوق • 🛠️ ' || coalesce(s->>'service_orders','0') || ' خدمة'
    || case when coalesce((s->>'pending_rentals')::int,0) + coalesce((s->>'pending_codes')::int,0) > 0
         then E'\n⏳ ينتظرك: ' || coalesce(s->>'pending_rentals','0') || ' إيجار، ' || coalesce(s->>'pending_codes','0') || ' طلب باقة' else '' end;
  update public.ha_daily_push_log set summary = s where day = d;
  perform public.ha_try_notify(null, '📊 ملخص اليوم', t, 'general');
  return true;
end $$;
revoke all on function public.ha_admin_daily_push() from public, anon, authenticated;

notify pgrst, 'reload schema';
commit;
