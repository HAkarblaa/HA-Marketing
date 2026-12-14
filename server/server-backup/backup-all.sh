#!/usr/bin/env bash
# نسخة احتياطية لكل السيرفر، وترفعها لـ Contabo Object Storage.
# - كل قواعد بيانات Postgres الشغّالة (كل المشاريع)
# - كل /opt (ملفات المشاريع، الصور، الإعدادات) بدون مجلدات Postgres الخام
# - إعداد Caddy
# يشتغل يومياً بـ root (cron). تشغيل يدوي:  sudo bash /opt/server-backup/backup-all.sh
set -euo pipefail
B=/opt/server-backup
BUCKET=""; KEEP_DAYS=30; LOCAL_KEEP=2
[ -f "$B/settings" ] && . "$B/settings"   # BUCKET و KEEP_DAYS
# إذا Contabo Object Storage بعده ما مربوط: نخلي النسخ بالسيرفر بس (آخر 7)
OFFSITE=1; [ -s "$B/rclone/rclone.conf" ] && [ -n "$BUCKET" ] || { OFFSITE=0; LOCAL_KEEP=7; }
WORK="$B/work"; D="$(date +%F-%H%M)"; OUT="$WORK/$D"
LOG="$B/backup.log"
mkdir -p "$OUT"; chmod 700 "$B" "$WORK" "$OUT"
log() { echo "$(date '+%F %T') $*" | tee -a "$LOG"; }

log "== بداية $D"
# 1) قواعد البيانات
docker ps --format '{{.Names}} {{.Image}}' | while read -r name image; do
  case "$image" in *postgrest*) continue;; postgres*|*/postgres*|postgis/*) ;; *) continue;; esac
  u="$(docker exec "$name" printenv POSTGRES_USER 2>/dev/null || true)"; u="${u:-postgres}"
  if docker exec "$name" pg_dumpall -U "$u" --clean --if-exists | gzip > "$OUT/db-$name.sql.gz"; then
    log "   قاعدة $name: $(du -h "$OUT/db-$name.sql.gz" | cut -f1)"
  else
    log "   ❌ قاعدة $name فشلت"; rm -f "$OUT/db-$name.sql.gz"
  fi
done

# 2) الملفات
EX=(--exclude=/opt/server-backup --exclude='*/node_modules' --exclude='*/data/deno' --exclude='*/.cache')
while IFS= read -r d; do EX+=("--exclude=$d"); done < <(find /opt -name PG_VERSION -printf '%h\n' 2>/dev/null)
tar -czf "$OUT/files.tar.gz" "${EX[@]}" -C / opt etc/caddy 2>>"$LOG" || [ $? -eq 1 ]
log "   الملفات: $(du -h "$OUT/files.tar.gz" | cut -f1)"
chmod 600 "$OUT"/*

# 3) الرفع لـ Contabo
if [ "$OFFSITE" = 0 ]; then
  ls -1d "$WORK"/*/ | head -n -"$LOCAL_KEEP" | xargs -r rm -rf
  log "   ⚠️ Object Storage مو مربوط: النسخة بالسيرفر بس ($OUT)"; log "== خلصت"; exit 0
fi
rc() { docker run --rm -v "$B/rclone:/config/rclone" -v "$WORK:/data" rclone/rclone "$@"; }
rc copy "/data/$D" "contabo:$BUCKET/$D" --s3-no-check-bucket
log "   ✅ انرفعت لـ contabo:$BUCKET/$D"

# 4) التنظيف: بـ Contabo نخلي آخر KEEP_DAYS يوم، وبالسيرفر آخر نسختين بس
rc delete "contabo:$BUCKET" --min-age "${KEEP_DAYS}d" --s3-no-check-bucket || true
rc rmdirs "contabo:$BUCKET" --leave-root --s3-no-check-bucket || true
ls -1d "$WORK"/*/ | head -n -"$LOCAL_KEEP" | xargs -r rm -rf
log "== خلصت"
