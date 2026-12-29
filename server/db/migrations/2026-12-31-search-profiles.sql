-- 2026-12-31: بحث واحد لكل التطبيق + صفحة صاحب الشغل العامة
begin;

-- البحث: يرجّع بس الشغلات المنشورة والمعتمدة. كل قسم بوحده حتى إذا جدول ناقص ما يوكف الباقي.
create or replace function public.ha_global_search(p_q text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare t text := btrim(coalesce(p_q,'')); pat text; out jsonb := '{}'::jsonb; j jsonb;
begin
  if char_length(t) < 2 then return out; end if;
  pat := '%' || replace(replace(t, '%', ''), '_', '') || '%';
  begin
    select coalesce(jsonb_agg(x), '[]') into j from (
      select jsonb_build_object('id', p.id, 'name', p.name, 'price', coalesce(p.discount_price, p.price), 'image', p.image_url, 'store', b.name, 'store_id', b.id) x
      from public.products p left join public.shop_businesses b on b.id = p.business_id
      where coalesce(p.is_active, true) and (b.id is null or (coalesce(b.is_active, true) and coalesce(b.approval_status, 'approved') = 'approved'))
        and (p.name ilike pat or p.description ilike pat) order by p.created_at desc limit 8) q;
    out := out || jsonb_build_object('products', j);
  exception when others then null; end;
  begin
    select coalesce(jsonb_agg(x), '[]') into j from (
      select jsonb_build_object('id', b.id, 'name', b.name, 'image', b.image_url, 'place', b.location_text, 'owner', b.owner_user_id, 'section', b.section_key) x
      from public.shop_businesses b where coalesce(b.is_active, true) and coalesce(b.approval_status, 'approved') = 'approved'
        and (b.name ilike pat or b.description ilike pat or b.location_text ilike pat) order by b.sort_order nulls last, b.created_at desc limit 6) q;
    out := out || jsonb_build_object('stores', j);
  exception when others then null; end;
  begin
    select coalesce(jsonb_agg(x), '[]') into j from (
      select jsonb_build_object('id', c.id, 'name', c.name, 'icon', c.icon, 'image', c.image_url) x
      from public.service_categories c where coalesce(c.is_active, true) and (c.name ilike pat or c.description ilike pat) order by c.sort_order nulls last limit 6) q;
    out := out || jsonb_build_object('services', j);
  exception when others then null; end;
  begin
    select coalesce(jsonb_agg(x), '[]') into j from (
      select jsonb_build_object('id', s.id, 'name', coalesce(s.name, s.full_name), 'image', s.image_url, 'place', concat_ws(' - ', s.governorate, s.area),
        'owner', s.owner_user_id, 'price', coalesce(s.price_from, s.starting_price), 'category', c.name) x
      from public.service_providers s left join public.service_categories c on c.id = s.category_id
      where coalesce(s.is_active, true) and (coalesce(s.name, s.full_name) ilike pat or s.description ilike pat or s.skills::text ilike pat or c.name ilike pat or s.other_profession ilike pat)
      order by s.is_verified desc nulls last, s.sort_order nulls last limit 8) q;
    out := out || jsonb_build_object('providers', j);
  exception when others then null; end;
  begin
    select coalesce(jsonb_agg(x), '[]') into j from (
      select jsonb_build_object('id', r.id, 'title', r.title, 'price', r.price, 'currency', r.currency, 'period', r.period, 'place', concat_ws(' - ', r.governorate, r.city), 'image', r.images[1], 'owner', r.owner) x
      from public.ha_rentals r where r.status = 'approved' and (r.title ilike pat or r.description ilike pat or r.city ilike pat or r.governorate ilike pat)
      order by r.created_at desc limit 6) q;
    out := out || jsonb_build_object('rentals', j);
  exception when others then null; end;
  begin
    select coalesce(jsonb_agg(x), '[]') into j from (
      select jsonb_build_object('id', a.id, 'title', a.title, 'price', a.price, 'currency', a.currency, 'place', concat_ws(' - ', a.governorate, a.city), 'image', a.images[1], 'owner', a.owner) x
      from public.ha_classifieds a where coalesce(a.status, 'available') not in ('sold','hidden','deleted','rejected','pending')
        and (a.title ilike pat or a.description ilike pat or a.category ilike pat) order by a.created_at desc limit 6) q;
    out := out || jsonb_build_object('classifieds', j);
  exception when others then null; end;
  if auth.uid() is not null then
    begin
      select coalesce(jsonb_agg(x), '[]') into j from (
        select jsonb_build_object('id', p.id, 'name', coalesce(p.full_name, p.username), 'username', p.username, 'avatar', p.avatar_url) x
        from public.profiles p where p.id <> auth.uid() and (p.full_name ilike pat or p.username ilike pat) and coalesce(p.full_name,'') <> 'حساب محذوف'
        order by p.last_seen_at desc nulls last limit 6) q;
      out := out || jsonb_build_object('people', j);
    exception when others then null; end;
  end if;
  return out;
end $$;
grant execute on function public.ha_global_search(text) to anon, authenticated;

-- صفحة صاحب الشغل: معلومات عامة بس (بدون رقم الموبايل، التواصل من الرسائل والاتصال داخل التطبيق)
create or replace function public.ha_public_profile(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare out jsonb; j jsonb;
begin
  select jsonb_build_object('id', p.id, 'name', coalesce(p.full_name, p.username, 'مستخدم'), 'username', p.username, 'avatar', p.avatar_url,
      'governorate', p.governorate, 'bio', p.bio, 'since', p.created_at,
      'online', p.last_seen_at > now() - interval '10 minutes' and coalesce(p.show_last_seen, true))
  into out from public.profiles p where p.id = p_user and coalesce(p.full_name,'') <> 'حساب محذوف';
  if out is null then return null; end if;
  begin
    select jsonb_build_object('count', count(*), 'avg', round(coalesce(avg(rating), 0)::numeric, 1)) into j
    from public.app_ratings where target_type = 'person' and target_key = p_user::text;
    out := out || jsonb_build_object('rating', j);
  exception when others then null; end;
  begin
    select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name, 'image', b.image_url, 'place', b.location_text, 'section', b.section_key)), '[]') into j
    from public.shop_businesses b where b.owner_user_id = p_user and coalesce(b.is_active, true) and coalesce(b.approval_status, 'approved') = 'approved';
    out := out || jsonb_build_object('stores', j);
  exception when others then null; end;
  begin
    select coalesce(jsonb_agg(x), '[]') into j from (select jsonb_build_object('id', p.id, 'name', p.name, 'price', coalesce(p.discount_price, p.price), 'image', p.image_url) x
      from public.products p where p.seller_user_id = p_user and coalesce(p.is_active, true) order by p.created_at desc limit 12) q;
    out := out || jsonb_build_object('products', j);
  exception when others then null; end;
  begin
    select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', coalesce(s.name, s.full_name), 'image', s.image_url, 'category', c.name, 'skills', s.skills,
        'place', concat_ws(' - ', s.governorate, s.area), 'price', coalesce(s.price_from, s.starting_price), 'price_note', s.price_note,
        'hours', s.working_hours, 'about', s.description, 'available', s.is_available, 'verified', s.is_verified)), '[]') into j
    from public.service_providers s left join public.service_categories c on c.id = s.category_id
    where s.owner_user_id = p_user and coalesce(s.is_active, true);
    out := out || jsonb_build_object('services', j);
  exception when others then null; end;
  begin
    select jsonb_build_object('role', t.role_type, 'vehicle', concat_ws(' ', t.vehicle_type, t.vehicle_model, t.vehicle_color), 'rating', t.rating, 'online', t.is_online) into j
    from public.transport_profiles t where t.user_id = p_user and t.status = 'approved';
    out := out || jsonb_build_object('driver', j);
  exception when others then null; end;
  begin
    select coalesce(jsonb_agg(x), '[]') into j from (select jsonb_build_object('id', r.id, 'title', r.title, 'price', r.price, 'currency', r.currency, 'period', r.period, 'image', r.images[1]) x
      from public.ha_rentals r where r.owner = p_user and r.status = 'approved' order by r.created_at desc limit 8) q;
    out := out || jsonb_build_object('rentals', j);
  exception when others then null; end;
  return out;
