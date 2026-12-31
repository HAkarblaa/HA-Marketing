-- 2026-12-31: تفعيل الحسابات الجديدة بكود من الإدارة
-- بعد إنشاء الحساب: ينولد كود 6 أرقام ويوصل إشعار للأدمن الرئيسي.
-- الأدمن يدز الكود للشخص واتساب، والشخص يكتبه بصفحة verify.html حتى يتفعّل حسابه.
-- الحسابات القديمة ما عدها سطر بهذا الجدول = مفعّلة.
-- يعتمد على 2026-12-31-password-resets.sql (ha_admin_pending_counts فيه resets).
begin;

create table if not exists public.ha_signup_codes (
  user_id uuid primary key references auth.users(id) on delete cascade,
  phone text,
  code text not null,
  status text not null default 'pending' check (status in ('pending','verified','rejected')),
  attempts int not null default 0,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  verified_at timestamptz,
  handled_by uuid
);
alter table public.ha_signup_codes enable row level security;
-- ماكو policies: القراءة والكتابة بس عن طريق الدوال تحت.
create index if not exists ha_signup_codes_status_idx on public.ha_signup_codes(status, created_at desc);

create or replace function public.ha_signup_new_code() returns text
language sql volatile set search_path = public, pg_temp as $$
  select lpad((((('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))::bit(32)::bigint) % 1000000))::text, 6, '0')
$$;
revoke all on function public.ha_signup_new_code() from public, anon, authenticated;

-- ينادى من register.html بعد إنشاء الحساب مباشرة
create or replace function public.ha_signup_request() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid uuid := auth.uid(); v_phone text; v_name text; v_created timestamptz; r public.ha_signup_codes;
begin
  if v_uid is null then raise exception 'Not signed in'; end if;
  select * into r from public.ha_signup_codes where user_id = v_uid;
  if found then return jsonb_build_object('status', r.status); end if;
  select phone, full_name into v_phone, v_name from public.profiles where id = v_uid;
  select created_at into v_created from auth.users where id = v_uid;
  -- بس للحسابات الجديدة (آخر ساعة)، حتى الحسابات القديمة ما تنقفل
  if v_created is null or v_created < now() - interval '1 hour' then
    return jsonb_build_object('status', 'none');
  end if;
  insert into public.ha_signup_codes(user_id, phone, code) values (v_uid, v_phone, public.ha_signup_new_code())
  on conflict (user_id) do nothing;
  begin
    perform public.ha_try_notify(null, '🆕 حساب جديد ينتظر التفعيل',
      coalesce(nullif(v_name, ''), 'مستخدم جديد') || ' • 0' ||
      case when v_phone like '964%' then substr(v_phone, 4) when v_phone like '98%' then substr(v_phone, 3) else coalesce(v_phone, '') end,
      'general');
  exception when others then null; end;
  return jsonb_build_object('status', 'pending');
end $$;
grant execute on function public.ha_signup_request() to authenticated;

create or replace function public.ha_signup_status() returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select status from public.ha_signup_codes where user_id = auth.uid()), 'none')
$$;
grant execute on function public.ha_signup_status() to authenticated;

create or replace function public.ha_signup_verify(p_code text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare r public.ha_signup_codes;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  select * into r from public.ha_signup_codes where user_id = auth.uid() for update;
  if not found or r.status = 'verified' then return jsonb_build_object('ok', true); end if;
  if r.status = 'rejected' then return jsonb_build_object('ok', false, 'why', 'rejected'); end if;
  if r.attempts >= 5 then return jsonb_build_object('ok', false, 'why', 'locked'); end if;
  if regexp_replace(coalesce(p_code, ''), '\D', '', 'g') = r.code then
    update public.ha_signup_codes set status = 'verified', verified_at = now() where user_id = r.user_id;
    return jsonb_build_object('ok', true);
  end if;
  update public.ha_signup_codes set attempts = attempts + 1 where user_id = r.user_id;
  return jsonb_build_object('ok', false, 'why', case when r.attempts + 1 >= 5 then 'locked' else 'wrong' end, 'left', greatest(0, 4 - r.attempts));
end $$;
grant execute on function public.ha_signup_verify(text) to authenticated;

create or replace function public.ha_admin_signup_requests(p_status text default 'pending') returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare out jsonb;
begin
  if not coalesce(public.is_super_admin(), false) then raise exception 'Not allowed'; end if;
  select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb) into out from (
    select s.user_id, coalesce(p.phone, s.phone) as phone, s.code, s.status, s.attempts, s.created_at, s.sent_at, s.verified_at,
           p.full_name, p.username, p.avatar_url, p.governorate
      from public.ha_signup_codes s left join public.profiles p on p.id = s.user_id
     where s.status = coalesce(p_status, 'pending')
     order by s.created_at desc limit 200
  ) x;
  return out;
end $$;
grant execute on function public.ha_admin_signup_requests(text) to authenticated;

-- p_action: sent | new_code | approve | reject
create or replace function public.ha_admin_signup_action(p_user uuid, p_action text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_code text;
begin
  if not coalesce(public.is_super_admin(), false) then raise exception 'Not allowed'; end if;
  if p_action = 'sent' then
    update public.ha_signup_codes set sent_at = now(), handled_by = auth.uid() where user_id = p_user;
  elsif p_action = 'new_code' then
    v_code := public.ha_signup_new_code();
    update public.ha_signup_codes set code = v_code, attempts = 0, status = 'pending', sent_at = null, handled_by = auth.uid() where user_id = p_user;
  elsif p_action = 'approve' then
    update public.ha_signup_codes set status = 'verified', verified_at = now(), handled_by = auth.uid() where user_id = p_user;
  elsif p_action = 'reject' then
    update public.ha_signup_codes set status = 'rejected', handled_by = auth.uid() where user_id = p_user;
  else
    raise exception 'Invalid action';
  end if;
  if not found then raise exception 'Request not found'; end if;
  return jsonb_build_object('ok', true, 'code', v_code);
end $$;
grant execute on function public.ha_admin_signup_action(uuid, text) to authenticated;

create or replace function public.ha_admin_pending_counts() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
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
  return out;
end $$;
grant execute on function public.ha_admin_pending_counts() to authenticated;

notify pgrst, 'reload schema';
commit;
