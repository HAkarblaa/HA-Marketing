-- أرباحي ← المحفظة (2027-01-01): الجاهز للسحب بس (اللي عبر مدة الانتظار) يگدر ينقله لمحفظته،
-- أو يرسله مباشرة لشخص بالمعرّف + كود المستلم (يوصل لمحفظة المستلم وتنخصم نسبة التحويل).
-- نفس شروط السحب (عمر الحساب، أيام النشاط، التفعيل، السحب شغّال). يعتمد على points-cash و wallet-recv-code.
begin;
set local lock_timeout = '15s';

insert into public.ha_points_rules(key, grp, icon, label, note, points, base, daily_cap, confirm_days, cash, editable, sort)
values ('to_wallet', 'system', '💳', 'حوّلت من أرباحي', null, 0, 0, null, 0, true, false, 93)
on conflict (key) do nothing;

-- يخصم من الجاهز ويرجّع المبلغ بالدينار
create or replace function public.ha_pts_take_ready(p_user uuid, p_iqd bigint, p_ref text) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare s public.ha_points_settings; st jsonb; pts int;
begin
  select * into s from public.ha_points_settings where id = 1;
  if not s.enabled then raise exception 'السحب والتحويل متوقف هسة'; end if;
  if p_iqd is null or p_iqd < 250 or p_iqd > 5000000 then raise exception 'المبلغ لازم بين 250 و 5,000,000 د.ع'; end if;
  perform pg_advisory_xact_lock(hashtext('ha_ref_payout:' || p_user::text));
  st := public.ha_pts_state(p_user);
  if not (st->>'age_ok')::boolean then raise exception 'لازم عمر حسابك % يوم (هسة %)', s.min_account_days, st->>'age'; end if;
  if not (st->>'active_ok')::boolean then raise exception 'لازم تفتح التطبيق % يوم من آخر 30 (هسة %)', s.min_active_days, st->>'active'; end if;
  if not (st->>'verified_ok')::boolean then raise exception 'فعّل حسابك أولاً'; end if;
  pts := ceil(p_iqd::numeric * s.rate_per / greatest(s.rate, 1));
  if pts > coalesce((st->>'ready')::int, 0) then
    raise exception 'الجاهز عندك % دينار بس', floor(coalesce((st->>'ready')::numeric, 0) * s.rate / s.rate_per);
  end if;
  insert into public.ha_points_ledger(user_id, rule, points, ref, matures_at) values (p_user, 'to_wallet', -pts, p_ref, now());
  return p_iqd;
end $$;
revoke all on function public.ha_pts_take_ready(uuid, bigint, text) from public, anon, authenticated;

create or replace function public.ha_pts_to_wallet(p_amount bigint) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); r text := 'tw:' || extract(epoch from clock_timestamp())::bigint || ':' || floor(random() * 1e6)::int; b bigint;
begin
  if me is null then raise exception 'سجّل دخول أولاً'; end if;
  perform public.ha_pts_take_ready(me, p_amount, r);
  b := public.ha_wallet_move(me, p_amount, 'receive', 'earnings', r, null, 'من أرباحي');
  return jsonb_build_object('ok', true, 'balance', b);
end $$;
grant execute on function public.ha_pts_to_wallet(bigint) to authenticated;

create or replace function public.ha_pts_send(p_user text, p_code text, p_amount bigint, p_note text default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); t jsonb; pct numeric := 0; fee bigint; r text := 'ts:' || extract(epoch from clock_timestamp())::bigint || ':' || floor(random() * 1e6)::int; nm text; toid uuid;
begin
  if me is null then raise exception 'سجّل دخول أولاً'; end if;
  t := public.ha_wallet_find_code(p_user, p_code);
  if t ? 'error' then return jsonb_build_object('ok', false, 'error', t->>'error'); end if;
  toid := (t->>'id')::uuid;
  perform public.ha_pts_take_ready(me, p_amount, r);
  select coalesce(transfer_pct, 0) into pct from public.ha_wallet_settings where id = 1;
  fee := round(p_amount * coalesce(pct, 0) / 100);
  perform public.ha_wallet_move(toid, p_amount - fee, 'receive', 'transfer', r, me, coalesce(nullif(btrim(p_note), ''), 'من أرباح'), fee);
  select coalesce(full_name, username, 'مستخدم') into nm from public.profiles where id = me;
  perform public.ha_try_notify(toid, 'وصلتك فلوس 💳', nm || ' دزلك ' || to_char(p_amount - fee, 'FM999,999,999') || ' د.ع بالمحفظة', 'wallet');
  return jsonb_build_object('ok', true, 'fee', fee, 'to', t->>'name');
end $$;
grant execute on function public.ha_pts_send(text, text, bigint, text) to authenticated;

commit;
notify pgrst, 'reload schema';