end $$;
grant execute on function public.ha_public_profile(uuid) to anon, authenticated;

-- دردشة الطلب: يرجّع الطرف الثاني بالطلب (بس إذا اللي يسأل طرف بنفس الطلب)
create or replace function public.ha_order_party(p_src text, p_id text) returns uuid
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); oid bigint; c uuid; s uuid;
begin
  if me is null then raise exception 'سجّل دخول أولاً'; end if;
  if p_id !~ '^[0-9]{1,18}$' then return null; end if;
  oid := p_id::bigint;
  if p_src = 'shop' then
    select o.customer_id into c from public.shop_orders o where o.id = oid;
    if c = me then
      select i.seller_user_id into s from public.shop_order_items i where i.order_id = oid and i.seller_user_id is not null limit 1;
      return s;
    end if;
    if exists (select 1 from public.shop_order_items i where i.order_id = oid and i.seller_user_id = me) then return c; end if;
    return null;
  elsif p_src = 'service' then
    select r.customer_id, sp.owner_user_id into c, s from public.service_requests r left join public.service_providers sp on sp.id = r.provider_id where r.id = oid;
    if c = me then return s; end if;
    if s = me then return c; end if;
    return null;
  end if;
  return null;
end $$;
grant execute on function public.ha_order_party(text, text) to authenticated;

notify pgrst, 'reload schema';
commit;
