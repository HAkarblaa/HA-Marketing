-- 2026-12-31: المصادقة الثنائية = كود الإدارة للجهاز الجديد (بدون تطبيق).
-- قبل: كل الأدمنية معفيين من كود الجهاز الجديد. هسة بس الأدمن الرئيسي معفي؛ باقي الأدمنية والموظفين يحتاجون كود منه.
begin;
create or replace function public.ha_device_check(p_device text, p_label text default null) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid uuid := auth.uid(); r public.ha_login_codes; v_phone text; v_name text;
begin
  if v_uid is null then raise exception 'Not signed in'; end if;
  p_device := left(btrim(coalesce(p_device, '')), 80);
  if p_device = '' then raise exception 'device'; end if;
  if exists (select 1 from public.ha_trusted_devices where user_id = v_uid and device_id = p_device) then
    update public.ha_trusted_devices set last_seen = now() where user_id = v_uid and device_id = p_device;
    return 'trusted';
  end if;
  -- الأدمن، أو حساب جديد بعده ينتظر كود التسجيل (نفس الكود يكفي)
  if exists (select 1 from public.app_admins a where a.user_id = v_uid and a.is_active and a.is_super_admin)
     or exists (select 1 from public.ha_signup_codes s where s.user_id = v_uid and (s.status = 'pending' or s.verified_at > now() - interval '1 day')) then
    insert into public.ha_trusted_devices(user_id, device_id, label) values (v_uid, p_device, left(p_label, 120)) on conflict do nothing;
    return 'trusted';
  end if;
  select * into r from public.ha_login_codes where user_id = v_uid and device_id = p_device;
  if found then
    if r.status = 'verified' then
      insert into public.ha_trusted_devices(user_id, device_id, label) values (v_uid, p_device, r.label) on conflict do nothing;
      return 'trusted';
    end if;
    return r.status;
  end if;
  insert into public.ha_login_codes(user_id, device_id, label, code) values (v_uid, p_device, left(p_label, 120), public.ha_signup_new_code());
  select phone, full_name into v_phone, v_name from public.profiles where id = v_uid;
  begin
    perform public.ha_try_notify(null, '🔐 دخول من جهاز جديد ينتظر كود',
      coalesce(nullif(v_name, ''), 'مستخدم') || ' • 0' ||
      case when v_phone like '964%' then substr(v_phone, 4) when v_phone like '98%' then substr(v_phone, 3) else coalesce(v_phone, '') end,
      'general');
  exception when others then null; end;
  return 'pending';
end $$;
grant execute on function public.ha_device_check(text, text) to authenticated;
notify pgrst, 'reload schema';
commit;
