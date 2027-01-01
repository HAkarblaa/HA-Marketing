-- حد التحويل بين الحسابات (2027-01-01، طلب صاحب التطبيق): 100,000 دينار بالأسبوع لكل شخص (يتغيّر من admin-points.html).
-- والسحب بدون حد أسبوعي (weekly_max = 0) لأن الحد صار للتحويل بس.
begin;
set local lock_timeout = '15s';
alter table public.ha_points_settings add column if not exists transfer_weekly_max bigint not null default 100000 check (transfer_weekly_max >= 0);
update public.ha_points_settings set weekly_max = 0 where id = 1;

do $$
declare src text; old_ text := 'if k = ''transfer'' and coalesce(current_setting(''ha.wcode'', true), '''') <> ''ok'' then raise exception ''التحويل يحتاج معرّف وكود المستلم''; end if;';
begin
  src := pg_get_functiondef('public.ha_wallet_pay(uuid,bigint,text,text,text)'::regprocedure);
  if position('transfer_weekly_max' in src) > 0 or position(old_ in src) = 0 then return; end if;
  execute replace(src, old_, old_ || '
  if k = ''transfer'' and (select transfer_weekly_max from public.ha_points_settings where id = 1) > 0
     and (select coalesce(-sum(amount), 0) from public.ha_wallet_tx where user_id = me and kind = ''pay'' and pay_kind = ''transfer'' and created_at > now() - interval ''7 days'') + p_amount
         > (select transfer_weekly_max from public.ha_points_settings where id = 1) then
    raise exception ''حد التحويل بالأسبوع % دينار'', to_char((select transfer_weekly_max from public.ha_points_settings where id = 1), ''FM999,999,999'');
  end if;');
end $$;

create or replace function public.ha_admin_transfer_max(p_max bigint) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not coalesce(public.is_super_admin(), false) then raise exception 'Not allowed'; end if;
  update public.ha_points_settings set transfer_weekly_max = greatest(0, coalesce(p_max, transfer_weekly_max)), updated_at = now() where id = 1;
  return true;
end $$;
grant execute on function public.ha_admin_transfer_max(bigint) to authenticated;
commit;
notify pgrst, 'reload schema';
