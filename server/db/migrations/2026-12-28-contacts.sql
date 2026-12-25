-- HA Marketing — جهات الاتصال بالرسائل (2026-12-28). ينعاد تشغيله بأمان.
-- كل شخص عنده قائمته الخاصة: يضيف أشخاص من التطبيق (باليوزر أو الاسم أو الرقم الكامل) ويسمّيهم باسم يختاره.
create table if not exists public.ha_contacts (
  owner uuid not null references auth.users(id) on delete cascade,
  contact uuid not null references auth.users(id) on delete cascade,
  nickname text,
  created_at timestamptz not null default now(),
  primary key (owner, contact),
  check (owner <> contact)
);
alter table public.ha_contacts enable row level security;
drop policy if exists ha_contacts_own on public.ha_contacts;
create policy ha_contacts_own on public.ha_contacts for select to authenticated using (owner = auth.uid());
revoke all on public.ha_contacts from anon;
grant select on public.ha_contacts to authenticated;

create or replace function public.ha_contact_add(p_user uuid, p_name text default null) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'سجّل الدخول أولاً'; end if;
  if p_user is null or p_user = me then raise exception 'ما تكدر تضيف نفسك'; end if;
  if not exists (select 1 from public.profiles where id = p_user) then raise exception 'الحساب مو موجود'; end if;
  if (select count(*) from public.ha_contacts where owner = me) >= 2000 then raise exception 'وصلت الحد (2000 جهة اتصال)'; end if;
  insert into public.ha_contacts (owner, contact, nickname) values (me, p_user, nullif(left(trim(coalesce(p_name, '')), 60), ''))
  on conflict (owner, contact) do update set nickname = coalesce(excluded.nickname, public.ha_contacts.nickname);
  return true;
end $$;

create or replace function public.ha_contact_rename(p_user uuid, p_name text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update public.ha_contacts set nickname = nullif(left(trim(coalesce(p_name, '')), 60), '') where owner = auth.uid() and contact = p_user;
  return found;
end $$;

create or replace function public.ha_contact_remove(p_user uuid) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  delete from public.ha_contacts where owner = auth.uid() and contact = p_user;
  return found;
end $$;

create or replace function public.ha_contacts_list() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(x order by lower(x->>'name')), '[]'::jsonb) from (
    select jsonb_build_object(
      'id', p.id,
      'name', coalesce(c.nickname, nullif(p.full_name, ''), p.username, 'مستخدم'),
      'real_name', coalesce(nullif(p.full_name, ''), p.username, 'مستخدم'),
      'nickname', c.nickname, 'username', p.username, 'avatar', p.avatar_url,
      'admin', exists (select 1 from public.app_admins a where a.user_id = p.id and a.is_active),
      'last_seen', case when p.show_last_seen then p.last_seen_at end,
      'added_at', c.created_at) as x
    from public.ha_contacts c join public.profiles p on p.id = c.contact
    where c.owner = auth.uid()
  ) t;
$$;

revoke all on function public.ha_contact_add(uuid, text), public.ha_contact_rename(uuid, text), public.ha_contact_remove(uuid), public.ha_contacts_list() from public, anon;
grant execute on function public.ha_contact_add(uuid, text), public.ha_contact_rename(uuid, text), public.ha_contact_remove(uuid), public.ha_contacts_list() to authenticated;
notify pgrst, 'reload schema';
