-- 2026-12-31: مجلدات الدردشة و«حذف عندي» تنحفظ بالسيرفر حتى تبقى لو غيّر الموبايل
begin;

create table if not exists public.ha_chat_prefs (
  user_id uuid primary key references auth.users(id) on delete cascade,
  folders jsonb not null default '[]'::jsonb,
  hidden jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.ha_chat_prefs enable row level security;
drop policy if exists ha_chat_prefs_own on public.ha_chat_prefs;
create policy ha_chat_prefs_own on public.ha_chat_prefs for select to authenticated using (user_id = auth.uid());

create or replace function public.ha_chat_prefs_get() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('folders', p.folders, 'hidden', p.hidden, 'at', extract(epoch from p.updated_at) * 1000)
  from public.ha_chat_prefs p where p.user_id = auth.uid();
$$;

create or replace function public.ha_chat_prefs_set(p_folders jsonb, p_hidden jsonb) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_at timestamptz := now();
begin
  if auth.uid() is null then raise exception 'سجّل دخول' using errcode = '42501'; end if;
  if jsonb_typeof(coalesce(p_folders, '[]')) <> 'array' or jsonb_typeof(coalesce(p_hidden, '{}')) <> 'object' then raise exception 'بيانات غير صحيحة'; end if;
  if length(coalesce(p_folders, '[]')::text) > 50000 or length(coalesce(p_hidden, '{}')::text) > 400000 then raise exception 'البيانات كبيرة هواية'; end if;
  insert into public.ha_chat_prefs (user_id, folders, hidden, updated_at)
  values (auth.uid(), coalesce(p_folders, '[]'), coalesce(p_hidden, '{}'), v_at)
  on conflict (user_id) do update set folders = excluded.folders, hidden = excluded.hidden, updated_at = v_at;
  return (extract(epoch from v_at) * 1000)::bigint;
end $$;

revoke all on function public.ha_chat_prefs_get() from public, anon;
revoke all on function public.ha_chat_prefs_set(jsonb, jsonb) from public, anon;
grant execute on function public.ha_chat_prefs_get() to authenticated;
grant execute on function public.ha_chat_prefs_set(jsonb, jsonb) to authenticated;

notify pgrst, 'reload schema';
commit;
