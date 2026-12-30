-- الأدمن الرئيسي يحذف أي حساب حتى لو أدمن أو موظف (2026-12-31).
-- الأدمن الرئيسي نفسه ما ينحذف، ولا تكدر تحذف حسابك. الحذف يشيل كل الصلاحيات ويا الحساب.
-- آمن للتكرار.

-- شنو عنده هذا الحساب (للتحذير قبل الحذف)
create or replace function public.ha_admin_user_roles(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare out jsonb := '{}'::jsonb; v jsonb; t text;
begin
  perform public.ha_main_admin_check();
  out := jsonb_build_object(
    'is_main_admin', exists (select 1 from public.app_admins a where a.user_id = p_user and a.is_active and a.is_super_admin),
    'is_admin', exists (select 1 from public.app_admins a where a.user_id = p_user and a.is_active));
  begin
    execute 'select coalesce(jsonb_agg(distinct section_key), ''[]''::jsonb) from public.app_admin_permissions where admin_user_id = $1' into v using p_user;
    out := out || jsonb_build_object('sections', v);
  exception when others then null; end;
  begin
    execute 'select to_jsonb(account_type = ''employee'') from public.profiles where id = $1' into v using p_user;
    out := out || jsonb_build_object('is_employee', coalesce(v, 'false'::jsonb));
  exception when others then null; end;
  begin
    execute 'select r.name::text from public.profiles p join public.employee_roles r on r.id = p.employee_role_id where p.id = $1' into t using p_user;
  exception when others then
    begin execute 'select r.title::text from public.profiles p join public.employee_roles r on r.id = p.employee_role_id where p.id = $1' into t using p_user; exception when others then null; end;
  end;
  if t is not null then out := out || jsonb_build_object('employee_role', t); end if;
  return out;
end $$;
grant execute on function public.ha_admin_user_roles(uuid) to authenticated;

create or replace function public.ha_admin_user_delete(p_user uuid, p_confirm text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare was_admin boolean; was_emp boolean := false;
begin
  perform public.ha_main_admin_check();
  if btrim(coalesce(p_confirm,'')) <> 'حذف' then raise exception 'اكتب كلمة حذف للتأكيد'; end if;
  if p_user = auth.uid() then raise exception 'ما تكدر تحذف حسابك من هنا'; end if;
  if exists (select 1 from public.app_admins a where a.user_id = p_user and a.is_active and a.is_super_admin) then
    raise exception 'ما ينحذف الأدمن الرئيسي';
  end if;
  was_admin := exists (select 1 from public.app_admins a where a.user_id = p_user and a.is_active);

  update auth.users set deleted_at = now(), banned_until = now() + interval '100 years',
    email = 'deleted+' || replace(id::text,'-','') || '@ha.local', phone = null,
    raw_user_meta_data = jsonb_build_object('deleted', true), updated_at = now()
  where id = p_user and deleted_at is null;
  if not found then raise exception 'الحساب غير موجود'; end if;

  -- نشيل كل الصلاحيات: أدمن، أقسام، متاجر، موظف
  update public.app_admins set is_active = false where user_id = p_user;
  begin execute 'delete from public.app_admin_permissions where admin_user_id = $1' using p_user; exception when others then null; end;
  begin execute 'delete from public.shop_admin_permissions where admin_user_id = $1' using p_user; exception when others then null; end;
  begin execute 'select account_type = ''employee'' from public.profiles where id = $1' into was_emp using p_user; exception when others then null; end;
  begin execute 'update public.profiles set employee_status = ''removed'' where id = $1 and account_type = ''employee''' using p_user; exception when others then null; end;

  begin delete from auth.identities where user_id = p_user; exception when others then null; end;
  update auth.refresh_tokens set revoked = true, updated_at = now() - interval '1 minute' where user_id = p_user;
  begin delete from auth.sessions where user_id = p_user; exception when others then null; end;
  begin
    update public.profiles set full_name = 'حساب محذوف', phone = null, username = null, avatar_url = null where id = p_user;
  exception when others then
    update public.profiles set full_name = 'حساب محذوف', avatar_url = null where id = p_user;
  end;
  begin delete from public.push_tokens where user_id = p_user; exception when others then null; end;
  insert into public.ha_admin_audit(admin_id, action, target, detail)
    values (auth.uid(), 'delete', p_user, jsonb_build_object('was_admin', was_admin, 'was_employee', coalesce(was_emp, false)));
end $$;
grant execute on function public.ha_admin_user_delete(uuid, text) to authenticated;

notify pgrst, 'reload schema';
