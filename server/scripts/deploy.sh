#!/usr/bin/env bash
# ينسخ ملفات الخادم من المستودع إلى /opt/ha-marketing-independent ويشغّلها.
# ما يمس: .env و data/ و backup/
# الاستخدام (من داخل المستودع):  bash server/scripts/deploy.sh
set -euo pipefail
SRC="$(cd "$(dirname "$0")/.." && pwd)"
DEST=/opt/ha-marketing-independent
[ -d "$DEST" ] || { sudo mkdir -p "$DEST"; sudo chown "$(id -u):$(id -g)" "$DEST"; }
for item in docker-compose.yml db api functions turn scripts README-AR.md; do
  [ -e "$SRC/$item" ] || continue
  if [ -d "$SRC/$item" ]; then
    # نفرّغ المجلد بدل ما نحذفه، حتى الحاويات اللي رابطته (db و functions) تشوف الملفات الجديدة
    mkdir -p "$DEST/$item"
    find "${DEST:?}/$item" -mindepth 1 -delete
    cp -r "$SRC/$item/." "$DEST/$item/"
  else
    cp "$SRC/$item" "$DEST/$item"
  fi
done
# الدوال اللي نزلت من Supabase بـ pull-functions.sh (مو موجودة بالمستودع)
if [ -d "$DEST/functions-remote" ]; then cp -rn "$DEST/functions-remote/." "$DEST/functions/"; fi  # -n: ما نغطي على دوال المستودع
cd "$DEST"
if [ ! -f .env ]; then echo "ماكو .env. شغّل أول:  bash scripts/setup.sh https://marketing.hakrb.cc"; exit 1; fi
[ -f functions.env ] || { touch functions.env; chmod 600 functions.env; }
docker compose up -d --build
docker compose restart functions > /dev/null
docker compose ps
