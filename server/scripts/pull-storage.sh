#!/usr/bin/env bash
# ينقل الصور والملفات من Supabase القديم. يطلب المفتاح السري القديم (ما ينحفظ).
# الاستخدام (داخل /opt/ha-marketing-independent):  bash scripts/pull-storage.sh
set -euo pipefail
cd "$(dirname "$0")/.."
NAME="$(basename "$(ls -td backup/*/ | head -1)")"
echo "من لوحة Supabase: Project Settings > API Keys > secret (أو service_role)"
[ -n "${OLD_SERVICE_KEY:-}" ] || { read -rsp "المفتاح السري القديم: " OLD_SERVICE_KEY; echo; }
export OLD_SERVICE_KEY OLD_URL=https://ubayrhtshgtgggxprrek.supabase.co
CSV="backup/$NAME/storage-objects.csv"
# نقرا الملف هنا (وبـ sudo إذا محمي) ونمرّره للحاوية، لأن الحاوية تشتغل بمستخدم عادي
if [ -r "$CSV" ]; then cat "$CSV"; else sudo cat "$CSV"; fi \
  | docker compose run --rm -T -e OLD_SERVICE_KEY -e OLD_URL api node scripts/pull-storage.mjs -
