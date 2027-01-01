-- قواعد السحب (2027-01-01). يعتمد على unified-balance و admin-gifts و payout-account-check.
-- 1) فلوس الكارت (وهدايا المحفظة إذا الأدمن حدد مدة) تنصرف فوراً من 🔵، واللي ما انصرف يصير 🟢 قابل للسحب بعد المدة.
-- 2) نسبة على كل سحب (ربح التطبيق). 3) السحب لنفس رقم الحساب (زين كاش / سوبر كي / زين / آسيا).
-- 4) حد أسبوعي للسحب. 5) الأدمن يشوف منين إجت فلوس الشخص قبل ما يدفع.
begin;
set local lock_timeout = '15s';

alter table public.ha_points_settings add column if not exists code_unlock_days int not null default 1 check (code_unlock_days between 0 and 365);
alter table public.ha_points_settings add column if not exists code_withdrawable boolean not null default true;
alter table public.ha_points_settings add column if not exists withdraw_fee_pct numeric(5,2) not null default 0 check (withdraw_fee_pct between 0 and 50);
alter table public.ha_points_settings add column if not exists same_phone boolean not null default true;
alter table public.ha_points_settings add column if not exists weekly_max bigint not null default 100000 check (weekly_max >= 0);
alter table public.ha_ref_payouts add column if not exists fee bigint not null default 0;
alter table public.ha_admin_gifts add column if not exists unlock_days int;

insert into public.ha_points_rules(key, grp, icon, label, note, points, base, daily_cap, confirm_days, cash, editable, sort)
values ('unlocked', 'system', '🔓', 'صار قابل للسحب من رصيد الشراء', null, 0, 0, null, 0, true, false, 98)
on conflict (key) do nothing;

-- مبالغ من 🔵 تصير 🟢 بتاريخ (اللي ينصرف قبلها ينقص منها)
create table if not exists public.ha_wallet_unlocks (
  id bigserial primary key,
  user_id uuid not null,
  amount bigint not null check (amount > 0),
  source text not null,          -- code | gift
  ref text,
  unlock_at timestamptz not null,
  done_at timestamptz,
  moved bigint
);
create index if not exists ha_wallet_unlocks_due on public.ha_wallet_unlocks(user_id, unlock_at) where done_at is null;
alter table public.ha_wallet_unlocks enable row level security;

create or replace function public.ha_wallet_unlock_due(p_user uuid) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare u record; b bigint; m bigint; tot bigint := 0;
begin
  if p_user is null then return 0; end if;
  for u in select * from public.ha_wallet_unlocks where user_id = p_user and done_at is null and unlock_at <= now() order by unlock_at for update skip locked loop
    select balance into b from public.ha_wallets where user_id = p_user for update;
    m := least(coalesce(b, 0), u.amount);
    if m > 0 then
      perform public.ha_wallet_move(p_user, -m, 'adjust', 'unlock', 'unlock:' || u.id, null, 'صار قابل للسحب');
      insert into public.ha_points_ledger(user_id, rule, points, ref, matures_at) values (p_user, 'unlocked', public.ha_iqd_to_pts(m), 'unlock:' || u.id, now());
      tot := tot + m;
    end if;
    update public.ha_wallet_unlocks set done_at = now(), moved = m where id = u.id;
  end loop;
  return tot;
end $$;
revoke all on function public.ha_wallet_unlock_due(uuid) from public, anon, authenticated;

