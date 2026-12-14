#!/usr/bin/env bash
# يقارن عدد الصفوف بكل جدول بين نسخة Supabase والقاعدة الجديدة
set -euo pipefail
cd "$(dirname "$0")/.."
B=$(ls -td backup/*/ | head -1)
psql_db() { docker compose exec -T db psql -U postgres -d postgres "$@"; }
new=$(psql_db -At -c "select table_name||' '||(xpath('/row/c/text()', query_to_xml(format('select count(*) as c from public.%I', table_name), false, true, '')))[1]::text from information_schema.tables where table_schema='public' and table_type='BASE TABLE'")
ok=0; bad=0
while read -r t old; do
  [ -n "$t" ] || continue
  n=$(awk -v t="$t" '$1==t{print $2}' <<<"$new")
  if [ -z "$n" ]; then echo "❌ $t : الجدول مو موجود"; bad=$((bad+1))
  elif [ "$n" -lt "$old" ]; then echo "⚠️  $t : كان تقريباً $old وهسه $n"; bad=$((bad+1))
  else ok=$((ok+1)); fi
done < "$B/row-counts.txt"
echo "----"
echo "جداول مطابقة: $ok"
echo "جداول بيها فرق: $bad"
