-- 2026-12-31: طلب التفعيل ينسوى لأي حساب عمره أقل من يومين (قبل: ساعة بس)،
-- حتى الحساب اللي انسوى بس التسجيل ما كمل ما يفلت من رمز التفعيل.
begin;
create or replace function public.ha_signup_request() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid uuid := auth.uid(); v_phone text; v_name text; v_created timestamptz; r public.ha_signup_codes;
begin
  if v_uid is null then raise exception 'Not signed in'; end if;
  select * into r from public.ha_signup_codes where user_id = v_uid;
  if found then return jsonb_build_object('status', r.status); end if;
  if coalesce(public.is_super_admin(), false) or exists (select 1 from public.app_admins a where a.user_id = v_uid and a.is_active) then
    return jsonb_build_object('status', 'none');
  end if;
  select phone, full_name into v_phone, v_name from public.profiles where id = v_uid;
  select created_at into v_created from auth.users where id = v_uid;
  if v_created is null or v_created < now() - interval '2 days' then
    return jsonb_build_object('status', 'none');
  end if;
  insert into public.ha_signup_codes(user_id, phone, code) values (v_uid, v_phone, public.ha_signup_new_code())
  on conflict (user_id) do nothing;
  begin
    perform public.ha_try_notify(null, '🆕 حساب جديد ينتظر التفعيل',
      coalesce(nullif(v_name, ''), 'مستخدم جديد') || ' • 0' ||
      case when v_phone like '964%' then substr(v_phone, 4) when v_phone like '98%' then substr(v_phone, 3) else coalesce(v_phone, '') end,
      'general');
  exception when others then null; end;
  return jsonb_build_object('status', 'pending');
end $$;
grant execute on function public.ha_signup_request() to authenticated;
notify pgrst, 'reload schema';
commit;
