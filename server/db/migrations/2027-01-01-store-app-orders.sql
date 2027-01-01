-- حسابات متجري: جلب طلبات التطبيق الموصلة الخاصة بصاحب المتجر حتى تنضاف كفواتير بيع بانتظار الاعتماد.
-- قراءة فقط: ما يغير أي طلب. كل سطر يرجع بس إذا المادة تخص المستخدم (seller_user_id أو متجر يملكه).
begin;
set local lock_timeout = '15s';

create or replace function public.ha_store_app_orders(p_days int default 60)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  res jsonb;
begin
  if me is null then return '[]'::jsonb; end if;
  select coalesce(jsonb_agg(x order by x->>'at' desc), '[]'::jsonb) into res
  from (
    select jsonb_build_object(
      'id', o.id::text,
      'at', o.created_at,
      'name', coalesce(to_jsonb(o)->>'customer_name', ''),
      'phone', coalesce(to_jsonb(o)->>'phone', ''),
      'pay', coalesce(to_jsonb(o)->>'payment_method', ''),
      'items', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'name', coalesce(to_jsonb(i)->>'product_name', 'منتج'),
          'opt', coalesce(to_jsonb(i)->>'option_text', ''),
          'product_id', to_jsonb(i)->>'product_id',
          'qty', coalesce(i.quantity, 1),
          'price', coalesce(i.unit_price, 0)
        ) order by i.id), '[]'::jsonb)
        from public.shop_order_items i
        where i.order_id = o.id
          and (i.seller_user_id = me
               or i.business_id in (select b.id from public.shop_businesses b where b.owner_user_id = me))
      )
    ) x
    from public.shop_orders o
    where o.status = 'delivered'
      and o.created_at > now() - make_interval(days => greatest(1, least(coalesce(p_days, 60), 365)))
      and exists (
        select 1 from public.shop_order_items i
        where i.order_id = o.id
          and (i.seller_user_id = me
               or i.business_id in (select b.id from public.shop_businesses b where b.owner_user_id = me))
      )
    limit 300
  ) t;
  return res;
end $$;

revoke all on function public.ha_store_app_orders(int) from public, anon;
grant execute on function public.ha_store_app_orders(int) to authenticated;

commit;
notify pgrst, 'reload schema';
