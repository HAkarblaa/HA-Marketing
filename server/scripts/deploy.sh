#!/usr/bin/env bash
# ينسخ ملفات الخادم من المستودع إلى /opt/ha-marketing-independent ويشغّلها.
# ما يمس: .env و data/ و backup/
# الاستخدام (من داخل المستودع):  bash server/scripts/deploy.sh
set -euo pipefail
SRC="$(cd "$(dirname "$0")/.." && pwd)"
DEST=/opt/ha-marketing-independent
[ -d "$DEST" ] || { sudo mkdir -p "$DEST"; sudo chown "$(id -u):$(id -g)" "$DEST"; }
for item in docker-compose.yml db api functions scripts README-AR.md; do
  [ -e "$SRC/$item" ] || continue
  rm -rf "${DEST:?}/$item"
  cp -r "$SRC/$item" "$DEST/$item"
done
cd "$DEST"
if [ ! -f .env ]; then echo "ماكو .env. شغّل أول:  bash scripts/setup.sh https://marketing.hakrb.cc"; exit 1; fi
docker compose up -d --build
docker compose ps
