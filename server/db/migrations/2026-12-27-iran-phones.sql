-- HA Marketing — قبول أرقام إيران ويا أرقام العراق (2026-12-27). ينعاد تشغيله بأمان.
-- الأرقام تنحفظ بالصيغة الدولية بدون +: العراق 9647XXXXXXXXX، إيران 989XXXXXXXXX.
-- المحلي: 07XXXXXXXXX (عراق) و 09XXXXXXXXX (إيران).
create or replace function public.ha_chat_norm_phone(t text) returns text
language sql immutable as $$
  select case when d = '' then null
              when d like '964%' then d
              when d like '98%' and length(d) = 12 then d
              when d like '07%' and length(d) = 11 then '964' || substr(d, 2)
              when d like '09%' and length(d) = 11 then '98' || substr(d, 2)
              when d like '7%' and length(d) = 10 then '964' || d
              when d like '9%' and length(d) = 10 then '98' || d
              when d like '0%' then '964' || substr(d, 2)
              else d end
  from (select regexp_replace(regexp_replace(coalesce(t,''), '^\s*(\+|00)', ''), '\D', '', 'g') d) x;
$$;

create or replace function public.ha_chat_search_people(q text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare me uuid := public.ha_chat_me(); t text := btrim(coalesce(q,'')); ph text; res jsonb;
begin
  if char_length(t) < 2 then return '[]'::jsonb; end if;
  ph := public.ha_chat_norm_phone(t);
  if t ~ '^[+0-9 ()-]{8,}$' and (ph ~ '^9647[0-9]{9}$' or ph ~ '^989[0-9]{9}$') then
    select coalesce(jsonb_agg(public.ha_chat_profile(p.id)), '[]') into res
    from public.profiles p
    where public.ha_chat_norm_phone(p.phone) = ph and p.id <> me and not p.hide_phone
      and not exists (select 1 from public.ha_chat_blocks k where k.blocker = p.id and k.blocked = me);
  else
    t := regexp_replace(lower(ltrim(t,'@')), '([%_\\])', '\\\1', 'g');
    select coalesce(jsonb_agg(public.ha_chat_profile(x.id)), '[]') into res from (
      select p.id from public.profiles p
      where p.id <> me
        and (lower(p.username) like t || '%' or lower(p.full_name) like '%' || t || '%')
        and not exists (select 1 from public.ha_chat_blocks k where k.blocker = p.id and k.blocked = me)
      order by (lower(p.username) = t) desc, (lower(p.username) like t || '%') desc, p.full_name
      limit 20) x;
  end if;
  return res;
end $$;

-- فحص فقط (ما يغيّر شي): إذا أكو قيد على عمود الرقم بجدول الحسابات يرفض غير أرقام العراق، يطلع تنبيه
do $$
declare r record;
begin
  for r in select conname, pg_get_constraintdef(oid) def from pg_constraint
           where conrelid = 'public.profiles'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%phone%'
  loop raise notice 'قيد على الرقم: % => %', r.conname, r.def; end loop;
end $$;
notify pgrst, 'reload schema';
