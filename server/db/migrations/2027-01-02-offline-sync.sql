-- العمل بدون نت (2027-01-02): تنبيه صاحب المولدة إذا انسجلت دفعتين لنفس المشترك بنفس الشهر
-- (يصير لمن جابي يسجل بدون نت وواحد ثاني يسجل بنفس الوقت). صاحب المولدة يقرر يخلي الاثنين لو يحذف وحدة.
begin;
set local lock_timeout = '15s';

create or replace function public.ha_gen_dup_pay() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare o uuid; nm text; n int; who text;
begin
  if new.subscriber_id is null or new.bill_month is null then return new; end if;
  select count(*) into n from public.ha_gen_payments p
   where p.workspace_id = new.workspace_id and p.subscriber_id = new.subscriber_id and p.bill_month = new.bill_month and p.id <> new.id;
  if n = 0 then return new; end if;
  o := public.ha_gen_ws_owner(new.workspace_id);
  if o is null then return new; end if;
  select full_name into nm from public.ha_gen_subscribers where id = new.subscriber_id;
  select coalesce(full_name, username) into who from public.profiles where id = new.collected_by;
  begin
    insert into public.notifications(user_id, title, message, link, kind)
    values (o, '⚠️ دفعتين لنفس المشترك', coalesce(nm, 'مشترك') || ': انسجلت ' || (n + 1) || ' دفعات لشهر ' || to_char(new.bill_month, 'YYYY-MM')
            || coalesce(' (آخرها ' || to_char(new.amount, 'FM999,999,999') || ' د.ع من ' || who || ')', '') || '. شوفها بالجباية وقرر تخليها لو تحذف وحدة.', 'my-generator.html', 'generator');
  exception when others then null; end;
  return new;
end $$;
revoke all on function public.ha_gen_dup_pay() from public, anon, authenticated;
drop trigger if exists ha_gen_dup_pay on public.ha_gen_payments;
create trigger ha_gen_dup_pay after insert on public.ha_gen_payments for each row execute function public.ha_gen_dup_pay();

commit;
