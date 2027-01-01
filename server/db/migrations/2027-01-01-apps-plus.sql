-- «حسابات متجري» و«مولدتي»: الاشتراك المدفوع من الرصيد + الانضمام بالكود (مشتركين وموظفين) + موظفين المتجر.
-- لازم بعد: store-gen, gen-notify, gen-staff, unified-balance, finance.
begin;
set local lock_timeout = '15s';

-- ===================== 1) أسعار واشتراكات البرامج =====================
create table if not exists public.ha_app_prices (
  app text primary key check (app in ('store', 'gen')),
  label text not null,
  enabled boolean not null default true,      -- false = مجاني للكل
  price_1m bigint not null default 0,
  price_3m bigint not null default 0,
  price_12m bigint not null default 0,
  trial_days int not null default 7,
  gen_included int not null default 100,      -- مولدتي: عدد المشتركين ضمن السعر
  gen_extra bigint not null default 0,        -- مولدتي: لكل مشترك زيادة بالشهر
  updated_at timestamptz not null default now()
);
insert into public.ha_app_prices(app, label, price_1m, price_3m, price_12m, trial_days, gen_included, gen_extra) values
  ('store', 'حسابات متجري', 10000, 27000, 96000, 7, 0, 0),
  ('gen', 'مولدتي', 5000, 13500, 48000, 7, 100, 50)
on conflict (app) do nothing;
alter table public.ha_app_prices enable row level security;
revoke all on public.ha_app_prices from anon, authenticated;

create table if not exists public.ha_app_subs (
  user_id uuid not null,
  app text not null,
  expires_at timestamptz not null,
  trial_used boolean not null default false,
  reminded_for timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, app)
);
alter table public.ha_app_subs enable row level security;
revoke all on public.ha_app_subs from anon, authenticated;

create table if not exists public.ha_app_sub_log (
  id bigserial primary key,
  user_id uuid not null,
  app text not null,
  kind text not null,            -- trial | paid | admin | start
  months int,
  days int,
  amount bigint not null default 0,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.ha_app_sub_log enable row level security;
revoke all on public.ha_app_sub_log from anon, authenticated;

create or replace function public.ha_app_active(p_user uuid, p_app text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select not enabled from public.ha_app_prices where app = p_app), true)
      or exists (select 1 from public.ha_app_subs s where s.user_id = p_user and s.app = p_app and s.expires_at > now())
$$;
revoke all on function public.ha_app_active(uuid, text) from public, anon;
grant execute on function public.ha_app_active(uuid, text) to authenticated;

-- صاحب المولدة (مو الموظف)
create or replace function public.ha_gen_ws_owner(p_ws uuid) returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select user_id from public.ha_gen_profiles where workspace_id = p_ws and coalesce(role, 'owner') in ('owner', 'super_admin') order by created_at limit 1
$$;
revoke all on function public.ha_gen_ws_owner(uuid) from public, anon, authenticated;

create or replace function public.ha_app_price(p_app text, p_months int, p_user uuid) returns bigint
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare p public.ha_app_prices; base bigint; n int := 0; ws uuid;
begin
  select * into p from public.ha_app_prices where app = p_app;
  if not found then return null; end if;
  base := case p_months when 1 then p.price_1m when 3 then p.price_3m when 12 then p.price_12m else null end;
  if base is null then return null; end if;
  if p_app = 'gen' and p.gen_extra > 0 then
    select workspace_id into ws from public.ha_gen_profiles where user_id = p_user;
    if ws is not null then select count(*) into n from public.ha_gen_subscribers where workspace_id = ws and active is not false; end if;
    base := base + greatest(0, n - p.gen_included) * p.gen_extra * p_months;
  end if;
  return base;
end $$;
revoke all on function public.ha_app_price(text, int, uuid) from public, anon, authenticated;

-- حالة البرنامج للمستخدم الحالي (صاحب أو موظف)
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

create or replace function public.ha_app_extend(p_user uuid, p_app text, p_days int, p_kind text, p_months int, p_amount bigint) returns timestamptz
language plpgsql security definer set search_path = public, pg_temp as $$
declare e timestamptz;
begin
  insert into public.ha_app_subs(user_id, app, expires_at, trial_used)
  values (p_user, p_app, now() + make_interval(days => p_days), p_kind = 'trial')
  on conflict (user_id, app) do update
    set expires_at = greatest(public.ha_app_subs.expires_at, now()) + make_interval(days => p_days),
        trial_used = public.ha_app_subs.trial_used or p_kind = 'trial',
        reminded_for = null, updated_at = now()
  returning expires_at into e;
  insert into public.ha_app_sub_log(user_id, app, kind, months, days, amount, expires_at) values (p_user, p_app, p_kind, p_months, p_days, coalesce(p_amount, 0), e);
  return e;
end $$;
revoke all on function public.ha_app_extend(uuid, text, int, text, int, bigint) from public, anon, authenticated;

