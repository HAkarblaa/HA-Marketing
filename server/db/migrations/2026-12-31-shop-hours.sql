-- 2026-12-31: أوقات دوام المتجر ووقت التوصيل
-- صاحب المتجر يحدد من لاوين يفتح، وشكد ياخذ التوصيل تقريباً. الزبون يشوف «مفتوح / مسدود» ووقت التوصيل.
begin;

alter table public.shop_businesses add column if not exists open_time time;
alter table public.shop_businesses add column if not exists close_time time;
alter table public.shop_businesses add column if not exists delivery_minutes int check (delivery_minutes between 5 and 600);

create or replace function public.ha_shop_set_hours(p_business bigint, p_open time, p_close time, p_minutes int) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then raise exception 'سجّل دخول' using errcode = '42501'; end if;
  if not exists (select 1 from public.shop_businesses b where b.id = p_business
                  and (b.owner_user_id = auth.uid() or b.created_by = auth.uid() or coalesce(public.is_super_admin(), false))) then
    raise exception 'هذا مو متجرك';
  end if;
  if p_minutes is not null and (p_minutes < 5 or p_minutes > 600) then raise exception 'وقت التوصيل بين 5 و600 دقيقة'; end if;
  update public.shop_businesses set open_time = p_open, close_time = p_close, delivery_minutes = p_minutes, updated_at = now() where id = p_business;
end $$;
grant execute on function public.ha_shop_set_hours(bigint, time, time, int) to authenticated;

notify pgrst, 'reload schema';
commit;
