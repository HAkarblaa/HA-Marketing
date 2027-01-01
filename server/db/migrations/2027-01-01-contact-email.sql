-- إيميل تواصل اختياري (2027-01-01): الأدمن يدز عليه كود التفعيل أو الدخول بإيده من تطبيق الإيميل.
-- جدول منفصل حتى الإيميل ما يطلع بالبروفايل العام.
begin;
set local lock_timeout = '15s';

create table if not exists public.ha_contact_emails (
  user_id uuid primary key,
  email text not null check (char_length(email) between 5 and 120 and email ~* '^[^@\s]+@[^@\s]+\.[a-z]{2,}$'),
  updated_at timestamptz not null default now()
);
alter table public.ha_contact_emails enable row level security;
drop policy if exists ha_contact_emails_own on public.ha_contact_emails;
create policy ha_contact_emails_own on public.ha_contact_emails for select to authenticated using (user_id = auth.uid());
grant select on public.ha_contact_emails to authenticated;

create or replace function public.ha_set_contact_email(p_email text) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); e text := lower(btrim(coalesce(p_email, '')));
begin
  if me is null then raise exception 'سجّل دخول أولاً'; end if;
  if e = '' then delete from public.ha_contact_emails where user_id = me; return null; end if;
  if char_length(e) > 120 or e !~* '^[^@\s]+@[^@\s]+\.[a-z]{2,}$' then raise exception 'اكتب الإيميل صح، مثلاً name@gmail.com'; end if;
  insert into public.ha_contact_emails(user_id, email) values (me, e)
    on conflict (user_id) do update set email = excluded.email, updated_at = now();
  return e;
end $$;
grant execute on function public.ha_set_contact_email(text) to authenticated;

create or replace function public.ha_my_contact_email() returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select email from public.ha_contact_emails where user_id = auth.uid()
$$;
grant execute on function public.ha_my_contact_email() to authenticated;

create or replace function public.ha_admin_contact_emails(p_ids uuid[]) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not coalesce(public.is_super_admin(), false) then raise exception 'Not allowed'; end if;
  return coalesce((select jsonb_object_agg(user_id, email) from public.ha_contact_emails where user_id = any(coalesce(p_ids, '{}'))), '{}'::jsonb);
end $$;
grant execute on function public.ha_admin_contact_emails(uuid[]) to authenticated;

commit;
notify pgrst, 'reload schema';
