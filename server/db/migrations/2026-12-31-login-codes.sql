-- 2026-12-31: الدخول من جهاز جديد يحتاج كود من الإدارة
-- كل جهاز (متصفح/تطبيق) عنده رقم خاص (ha_device_id بالجهاز). من يسجّل دخول من صفحة الدخول بجهاز مو موثوق:
-- ينولد كود 6 أرقام، يوصل إشعار للأدمن، والأدمن يدزه للشخص (صفحة admin-signups.html تبويب «دخول جديد»).
-- نفس الجهاز بعدين ما يحتاج كود. الأدمن ما يحتاج كود. الجلسات المفتوحة قبل هذا التحديث تتوثق أوتوماتيك.
begin;

create table if not exists public.ha_trusted_devices (
  user_id uuid not null references auth.users(id) on delete cascade,
  device_id text not null,
  label text,
  created_at timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  primary key (user_id, device_id)
);
alter table public.ha_trusted_devices enable row level security;

create table if not exists public.ha_login_codes (
  id bigserial primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  device_id text not null,
  label text,
  code text not null,
  status text not null default 'pending' check (status in ('pending','verified','rejected')),
  attempts int not null default 0,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  verified_at timestamptz,
  handled_by uuid,
  unique (user_id, device_id)
);
alter table public.ha_login_codes enable row level security;
create index if not exists ha_login_codes_status_idx on public.ha_login_codes(status, created_at desc);

create or replace function public.ha_is_any_admin(p_user uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.app_admins a where a.user_id = p_user and a.is_active)
      or exists (select 1 from public.profiles p where p.id = p_user and p.account_type = 'admin');
$$;
revoke all on function public.ha_is_any_admin(uuid) from public, anon, authenticated;

-- ينادى من صفحة الدخول بعد ما يدخل الشخص. يرجّع trusted أو pending أو rejected
create or replace function public.ha_device_check(p_device text, p_label text default null) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid uuid := auth.uid(); r public.ha_login_codes; v_phone text; v_name text;
begin
  if v_uid is null then raise exception 'Not signed in'; end if;
  p_device := left(btrim(coalesce(p_device, '')), 80);
  if p_device = '' then raise exception 'device'; end if;
  if exists (select 1 from public.ha_trusted_devices where user_id = v_uid and device_id = p_device) then
    update public.ha_trusted_devices set last_seen = now() where user_id = v_uid and device_id = p_device;
    return 'trusted';
  end if;
  -- الأدمن، أو حساب جديد بعده ينتظر كود التسجيل (نفس الكود يكفي)
  if public.ha_is_any_admin(v_uid)
     or exists (select 1 from public.ha_signup_codes s where s.user_id = v_uid and (s.status = 'pending' or s.verified_at > now() - interval '1 day')) then
    insert into public.ha_trusted_devices(user_id, device_id, label) values (v_uid, p_device, left(p_label, 120)) on conflict do nothing;
    return 'trusted';
  end if;
  select * into r from public.ha_login_codes where user_id = v_uid and device_id = p_device;
  if found then
    if r.status = 'verified' then
      insert into public.ha_trusted_devices(user_id, device_id, label) values (v_uid, p_device, r.label) on conflict do nothing;
      return 'trusted';
    end if;
    return r.status;
  end if;
  insert into public.ha_login_codes(user_id, device_id, label, code) values (v_uid, p_device, left(p_label, 120), public.ha_signup_new_code());
  select phone, full_name into v_phone, v_name from public.profiles where id = v_uid;
  begin
    perform public.ha_try_notify(null, '🔐 دخول من جهاز جديد ينتظر كود',
      coalesce(nullif(v_name, ''), 'مستخدم') || ' • 0' ||
      case when v_phone like '964%' then substr(v_phone, 4) when v_phone like '98%' then substr(v_phone, 3) else coalesce(v_phone, '') end,
      'general');
  exception when others then null; end;
  return 'pending';
end $$;
grant execute on function public.ha_device_check(text, text) to authenticated;

