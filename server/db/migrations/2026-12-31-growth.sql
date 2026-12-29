-- 2026-12-31: لوحة نمو التطبيق للأدمن الرئيسي (مستخدمين جدد، نشطين، الأقسام الأكثر استعمالاً، من وين يجون)
begin;

create or replace function public.ha_admin_growth(p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare n int := greatest(7, least(coalesce(p_days, 30), 120));
  today date := (now() at time zone 'Asia/Baghdad')::date;
  out jsonb := '{}'::jsonb; j jsonb;
begin
  if auth.uid() is null or not coalesce(public.is_super_admin(), false) then raise exception 'Super Admin only'; end if;

  -- يومياً: جدد + نشطين + دقايق الاستعمال
  begin
    with d as (select generate_series(today - (n - 1), today, interval '1 day')::date as day),
    nu as (select (created_at at time zone 'Asia/Baghdad')::date as day, count(*) c from auth.users
           where created_at >= (today - n)::timestamp at time zone 'Asia/Baghdad' and not coalesce(is_anonymous, false) and deleted_at is null group by 1),
    ac as (select (started_at at time zone 'Asia/Baghdad')::date as day, count(distinct user_id) c,
             round(sum(extract(epoch from (least(ended_at, started_at + interval '2 hours') - started_at))) / 60) m
           from public.ha_activity_chunks where started_at >= (today - n)::timestamp at time zone 'Asia/Baghdad' and user_id is not null group by 1)
    select jsonb_agg(jsonb_build_object('d', d.day, 'new', coalesce(nu.c, 0), 'active', coalesce(ac.c, 0), 'minutes', coalesce(ac.m, 0)) order by d.day)
    into j from d left join nu on nu.day = d.day left join ac on ac.day = d.day;
    out := out || jsonb_build_object('days', j);
  exception when others then
    -- إذا جدول النشاط ناقص: بس المستخدمين الجدد
    select jsonb_agg(jsonb_build_object('d', d.day, 'new', coalesce((select count(*) from auth.users u where (u.created_at at time zone 'Asia/Baghdad')::date = d.day and not coalesce(u.is_anonymous,false)), 0), 'active', 0, 'minutes', 0) order by d.day)
    into j from (select generate_series(today - (n - 1), today, interval '1 day')::date as day) d;
    out := out || jsonb_build_object('days', j);
  end;

  -- الأرقام الكبيرة
  out := out || jsonb_build_object(
    'total', (select count(*) from auth.users where not coalesce(is_anonymous, false) and deleted_at is null),
    'new7', (select count(*) from auth.users where created_at > now() - interval '7 days' and not coalesce(is_anonymous, false) and deleted_at is null),
    'new30', (select count(*) from auth.users where created_at > now() - interval '30 days' and not coalesce(is_anonymous, false) and deleted_at is null));
  begin
    out := out || jsonb_build_object(
      'dau', (select count(distinct user_id) from public.ha_activity_chunks where started_at > now() - interval '24 hours'),
      'wau', (select count(distinct user_id) from public.ha_activity_chunks where started_at > now() - interval '7 days'),
      'mau', (select count(distinct user_id) from public.ha_activity_chunks where started_at > now() - interval '30 days'),
      -- البقاء: من سجّلوا قبل 8-14 يوم، كم منهم رجع خلال آخر 7 أيام
      'retention', (select case when count(*) = 0 then null else round(100.0 * count(*) filter (where exists (
          select 1 from public.ha_activity_chunks c where c.user_id = u.id and c.started_at > now() - interval '7 days')) / count(*)) end
        from auth.users u where u.created_at between now() - interval '14 days' and now() - interval '8 days' and not coalesce(u.is_anonymous, false)));
  exception when others then
    out := out || jsonb_build_object('dau', (select count(*) from public.profiles where last_seen_at > now() - interval '24 hours'),
      'wau', (select count(*) from public.profiles where last_seen_at > now() - interval '7 days'),
      'mau', (select count(*) from public.profiles where last_seen_at > now() - interval '30 days'), 'retention', null);
  end;

  -- أكثر الصفحات استعمالاً آخر 7 أيام
  begin
    select coalesce(jsonb_agg(x), '[]') into j from (
      select jsonb_build_object('page', page_key, 'users', count(distinct user_id),
        'minutes', round(sum(extract(epoch from (least(ended_at, started_at + interval '2 hours') - started_at))) / 60)) x
      from public.ha_activity_chunks where started_at > now() - interval '7 days' and page_key is not null
      group by page_key order by count(distinct user_id) desc limit 40) q;
    out := out || jsonb_build_object('pages', j);
  exception when others then out := out || jsonb_build_object('pages', '[]'::jsonb);
  end;

  -- من وين يجون: بدعوة صديق أو مباشرة (آخر 30 يوم)
  begin
    out := out || jsonb_build_object('referred30', (select count(*) from public.ha_referrals where created_at > now() - interval '30 days'));
  exception when others then out := out || jsonb_build_object('referred30', 0);
  end;
  begin
    select coalesce(jsonb_agg(x), '[]') into j from (
      select jsonb_build_object('gov', g, 'n', c) x from (
        select coalesce(nullif(governorate, ''), 'غير محدد') g, count(*) c from public.profiles group by 1 order by 2 desc limit 10) z) q;
    out := out || jsonb_build_object('governorates', j);
  exception when others then null;
  end;
  return out;
end $$;
grant execute on function public.ha_admin_growth(int) to authenticated;

notify pgrst, 'reload schema';
commit;
