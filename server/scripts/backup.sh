#!/usr/bin/env bash
# نسخة احتياطية يومية: قاعدة البيانات كاملة + الصور والملفات. يحتفظ بآخر 14 يوم.
# يشتغل تلقائياً كل يوم (cron). تشغيل يدوي:  bash /opt/ha-marketing-independent/scripts/backup.sh
set -euo pipefail
BASE=/opt/ha-marketing-independent
OUT="$BASE/daily-backups"
KEEP_DAYS=14
D="$(date +%F)"
cd "$BASE"
mkdir -p "$OUT"; chmod 700 "$OUT"

docker compose exec -T db pg_dumpall -U postgres --clean --if-exists | gzip > "$OUT/db-$D.sql.gz.part"
mv "$OUT/db-$D.sql.gz.part" "$OUT/db-$D.sql.gz"
tar -czf "$OUT/storage-$D.tar.gz.part" -C data storage
mv "$OUT/storage-$D.tar.gz.part" "$OUT/storage-$D.tar.gz"
[ -f functions.env ] && cp functions.env "$OUT/functions-$D.env"
cp .env "$OUT/env-$D.env"
chmod 600 "$OUT"/*

find "$OUT" -maxdepth 1 -type f -mtime +$KEEP_DAYS -delete
echo "$(date '+%F %T') ✅ $(du -sh "$OUT/db-$D.sql.gz" | cut -f1) db, $(du -sh "$OUT/storage-$D.tar.gz" | cut -f1) files" >> "$OUT/backup.log"
tail -1 "$OUT/backup.log"
