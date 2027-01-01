-- «مولدتي»: إشعارات الجباية للمشتركين الي عندهم حساب بالتطبيق (نفس رقم الموبايل).
-- المستحق = الأمبيرات × سعر الأمبير − المدفوع لنفس الشهر (نفس حساب صفحة المولدة).
begin;
set local lock_timeout = '15s';

alter table public.ha_gen_workspaces add column if not exists auto_notify boolean not null default false;
alter table public.ha_gen_workspaces add column if not exists notify_day int not null default 1;

create table if not exists public.ha_gen_notify_log (
  subscriber_id uuid not null,
  ref text not null,            -- 'bill:YYYY-MM' أو 'pay:<payment id>'
  user_id uuid not null,
  workspace_id uuid,
  sent_at timestamptz not null default now(),
  primary key (subscriber_id, ref, user_id)
);
alter table public.ha_gen_notify_log enable row level security;
revoke all on public.ha_gen_notify_log from anon, authenticated;

-- حسابات التطبيق الي رقمها نفس رقم المشترك (ممكن أكثر من حساب لنفس الرقم)
create or replace function public.ha_gen_phone_users(p_phone text)
returns setof uuid language sql stable security definer set search_path = public, pg_temp as $$
  select p.id from public.profiles p
  join auth.users u on u.id = p.id and u.deleted_at is null
  where public.ha_chat_norm_phone(p_phone) is not null
    and length(public.ha_chat_norm_phone(p_phone)) >= 11
    and public.ha_chat_norm_phone(p.phone) = public.ha_chat_norm_phone(p_phone)
$$;
revoke all on function public.ha_gen_phone_users(text) from public, anon, authenticated;

create or replace function public.ha_gen_month_now() returns text
language sql stable as $$ select to_char(now() at time zone 'Asia/Baghdad', 'YYYY-MM') $$;

create or replace function public.ha_gen_mname(p_month text) returns text
language sql immutable as $$
  select coalesce((array['كانون الثاني','شباط','آذار','نيسان','أيار','حزيران','تموز','آب','أيلول','تشرين الأول','تشرين الثاني','كانون الأول'])[nullif(split_part(p_month,'-',2),'')::int] || ' ' || split_part(p_month,'-',1), p_month)
$$;

create or replace function public.ha_gen_due(p_sub uuid, p_month text)
returns numeric language sql stable security definer set search_path = public, pg_temp as $$
  select case when p_month < to_char(s.created_at at time zone 'Asia/Baghdad', 'YYYY-MM') then 0::numeric else
    greatest(0, coalesce(s.amps, 0) * coalesce(w.amp_price, 0)
    - coalesce((select sum(pm.amount) from public.ha_gen_payments pm
                where pm.subscriber_id = s.id and to_char(coalesce(pm.bill_month, pm.payment_date::date), 'YYYY-MM') = p_month), 0)) end
  from public.ha_gen_subscribers s join public.ha_gen_workspaces w on w.id = s.workspace_id
  where s.id = p_sub
$$;
revoke all on function public.ha_gen_due(uuid, text) from public, anon, authenticated;

