-- 2026-12-31: رمز ثاني (PIN) لكل الأدمنية فوك كلمة المرور، و 3 محاولات بس لكل الأكواد.
-- الأدمن يختار رمزه أول مرة يفتح صفحة إدارة؛ بعدها يطلبه بكل جهاز كل 12 ساعة.
-- 3 غلطات بالرمز = قفل 30 دقيقة وإشعار للأدمن الرئيسي. الأدمن الرئيسي يكدر يصفّر رمز أي أدمن ثاني.
-- إذا الأدمن الرئيسي نسى رمزه: بالسيرفر  delete from public.ha_admin_pins where user_id = '<id>';
begin;
set local lock_timeout = '15s';

create table if not exists public.ha_admin_pins (
  user_id uuid primary key,
  pin_hash text not null,
  fails int not null default 0,
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);
create table if not exists public.ha_admin_pin_sessions (
  user_id uuid not null,
  device_id text not null,
  until timestamptz not null,
  primary key (user_id, device_id)
);
alter table public.ha_admin_pins enable row level security;
alter table public.ha_admin_pin_sessions enable row level security;
revoke all on public.ha_admin_pins, public.ha_admin_pin_sessions from anon, authenticated;

create or replace function public.ha_admin_pin_is_admin() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.app_admins a where a.user_id = auth.uid() and a.is_active);
$$;