create or replace function public.ha_app_trial(p_app text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); p public.ha_app_prices; e timestamptz;
begin
  if me is null then raise exception 'سجّل دخول أولاً'; end if;
  select * into p from public.ha_app_prices where app = p_app;
  if not found or p.trial_days <= 0 then raise exception 'ماكو تجربة مجانية هسة'; end if;
  if p_app = 'store' and not public.ha_store_eligible() then raise exception 'حسابات متجري لأصحاب المتاجر المقبولين'; end if;
  if exists (select 1 from public.ha_app_subs where user_id = me and app = p_app and trial_used) then raise exception 'استخدمت التجربة قبل'; end if;
  if p_app = 'gen' and exists (select 1 from public.ha_gen_profiles where user_id = me and role = 'staff') then raise exception 'أنت موظف، صاحب المولدة هو الي يفعّل'; end if;
  e := public.ha_app_extend(me, p_app, p.trial_days, 'trial', null, 0);
  return jsonb_build_object('ok', true, 'expires_at', e);
end $$;
grant execute on function public.ha_app_trial(text) to authenticated;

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
            case when p_app = 'store' then 'store-pro/index.html' else 'my-generator.html' end, 'apps');
  exception when others then null; end;
  return jsonb_build_object('ok', true, 'expires_at', e, 'paid', amt, 'from_wallet', r->'wallet', 'from_earn', r->'earn');
end $$;
grant execute on function public.ha_app_buy(text, int) to authenticated;

-- تذكير قبل الانتهاء بـ3 أيام (daily.mjs)
create or replace function public.ha_app_remind() returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare s record; n int := 0; lbl text;
begin
  for s in select * from public.ha_app_subs where expires_at between now() and now() + interval '3 days' and reminded_for is distinct from expires_at loop
    select label into lbl from public.ha_app_prices where app = s.app and enabled;
    if lbl is null then continue; end if;
    begin
      insert into public.notifications(user_id, title, message, link, kind)
      values (s.user_id, '⏰ اشتراك ' || lbl || ' يخلص قريب', 'يخلص ' || to_char(s.expires_at at time zone 'Asia/Baghdad', 'YYYY-MM-DD') || '. جدّده من رصيدك حتى ما يوكف الشغل.',
              'app-activate.html?app=' || s.app, 'apps');
    exception when others then null; end;
    update public.ha_app_subs set reminded_for = s.expires_at where user_id = s.user_id and app = s.app;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.ha_app_remind() from public, anon, authenticated;

-- الأدمن الرئيسي: الأسعار والإحصائيات
create or replace function public.ha_admin_apps() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not coalesce(public.is_super_admin(), false) then raise exception 'Not allowed'; end if;
  return jsonb_build_object(
    'prices', (select jsonb_agg(to_jsonb(p) order by p.app) from public.ha_app_prices p),
    'active', (select jsonb_object_agg(app, c) from (select app, count(*) c from public.ha_app_subs where expires_at > now() group by app) x),
    'trial', (select jsonb_object_agg(app, c) from (select s.app, count(*) c from public.ha_app_subs s where s.expires_at > now()
               and not exists (select 1 from public.ha_app_sub_log l where l.user_id = s.user_id and l.app = s.app and l.kind = 'paid') group by s.app) x),
    'month_income', (select coalesce(sum(amount), 0) from public.ha_app_sub_log where kind = 'paid' and created_at >= date_trunc('month', now() at time zone 'Asia/Baghdad')),
    'recent', (select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb) from (
        select l.app, l.kind, l.months, l.days, l.amount, l.created_at, l.expires_at, coalesce(pr.full_name, pr.username) as name, pr.username
        from public.ha_app_sub_log l left join public.profiles pr on pr.id = l.user_id order by l.created_at desc limit 40) x));
end $$;
grant execute on function public.ha_admin_apps() to authenticated;

create or replace function public.ha_admin_app_price_set(p_app text, p_enabled boolean, p_1m bigint, p_3m bigint, p_12m bigint, p_trial int, p_included int default 100, p_extra bigint default 0) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not coalesce(public.is_super_admin(), false) then raise exception 'Not allowed'; end if;
  if least(coalesce(p_1m, 0), coalesce(p_3m, 0), coalesce(p_12m, 0), coalesce(p_extra, 0)) < 0 or greatest(p_1m, p_3m, p_12m) > 10000000 then raise exception 'السعر غلط'; end if;
  update public.ha_app_prices set enabled = coalesce(p_enabled, true), price_1m = coalesce(p_1m, 0), price_3m = coalesce(p_3m, 0), price_12m = coalesce(p_12m, 0),
    trial_days = greatest(0, least(90, coalesce(p_trial, 0))), gen_included = greatest(0, coalesce(p_included, 0)), gen_extra = greatest(0, coalesce(p_extra, 0)), updated_at = now()
  where app = p_app;
  return jsonb_build_object('ok', true);
end $$;
grant execute on function public.ha_admin_app_price_set(text, boolean, bigint, bigint, bigint, int, int, bigint) to authenticated;

create or replace function public.ha_admin_app_grant(p_user text, p_app text, p_days int) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid; nm text; e timestamptz;
begin
  if not coalesce(public.is_super_admin(), false) then raise exception 'Not allowed'; end if;
  if p_app not in ('store', 'gen') or coalesce(p_days, 0) < 1 or p_days > 3650 then raise exception 'القيم غلط'; end if;
  select id, coalesce(full_name, username) into u, nm from public.profiles
   where lower(username) = lower(ltrim(btrim(p_user), '@')) or public.ha_chat_norm_phone(phone) = public.ha_chat_norm_phone(p_user) limit 1;
  if u is null then raise exception 'ما لكينا الحساب'; end if;
  e := public.ha_app_extend(u, p_app, p_days, 'admin', null, 0);
  begin
    insert into public.notifications(user_id, title, message, link, kind)
    values (u, '🎁 تفعيل هدية', 'انضافلك ' || p_days || ' يوم على ' || (select label from public.ha_app_prices where app = p_app) || '.',
            case when p_app = 'store' then 'store-pro/index.html' else 'my-generator.html' end, 'apps');
  exception when others then null; end;
  return jsonb_build_object('ok', true, 'name', nm, 'expires_at', e);
