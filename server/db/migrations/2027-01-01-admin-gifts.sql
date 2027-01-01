-- هدايا ومكافآت من الإدارة (2027-01-01): الأدمن الرئيسي يرسل مبلغ بالدينار لشخص (@المعرّف أو رقم الهاتف)
-- أو لفئة (نفس فئات الإشعارات العامة). الوجهة: «فلوسي» (ويا مدة انتظار، 0 = جاهز فوراً) أو «المحفظة» (فوراً).
-- كل مستلم يوصله إشعار بالعنوان والرسالة. السجل بـ ha_admin_gifts. يعتمد على points-cash و admin-suite.
begin;
set local lock_timeout = '15s';

insert into public.ha_points_rules(key, grp, icon, label, note, points, base, daily_cap, confirm_days, cash, editable, sort)
values ('admin_gift', 'system', '🎁', 'هدية من الإدارة', null, 0, 0, null, 0, true, false, 94)
on conflict (key) do nothing;

create table if not exists public.ha_admin_gifts (
  id bigserial primary key,
  title text not null,
  note text,
  amount bigint not null check (amount > 0),
  dest text not null check (dest in ('earnings', 'wallet')),
  days int not null default 0,
  audience text,
  audience_value text,
  target uuid,
  sent_count int not null default 0,
  total bigint not null default 0,
  created_by uuid,
  created_at timestamptz not null default now()
);
alter table public.ha_admin_gifts enable row level security;

-- منو راح يستلم
create or replace function public.ha_admin_gift_targets(p_user text, p_audience text, p_value text) returns setof uuid
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare q text := btrim(coalesce(p_user, '')); d text;
begin
  if q <> '' then
    d := regexp_replace(translate(q, '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789'), '\D', '', 'g');
    if d ~ '^07\d{9}$' then d := '964' || substring(d from 2); elsif d ~ '^7\d{9}$' then d := '964' || d;
    elsif d ~ '^09\d{9}$' then d := '98' || substring(d from 2); end if;
    return query select id from public.profiles
      where (length(d) >= 11 and phone = d) or lower(username) = lower(ltrim(q, '@')) limit 1;
    return;
  end if;
  return query select distinct t from public.ha_broadcast_targets(coalesce(p_audience, 'all'), p_value) t where t is not null;
end $$;
revoke all on function public.ha_admin_gift_targets(text, text, text) from public, anon, authenticated;

create or replace function public.ha_admin_gift_preview(p_user text, p_audience text, p_value text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare n int; nm text;
begin
  if not coalesce(public.is_super_admin(), false) then raise exception 'Not allowed'; end if;
  select count(*) into n from public.ha_admin_gift_targets(p_user, p_audience, p_value);
  if btrim(coalesce(p_user, '')) <> '' and n = 1 then
    select coalesce(p.full_name, p.username) into nm from public.profiles p where p.id = (select t from public.ha_admin_gift_targets(p_user, null, null) t limit 1);
  end if;
  return jsonb_build_object('count', n, 'name', nm);
end $$;
grant execute on function public.ha_admin_gift_preview(text, text, text) to authenticated;

create or replace function public.ha_admin_gift_send(p_user text, p_audience text, p_value text, p_amount bigint, p_dest text, p_days int, p_title text, p_note text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare gid bigint; u uuid; n int := 0; s public.ha_points_settings; pts int; ttl text := coalesce(nullif(btrim(p_title), ''), 'هدية من HA 🎁'); d int := greatest(0, least(365, coalesce(p_days, 0)));
begin
  if not coalesce(public.is_super_admin(), false) then raise exception 'Not allowed'; end if;
  if p_amount is null or p_amount < 250 or p_amount > 1000000 then raise exception 'المبلغ لازم بين 250 و 1,000,000 دينار'; end if;
  if p_dest not in ('earnings', 'wallet') then raise exception 'اختار وين توصل'; end if;
  if exists (select 1 from public.ha_admin_gifts where created_by = auth.uid() and created_at > now() - interval '30 seconds') then raise exception 'انتظر شوية بين هدية وهدية'; end if;
  select * into s from public.ha_points_settings where id = 1;
  pts := ceil(p_amount::numeric * s.rate_per / greatest(s.rate, 1));
  insert into public.ha_admin_gifts(title, note, amount, dest, days, audience, audience_value, created_by)
    values (left(ttl, 80), left(nullif(btrim(coalesce(p_note, '')), ''), 300), p_amount, p_dest, d,
            case when btrim(coalesce(p_user, '')) <> '' then 'user' else coalesce(p_audience, 'all') end, nullif(btrim(coalesce(p_value, '')), ''), auth.uid())
    returning id into gid;
  for u in select * from public.ha_admin_gift_targets(p_user, p_audience, p_value) loop
    if p_dest = 'earnings' then
      insert into public.ha_points_ledger(user_id, rule, points, ref, matures_at)
        values (u, 'admin_gift', pts, 'gift:' || gid || ':' || u, now() + make_interval(days => d)) on conflict do nothing;
    else
      perform public.ha_wallet_move(u, p_amount, 'topup', 'gift', 'gift:' || gid, null, ttl);
    end if;
    begin
      insert into public.notifications(user_id, title, message, link, kind)
        values (u, ttl, coalesce(nullif(btrim(coalesce(p_note, '')), '') || ' • ', '') || 'وصلتك ' || to_char(p_amount, 'FM999,999,999') || ' دينار'
          || case when p_dest = 'wallet' then ' بمحفظتك' when d > 0 then ' بفلوسك، تصير جاهزة بعد ' || d || ' يوم' else ' بفلوسك' end,
          case when p_dest = 'wallet' then 'wallet.html' else 'points.html' end, 'general');
    exception when others then null; end;
    n := n + 1;
  end loop;
  if n = 0 then raise exception 'ما لگينا أحد يستلم'; end if;
  update public.ha_admin_gifts set sent_count = n, total = n * p_amount, target = case when n = 1 then u end where id = gid;
  begin
    insert into public.ha_fin_entries(kind, category, title, amount, created_by) values ('expense', 'prizes', left('هدايا: ' || ttl, 120), n * p_amount, auth.uid());
  exception when others then null; end;
  return jsonb_build_object('ok', true, 'count', n, 'total', n * p_amount);
end $$;
grant execute on function public.ha_admin_gift_send(text, text, text, bigint, text, int, text, text) to authenticated;

create or replace function public.ha_admin_gifts_list() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select case when coalesce(public.is_super_admin(), false) then coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'title', g.title, 'note', g.note, 'amount', g.amount, 'dest', g.dest, 'days', g.days,
      'audience', g.audience, 'value', g.audience_value, 'count', g.sent_count, 'total', g.total, 'at', g.created_at,
      'name', (select coalesce(p.full_name, p.username) from public.profiles p where p.id = g.target)) order by g.id desc)
    from (select * from public.ha_admin_gifts order by id desc limit 50) g), '[]'::jsonb) end
$$;
grant execute on function public.ha_admin_gifts_list() to authenticated;

commit;
notify pgrst, 'reload schema';
