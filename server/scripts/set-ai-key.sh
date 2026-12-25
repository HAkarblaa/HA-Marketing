#!/usr/bin/env bash
# يحفظ مفتاح Claude (Anthropic) لأدوات الدراسة (التلخيص والترجمة والأسئلة وبطاقات الحفظ) ويعيد تشغيل الدوال.
# الاستخدام:  bash /opt/ha-marketing-independent/scripts/set-ai-key.sh
set -euo pipefail
cd /opt/ha-marketing-independent
F=functions.env
touch "$F"; chmod 600 "$F"
put() {
  local k="$1" v="$2"
  [ -n "$v" ] || return 0
  case "$v" in *"'"*) echo "❌ $k بيه علامة ' وما ينقبل"; return 0;; esac
  grep -v "^$k=" "$F" > "$F.tmp" || true
  printf "%s='%s'\n" "$k" "$v" >> "$F.tmp"
  mv "$F.tmp" "$F"; chmod 600 "$F"
}
echo "المفتاح من console.anthropic.com > API Keys (يبدي بـ sk-ant-)"
read -rsp "ANTHROPIC_API_KEY (ما يبين وانت تلصق، Enter حتى تخلي القديم): " K; echo
case "$K" in ""|sk-ant-*) ;; *) echo "⚠️ المفتاح ما يبدي بـ sk-ant-، تأكد منه";; esac
put ANTHROPIC_API_KEY "$K"; unset K
echo
echo "الموديل:"
echo "  1) claude-opus-5-6  (الأقوى، الافتراضي)"
echo "  2) claude-haiku-5-5 (أرخص بهواية، كافي للتلخيص والترجمة)"
read -rp "اختار 1 أو 2 [1]: " M
case "${M:-1}" in 2) put ANTHROPIC_MODEL claude-haiku-5-5;; *) put ANTHROPIC_MODEL claude-opus-5-6;; esac
docker compose restart functions > /dev/null
echo "✅ انحفظ. الموديل: $(grep -m1 '^ANTHROPIC_MODEL=' "$F" | cut -d= -f2)"
