-- الرصيد الموحّد (2027-01-01). يعتمد على points-cash و admin-suite و wallet-recv-code و work-commission.
-- 🟢 قابل للسحب = أرباح ثابتة بـ ha_points_ledger (وصار يدخلها كل اللي يوصلك من زبائن وتحويلات: rule received).
-- 🔵 للشراء فقط = ha_wallets.balance (كروت الشحن، هدايا المحفظة، الرصيد القديم).
-- الدفع (تكسي، توصيل، متجر، خدمة، حساب): من 🔵 أول وبعدين من 🟢. المستلم ياخذ بـ🟢 بعد العمولة.
-- التحويل لشخص: من 🟢 بس وبشروط السحب. الألعاب صارت فلوس (cash). كروت شحن بالكود. دفع طلبات المتجر من الرصيد (ينمسك لحد التوصيل).
begin;
set local lock_timeout = '15s';

alter table public.ha_wallet_tx add column if not exists bucket text not null default 'wallet';   -- wallet | earn | split
alter table public.ha_wallet_tx add column if not exists from_earn bigint not null default 0;

insert into public.ha_points_rules(key, grp, icon, label, note, points, base, daily_cap, confirm_days, cash, editable, sort) values
  ('received', 'system', '💵', 'وصلتك فلوس', null, 0, 0, null, 0, true, false, 95),
  ('spent', 'system', '🛍️', 'صرفت من رصيدي', null, 0, 0, null, 0, true, false, 96),
  ('refund', 'system', '↩️', 'استرجاع', null, 0, 0, null, 0, true, false, 97)
on conflict (key) do nothing;

-- الألعاب فلوس
update public.ha_points_rules set cash = true where grp = 'games';

create or replace function public.ha_iqd_to_pts(p_iqd bigint) returns int
language sql stable security definer set search_path = public, pg_temp as $$
  select ceil(coalesce(p_iqd, 0)::numeric * rate_per / greatest(rate, 1))::int from public.ha_points_settings where id = 1
$$;
create or replace function public.ha_pts_to_iqd(p_pts bigint) returns bigint
language sql stable security definer set search_path = public, pg_temp as $$
  select floor(coalesce(p_pts, 0)::numeric * rate / greatest(rate_per, 1))::bigint from public.ha_points_settings where id = 1
$$;
revoke all on function public.ha_iqd_to_pts(bigint) from public, anon, authenticated;
revoke all on function public.ha_pts_to_iqd(bigint) from public, anon, authenticated;

-- يدفع من رصيد شخص: 🔵 أول وبعدين 🟢 (p_earn_only = من 🟢 بس، بشروط السحب)
create or replace function public.ha_pay_core(p_from uuid, p_amount bigint, p_pay_kind text, p_ref text, p_cp uuid, p_note text, p_earn_only boolean default false) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare b bigint; w bigint; e bigint; st jsonb; s public.ha_points_settings; need int; rdy int;
begin
  perform pg_advisory_xact_lock(hashtext('ha_ref_payout:' || p_from::text));
  insert into public.ha_wallets(user_id) values (p_from) on conflict do nothing;
  select balance into b from public.ha_wallets where user_id = p_from for update;
  w := case when p_earn_only then 0 else least(greatest(b, 0), p_amount) end;
  e := p_amount - w;
  if e > 0 then
    st := public.ha_pts_state(p_from);
    if p_earn_only then
      select * into s from public.ha_points_settings where id = 1;
      if not s.enabled then raise exception 'التحويل متوقف هسة'; end if;
      if not (st->>'age_ok')::boolean then raise exception 'لازم عمر حسابك % يوم (هسة %)', s.min_account_days, st->>'age'; end if;
      if not (st->>'active_ok')::boolean then raise exception 'لازم تفتح التطبيق % يوم من آخر 30 (هسة %)', s.min_active_days, st->>'active'; end if;
      if not (st->>'verified_ok')::boolean then raise exception 'فعّل حسابك أولاً'; end if;
    end if;
    need := public.ha_iqd_to_pts(e);
    rdy := coalesce((st->>'ready')::int, 0);
    if need > rdy then
      raise exception 'رصيدك ما يكفي (المتاح %)', to_char(public.ha_pts_to_iqd(rdy) + w, 'FM999,999,999');
    end if;
    insert into public.ha_points_ledger(user_id, rule, points, ref, matures_at)
      values (p_from, 'spent', -need, 'pay:' || coalesce(p_ref, gen_random_uuid()::text) || ':' || p_from, now());
  end if;
  update public.ha_wallets set balance = b - w, updated_at = now() where user_id = p_from;
  insert into public.ha_wallet_tx(user_id, amount, fee, balance_after, kind, pay_kind, ref, counterparty, note, created_by, bucket, from_earn)
    values (p_from, -p_amount, 0, b - w, 'pay', p_pay_kind, p_ref, p_cp, left(p_note, 200), auth.uid(), 'split', e);
  return jsonb_build_object('wallet', w, 'earn', e, 'balance', b - w);
