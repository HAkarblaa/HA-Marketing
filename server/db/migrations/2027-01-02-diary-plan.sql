-- «📔 دفتري»: تفعيل مدفوع من الرصيد مثل «حسابات متجري» و«مولدتي».
-- لازم بعد: 2027-01-01-apps-plus.sql و 2027-01-02-diary.sql.
-- القاعدة: الكتابة بدفتري تحتاج اشتراك فعّال. المجموعة (العائلة/الأصدقاء) تشتغل لكل أعضائها إذا صاحبها مفعّل.
-- القراءة تبقى دائماً، وزر الطوارئ SOS والدردشة ما ينقفلن.
begin;
set local lock_timeout = '15s';

alter table public.ha_app_prices drop constraint if exists ha_app_prices_app_check;
alter table public.ha_app_prices add constraint ha_app_prices_app_check check (app in ('store', 'gen', 'diary'));
insert into public.ha_app_prices(app, label, price_1m, price_3m, price_12m, trial_days, gen_included, gen_extra)
values ('diary', 'دفتري', 2000, 5000, 18000, 14, 0, 0)
on conflict (app) do nothing;

create or replace function public.ha_app_state(p_app text) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); p public.ha_app_prices; s public.ha_app_subs; role text := 'owner'; owner_ uuid; eligible boolean := true;
  ws uuid; n int := 0; bal bigint := 0; rdy bigint := 0; gp record; st record;
begin
  if me is null then return jsonb_build_object('error', 'login'); end if;
  select * into p from public.ha_app_prices where app = p_app;
  if not found then return jsonb_build_object('error', 'app'); end if;
  owner_ := me;
  if p_app = 'gen' then
    select * into gp from public.ha_gen_profiles where user_id = me;
    if gp.user_id is not null and gp.role = 'staff' then
      role := 'staff'; owner_ := public.ha_gen_ws_owner(gp.workspace_id);
      if gp.active is false then role := 'staff_off'; end if;
    end if;
    ws := gp.workspace_id;
    if ws is not null then select count(*) into n from public.ha_gen_subscribers where workspace_id = ws and active is not false; end if;
  elsif p_app = 'diary' then
    null;
  else
    select * into st from public.ha_store_staff where user_id = me;
    if st.user_id is not null then
      role := case when st.active then 'staff' else 'staff_off' end; owner_ := st.owner_id;
    else
      eligible := public.ha_store_eligible();
    end if;
  end if;
  select * into s from public.ha_app_subs where user_id = owner_ and app = p_app;
  begin perform public.ha_wallet_unlock_due(me); exception when others then null; end;
  select coalesce(balance, 0) into bal from public.ha_wallets where user_id = me;
  begin rdy := public.ha_pts_to_iqd(coalesce((public.ha_pts_state(me)->>'ready')::bigint, 0)); exception when others then rdy := 0; end;
  return jsonb_build_object(
    'app', p_app, 'label', p.label, 'role', role, 'eligible', eligible,
    'free', not p.enabled, 'active', public.ha_app_active(owner_, p_app),
    'expires_at', s.expires_at, 'trial_days', p.trial_days,
    'trial_available', p.enabled and p.trial_days > 0 and role = 'owner' and coalesce(s.trial_used, false) = false,
    'prices', jsonb_build_object('1', public.ha_app_price(p_app, 1, owner_), '3', public.ha_app_price(p_app, 3, owner_), '12', public.ha_app_price(p_app, 12, owner_)),
    'subs', n, 'included', p.gen_included, 'extra', p.gen_extra,
    'available', coalesce(bal, 0) + coalesce(rdy, 0));
end $$;
grant execute on function public.ha_app_state(text) to authenticated;

