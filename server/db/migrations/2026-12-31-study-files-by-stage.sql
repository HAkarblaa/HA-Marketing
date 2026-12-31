-- 2026-12-31: ملف الدراسة ينفتح بس للطالب اللي داخل نفس المرحلة (أو الأدمن)
-- الطالب يدخل مرحلته وصفه من قسم الدراسة (study_access_profiles). الملف اللي مرحلته غير، ما يطلعله رابط.
begin;

create or replace function public.ha_study_file_allowed(p_name text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select auth.uid() is not null and (
    coalesce(public.ha_is_admin(), false)
    or coalesce(public.is_super_admin(), false)
    or exists (
      select 1 from public.study_materials m
      join public.study_access_profiles a on a.user_id = auth.uid() and btrim(a.stage_name) = btrim(m.stage)
      where m.file_url like '%/study-materials/' || p_name
    )
    -- ملف مو مربوط بأي مادة (مثلاً مرفوع قبل التسجيل): يبقى للمسجلين مثل قبل
    or not exists (select 1 from public.study_materials m where m.file_url like '%/study-materials/' || p_name)
  );
$$;
grant execute on function public.ha_study_file_allowed(text) to authenticated;

drop policy if exists study_materials_signed_read on storage.objects;
create policy study_materials_signed_read on storage.objects for select to authenticated
  using (bucket_id = 'study-materials' and public.ha_study_file_allowed(name));

commit;