end $$;
grant execute on function public.ha_admin_app_grant(text, text, int) to authenticated;

-- المستخدمين الحاليين: ياخذون أيام التجربة من اليوم (مرة وحدة)
insert into public.ha_app_subs(user_id, app, expires_at, trial_used)
select user_id, 'gen', now() + interval '7 days', true from public.ha_gen_profiles where coalesce(role, 'owner') in ('owner', 'super_admin')
on conflict do nothing;
insert into public.ha_app_subs(user_id, app, expires_at, trial_used)
select user_id, 'store', now() + interval '7 days', true from public.ha_store_workspaces
on conflict do nothing;
insert into public.ha_app_sub_log(user_id, app, kind, days, expires_at)
select user_id, app, 'start', 7, expires_at from public.ha_app_subs s
where not exists (select 1 from public.ha_app_sub_log l where l.user_id = s.user_id and l.app = s.app);

-- ===================== 3) موظفين المتجر =====================
create table if not exists public.ha_store_staff (
  user_id uuid primary key,
  owner_id uuid not null,
  login_id text,
  display_name text,
  active boolean not null default true,
  permissions jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default clock_timestamp(),
  created_at timestamptz not null default now()
);
create index if not exists ha_store_staff_owner on public.ha_store_staff(owner_id);
alter table public.ha_store_staff enable row level security;
revoke all on public.ha_store_staff from anon, authenticated;

create table if not exists public.ha_store_staff_audit (
  id uuid primary key,
  owner_id uuid not null,
  actor_id uuid not null,
  actor_name text,
  action text,
  result jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists ha_store_staff_audit_owner on public.ha_store_staff_audit(owner_id, created_at desc);
alter table public.ha_store_staff_audit enable row level security;
revoke all on public.ha_store_staff_audit from anon, authenticated;

create table if not exists public.ha_store_codes (
  owner_id uuid primary key,
  staff_code text not null unique
);
alter table public.ha_store_codes enable row level security;
revoke all on public.ha_store_codes from anon, authenticated;

-- يستدعيه store-staff (مفتاح الخدمة بس): يحفظ تعديل الموظف على بيانات صاحب المتجر
create or replace function public.ha_store_staff_commit(p_owner uuid, p_actor uuid, p_member_revision timestamptz, p_revision timestamptz, p_data jsonb, p_operation uuid, p_action text, p_result jsonb)
returns jsonb language plpgsql set search_path = '' as $$
declare m public.ha_store_staff; previous jsonb; rev timestamptz;
begin
  if not public.ha_app_active(p_owner, 'store') then raise exception 'subscription_inactive'; end if;
  select * into m from public.ha_store_staff where user_id = p_actor and owner_id = p_owner for share;
  if not found or not m.active or m.updated_at <> p_member_revision then raise exception 'staff_access_changed'; end if;
  select result into previous from public.ha_store_staff_audit where id = p_operation and actor_id = p_actor and owner_id = p_owner;
  if found then return jsonb_build_object('duplicate', true, 'result', previous); end if;
  select updated_at into rev from public.ha_store_workspaces where user_id = p_owner for update;
  if not found or rev is distinct from p_revision then raise exception 'workspace_conflict'; end if;
  rev := greatest(clock_timestamp(), rev + interval '1 microsecond');
  update public.ha_store_workspaces set data = p_data, updated_at = rev where user_id = p_owner;
  insert into public.ha_store_staff_audit(id, owner_id, actor_id, actor_name, action, result) values (p_operation, p_owner, p_actor, m.display_name, p_action, p_result);
  return jsonb_build_object('revision', rev, 'result', p_result);
end $$;
revoke all on function public.ha_store_staff_commit(uuid, uuid, timestamptz, timestamptz, jsonb, uuid, text, jsonb) from public, anon, authenticated;

create or replace function public.ha_store_perm_clean(p jsonb) returns jsonb
language sql immutable as $$
  select coalesce(jsonb_object_agg(k, true), '{}'::jsonb)
  from jsonb_each(coalesce(p, '{}'::jsonb)) e(k, v)
  where v = 'true'::jsonb and k = any (array['sales_create','sales_credit','sales_discount','sales_edit','sales_delete','sales_return','purchases_create','purchases_edit',
    'purchases_delete','purchases_return','customers_add','inventory_view','costs_view','reports_view','profit_view','debts_view','receipt_create','payment_create',
    'invoices_all','products_manage','stock_adjust','expenses_create','statements_view','shift_close'])
$$;

-- ===================== 2) المتجر: يشتغل بس إذا الاشتراك فعال =====================
create or replace view public.ha_store_subs as
  select auth.uid() as user_id, true as active,
         (select s.expires_at from public.ha_app_subs s where s.user_id = auth.uid() and s.app = 'store' and (select enabled from public.ha_app_prices where app = 'store')) as expires_at,
         'processor'::text as module_type
  where public.ha_store_eligible() and public.ha_app_active(auth.uid(), 'store')
    and not exists (select 1 from public.ha_store_staff st where st.user_id = auth.uid());

