-- 2026-12-31: طلب تفعيل الحساب يبيّن منو دعا الشخص (متجر، سايق، مدرّس، موظف، دوري أصدقاء، أو صديق).
begin;
set local lock_timeout = '15s';

alter table public.ha_signup_codes add column if not exists invite_code text;

-- الحساب الجديد يحفظ كود الدعوة اللي جا بي (مرة وحدة، وبس إذا طلبه بعده ينتظر)
create or replace function public.ha_signup_set_invite(p_code text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare c text := upper(btrim(coalesce(p_code, '')));
begin
  if auth.uid() is null or c !~ '^[A-Z0-9]{5,10}$' then return false; end if;
  update public.ha_signup_codes set invite_code = c where user_id = auth.uid() and status = 'pending' and invite_code is null;
  return found;
end $$;
grant execute on function public.ha_signup_set_invite(text) to authenticated;

-- وصف الدعوة للأدمن
create or replace function public.ha_invite_label(p_code text) returns text
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v text; c text := upper(btrim(coalesce(p_code, '')));
begin
  if c = '' then return null; end if;
  begin select '🤝 ' || public.ha_biz_label(kind) || ': ' || name into v from public.ha_biz where code = c; exception when others then null; end;
  if v is not null then return v; end if;
  begin select '👷 موظف عند: ' || name into v from public.ha_biz where staff_code = c; exception when others then null; end;
  if v is not null then return v; end if;
  begin select '🏆 دوري: ' || name into v from public.ha_fleagues where code = c; exception when others then null; end;
  if v is not null then return v; end if;
  begin select '🎁 صديق: ' || coalesce(p.full_name, p.username, p.phone, '') into v from public.ha_ref_codes r left join public.profiles p on p.id = r.user_id where r.code = c; exception when others then null; end;
  return coalesce(v, '🔗 كود دعوة: ' || c);
end $$;
revoke all on function public.ha_invite_label(text) from public, anon, authenticated;

create or replace function public.ha_admin_signup_requests(p_status text default 'pending') returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare out jsonb;
begin
  if not coalesce(public.is_super_admin(), false) then raise exception 'Not allowed'; end if;
  select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb) into out from (
    select s.user_id, coalesce(p.phone, s.phone) as phone, s.code, s.status, s.attempts, s.created_at, s.sent_at, s.verified_at,
           p.full_name, p.username, p.avatar_url, p.governorate, s.invite_code, public.ha_invite_label(s.invite_code) as invite
      from public.ha_signup_codes s left join public.profiles p on p.id = s.user_id
     where s.status = coalesce(p_status, 'pending')
     order by s.created_at desc limit 200
  ) x;
  return out;
end $$;
grant execute on function public.ha_admin_signup_requests(text) to authenticated;

commit;
notify pgrst, 'reload schema';
