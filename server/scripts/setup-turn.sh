#!/usr/bin/env bash
# يجهّز خادم TURN لصوت الألعاب والمكالمات. ينعاد بأمان: ما يغيّر الرمز السري إذا موجود.
# الاستخدام (بعد deploy.sh):  bash /opt/ha-marketing-independent/scripts/setup-turn.sh
set -euo pipefail
cd /opt/ha-marketing-independent
[ -f .env ] || { echo "❌ ماكو .env"; exit 1; }

# 1) الرمز السري: يتولّد هنا ويبقى بـ .env بس
if ! grep -q '^TURN_SECRET=.\+' .env; then
  sed -i '/^TURN_SECRET=/d' .env
  echo "TURN_SECRET=$(openssl rand -hex 32)" >> .env
  echo "✅ انصنع رمز TURN سري جديد"
else
  echo "✅ رمز TURN موجود"
fi

# 2) عنوان السيرفر العام
ip_now="$(ip -4 route get 1.1.1.1 2>/dev/null | awk '{for(i=1;i<NF;i++) if($i=="src") print $(i+1)}' || true)"
[ -n "$ip_now" ] || ip_now="$(hostname -I | awk '{print $1}')"
[ -n "$ip_now" ] || { echo "❌ ما لكيت عنوان السيرفر"; exit 1; }
sed -i '/^TURN_PUBLIC_IP=/d' .env
echo "TURN_PUBLIC_IP=$ip_now" >> .env
chmod 600 .env
echo "✅ عنوان السيرفر: $ip_now"

# 3) الجدار الناري (إذا ufw شغّال)
if command -v ufw >/dev/null && sudo ufw status | grep -q "Status: active"; then
  sudo ufw allow 3478/udp comment 'HA TURN' >/dev/null
  sudo ufw allow 3478/tcp comment 'HA TURN' >/dev/null
  sudo ufw allow 49160:49260/udp comment 'HA TURN relay' >/dev/null
  echo "✅ انفتحت منافذ TURN بالجدار الناري"
else
  echo "ℹ️ ufw مو شغّال، ما احتاج أفتح منافذ"
fi

# 4) تشغيل
docker compose up -d turn functions
sleep 3

# 5) فحص
echo; echo "== حالة الخادم"
docker compose ps turn
docker compose logs --tail 8 turn
echo; echo "== المنافذ"
ss -lun | grep -q ":3478 " && echo "✅ 3478/UDP شغّال" || echo "❌ 3478/UDP مو شغّال"
ss -ltn | grep -q ":3478 " && echo "✅ 3478/TCP شغّال" || echo "❌ 3478/TCP مو شغّال"
echo; echo "== الاسم turn.hakrb.cc"
dns="$(getent ahostsv4 turn.hakrb.cc | awk 'NR==1{print $1}')"
if [ "$dns" = "$ip_now" ]; then echo "✅ يأشر على السيرفر"; else echo "❌ يأشر على: ${dns:-ماكو} (لازم $ip_now). ضيف سجل A بـ Spaceship"; fi
echo; echo "✅ خلصت"