-- الحالة: na (مو أدمن) | setup (ما عنده رمز) | need (يحتاج يكتبه) | ok | locked
create or replace function public.ha_admin_pin_state(p_device text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare r public.ha_admin_pins;
begin
  if auth.uid() is null or not public.ha_admin_pin_is_admin() then return jsonb_build_object('state', 'na'); end if;
  select * into r from public.ha_admin_pins where user_id = auth.uid();
  if not found then return jsonb_build_object('state', 'setup'); end if;
  if r.locked_until > now() then return jsonb_build_object('state', 'locked', 'until', r.locked_until); end if;
  if exists (select 1 from public.ha_admin_pin_sessions s where s.user_id = auth.uid() and s.device_id = left(coalesce(p_device, ''), 80) and s.until > now()) then
    return jsonb_build_object('state', 'ok');
  end if;
  return jsonb_build_object('state', 'need');
end $$;
grant execute on function public.ha_admin_pin_state(text) to authenticated;

-- يسجّل غلطة: بعد 3 يقفل 30 دقيقة ويبلّغ الأدمن الرئيسي
create or replace function public.ha_admin_pin_fail(p_uid uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare n int; v_name text;
begin
  update public.ha_admin_pins set fails = fails + 1 where user_id = p_uid returning fails into n;
  if n >= 3 then
    update public.ha_admin_pins set fails = 0, locked_until = now() + interval '30 minutes' where user_id = p_uid;
    select coalesce(full_name, username, phone, '') into v_name from public.profiles where id = p_uid;
    begin
      insert into public.notifications(user_id, title, message, link, kind)
      select a.user_id, 'تنبيه أمان 🔐', 'انكتب رمز الأدمن غلط 3 مرات بحساب ' || coalesce(nullif(v_name, ''), 'أدمن') || '، وانقفل 30 دقيقة', 'admin-users.html', 'security'
        from public.app_admins a where a.is_active and a.is_super_admin;
    exception when others then null; end;
    return jsonb_build_object('ok', false, 'why', 'locked');
  end if;
  return jsonb_build_object('ok', false, 'why', 'wrong', 'left', 3 - n);
end $$;
revoke all on function public.ha_admin_pin_fail(uuid) from public, anon, authenticated;

create or replace function public.ha_admin_pin_verify(p_pin text, p_device text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare r public.ha_admin_pins;
begin
  if auth.uid() is null or not public.ha_admin_pin_is_admin() then raise exception 'Not allowed'; end if;
  select * into r from public.ha_admin_pins where user_id = auth.uid() for update;
  if not found then return jsonb_build_object('ok', false, 'why', 'setup'); end if;
  if r.locked_until > now() then return jsonb_build_object('ok', false, 'why', 'locked', 'until', r.locked_until); end if;
  if r.pin_hash = extensions.crypt(coalesce(p_pin, ''), r.pin_hash) then
    update public.ha_admin_pins set fails = 0, locked_until = null where user_id = r.user_id;
    insert into public.ha_admin_pin_sessions(user_id, device_id, until) values (r.user_id, left(coalesce(p_device, ''), 80), now() + interval '12 hours')
      on conflict (user_id, device_id) do update set until = excluded.until;
    return jsonb_build_object('ok', true);
  end if;
  return public.ha_admin_pin_fail(r.user_id);
end $$;
grant execute on function public.ha_admin_pin_verify(text, text) to authenticated;

-- أول مرة: بدون القديم. التغيير: لازم القديم صح
create or replace function public.ha_admin_pin_set(p_pin text, p_old text default null, p_device text default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare r public.ha_admin_pins;
begin
  if auth.uid() is null or not public.ha_admin_pin_is_admin() then raise exception 'Not allowed'; end if;
  if coalesce(p_pin, '') !~ '^[0-9]{4,8}$' then raise exception 'الرمز لازم من 4 إلى 8 أرقام'; end if;
  if p_pin ~ '^(.)\1+$' or p_pin in ('1234', '12345', '123456', '1234567', '12345678', '4321', '0123') then raise exception 'الرمز سهل كلش، اختار رمز ثاني'; end if;
  select * into r from public.ha_admin_pins where user_id = auth.uid() for update;
  if found then
    if r.locked_until > now() then return jsonb_build_object('ok', false, 'why', 'locked', 'until', r.locked_until); end if;
    if r.pin_hash <> extensions.crypt(coalesce(p_old, ''), r.pin_hash) then return public.ha_admin_pin_fail(r.user_id); end if;
    update public.ha_admin_pins set pin_hash = extensions.crypt(p_pin, extensions.gen_salt('bf', 10)), fails = 0, locked_until = null, updated_at = now() where user_id = r.user_id;
    delete from public.ha_admin_pin_sessions where user_id = r.user_id;
  else
    insert into public.ha_admin_pins(user_id, pin_hash) values (auth.uid(), extensions.crypt(p_pin, extensions.gen_salt('bf', 10)));
  end if;
  if coalesce(p_device, '') <> '' then
    insert into public.ha_admin_pin_sessions(user_id, device_id, until) values (auth.uid(), left(p_device, 80), now() + interval '12 hours')
      on conflict (user_id, device_id) do update set until = excluded.until;
  end if;
  return jsonb_build_object('ok', true);
end $$;
grant execute on function public.ha_admin_pin_set(text, text, text) to authenticated;

-- الأدمن الرئيسي يصفّر رمز أدمن ثاني (يختار رمز جديد بأول دخول)
create or replace function public.ha_admin_pin_reset(p_user uuid) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not coalesce(public.is_super_admin(), false) then raise exception 'Not allowed'; end if;
  if p_user = auth.uid() then raise exception 'ما تكدر تصفّر رمزك من هنا'; end if;
  delete from public.ha_admin_pins where user_id = p_user;
  delete from public.ha_admin_pin_sessions where user_id = p_user;
  return true;
end $$;
grant execute on function public.ha_admin_pin_reset(uuid) to authenticated;

-- 3 محاولات بس لكود الجهاز الجديد وكود تفعيل الحساب (كانت 5)
do $do$
declare f text; src text;
begin
  foreach f in array array['public.ha_device_verify(text,text)', 'public.ha_signup_verify(text)'] loop
    begin
      select pg_get_functiondef(f::regprocedure) into src;
    exception when others then continue; end;
    src := replace(src, 'attempts >= 5', 'attempts >= 3');
    src := replace(src, 'attempts + 1 >= 5', 'attempts + 1 >= 3');
    src := replace(src, 'greatest(0, 4 - r.attempts)', 'greatest(0, 2 - r.attempts)');
    execute src;
  end loop;
end $do$;

commit;
notify pgrst, 'reload schema';
