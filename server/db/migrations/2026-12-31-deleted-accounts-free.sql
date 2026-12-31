-- 2026-12-31: الحساب المحذوف لازم يحرر اسم المستخدم والرقم
-- المشكلة: الحذف كان يحاول يفرّغ username و phone بملف الشخص مرة وحدة، ولما يفشل (قيد بالجدول) يغيّر الاسم بس،
-- فيبقى اليوزر والرقم «مأخوذين» بصفحة التسجيل.
begin;

-- 1) فحص التسجيل: يتجاهل الحسابات المحذوفة
create or replace function public.ha_check_registration(p_username text, p_phone text) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'username_taken', exists (
      select 1 from public.profiles p join auth.users u on u.id = p.id
      where u.deleted_at is null and p.username is not null and lower(p.username) = lower(btrim(p_username))),
    'phone_taken', exists (
      select 1 from public.profiles p join auth.users u on u.id = p.id
      where u.deleted_at is null and p.phone = btrim(p_phone))
  );
$$;
grant execute on function public.ha_check_registration(text, text) to anon, authenticated;

-- 2) تفريغ اليوزر والرقم من ملف الحساب المحذوف، كل واحد لحاله
create or replace function public.ha_free_deleted_profile(p_user uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare tag text := 'deleted_' || replace(left(p_user::text, 13), '-', '');
begin
  begin update public.profiles set username = null where id = p_user;
  exception when others then
    begin update public.profiles set username = tag where id = p_user; exception when others then null; end;
  end;
  begin update public.profiles set phone = null where id = p_user;
  exception when others then
    begin update public.profiles set phone = tag where id = p_user; exception when others then null; end;
  end;
  begin update public.profiles set full_name = 'حساب محذوف', avatar_url = null where id = p_user; exception when others then null; end;
end $$;
revoke all on function public.ha_free_deleted_profile(uuid) from public, anon, authenticated;

-- 3) الحذف يستعمل التفريغ الجديد
create or replace function public.ha_admin_user_delete(p_user uuid, p_confirm text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.ha_main_admin_check();
  if btrim(coalesce(p_confirm,'')) <> 'حذف' then raise exception 'اكتب كلمة حذف للتأكيد'; end if;
  if p_user = auth.uid() then raise exception 'ما تكدر تحذف حسابك من هنا'; end if;
  if exists (select 1 from public.app_admins a where a.user_id = p_user and a.is_active) then
    raise exception 'هذا حساب أدمن، شيل صلاحيته أول';
  end if;
  update auth.users set deleted_at = now(), banned_until = now() + interval '100 years',
    email = 'deleted+' || replace(id::text,'-','') || '@ha.local', phone = null,
    raw_user_meta_data = jsonb_build_object('deleted', true), updated_at = now()
  where id = p_user and deleted_at is null;
  if not found then raise exception 'الحساب غير موجود'; end if;
  begin delete from auth.identities where user_id = p_user; exception when others then null; end;
  update auth.refresh_tokens set revoked = true, updated_at = now() - interval '1 minute' where user_id = p_user;
  begin delete from auth.sessions where user_id = p_user; exception when others then null; end;
  perform public.ha_free_deleted_profile(p_user);
  begin delete from public.push_tokens where user_id = p_user; exception when others then null; end;
  insert into public.ha_admin_audit(admin_id, action, target) values (auth.uid(), 'delete', p_user);
end $$;
grant execute on function public.ha_admin_user_delete(uuid, text) to authenticated;

-- 4) الحسابات اللي انحذفت قبل: نحرر يوزرها ورقمها هسة
do $$ declare r record; n int := 0;
begin
  for r in select p.id from public.profiles p join auth.users u on u.id = p.id
           where u.deleted_at is not null and (p.username is not null or p.phone is not null) loop
    perform public.ha_free_deleted_profile(r.id); n := n + 1;
  end loop;
  raise notice 'حسابات محذوفة تحررت: %', n;
end $$;

notify pgrst, 'reload schema';
commit;