-- قلب الإرسال لمولدة وحدة
create or replace function public.ha_gen_notify_ws(p_ws uuid, p_month text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  s record; u uuid; due numeric; gname text; sent int := 0; noacc int := 0; paid int := 0; already int := 0; hit boolean;
  mlabel text;
begin
  select coalesce(nullif(btrim(generator_name), ''), 'المولدة') into gname from public.ha_gen_workspaces where id = p_ws;
  mlabel := public.ha_gen_mname(p_month);
  for s in select * from public.ha_gen_subscribers where workspace_id = p_ws and active is not false loop
    due := public.ha_gen_due(s.id, p_month);
    if coalesce(due, 0) <= 0 then paid := paid + 1; continue; end if;
    hit := false;
    for u in select public.ha_gen_phone_users(s.phone) loop
      hit := true;
      if exists (select 1 from public.ha_gen_notify_log l where l.subscriber_id = s.id and l.ref = 'bill:' || p_month and l.user_id = u) then
        already := already + 1; continue;
      end if;
      insert into public.ha_gen_notify_log(subscriber_id, ref, user_id, workspace_id) values (s.id, 'bill:' || p_month, u, p_ws);
      begin
        insert into public.notifications(user_id, title, message, link, kind)
        values (u, '⚡ جباية ' || gname,
                'عليك ' || to_char(due, 'FM999,999,999') || ' د.ع لشهر ' || mlabel
                  || ' (' || coalesce(s.amps, 0)::text || ' أمبير). ادفعها لصاحب المولدة.',
                'my-gen-bill.html', 'generator');
      exception when others then null; end;
      sent := sent + 1;
    end loop;
    if not hit then noacc := noacc + 1; end if;
  end loop;
  return jsonb_build_object('sent', sent, 'no_account', noacc, 'paid', paid, 'already', already, 'month', p_month);
end $$;
revoke all on function public.ha_gen_notify_ws(uuid, text) from public, anon, authenticated;

-- صاحب المولدة: شكد مشترك مربوط بحساب، وكم بعده ما دافع
create or replace function public.ha_gen_notify_preview(p_month text default null)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare ws uuid := public.ha_gen_my_workspace_id(); m text := coalesce(nullif(p_month, ''), public.ha_gen_month_now());
  linked int; unpaid_linked int; total int; w record;
begin
  if ws is null then return jsonb_build_object('error', 'ما عندك مولدة'); end if;
  select count(*), count(*) filter (where exists (select 1 from public.ha_gen_phone_users(s.phone))),
         count(*) filter (where exists (select 1 from public.ha_gen_phone_users(s.phone)) and public.ha_gen_due(s.id, m) > 0)
    into total, linked, unpaid_linked
  from public.ha_gen_subscribers s where s.workspace_id = ws and s.active is not false;
  select auto_notify, notify_day into w from public.ha_gen_workspaces where id = ws;
  return jsonb_build_object('month', m, 'total', total, 'linked', linked, 'unpaid_linked', unpaid_linked,
    'auto', coalesce(w.auto_notify, false), 'day', coalesce(w.notify_day, 1));
end $$;
grant execute on function public.ha_gen_notify_preview(text) to authenticated;

create or replace function public.ha_gen_notify_bills(p_month text default null)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare ws uuid := public.ha_gen_my_workspace_id(); m text := coalesce(nullif(p_month, ''), public.ha_gen_month_now());
begin
  if ws is null then return jsonb_build_object('error', 'ما عندك مولدة'); end if;
  if m !~ '^\d{4}-\d{2}$' then return jsonb_build_object('error', 'الشهر غلط'); end if;
  return public.ha_gen_notify_ws(ws, m);
end $$;
grant execute on function public.ha_gen_notify_bills(text) to authenticated;

create or replace function public.ha_gen_notify_settings(p_auto boolean, p_day int)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare ws uuid := public.ha_gen_my_workspace_id();
begin
  if ws is null then return jsonb_build_object('error', 'ما عندك مولدة'); end if;
  update public.ha_gen_workspaces set auto_notify = coalesce(p_auto, false), notify_day = greatest(1, least(28, coalesce(p_day, 1))) where id = ws;
  return jsonb_build_object('ok', true);
end $$;
grant execute on function public.ha_gen_notify_settings(boolean, int) to authenticated;

-- يومياً (daily.mjs): المولدات الي مفعلة الإرسال التلقائي، من يوصل يومها
create or replace function public.ha_gen_notify_auto()
returns int language plpgsql security definer set search_path = public, pg_temp as $$
declare w record; n int := 0; d int := extract(day from now() at time zone 'Asia/Baghdad')::int; r jsonb;
begin
  for w in select id from public.ha_gen_workspaces where auto_notify and active is not false and notify_day <= d loop
    r := public.ha_gen_notify_ws(w.id, public.ha_gen_month_now());
    n := n + coalesce((r->>'sent')::int, 0);
  end loop;
  return n;
end $$;
revoke all on function public.ha_gen_notify_auto() from public, anon, authenticated;

-- وصل: من تنسجل دفعة، المشترك يوصله إشعار
create or replace function public.ha_gen_pay_notify_trg()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare s record; u uuid; gname text; m text; left_ numeric;
begin
  if coalesce(new.amount, 0) <= 0 or new.subscriber_id is null then return new; end if;
  select * into s from public.ha_gen_subscribers where id = new.subscriber_id;
  if s.id is null or coalesce(btrim(s.phone), '') = '' then return new; end if;
  select coalesce(nullif(btrim(generator_name), ''), 'المولدة') into gname from public.ha_gen_workspaces where id = s.workspace_id;
  m := to_char(coalesce(new.bill_month, new.payment_date::date, current_date), 'YYYY-MM');
  left_ := public.ha_gen_due(s.id, m);
  for u in select public.ha_gen_phone_users(s.phone) loop
    begin
      insert into public.ha_gen_notify_log(subscriber_id, ref, user_id, workspace_id) values (s.id, 'pay:' || new.id::text, u, s.workspace_id);
      insert into public.notifications(user_id, title, message, link, kind)
      values (u, '✅ وصلت دفعتك · ' || gname,
              'انسجل ' || to_char(new.amount, 'FM999,999,999') || ' د.ع لشهر ' || public.ha_gen_mname(m)
                || case when coalesce(left_, 0) > 0 then '. الباقي عليك ' || to_char(left_, 'FM999,999,999') || ' د.ع' else '. ما عليك شي لهذا الشهر 👍' end,
              'my-gen-bill.html', 'generator');
    exception when others then null; end;
  end loop;
  return new;
end $$;
drop trigger if exists ha_gen_pay_notify on public.ha_gen_payments;
create trigger ha_gen_pay_notify after insert on public.ha_gen_payments for each row execute function public.ha_gen_pay_notify_trg();

-- المشترك: فواتيري من كل المولدات المسجل بيها رقمي
create or replace function public.ha_gen_my_bills()
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); ph text; m text := public.ha_gen_month_now(); res jsonb;
begin
  if me is null then return '[]'::jsonb; end if;
  select public.ha_chat_norm_phone(phone) into ph from public.profiles where id = me;
  if ph is null or length(ph) < 11 then return '[]'::jsonb; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
      'generator', coalesce(nullif(btrim(w.generator_name), ''), 'المولدة'),
      'owner', w.owner_name, 'owner_phone', w.phone,
      'name', s.full_name, 'amps', coalesce(s.amps, 0), 'amp_price', coalesce(w.amp_price, 0),
      'month', m, 'due', public.ha_gen_due(s.id, m),
      'months', (select jsonb_agg(jsonb_build_object('month', mm, 'due', public.ha_gen_due(s.id, mm),
                   'paid', coalesce((select sum(pm.amount) from public.ha_gen_payments pm where pm.subscriber_id = s.id
                                      and to_char(coalesce(pm.bill_month, pm.payment_date::date), 'YYYY-MM') = mm), 0)) order by mm desc)
                 from (select to_char((date_trunc('month', now() at time zone 'Asia/Baghdad') - make_interval(months => g)), 'YYYY-MM') mm
                       from generate_series(0, 5) g) x
                 where x.mm >= to_char(s.created_at at time zone 'Asia/Baghdad', 'YYYY-MM')),
      'payments', (select coalesce(jsonb_agg(jsonb_build_object('amount', pm.amount, 'date', pm.payment_date,
                     'month', to_char(coalesce(pm.bill_month, pm.payment_date::date), 'YYYY-MM'), 'method', pm.method) order by pm.payment_date desc), '[]'::jsonb)
                   from (select * from public.ha_gen_payments where subscriber_id = s.id order by payment_date desc limit 12) pm)
    )), '[]'::jsonb) into res
  from public.ha_gen_subscribers s join public.ha_gen_workspaces w on w.id = s.workspace_id
  where s.active is not false and w.active is not false and public.ha_chat_norm_phone(s.phone) = ph;
  return res;
end $$;
grant execute on function public.ha_gen_my_bills() to authenticated;

commit;
notify pgrst, 'reload schema';
