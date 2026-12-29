#!/usr/bin/env bash
# يحفظ المفتاح السري لـ "أنا لست روبوت" (Cloudflare Turnstile) بـ .env ويعيد تشغيل خدمة الدخول.
# المفتاح ينكتب مخفي وما يطلع بالشاشة. لإطفاء الميزة: اضغط Enter بدون ما تكتب شي.
# الاستخدام:  bash /opt/ha-marketing-independent/scripts/set-turnstile.sh
set -euo pipefail
cd /opt/ha-marketing-independent
[ -f .env ] || { echo "❌ ماكو .env"; exit 1; }
read -r -s -p "الصق Secret Key مال Turnstile (ما راح يبين) ثم Enter: " key; echo
sed -i '/^TURNSTILE_SECRET=/d' .env
if [ -n "$key" ]; then
  case "$key" in 0x*) ;; *) echo "⚠️ المفتاح السري عادةً يبدي بـ 0x — تأكد إنك ما لصقت Site Key";; esac
  echo "TURNSTILE_SECRET=$key" >> .env
  echo "✅ انحفظ المفتاح"
else
  echo "ℹ️ انشال المفتاح: التحقق مطفي"
fi
chmod 600 .env
docker compose up -d api > /dev/null
echo "✅ خدمة الدخول اشتغلت من جديد"
