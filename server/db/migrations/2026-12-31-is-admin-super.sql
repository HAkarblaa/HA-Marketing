-- 2026-12-31: الدوال القديمة (موافقة الموظفين، الطلبات، استرجاع الحساب…) تفحص is_admin()
-- اللي كانت تقبل بس profiles.account_type = 'admin'. الأدمن الرئيسي يتعرّف من app_admins، فكانت ترد «Not allowed».
begin;
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and account_type = 'admin')
      or exists (select 1 from public.app_admins a where a.user_id = auth.uid() and a.is_active and a.is_super_admin);
$$;
grant execute on function public.is_admin() to authenticated;
commit;
