-- 2027-01-01: «حسابات HA» للأدمن الرئيسي: الداخل من كل الأقسام، المصاريف، الربح، أرصدة الناس، اللي إلنا بذمة السواق، الصندوق، وتقارير.
begin;
set local lock_timeout = '15s';

-- سعر كل باقة لـ 30 يوم (حتى ينحسب دخل الأكواد)
alter table public.ha_plan_settings add column if not exists price_30d bigint not null default 0 check (price_30d >= 0);

create table if not exists public.ha_fin_entries (
  id bigserial primary key,
  kind text not null check (kind in ('expense', 'income')),
  category text not null default 'other',
  title text not null check (char_length(title) between 1 and 120),
  amount bigint not null check (amount > 0 and amount <= 1000000000),
  on_date date not null default (now() at time zone 'Asia/Baghdad')::date,
  recurring boolean not null default false,       -- قالب يتكرر كل شهر
  recurring_of bigint references public.ha_fin_entries(id) on delete set null,
  stopped boolean not null default false,
  note text,
  created_by uuid,
  created_at timestamptz not null default now()
);
create index if not exists ha_fin_entries_date on public.ha_fin_entries(on_date);
create unique index if not exists ha_fin_entries_rec on public.ha_fin_entries(recurring_of, on_date) where recurring_of is not null;

create table if not exists public.ha_fin_cash (
  id int primary key default 1 check (id = 1),
  cash bigint not null default 0,
  zaincash bigint not null default 0,
  other bigint not null default 0,
  updated_at timestamptz not null default now()
);
insert into public.ha_fin_cash(id) values (1) on conflict do nothing;

-- دفعات السواق من العمولات (تنزل من اللي بذمتهم)
create table if not exists public.ha_fin_collections (
  id bigserial primary key,
  driver_id uuid not null,
  amount bigint not null check (amount > 0),
  note text,
  created_by uuid,
  created_at timestamptz not null default now()
);
create index if not exists ha_fin_collections_d on public.ha_fin_collections(driver_id);
create table if not exists public.ha_fin_reminders (driver_id uuid primary key, at timestamptz not null default now());
create table if not exists public.ha_fin_month_log (month date primary key, at timestamptz not null default now());

alter table public.ha_fin_entries enable row level security;
alter table public.ha_fin_cash enable row level security;
alter table public.ha_fin_collections enable row level security;
alter table public.ha_fin_reminders enable row level security;
alter table public.ha_fin_month_log enable row level security;
do $do$ begin
  if to_regclass('public.ha_fin_entries') is not null then
    execute 'drop trigger if exists ha_audit on public.ha_fin_entries';
    execute 'create trigger ha_audit after insert or update or delete on public.ha_fin_entries for each row execute function public.ha_audit_trg(''all'')';
    execute 'drop trigger if exists ha_audit on public.ha_fin_collections';
    execute 'create trigger ha_audit after insert or update or delete on public.ha_fin_collections for each row execute function public.ha_audit_trg(''all'')';
    execute 'drop trigger if exists ha_audit on public.ha_fin_cash';
    execute 'create trigger ha_audit after update on public.ha_fin_cash for each row execute function public.ha_audit_trg(''all'')';
  end if;
exception when undefined_function then null;
end $do$;

create or replace function public.ha_fin_guard() returns void
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not coalesce(public.is_super_admin(), false) then raise exception 'Not allowed'; end if;
end $$;

-- المصاريف/الدخل الشهري المتكرر: ينسخ القالب لكل شهر لحد هسه
create or replace function public.ha_fin_recurring_tick() returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare t record; d date; today date := (now() at time zone 'Asia/Baghdad')::date; n int := 0;
begin
  for t in select * from public.ha_fin_entries where recurring and not stopped loop
    d := (t.on_date + interval '1 month')::date;
    while d <= today loop
      insert into public.ha_fin_entries(kind, category, title, amount, on_date, recurring_of, note, created_by)
        values (t.kind, t.category, t.title, t.amount, d, t.id, t.note, t.created_by) on conflict do nothing;
      if found then n := n + 1; end if;
      d := (d + interval '1 month')::date;
    end loop;
  end loop;
  return n;
