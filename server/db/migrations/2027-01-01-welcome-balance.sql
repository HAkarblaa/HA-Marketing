-- رصيد افتتاحي لكل حساب جديد (2027-01-01): من يتفعّل الحساب بالكود ينضاف رصيد (افتراضي 1000 دينار)
-- يبقى «ينتظر» ويصير جاهز للسحب بعد 30 يوم. الأدمن الرئيسي يغيّر المبلغ والمدة أو يطفيه (0) من admin-points.html (الأنشطة).
begin;
set local lock_timeout = '15s';

insert into public.ha_points_rules(key, grp, icon, label, note, points, base, daily_cap, confirm_days, cash, editable, sort)
values ('welcome', 'activity', '🎁', 'رصيد افتتاحي', 'مرة وحدة لما يتفعّل حسابك', 1000, 1000, null, 30, true, true, 0)
on conflict (key) do nothing;

create or replace function public.ha_welcome_grant(p_user uuid) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare r public.ha_points_rules; rid bigint; iqd bigint;
begin
  select * into r from public.ha_points_rules where key = 'welcome';
  if not found or r.points <= 0 then return false; end if;
  insert into public.ha_points_ledger(user_id, rule, points, ref, matures_at)
    values (p_user, 'welcome', r.points, 'welcome:' || p_user, now() + make_interval(days => r.confirm_days))
    on conflict do nothing returning id into rid;
  if rid is null then return false; end if;
  select (r.points::bigint * rate / greatest(rate_per, 1)) into iqd from public.ha_points_settings where id = 1;
  perform public.ha_try_notify(p_user, '🎁 هدية الترحيب', 'انضافلك رصيد افتتاحي ' || coalesce(iqd, r.points) || ' دينار. تگدر تسحبه بعد ' || r.confirm_days || ' يوم.', 'general');
  return true;
end $$;
revoke all on function public.ha_welcome_grant(uuid) from public, anon, authenticated;

create or replace function public.ha_welcome_on_verify() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.status = 'verified' and coalesce(old.status, '') <> 'verified' then
    begin perform public.ha_welcome_grant(new.user_id); exception when others then null; end;
  end if;
  return new;
end $$;
drop trigger if exists ha_welcome_on_verify on public.ha_signup_codes;
create trigger ha_welcome_on_verify after update of status on public.ha_signup_codes for each row execute function public.ha_welcome_on_verify();

commit;
notify pgrst, 'reload schema';