end $$;
revoke all on function public.ha_pay_core(uuid, bigint, text, text, uuid, text, boolean) from public, anon, authenticated;

-- يضيف لـ🟢 مال شخص (بعد العمولة)
create or replace function public.ha_credit_earn(p_to uuid, p_net bigint, p_fee bigint, p_pay_kind text, p_ref text, p_cp uuid, p_note text, p_rule text default 'received') returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare b bigint;
begin
  if p_net > 0 then
    insert into public.ha_points_ledger(user_id, rule, points, ref, matures_at)
      values (p_to, p_rule, public.ha_iqd_to_pts(p_net), 'rcv:' || coalesce(p_ref, gen_random_uuid()::text) || ':' || p_to, now());
  end if;
  insert into public.ha_wallets(user_id) values (p_to) on conflict do nothing;
  select balance into b from public.ha_wallets where user_id = p_to;
  insert into public.ha_wallet_tx(user_id, amount, fee, balance_after, kind, pay_kind, ref, counterparty, note, created_by, bucket)
    values (p_to, p_net, coalesce(p_fee, 0), b, case when p_rule = 'refund' then 'refund' else 'receive' end, p_pay_kind, p_ref, p_cp, left(p_note, 200), auth.uid(), 'earn');
end $$;
revoke all on function public.ha_credit_earn(uuid, bigint, bigint, text, text, uuid, text, text) from public, anon, authenticated;

-- الدفع / التحويل بعد التوحيد (نفس الاسم والمدخلات)
create or replace function public.ha_wallet_pay(p_to uuid, p_amount bigint, p_kind text default 'transfer', p_ref text default null, p_note text default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); pct numeric := 0; fee bigint := 0; r jsonb; nm text; v_ref text := nullif(left(btrim(coalesce(p_ref, '')), 80), ''); k text := coalesce(p_kind, 'transfer');
begin
  if me is null then raise exception 'Not signed in'; end if;
  if p_to is null or p_to = me then raise exception 'المستلم غلط'; end if;
  if not exists (select 1 from public.profiles where id = p_to) then raise exception 'المستلم مو موجود'; end if;
  if p_amount is null or p_amount < 250 or p_amount > 5000000 then raise exception 'المبلغ لازم بين 250 و 5,000,000 د.ع'; end if;
  if k not in ('taxi', 'delivery', 'shop', 'service', 'transfer') then raise exception 'نوع غلط'; end if;
  if k = 'transfer' and coalesce(current_setting('ha.wcode', true), '') <> 'ok' then raise exception 'التحويل يحتاج معرّف وكود المستلم'; end if;
  if v_ref is not null and exists (select 1 from public.ha_wallet_tx t where t.user_id = me and t.kind = 'pay' and t.ref = v_ref) then
    return jsonb_build_object('ok', true, 'already', true);
  end if;
  if (select count(*) from public.ha_wallet_tx where user_id = me and kind = 'pay' and created_at > now() - interval '1 day') >= 30 then raise exception 'وصلت حد الدفعات اليومي'; end if;
  if k in ('taxi', 'delivery') then select coalesce(commission_pct, 0) into pct from public.ha_transport_settings where id = 1;
  elsif k = 'transfer' then select coalesce(transfer_pct, 0) into pct from public.ha_wallet_settings where id = 1;
  elsif k = 'shop' then select coalesce(shop_pct, 0) into pct from public.ha_work_comm_settings where id = 1;
  elsif k = 'service' then select coalesce(service_pct, 0) into pct from public.ha_work_comm_settings where id = 1; end if;
  fee := round(p_amount * coalesce(pct, 0) / 100);
  r := public.ha_pay_core(me, p_amount, k, v_ref, p_to, p_note, k = 'transfer');
  perform public.ha_credit_earn(p_to, p_amount - fee, fee, k, v_ref, me, p_note);
  select coalesce(nullif(full_name, ''), username, 'مستخدم') into nm from public.profiles where id = me;
  begin
    insert into public.notifications(user_id, title, message, link, kind)
    values (p_to, 'وصلتك فلوس 💵', nm || ' دفعلك ' || to_char(p_amount - fee, 'FM999,999,999') || ' د.ع، صارت برصيدك القابل للسحب', 'points.html', 'wallet');
  exception when others then null; end;
  return jsonb_build_object('ok', true, 'fee', fee, 'from_wallet', r->'wallet', 'from_earn', r->'earn');