-- الكارت: ينصرف فوراً، وينسحب بعد المدة
do $$
declare src text; old_ text := 'b := public.ha_wallet_move(me, r.amount, ''topup'', ''code'', ''code:'' || c, null, ''شحن بكود'');';
begin
  src := pg_get_functiondef('public.ha_topup_redeem(text)'::regprocedure);
  if position('ha_wallet_unlocks' in src) > 0 or position(old_ in src) = 0 then return; end if;
  execute replace(src, old_, old_ || '
  if (select code_withdrawable from public.ha_points_settings where id = 1) then
    insert into public.ha_wallet_unlocks(user_id, amount, source, ref, unlock_at)
      values (me, r.amount, ''code'', ''code:'' || c, now() + make_interval(days => (select code_unlock_days from public.ha_points_settings where id = 1)));
  end if;');
end $$;

-- هدية المحفظة: الأدمن يحدد بعد كم يوم تنسحب (فارغ = ما تنسحب)
do $$
declare src text; old_ text := 'perform public.ha_wallet_move(u, p_amount, ''topup'', ''gift'', ''gift:'' || gid, null, ttl);';
begin
  src := pg_get_functiondef('public.ha_admin_gift_send(text,text,text,bigint,text,integer,text,text)'::regprocedure);
  if position('ha_wallet_unlocks' in src) > 0 or position(old_ in src) = 0 then return; end if;
  execute replace(src, old_, old_ || '
      if current_setting(''ha.gift_unlock'', true) ~ ''^[0-9]+$'' then
        insert into public.ha_wallet_unlocks(user_id, amount, source, ref, unlock_at)
          values (u, p_amount, ''gift'', ''gift:'' || gid, now() + make_interval(days => current_setting(''ha.gift_unlock'', true)::int));
      end if;');
end $$;

create or replace function public.ha_admin_gift_send2(p_user text, p_audience text, p_value text, p_amount bigint, p_dest text, p_days int, p_title text, p_note text, p_unlock int default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare r jsonb;
begin
  if p_unlock is not null and p_dest = 'wallet' then perform set_config('ha.gift_unlock', greatest(0, least(365, p_unlock))::text, true); end if;
  r := public.ha_admin_gift_send(p_user, p_audience, p_value, p_amount, p_dest, p_days, p_title, p_note);
  if p_unlock is not null and p_dest = 'wallet' then update public.ha_admin_gifts set unlock_days = greatest(0, least(365, p_unlock)) where id = (select max(id) from public.ha_admin_gifts where created_by = auth.uid()); end if;
  return r;
end $$;
grant execute on function public.ha_admin_gift_send2(text, text, text, bigint, text, int, text, text, int) to authenticated;

-- الصرف والسحب يحوّلون المستحق أول
do $$
declare src text; old_ text := 'perform pg_advisory_xact_lock(hashtext(''ha_ref_payout:'' || p_from::text));';
begin
  src := pg_get_functiondef('public.ha_pay_core(uuid,bigint,text,text,uuid,text,boolean)'::regprocedure);
  if position('ha_wallet_unlock_due' in src) > 0 or position(old_ in src) = 0 then return; end if;
  execute replace(src, old_, old_ || '
  perform public.ha_wallet_unlock_due(p_from);');
end $$;

-- طلب السحب: النسبة + نفس الرقم + الحد الأسبوعي
do $$
declare src text;
  o1 text := 'amt := (p_points::bigint * s.rate / s.rate_per)::int;
  insert into public.ha_ref_payouts(user_id, points, amount, method, account) values (me, p_points, amt, p_method, acc);';
  o2 text := 'perform pg_advisory_xact_lock(hashtext(''ha_ref_payout:'' || me::text));';
begin
  src := pg_get_functiondef('public.ha_ref_payout_request(integer,text,text)'::regprocedure);
  if position('withdraw_fee_pct' in src) > 0 or position(o1 in src) = 0 or position(o2 in src) = 0 then return; end if;
  src := replace(src, o2, o2 || '
  perform public.ha_wallet_unlock_due(me);');
  src := replace(src, o1, 'amt := (p_points::bigint * s.rate / s.rate_per)::int;
  if s.same_phone and p_method <> ''mastercard'' then
    if not exists (select 1 from public.profiles where id = me and (phone = ''964'' || substr(acc, 2) or phone = acc)) then
      raise exception ''لازم السحب على نفس رقم موبايلك المسجّل بالحساب'';
    end if;
  end if;
  if s.weekly_max > 0 and (select coalesce(sum(amount + fee), 0) from public.ha_ref_payouts where user_id = me and status in (''pending'', ''paid'') and created_at > now() - interval ''7 days'') + amt > s.weekly_max then
    raise exception ''حد السحب بالأسبوع % دينار'', to_char(s.weekly_max, ''FM999,999,999'');
  end if;
  insert into public.ha_ref_payouts(user_id, points, amount, method, account, fee)
    values (me, p_points, amt - round(amt * s.withdraw_fee_pct / 100), p_method, acc, round(amt * s.withdraw_fee_pct / 100));
  amt := amt - round(amt * s.withdraw_fee_pct / 100);');
  execute src;
end $$;

-- المحفظة تعرض المبالغ اللي راح تصير قابلة للسحب (وتحوّل المستحق)
create or replace function public.ha_wallet_me() returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid();
begin
  if me is null then return null; end if;
  perform public.ha_wallet_unlock_due(me);
  return jsonb_build_object(
    'balance', coalesce((select balance from public.ha_wallets where user_id = me), 0),
    'ready', public.ha_pts_to_iqd(coalesce((public.ha_pts_state(me)->>'ready')::bigint, 0)),
    'available', coalesce((select balance from public.ha_wallets where user_id = me), 0) + public.ha_pts_to_iqd(coalesce((public.ha_pts_state(me)->>'ready')::bigint, 0)),
    'transfer_pct', (select transfer_pct from public.ha_wallet_settings where id = 1),
    'withdraw_fee_pct', (select withdraw_fee_pct from public.ha_points_settings where id = 1),
    'weekly_max', (select weekly_max from public.ha_points_settings where id = 1),
    'same_phone', (select same_phone from public.ha_points_settings where id = 1),
    'unlocks', coalesce((select jsonb_agg(jsonb_build_object('amount', amount, 'at', unlock_at, 'source', source) order by unlock_at)
       from public.ha_wallet_unlocks where user_id = me and done_at is null), '[]'::jsonb),
    'tx', coalesce((select jsonb_agg(x order by x.id desc) from (
      select t.id, t.amount, t.fee, t.balance_after, t.kind, t.pay_kind, t.note, t.created_at, t.bucket, t.from_earn,
             coalesce(p.full_name, p.username, '') as cp_name
        from public.ha_wallet_tx t left join public.profiles p on p.id = t.counterparty
       where t.user_id = me order by t.id desc limit 60) x), '[]'::jsonb));
end $$;
grant execute on function public.ha_wallet_me() to authenticated;

-- الأدمن: منين إجت فلوس الشخص
create or replace function public.ha_admin_money_sources(p_user uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select case when coalesce(public.is_super_admin(), false) then jsonb_build_object(
    'earn', coalesce((select jsonb_agg(jsonb_build_object('label', coalesce(r.label, x.rule), 'icon', coalesce(r.icon, '•'), 'amount', public.ha_pts_to_iqd(x.pts)) order by x.pts desc)
       from (select rule, sum(points) pts from public.ha_points_ledger where user_id = p_user and status = 'ok' and points > 0 group by rule) x
       left join public.ha_points_rules r on r.key = x.rule), '[]'::jsonb),
    'codes', (select coalesce(sum(amount), 0) from public.ha_topup_codes where used_by = p_user),
    'gifts', (select coalesce(sum(amount), 0) from public.ha_wallet_tx where user_id = p_user and kind = 'topup' and pay_kind = 'gift'),
    'jobs', (select coalesce(sum(amount), 0) from public.ha_wallet_tx where user_id = p_user and kind = 'receive' and pay_kind in ('taxi', 'delivery', 'shop', 'service')),
    'transfers_in', (select coalesce(sum(amount), 0) from public.ha_wallet_tx where user_id = p_user and kind = 'receive' and pay_kind = 'transfer'),
    'spent', (select coalesce(-sum(amount), 0) from public.ha_wallet_tx where user_id = p_user and kind = 'pay'),
    'paid_out', (select coalesce(sum(amount), 0) from public.ha_ref_payouts where user_id = p_user and status = 'paid')) end
$$;
grant execute on function public.ha_admin_money_sources(uuid) to authenticated;

-- الإعدادات الجديدة من صفحة النقاط والفلوس
create or replace function public.ha_admin_withdraw_rules(p_fee numeric, p_weekly bigint, p_same_phone boolean, p_code_days int, p_code_withdrawable boolean) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not coalesce(public.is_super_admin(), false) then raise exception 'Not allowed'; end if;
  update public.ha_points_settings set
    withdraw_fee_pct = greatest(0, least(50, coalesce(p_fee, withdraw_fee_pct))),
    weekly_max = greatest(0, coalesce(p_weekly, weekly_max)),
    same_phone = coalesce(p_same_phone, same_phone),
    code_unlock_days = greatest(0, least(365, coalesce(p_code_days, code_unlock_days))),
    code_withdrawable = coalesce(p_code_withdrawable, code_withdrawable), updated_at = now()
  where id = 1;
  return true;
end $$;
grant execute on function public.ha_admin_withdraw_rules(numeric, bigint, boolean, int, boolean) to authenticated;

commit;
notify pgrst, 'reload schema';
