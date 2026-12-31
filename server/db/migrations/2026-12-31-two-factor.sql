-- 2026-12-31: المصادقة الثنائية بتطبيق (Google Authenticator / Microsoft Authenticator…)
-- الشخص يفعّلها من security.html: يمسح QR ويكتب الكود. بعدها كل تسجيل دخول يطلب كلمة السر + كود التطبيق.
-- للأدمنية إجبارية لصفحات الإدارة. وأكو 8 أكواد احتياط تنطبع مرة وحدة لو ضاع الموبايل.
begin;

create table if not exists public.ha_user_2fa (
  user_id uuid primary key references auth.users(id) on delete cascade,
  secret text not null,
  enabled boolean not null default false,
  last_step bigint not null default 0,
  backup_codes text[] not null default '{}',   -- مخزنة كـ sha256
  created_at timestamptz not null default now(),
  enabled_at timestamptz
);
alter table public.ha_user_2fa enable row level security;

create or replace function public.ha_b32_encode(p bytea) returns text
language plpgsql immutable as $$
declare a text := 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; bits text := ''; out text := ''; i int;
begin
  for i in 0..length(p) - 1 loop bits := bits || get_byte(p, i)::bit(8)::text; end loop;
  while length(bits) % 5 <> 0 loop bits := bits || '0'; end loop;
  for i in 0..length(bits) / 5 - 1 loop out := out || substr(a, (substr(bits, i * 5 + 1, 5)::bit(5))::int + 1, 1); end loop;
  return out;
end $$;

create or replace function public.ha_b32_decode(p text) returns bytea
language plpgsql immutable as $$
declare a text := 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; bits text := ''; out bytea := ''::bytea; c text; i int; v int;
begin
  p := upper(regexp_replace(coalesce(p, ''), '[^A-Za-z2-7]', '', 'g'));
  for i in 1..length(p) loop c := substr(p, i, 1); v := strpos(a, c) - 1; bits := bits || v::bit(5)::text; end loop;
  for i in 0..length(bits) / 8 - 1 loop out := out || set_byte('\x00'::bytea, 0, (substr(bits, i * 8 + 1, 8)::bit(8))::int); end loop;
  return out;
end $$;

create or replace function public.ha_totp(p_secret text, p_step bigint) returns text
language plpgsql immutable set search_path = public, extensions, pg_temp as $$
declare h bytea; o int; b bigint;
begin
  h := extensions.hmac(int8send(p_step), public.ha_b32_decode(p_secret), 'sha1');
  o := get_byte(h, 19) & 15;
  b := ((get_byte(h, o) & 127)::bigint << 24) | (get_byte(h, o + 1)::bigint << 16) | (get_byte(h, o + 2)::bigint << 8) | get_byte(h, o + 3)::bigint;
  return lpad((b % 1000000)::text, 6, '0');
end $$;
revoke all on function public.ha_totp(text, bigint) from public, anon, authenticated;

-- يفحص الكود (ودقيقة قبل/بعد). يرجّع true ويمنع إعادة استعمال نفس الكود
create or replace function public.ha_2fa_check(p_user uuid, p_code text) returns boolean
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare r public.ha_user_2fa; st bigint := floor(extract(epoch from now()) / 30)::bigint; d int; c text := regexp_replace(coalesce(p_code, ''), '\D', '', 'g'); h text;
begin
  select * into r from public.ha_user_2fa where user_id = p_user for update;
  if not found then return false; end if;
  if length(c) = 6 then
    for d in -1..1 loop
      if st + d > r.last_step and public.ha_totp(r.secret, st + d) = c then
        update public.ha_user_2fa set last_step = st + d where user_id = p_user;
        return true;
      end if;
    end loop;
  end if;
  -- كود احتياط (8 أرقام)
  if length(c) = 8 then
    h := encode(extensions.digest(c, 'sha256'), 'hex');
    if h = any(r.backup_codes) then
      update public.ha_user_2fa set backup_codes = array_remove(backup_codes, h) where user_id = p_user;
      return true;
    end if;
  end if;
  return false;
end $$;
revoke all on function public.ha_2fa_check(uuid, text) from public, anon, authenticated;

create or replace function public.ha_2fa_status() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'enabled', coalesce((select enabled from public.ha_user_2fa where user_id = auth.uid()), false),
    'backup_left', coalesce((select cardinality(backup_codes) from public.ha_user_2fa where user_id = auth.uid() and enabled), 0),
    'required', public.ha_is_any_admin(auth.uid()));
$$;
grant execute on function public.ha_2fa_status() to authenticated;

-- بداية التفعيل: سر جديد (ما يتفعّل لحد ما يكتب كود صح)
create or replace function public.ha_2fa_setup() returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_uid uuid := auth.uid(); s text; nm text;
begin
  if v_uid is null then raise exception 'Not signed in'; end if;
  if exists (select 1 from public.ha_user_2fa where user_id = v_uid and enabled) then raise exception 'المصادقة الثنائية مفعّلة من قبل'; end if;
  s := public.ha_b32_encode(extensions.gen_random_bytes(20));
  insert into public.ha_user_2fa(user_id, secret) values (v_uid, s)
  on conflict (user_id) do update set secret = excluded.secret, enabled = false, last_step = 0, backup_codes = '{}';
  select coalesce(nullif(username, ''), nullif(phone, ''), 'user') into nm from public.profiles where id = v_uid;
  return jsonb_build_object('secret', s, 'uri', 'otpauth://totp/HA%20Marketing:' || replace(coalesce(nm, 'user'), ' ', '%20') || '?secret=' || s || '&issuer=HA%20Marketing&digits=6&period=30');
