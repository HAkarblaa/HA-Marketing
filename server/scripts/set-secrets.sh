#!/usr/bin/env bash
# يكتب مفاتيح دوال Edge Functions بملف functions.env (محمي 600) ويعيد تشغيل الدوال.
# كل سؤال: الصق القيمة ودوس Enter. إذا ما عندك القيمة أو تريد تخلي القديمة: دوس Enter بس.
# الاستخدام:  bash /opt/ha-marketing-independent/scripts/set-secrets.sh
set -euo pipefail
cd /opt/ha-marketing-independent
F=functions.env
touch "$F"; chmod 600 "$F"

get() { grep -m1 "^$1=" "$F" 2>/dev/null | sed -E "s/^$1='?//; s/'$//" || true; }
put() {
  local k="$1" v="$2"
  [ -n "$v" ] || return 0
  case "$v" in *"'"*) echo "❌ $k بيه علامة ' وما ينقبل"; return 0;; esac
  grep -v "^$k=" "$F" > "$F.tmp" || true
  printf "%s='%s'\n" "$k" "$v" >> "$F.tmp"
  mv "$F.tmp" "$F"; chmod 600 "$F"
}
status() { [ -n "$(get "$1")" ] && echo "(موجود، Enter حتى تخليه)" || echo "(فارغ)"; }
ask_secret() { local v; read -rsp "$2 $(status "$1"): " v; echo; put "$1" "$v"; }
ask_plain()  { local v; read -rp  "$2 $(status "$1"): " v; put "$1" "$v"; }

echo "===== 1) الذكاء الاصطناعي (OpenAI)"
echo "من platform.openai.com/api-keys"
ask_secret OPENAI_API_KEY "OPENAI_API_KEY"

echo; echo "===== 2) إشعارات التلفون (Firebase)"
echo "من Firebase: Project settings > Service accounts > Generate new private key"
echo "افتح الملف اللي ينزل بالـ Notepad، Ctrl+A وبعدين Ctrl+C، والصقه هنا."
echo "(ما راح يبين وانت تلصق. إذا ما تريد تغيّره: اكتب } ودوس Enter)"
json=""
# نطفي إظهار الكتابة طول اللصق (read -s لوحده يرجّع الإظهار بين سطر وسطر)
stty -echo 2>/dev/null || true
trap 'stty echo 2>/dev/null || true' EXIT
while IFS= read -r line; do
  json+="$line"$'\n'
  [ "$(printf '%s' "$line" | tr -d '[:space:]')" = "}" ] && break
done
stty echo 2>/dev/null || true
echo
if [ "$(printf '%s' "$json" | tr -d '[:space:]')" != "}" ]; then
  if out=$(printf '%s' "$json" | python3 -c '
import json,sys
d=json.load(sys.stdin)
print(d["project_id"]); print(d["client_email"]); print(d["private_key"].replace("\n","\\n"))'); then
    put FIREBASE_PROJECT_ID "$(sed -n 1p <<<"$out")"
    put FIREBASE_CLIENT_EMAIL "$(sed -n 2p <<<"$out")"
    put FIREBASE_PRIVATE_KEY "$(sed -n 3p <<<"$out")"
    echo "✅ Firebase: $(sed -n 1p <<<"$out")"
  else
    echo "❌ الملف مو صحيح. أعد السكربت والصقه كامل."
  fi
fi
unset json out

echo; echo "===== 3) توثيق الحساب بالواتساب (WhatsApp Business من Meta)"
ask_secret WHATSAPP_TOKEN "WHATSAPP_TOKEN"
ask_plain  WHATSAPP_PHONE_NUMBER_ID "WHATSAPP_PHONE_NUMBER_ID"

echo; read -rp "تستعمل Twilio لرسائل الواتساب؟ (y/N): " tw
if [ "${tw,,}" = "y" ]; then
  ask_plain  TWILIO_ACCOUNT_SID "TWILIO_ACCOUNT_SID"
  ask_plain  TWILIO_SID "TWILIO_SID (إذا ما تعرفه Enter)"
  ask_secret TWILIO_AUTH_TOKEN "TWILIO_AUTH_TOKEN"
  ask_plain  TWILIO_FROM "TWILIO_FROM"
  ask_plain  TWILIO_WHATSAPP_FROM "TWILIO_WHATSAPP_FROM"
  ask_plain  TWILIO_CONTENT_SID "TWILIO_CONTENT_SID"
fi
[ -n "$(get OTP_PEPPER)" ] || put OTP_PEPPER "$(openssl rand -hex 32)"

echo; echo "== تطبيق"
docker compose up -d functions > /dev/null 2>&1
docker compose restart functions > /dev/null
echo "المفاتيح المضبوطة (الأسماء بس):"
cut -d= -f1 "$F" | tr '\n' ' '; echo
echo "✅ خلصت"
