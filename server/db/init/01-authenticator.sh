#!/bin/bash
# يحط كلمة سر دور authenticator (اللي يستعمله PostgREST) من ملف .env
set -euo pipefail
psql -v ON_ERROR_STOP=1 -v pw="$AUTHENTICATOR_PASSWORD" --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<'SQL'
alter role authenticator with login password :'pw';
SQL
