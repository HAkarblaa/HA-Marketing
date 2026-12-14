#!/usr/bin/env bash
# يبدّل عنوان Supabase القديم ومفتاحه بعنوان سيرفر كونتابو بكل ملفات HA-Marketing.
# الاستخدام:  bash tools/contabo/switch-backend.sh https://marketing.hakrb.cc  ANON_KEY_الجديد
set -euo pipefail
NEW_URL="${1:?اكتب العنوان الجديد، مثل https://marketing.hakrb.cc}"
NEW_KEY="${2:?اكتب الـ ANON_KEY مال سيرفر كونتابو (مو service_role)}"
OLD_URL='https://ubayrhtshgtgggxprrek.supabase.co'
OLD_KEY='sb_publishable_p3108yoDkdJTLqVXhkvmBg_KVqe-1ll'
NEW_URL="${NEW_URL%/}"
cd "$(dirname "$0")/../.."
files=$(grep -rlIF -e "$OLD_URL" -e "$OLD_KEY" . --exclude-dir=.git --exclude-dir=tools || true)
[ -z "$files" ] && { echo "ماكو ملفات بيها العنوان القديم. يمكن انبدلت قبل."; exit 0; }
n=0
while IFS= read -r f; do
  OLD_URL="$OLD_URL" NEW_URL="$NEW_URL" OLD_KEY="$OLD_KEY" NEW_KEY="$NEW_KEY" \
    perl -pi -e 's/\Q$ENV{OLD_URL}\E/$ENV{NEW_URL}/g; s/\Q$ENV{OLD_KEY}\E/$ENV{NEW_KEY}/g' "$f"
  n=$((n+1))
done <<< "$files"
echo "انبدل العنوان والمفتاح بـ $n ملف."
left=$(grep -rlIF "$OLD_URL" . --exclude-dir=.git --exclude-dir=tools | wc -l || true)
echo "ملفات بقى بيها العنوان القديم: $left"
