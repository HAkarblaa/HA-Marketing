-- الإعلانات (2027-01-01): حد يومي لكل شخص يحدده الأدمن الرئيسي (افتراضي 10: 5 ألعاب + 5 دراسة، 3 دقايق بين إعلان وإعلان).
-- الإعلان يطلع بس: بعد ما يخلص شغلة بالدراسة (تحويل ملف، امتحان، ملخص) أو إذا اختار يشوف إعلان حتى يكمل اللعبة. بدون جوائز.
-- التطبيق 1.6.5 ياخذ نفس الحدود (setAdLimits). العداد بـ ha_ad_views حتى الأدمن يشوف شكد انعرض.
begin;
set local lock_timeout = '15s';

create table if not exists public.ha_ad_settings (
  id int primary key default 1 check (id = 1),
  enabled boolean not null default true,
  game_max int not null default 5 check (game_max between 0 and 50),
  study_max int not null default 5 check (study_max between 0 and 50),
  total_max int not null default 10 check (total_max between 0 and 100),
  gap_min int not null default 3 check (gap_min between 0 and 120),
  student_exempt boolean not null default true,
  updated_at timestamptz not null default now()
);
insert into public.ha_ad_settings(id) values (1) on conflict do nothing;
alter table public.ha_ad_settings enable row level security;
drop policy if exists ads_read on public.ha_ad_settings;
create policy ads_read on public.ha_ad_settings for select to anon, authenticated using (true);
grant select on public.ha_ad_settings to anon, authenticated;

create table if not exists public.ha_ad_views (
  user_id uuid not null,
  day date not null default (now() at time zone 'Asia/Baghdad')::date,
  kind text not null check (kind in ('game', 'study')),
  n int not null default 0,
  primary key (user_id, day, kind)
);
alter table public.ha_ad_views enable row level security;

create or replace function public.ha_ad_state() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select to_jsonb(s) || jsonb_build_object(
    'game', coalesce((select n from public.ha_ad_views where user_id = auth.uid() and day = (now() at time zone 'Asia/Baghdad')::date and kind = 'game'), 0),
    'study', coalesce((select n from public.ha_ad_views where user_id = auth.uid() and day = (now() at time zone 'Asia/Baghdad')::date and kind = 'study'), 0))
  from public.ha_ad_settings s where s.id = 1
$$;
grant execute on function public.ha_ad_state() to anon, authenticated;

create or replace function public.ha_ad_log(p_kind text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null or p_kind not in ('game', 'study') then return public.ha_ad_state(); end if;
  insert into public.ha_ad_views(user_id, kind, n) values (auth.uid(), p_kind, 1)
    on conflict (user_id, day, kind) do update set n = least(ha_ad_views.n + 1, 200);
  return public.ha_ad_state();
end $$;
grant execute on function public.ha_ad_log(text) to authenticated;

create or replace function public.ha_admin_ads_get() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select case when coalesce(public.is_super_admin(), false) then jsonb_build_object(
    'settings', (select to_jsonb(s) from public.ha_ad_settings s where id = 1),
    'days', coalesce((select jsonb_agg(jsonb_build_object('day', d, 'game', g, 'study', st, 'users', u) order by d desc) from (
        select day d, sum(n) filter (where kind = 'game') g, sum(n) filter (where kind = 'study') st, count(distinct user_id) u
          from public.ha_ad_views where day > (now() at time zone 'Asia/Baghdad')::date - 7 group by day) x), '[]'::jsonb)) end
$$;
grant execute on function public.ha_admin_ads_get() to authenticated;

create or replace function public.ha_admin_ads_set(p jsonb) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not coalesce(public.is_super_admin(), false) then raise exception 'Not allowed'; end if;
  update public.ha_ad_settings set
    enabled = coalesce((p->>'enabled')::boolean, enabled),
    game_max = greatest(0, least(50, coalesce((p->>'game_max')::int, game_max))),
    study_max = greatest(0, least(50, coalesce((p->>'study_max')::int, study_max))),
    total_max = greatest(0, least(100, coalesce((p->>'total_max')::int, total_max))),
    gap_min = greatest(0, least(120, coalesce((p->>'gap_min')::int, gap_min))),
    student_exempt = coalesce((p->>'student_exempt')::boolean, student_exempt), updated_at = now()
  where id = 1;
  return true;
end $$;
grant execute on function public.ha_admin_ads_set(jsonb) to authenticated;

commit;
notify pgrst, 'reload schema';
