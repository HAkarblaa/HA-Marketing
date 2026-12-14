#!/usr/bin/env bash
# المرحلة 3: يحمّل نسخة Supabase بقاعدة البيانات الجديدة. يشتغل مرة وحدة على قاعدة فارغة.
# الاستخدام (داخل /opt/ha-marketing-independent):  bash scripts/import.sh
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; . ./.env; set +a
NAME="$(basename "$(ls -td backup/*/ | head -1)")"
B="${DB_BACKUP_ROOT:-/backup}/$NAME"
LOG="import-$(date +%F-%H%M).log"
echo "النسخة: $NAME   السجل: $LOG"

psql_db() { ${PSQL_CMD:-docker compose exec -T db psql -U postgres -d postgres} "$@"; }

existing=$(psql_db -qAt -c "select count(*) from pg_tables where schemaname = 'public'")
if [ "$existing" != "0" ] && [ "${1:-}" != "--force" ]; then
  echo "❌ القاعدة بيها جداول ($existing). الاستيراد ينسوي مرة وحدة على قاعدة فارغة."; exit 1
fi

{
echo "== 1) المستخدمين والملفات"
# الملفات تنقرا من جهة psql (مو من السيرفر) حتى تبقى محمية بصلاحيات 600
stage() {
  local target="$1" file="$2" header cols
  header="$(head -1 "backup/$NAME/$file" | tr -d '\r')"
  cols="$(printf '%s' "$header" | tr ',' '\n' | sed 's/.*/"&" text/' | paste -sd, -)"
  printf 'create temp table _stage (%s);\n' "$cols"
  printf "\\copy pg_temp._stage from '%s/%s' with (format csv, header true)\n" "$B" "$file"
  printf "select pg_temp.insert_staged('%s');\n" "$target"
}
{
  echo '\i /platform/import-helpers.sql'
  stage auth.users auth-users.csv
  stage auth.identities auth-identities.csv
  stage storage.buckets storage-buckets.csv
  stage storage.objects storage-objects.csv
} | psql_db -v ON_ERROR_STOP=1 -q

echo "== 2) الهيكل (الأخطاء عن أشياء خاصة بـ Supabase متوقعة وتنقرا بالسجل)"
psql_db -f "$B/public-schema.sql" 2>&1 | grep -E 'ERROR|FATAL' || true

echo "== 3) صلاحيات الملفات والـ triggers والوقت الحقيقي"
if [ -f "backup/$NAME/extras.sql" ]; then psql_db -f "$B/extras.sql" 2>&1 | grep -E 'ERROR' || true
else echo "⚠️ ماكو extras.sql. شغّل export-extras.sh أول."; fi

echo "== 4) البيانات"
psql_db -v ON_ERROR_STOP=1 -c "set session_replication_role = replica" -f "$B/public-data.sql" > /dev/null

echo "== 5) تبديل روابط Supabase القديمة المخزونة بالبيانات"
psql_db -v ON_ERROR_STOP=1 -v old_url="https://ubayrhtshgtgggxprrek.supabase.co" -v new_url="$PUBLIC_URL" <<'SQL'
select set_config('ha.old_url', :'old_url', false), set_config('ha.new_url', :'new_url', false);
do $$
declare r record; n bigint; old_url text := current_setting('ha.old_url'); new_url text := current_setting('ha.new_url');
begin
  for r in
    select c.table_schema, c.table_name, c.column_name, c.data_type
    from information_schema.columns c
    join information_schema.tables t using (table_schema, table_name)
    where c.table_schema = 'public' and t.table_type = 'BASE TABLE'
      and c.data_type in ('text', 'character varying', 'jsonb', 'json')
  loop
    if r.data_type in ('jsonb', 'json') then
      execute format('update %I.%I set %I = replace(%I::text, $1, $2)::%s where %I::text like $3',
        r.table_schema, r.table_name, r.column_name, r.column_name, r.data_type, r.column_name)
        using old_url, new_url, '%' || old_url || '%';
    else
      execute format('update %I.%I set %I = replace(%I, $1, $2) where %I like $3',
        r.table_schema, r.table_name, r.column_name, r.column_name, r.column_name)
        using old_url, new_url, '%' || old_url || '%';
    end if;
    get diagnostics n = row_count;
    if n > 0 then raise notice '%.%: % rows', r.table_name, r.column_name, n; end if;
  end loop;
end $$;
SQL

echo "== 6) تحديث صلاحيات PostgREST"
psql_db -v ON_ERROR_STOP=1 <<'SQL'
grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
do $$ begin
  -- الجداول اللي الموقع يسمع تغييراتها
  perform realtime.enable(format('public.%I', t)::regclass)
  from unnest(array['notifications', 'chat_messages', 'ha_game_ticks', 'orders']) t
  where to_regclass(format('public.%I', t)) is not null;
end $$;
notify pgrst, 'reload schema';
SQL

echo "== 7) الأعداد"
psql_db -qAt -c "select 'users: ' || count(*) from auth.users" -c "select 'files: ' || count(*) from storage.objects" \
  -c "select 'tables: ' || count(*) from pg_tables where schemaname = 'public'" \
  -c "select 'functions: ' || count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'" \
  -c "select 'policies: ' || count(*) from pg_policies"
} 2>&1 | tee "$LOG"
chmod 600 "$LOG"
[ -n "${PSQL_CMD:-}" ] || docker compose restart rest api > /dev/null
echo "✅ خلص الاستيراد"