-- الجلسات المفتوحة من قبل (مو من صفحة الدخول): يتوثق جهازها، إلا اذا عليه طلب كود
create or replace function public.ha_device_trust(p_device text, p_label text default null) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Not signed in'; end if;
  p_device := left(btrim(coalesce(p_device, '')), 80);
  if p_device = '' then return 'none'; end if;
  if exists (select 1 from public.ha_login_codes where user_id = v_uid and device_id = p_device and status <> 'verified') then
    return 'pending';
  end if;
  insert into public.ha_trusted_devices(user_id, device_id, label) values (v_uid, p_device, left(p_label, 120))
  on conflict (user_id, device_id) do update set last_seen = now();
  return 'trusted';
end $$;
grant execute on function public.ha_device_trust(text, text) to authenticated;

create or replace function public.ha_device_verify(p_device text, p_code text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare r public.ha_login_codes;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  select * into r from public.ha_login_codes where user_id = auth.uid() and device_id = p_device for update;
  if not found or r.status = 'verified' then return jsonb_build_object('ok', true); end if;
  if r.status = 'rejected' then return jsonb_build_object('ok', false, 'why', 'rejected'); end if;
  if r.attempts >= 5 then return jsonb_build_object('ok', false, 'why', 'locked'); end if;
  if regexp_replace(coalesce(p_code, ''), '\D', '', 'g') = r.code then
    update public.ha_login_codes set status = 'verified', verified_at = now() where id = r.id;
    insert into public.ha_trusted_devices(user_id, device_id, label) values (r.user_id, r.device_id, r.label) on conflict do nothing;
    return jsonb_build_object('ok', true);
  end if;
  update public.ha_login_codes set attempts = attempts + 1 where id = r.id;
  return jsonb_build_object('ok', false, 'why', case when r.attempts + 1 >= 5 then 'locked' else 'wrong' end, 'left', greatest(0, 4 - r.attempts));
end $$;
grant execute on function public.ha_device_verify(text, text) to authenticated;

create or replace function public.ha_admin_login_requests(p_status text default 'pending') returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare out jsonb;
begin
  if not coalesce(public.is_super_admin(), false) then raise exception 'Not allowed'; end if;
  select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb) into out from (
    select l.id, l.user_id, p.phone, l.code, l.status, l.attempts, l.created_at, l.sent_at, l.verified_at, l.label,
           p.full_name, p.username, p.avatar_url, p.governorate
      from public.ha_login_codes l left join public.profiles p on p.id = l.user_id
     where l.status = coalesce(p_status, 'pending')
     order by l.created_at desc limit 200) x;
  return out;
end $$;
grant execute on function public.ha_admin_login_requests(text) to authenticated;

-- p_action: sent | new_code | approve | reject
create or replace function public.ha_admin_login_action(p_id bigint, p_action text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare r public.ha_login_codes;
begin
  if not coalesce(public.is_super_admin(), false) then raise exception 'Not allowed'; end if;
  select * into r from public.ha_login_codes where id = p_id for update;
  if not found then raise exception 'Request not found'; end if;
  if p_action = 'sent' then update public.ha_login_codes set sent_at = now(), handled_by = auth.uid() where id = p_id;
  elsif p_action = 'new_code' then update public.ha_login_codes set code = public.ha_signup_new_code(), attempts = 0, status = 'pending', sent_at = null, handled_by = auth.uid() where id = p_id;
  elsif p_action = 'approve' then
    update public.ha_login_codes set status = 'verified', verified_at = now(), handled_by = auth.uid() where id = p_id;
    insert into public.ha_trusted_devices(user_id, device_id, label) values (r.user_id, r.device_id, r.label) on conflict do nothing;
  elsif p_action = 'reject' then update public.ha_login_codes set status = 'rejected', handled_by = auth.uid() where id = p_id;
  else raise exception 'Invalid action'; end if;
  return jsonb_build_object('ok', true);
end $$;
grant execute on function public.ha_admin_login_action(bigint, text) to authenticated;

-- عدّاد لوحة الإدارة: نضيف logins
do $$ declare src text;
begin
  select pg_get_functiondef('public.ha_admin_pending_counts()'::regprocedure) into src;
  if position('ha_login_codes' in src) = 0 then
    src := replace(src, '  return out;
end',
      '  begin select count(*) into n from public.ha_login_codes where status = ''pending''; out := out || jsonb_build_object(''logins'', n); exception when others then null; end;
  return out;
end');
    execute src;
  end if;
end $$;

notify pgrst, 'reload schema';
commit;
