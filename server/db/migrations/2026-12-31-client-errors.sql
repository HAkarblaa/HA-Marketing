-- 2026-12-31: تقارير الأعطال — الموقع والتطبيق يسجلون الأخطاء هنا، والأدمن الرئيسي يشوفها بصفحة admin-errors.html
begin;

create table if not exists public.ha_client_errors (
  id bigserial primary key,
  sig text not null,                 -- بصمة الخطأ (نجمع المتشابه)
  kind text not null default 'js',   -- js | promise | android | resource
  message text not null,
  stack text,
  page text,
  app_version text,
  device text,
  user_id uuid,
  count int not null default 1,
  users int not null default 1,
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  resolved boolean not null default false,
  unique (sig)
);
create index if not exists ha_client_errors_last on public.ha_client_errors(last_at desc);
create table if not exists public.ha_client_error_users (sig text not null, user_key text not null, primary key (sig, user_key));
alter table public.ha_client_errors enable row level security;
alter table public.ha_client_error_users enable row level security;

-- حد: 30 تقرير بالساعة لكل جهاز/مستخدم
create table if not exists public.ha_client_error_rate (k text primary key, hour timestamptz not null, n int not null default 0);
alter table public.ha_client_error_rate enable row level security;

create or replace function public.ha_report_error(p_kind text, p_message text, p_stack text, p_page text, p_app_version text, p_device text, p_key text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v_sig text; v_key text := coalesce(auth.uid()::text, left(coalesce(p_key, ''), 64)); v_h timestamptz := date_trunc('hour', now()); v_n int;
begin
  if coalesce(p_message, '') = '' or v_key = '' then return; end if;
  insert into public.ha_client_error_rate (k, hour, n) values (v_key, v_h, 1)
    on conflict (k) do update set n = case when ha_client_error_rate.hour = v_h then ha_client_error_rate.n + 1 else 1 end, hour = v_h
    returning n into v_n;
  if v_n > 30 then return; end if;
  v_sig := md5(coalesce(p_kind, 'js') || '|' || left(regexp_replace(p_message, '[0-9]+', '#', 'g'), 300) || '|' || left(regexp_replace(coalesce(p_page, ''), '\?.*$', ''), 120)
              || '|' || left(regexp_replace(coalesce(split_part(p_stack, E'\n', 2), ''), '[0-9]+', '#', 'g'), 200));
  insert into public.ha_client_errors (sig, kind, message, stack, page, app_version, device, user_id)
  values (v_sig, left(coalesce(p_kind, 'js'), 20), left(p_message, 1000), left(p_stack, 6000), left(p_page, 300), left(p_app_version, 40), left(p_device, 200), auth.uid())
  on conflict (sig) do update set count = ha_client_errors.count + 1, last_at = now(), resolved = false,
    app_version = coalesce(excluded.app_version, ha_client_errors.app_version), device = excluded.device, page = excluded.page;
  insert into public.ha_client_error_users (sig, user_key) values (v_sig, v_key) on conflict do nothing;
  if found then update public.ha_client_errors set users = (select count(*) from public.ha_client_error_users u where u.sig = v_sig) where sig = v_sig; end if;
end $$;
revoke all on function public.ha_report_error(text, text, text, text, text, text, text) from public;
grant execute on function public.ha_report_error(text, text, text, text, text, text, text) to anon, authenticated;

create or replace function public.ha_admin_errors(p_days int default 7, p_show_resolved boolean default false) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not coalesce(public.is_super_admin(), false) then raise exception 'للأدمن الرئيسي بس' using errcode = '42501'; end if;
  return jsonb_build_object(
    'total', (select coalesce(sum(count), 0) from public.ha_client_errors where last_at > now() - make_interval(days => p_days)),
    'android', (select coalesce(sum(count), 0) from public.ha_client_errors where kind = 'android' and last_at > now() - make_interval(days => p_days)),
    'rows', (select coalesce(jsonb_agg(to_jsonb(e) - 'user_id' order by e.last_at desc), '[]') from (
      select * from public.ha_client_errors where last_at > now() - make_interval(days => p_days) and (p_show_resolved or not resolved)
      order by last_at desc limit 200) e));
end $$;
grant execute on function public.ha_admin_errors(int, boolean) to authenticated;

create or replace function public.ha_admin_error_resolve(p_id bigint) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not coalesce(public.is_super_admin(), false) then raise exception 'للأدمن الرئيسي بس' using errcode = '42501'; end if;
  update public.ha_client_errors set resolved = true where id = p_id;
end $$;
grant execute on function public.ha_admin_error_resolve(bigint) to authenticated;

notify pgrst, 'reload schema';
commit;
