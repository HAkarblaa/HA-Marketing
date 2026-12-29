#!/usr/bin/env bash
# يربط أدوات الدراسة بالذكاء الاصطناعي الشغّال على نفس السيرفر (Ollama أو أي خادم متوافق ويا OpenAI).
# الاستخدام:  bash /opt/ha-marketing-independent/scripts/set-local-ai.sh
set -uo pipefail
cd /opt/ha-marketing-independent
F=functions.env; touch "$F"; chmod 600 "$F"
put() { grep -v "^$1=" "$F" > "$F.tmp" || true; [ -n "$2" ] && printf "%s='%s'\n" "$1" "$2" >> "$F.tmp"; mv "$F.tmp" "$F"; chmod 600 "$F"; }

echo "== حاويات الذكاء الاصطناعي الشغّالة"
docker ps --format '{{.Names}}  {{.Image}}  {{.Ports}}' | grep -iE 'ollama|llama|vllm|localai|text-gen|lmstudio|webui|ai' || echo "  (ما لكيت حاوية اسمها يدل على ذكاء)"

echo; echo "== أفحص المنافذ المعروفة"
FOUND=()
for port in 11434 8000 8080 5000 1234 3000 7860 8001 8081; do
  for path in /v1/models /api/tags; do
    out=$(curl -s -m 3 "http://127.0.0.1:$port$path" 2>/dev/null) || continue
    case "$out" in *'"models"'*|*'"data"'*)
      models=$(printf '%s' "$out" | grep -oE '"(id|name|model)":"[^"]+"' | cut -d'"' -f4 | sort -u | head -8 | tr '\n' ' ')
      echo "  ✅ منفذ $port ($path): $models"; FOUND+=("$port"); break;;
    esac
  done
done
[ ${#FOUND[@]} -gt 0 ] || { echo "  ❌ ما لكيت ذكاء يجاوب على السيرفر. دز صورة هالشاشة لـ Claude."; exit 1; }

echo
read -rp "رقم المنفذ [${FOUND[0]}]: " PORT; PORT="${PORT:-${FOUND[0]}}"
read -rp "اسم الموديل (من القائمة فوك): " MODEL
[ -n "$MODEL" ] || { echo "❌ لازم تكتب اسم الموديل"; exit 1; }
read -rsp "مفتاح الخادم إذا يحتاج (Enter إذا ما يحتاج، ما يبين): " KEY; echo

put AI_BASE_URL "http://host.docker.internal:$PORT/v1"
put AI_MODEL "$MODEL"
put AI_API_KEY "$KEY"; unset KEY
docker compose up -d functions > /dev/null
sleep 4
echo "== تجربة من داخل الدوال"
if docker compose exec -T functions deno eval "const r=await fetch('http://host.docker.internal:$PORT/v1/models',{signal:AbortSignal.timeout(8000)});console.log(r.status)" 2>/dev/null | grep -q 200; then
  echo "✅ الدوال توصل للذكاء المحلي. الموديل: $MODEL"
else
  echo "⚠️ الدوال ما وصلت للمنفذ $PORT. إذا هو Ollama شغّله على كل العناوين (OLLAMA_HOST=0.0.0.0) وأعد السكربت، أو دز صورة الشاشة لـ Claude."
fi