-- ===================== 4) أكواد الانضمام =====================
alter table public.ha_gen_workspaces add column if not exists join_code text;
alter table public.ha_gen_workspaces add column if not exists staff_code text;
alter table public.ha_gen_subscribers add column if not exists user_id uuid;
alter table public.ha_gen_subscribers add column if not exists invite_code text;
create unique index if not exists ha_gen_ws_join_code on public.ha_gen_workspaces(join_code) where join_code is not null;
create unique index if not exists ha_gen_ws_staff_code on public.ha_gen_workspaces(staff_code) where staff_code is not null;
create unique index if not exists ha_gen_sub_invite on public.ha_gen_subscribers(invite_code) where invite_code is not null;
create index if not exists ha_gen_sub_user on public.ha_gen_subscribers(user_id) where user_id is not null;

create or replace function public.ha_app_newcode(p_prefix text) returns text
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare a text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; c text; i int;
begin
  loop
    c := p_prefix;
    for i in 1..6 loop c := c || substr(a, 1 + floor(random() * length(a))::int, 1); end loop;
    exit when not exists (select 1 from public.ha_gen_workspaces where join_code = c or staff_code = c)
          and not exists (select 1 from public.ha_gen_subscribers where invite_code = c)
          and not exists (select 1 from public.ha_store_codes where staff_code = c);
  end loop;
  return c;
end $$;
revoke all on function public.ha_app_newcode(text) from public, anon, authenticated;

