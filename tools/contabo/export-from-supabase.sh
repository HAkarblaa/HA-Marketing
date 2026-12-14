#!/usr/bin/env bash
# ينزّل قاعدة بيانات HA-Marketing من Supabase (الأدوار + الهيكل + البيانات + المستخدمين).
# يشتغل على سيرفر كونتابو. يحتاج Supabase CLI و Docker.
# الاستخدام:  OLD_DB_URL='postgresql://postgres.ubayrhtshgtgggxprrek:PASSWORD@aws-0-REGION.pooler.supabase.com:5432/postgres' bash export-from-supabase.sh
set -euo pipefail
: "${OLD_DB_URL:?حط رابط الاتصال من Supabase: Project Settings > Database > Connection string (Session pooler)}"
OUT="ha-marketing-backup-$(date +%F)"
mkdir -p "$OUT"
supabase db dump --db-url "$OLD_DB_URL" -f "$OUT/roles.sql"  --role-only
supabase db dump --db-url "$OLD_DB_URL" -f "$OUT/schema.sql"
supabase db dump --db-url "$OLD_DB_URL" -f "$OUT/data.sql"   --use-copy --data-only
echo "النسخة جاهزة بمجلد $OUT"
