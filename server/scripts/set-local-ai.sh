#!/usr/bin/env bash
# يربط أدوات الدراسة بالذكاء الاصطناعي الشغّال على نفس السيرفر (حاوية Ollama، أو أي خادم متوافق ويا OpenAI).
# الاستخدام:  bash /opt/ha-marketing-independent/scripts/set-local-ai.sh [اسم الموديل]
#   مثال:      bash .../set-local-ai.sh qwen2.5:3b   (بدون أسئلة)
set -uo pipefail
cd /opt/ha-marketing-independent
F=functions.env; touch "$F"; chmod 600 "$F"
put() { grep -v "^$1=" "$F" > "$F.tmp" || true; [ -n "$2" ] && printf "%s='%s'\n" "$1" "$2" >> "$F.tmp"; mv "$F.tmp" "$F"; chmod 600 "$F"; }

# 1) حاوية Ollama (أول وحدة نلكاها)
C=$(docker ps --format '{{.Names}} {{.Image}}' | awk '$2 ~ /ollama/ {print $1; exit}')
if [ -n "$C" ]; then
  NET=$(docker inspect -f '{{range $k,$v := .NetworkSettings.Networks}}{{$k}} {{end}}' "$C" | awk '{print $1}')
  echo "✅ Ollama: $C  (الشبكة: $NET)"
  echo "== الموديلات المنزّلة:"
  docker exec "$C" ollama list 2>/dev/null || true
  DEF=$(docker exec "$C" ollama list 2>/dev/null | awk 'NR==2{print $1}')
  if [ -n "${1:-}" ]; then MODEL="$1"; else read -rp "اسم الموديل [$DEF]: " MODEL; MODEL="${MODEL:-$DEF}"; fi
  docker exec "$C" ollama list 2>/dev/null | awk 'NR>1{print $1}' | grep -qx "$MODEL" || { echo "❌ الموديل $MODEL مو منزّل"; exit 1; }
  [ -n "$MODEL" ] || { echo "❌ ماكو موديل منزّل. نزّل واحد مثل: docker exec $C ollama pull qwen2.5:7b"; exit 1; }
  # الدوال تنضم لشبكة Ollama (ملف override يبقى حتى بعد deploy.sh)
  cat > docker-compose.override.yml <<YML
# انصنع بـ scripts/set-local-ai.sh: الدوال توصل لحاوية الذكاء المحلي
services:
  functions:
    networks: [default, localai]
networks:
  localai:
    external: true
    name: $NET
YML
  BASE="http://$C:11434/v1"
else
  echo "ما لكيت حاوية Ollama. أفحص المنافذ على السيرفر..."
  for port in 11434 8000 8080 5000 1234; do
    curl -s -m 3 "http://127.0.0.1:$port/v1/models" | grep -q '"data"' && { BASE="http://host.docker.internal:$port/v1"; echo "✅ لكيت خادم على $port"; break; }
  done
  [ -n "${BASE:-}" ] || { echo "❌ ما لكيت ذكاء يجاوب. دز صورة الشاشة لـ Claude."; exit 1; }
  read -rp "اسم الموديل: " MODEL
fi

put AI_BASE_URL "$BASE"
put AI_MODEL "$MODEL"
put AI_TIMEOUT_MS "240000"
docker compose up -d functions > /dev/null
sleep 5
echo "== تجربة سؤال صغير (ممكن ياخذ دقيقة أول مرة)..."
ANS=$(docker compose exec -T functions deno eval "
const r=await fetch('$BASE/chat/completions',{method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(240000),
 body:JSON.stringify({model:'$MODEL',stream:false,messages:[{role:'user',content:'جاوب بكلمة وحدة: شنو عاصمة العراق؟'}]})});
const j=await r.json();console.log(r.status, (j.choices?.[0]?.message?.content||JSON.stringify(j)).slice(0,120));" 2>&1 | tail -1)
echo "$ANS"
case "$ANS" in 200*) echo "✅ الذكاء المحلي شغّال ويا أدوات الدراسة. الموديل: $MODEL";;
  *) echo "⚠️ ما اشتغل. دز صورة هالشاشة لـ Claude.";; esac