create or replace function public.ha_app_buy(p_app text, p_months int) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); p public.ha_app_prices; amt bigint; r jsonb; e timestamptz; ref text;
begin
  if me is null then raise exception 'سجّل دخول أولاً'; end if;
  select * into p from public.ha_app_prices where app = p_app;
  if not found then raise exception 'برنامج غلط'; end if;
  if not p.enabled then return jsonb_build_object('ok', true, 'free', true); end if;
  if p_months not in (1, 3, 12) then raise exception 'المدة غلط'; end if;
  if p_app = 'store' and not public.ha_store_eligible() then raise exception 'حسابات متجري لأصحاب المتاجر المقبولين'; end if;
  if p_app = 'gen' and exists (select 1 from public.ha_gen_profiles where user_id = me and role = 'staff') then raise exception 'أنت موظف، صاحب المولدة هو الي يفعّل'; end if;
  amt := public.ha_app_price(p_app, p_months, me);
  if amt is null or amt < 0 then raise exception 'السعر مو محدد'; end if;
  ref := 'app:' || p_app || ':' || me || ':' || extract(epoch from clock_timestamp())::bigint;
  if amt > 0 then
    r := public.ha_pay_core(me, amt, 'app', ref, null, 'اشتراك ' || p.label || ' · ' || p_months || ' شهر', false);
    begin
      insert into public.ha_fin_entries(kind, category, title, amount, created_by)
      values ('income', 'apps', left('اشتراك ' || p.label || ' · ' || p_months || ' شهر', 120), amt, me);
    exception when others then null; end;
  end if;
  e := public.ha_app_extend(me, p_app, 30 * p_months + case when p_months = 12 then 5 else 0 end, 'paid', p_months, amt);
  begin
    insert into public.notifications(user_id, title, message, link, kind)
    values (me, '✅ تفعّل ' || p.label, 'اشتراكك فعّال لغاية ' || to_char(e at time zone 'Asia/Baghdad', 'YYYY-MM-DD') || '. انخصم ' || to_char(amt, 'FM999,999,999') || ' د.ع من رصيدك.',
            case p_app when 'store' then 'store-pro/index.html' when 'diary' then 'diary.html' else 'my-generator.html' end, 'apps');
  exception when others then null; end;
  return jsonb_build_object('ok', true, 'expires_at', e, 'paid', amt, 'from_wallet', r->'wallet', 'from_earn', r->'earn');
end $$;
grant execute on function public.ha_app_buy(text, int) to authenticated;

create or replace function public.ha_admin_app_grant(p_user text, p_app text, p_days int) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid; nm text; e timestamptz;
begin
  if not coalesce(public.is_super_admin(), false) then raise exception 'Not allowed'; end if;
  if p_app not in ('store', 'gen', 'diary') or coalesce(p_days, 0) < 1 or p_days > 3650 then raise exception 'القيم غلط'; end if;
  select id, coalesce(full_name, username) into u, nm from public.profiles
   where lower(username) = lower(ltrim(btrim(p_user), '@')) or public.ha_chat_norm_phone(phone) = public.ha_chat_norm_phone(p_user) limit 1;
  if u is null then raise exception 'ما لكينا الحساب'; end if;
  e := public.ha_app_extend(u, p_app, p_days, 'admin', null, 0);
  begin
    insert into public.notifications(user_id, title, message, link, kind)
    values (u, '🎁 تفعيل هدية', 'انضافلك ' || p_days || ' يوم على ' || (select label from public.ha_app_prices where app = p_app) || '.',
            case p_app when 'store' then 'store-pro/index.html' when 'diary' then 'diary.html' else 'my-generator.html' end, 'apps');
  exception when others then null; end;
  return jsonb_build_object('ok', true, 'name', nm, 'expires_at', e);
end $$;
grant execute on function public.ha_admin_app_grant(text, text, int) to authenticated;

-- حارس الكتابة على ha_diary (يغطي الجدول مباشرة وكل دوال المجموعات الي تكتب بيه)
create or replace function public.ha_diary_plan_chk() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid();
begin
  if me is null then return new; end if;                       -- التذكيرات والسيرفر
  if public.ha_app_active(me, 'diary') then return new; end if;
  if coalesce(array_length(new.circles, 1), 0) > 0 and exists (
       select 1 from public.ha_circles c where c.id = any(new.circles) and public.ha_app_active(c.owner, 'diary')) then
    return new;
  end if;
  raise exception 'دفتري مو مفعّل 🔒 فعّله من رصيدك حتى تضيف وتعدّل' using errcode = 'P0001', hint = 'app-activate.html?app=diary';
end $$;
revoke all on function public.ha_diary_plan_chk() from public, anon, authenticated;
drop trigger if exists ha_diary_plan on public.ha_diary;
create trigger ha_diary_plan before insert or update on public.ha_diary for each row execute function public.ha_diary_plan_chk();

-- الي بدوا يستخدمون دفتري قبل التفعيل: ياخذون أيام التجربة من اليوم (مرة وحدة)
insert into public.ha_app_subs(user_id, app, expires_at, trial_used)
select u, 'diary', now() + make_interval(days => (select greatest(trial_days, 1) from public.ha_app_prices where app = 'diary')), true
from (select distinct owner as u from public.ha_diary union select owner from public.ha_circles) x
where u is not null
on conflict do nothing;

commit;
