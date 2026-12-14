#!/usr/bin/env bash
# ينقل آخر نسخة من بيانات Supabase للسيرفر الجديد، قبل تحويل الموقع الحي مباشرة.
# القاعدة الجديدة الحالية ما تنمسح: تنحفظ باسم data/db.old-<الوقت>.
# الاستخدام:  bash ~/hakrb/ha-marketing/server/scripts/resync.sh
set -euo pipefail
REPO="$(cd "$(dirname "$0")/../.." && pwd)"
BASE=/opt/ha-marketing-independent

echo "تحتاج 3 أشياء من لوحة Supabase (نفس اللي استعملتها قبل):"
read -rp "1) Host (Session pooler): " PGHOST
read -rsp "2) كلمة سر قاعدة البيانات: " PGPASSWORD; echo
read -rsp "3) المفتاح السري (secret): " OLD_SERVICE_KEY; echo
export PGHOST PGPASSWORD OLD_SERVICE_KEY

echo; echo "===== أ) تنزيل آخر نسخة من Supabase"
bash "$REPO/tools/contabo/phase1-export.sh"
bash "$REPO/server/scripts/export-extras.sh"
unset PGPASSWORD

echo; echo "===== ب) نحفظ القاعدة القديمة على جنب ونبدي بقاعدة فارغة"
cd "$BASE"
docker compose stop
OLD="data/db.old-$(date +%F-%H%M)"
sudo mv data/db "$OLD"
echo "القاعدة السابقة انحفظت بـ $BASE/$OLD"
docker compose up -d
echo -n "ننتظر القاعدة الجديدة تجهز"
for i in $(seq 1 90); do
  if docker compose exec -T db pg_isready -q -h 127.0.0.1 -U postgres 2>/dev/null; then break; fi
  echo -n "."; sleep 2
done; echo

echo; echo "===== ج) الاستيراد"
bash "$BASE/scripts/import.sh"
bash "$BASE/scripts/verify-counts.sh"

echo; echo "===== د) الصور والملفات"
bash "$BASE/scripts/pull-storage.sh"
unset OLD_SERVICE_KEY

echo; echo "✅ خلصت المزامنة. صوّر الناتج ودزه لـ Claude."
