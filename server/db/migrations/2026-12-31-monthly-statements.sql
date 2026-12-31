-- 2026-12-31: كشف حساب شهري تلقائي: أول كل شهر (أيام 1-5، بعد 10 الصبح بغداد) كل زبون عليه دين يوصله كشف الشهر اللي فات
-- كرسالة بالمحادثة من صاحب الشغل. صاحب الشغل يكدر يطفيه. الـ API يستدعي ha_biz_monthly_statements() كل 5 دقايق، والسجل يمنع التكرار.
begin;
set local lock_timeout = '15s';

alter table public.ha_biz add column if not exists auto_statement boolean not null default true;
create table if not exists public.ha_biz_statement_log (
  biz_id uuid not null references public.ha_biz(id) on delete cascade,
  month date not null,
  sent int not null default 0,
  at timestamptz not null default now(),
  primary key (biz_id, month)
);
alter table public.ha_biz_statement_log enable row level security;

-- تشغيل/إطفاء (p_on = null يرجّع الحالة بس)
create or replace function public.ha_biz_auto(p_biz uuid, p_on boolean default null) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare v boolean;
begin
  if not public.ha_biz_can(p_biz, 'customers') then raise exception 'Not allowed'; end if;
  if p_on is not null then
    update public.ha_biz set auto_statement = p_on where id = p_biz and owner_id = auth.uid();
    if not found then raise exception 'بس صاحب الشغل يغيّرها'; end if;
  end if;
  select auto_statement into v from public.ha_biz where id = p_biz;
  return v;
end $$;
grant execute on function public.ha_biz_auto(uuid, boolean) to authenticated;

create or replace function public.ha_biz_monthly_statements() returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  now_b timestamp := now() at time zone 'Asia/Baghdad';
  m date := date_trunc('month', now_b)::date;
  pm date := (date_trunc('month', now_b) - interval '1 month')::date;
  b record; c record; lines text; txt text; k text; cid uuid; mid bigint; cnt int; n int := 0;
begin
  if extract(day from now_b) > 5 or extract(hour from now_b) < 10 then return 0; end if;
  for b in select x.* from public.ha_biz x where x.auto_statement
             and not exists (select 1 from public.ha_biz_statement_log l where l.biz_id = x.id and l.month = m) loop
    cnt := 0;
    for c in select bc.user_id, sum(l.amount) as bal
               from public.ha_biz_customers bc join public.ha_ledger l on l.biz_id = bc.biz_id and l.customer_id = bc.user_id
              where bc.biz_id = b.id and bc.status = 'active' group by bc.user_id having sum(l.amount) > 0 loop
      begin
        if public.ha_chat_blocked_between(b.owner_id, c.user_id) then continue; end if;
        select string_agg(to_char(y.created_at at time zone 'Asia/Baghdad', 'DD/MM') || ' ' || case when y.amount > 0 then '➕ ' else '✅ ' end
                 || coalesce(y.note, case y.kind when 'debt' then 'دين' when 'wallet' then 'دفع من المحفظة' else 'دفعة' end) || ': ' || to_char(abs(y.amount), 'FM999,999,999'), E'\n' order by y.id)
          into lines from (select * from public.ha_ledger where biz_id = b.id and customer_id = c.user_id
                             and created_at >= pm::timestamp at time zone 'Asia/Baghdad' and created_at < m::timestamp at time zone 'Asia/Baghdad'
                           order by id desc limit 40) y;
        txt := '📄 كشف حساب شهر ' || to_char(pm, 'MM/YYYY') || ' — ' || b.name || E'\n━━━━━━━━━━\n'
            || coalesce(lines, 'ماكو حركات جديدة بالشهر اللي فات') || E'\n━━━━━━━━━━\n💰 الباقي عليك: ' || to_char(c.bal, 'FM999,999,999')
            || E' د.ع\n\nتكدر تشوف التفاصيل وتسدّد من «📒 حساباتي» بالتطبيق.\n(كشف تلقائي من HA Marketing)';
        k := least(b.owner_id::text, c.user_id::text) || ':' || greatest(b.owner_id::text, c.user_id::text);
        select id into cid from public.ha_chat_conversations where direct_key = k;
        if cid is null then
          insert into public.ha_chat_conversations(kind, direct_key, created_by) values ('direct', k, b.owner_id) on conflict (direct_key) do nothing returning id into cid;
          if cid is null then select id into cid from public.ha_chat_conversations where direct_key = k; end if;
        end if;
        insert into public.ha_chat_members(conversation_id, user_id, role) values (cid, b.owner_id, 'member'), (cid, c.user_id, 'member') on conflict do nothing;
        insert into public.ha_chat_messages(conversation_id, sender_id, kind, body) values (cid, b.owner_id, 'text', left(txt, 3990)) returning id into mid;
        update public.ha_chat_conversations set last_message_at = now(), last_message_id = mid where id = cid;
        perform public.ha_biz_notify(c.user_id, 'كشف حسابك الشهري 📄', b.name || ': الباقي عليك ' || to_char(c.bal, 'FM999,999,999') || ' د.ع', 'my-accounts.html?b=' || b.id);
        cnt := cnt + 1;
      exception when others then raise warning 'statement % %: %', b.id, c.user_id, sqlerrm;
      end;
    end loop;
    insert into public.ha_biz_statement_log(biz_id, month, sent) values (b.id, m, cnt) on conflict do nothing;
    if cnt > 0 then perform public.ha_biz_notify(b.owner_id, 'انبعثت الكشوفات الشهرية 📄', 'وصل كشف حساب لـ ' || cnt || ' زبون عليهم دين عند ' || b.name, 'my-clients.html?b=' || b.id); end if;
    n := n + cnt;
  end loop;
  return n;
end $$;
revoke all on function public.ha_biz_monthly_statements() from public, anon, authenticated;

commit;
notify pgrst, 'reload schema';
