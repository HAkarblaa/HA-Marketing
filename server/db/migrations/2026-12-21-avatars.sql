-- HA Marketing — الصورة الشخصية للمستخدم (تطلع بالرسائل والمكالمات والحساب)
-- مخزن عام للقراءة، وكل شخص يرفع ويحذف بس داخل مجلده: avatars/<user id>/...
begin;

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 3145728, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists avatars_insert_own on storage.objects;
create policy avatars_insert_own on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and split_part(name, '/', 1) = auth.uid()::text);
drop policy if exists avatars_delete_own on storage.objects;
create policy avatars_delete_own on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and split_part(name, '/', 1) = auth.uid()::text);
drop policy if exists avatars_read on storage.objects;
create policy avatars_read on storage.objects for select to anon, authenticated
  using (bucket_id = 'avatars');

-- يحفظ رابط الصورة بالملف الشخصي (بس رابط من مجلد الشخص نفسه)
create or replace function public.ha_set_my_avatar(p_url text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'سجّل دخول' using errcode = '42501'; end if;
  if p_url is not null and p_url !~ ('^https?://[^/]+/storage/v1/object/public/avatars/' || uid::text || '/[A-Za-z0-9._-]+$') then
    raise exception 'رابط صورة غير صحيح';
  end if;
  update public.profiles set avatar_url = p_url where id = uid;
end $$;
revoke all on function public.ha_set_my_avatar(text) from public, anon;
grant execute on function public.ha_set_my_avatar(text) to authenticated;

notify pgrst, 'reload schema';
commit;
