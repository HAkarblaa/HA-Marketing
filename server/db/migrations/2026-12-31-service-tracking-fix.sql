-- 2026-12-31: تصليح ربط الفني بالطلب (الطلب العام: assigned_employee_id، طلب الفني: service_providers.owner_user_id)
begin;
create or replace function public.ha_service_order_parties(p_source text, p_order bigint, out customer uuid, out provider_user uuid, out provider_name text)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if p_source = 'orders' then
    select o.customer_id, o.assigned_employee_id, coalesce(nullif(p.full_name, ''), p.username)
      into customer, provider_user, provider_name
      from public.orders o left join public.profiles p on p.id = o.assigned_employee_id where o.id = p_order;
  elsif p_source = 'requests' then
    select r.customer_id, sp.owner_user_id, sp.name
      into customer, provider_user, provider_name
      from public.service_requests r left join public.service_providers sp on sp.id = r.provider_id where r.id = p_order;
  end if;
end $$;
revoke all on function public.ha_service_order_parties(text, bigint) from public, anon, authenticated;
notify pgrst, 'reload schema';
commit;