create table if not exists public.ha_app_requests (
  id bigserial primary key,
  app text not null check (app in ('store', 'gen')),
  kind text not null check (kind in ('staff', 'sub')),
  owner_id uuid,            -- المتجر: صاحب المتجر
  ws uuid,                  -- المولدة
  user_id uuid not null,
  info jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected')),
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
create unique index if not exists ha_app_requests_one on public.ha_app_requests(app, kind, coalesce(owner_id, ws), user_id) where status = 'pending';
alter table public.ha_app_requests enable row level security;
revoke all on public.ha_app_requests from anon, authenticated;

-- معلومات الكود (صفحة j.html، حتى بدون حساب)
create or replace function public.ha_app_code_info(p_code text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare c text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g')); w record; s record; own uuid; nm text;
begin
  if c ~ '^G[A-Z2-9]{6}$' then
    select * into w from public.ha_gen_workspaces where join_code = c and active is not false;
    if not found then return null; end if;
    return jsonb_build_object('type', 'gen_join', 'name', coalesce(nullif(btrim(w.generator_name), ''), 'المولدة'), 'owner', w.owner_name, 'area', w.address, 'amp_price', w.amp_price);
  elsif c ~ '^P[A-Z2-9]{6}$' then
    select sb.*, wk.generator_name, wk.owner_name, wk.amp_price, wk.address as ws_address into s
      from public.ha_gen_subscribers sb join public.ha_gen_workspaces wk on wk.id = sb.workspace_id where sb.invite_code = c and sb.active is not false;
    if not found then return null; end if;
    return jsonb_build_object('type', 'gen_sub', 'name', coalesce(nullif(btrim(s.generator_name), ''), 'المولدة'), 'owner', s.owner_name, 'area', s.ws_address,
      'sub_name', s.full_name, 'amps', s.amps, 'amp_price', s.amp_price, 'linked', s.user_id is not null, 'mine', s.user_id = auth.uid());
  elsif c ~ '^W[A-Z2-9]{6}$' then
    select * into w from public.ha_gen_workspaces where staff_code = c and active is not false;
    if not found then return null; end if;
    return jsonb_build_object('type', 'gen_staff', 'name', coalesce(nullif(btrim(w.generator_name), ''), 'المولدة'), 'owner', w.owner_name);
  elsif c ~ '^K[A-Z2-9]{6}$' then
    select owner_id into own from public.ha_store_codes where staff_code = c;
    if own is null then return null; end if;
    begin execute 'select name from public.shop_businesses where owner_user_id = $1 order by id limit 1' into nm using own; exception when others then nm := null; end;
    return jsonb_build_object('type', 'store_staff', 'name', coalesce(nm, (select coalesce(full_name, username) from public.profiles where id = own), 'المتجر'));
  end if;
  return null;
end $$;
grant execute on function public.ha_app_code_info(text) to anon, authenticated;

create or replace function public.ha_app_notify(p_users uuid[], p_title text, p_msg text, p_link text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid;
begin
  foreach u in array coalesce(p_users, '{}') loop
    begin insert into public.notifications(user_id, title, message, link, kind) values (u, p_title, p_msg, p_link, 'apps'); exception when others then null; end;
  end loop;
end $$;
revoke all on function public.ha_app_notify(uuid[], text, text, text) from public, anon, authenticated;

-- الانضمام بالكود
create or replace function public.ha_app_join(p_code text, p_info jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); c text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  w record; s record; own uuid; pr record; info jsonb; gname text; mgrs uuid[];
begin
  if me is null then return jsonb_build_object('why', 'login'); end if;
  select id, coalesce(full_name, username) as name, phone, username into pr from public.profiles where id = me;
  info := jsonb_build_object(
    'name', left(coalesce(nullif(btrim(p_info->>'name'), ''), pr.name, ''), 80),
    'phone', coalesce(pr.phone, ''), 'username', pr.username,
    'amps', least(100, greatest(0, coalesce(nullif(p_info->>'amps', '')::numeric, 0))),
    'area', left(coalesce(p_info->>'area', ''), 120), 'jawza', left(coalesce(p_info->>'jawza', ''), 40),
    'job', left(coalesce(p_info->>'job', ''), 60), 'note', left(coalesce(p_info->>'note', ''), 200));

  if c ~ '^P[A-Z2-9]{6}$' then
    select * into s from public.ha_gen_subscribers where invite_code = c and active is not false for update;
    if not found then return jsonb_build_object('error', 'الكود غلط'); end if;
    if s.user_id is not null and s.user_id <> me then return jsonb_build_object('error', 'هذا الكود مستخدم من حساب ثاني'); end if;
    select coalesce(nullif(btrim(generator_name), ''), 'المولدة') into gname from public.ha_gen_workspaces where id = s.workspace_id;
    if s.user_id = me then return jsonb_build_object('ok', true, 'already', true, 'kind', 'gen_sub', 'name', gname); end if;
    update public.ha_gen_subscribers set user_id = me where id = s.id;
    perform public.ha_app_notify(array[public.ha_gen_ws_owner(s.workspace_id)], '🔗 ' || coalesce(s.full_name, 'مشترك') || ' انضم بالتطبيق',
      'هسة توصله الفواتير والوصولات بالتطبيق.', 'my-generator.html');
    return jsonb_build_object('ok', true, 'kind', 'gen_sub', 'name', gname);

  elsif c ~ '^G[A-Z2-9]{6}$' then
    select * into w from public.ha_gen_workspaces where join_code = c and active is not false;
    if not found then return jsonb_build_object('error', 'الكود غلط'); end if;
    gname := coalesce(nullif(btrim(w.generator_name), ''), 'المولدة');
    if exists (select 1 from public.ha_gen_subscribers where workspace_id = w.id and user_id = me and active is not false) then
      return jsonb_build_object('ok', true, 'already', true, 'kind', 'gen_sub', 'name', gname);
    end if;
    if coalesce(info->>'name', '') = '' then return jsonb_build_object('error', 'اكتب اسمك'); end if;
    insert into public.ha_app_requests(app, kind, ws, user_id, info) values ('gen', 'sub', w.id, me, info)
    on conflict (app, kind, coalesce(owner_id, ws), user_id) where status = 'pending' do update set info = excluded.info, created_at = now();
    select array_agg(user_id) into mgrs from public.ha_gen_profiles
     where workspace_id = w.id and active is not false and (coalesce(role, 'owner') in ('owner', 'super_admin') or coalesce((perms->>'subs')::boolean, false));
    perform public.ha_app_notify(mgrs, '⚡ طلب اشتراك جديد', (info->>'name') || ' يريد ينضم لمولدتك (' || (info->>'amps') || ' أمبير).', 'my-generator.html?v=requests');
    return jsonb_build_object('ok', true, 'pending', true, 'kind', 'gen_sub', 'name', gname);

  elsif c ~ '^W[A-Z2-9]{6}$' then
    select * into w from public.ha_gen_workspaces where staff_code = c and active is not false;
    if not found then return jsonb_build_object('error', 'الكود غلط'); end if;
    gname := coalesce(nullif(btrim(w.generator_name), ''), 'المولدة');
    if exists (select 1 from public.ha_gen_profiles where user_id = me and workspace_id = w.id) then return jsonb_build_object('ok', true, 'already', true, 'kind', 'gen_staff', 'name', gname); end if;
    insert into public.ha_app_requests(app, kind, ws, user_id, info) values ('gen', 'staff', w.id, me, info)
    on conflict (app, kind, coalesce(owner_id, ws), user_id) where status = 'pending' do update set info = excluded.info, created_at = now();
    perform public.ha_app_notify(array[public.ha_gen_ws_owner(w.id)], '👷 طلب موظف', (info->>'name') || ' يريد يشتغل ويّاك بالمولدة.', 'my-generator.html?v=staff');
    return jsonb_build_object('ok', true, 'pending', true, 'kind', 'gen_staff', 'name', gname);

  elsif c ~ '^K[A-Z2-9]{6}$' then
    select owner_id into own from public.ha_store_codes where staff_code = c;
    if own is null then return jsonb_build_object('error', 'الكود غلط'); end if;
    if own = me then return jsonb_build_object('error', 'هذا كود متجرك'); end if;
    if exists (select 1 from public.ha_store_staff where user_id = me and owner_id = own) then return jsonb_build_object('ok', true, 'already', true, 'kind', 'store_staff'); end if;
    insert into public.ha_app_requests(app, kind, owner_id, user_id, info) values ('store', 'staff', own, me, info)
    on conflict (app, kind, coalesce(owner_id, ws), user_id) where status = 'pending' do update set info = excluded.info, created_at = now();
    perform public.ha_app_notify(array[own], '👷 طلب موظف', (info->>'name') || ' يريد يشتغل بمتجرك.', 'store-pro/index.html');
    return jsonb_build_object('ok', true, 'pending', true, 'kind', 'store_staff');
  end if;
  return jsonb_build_object('error', 'الكود غلط');
end $$;
grant execute on function public.ha_app_join(text, jsonb) to authenticated;

-- ===================== 5) المولدة: أكواد، طلبات، موظف بالكود =====================
create or replace function public.ha_gen_codes() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare ws uuid := public.ha_gen_my_workspace_id(); w record;
begin
  if ws is null then return jsonb_build_object('error', 'ما عندك مولدة'); end if;
  select * into w from public.ha_gen_workspaces where id = ws;
  if w.join_code is null then update public.ha_gen_workspaces set join_code = public.ha_app_newcode('G') where id = ws returning * into w; end if;
  if public.ha_gen_my_role() in ('owner', 'super_admin') and w.staff_code is null then
    update public.ha_gen_workspaces set staff_code = public.ha_app_newcode('W') where id = ws returning * into w;
  end if;
  return jsonb_build_object('join_code', w.join_code,
    'staff_code', case when public.ha_gen_my_role() in ('owner', 'super_admin') then w.staff_code end,
    'name', coalesce(nullif(btrim(w.generator_name), ''), 'المولدة'));
end $$;
grant execute on function public.ha_gen_codes() to authenticated;

create or replace function public.ha_gen_sub_invite(p_sub uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare ws uuid := public.ha_gen_my_workspace_id(); s record; gname text;
begin
  if ws is null or not public.ha_gen_can('subs') then return jsonb_build_object('error', 'ما عندك صلاحية'); end if;
  select * into s from public.ha_gen_subscribers where id = p_sub and workspace_id = ws;
  if not found then return jsonb_build_object('error', 'احفظ المشترك أول، وانتظر المزامنة'); end if;
  if s.invite_code is null then update public.ha_gen_subscribers set invite_code = public.ha_app_newcode('P') where id = s.id returning * into s; end if;
  select coalesce(nullif(btrim(generator_name), ''), 'المولدة') into gname from public.ha_gen_workspaces where id = ws;
  return jsonb_build_object('code', s.invite_code, 'name', s.full_name, 'phone', s.phone, 'linked', s.user_id is not null, 'generator', gname);
end $$;
grant execute on function public.ha_gen_sub_invite(uuid) to authenticated;

-- من منو مربوطين بحساب (للقائمة)
create or replace function public.ha_gen_links() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_object_agg(s.id::text, true), '{}'::jsonb) from public.ha_gen_subscribers s
  where s.workspace_id = public.ha_gen_my_workspace_id()
    and (s.user_id is not null or exists (select 1 from public.ha_gen_phone_users(s.phone)))
$$;
grant execute on function public.ha_gen_links() to authenticated;

create or replace function public.ha_gen_requests() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_ws uuid := public.ha_gen_my_workspace_id(); own boolean := public.ha_gen_my_role() in ('owner', 'super_admin');
begin
  if v_ws is null then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'kind', r.kind, 'info', r.info, 'created_at', r.created_at) order by r.created_at)
    from public.ha_app_requests r
    where r.app = 'gen' and r.ws = v_ws and r.status = 'pending'
      and ((r.kind = 'sub' and public.ha_gen_can('subs')) or (r.kind = 'staff' and own))), '[]'::jsonb);
