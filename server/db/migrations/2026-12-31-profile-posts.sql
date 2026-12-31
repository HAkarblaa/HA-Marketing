-- 2026-12-31: الصفحة الشخصية ومنشوراتها
-- كل مستخدم يكدر ينشر (نص وصورة) بصفحته الشخصية بس (profile.html?u=...). المنشورات ما تطلع بمكان ثاني.
-- أي مستخدم مسجّل يكدر يزور صفحة غيره ويشوف منشوراته ويعجب بيها، إلا إذا محظور.
begin;

create table if not exists public.ha_profile_posts (
  id bigserial primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  body text check (char_length(body) <= 2000),
  image_url text,
  created_at timestamptz not null default now(),
  check (coalesce(btrim(body), '') <> '' or image_url is not null)
);
create index if not exists ha_profile_posts_user on public.ha_profile_posts(user_id, created_at desc);
alter table public.ha_profile_posts enable row level security;

create table if not exists public.ha_profile_post_likes (
  post_id bigint not null references public.ha_profile_posts(id) on delete cascade,
  user_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
alter table public.ha_profile_post_likes enable row level security;

-- مخزن صور المنشورات: عام للقراءة، وكل شخص يرفع ويحذف بمجلده بس
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('profile-posts', 'profile-posts', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;
drop policy if exists profile_posts_insert_own on storage.objects;
create policy profile_posts_insert_own on storage.objects for insert to authenticated
  with check (bucket_id = 'profile-posts' and split_part(name, '/', 1) = auth.uid()::text);
drop policy if exists profile_posts_delete_own on storage.objects;
create policy profile_posts_delete_own on storage.objects for delete to authenticated
  using (bucket_id = 'profile-posts' and split_part(name, '/', 1) = auth.uid()::text);
drop policy if exists profile_posts_read on storage.objects;
create policy profile_posts_read on storage.objects for select to anon, authenticated
  using (bucket_id = 'profile-posts');

create or replace function public.ha_profile_page(p_user uuid, p_before bigint default null) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); prof jsonb; posts jsonb;
begin
  if me is null then raise exception 'سجّل دخول' using errcode = '42501'; end if;
  if exists (select 1 from public.ha_chat_blocks k where k.blocker = p_user and k.blocked = me) then
    return jsonb_build_object('blocked', true);
  end if;
  prof := public.ha_chat_profile(p_user);
  if prof is null then return jsonb_build_object('missing', true); end if;
  select coalesce(jsonb_agg(x order by x.id desc), '[]'::jsonb) into posts from (
    select p.id, p.body, p.image_url, p.created_at,
           (select count(*) from public.ha_profile_post_likes l where l.post_id = p.id) as likes,
           exists (select 1 from public.ha_profile_post_likes l where l.post_id = p.id and l.user_id = me) as liked
      from public.ha_profile_posts p
     where p.user_id = p_user and (p_before is null or p.id < p_before)
     order by p.id desc limit 20
  ) x;
  return jsonb_build_object('profile', prof, 'me', me = p_user, 'posts', posts,
    'count', (select count(*) from public.ha_profile_posts where user_id = p_user));
end $$;
grant execute on function public.ha_profile_page(uuid, bigint) to authenticated;

create or replace function public.ha_profile_post_add(p_body text, p_image text default null) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); v_id bigint;
begin
  if me is null then raise exception 'سجّل دخول' using errcode = '42501'; end if;
  if coalesce((select chat_banned_until from public.profiles where id = me), now()) > now() then raise exception 'حسابك موقوف مؤقتاً عن النشر'; end if;
  if (select count(*) from public.ha_profile_posts where user_id = me and created_at > now() - interval '1 hour') >= 20 then raise exception 'نشرت هواية، حاول بعدين'; end if;
  if p_image is not null and p_image !~ ('^https?://[^/]+/storage/v1/object/public/profile-posts/' || me::text || '/[A-Za-z0-9._-]+$') then raise exception 'رابط صورة غير صحيح'; end if;
  insert into public.ha_profile_posts(user_id, body, image_url) values (me, nullif(btrim(coalesce(p_body, '')), ''), p_image) returning id into v_id;
  return v_id;
end $$;
grant execute on function public.ha_profile_post_add(text, text) to authenticated;

create or replace function public.ha_profile_post_delete(p_id bigint) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  delete from public.ha_profile_posts where id = p_id and (user_id = auth.uid() or coalesce(public.is_super_admin(), false));
end $$;
grant execute on function public.ha_profile_post_delete(bigint) to authenticated;

create or replace function public.ha_profile_post_like(p_id bigint, p_on boolean) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'سجّل دخول' using errcode = '42501'; end if;
  if p_on then insert into public.ha_profile_post_likes(post_id, user_id) values (p_id, me) on conflict do nothing;
  else delete from public.ha_profile_post_likes where post_id = p_id and user_id = me; end if;
  return (select count(*) from public.ha_profile_post_likes where post_id = p_id);
end $$;
grant execute on function public.ha_profile_post_like(bigint, boolean) to authenticated;

notify pgrst, 'reload schema';
commit;
