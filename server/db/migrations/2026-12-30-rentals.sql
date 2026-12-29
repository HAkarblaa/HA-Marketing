-- الدفعة 3: قسم الإيجارات. الإعلان ينشر بعد موافقة الإدارة.
-- الصور بمخزن عام rentals/<user id>/...  آمن للتكرار.
begin;

create table if not exists public.ha_rentals (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid(),
  kind text not null check (kind in ('apartment','house','shop','land','car','equipment','hall','other')),
  title text not null check (char_length(title) between 3 and 90),
  description text check (char_length(description) <= 1500),
  price numeric not null check (price >= 0),
  currency text not null default 'IQD' check (currency in ('IQD','USD')),
  period text not null default 'month' check (period in ('day','week','month','year')),
  governorate text not null check (char_length(governorate) <= 40),
  city text check (char_length(city) <= 60),
  rooms int check (rooms between 0 and 50),
  area int check (area between 0 and 100000),
  furnished boolean not null default false,
  phone text not null check (phone ~ '^\d{8,15}$'),
  whatsapp boolean not null default true,
  images text[] not null default '{}' check (coalesce(array_length(images,1),0) <= 8),
  lat double precision, lng double precision,
  status text not null default 'pending' check (status in ('pending','approved','rejected','rented','hidden')),
  admin_note text check (char_length(admin_note) <= 300),
  reviewed_by uuid, reviewed_at timestamptz,
  views int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists ha_rentals_list_idx on public.ha_rentals(status, created_at desc);
create index if not exists ha_rentals_owner_idx on public.ha_rentals(owner);

create or replace function public.ha_is_rental_admin() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(public.is_super_admin(), false)
      or exists (select 1 from public.app_admins a where a.user_id = auth.uid() and a.is_active
                 and ('rentals' = any(coalesce(a.sections, '{}'::text[])) or 'marketplace' = any(coalesce(a.sections, '{}'::text[]))));
$$;
grant execute on function public.ha_is_rental_admin() to authenticated;

alter table public.ha_rentals enable row level security;
drop policy if exists ha_rentals_read on public.ha_rentals;
create policy ha_rentals_read on public.ha_rentals for select
  using (status = 'approved' or owner = auth.uid() or public.ha_is_rental_admin());
drop policy if exists ha_rentals_insert on public.ha_rentals;
drop policy if exists ha_rentals_delete on public.ha_rentals;
create policy ha_rentals_delete on public.ha_rentals for delete to authenticated
  using (owner = auth.uid() or public.ha_is_rental_admin());
grant select on public.ha_rentals to anon, authenticated;
grant delete on public.ha_rentals to authenticated;  -- الإضافة والتعديل عن طريق ha_rental_save بس

-- صاحب الإعلان يعدّل: يرجع ينتظر موافقة. "انأجر" أو "إخفاء" ما يحتاج موافقة.
create or replace function public.ha_rental_save(p jsonb) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); rid uuid := nullif(p->>'id','')::uuid; cnt int; nm text;
begin
  if me is null then raise exception 'سجّل دخول أولاً'; end if;
  if rid is null then
    select count(*) into cnt from public.ha_rentals where owner = me and created_at > now() - interval '1 day';
    if cnt >= 5 then raise exception 'وصلت حد 5 إعلانات باليوم'; end if;
    if not public.ha_plan_active('rental') then raise exception 'تحتاج باقة الإيجارات. افتح «أكوادي وباقاتي»'; end if;
    insert into public.ha_rentals(owner, kind, title, description, price, currency, period, governorate, city, rooms, area, furnished, phone, whatsapp, images, lat, lng)
    values (me, p->>'kind', btrim(p->>'title'), nullif(btrim(coalesce(p->>'description','')),''), (p->>'price')::numeric,
      coalesce(p->>'currency','IQD'), coalesce(p->>'period','month'), p->>'governorate', nullif(btrim(coalesce(p->>'city','')),''),
      nullif(p->>'rooms','')::int, nullif(p->>'area','')::int, coalesce((p->>'furnished')::boolean,false),
      regexp_replace(coalesce(p->>'phone',''),'\D','','g'), coalesce((p->>'whatsapp')::boolean,true),
      coalesce(array(select jsonb_array_elements_text(p->'images')), '{}'), nullif(p->>'lat','')::float8, nullif(p->>'lng','')::float8)
    returning id into rid;
    nm := coalesce(public.ha_chat_profile(me)->>'name','مستخدم');
    perform public.ha_try_notify(null, '🏠 إعلان إيجار جديد', nm || ': ' || btrim(p->>'title') || '. يحتاج موافقة.', 'marketplace');
  else
    update public.ha_rentals set kind = p->>'kind', title = btrim(p->>'title'), description = nullif(btrim(coalesce(p->>'description','')),''),
      price = (p->>'price')::numeric, currency = coalesce(p->>'currency','IQD'), period = coalesce(p->>'period','month'),
      governorate = p->>'governorate', city = nullif(btrim(coalesce(p->>'city','')),''), rooms = nullif(p->>'rooms','')::int,
      area = nullif(p->>'area','')::int, furnished = coalesce((p->>'furnished')::boolean,false),
      phone = regexp_replace(coalesce(p->>'phone',''),'\D','','g'), whatsapp = coalesce((p->>'whatsapp')::boolean,true),
      images = coalesce(array(select jsonb_array_elements_text(p->'images')), '{}'),
      lat = nullif(p->>'lat','')::float8, lng = nullif(p->>'lng','')::float8,
      status = 'pending', admin_note = null, updated_at = now()
    where id = rid and owner = me;
    if not found then raise exception 'الإعلان غير موجود'; end if;
  end if;
  return rid;
