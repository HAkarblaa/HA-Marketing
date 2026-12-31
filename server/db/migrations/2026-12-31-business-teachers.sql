-- 2026-12-31: المدرّسين المقبولين (study_teachers) يكدرون يفتحون «طلابي» ويدعون طلابهم؛ إشعار الانضمام حسب نوع الشغل.
begin;
set local lock_timeout = '15s';

create or replace function public.ha_biz_eligible(p_uid uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare out jsonb := '[]'::jsonb; v text; rt text;
begin
  begin execute 'select name from public.shop_businesses where owner_user_id = $1 and coalesce(approval_status, ''approved'') = ''approved'' and coalesce(is_active, true) order by created_at limit 1' into v using p_uid;
    if v is not null then out := out || jsonb_build_object('kind', 'shop', 'name', v); end if; exception when others then null; end;
  begin execute 'select role_type from public.transport_profiles where user_id = $1 and status = ''approved''' into rt using p_uid;
    if rt is not null then out := out || jsonb_build_object('kind', case when rt = 'delivery_driver' then 'delivery' else 'taxi' end); end if; exception when others then null; end;
  begin execute 'select 1 from public.transport_directory where user_id = $1 and coalesce(is_active, true) and coalesce(status, ''approved'') = ''approved'' limit 1' into v using p_uid;
    if v is not null then out := out || jsonb_build_object('kind', 'line'); end if; exception when others then null; end;
  v := null;
  begin execute 'select coalesce(name, full_name) from public.service_providers where owner_user_id = $1 and coalesce(is_active, true) limit 1' into v using p_uid;
    if v is not null then out := out || jsonb_build_object('kind', 'service', 'name', v); end if; exception when others then null; end;
  begin
    if exists (select 1 from public.marketplace_applications where user_id = p_uid and status = 'approved' and role_type = 'service_provider') and not out @> '[{"kind":"service"}]' then out := out || jsonb_build_object('kind', 'service'); end if;
    if exists (select 1 from public.marketplace_applications where user_id = p_uid and status = 'approved' and role_type = 'sports_manager') then out := out || jsonb_build_object('kind', 'sports'); end if;
    if exists (select 1 from public.marketplace_applications where user_id = p_uid and status = 'approved' and role_type = 'games_manager') then out := out || jsonb_build_object('kind', 'games'); end if;
  exception when others then null; end;
  v := null;
  begin execute 'select coalesce(nullif(display_name, ''''), ''مدرّس'') from public.study_teachers where user_id = $1 and coalesce(is_approved, false) and coalesce(is_active, true) limit 1' into v using p_uid;
    if v is not null then out := out || jsonb_build_object('kind', 'teacher', 'name', 'الأستاذ ' || v); end if; exception when others then null; end;
  begin execute 'select 1 from public.study_access_profiles where user_id = $1 and role_type = ''teacher'' and coalesce(status, ''approved'') = ''approved'' limit 1' into v using p_uid;
    if v is not null and not out @> '[{"kind":"teacher"}]' then out := out || jsonb_build_object('kind', 'teacher'); end if; exception when others then null; end;
  return out;
end $$;
revoke all on function public.ha_biz_eligible(uuid) from public, anon, authenticated;

create or replace function public.ha_biz_join(p_code text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); b public.ha_biz; nm text; c text := upper(btrim(coalesce(p_code, '')));
begin
  if me is null then return jsonb_build_object('ok', false, 'why', 'login'); end if;
  select * into b from public.ha_biz where code = c or staff_code = c;
  if not found then return jsonb_build_object('ok', false, 'why', 'code'); end if;
  if b.owner_id = me then return jsonb_build_object('ok', false, 'why', 'self'); end if;
  select coalesce(full_name, username, 'مستخدم') into nm from public.profiles where id = me;
  if b.staff_code = c then
    if exists (select 1 from public.ha_biz_staff where biz_id = b.id and user_id = me and status in ('pending', 'active')) then
      return jsonb_build_object('ok', true, 'staff', true, 'already', true, 'name', b.name, 'biz', b.id);
    end if;
    insert into public.ha_biz_staff(biz_id, user_id) values (b.id, me) on conflict (biz_id, user_id) do update set status = 'pending', joined_at = now();
    perform public.ha_biz_notify(b.owner_id, 'طلب موظف جديد 👷', nm || ' يريد ينضم كموظف عندك. وافق عليه من موظفيني', 'my-staff.html?b=' || b.id);
    return jsonb_build_object('ok', true, 'staff', true, 'name', b.name, 'biz', b.id);
  end if;
  if exists (select 1 from public.ha_biz_customers where biz_id = b.id and user_id = me and status = 'active') then
    return jsonb_build_object('ok', true, 'already', true, 'name', b.name, 'biz', b.id);
  end if;
  insert into public.ha_biz_customers(biz_id, user_id, via) values (b.id, me, 'link') on conflict (biz_id, user_id) do update set status = 'active', joined_at = now();
  perform public.ha_biz_notify(b.owner_id, case b.kind when 'teacher' then 'طالب جديد 🎓' when 'sports' then 'مشترك جديد 🎉' else 'زبون جديد 🎉' end, nm || case b.kind when 'teacher' then ' انضم لطلابك' when 'sports' then ' انضم لمشتركينك' else ' انضم لزبائنك' end, 'my-clients.html?b=' || b.id);
  return jsonb_build_object('ok', true, 'name', b.name, 'biz', b.id);
end $$;
grant execute on function public.ha_biz_join(text) to authenticated;

commit;
notify pgrst, 'reload schema';
