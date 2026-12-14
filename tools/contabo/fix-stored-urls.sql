-- بعد الاستيراد: يبدّل روابط الصور المخزونة داخل الجداول من العنوان القديم للجديد.
-- غيّر NEW_URL تحت إذا عنوانك غير هذا، وشغّله بـ SQL Editor مال كونتابو.
DO $$
DECLARE
  old_url text := 'https://ubayrhtshgtgggxprrek.supabase.co';
  new_url text := 'https://marketing.hakrb.cc';
  r record; n bigint;
BEGIN
  FOR r IN
    SELECT c.table_schema, c.table_name, c.column_name, c.data_type
    FROM information_schema.columns c
    JOIN information_schema.tables t USING (table_schema, table_name)
    WHERE c.table_schema = 'public' AND t.table_type = 'BASE TABLE'
      AND c.data_type IN ('text', 'character varying', 'jsonb', 'json')
  LOOP
    IF r.data_type IN ('jsonb', 'json') THEN
      EXECUTE format('UPDATE %I.%I SET %I = replace(%I::text, $1, $2)::%s WHERE %I::text LIKE $3',
        r.table_schema, r.table_name, r.column_name, r.column_name, r.data_type, r.column_name)
        USING old_url, new_url, '%' || old_url || '%';
    ELSE
      EXECUTE format('UPDATE %I.%I SET %I = replace(%I, $1, $2) WHERE %I LIKE $3',
        r.table_schema, r.table_name, r.column_name, r.column_name, r.column_name)
        USING old_url, new_url, '%' || old_url || '%';
    END IF;
    GET DIAGNOSTICS n = ROW_COUNT;
    IF n > 0 THEN RAISE NOTICE '%.%: % صف', r.table_name, r.column_name, n; END IF;
  END LOOP;
END $$;
