-- ينقل الصفوف من الجدول المؤقت _stage (محمّل من CSV بنسخة Supabase) إلى الجدول الحقيقي،
-- حسب أسماء الأعمدة، ويتجاهل الأعمدة المحسوبة أو اللي ما موجودة.
create or replace function pg_temp.insert_staged(target text) returns bigint language plpgsql as $$
declare
  tcols text;
  scols text;
  n bigint;
begin
  select string_agg(quote_ident(a.attname), ', ' order by a.attnum),
         string_agg(format('s.%I::%s', a.attname, format_type(a.atttypid, a.atttypmod)), ', ' order by a.attnum)
    into tcols, scols
  from pg_attribute a
  where a.attrelid = target::regclass and a.attnum > 0 and not a.attisdropped and a.attgenerated = ''
    and a.attname in (select s.attname from pg_attribute s where s.attrelid = 'pg_temp._stage'::regclass and s.attnum > 0);
  execute format('insert into %s (%s) select %s from pg_temp._stage s on conflict do nothing', target, tcols, scols);
  get diagnostics n = row_count;
  raise notice '% : % rows', target, n;
  drop table pg_temp._stage;
  return n;
end $$;
