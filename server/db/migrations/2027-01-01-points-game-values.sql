-- قيم نقاط الألعاب قابلة للتعديل (2027-01-01): المهام، العجلة، الدوري، البطولات، الهدايا.
-- القيم بعمود vals بـ ha_points_rules، والدوال تقرا منه بدل الأرقام الثابتة. يعتمد على 2027-01-01-points-cash.sql.
begin;
set local lock_timeout = '15s';

alter table public.ha_points_rules add column if not exists vals int[];
alter table public.ha_points_rules add column if not exists val_labels text[];
update public.ha_points_rules set vals = coalesce(vals, array[15,20,25,30]), val_labels = array['العب 3 جولات','العب جولتين أونلاين','اربح جولة أونلاين','اربح 3 جولات'], note = 'لكل مهمة' where key = 'mission';
update public.ha_points_rules set vals = coalesce(vals, array[5,10,15,20,30,50,100,10]), val_labels = array['خانة 1','خانة 2','خانة 3','خانة 4','خانة 5','خانة 6','خانة 7','خانة 8'], note = 'جوائز خانات العجلة' where key = 'wheel';
update public.ha_points_rules set vals = coalesce(vals, array[100,60,30]), val_labels = array['🥇 الأول','🥈 الثاني','🥉 الثالث'], note = 'حسب المركز' where key = 'league';
update public.ha_points_rules set vals = coalesce(vals, array[300,150,75]), val_labels = array['🥇 البطل','🥈 الوصيف','🥉 الثالث'], note = 'حسب المركز' where key = 'tournament';
update public.ha_points_rules set vals = coalesce(vals, array[50]), val_labels = array['٪ من قيمة الهدية'], note = 'نسبة من قيمة الهدية' where key = 'gift_recv';

create or replace function public.ha_pts_val(p_key text, p_i int, p_default int) returns int
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select vals[p_i] from public.ha_points_rules where key = p_key), p_default)
$$;
grant execute on function public.ha_pts_val(text, int, int) to authenticated, anon;

create or replace function public.ha_wheel_prizes() returns int[]
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select case when array_length(vals, 1) = 8 then vals end from public.ha_points_rules where key = 'wheel'), array[5,10,15,20,30,50,100,10])
$$;

do $$
declare f record; src text; n int;
begin
  for f in select * from (values
      ('ha_missions_today(uuid)', '''العب 3 جولات (أي لعبة)'', 3, 15,', '''العب 3 جولات (أي لعبة)'', 3, public.ha_pts_val(''mission'', 1, 15),'),
      ('ha_missions_today(uuid)', '''العب جولتين أونلاين'', 2, 20,', '''العب جولتين أونلاين'', 2, public.ha_pts_val(''mission'', 2, 20),'),
      ('ha_missions_today(uuid)', '''اربح جولة أونلاين'', 1, 25,', '''اربح جولة أونلاين'', 1, public.ha_pts_val(''mission'', 3, 25),'),
      ('ha_missions_today(uuid)', '''اربح 3 جولات (أونلاين أو ضد الجهاز)'', 3, 30,', '''اربح 3 جولات (أونلاين أو ضد الجهاز)'', 3, public.ha_pts_val(''mission'', 4, 30),'),
      ('ha_league_award_due()', 'prize := (array[100, 60, 30])[r.rnk];', 'prize := public.ha_pts_val(''league'', r.rnk, (array[100, 60, 30])[r.rnk]);'),
      ('ha_tm_advance(bigint)', 'points = points + 300 where id = champ', 'points = points + public.ha_pts_val(''tournament'', 1, 300) where id = champ'),
      ('ha_tm_advance(bigint)', 'points = points + 150 where id = second', 'points = points + public.ha_pts_val(''tournament'', 2, 150) where id = second'),
      ('ha_tm_advance(bigint)', 'points = points + 75 where id = third', 'points = points + public.ha_pts_val(''tournament'', 3, 75) where id = third'),
      ('ha_send_gift(uuid,text)', 'points = points + (cost / 2)', 'points = points + (cost * public.ha_pts_val(''gift_recv'', 1, 50) / 100)')
    ) as t(fn, pat, rep) loop
    begin src := pg_get_functiondef(('public.' || f.fn)::regprocedure); exception when others then continue; end;
    if position(f.pat in src) = 0 then continue; end if;
    execute replace(src, f.pat, f.rep);
  end loop;
end $$;

-- الأدمن يحفظ القيم
create or replace function public.ha_admin_points_vals(p_key text, p_vals int[]) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not coalesce(public.is_super_admin(), false) then raise exception 'Not allowed'; end if;
  if p_vals is null or exists (select 1 from unnest(p_vals) v where v is null or v < 0 or v > 100000) then raise exception 'أرقام غلط'; end if;
  update public.ha_points_rules set vals = p_vals
   where key = p_key and vals is not null and array_length(vals, 1) = array_length(p_vals, 1);
  return found;
end $$;
grant execute on function public.ha_admin_points_vals(text, int[]) to authenticated;

-- صفحة «نقاطي» تشوف القيم هم
create or replace function public.ha_my_points() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'سجّل دخول أولاً'; end if;
  return public.ha_points_public() || jsonb_build_object(
    'state', public.ha_pts_state(me),
    'min_account_days', (select min_account_days from public.ha_points_settings where id = 1),
    'min_active_days', (select min_active_days from public.ha_points_settings where id = 1),
    'rules', coalesce((select jsonb_agg(jsonb_build_object('key', key, 'grp', grp, 'icon', icon, 'label', label, 'note', note, 'points', points, 'cap', daily_cap, 'days', confirm_days, 'cash', cash, 'editable', editable, 'vals', vals, 'val_labels', val_labels) order by sort)
       from public.ha_points_rules where grp <> 'system' and (points > 0 or not editable)), '[]'::jsonb),
    'recent', coalesce((select jsonb_agg(jsonb_build_object('rule', l.rule, 'label', coalesce(r.label, l.rule), 'icon', coalesce(r.icon, '⭐'), 'points', l.points, 'at', l.created_at,
        'ready', l.matures_at <= now(), 'matures', l.matures_at, 'cash', coalesce(r.cash, false)) order by l.created_at desc)
       from (select * from public.ha_points_ledger where user_id = me and status = 'ok' order by created_at desc limit 30) l left join public.ha_points_rules r on r.key = l.rule), '[]'::jsonb));
end $$;
grant execute on function public.ha_my_points() to authenticated;

commit;
notify pgrst, 'reload schema';