end $$;
grant execute on function public.ha_gen_requests() to authenticated;

-- يضيف/ينقل شخص كموظف بالمولدة (داخلي)
create or replace function public.ha_gen_staff_put(p_ws uuid, p_user uuid, p_perms jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare cur record; nm text; un text; gname text; clean jsonb;
begin
  select coalesce(full_name, username), username into nm, un from public.profiles where id = p_user;
  if nm is null then return jsonb_build_object('error', 'الحساب مو موجود'); end if;
  select * into cur from public.ha_gen_profiles where user_id = p_user;
  if cur.user_id is not null and cur.workspace_id <> p_ws then
    if coalesce(cur.role, 'owner') <> 'owner'
       or exists (select 1 from public.ha_gen_subscribers where workspace_id = cur.workspace_id)
       or exists (select 1 from public.ha_gen_payments where workspace_id = cur.workspace_id) then
      return jsonb_build_object('error', 'هذا الشخص عنده مولدة ثانية بيها بيانات أو موظف عند غيرك');
    end if;
    delete from public.ha_gen_profiles where user_id = p_user;
    delete from public.ha_gen_workspaces w where w.id = cur.workspace_id and not exists (select 1 from public.ha_gen_profiles x where x.workspace_id = w.id);
  elsif cur.user_id is not null and coalesce(cur.role, 'owner') in ('owner', 'super_admin') then
    return jsonb_build_object('error', 'هذا صاحب المولدة');
  end if;
  clean := jsonb_build_object('collect', coalesce((p_perms->>'collect')::boolean, true), 'subs', coalesce((p_perms->>'subs')::boolean, false),
    'expenses', coalesce((p_perms->>'expenses')::boolean, false), 'reports', coalesce((p_perms->>'reports')::boolean, false));
  insert into public.ha_gen_profiles(user_id, workspace_id, username, display_name, role, active, perms)
  values (p_user, p_ws, coalesce(un, 'staff'), nm, 'staff', true, clean)
  on conflict (user_id) do update set workspace_id = excluded.workspace_id, role = 'staff', active = true, perms = excluded.perms, display_name = excluded.display_name;
  select coalesce(nullif(btrim(generator_name), ''), 'المولدة') into gname from public.ha_gen_workspaces where id = p_ws;
  perform public.ha_app_notify(array[p_user], '👷 صرت موظف بـ' || gname, 'افتح «⚡ مولدتي» من القائمة وتشتغل على نفس المولدة.', 'my-generator.html');
  return jsonb_build_object('ok', true, 'name', nm);
end $$;
revoke all on function public.ha_gen_staff_put(uuid, uuid, jsonb) from public, anon, authenticated;

create or replace function public.ha_gen_request_decide(p_id bigint, p_ok boolean, p_amps numeric default null, p_perms jsonb default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_ws uuid := public.ha_gen_my_workspace_id(); r record; gname text; res jsonb;
begin
  select * into r from public.ha_app_requests where id = p_id and app = 'gen' and ws = v_ws and status = 'pending' for update;
  if not found then return jsonb_build_object('error', 'الطلب مو موجود'); end if;
  if r.kind = 'sub' and not public.ha_gen_can('subs') then return jsonb_build_object('error', 'ما عندك صلاحية'); end if;
  if r.kind = 'staff' and public.ha_gen_my_role() not in ('owner', 'super_admin') then return jsonb_build_object('error', 'بس صاحب المولدة'); end if;
  select coalesce(nullif(btrim(generator_name), ''), 'المولدة') into gname from public.ha_gen_workspaces where id = v_ws;
  if not coalesce(p_ok, false) then
    update public.ha_app_requests set status = 'rejected', decided_at = now() where id = p_id;
    perform public.ha_app_notify(array[r.user_id], 'طلبك ما انقبل', 'صاحب ' || gname || ' ما وافق على طلبك.', 'index.html');
    return jsonb_build_object('ok', true);
  end if;
  if r.kind = 'sub' then
    insert into public.ha_gen_subscribers(workspace_id, full_name, amps, phone, address, area, jawza_number, user_id, active)
    values (v_ws, r.info->>'name', coalesce(p_amps, nullif(r.info->>'amps', '')::numeric, 0), r.info->>'phone', r.info->>'area', r.info->>'area',
            nullif(r.info->>'jawza', ''), r.user_id, true);
    perform public.ha_app_notify(array[r.user_id], '✅ انقبلت بـ' || gname, 'صرت مشترك. توصلك فاتورتك كل شهر ووصل بكل دفعة.', 'my-gen-bill.html');
    res := jsonb_build_object('ok', true);
  else
    res := public.ha_gen_staff_put(v_ws, r.user_id, coalesce(p_perms, '{"collect":true}'::jsonb));
    if res ? 'error' then return res; end if;
  end if;
  update public.ha_app_requests set status = 'accepted', decided_at = now() where id = p_id;
  return res;
end $$;
grant execute on function public.ha_gen_request_decide(bigint, boolean, numeric, jsonb) to authenticated;

-- الكتابة بالمولدة تحتاج اشتراك صاحبها فعّال (القراءة تبقى)
create or replace function public.ha_gen_can(p text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select (case when coalesce(pf.role, 'owner') in ('owner', 'super_admin') then true
                               else coalesce((pf.perms->>p)::boolean, false) end)
                          and public.ha_app_active(public.ha_gen_ws_owner(pf.workspace_id), 'gen')
                   from public.ha_gen_profiles pf where pf.user_id = auth.uid() and pf.active is not false limit 1), false)
$$;

-- الإشعارات توصل للمشترك المربوط بالكود حتى لو رقمه مختلف
create or replace function public.ha_gen_sub_users(p_sub uuid) returns setof uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select u from (
    select public.ha_gen_phone_users(s.phone) u from public.ha_gen_subscribers s where s.id = p_sub
    union
    select s.user_id from public.ha_gen_subscribers s where s.id = p_sub and s.user_id is not null) x
  where u is not null
$$;
revoke all on function public.ha_gen_sub_users(uuid) from public, anon, authenticated;

do $$
declare f text; src text; nsrc text;
begin
  foreach f in array array['ha_gen_notify_ws(uuid,text)', 'ha_gen_notify_preview(text)', 'ha_gen_pay_notify_trg()', 'ha_gen_links()'] loop
    begin src := pg_get_functiondef(('public.' || f)::regprocedure); exception when others then continue; end;
    nsrc := replace(src, 'public.ha_gen_phone_users(s.phone)', 'public.ha_gen_sub_users(s.id)');
    if f = 'ha_gen_pay_notify_trg()' then
      nsrc := replace(nsrc, 'if s.id is null or coalesce(btrim(s.phone), '''') = '''' then return new; end if;', 'if s.id is null then return new; end if;');
    end if;
    if nsrc <> src then execute nsrc; end if;
  end loop;
  src := pg_get_functiondef('public.ha_gen_my_bills()'::regprocedure);
  nsrc := replace(src, 'if ph is null or length(ph) < 11 then return ''[]''::jsonb; end if;', 'ph := coalesce(ph, ''-'');');
  nsrc := replace(nsrc, 'and public.ha_chat_norm_phone(s.phone) = ph;', 'and (public.ha_chat_norm_phone(s.phone) = ph or s.user_id = me);');
  if nsrc <> src then execute nsrc; end if;
end $$;

-- ===================== 6) موظفين المتجر: إدارة صاحب المتجر =====================
create or replace function public.ha_store_team() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); code text;
begin
  if me is null or not public.ha_store_eligible() or exists (select 1 from public.ha_store_staff where user_id = me) then
    return jsonb_build_object('error', 'بس صاحب المتجر');
  end if;
  select staff_code into code from public.ha_store_codes where owner_id = me;
  if code is null then
    insert into public.ha_store_codes(owner_id, staff_code) values (me, public.ha_app_newcode('K')) on conflict (owner_id) do nothing;
    select staff_code into code from public.ha_store_codes where owner_id = me;
  end if;
  return jsonb_build_object('code', code,
    'staff', coalesce((select jsonb_agg(jsonb_build_object('user_id', s.user_id, 'name', coalesce(s.display_name, p.full_name), 'username', p.username,
               'active', s.active, 'permissions', s.permissions, 'created_at', s.created_at) order by s.created_at)
             from public.ha_store_staff s left join public.profiles p on p.id = s.user_id where s.owner_id = me), '[]'::jsonb),
    'requests', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'info', r.info, 'created_at', r.created_at) order by r.created_at)
             from public.ha_app_requests r where r.app = 'store' and r.kind = 'staff' and r.owner_id = me and r.status = 'pending'), '[]'::jsonb),
    'log', coalesce((select jsonb_agg(x order by x.created_at desc) from (select actor_name, action, created_at from public.ha_store_staff_audit where owner_id = me order by created_at desc limit 30) x), '[]'::jsonb));
