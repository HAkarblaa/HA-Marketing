#!/usr/bin/env bash
# ينزّل كود دوال Edge Functions من Supabase للسيرفر، ويضيف الدوال اللي مو موجودة بالمستودع.
# يحتاج Access Token شخصي من: supabase.com/dashboard/account/tokens  (ينكتب هنا وما ينحفظ)
# الاستخدام:  bash ~/hakrb/ha-marketing/server/scripts/pull-functions.sh
set -euo pipefail
REF=ubayrhtshgtgggxprrek
REPO="$(cd "$(dirname "$0")/../.." && pwd)"
BASE=/opt/ha-marketing-independent
DL="$BASE/functions-remote"

read -rsp "Supabase Access Token: " SUPABASE_ACCESS_TOKEN; echo
export SUPABASE_ACCESS_TOKEN
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

echo "== تنزيل الدوال من Supabase"
docker run --rm -e SUPABASE_ACCESS_TOKEN -e HOME=/tmp --user "$(id -u):$(id -g)" \
  -v "$TMP":/w -w /w node:22-alpine \
  npx -y supabase@3.6.0 functions download --remote="$REF" --use-api --yes
unset SUPABASE_ACCESS_TOKEN

[ -d "$TMP/supabase/functions" ] || { echo "❌ ما نزلت دوال"; exit 1; }
mkdir -p "$DL"
for d in "$TMP"/supabase/functions/*/; do
  name="$(basename "$d")"
  [ "$name" = "_shared" ] && { rm -rf "$DL/_shared"; cp -r "$d" "$DL/_shared"; continue; }
  if [ -d "$REPO/server/functions/$name" ]; then
    echo "   $name : موجودة بالمستودع، نخليها"
  else
    rm -rf "${DL:?}/$name"; cp -r "$d" "$DL/$name"
    echo "✅ $name : انضافت"
  fi
done

echo "== تطبيق"
bash "$REPO/server/scripts/deploy.sh" > /dev/null
sleep 8
cd "$BASE"
echo "== الدوال اللي اشتغلت:"
docker compose logs --since 30s functions 2>&1 | grep -E "loaded|failed|no Deno" | sed 's/^[^|]*| //'
echo "== المفاتيح اللي تحتاجها الدوال الجديدة (أسماء بس):"
grep -rhoE "Deno\.env\.get\(['\"][A-Z0-9_]+['\"]\)" "$DL" 2>/dev/null | grep -oE "[A-Z0-9_]{3,}" | sort -u | tr '\n' ' '; echo