end $$;

-- التحويل من الأرباح صار نفس التحويل العادي (من 🟢 بس)
create or replace function public.ha_pts_send(p_user text, p_code text, p_amount bigint, p_note text default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  return public.ha_wallet_send(p_user, p_code, p_amount, p_note, 'ts:' || extract(epoch from clock_timestamp())::bigint || ':' || floor(random() * 1e6)::int);
end $$;
grant execute on function public.ha_pts_send(text, text, bigint, text) to authenticated;

-- المحفظة تعرض المتاح كله
create or replace function public.ha_wallet_me() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'balance', coalesce((select balance from public.ha_wallets where user_id = auth.uid()), 0),
    'ready', public.ha_pts_to_iqd(coalesce((public.ha_pts_state(auth.uid())->>'ready')::bigint, 0)),
    'available', coalesce((select balance from public.ha_wallets where user_id = auth.uid()), 0) + public.ha_pts_to_iqd(coalesce((public.ha_pts_state(auth.uid())->>'ready')::bigint, 0)),
    'transfer_pct', (select transfer_pct from public.ha_wallet_settings where id = 1),
    'tx', coalesce((select jsonb_agg(x order by x.id desc) from (
      select t.id, t.amount, t.fee, t.balance_after, t.kind, t.pay_kind, t.note, t.created_at, t.bucket, t.from_earn,
             coalesce(p.full_name, p.username, '') as cp_name
        from public.ha_wallet_tx t left join public.profiles p on p.id = t.counterparty
       where t.user_id = auth.uid() order by t.id desc limit 60) x), '[]'::jsonb));
$$;
grant execute on function public.ha_wallet_me() to authenticated;

-- ===== كروت الشحن =====
create table if not exists public.ha_topup_batches (
  id bigserial primary key,
  amount bigint not null check (amount between 250 and 1000000),
  count int not null check (count between 1 and 500),
  agent text,
  created_by uuid,
  created_at timestamptz not null default now()
);
create table if not exists public.ha_topup_codes (
  code text primary key,
  batch_id bigint not null references public.ha_topup_batches(id) on delete cascade,
  amount bigint not null,
  used_by uuid,
  used_at timestamptz,
  disabled boolean not null default false
);
create index if not exists ha_topup_codes_batch on public.ha_topup_codes(batch_id);
create table if not exists public.ha_topup_tries (user_id uuid not null, at timestamptz not null default now());
alter table public.ha_topup_batches enable row level security;
alter table public.ha_topup_codes enable row level security;
alter table public.ha_topup_tries enable row level security;

create or replace function public.ha_admin_topup_batch(p_amount bigint, p_count int, p_agent text) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare bid bigint; i int := 0; c text; chars text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
  if not coalesce(public.is_super_admin(), false) then raise exception 'Not allowed'; end if;
  if p_amount is null or p_amount < 250 or p_amount > 1000000 then raise exception 'المبلغ لازم بين 250 و 1,000,000'; end if;
  if p_count is null or p_count < 1 or p_count > 500 then raise exception 'العدد من 1 لـ 500'; end if;
  insert into public.ha_topup_batches(amount, count, agent, created_by) values (p_amount, p_count, nullif(btrim(left(coalesce(p_agent, ''), 60)), ''), auth.uid()) returning id into bid;
  while i < p_count loop
    c := 'HA';
    for j in 1..8 loop c := c || substr(chars, 1 + floor(random() * length(chars))::int, 1); end loop;
    begin
      insert into public.ha_topup_codes(code, batch_id, amount) values (c, bid, p_amount);
      i := i + 1;
    exception when unique_violation then null; end;
  end loop;
  return bid;
end $$;
grant execute on function public.ha_admin_topup_batch(bigint, int, text) to authenticated;