end $$;
grant execute on function public.ha_store_team() to authenticated;

create or replace function public.ha_store_staff_put(p_owner uuid, p_user uuid, p_perms jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare nm text; un text; cur record; sname text;
begin
  if p_user = p_owner then return jsonb_build_object('error', 'هذا حسابك'); end if;
  select coalesce(full_name, username), username into nm, un from public.profiles where id = p_user;
  if nm is null then return jsonb_build_object('error', 'الحساب مو موجود'); end if;
  select * into cur from public.ha_store_staff where user_id = p_user;
  if cur.user_id is not null and cur.owner_id <> p_owner then return jsonb_build_object('error', 'هذا الشخص موظف بمتجر ثاني'); end if;
  if exists (select 1 from public.ha_store_workspaces where user_id = p_user) then return jsonb_build_object('error', 'هذا الشخص عنده حسابات متجر خاصة بيه'); end if;
  insert into public.ha_store_staff(user_id, owner_id, login_id, display_name, active, permissions, updated_at)
  values (p_user, p_owner, un, nm, true, public.ha_store_perm_clean(p_perms), clock_timestamp())
  on conflict (user_id) do update set active = true, permissions = excluded.permissions, display_name = excluded.display_name, updated_at = clock_timestamp();
  begin execute 'select name from public.shop_businesses where owner_user_id = $1 order by id limit 1' into sname using p_owner; exception when others then sname := null; end;
  perform public.ha_app_notify(array[p_user], '👷 صرت موظف بـ' || coalesce(sname, 'المتجر'), 'افتح «🏪 حسابات متجري» من القائمة وتشتغل بصلاحياتك.', 'store-pro/index.html');
  return jsonb_build_object('ok', true, 'name', nm);
end $$;
revoke all on function public.ha_store_staff_put(uuid, uuid, jsonb) from public, anon, authenticated;

create or replace function public.ha_store_staff_add(p_username text, p_perms jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); u uuid;
begin
  if me is null or not public.ha_store_eligible() then return jsonb_build_object('error', 'بس صاحب المتجر'); end if;
  select id into u from public.profiles where lower(username) = lower(ltrim(btrim(coalesce(p_username, '')), '@')) limit 1;
  if u is null then return jsonb_build_object('error', 'ما لكينا حساب بهذا اليوزر'); end if;
  return public.ha_store_staff_put(me, u, p_perms);
end $$;
grant execute on function public.ha_store_staff_add(text, jsonb) to authenticated;

create or replace function public.ha_store_request_decide(p_id bigint, p_ok boolean, p_perms jsonb default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); r record; res jsonb;
begin
  select * into r from public.ha_app_requests where id = p_id and app = 'store' and owner_id = me and status = 'pending' for update;
  if not found then return jsonb_build_object('error', 'الطلب مو موجود'); end if;
  if not coalesce(p_ok, false) then
    update public.ha_app_requests set status = 'rejected', decided_at = now() where id = p_id;
    perform public.ha_app_notify(array[r.user_id], 'طلبك ما انقبل', 'صاحب المتجر ما وافق على طلبك.', 'index.html');
    return jsonb_build_object('ok', true);
  end if;
  res := public.ha_store_staff_put(me, r.user_id, p_perms);
  if res ? 'error' then return res; end if;
  update public.ha_app_requests set status = 'accepted', decided_at = now() where id = p_id;
  return res;
end $$;
grant execute on function public.ha_store_request_decide(bigint, boolean, jsonb) to authenticated;

create or replace function public.ha_store_staff_set(p_user uuid, p_perms jsonb, p_active boolean) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update public.ha_store_staff set permissions = public.ha_store_perm_clean(p_perms), active = coalesce(p_active, true), updated_at = clock_timestamp()
  where user_id = p_user and owner_id = auth.uid();
  if not found then return jsonb_build_object('error', 'الموظف مو موجود'); end if;
  return jsonb_build_object('ok', true);
end $$;
grant execute on function public.ha_store_staff_set(uuid, jsonb, boolean) to authenticated;

create or replace function public.ha_store_staff_remove(p_user uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  delete from public.ha_store_staff where user_id = p_user and owner_id = auth.uid();
  if not found then return jsonb_build_object('error', 'الموظف مو موجود'); end if;
  return jsonb_build_object('ok', true);
end $$;
grant execute on function public.ha_store_staff_remove(uuid) to authenticated;

commit;
notify pgrst, 'reload schema';
