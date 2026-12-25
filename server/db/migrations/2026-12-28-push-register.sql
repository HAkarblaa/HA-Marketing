-- HA Marketing — تسجيل التلفون للإشعارات (2026-12-28)
-- المشكلة: إذا نفس التلفون انفتح بيه حساب ثاني قبل، صف التوكن يبقى باسم الحساب القديم،
-- وقاعدة الأمان تمنع الحساب الجديد يعدّله، فالتسجيل يفشل وما يوصل أي إشعار.
-- الحل: دالة آمنة تنقل التوكن للحساب الداخل هسه (التوكن نفسه دليل إن التلفون بيده).
create or replace function public.ha_push_register(p_token text, p_platform text default 'android', p_ua text default null)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not signed in'; end if;
  if coalesce(length(p_token), 0) < 20 or length(p_token) > 4096 then raise exception 'bad token'; end if;
  insert into public.push_tokens (user_id, token, platform, user_agent, enabled, last_seen_at, updated_at)
  values (me, p_token, coalesce(nullif(p_platform, ''), 'android'), left(p_ua, 500), true, now(), now())
  on conflict (token) do update
    set user_id = excluded.user_id, platform = excluded.platform, user_agent = excluded.user_agent,
        enabled = true, last_seen_at = now(), updated_at = now();
  return true;
end $$;
revoke all on function public.ha_push_register(text, text, text) from public, anon;
grant execute on function public.ha_push_register(text, text, text) to authenticated;
notify pgrst, 'reload schema';