end $$;
grant execute on function public.ha_rental_save(jsonb) to authenticated;

create or replace function public.ha_rental_set_status(p_id uuid, p_status text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_status not in ('rented','hidden') then raise exception 'حالة غير صحيحة'; end if;
  update public.ha_rentals set status = p_status, updated_at = now()
  where id = p_id and owner = auth.uid() and status in ('approved','rented','hidden');
  if not found then raise exception 'ما تكدر تغيّر هذا الإعلان هسه'; end if;
end $$;
grant execute on function public.ha_rental_set_status(uuid, text) to authenticated;

-- "رجّعه للعرض": من مخفي/انأجر يرجع منشور بدون موافقة جديدة
create or replace function public.ha_rental_republish(p_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update public.ha_rentals set status = 'approved', updated_at = now()
  where id = p_id and owner = auth.uid() and status in ('rented','hidden') and reviewed_at is not null;
  if not found then raise exception 'ما تكدر ترجعه'; end if;
end $$;
grant execute on function public.ha_rental_republish(uuid) to authenticated;

create or replace function public.ha_rental_review(p_id uuid, p_accept boolean, p_note text default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare r public.ha_rentals;
begin
  if not public.ha_is_rental_admin() then raise exception 'للإدارة فقط'; end if;
  update public.ha_rentals set status = case when p_accept then 'approved' else 'rejected' end,
    admin_note = nullif(btrim(coalesce(p_note,'')),''), reviewed_by = auth.uid(), reviewed_at = now(), updated_at = now()
  where id = p_id returning * into r;
  if r.id is null then raise exception 'الإعلان غير موجود'; end if;
  perform public.ha_try_notify(r.owner,
    case when p_accept then '✅ انتشر إعلانك' else '❌ إعلانك ما انقبل' end,
    case when p_accept then '«' || r.title || '» صار ظاهر بقسم الإيجارات.'
         else '«' || r.title || '»' || coalesce(' — السبب: ' || nullif(btrim(coalesce(p_note,'')),''), '. عدّله وارجع أرسله.') end,
    'marketplace');
end $$;
grant execute on function public.ha_rental_review(uuid, boolean, text) to authenticated;

create or replace function public.ha_rental_view(p_id uuid) returns void
language sql security definer set search_path = public, pg_temp as $$
  update public.ha_rentals set views = views + 1 where id = p_id and status = 'approved';
$$;
grant execute on function public.ha_rental_view(uuid) to anon, authenticated;

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('rentals', 'rentals', true, 3145728, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists rentals_insert_own on storage.objects;
create policy rentals_insert_own on storage.objects for insert to authenticated
  with check (bucket_id = 'rentals' and split_part(name, '/', 1) = auth.uid()::text);
drop policy if exists rentals_delete_own on storage.objects;
create policy rentals_delete_own on storage.objects for delete to authenticated
  using (bucket_id = 'rentals' and split_part(name, '/', 1) = auth.uid()::text);
drop policy if exists rentals_read on storage.objects;
create policy rentals_read on storage.objects for select to anon, authenticated using (bucket_id = 'rentals');

-- عدّاد الإيجارات بلوحة الإدارة
create or replace function public.ha_admin_pending_counts() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare out jsonb := '{}'::jsonb; n bigint;
begin
  if auth.uid() is null or not (coalesce(public.is_super_admin(), false)
     or exists (select 1 from public.app_admins a where a.user_id = auth.uid() and a.is_active)) then
    return out;
  end if;
  begin select count(*) into n from public.ha_code_requests where status = 'pending'; out := out || jsonb_build_object('codes', n); exception when others then null; end;
  begin select count(*) into n from public.ha_rentals where status = 'pending'; out := out || jsonb_build_object('rentals', n); exception when others then null; end;
  begin execute 'select count(*) from public.user_suggestions where status = ''new''' into n; out := out || jsonb_build_object('suggestions', n); exception when others then null; end;
  begin execute 'select count(*) from public.transport_profiles where status = ''pending''' into n; out := out || jsonb_build_object('transport', n); exception when others then null; end;
  begin execute 'select count(*) from public.marketplace_applications where status = ''pending''' into n; out := out || jsonb_build_object('marketplace', n); exception when others then null; end;
  begin execute 'select count(*) from public.shop_businesses where status = ''pending''' into n; out := out || jsonb_build_object('shop', n); exception when others then null; end;
  begin execute 'select count(*) from public.profiles where account_type = ''employee'' and coalesce(employee_status,''pending'') = ''pending''' into n; out := out || jsonb_build_object('employees', n); exception when others then null; end;
  begin execute 'select count(*) from public.ha_chat_conversations c where c.kind = ''support'' and c.last_message_at > now() - interval ''3 days''' into n; out := out || jsonb_build_object('support', n); exception when others then null; end;
  return out;
end $$;
grant execute on function public.ha_admin_pending_counts() to authenticated;

notify pgrst, 'reload schema';
commit;
