#!/usr/bin/env bash
# يربط السيرفر بـ Contabo Object Storage ويفعّل النسخ الاحتياطي اليومي لكل المشاريع.
# الاستخدام:  sudo bash ~/hakrb/ha-marketing/server/server-backup/setup-offsite.sh
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "شغّله بـ sudo"; exit 1; }
SRC="$(cd "$(dirname "$0")" && pwd)"
B=/opt/server-backup
mkdir -p "$B/rclone"; chmod 700 "$B" "$B/rclone"
cp "$SRC/backup-all.sh" "$B/backup-all.sh"; chmod 700 "$B/backup-all.sh"

echo "من my.contabo.com > Object Storage: انسخ الـ S3 URL والمفاتيح (S3 Credentials)"
read -rp "S3 URL (مثل https://eu2.contabostorage.com): " EP
read -rp "Access Key: " AK
read -rsp "Secret Key (ما يبين): " SK; echo
read -rp "اسم الـ Bucket [hakrb-backups]: " BUCKET; BUCKET="${BUCKET:-hakrb-backups}"
read -rp "كم يوم نحتفظ بالنسخ [30]: " KEEP; KEEP="${KEEP:-30}"
EP="${EP%/}"; case "$EP" in http*) ;; *) EP="https://$EP";; esac

umask 077
cat > "$B/rclone/rclone.conf" <<CONF
[contabo]
type = s3
provider = Ceph
endpoint = $EP
access_key_id = $AK
secret_access_key = $SK
acl = private
CONF
unset SK
printf 'BUCKET=%q\nKEEP_DAYS=%q\n' "$BUCKET" "$KEEP" > "$B/settings"

rc() { docker run --rm -v "$B/rclone:/config/rclone" rclone/rclone "$@"; }
echo "== فحص الاتصال"
rc mkdir "contabo:$BUCKET" 2>/dev/null || true
if ! rc lsd "contabo:$BUCKET" > /dev/null; then
  echo "❌ ما كدرت أوصل. تأكد من الـ URL والمفاتيح واسم الـ Bucket، وأعد السكربت."; exit 1
fi
echo "✅ الاتصال بـ Contabo تمام"

LINE="17 4 * * * bash $B/backup-all.sh > /dev/null 2>> $B/errors.log"
( crontab -l 2>/dev/null | grep -v 'backup-all.sh' || true; echo "$LINE" ) | crontab -
echo "✅ النسخ اليومي مفعّل (كل يوم 4:17 فجراً)"

echo "== أول نسخة هسه (ممكن تاخذ دقايق)"
bash "$B/backup-all.sh"
echo; echo "== اللي موجود بـ Contabo:"
rc lsl "contabo:$BUCKET" | tail -15