end $$;
grant execute on function public.ha_2fa_setup() to authenticated;

create or replace function public.ha_2fa_enable(p_code text, p_device text default null) returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_uid uuid := auth.uid(); codes text[] := '{}'; hashes text[] := '{}'; c text; i int;
begin
  if v_uid is null then raise exception 'Not signed in'; end if;
  if not public.ha_2fa_check(v_uid, p_code) then return jsonb_build_object('ok', false); end if;
  for i in 1..8 loop
    c := lpad(((('x' || substr(encode(extensions.gen_random_bytes(4), 'hex'), 1, 8))::bit(32)::bigint) % 100000000)::text, 8, '0');
    codes := codes || c; hashes := hashes || encode(extensions.digest(c, 'sha256'), 'hex');
  end loop;
  update public.ha_user_2fa set enabled = true, enabled_at = now(), backup_codes = hashes where user_id = v_uid;
  if coalesce(p_device, '') <> '' then
    insert into public.ha_2fa_passes(user_id, device_id) values (v_uid, left(p_device, 80)) on conflict (user_id, device_id) do update set passed_at = now();
  end if;
  return jsonb_build_object('ok', true, 'backup', codes);
end $$;
grant execute on function public.ha_2fa_enable(text, text) to authenticated;

-- بعد تسجيل الدخول: الكود يوثّق هذا الجهاز لهاي الجلسة
create table if not exists public.ha_2fa_passes (
  user_id uuid not null references auth.users(id) on delete cascade,
  device_id text not null,
  passed_at timestamptz not null default now(),
  primary key (user_id, device_id)
);
alter table public.ha_2fa_passes enable row level security;

create or replace function public.ha_2fa_verify(p_code text, p_device text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid uuid := auth.uid(); n int;
begin
  if v_uid is null then raise exception 'Not signed in'; end if;
  -- حماية: 5 محاولات غلط بالربع ساعة
  select count(*) into n from public.ha_admin_audit where admin_id = v_uid and action = '2fa_fail' and created_at > now() - interval '15 minutes';
  if n >= 5 then return jsonb_build_object('ok', false, 'why', 'locked'); end if;
  if public.ha_2fa_check(v_uid, p_code) then
    insert into public.ha_2fa_passes(user_id, device_id) values (v_uid, left(coalesce(p_device, ''), 80))
    on conflict (user_id, device_id) do update set passed_at = now();
    return jsonb_build_object('ok', true);
  end if;
  insert into public.ha_admin_audit(admin_id, action, target) values (v_uid, '2fa_fail', null);
  return jsonb_build_object('ok', false, 'why', 'wrong', 'left', greatest(0, 4 - n));
end $$;
grant execute on function public.ha_2fa_verify(text, text) to authenticated;

-- هل هذا الجهاز عدّى المصادقة؟ (للأدمن: آخر 12 ساعة؛ للباقين: لحد ما يطلع)
create or replace function public.ha_2fa_passed(p_device text) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'enabled', coalesce((select enabled from public.ha_user_2fa where user_id = auth.uid()), false),
    'admin', public.ha_is_any_admin(auth.uid()),
    'passed', exists (select 1 from public.ha_2fa_passes where user_id = auth.uid() and device_id = p_device
                      and passed_at > now() - case when public.ha_is_any_admin(auth.uid()) then interval '12 hours' else interval '3650 days' end));
$$;
grant execute on function public.ha_2fa_passed(text) to authenticated;

create or replace function public.ha_2fa_forget_device(p_device text) returns void
language sql security definer set search_path = public, pg_temp as $$
  delete from public.ha_2fa_passes where user_id = auth.uid() and device_id = p_device;
$$;
grant execute on function public.ha_2fa_forget_device(text) to authenticated;

create or replace function public.ha_2fa_disable(p_code text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if not public.ha_2fa_check(auth.uid(), p_code) then return jsonb_build_object('ok', false); end if;
  delete from public.ha_user_2fa where user_id = auth.uid();
  delete from public.ha_2fa_passes where user_id = auth.uid();
  return jsonb_build_object('ok', true);
end $$;
grant execute on function public.ha_2fa_disable(text) to authenticated;

-- الأدمن الرئيسي يگدر يشيل المصادقة عن حساب ضاع موبايله
create or replace function public.ha_admin_2fa_reset(p_user uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.ha_main_admin_check();
  delete from public.ha_user_2fa where user_id = p_user;
  delete from public.ha_2fa_passes where user_id = p_user;
  insert into public.ha_admin_audit(admin_id, action, target) values (auth.uid(), '2fa_reset', p_user);
end $$;
grant execute on function public.ha_admin_2fa_reset(uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
