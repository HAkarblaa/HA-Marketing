-- 2026-12-31: طلبات استرجاع الحساب
-- * إشعار للأدمن الرئيسي من يوصل طلب جديد (مرة وحدة لكل رقم كل 24 ساعة).
-- * نفس الرقم ما يكدر يسوي أكثر من طلب مفتوح باليوم (يرجع رقم الطلب القديم).
-- * RPC ha_admin_reset_requests: الطلبات ويا اسم صاحب الحساب ومعرّفه وصورته.
-- * ha_admin_pending_counts يحسب الطلبات الجديدة (resets).
begin;

create index if not exists password_reset_requests_phone_idx on public.password_reset_requests(phone, created_at desc);

create or replace function public.request_password_reset(p_phone text)
returns bigint language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid uuid; v_id bigint; v_name text;
begin
  if p_phone is null or p_phone !~ '^(9647[0-9]{9}|989[0-9]{9})$' then raise exception 'Invalid phone'; end if;
  -- طلب مفتوح لنفس الرقم خلال 24 ساعة؟ نرجع نفسه بدون طلب جديد ولا إشعار
  select id into v_id from public.password_reset_requests
   where phone = p_phone and status in ('pending','verified') and created_at > now() - interval '24 hours'
   order by created_at desc limit 1;
  if v_id is not null then return v_id; end if;

  select id, full_name into v_uid, v_name from public.profiles where phone = p_phone limit 1;
  insert into public.password_reset_requests(user_id, phone, status) values (v_uid, p_phone, 'pending') returning id into v_id;

  begin
    perform public.ha_try_notify(null, '🔑 طلب استرجاع حساب',
      coalesce(nullif(v_name, ''), 'رقم غير مسجّل') || ' • 0' || case when p_phone like '964%' then substr(p_phone, 4) else substr(p_phone, 3) end,
      'general');
  exception when others then null; end;
  return v_id;
end $$;
grant execute on function public.request_password_reset(text) to anon, authenticated;

create or replace function public.ha_admin_reset_requests(p_status text default 'open')
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare out jsonb;
begin
  if auth.uid() is null or not (coalesce(public.is_super_admin(), false)
     or exists (select 1 from public.app_admins a where a.user_id = auth.uid() and a.is_active)) then
    raise exception 'Not allowed';
  end if;
  select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb) into out from (
    select r.id, r.phone, r.status, r.created_at, r.updated_at, r.user_id,
           p.full_name, p.username, p.avatar_url, p.last_seen_at, p.created_at as joined_at,
           (select count(*) from public.password_reset_requests r2 where r2.phone = r.phone) as times
      from public.password_reset_requests r
      left join public.profiles p on p.id = r.user_id
     where case coalesce(p_status, 'open')
             when 'open' then r.status in ('pending','verified')
             when 'all' then true
             else r.status = p_status end
     order by r.created_at desc
     limit 200
  ) x;
  return out;
end $$;
grant execute on function public.ha_admin_reset_requests(text) to authenticated;

-- الأدمن الرئيسي يكدر يغيّر الحالة حتى لو مو account_type = admin
create or replace function public.admin_set_password_reset_status(p_request_id bigint, p_status text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not (coalesce(public.is_super_admin(), false) or coalesce(public.is_admin(), false)) then raise exception 'Not allowed'; end if;
  if p_status not in ('pending','verified','completed','rejected') then raise exception 'Invalid status'; end if;
  update public.password_reset_requests set status = p_status, updated_at = now() where id = p_request_id;
  if not found then raise exception 'Request not found'; end if;
end $$;
grant execute on function public.admin_set_password_reset_status(bigint, text) to authenticated;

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
