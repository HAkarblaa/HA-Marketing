-- عمولة التطبيق على مقدّمي الخدمة وأصحاب المتاجر (2027-01-01). السواق عمولتهم بـ ha_transport_settings من قبل.
-- المتجر: نسبة من مبيعات البائع بكل طلب يتوصل. مقدّم الخدمة: نسبة من المبلغ اللي يكتبه لما يخلص الشغل (طلب الخدمة ما بي سعر).
-- العمولة تنكتب ديناً على الشغيل، والأدمن الرئيسي يستلمها بـ admin-commission.html فتنضاف دخل بـ «حسابات HA».
begin;
set local lock_timeout = '15s';

create table if not exists public.ha_work_comm_settings (
  id int primary key default 1 check (id = 1),
  shop_pct numeric(5,2) not null default 0 check (shop_pct between 0 and 50),
  service_pct numeric(5,2) not null default 0 check (service_pct between 0 and 50),
  updated_at timestamptz not null default now()
);
insert into public.ha_work_comm_settings(id) values (1) on conflict do nothing;
alter table public.ha_work_comm_settings enable row level security;
drop policy if exists wcs_read on public.ha_work_comm_settings;
create policy wcs_read on public.ha_work_comm_settings for select to authenticated using (true);
grant select on public.ha_work_comm_settings to authenticated;

create table if not exists public.ha_work_commissions (
  id bigserial primary key,
  kind text not null check (kind in ('shop', 'service')),
  ref text not null unique,
  worker_id uuid not null,
  base bigint not null default 0,
  commission bigint not null check (commission > 0),
  created_at timestamptz not null default now(),
  collected_at timestamptz,
  collected_by uuid
);
create index if not exists ha_work_commissions_worker on public.ha_work_commissions(worker_id, collected_at);
alter table public.ha_work_commissions enable row level security;
drop policy if exists wc_own on public.ha_work_commissions;
create policy wc_own on public.ha_work_commissions for select to authenticated using (worker_id = auth.uid());
grant select on public.ha_work_commissions to authenticated;

do $$ begin
  if to_regproc('public.ha_audit_trg') is not null then
    execute 'drop trigger if exists ha_audit on public.ha_work_comm_settings';
    execute 'create trigger ha_audit after update on public.ha_work_comm_settings for each row execute function public.ha_audit_trg(''all'')';
  end if;
end $$;

create or replace function public.ha_work_comm_trg() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare s public.ha_work_comm_settings; x record; c bigint;
begin
  begin
    select * into s from public.ha_work_comm_settings where id = 1;
    if TG_TABLE_NAME = 'shop_orders' then
      if s.shop_pct > 0 and new.status in ('delivered', 'completed') and coalesce(old.status, '') not in ('delivered', 'completed') then
        for x in select seller_user_id u, sum(coalesce(line_total, unit_price * quantity, 0))::bigint amt
                   from public.shop_order_items where order_id = new.id and seller_user_id is not null group by 1 loop
          c := round(x.amt * s.shop_pct / 100);
          if c > 0 then
            insert into public.ha_work_commissions(kind, ref, worker_id, base, commission)
              values ('shop', 'shop:' || new.id || ':' || x.u, x.u, x.amt, c) on conflict (ref) do nothing;
          end if;
        end loop;
      end if;
    end if;
  exception when others then null; end;
  return new;
end $$;

do $$ begin
  if to_regclass('public.shop_orders') is not null then
    execute 'drop trigger if exists ha_work_comm on public.shop_orders';
    execute 'create trigger ha_work_comm after update of status on public.shop_orders for each row execute function public.ha_work_comm_trg()';
  end if;
  if to_regclass('public.service_requests') is not null then
    execute 'drop trigger if exists ha_work_comm on public.service_requests';
  end if;
end $$;

-- الأدمن: النسب + منو عليه عمولة
create or replace function public.ha_admin_comm_get() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare s public.ha_work_comm_settings; m timestamptz := date_trunc('month', now() at time zone 'Asia/Baghdad') at time zone 'Asia/Baghdad';
begin
  if not coalesce(public.is_super_admin(), false) then raise exception 'Not allowed'; end if;
  select * into s from public.ha_work_comm_settings where id = 1;
  return jsonb_build_object(
    'ride_pct', (select commission_pct from public.ha_transport_settings where id = 1),
    'shop_pct', s.shop_pct, 'service_pct', s.service_pct,
    'month', jsonb_build_object(
      'shop', (select coalesce(sum(commission), 0) from public.ha_work_commissions where kind = 'shop' and created_at >= m),
      'service', (select coalesce(sum(commission), 0) from public.ha_work_commissions where kind = 'service' and created_at >= m),
      'ride', (select coalesce(sum(commission), 0) from public.ha_ride_earnings where finished_at >= m)),
    'owed', (select coalesce(sum(commission), 0) from public.ha_work_commissions where collected_at is null),
    'dues', coalesce((select jsonb_agg(jsonb_build_object('worker', d.worker_id, 'kind', d.kind, 'n', d.n, 'amount', d.amt, 'since', d.since,
        'name', coalesce(p.full_name, p.username, 'شغيل'), 'phone', p.phone) order by d.amt desc)
      from (select worker_id, kind, count(*) n, sum(commission) amt, min(created_at) since from public.ha_work_commissions where collected_at is null group by 1, 2) d
      left join public.profiles p on p.id = d.worker_id), '[]'::jsonb));
