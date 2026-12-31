-- 2026-12-31: أرباح السائقين بالسيرفر (قبل كانت تنحسب من موبايل السائق بس).
-- كل رحلة تخلص تنحفظ هنا مرة وحدة (رقم الرحلة بـ Firebase هو المفتاح)، ويا عمولة التطبيق حسب النسبة اللي يحددها الأدمن الرئيسي.
begin;
set local lock_timeout = '15s';

create table if not exists public.ha_transport_settings (
  id int primary key default 1 check (id = 1),
  commission_pct numeric(5,2) not null default 0 check (commission_pct between 0 and 50),
  updated_at timestamptz not null default now()
);
insert into public.ha_transport_settings(id) values (1) on conflict do nothing;
alter table public.ha_transport_settings enable row level security;
drop policy if exists ts_read on public.ha_transport_settings;
create policy ts_read on public.ha_transport_settings for select to authenticated using (true);
grant select on public.ha_transport_settings to authenticated;

create table if not exists public.ha_ride_earnings (
  ride_id text primary key,
  driver_id uuid not null,
  customer_id uuid,
  kind text not null default 'taxi' check (kind in ('taxi', 'delivery')),
  price numeric(12,0) not null default 0,
  km numeric(8,2),
  commission numeric(12,0) not null default 0,
  finished_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists ha_ride_earnings_driver on public.ha_ride_earnings(driver_id, finished_at desc);
create index if not exists ha_ride_earnings_time on public.ha_ride_earnings(finished_at desc);
alter table public.ha_ride_earnings enable row level security;
drop policy if exists re_own on public.ha_ride_earnings;
create policy re_own on public.ha_ride_earnings for select to authenticated
  using (driver_id = auth.uid() or exists (select 1 from public.app_admins a where a.user_id = auth.uid() and a.is_active and a.is_super_admin));
grant select on public.ha_ride_earnings to authenticated;

-- تسجيل رحلة (أو عدة رحلات قديمة من الموبايل). p_rows = [{id, kind, price, km, customer, at(ms)}]
create or replace function public.ha_ride_record(p_rows jsonb) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); r jsonb; pct numeric; n int := 0; v_price numeric; v_cust uuid; v_at timestamptz;
begin
  if me is null then raise exception 'Not signed in'; end if;
  if jsonb_typeof(p_rows) <> 'array' then p_rows := jsonb_build_array(p_rows); end if;
  if jsonb_array_length(p_rows) > 300 then raise exception 'كثير'; end if;
  select commission_pct into pct from public.ha_transport_settings where id = 1;
  for r in select * from jsonb_array_elements(p_rows) loop
    continue when coalesce(r->>'id', '') = '' or length(r->>'id') > 80;
    begin v_price := greatest(0, least(5000000, round(coalesce((r->>'price')::numeric, 0)))); exception when others then v_price := 0; end;
    begin v_cust := nullif(r->>'customer', '')::uuid; exception when others then v_cust := null; end;
    begin v_at := to_timestamp(((r->>'at')::numeric) / 1000); exception when others then v_at := now(); end;
    if v_at is null or v_at > now() + interval '1 hour' or v_at < now() - interval '400 days' then v_at := now(); end if;
    insert into public.ha_ride_earnings(ride_id, driver_id, customer_id, kind, price, km, commission, finished_at)
    values (r->>'id', me, v_cust, case when r->>'kind' = 'delivery' then 'delivery' else 'taxi' end, v_price,
            (select case when (r->>'km') ~ '^[0-9.]+$' then least(9999, (r->>'km')::numeric) end),
            round(v_price * coalesce(pct, 0) / 100), v_at)
    on conflict (ride_id) do nothing;
    if found then n := n + 1; end if;
  end loop;
  return n;
end $$;
grant execute on function public.ha_ride_record(jsonb) to authenticated;

-- أرباحي كسائق: اليوم/الأسبوع/الشهر + آخر 14 يوم (بتوقيت بغداد)
create or replace function public.ha_my_ride_earnings() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  with b as (select (now() at time zone 'Asia/Baghdad')::date as d0),
  e as (select price, commission, (finished_at at time zone 'Asia/Baghdad')::date as d from public.ha_ride_earnings where driver_id = auth.uid() and finished_at > now() - interval '40 days'),
  agg as (select p, coalesce(sum(price), 0) amount, count(price) rides, coalesce(sum(commission), 0) commission
          from (values ('today', 0), ('week', 6), ('month', 29)) v(p, back) cross join b left join e on e.d >= b.d0 - v.back group by p)
  select jsonb_build_object(
    'pct', (select commission_pct from public.ha_transport_settings where id = 1),
    'total', (select jsonb_build_object('amount', coalesce(sum(price), 0), 'rides', count(*)) from public.ha_ride_earnings where driver_id = auth.uid()),
    'days', (select jsonb_agg(jsonb_build_object('d', g.d::date, 'amount', coalesce((select sum(price) from e where e.d = g.d::date), 0)) order by g.d)
             from b, generate_series(b.d0 - 13, b.d0, interval '1 day') g(d)))
  || coalesce((select jsonb_object_agg(p, jsonb_build_object('amount', amount, 'rides', rides, 'commission', commission)) from agg), '{}'::jsonb);
$$;
grant execute on function public.ha_my_ride_earnings() to authenticated;

-- للأدمن الرئيسي: مجموع الرحلات والعمولات وكل سائق
create or replace function public.ha_admin_ride_earnings(p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare out jsonb;
begin
  if not exists (select 1 from public.app_admins a where a.user_id = auth.uid() and a.is_active and a.is_super_admin) then raise exception 'Not allowed'; end if;
  p_days := greatest(1, least(coalesce(p_days, 30), 400));
  with e as (select * from public.ha_ride_earnings where finished_at > now() - make_interval(days => p_days))
  select jsonb_build_object(
    'pct', (select commission_pct from public.ha_transport_settings where id = 1),
    'rides', (select count(*) from e),
    'amount', (select coalesce(sum(price), 0) from e),
    'commission', (select coalesce(sum(commission), 0) from e),
    'taxi', (select count(*) from e where kind = 'taxi'),
    'delivery', (select count(*) from e where kind = 'delivery'),
    'drivers', coalesce((select jsonb_agg(x order by x.amount desc) from (
        select e.driver_id as id, coalesce(p.full_name, p.username, '') as name, p.phone, count(*) rides, sum(e.price) amount, sum(e.commission) commission, max(e.finished_at) last_at
        from e left join public.profiles p on p.id = e.driver_id group by e.driver_id, p.full_name, p.username, p.phone limit 300) x), '[]'::jsonb)
  ) into out;
  return out;
end $$;
grant execute on function public.ha_admin_ride_earnings(int) to authenticated;

create or replace function public.ha_admin_set_commission(p_pct numeric) returns numeric
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not exists (select 1 from public.app_admins a where a.user_id = auth.uid() and a.is_active and a.is_super_admin) then raise exception 'Not allowed'; end if;
  if p_pct is null or p_pct < 0 or p_pct > 50 then raise exception 'النسبة لازم بين 0 و 50'; end if;
  update public.ha_transport_settings set commission_pct = round(p_pct, 2), updated_at = now() where id = 1;
  return round(p_pct, 2);
end $$;
grant execute on function public.ha_admin_set_commission(numeric) to authenticated;

commit;
notify pgrst, 'reload schema';
