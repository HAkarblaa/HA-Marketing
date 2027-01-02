-- طلب «مولدتي» و«حسابات متجري»: كل واحد يقدّم طلب، الأدمن الرئيسي يوافق، بعدين يبدي التجربة بضغطة أو يشترك.
-- دفتري بدون طلب (تجربة بضغطة). الي عندهم اشتراك أو تجربة من قبل يكملون عادي.
-- لازم بعد: 2027-01-01-apps-plus.sql و 2027-01-02-diary-plan.sql.
begin;
set local lock_timeout = '15s';

create table if not exists public.ha_app_applications (
  id bigserial primary key,
  user_id uuid not null,
  app text not null check (app in ('store', 'gen')),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  info jsonb not null default '{}'::jsonb,
  reason text,
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid,
  unique (user_id, app)
);
alter table public.ha_app_applications enable row level security;
revoke all on public.ha_app_applications from anon, authenticated;

-- مقبول؟ (طلب مقبول، أو عنده اشتراك/تجربة من قبل، أو الأدمن الرئيسي نفسه). دفتري ما يحتاج.
create or replace function public.ha_app_approved(p_user uuid, p_app text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select p_app not in ('store', 'gen')
      or exists (select 1 from public.ha_app_applications a where a.user_id = p_user and a.app = p_app and a.status = 'approved')
      or exists (select 1 from public.ha_app_subs s where s.user_id = p_user and s.app = p_app)
      or (p_user = auth.uid() and coalesce(public.is_super_admin(), false))
$$;
revoke all on function public.ha_app_approved(uuid, text) from public, anon;
grant execute on function public.ha_app_approved(uuid, text) to authenticated;

-- «مجاني» من الأسعار صار يحتاج موافقة هم
create or replace function public.ha_app_active(p_user uuid, p_app text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select (coalesce((select not enabled from public.ha_app_prices where app = p_app), true) and public.ha_app_approved(p_user, p_app))
      or exists (select 1 from public.ha_app_subs s where s.user_id = p_user and s.app = p_app and s.expires_at > now())
$$;
revoke all on function public.ha_app_active(uuid, text) from public, anon;
grant execute on function public.ha_app_active(uuid, text) to authenticated;

-- حسابات متجري: لمن انقبل طلبه (بدل «أي صاحب متجر مقبول»)
create or replace function public.ha_store_eligible() returns boolean
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then return false; end if;
  return public.ha_app_approved(auth.uid(), 'store');
end $$;
grant execute on function public.ha_store_eligible() to authenticated;

CREATE OR REPLACE FUNCTION public.ha_app_state(p_app text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare me uuid := auth.uid(); apv boolean; ap record; p public.ha_app_prices; s public.ha_app_subs; role text := 'owner'; owner_ uuid; eligible boolean := true;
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
  apv := public.ha_app_approved(owner_, p_app);
  select a.id, a.status, a.info, a.reason, a.created_at, a.decided_at into ap from public.ha_app_applications a where a.user_id = me and a.app = p_app;
  begin perform public.ha_wallet_unlock_due(me); exception when others then null; end;
  select coalesce(balance, 0) into bal from public.ha_wallets where user_id = me;
  begin rdy := public.ha_pts_to_iqd(coalesce((public.ha_pts_state(me)->>'ready')::bigint, 0)); exception when others then rdy := 0; end;
  return jsonb_build_object(
    'app', p_app, 'label', p.label, 'role', role, 'eligible', eligible,
    'free', not p.enabled and apv, 'approved', apv, 'needs_request', p_app in ('store', 'gen'),
    'application', case when ap.id is null then null else jsonb_build_object('id', ap.id, 'status', ap.status, 'info', ap.info, 'reason', ap.reason, 'created_at', ap.created_at, 'decided_at', ap.decided_at) end, 'active', public.ha_app_active(owner_, p_app),
    'expires_at', s.expires_at, 'trial_days', p.trial_days,
    'trial_available', p.enabled and apv and p.trial_days > 0 and role = 'owner' and coalesce(s.trial_used, false) = false,
    'prices', jsonb_build_object('1', public.ha_app_price(p_app, 1, owner_), '3', public.ha_app_price(p_app, 3, owner_), '12', public.ha_app_price(p_app, 12, owner_)),
    'subs', n, 'included', p.gen_included, 'extra', p.gen_extra,
    'available', coalesce(bal, 0) + coalesce(rdy, 0));
end $function$;
grant execute on function public.ha_app_state(text) to authenticated;

CREATE OR REPLACE FUNCTION public.ha_app_trial(p_app text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare me uuid := auth.uid(); p public.ha_app_prices; e timestamptz;
begin
  if me is null then raise exception 'سجّل دخول أولاً'; end if;
  select * into p from public.ha_app_prices where app = p_app;
  if not found or p.trial_days <= 0 then raise exception 'ماكو تجربة مجانية هسة'; end if;
  if not public.ha_app_approved(me, p_app) then raise exception 'لازم تقدّم طلب وتنتظر موافقة الإدارة أول'; end if;
  if exists (select 1 from public.ha_app_subs where user_id = me and app = p_app and trial_used) then raise exception 'استخدمت التجربة قبل'; end if;
  if p_app = 'gen' and exists (select 1 from public.ha_gen_profiles where user_id = me and role = 'staff') then raise exception 'أنت موظف، صاحب المولدة هو الي يفعّل'; end if;
  e := public.ha_app_extend(me, p_app, p.trial_days, 'trial', null, 0);
  return jsonb_build_object('ok', true, 'expires_at', e);
end $function$;
grant execute on function public.ha_app_trial(text) to authenticated;

CREATE OR REPLACE FUNCTION public.ha_app_buy(p_app text, p_months integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare me uuid := auth.uid(); p public.ha_app_prices; amt bigint; r jsonb; e timestamptz; ref text;
begin
  if me is null then raise exception 'سجّل دخول أولاً'; end if;
  select * into p from public.ha_app_prices where app = p_app;
  if not found then raise exception 'برنامج غلط'; end if;
  if not p.enabled then return jsonb_build_object('ok', true, 'free', true); end if;
  if p_months not in (1, 3, 12) then raise exception 'المدة غلط'; end if;
  if not public.ha_app_approved(me, p_app) then raise exception 'لازم تقدّم طلب وتنتظر موافقة الإدارة أول'; end if;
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
end $function$;
grant execute on function public.ha_app_buy(text, int) to authenticated;

CREATE OR REPLACE FUNCTION public.ha_admin_pending_counts()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare out jsonb := '{}'::jsonb; n bigint;
begin
  if auth.uid() is null or not (coalesce(public.is_super_admin(), false)
     or exists (select 1 from public.app_admins a where a.user_id = auth.uid() and a.is_active)) then
    return out;
  end if;
  begin select count(*) into n from public.ha_code_requests where status = 'pending'; out := out || jsonb_build_object('codes', n); exception when others then null; end;
  begin select count(*) into n from public.ha_rentals where status = 'pending'; out := out || jsonb_build_object('rentals', n); exception when others then null; end;
  begin select count(*) into n from public.password_reset_requests where status in ('pending','verified'); out := out || jsonb_build_object('resets', n); exception when others then null; end;
  begin select count(*) into n from public.ha_signup_codes where status = 'pending'; out := out || jsonb_build_object('signups', n); exception when others then null; end;
  begin execute 'select count(*) from public.ha_reports where status = ''open''' into n; out := out || jsonb_build_object('reports', n); exception when others then null; end;
  begin execute 'select count(*) from public.user_suggestions where status = ''new''' into n; out := out || jsonb_build_object('suggestions', n); exception when others then null; end;
  begin execute 'select count(*) from public.transport_profiles where status = ''pending''' into n; out := out || jsonb_build_object('transport', n); exception when others then null; end;
  begin execute 'select count(*) from public.marketplace_applications where status = ''pending''' into n; out := out || jsonb_build_object('marketplace', n); exception when others then null; end;
  begin execute 'select count(*) from public.shop_businesses where status = ''pending''' into n; out := out || jsonb_build_object('shop', n); exception when others then null; end;
  begin execute 'select count(*) from public.profiles where account_type = ''employee'' and coalesce(employee_status,''pending'') = ''pending''' into n; out := out || jsonb_build_object('employees', n); exception when others then null; end;
  begin execute 'select count(*) from public.ha_chat_conversations c where c.kind = ''support'' and c.last_message_at > now() - interval ''3 days''' into n; out := out || jsonb_build_object('support', n); exception when others then null; end;
  begin select count(*) into n from public.ha_login_codes where status = 'pending'; out := out || jsonb_build_object('logins', n); exception when others then null; end;
  begin select count(distinct user_id) into n from public.ha_work_docs where status = 'pending'; out := out || jsonb_build_object('docs', n); exception when others then null; end;
  begin select count(*) into n from public.ha_ref_payouts where status = 'pending'; out := out || jsonb_build_object('payouts', n); exception when others then null; end;
  begin select count(*) into n from public.ha_app_applications where status = 'pending'; out := out || jsonb_build_object('apps', n); exception when others then null; end;
  return out;
end $function$;

-- المستخدم: يقدّم/يعدّل طلبه
create or replace function public.ha_app_apply(p_app text, p_info jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); cur public.ha_app_applications; nm text; lbl text; i jsonb;
begin
  if me is null then raise exception 'سجّل دخول أولاً'; end if;
  if p_app not in ('store', 'gen') then raise exception 'برنامج غلط'; end if;
  if public.ha_app_approved(me, p_app) then return jsonb_build_object('ok', true, 'approved', true); end if;
  i := jsonb_build_object(
    'name', left(btrim(coalesce(p_info->>'name', '')), 80), 'owner', left(btrim(coalesce(p_info->>'owner', '')), 80),
    'phone', left(btrim(coalesce(p_info->>'phone', '')), 20), 'place', left(btrim(coalesce(p_info->>'place', '')), 120),
    'size', left(btrim(coalesce(p_info->>'size', '')), 40), 'type', left(btrim(coalesce(p_info->>'type', '')), 60),
    'note', left(btrim(coalesce(p_info->>'note', '')), 300), 'terms', coalesce((p_info->>'terms')::boolean, false));
  if length(i->>'name') < 2 or length(i->>'phone') < 7 or length(i->>'place') < 2 then raise exception 'اكتب الاسم والرقم والمنطقة'; end if;
  if not (i->>'terms')::boolean then raise exception 'لازم توافق على الشروط'; end if;
  select * into cur from public.ha_app_applications where user_id = me and app = p_app;
  if cur.id is not null and cur.status = 'pending' and cur.created_at > now() - interval '1 minute' and cur.info = i then
    return jsonb_build_object('ok', true, 'status', 'pending');
  end if;
  insert into public.ha_app_applications(user_id, app, status, info, reason, created_at, decided_at, decided_by)
  values (me, p_app, 'pending', i, null, now(), null, null)
  on conflict (user_id, app) do update set status = 'pending', info = excluded.info, reason = null, created_at = now(), decided_at = null, decided_by = null;
  lbl := case p_app when 'store' then 'حسابات متجر' else 'مولدة' end;
  select coalesce(full_name, username) into nm from public.profiles where id = me;
  begin
    insert into public.notifications(user_id, title, message, link, kind)
    select a.user_id, '🗂️ طلب ' || lbl || ' جديد', coalesce(nm, '') || ' · ' || (i->>'name') || ' · ' || (i->>'place'), 'admin-app-requests.html', 'apps'
    from public.app_admins a where a.is_active and a.is_super_admin;
  exception when others then null; end;
  return jsonb_build_object('ok', true, 'status', 'pending');
end $$;
grant execute on function public.ha_app_apply(text, jsonb) to authenticated;

-- الأدمن الرئيسي: القائمة والقرار
create or replace function public.ha_admin_app_applications(p_status text default 'pending') returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not coalesce(public.is_super_admin(), false) then raise exception 'Not allowed'; end if;
  return coalesce((select jsonb_agg(x order by x.created_at desc) from (
    select a.id, a.app, a.status, a.info, a.reason, a.created_at, a.decided_at, a.user_id,
           coalesce(pr.full_name, pr.username) as name, pr.username, pr.phone
    from public.ha_app_applications a left join public.profiles pr on pr.id = a.user_id
    where a.status = coalesce(nullif(p_status, ''), 'pending') order by a.created_at desc limit 200) x), '[]'::jsonb);
end $$;
grant execute on function public.ha_admin_app_applications(text) to authenticated;

create or replace function public.ha_admin_app_application_decide(p_id bigint, p_ok boolean, p_reason text default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare a public.ha_app_applications; lbl text; td int;
begin
  if not coalesce(public.is_super_admin(), false) then raise exception 'Not allowed'; end if;
  select * into a from public.ha_app_applications where id = p_id for update;
  if a.id is null then raise exception 'الطلب مو موجود'; end if;
  update public.ha_app_applications set status = case when p_ok then 'approved' else 'rejected' end,
    reason = case when p_ok then null else left(btrim(coalesce(p_reason, '')), 300) end, decided_at = now(), decided_by = auth.uid()
  where id = p_id;
  select label, trial_days into lbl, td from public.ha_app_prices where app = a.app;
  begin
    insert into public.notifications(user_id, title, message, link, kind)
    values (a.user_id,
      case when p_ok then '✅ انقبل طلبك: ' || lbl else '✖ ما انقبل طلب ' || lbl end,
      case when p_ok then 'افتح البرنامج واضغط «🎁 ابدأ التجربة المجانية»' || case when td > 0 then ' (' || td || ' أيام)' else '' end || '.'
           else coalesce(nullif(btrim(p_reason), ''), 'تكدر تعدّل طلبك وترسله مرة ثانية.') end,
      'app-activate.html?app=' || a.app, 'apps');
  exception when others then null; end;
  return jsonb_build_object('ok', true);
end $$;
grant execute on function public.ha_admin_app_application_decide(bigint, boolean, text) to authenticated;

notify pgrst, 'reload schema';
commit;