end $$;
grant execute on function public.ha_admin_comm_get() to authenticated;

create or replace function public.ha_admin_comm_set(p_shop_pct numeric, p_service_pct numeric) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not coalesce(public.is_super_admin(), false) then raise exception 'Not allowed'; end if;
  if (p_shop_pct is not null and (p_shop_pct < 0 or p_shop_pct > 50)) or (p_service_pct is not null and (p_service_pct < 0 or p_service_pct > 50)) then
    raise exception 'النسبة لازم بين 0 و 50'; end if;
  update public.ha_work_comm_settings set shop_pct = round(coalesce(p_shop_pct, shop_pct), 2),
    service_pct = round(coalesce(p_service_pct, service_pct), 2), updated_at = now() where id = 1;
  return true;
end $$;
grant execute on function public.ha_admin_comm_set(numeric, numeric) to authenticated;

-- استلمت العمولة: تنسجل دخل بحسابات HA
create or replace function public.ha_admin_comm_collect(p_worker uuid, p_kind text) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare amt bigint; nm text;
begin
  if not coalesce(public.is_super_admin(), false) then raise exception 'Not allowed'; end if;
  with u as (update public.ha_work_commissions set collected_at = now(), collected_by = auth.uid()
              where worker_id = p_worker and kind = p_kind and collected_at is null returning commission)
  select coalesce(sum(commission), 0) into amt from u;
  if amt > 0 then
    nm := coalesce((select coalesce(full_name, username) from public.profiles where id = p_worker), 'شغيل');
    begin
      insert into public.ha_fin_entries(kind, category, title, amount, created_by)
        values ('income', 'commission', left('عمولة ' || case p_kind when 'shop' then 'متجر' else 'خدمة' end || ' — ' || nm, 120), amt, auth.uid());
    exception when others then null; end;
    perform public.ha_try_notify(p_worker, '✅ انستلمت العمولة', 'استلمنا ' || amt || ' دينار عمولة التطبيق. شكراً إلك.', 'general');
  end if;
  return amt;
end $$;
grant execute on function public.ha_admin_comm_collect(uuid, text) to authenticated;

create or replace function public.ha_admin_comm_remind(p_worker uuid) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare amt bigint;
begin
  if not coalesce(public.is_super_admin(), false) then raise exception 'Not allowed'; end if;
  select coalesce(sum(commission), 0) into amt from public.ha_work_commissions where worker_id = p_worker and collected_at is null;
  if amt > 0 then
    perform public.ha_try_notify(p_worker, '💸 عمولة التطبيق', 'عليك ' || amt || ' دينار عمولة للتطبيق. تواصل ويانا بالدعم حتى تسددها.', 'general');
  end if;
  return amt;
end $$;
grant execute on function public.ha_admin_comm_remind(uuid) to authenticated;

-- الشغيل يشوف شكد عليه
create or replace function public.ha_my_comm() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'shop_pct', (select shop_pct from public.ha_work_comm_settings where id = 1),
    'service_pct', (select service_pct from public.ha_work_comm_settings where id = 1),
    'owed', (select coalesce(sum(commission), 0) from public.ha_work_commissions where worker_id = auth.uid() and collected_at is null),
    'n', (select count(*) from public.ha_work_commissions where worker_id = auth.uid() and collected_at is null))
$$;
grant execute on function public.ha_my_comm() to authenticated;

-- مقدّم الخدمة يكتب شكد أخذ لما يخلص الشغل: العمولة نسبة منه
create or replace function public.ha_service_done_price(p_id text, p_amount bigint) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); pct numeric; c bigint; ok boolean;
begin
  if me is null then raise exception 'سجّل دخول أولاً'; end if;
  if p_amount is null or p_amount < 0 or p_amount > 100000000 then raise exception 'اكتب المبلغ صح'; end if;
  execute 'select exists (select 1 from public.service_requests where id::text = $1 and provider_id = $2 and status = ''completed'')' into ok using p_id, me;
  if not coalesce(ok, false) then raise exception 'الطلب مو إلك أو بعده ما خلص'; end if;
  select service_pct into pct from public.ha_work_comm_settings where id = 1;
  c := round(p_amount * coalesce(pct, 0) / 100);
  if c > 0 then
    insert into public.ha_work_commissions(kind, ref, worker_id, base, commission) values ('service', 'svc:' || p_id, me, p_amount, c)
      on conflict (ref) do update set base = excluded.base, commission = excluded.commission where ha_work_commissions.collected_at is null;
  end if;
  return c;
end $$;
grant execute on function public.ha_service_done_price(text, bigint) to authenticated;

commit;
notify pgrst, 'reload schema';
