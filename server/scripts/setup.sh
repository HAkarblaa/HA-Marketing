#!/usr/bin/env bash
# يجهّز ملف .env بأسرار جديدة (مرة وحدة). يشتغل داخل /opt/ha-marketing-independent
# الاستخدام:  bash scripts/setup.sh https://marketing.hakrb.cc
set -euo pipefail
cd "$(dirname "$0")/.."
PUBLIC_URL="${1:?اكتب عنوان الموقع، مثل https://marketing.hakrb.cc}"
if [ -f .env ]; then echo ".env موجود، ما غيّرته. (إذا تريد تبدأ من جديد احذفه بنفسك)"; exit 0; fi

rand() { openssl rand -hex "$1"; }
b64url() { openssl base64 -A | tr '+/' '-_' | tr -d '='; }
jwt() {
  local payload="$1" header sig
  header=$(printf '{"alg":"HS256","typ":"JWT"}' | b64url)
  payload=$(printf '%s' "$payload" | b64url)
  sig=$(printf '%s.%s' "$header" "$payload" | openssl dgst -sha256 -hmac "$JWT_SECRET" -binary | b64url)
  printf '%s.%s.%s' "$header" "$payload" "$sig"
}

JWT_SECRET=$(rand 32)
now=$(date +%s); exp=$((now + 10 * 365 * 24 * 3600))
ANON_KEY=$(jwt "{\"role\":\"anon\",\"iss\":\"ha-marketing\",\"iat\":$now,\"exp\":$exp}")
SERVICE_ROLE_KEY=$(jwt "{\"role\":\"service_role\",\"iss\":\"ha-marketing\",\"iat\":$now,\"exp\":$exp}")

umask 077
cat > .env <<ENV
# أسرار HA-Marketing المستقل. لا تشاركها ولا ترفعها لـ GitHub.
PUBLIC_URL=$PUBLIC_URL
LEGACY_URLS=https://ubayrhtshgtgggxprrek.supabase.co
API_PORT=18007
HOST_UID=$(id -u)
HOST_GID=$(id -g)
DB_PASSWORD=$(rand 24)
AUTHENTICATOR_PASSWORD=$(rand 24)
JWT_SECRET=$JWT_SECRET
# مفتاح عام: هذا اللي ينحط بالموقع بدل مفتاح Supabase
ANON_KEY=$ANON_KEY
# سري: للسيرفر والدوال بس
SERVICE_ROLE_KEY=$SERVICE_ROLE_KEY

# أسرار الدوال (انقلها من Supabase: Edge Functions > Secrets)
OPENAI_API_KEY=
FIREBASE_PROJECT_ID=
FIREBASE_CLIENT_EMAIL=
FIREBASE_PRIVATE_KEY=
WHATSAPP_TOKEN=
WHATSAPP_PHONE_NUMBER_ID=
ENV
mkdir -p data/db data/storage data/deno backup
echo "✅ انسوى .env"
echo "المفتاح العام للموقع (ANON_KEY):"
echo "$ANON_KEY"
