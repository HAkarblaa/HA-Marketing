-- يحمّل ملف CSV (من نسخة Supabase) بجدول، حسب أسماء الأعمدة بأول سطر. يتجاهل الأعمدة اللي ما موجودة أو المحسوبة.
create or replace function pg_temp.load_csv(target text, file text) returns bigint language plpgsql as $$
declare
  header text;
  cols text[];
  tcols text;
  scols text;
  n bigint;
begin
  header := split_part(pg_read_file(file), E'\n', 1);
  cols := string_to_array(replace(header, E'\r', ''), ',');
  drop table if exists pg_temp._stage;
  execute 'create temp table _stage (' || (select string_agg(quote_ident(c) || ' text', ', ') from unnest(cols) c) || ')';
  execute format('copy pg_temp._stage from %L with (format csv, header true)', file);
  select string_agg(quote_ident(a.attname), ', ' order by a.attnum),
         string_agg(format('s.%I::%s', a.attname, format_type(a.atttypid, a.atttypmod)), ', ' order by a.attnum)
    into tcols, scols
  from pg_attribute a
  where a.attrelid = target::regclass and a.attnum > 0 and not a.attisdropped and a.attgenerated = '' and a.attname = any(cols);
  execute format('insert into %s (%s) select %s from pg_temp._stage s on conflict do nothing', target, tcols, scols);
  get diagnostics n = row_count;
  raise notice '% : % rows', target, n;
  return n;
end $$;