end $$;
revoke all on function public.ha_fin_recurring_tick() from public, anon, authenticated;

-- عمولات الرحلات الكاش (اللي ما انْدفعت من المحفظة) لكل سائق ناقص اللي سلّمه
create or replace function public.ha_fin_driver_dues() returns table(driver_id uuid, owed bigint, rides bigint)
language sql stable security definer set search_path = public, pg_temp as $$
  with cashc as (
    select e.driver_id, sum(e.commission) c, count(*) r from public.ha_ride_earnings e
     where e.commission > 0 and not exists (select 1 from public.ha_wallet_tx t where t.kind = 'receive' and t.ref = 'ride:' || e.ride_id)
     group by e.driver_id),
  paid as (select driver_id, sum(amount) p from public.ha_fin_collections group by driver_id)
  select c.driver_id, (c.c - coalesce(p.p, 0))::bigint, c.r from cashc c left join paid p using (driver_id) where c.c - coalesce(p.p, 0) > 0;
$$;
revoke all on function public.ha_fin_driver_dues() from public, anon, authenticated;

-- الداخل المحسوب من التطبيق لفترة
create or replace function public.ha_fin_auto_income(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare f timestamptz := p_from::timestamp at time zone 'Asia/Baghdad'; t timestamptz := p_to::timestamp at time zone 'Asia/Baghdad';
  ride bigint := 0; xfer bigint := 0; plans bigint := 0; rech bigint := 0;
begin
  begin select coalesce(sum(commission), 0) into ride from public.ha_ride_earnings where finished_at >= f and finished_at < t; exception when others then null; end;
  begin select coalesce(sum(fee), 0) into xfer from public.ha_wallet_tx where kind = 'receive' and coalesce(pay_kind, '') not in ('taxi', 'delivery') and created_at >= f and created_at < t; exception when others then null; end;
  begin select coalesce(sum(round(ps.price_30d * c.days / 30.0)), 0) into plans
          from public.ha_access_code_uses u join public.ha_access_codes c on c.id = u.code_id join public.ha_plan_settings ps on ps.kind = c.kind
         where u.used_at >= f and u.used_at < t; exception when others then null; end;
  begin execute 'select coalesce(sum(amount), 0) from public.balance_recharge_codes where used_at >= $1 and used_at < $2' into rech using f, t; exception when others then rech := 0; end;
  return jsonb_build_object('ride', ride, 'transfer', xfer, 'plans', plans, 'recharge', rech);
end $$;
revoke all on function public.ha_fin_auto_income(date, date) from public, anon, authenticated;

-- الملخص الكامل لصفحة «حسابات HA». p_period: day | week | month | year | prev_month
create or replace function public.ha_fin_summary(p_period text default 'month') returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare today date := (now() at time zone 'Asia/Baghdad')::date; f date; t date; pf date; pt date;
  a jsonb; pa jsonb; man bigint; pman bigint; ex bigint; pex bigint; inc bigint; pinc bigint; out jsonb; i int; m date; months jsonb := '[]'::jsonb; mi bigint; me bigint; ma jsonb;
begin
  perform public.ha_fin_guard();
  perform public.ha_fin_recurring_tick();
  case coalesce(p_period, 'month')
    when 'day' then f := today; t := today + 1; pf := today - 1; pt := today;
    when 'week' then f := today - 6; t := today + 1; pf := today - 13; pt := today - 6;
    when 'year' then f := date_trunc('year', today)::date; t := today + 1; pf := (f - interval '1 year')::date; pt := f;
    when 'prev_month' then f := (date_trunc('month', today) - interval '1 month')::date; t := date_trunc('month', today)::date; pf := (f - interval '1 month')::date; pt := f;
    else f := date_trunc('month', today)::date; t := today + 1; pf := (f - interval '1 month')::date; pt := f;
  end case;
  a := public.ha_fin_auto_income(f, t); pa := public.ha_fin_auto_income(pf, pt);
  select coalesce(sum(amount) filter (where kind = 'income'), 0), coalesce(sum(amount) filter (where kind = 'expense'), 0) into man, ex from public.ha_fin_entries where not recurring and on_date >= f and on_date < t;
  select coalesce(sum(amount) filter (where kind = 'income'), 0), coalesce(sum(amount) filter (where kind = 'expense'), 0) into pman, pex from public.ha_fin_entries where not recurring and on_date >= pf and on_date < pt;
  inc := (a->>'ride')::bigint + (a->>'transfer')::bigint + (a->>'plans')::bigint + (a->>'recharge')::bigint + man;
  pinc := (pa->>'ride')::bigint + (pa->>'transfer')::bigint + (pa->>'plans')::bigint + (pa->>'recharge')::bigint + pman;
  for i in reverse 5..0 loop
    m := (date_trunc('month', today) - make_interval(months => i))::date;
    ma := public.ha_fin_auto_income(m, (m + interval '1 month')::date);
    select coalesce(sum(amount) filter (where kind = 'income'), 0), coalesce(sum(amount) filter (where kind = 'expense'), 0) into mi, me from public.ha_fin_entries where not recurring and on_date >= m and on_date < (m + interval '1 month')::date;
    months := months || jsonb_build_object('m', to_char(m, 'MM'), 'in', (ma->>'ride')::bigint + (ma->>'transfer')::bigint + (ma->>'plans')::bigint + (ma->>'recharge')::bigint + mi, 'ex', me);
  end loop;
  select jsonb_build_object(
    'from', f, 'to', t - 1, 'period', coalesce(p_period, 'month'),
    'income', inc, 'expense', ex, 'net', inc - ex, 'prev_net', pinc - pex,
    'sources', a || jsonb_build_object('manual', man),
    'manual_by_cat', coalesce((select jsonb_object_agg(category, s) from (select category, sum(amount) s from public.ha_fin_entries where kind = 'income' and not recurring and on_date >= f and on_date < t group by category) x), '{}'::jsonb),
    'expense_by_cat', coalesce((select jsonb_object_agg(category, s) from (select category, sum(amount) s from public.ha_fin_entries where kind = 'expense' and not recurring and on_date >= f and on_date < t group by category) x), '{}'::jsonb),
    'months', months,
    'wallets', coalesce((select sum(balance) from public.ha_wallets), 0),
    'wallet_count', (select count(*) from public.ha_wallets where balance > 0),
    'cash', (select to_jsonb(c) - 'id' from public.ha_fin_cash c where id = 1),
    'dues_total', coalesce((select sum(owed) from public.ha_fin_driver_dues()), 0),
    'dues', coalesce((select jsonb_agg(x order by x.owed desc) from (select d.driver_id as id, d.owed, d.rides, coalesce(p.full_name, p.username, '') as name, p.phone from public.ha_fin_driver_dues() d left join public.profiles p on p.id = d.driver_id order by d.owed desc limit 50) x), '[]'::jsonb),
    'top_drivers', coalesce((select jsonb_agg(x) from (select e.driver_id as id, coalesce(p.full_name, p.username, '') as name, sum(e.commission) as commission, count(*) as rides
        from public.ha_ride_earnings e left join public.profiles p on p.id = e.driver_id
       where e.finished_at >= f::timestamp at time zone 'Asia/Baghdad' and e.finished_at < t::timestamp at time zone 'Asia/Baghdad'
       group by e.driver_id, p.full_name, p.username order by sum(e.commission) desc limit 5) x), '[]'::jsonb),
    'entries', coalesce((select jsonb_agg(x order by x.on_date desc, x.id desc) from (select id, kind, category, title, amount, on_date, recurring_of, note from public.ha_fin_entries where not recurring and on_date >= f and on_date < t order by on_date desc, id desc limit 200) x), '[]'::jsonb),
    'templates', coalesce((select jsonb_agg(x order by x.id) from (select id, kind, category, title, amount, on_date, stopped from public.ha_fin_entries where recurring) x), '[]'::jsonb),
    'plan_prices', coalesce((select jsonb_agg(jsonb_build_object('kind', kind, 'label', label, 'icon', icon, 'price', price_30d) order by sort) from public.ha_plan_settings), '[]'::jsonb)
  ) into out;
  return out;
end $$;
grant execute on function public.ha_fin_summary(text) to authenticated;

-- إضافة دخل/مصروف (p_recurring = يتكرر كل شهر: نحفظ قالب + نسخة الشهر الحالي)
create or replace function public.ha_fin_add(p_kind text, p_title text, p_amount bigint, p_category text default 'other', p_date date default null, p_recurring boolean default false, p_note text default null) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare d date := coalesce(p_date, (now() at time zone 'Asia/Baghdad')::date); tid bigint; rid bigint;
begin
  perform public.ha_fin_guard();
  if p_kind not in ('expense', 'income') then raise exception 'نوع غلط'; end if;
  if coalesce(btrim(p_title), '') = '' then raise exception 'اكتب العنوان'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'المبلغ غلط'; end if;
  if p_recurring then
    insert into public.ha_fin_entries(kind, category, title, amount, on_date, recurring, note, created_by) values (p_kind, coalesce(p_category, 'other'), btrim(p_title), p_amount, d, true, p_note, auth.uid()) returning id into tid;
    insert into public.ha_fin_entries(kind, category, title, amount, on_date, recurring_of, note, created_by) values (p_kind, coalesce(p_category, 'other'), btrim(p_title), p_amount, d, tid, p_note, auth.uid()) returning id into rid;
    return rid;
  end if;
  insert into public.ha_fin_entries(kind, category, title, amount, on_date, note, created_by) values (p_kind, coalesce(p_category, 'other'), btrim(p_title), p_amount, d, p_note, auth.uid()) returning id into rid;
  return rid;
end $$;
grant execute on function public.ha_fin_add(text, text, bigint, text, date, boolean, text) to authenticated;

create or replace function public.ha_fin_delete(p_id bigint) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.ha_fin_guard();
  delete from public.ha_fin_entries where id = p_id and not recurring;
  return found;
end $$;
grant execute on function public.ha_fin_delete(bigint) to authenticated;

create or replace function public.ha_fin_stop_recurring(p_id bigint, p_stop boolean default true) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.ha_fin_guard();
  update public.ha_fin_entries set stopped = p_stop where id = p_id and recurring;
  return found;
end $$;
grant execute on function public.ha_fin_stop_recurring(bigint, boolean) to authenticated;

create or replace function public.ha_fin_set_cash(p_cash bigint, p_zaincash bigint, p_other bigint) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.ha_fin_guard();
  update public.ha_fin_cash set cash = greatest(0, coalesce(p_cash, 0)), zaincash = greatest(0, coalesce(p_zaincash, 0)), other = greatest(0, coalesce(p_other, 0)), updated_at = now() where id = 1;
  return true;
end $$;
grant execute on function public.ha_fin_set_cash(bigint, bigint, bigint) to authenticated;

create or replace function public.ha_fin_set_price(p_kind text, p_price bigint) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.ha_fin_guard();
  update public.ha_plan_settings set price_30d = greatest(0, coalesce(p_price, 0)) where kind = p_kind;
  return found;
end $$;
grant execute on function public.ha_fin_set_price(text, bigint) to authenticated;

-- السائق سلّم عمولات
create or replace function public.ha_fin_collect(p_driver uuid, p_amount bigint, p_note text default null) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare left_ bigint;
begin
  perform public.ha_fin_guard();
  if p_amount is null or p_amount <= 0 then raise exception 'المبلغ غلط'; end if;
  insert into public.ha_fin_collections(driver_id, amount, note, created_by) values (p_driver, p_amount, nullif(btrim(coalesce(p_note, '')), ''), auth.uid());
  select coalesce(owed, 0) into left_ from public.ha_fin_driver_dues() where driver_id = p_driver;
  begin insert into public.notifications(user_id, title, message, link, kind) values (p_driver, 'استلمنا العمولات ✅', 'انسجل استلام ' || to_char(p_amount, 'FM999,999,999') || ' د.ع من عمولات رحلاتك. الباقي: ' || to_char(coalesce(left_, 0), 'FM999,999,999') || ' د.ع', 'my-earnings.html', 'finance'); exception when others then null; end;
  return coalesce(left_, 0);
end $$;
grant execute on function public.ha_fin_collect(uuid, bigint, text) to authenticated;

-- تذكير السواق اللي بذمتهم عمولات (مرة باليوم لكل سائق)
create or replace function public.ha_fin_remind_dues() returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare d record; n int := 0;
begin
  perform public.ha_fin_guard();
  for d in select * from public.ha_fin_driver_dues() loop
    continue when exists (select 1 from public.ha_fin_reminders r where r.driver_id = d.driver_id and r.at > now() - interval '20 hours');
    insert into public.ha_fin_reminders(driver_id, at) values (d.driver_id, now()) on conflict (driver_id) do update set at = now();
    begin insert into public.notifications(user_id, title, message, link, kind) values (d.driver_id, 'تذكير بعمولات التطبيق 🔔', 'عليك ' || to_char(d.owed, 'FM999,999,999') || ' د.ع عمولات من ' || d.rides || ' رحلة كاش. سلّمها للإدارة أو ادفعها من المحفظة.', 'wallet.html', 'finance'); exception when others then null; end;
    n := n + 1;
  end loop;
  return n;
end $$;
grant execute on function public.ha_fin_remind_dues() to authenticated;

-- أول كل شهر: ملخص الشهر اللي فات للأدمن الرئيسي + تحذير إذا الصندوق أقل من أرصدة الناس (يستدعيها daily.mjs)
create or replace function public.ha_fin_monthly_push() returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare today date := (now() at time zone 'Asia/Baghdad')::date; m date := date_trunc('month', today)::date; pm date := (m - interval '1 month')::date;
  a jsonb; man bigint; ex bigint; inc bigint; wal bigint; box bigint;
begin
  perform public.ha_fin_recurring_tick();
  if extract(day from today) > 5 or exists (select 1 from public.ha_fin_month_log where month = m) then return false; end if;
  a := public.ha_fin_auto_income(pm, m);
  select coalesce(sum(amount) filter (where kind = 'income'), 0), coalesce(sum(amount) filter (where kind = 'expense'), 0) into man, ex from public.ha_fin_entries where not recurring and on_date >= pm and on_date < m;
  inc := (a->>'ride')::bigint + (a->>'transfer')::bigint + (a->>'plans')::bigint + (a->>'recharge')::bigint + man;
  select coalesce(sum(balance), 0) into wal from public.ha_wallets;
  select cash + zaincash + other into box from public.ha_fin_cash where id = 1;
  insert into public.ha_fin_month_log(month) values (m) on conflict do nothing;
  insert into public.notifications(user_id, title, message, link, kind)
    select a2.user_id, 'حسابات شهر ' || to_char(pm, 'MM/YYYY') || ' 📊', 'الداخل ' || to_char(inc, 'FM999,999,999') || ' • المصاريف ' || to_char(ex, 'FM999,999,999') || ' • الصافي ' || to_char(inc - ex, 'FM999,999,999') || ' د.ع'
           || case when coalesce(box, 0) < wal then E'\n⚠️ الصندوق أقل من أرصدة الناس بالمحافظ' else '' end, 'admin-finance.html', 'finance'
      from public.app_admins a2 where a2.is_active and a2.is_super_admin;
  return true;
end $$;
revoke all on function public.ha_fin_monthly_push() from public, anon, authenticated;

commit;
notify pgrst, 'reload schema';