create or replace function public.ha_admin_topup_list() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select case when coalesce(public.is_super_admin(), false) then coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'amount', b.amount, 'count', b.count, 'agent', b.agent, 'at', b.created_at,
      'used', (select count(*) from public.ha_topup_codes c where c.batch_id = b.id and c.used_at is not null),
      'off', (select count(*) from public.ha_topup_codes c where c.batch_id = b.id and c.disabled)) order by b.id desc)
    from public.ha_topup_batches b), '[]'::jsonb) end
$$;
grant execute on function public.ha_admin_topup_list() to authenticated;

create or replace function public.ha_admin_topup_codes(p_batch bigint) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select case when coalesce(public.is_super_admin(), false) then coalesce((select jsonb_agg(jsonb_build_object('code', c.code, 'used', c.used_at is not null, 'off', c.disabled,
      'at', c.used_at, 'by', (select coalesce(p.full_name, p.username) from public.profiles p where p.id = c.used_by)) order by c.code)
    from public.ha_topup_codes c where c.batch_id = p_batch), '[]'::jsonb) end
$$;
grant execute on function public.ha_admin_topup_codes(bigint) to authenticated;

create or replace function public.ha_admin_topup_disable(p_batch bigint) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare n int;
begin
  if not coalesce(public.is_super_admin(), false) then raise exception 'Not allowed'; end if;
  update public.ha_topup_codes set disabled = true where batch_id = p_batch and used_at is null and not disabled;
  get diagnostics n = row_count;
  return n;
end $$;
grant execute on function public.ha_admin_topup_disable(bigint) to authenticated;

-- الزبون يشحن بالكود (الغلط يرجع {error} حتى تنحفظ المحاولة)
create or replace function public.ha_topup_redeem(p_code text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); c text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g')); r public.ha_topup_codes; b bigint;
begin
  if me is null then raise exception 'سجّل دخول أولاً'; end if;
  if (select count(*) from public.ha_topup_tries where user_id = me and at > now() - interval '1 hour') >= 5 then
    return jsonb_build_object('error', 'غلطت هواية. جرّب بعد ساعة'); end if;
  select * into r from public.ha_topup_codes where code = c for update;
  if not found or r.disabled then
    insert into public.ha_topup_tries(user_id) values (me);
    return jsonb_build_object('error', 'الكود غلط');
  end if;
  if r.used_at is not null then return jsonb_build_object('error', 'هذا الكود مستعمل'); end if;
  update public.ha_topup_codes set used_by = me, used_at = now() where code = c;
  b := public.ha_wallet_move(me, r.amount, 'topup', 'code', 'code:' || c, null, 'شحن بكود');
  return jsonb_build_object('ok', true, 'amount', r.amount, 'balance', b);
end $$;
grant execute on function public.ha_topup_redeem(text) to authenticated;

-- ===== دفع طلب المتجر من الرصيد: ينمسك لحد ما يتوصل =====
create table if not exists public.ha_shop_escrow (
  order_id text primary key,
  customer_id uuid not null,
  amount bigint not null,
  from_wallet bigint not null default 0,
  from_earn bigint not null default 0,
  status text not null default 'held' check (status in ('held', 'released', 'refunded')),
  created_at timestamptz not null default now(),
  done_at timestamptz
);
alter table public.ha_shop_escrow enable row level security;
drop policy if exists se_own on public.ha_shop_escrow;
create policy se_own on public.ha_shop_escrow for select to authenticated using (customer_id = auth.uid());
grant select on public.ha_shop_escrow to authenticated;

create or replace function public.ha_shop_pay(p_order text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); o record; amt bigint; r jsonb;
begin
  if me is null then raise exception 'سجّل دخول أولاً'; end if;
  select id, customer_id, total, status into o from public.shop_orders where id::text = p_order for update;
  if not found or o.customer_id is distinct from me then raise exception 'الطلب مو إلك'; end if;
  if o.status in ('cancelled', 'rejected', 'delivered', 'completed') then raise exception 'ما يصير تدفع هالطلب هسة'; end if;
  if exists (select 1 from public.ha_shop_escrow where order_id = p_order) then return jsonb_build_object('ok', true, 'already', true); end if;
  amt := round(coalesce(o.total, 0));
  if amt < 250 then raise exception 'مبلغ الطلب غلط'; end if;
  r := public.ha_pay_core(me, amt, 'shop', 'shop:' || p_order, null, 'طلب متجر #' || p_order, false);
  insert into public.ha_shop_escrow(order_id, customer_id, amount, from_wallet, from_earn) values (p_order, me, amt, (r->>'wallet')::bigint, (r->>'earn')::bigint);
  begin
    execute 'update public.shop_orders set payment_status = ''paid'' where id::text = $1' using p_order;
  exception when others then null; end;
  begin
    execute 'update public.shop_orders set payment_method = ''wallet'' where id::text = $1' using p_order;
  exception when others then null; end;
  return jsonb_build_object('ok', true, 'from_wallet', r->'wallet', 'from_earn', r->'earn');
