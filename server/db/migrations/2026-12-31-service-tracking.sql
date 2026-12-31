-- 2026-12-31: موقع الفني وهو بالطريق للزبون
-- الفني (صاحب الطلب المقبول) يدز موقعه كل شوية، والزبون صاحب الطلب بس يقراه.
begin;

create table if not exists public.ha_service_tracking (
  source text not null check (source in ('orders','requests')),
  order_id bigint not null,
  provider_user uuid not null,
  lat double precision not null,
  lng double precision not null,
  updated_at timestamptz not null default now(),
  primary key (source, order_id)
);
alter table public.ha_service_tracking enable row level security;

create or replace function public.ha_service_order_parties(p_source text, p_order bigint, out customer uuid, out provider_user uuid, out provider_name text)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if p_source = 'orders' then
    execute 'select o.customer_id, sp.user_id, coalesce(sp.name, sp.full_name) from public.orders o left join public.service_providers sp on sp.id = o.provider_id where o.id = $1'
      into customer, provider_user, provider_name using p_order;
  elsif p_source = 'requests' then
    execute 'select r.customer_id, sp.user_id, coalesce(sp.name, sp.full_name) from public.service_requests r left join public.service_providers sp on sp.id = r.provider_id where r.id = $1'
      into customer, provider_user, provider_name using p_order;
  end if;
end $$;
revoke all on function public.ha_service_order_parties(text, bigint) from public, anon, authenticated;

create or replace function public.ha_service_track_set(p_source text, p_order bigint, p_lat double precision, p_lng double precision) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare pp record;
begin
  if auth.uid() is null then return false; end if;
  select * into pp from public.ha_service_order_parties(p_source, p_order);
  if pp.provider_user is distinct from auth.uid() then return false; end if;
  if p_lat not between -90 and 90 or p_lng not between -180 and 180 then return false; end if;
  insert into public.ha_service_tracking(source, order_id, provider_user, lat, lng, updated_at)
  values (p_source, p_order, auth.uid(), p_lat, p_lng, now())
  on conflict (source, order_id) do update set lat = excluded.lat, lng = excluded.lng, updated_at = now(), provider_user = excluded.provider_user;
  return true;
end $$;
grant execute on function public.ha_service_track_set(text, bigint, double precision, double precision) to authenticated;

create or replace function public.ha_service_track_get(p_source text, p_order bigint) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare pp record; t public.ha_service_tracking;
begin
  select * into pp from public.ha_service_order_parties(p_source, p_order);
  if pp.customer is distinct from auth.uid() then return null; end if;
  select * into t from public.ha_service_tracking where source = p_source and order_id = p_order;
  if not found then return null; end if;
  return jsonb_build_object('lat', t.lat, 'lng', t.lng, 'at', t.updated_at, 'name', pp.provider_name);
end $$;
grant execute on function public.ha_service_track_get(text, bigint) to authenticated;

notify pgrst, 'reload schema';
commit;
