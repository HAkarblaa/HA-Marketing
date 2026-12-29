-- 2026-12-31: «أرباحي» لأصحاب الشغل + إشعارات ذكية للزبائن
begin;

-- ───── أرباحي (صاحب المتجر ومقدم الخدمة). أرباح السائق تنحسب بالصفحة من Firebase ─────
create or replace function public.ha_my_earnings() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); d0 timestamptz := date_trunc('day', now() at time zone 'Asia/Baghdad') at time zone 'Asia/Baghdad';
  shop jsonb := null; svc jsonb := null;
begin
  if me is null then raise exception 'سجّل دخول أولاً'; end if;
  begin
    with x as (
      select o.id, o.status, o.created_at, sum(coalesce(i.line_total, i.unit_price * i.quantity, 0)) as amount
      from public.shop_order_items i join public.shop_orders o on o.id = i.order_id
      where i.seller_user_id = me and o.created_at > now() - interval '35 days'
      group by o.id, o.status, o.created_at)
    select case when count(*) = 0 then null else jsonb_build_object(
      'today', jsonb_build_object('orders', count(*) filter (where status in ('delivered','completed') and created_at >= d0),
                                  'amount', coalesce(sum(amount) filter (where status in ('delivered','completed') and created_at >= d0), 0)),
      'week',  jsonb_build_object('orders', count(*) filter (where status in ('delivered','completed') and created_at >= d0 - interval '6 days'),
                                  'amount', coalesce(sum(amount) filter (where status in ('delivered','completed') and created_at >= d0 - interval '6 days'), 0)),
      'month', jsonb_build_object('orders', count(*) filter (where status in ('delivered','completed') and created_at >= d0 - interval '29 days'),
                                  'amount', coalesce(sum(amount) filter (where status in ('delivered','completed') and created_at >= d0 - interval '29 days'), 0)),
      'open', count(*) filter (where status not in ('delivered','completed','cancelled','rejected')),
      'cancelled', count(*) filter (where status in ('cancelled','rejected') and created_at >= d0 - interval '29 days'),
      'days', (select coalesce(jsonb_agg(jsonb_build_object('d', dd, 'amount', coalesce((select sum(amount) from x where status in ('delivered','completed')
                  and (created_at at time zone 'Asia/Baghdad')::date = dd), 0)) order by dd), '[]'::jsonb)
               from generate_series((now() at time zone 'Asia/Baghdad')::date - 13, (now() at time zone 'Asia/Baghdad')::date, interval '1 day') g(dd0), lateral (select dd0::date as dd) z)
    ) end into shop from x;
  exception when others then shop := null;
  end;
  begin
    select case when count(*) = 0 then null else jsonb_build_object(
      'today', count(*) filter (where status = 'completed' and updated_at >= d0),
      'week',  count(*) filter (where status = 'completed' and updated_at >= d0 - interval '6 days'),
      'month', count(*) filter (where status = 'completed' and updated_at >= d0 - interval '29 days'),
      'open',  count(*) filter (where status in ('accepted','on_the_way','in_progress')),
      'new',   count(*) filter (where status in ('pending','new'))
    ) end into svc from public.service_requests where provider_id = me and created_at > now() - interval '35 days';
  exception when others then svc := null;
  end;
  return jsonb_build_object('shop', shop, 'service', svc);
end $$;
grant execute on function public.ha_my_earnings() to authenticated;

-- ───── إشعارات ذكية ─────
create table if not exists public.ha_nudge_log (
  user_id uuid not null,
  kind text not null,
  ref text not null default '',
  sent_at timestamptz not null default now(),
  primary key (user_id, kind, ref)
);
alter table public.ha_nudge_log enable row level security;

-- 1) بعد ما يوصل طلب التسوق: «قيّم طلبك»
create or replace function public.ha_nudge_shop_rate() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.status in ('delivered','completed') and coalesce(old.status,'') not in ('delivered','completed') and new.customer_id is not null then
    insert into public.ha_nudge_log(user_id, kind, ref) values (new.customer_id, 'rate_shop', new.id::text) on conflict do nothing;
    if found then perform public.ha_try_notify(new.customer_id, '⭐ وصلك طلبك؟', 'قيّم المتجر بنجمة وحدة، يساعد غيرك يختار صح 🙏', 'shop'); end if;
  end if;
  return new;
exception when others then return new;
end $$;
do $$ begin
  if to_regclass('public.shop_orders') is not null then
    drop trigger if exists ha_nudge_shop_rate on public.shop_orders;
    create trigger ha_nudge_shop_rate after update of status on public.shop_orders for each row execute function public.ha_nudge_shop_rate();
  end if;
end $$;

-- 2) بعد ما يخلص الفني: «قيّم الخدمة»
create or replace function public.ha_nudge_service_rate() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.status = 'completed' and coalesce(old.status,'') <> 'completed' and new.customer_id is not null then
    insert into public.ha_nudge_log(user_id, kind, ref) values (new.customer_id, 'rate_service', new.id::text) on conflict do nothing;
    if found then perform public.ha_try_notify(new.customer_id, '⭐ شلون كانت الخدمة؟', 'قيّم الفني حتى نخلي الأحسن يطلع أول 🙏', 'services'); end if;
  end if;
  return new;
exception when others then return new;
end $$;
do $$ begin
  if to_regclass('public.service_requests') is not null then
    drop trigger if exists ha_nudge_service_rate on public.service_requests;
    create trigger ha_nudge_service_rate after update of status on public.service_requests for each row execute function public.ha_nudge_service_rate();
  end if;
end $$;

-- 3) يناديها السيرفر مرة باليوم (6 المسا بغداد): اللي غايب من 3-14 يوم «اشتقنالك»، مرة كل 7 أيام، لحد 300 باليوم
create or replace function public.ha_nudge_daily() returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare r record; n int := 0; d text := to_char(now() at time zone 'Asia/Baghdad', 'YYYY-MM-DD');
begin
  insert into public.ha_nudge_log(user_id, kind, ref) values ('00000000-0000-0000-0000-000000000000', 'daily_run', d) on conflict do nothing;
  if not found then return 0; end if;
  for r in
    select p.id from public.profiles p
    where p.last_seen_at between now() - interval '14 days' and now() - interval '3 days'
      and not exists (select 1 from public.ha_nudge_log l where l.user_id = p.id and l.kind = 'comeback' and l.sent_at > now() - interval '7 days')
    order by p.last_seen_at desc limit 300
  loop
    insert into public.ha_nudge_log(user_id, kind, ref) values (r.id, 'comeback', d) on conflict do nothing;
    perform public.ha_try_notify(r.id, '👋 اشتقنالك!', 'عندك مهام يومية وعجلة الحظ تنتظرك، وأصدقاءك يلعبون هسه 🎮', 'general');
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.ha_nudge_daily() from public, anon, authenticated;

notify pgrst, 'reload schema';
commit;