end $$;
grant execute on function public.ha_shop_pay(text) to authenticated;

create or replace function public.ha_shop_escrow_trg() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare e public.ha_shop_escrow; x record; tot numeric; pct numeric; share bigint; left_ bigint; fee bigint; n int := 0; cnt int;
begin
  select * into e from public.ha_shop_escrow where order_id = new.id::text and status = 'held' for update;
  if not found then return new; end if;
  if new.status in ('delivered', 'completed') and coalesce(old.status, '') not in ('delivered', 'completed') then
    select coalesce(shop_pct, 0) into pct from public.ha_work_comm_settings where id = 1;
    select coalesce(sum(coalesce(i.line_total, i.unit_price * i.quantity, 0)), 0), count(distinct coalesce(i.seller_user_id, b.owner_user_id))
      into tot, cnt
      from public.shop_order_items i left join public.shop_businesses b on b.id = i.business_id where i.order_id = new.id;
    left_ := e.amount;
    for x in select coalesce(i.seller_user_id, b.owner_user_id) u, sum(coalesce(i.line_total, i.unit_price * i.quantity, 0)) amt
               from public.shop_order_items i left join public.shop_businesses b on b.id = i.business_id
              where i.order_id = new.id and coalesce(i.seller_user_id, b.owner_user_id) is not null group by 1 loop
      n := n + 1;
      share := case when n = cnt then left_ else round(e.amount * x.amt / greatest(tot, 1)) end;
      left_ := left_ - share;
      fee := round(share * pct / 100);
      perform public.ha_credit_earn(x.u, share - fee, fee, 'shop', 'shop:' || new.id || ':' || x.u, e.customer_id, 'طلب متجر #' || new.id);
      begin
        insert into public.notifications(user_id, title, message, link, kind)
        values (x.u, 'وصلتك فلوس طلب 🛍️', 'طلب #' || new.id || ': ' || to_char(share - fee, 'FM999,999,999') || ' د.ع صارت برصيدك القابل للسحب', 'points.html', 'wallet');
      exception when others then null; end;
    end loop;
    update public.ha_shop_escrow set status = 'released', done_at = now() where order_id = e.order_id;
  elsif new.status in ('cancelled', 'rejected') then
    if e.from_wallet > 0 then perform public.ha_wallet_move(e.customer_id, e.from_wallet, 'refund', 'shop', 'refund:shop:' || e.order_id, null, 'رجع مبلغ طلب #' || e.order_id); end if;
    if e.from_earn > 0 then perform public.ha_credit_earn(e.customer_id, e.from_earn, 0, 'shop', 'refund:shop:' || e.order_id, null, 'رجع مبلغ طلب #' || e.order_id, 'refund'); end if;
    update public.ha_shop_escrow set status = 'refunded', done_at = now() where order_id = e.order_id;
    begin
      insert into public.notifications(user_id, title, message, link, kind)
      values (e.customer_id, '↩️ رجعتلك فلوسك', 'طلب #' || e.order_id || ' انلغى ورجع ' || to_char(e.amount, 'FM999,999,999') || ' د.ع لرصيدك', 'points.html', 'wallet');
    exception when others then null; end;
  end if;
  return new;
end $$;
do $$ begin
  if to_regclass('public.shop_orders') is not null then
    execute 'drop trigger if exists ha_shop_escrow on public.shop_orders';
    execute 'create trigger ha_shop_escrow after update of status on public.shop_orders for each row execute function public.ha_shop_escrow_trg()';
  end if;
end $$;

-- الطلب المدفوع من الرصيد عمولته تنخصم عند التوصيل، فما تنكتب ديناً على البائع
do $$
declare src text; old_ text := 'if TG_TABLE_NAME = ''shop_orders'' then';
begin
  src := pg_get_functiondef('public.ha_work_comm_trg()'::regprocedure);
  if position('ha_shop_escrow' in src) > 0 or position(old_ in src) = 0 then return; end if;
  execute replace(src, old_, old_ || '
      if exists (select 1 from public.ha_shop_escrow where order_id = new.id::text) then return new; end if;');
end $$;

commit;
notify pgrst, 'reload schema';
