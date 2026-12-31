-- 2026-12-31: «حذف نهائي» — يمسح الحساب وكل شي مربوط بيه (رسائله، طلباته، منشوراته، ملفه…) وما يرجع أبد.
-- الطريقة: نلگه كل الجداول اللي بيها عمود يأشر على الحساب (auth.users أو profiles)،
-- نمسح صفوفه منها، واذا صف ما ينمسح (لأن شي ثاني يعتمد عليه) نفرّغ العمود بداله.
begin;

create or replace function public.ha_purge_user_data(p_user uuid) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare r record; pass int; n int := 0; done boolean;
begin
  for pass in 1..4 loop
    done := true;
    for r in
      select c.conrelid::regclass as tbl, a.attname as col, a.attnotnull as nn
      from pg_constraint c
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
      where c.contype = 'f' and array_length(c.conkey, 1) = 1
        and c.confrelid in ('auth.users'::regclass, 'public.profiles'::regclass)
        and c.conrelid not in ('auth.users'::regclass, 'public.profiles'::regclass)
    loop
      begin
        execute format('delete from %s where %I = $1', r.tbl, r.col) using p_user;
        get diagnostics pass = row_count; n := n + pass;
      exception when others then
        done := false;
        if not r.nn then
          begin execute format('update %s set %I = null where %I = $1', r.tbl, r.col, r.col) using p_user;
          exception when others then null; end;
        end if;
      end;
    end loop;
    exit when done;
  end loop;
  -- الملفات المرفوعة (صور، مرفقات): سجلاتها
  begin delete from storage.objects where owner = p_user; exception when others then null; end;
  begin delete from storage.objects where owner_id = p_user::text; exception when others then null; end;
  delete from public.profiles where id = p_user;
  delete from auth.users where id = p_user;
  return n;
end $$;
revoke all on function public.ha_purge_user_data(uuid) from public, anon, authenticated;

create or replace function public.ha_admin_user_purge(p_user uuid, p_confirm text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare n int;
begin
  perform public.ha_main_admin_check();
  if btrim(coalesce(p_confirm, '')) <> 'حذف نهائي' then raise exception 'اكتب «حذف نهائي» للتأكيد'; end if;
  if p_user = auth.uid() then raise exception 'ما تكدر تحذف حسابك من هنا'; end if;
  if exists (select 1 from public.app_admins a where a.user_id = p_user and a.is_active) then
    raise exception 'هذا حساب أدمن، شيل صلاحيته أول';
  end if;
  if not exists (select 1 from auth.users where id = p_user) then raise exception 'الحساب غير موجود'; end if;
  n := public.ha_purge_user_data(p_user);
  insert into public.ha_admin_audit(admin_id, action, target) values (auth.uid(), 'purge', p_user);
  return jsonb_build_object('ok', true, 'rows', n);
end $$;
grant execute on function public.ha_admin_user_purge(uuid, text) to authenticated;

-- كل الحسابات المحذوفة قبل (حذف عادي) تنمسح نهائياً مرة وحدة
create or replace function public.ha_admin_purge_deleted(p_confirm text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare r record; c int := 0; f int := 0;
begin
  perform public.ha_main_admin_check();
  if btrim(coalesce(p_confirm, '')) <> 'حذف نهائي' then raise exception 'اكتب «حذف نهائي» للتأكيد'; end if;
  for r in select id from auth.users where deleted_at is not null
             and not exists (select 1 from public.app_admins a where a.user_id = auth.users.id and a.is_active) loop
    begin perform public.ha_purge_user_data(r.id); c := c + 1;
    exception when others then f := f + 1; end;
  end loop;
  insert into public.ha_admin_audit(admin_id, action, target) values (auth.uid(), 'purge_deleted', null);
  return jsonb_build_object('ok', true, 'purged', c, 'failed', f);
end $$;
grant execute on function public.ha_admin_purge_deleted(text) to authenticated;

create or replace function public.ha_admin_deleted_count() returns int
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.ha_main_admin_check();
  return (select count(*) from auth.users where deleted_at is not null);
end $$;
grant execute on function public.ha_admin_deleted_count() to authenticated;

notify pgrst, 'reload schema';
commit;
