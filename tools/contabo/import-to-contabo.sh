#!/usr/bin/env bash
# يرجّع النسخة بقاعدة بيانات Supabase اللي على كونتابو.
# الاستخدام:  NEW_DB_URL='postgresql://postgres:PASSWORD@127.0.0.1:5432/postgres' bash import-to-contabo.sh ha-marketing-backup-2026-12-15
set -euo pipefail
: "${NEW_DB_URL:?حط رابط قاعدة بيانات كونتابو}"
DIR="${1:?اكتب اسم مجلد النسخة}"
psql --single-transaction --variable ON_ERROR_STOP=1 \
  --file "$DIR/roles.sql" --file "$DIR/schema.sql" \
  --command 'SET session_replication_role = replica' \
  --file "$DIR/data.sql" --dbname "$NEW_DB_URL"
echo "تم الاستيراد."
