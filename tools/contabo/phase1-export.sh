#!/usr/bin/env bash
# المرحلة 1: ينزّل كل بيانات HA-Marketing من Supabase إلى سيرفر كونتابو.
# يشتغل على السيرفر بمستخدم claude:  bash tools/contabo/phase1-export.sh
# كلمة السر تنكتب هنا بالسيرفر وما تبين ولا تنحفظ.
set -euo pipefail
REF=ubayrhtshgtgggxprrek
BASE=/opt/ha-marketing-independent
OUT="$BASE/backup/$(date +%F-%H%M)"

sudo mkdir -p "$BASE"
sudo chown "$(id -u):$(id -g)" "$BASE"
mkdir -p "$OUT"
chmod 700 "$BASE/backup" "$OUT"

echo "من لوحة Supabase: اضغط Connect فوگ، اختار Session pooler، وانسخ اسم الـ host (مثل aws-0-eu-central-1.pooler.supabase.com)"
[ -n "${PGHOST:-}" ] || read -rp "Host: " PGHOST
[ -n "${PGPASSWORD:-}" ] || { read -rsp "كلمة سر قاعدة البيانات: " PGPASSWORD; echo; }
export PGHOST PGPASSWORD PGUSER="postgres.$REF" PGPORT=5432 PGDATABASE=postgres PGSSLMODE=require

pg() {
  docker run --rm -i --network host --user "$(id -u):$(id -g)" \
    -e PGHOST -e PGPASSWORD -e PGUSER -e PGPORT -e PGDATABASE -e PGSSLMODE \
    -v "$OUT":/out -w /out postgres:17 "$@"
}

echo "== فحص الاتصال"
pg psql -Atc 'select version()'

echo "== الهيكل (الجداول، الدوال، قواعد الحماية RLS، الصلاحيات)"
pg pg_dump --schema=public --schema-only --no-owner -f /out/public-schema.sql

echo "== البيانات"
pg pg_dump --schema=public --data-only --no-owner -f /out/public-data.sql

echo "== المستخدمين"
pg psql -v ON_ERROR_STOP=1 -c "\copy (select * from auth.users) to '/out/auth-users.csv' csv header"
pg psql -v ON_ERROR_STOP=1 -c "\copy (select * from auth.identities) to '/out/auth-identities.csv' csv header"

echo "== قائمة الصور والملفات (بدون الملفات نفسها، هاي بالمرحلة 3)"
pg psql -v ON_ERROR_STOP=1 -c "\copy (select * from storage.buckets) to '/out/storage-buckets.csv' csv header"
pg psql -v ON_ERROR_STOP=1 -c "\copy (select id, bucket_id, name, owner, metadata, created_at, updated_at from storage.objects) to '/out/storage-objects.csv' csv header"

echo "== معلومات مساعدة"
pg psql -Atc "select extname||' '||extversion from pg_extension order by 1" > "$OUT/extensions.txt"
pg psql -Atc "select nspname from pg_namespace where nspname not like 'pg\_%' and nspname <> 'information_schema' order by 1" > "$OUT/schemas.txt"
pg psql -Atc "select relname||' '||n_live_tup from pg_stat_user_tables where schemaname='public' order by n_live_tup desc" > "$OUT/row-counts.txt"
pg psql -Atc "select count(*) from auth.users" > "$OUT/users-count.txt"
pg psql -Atc "select bucket_id||' '||count(*) from storage.objects group by bucket_id order by count(*) desc" > "$OUT/files-per-bucket.txt"

chmod 600 "$OUT"/*
echo
echo "✅ خلصت. النسخة بـ $OUT"
ls -la "$OUT"
echo "عدد المستخدمين: $(cat "$OUT/users-count.txt")"
echo "أكبر الجداول:"; head -10 "$OUT/row-counts.txt"
