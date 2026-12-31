-- 2026-12-31: عمولة على التحويل بين الأشخاص بالمحفظة (النسبة يحددها الأدمن الرئيسي، 0 = بدون عمولة).
-- العمولة تنقص من المبلغ اللي يوصل للمستلم، والمرسل يدفع المبلغ كامل.
begin;
set local lock_timeout = '15s';

create table if not exists public.ha_wallet_settings (
  id int primary key default 1 check (id = 1),
  transfer_pct numeric(5,2) not null default 0 check (transfer_pct between 0 and 10),
  updated_at timestamptz not null default now()
);
insert into public.ha_wallet_settings(id) values (1) on conflict do nothing;
alter table public.ha_wallet_settings enable row level security;
drop policy if exists ws_read on public.ha_wallet_settings;
create policy ws_read on public.ha_wallet_settings for select to authenticated using (true);
grant select on public.ha_wallet_settings to authenticated;
drop trigger if exists ha_audit on public.ha_wallet_settings;
create trigger ha_audit after insert or update or delete on public.ha_wallet_settings for each row execute function public.ha_audit_trg('all');

create or replace function public.ha_wallet_pay(p_to uuid, p_amount bigint, p_kind text default 'transfer', p_ref text default null, p_note text default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); pct numeric := 0; fee bigint := 0; bal bigint; nm text; v_ref text := nullif(left(btrim(coalesce(p_ref, '')), 80), '');
begin
  if me is null then raise exception 'Not signed in'; end if;
  if p_to is null or p_to = me then raise exception 'المستلم غلط'; end if;
  if not exists (select 1 from public.profiles where id = p_to) then raise exception 'المستلم مو موجود'; end if;
  if p_amount is null or p_amount < 250 or p_amount > 5000000 then raise exception 'المبلغ لازم بين 250 و 5,000,000 د.ع'; end if;
  if coalesce(p_kind, 'transfer') not in ('taxi', 'delivery', 'shop', 'service', 'transfer') then raise exception 'نوع غلط'; end if;
  if v_ref is not null and exists (select 1 from public.ha_wallet_tx t where t.user_id = me and t.kind = 'pay' and t.ref = v_ref) then
    return jsonb_build_object('ok', true, 'already', true, 'balance', (select balance from public.ha_wallets where user_id = me));
  end if;
  if (select count(*) from public.ha_wallet_tx where user_id = me and kind = 'pay' and created_at > now() - interval '1 day') >= 30 then raise exception 'وصلت حد الدفعات اليومي'; end if;
  if p_kind in ('taxi', 'delivery') then select coalesce(commission_pct, 0) into pct from public.ha_transport_settings where id = 1; end if;
  if p_kind = 'transfer' then select coalesce(transfer_pct, 0) into pct from public.ha_wallet_settings where id = 1; end if;
  fee := round(p_amount * coalesce(pct, 0) / 100);
  select coalesce(full_name, username, '') into nm from public.profiles where id = me;
  bal := public.ha_wallet_move(me, -p_amount, 'pay', p_kind, v_ref, p_to, p_note);
  perform public.ha_wallet_move(p_to, p_amount - fee, 'receive', p_kind, v_ref, me, p_note, fee);
  begin
    insert into public.notifications(user_id, title, message, link, kind)
    values (p_to, 'وصلتك فلوس 💳', coalesce(nullif(nm, ''), 'مستخدم') || ' دفعلك ' || to_char(p_amount - fee, 'FM999,999,999') || ' د.ع بالمحفظة', 'wallet.html', 'wallet');
  exception when others then null; end;
  return jsonb_build_object('ok', true, 'balance', bal, 'fee', fee);
end $$;


create or replace function public.ha_wallet_me() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'balance', coalesce((select balance from public.ha_wallets where user_id = auth.uid()), 0),
    'transfer_pct', coalesce((select transfer_pct from public.ha_wallet_settings where id = 1), 0),
    'tx', coalesce((select jsonb_agg(x order by x.id desc) from (
      select t.id, t.amount, t.fee, t.balance_after, t.kind, t.pay_kind, t.note, t.created_at,
             coalesce(p.full_name, p.username, '') as cp_name
        from public.ha_wallet_tx t left join public.profiles p on p.id = t.counterparty
       where t.user_id = auth.uid() order by t.id desc limit 60) x), '[]'::jsonb));
$$;


create or replace function public.ha_admin_wallet_set_fee(p_pct numeric) returns numeric
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not coalesce(public.is_super_admin(), false) then raise exception 'Not allowed'; end if;
  if p_pct is null or p_pct < 0 or p_pct > 10 then raise exception 'النسبة لازم بين 0 و 10'; end if;
  update public.ha_wallet_settings set transfer_pct = round(p_pct, 2), updated_at = now() where id = 1;
  return round(p_pct, 2);
end $$;
grant execute on function public.ha_admin_wallet_set_fee(numeric) to authenticated;

commit;
notify pgrst, 'reload schema';
