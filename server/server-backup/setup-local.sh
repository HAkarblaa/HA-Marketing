#!/usr/bin/env bash
# نسخ احتياطي يومي لكل السيرفر، محفوظ بالسيرفر نفسه، لحد ما يجهز Contabo Object Storage.
# الاستخدام:  sudo bash ~/hakrb/ha-marketing/server/server-backup/setup-local.sh
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "شغّله بـ sudo"; exit 1; }
SRC="$(cd "$(dirname "$0")" && pwd)"
B=/opt/server-backup
mkdir -p "$B"; chmod 700 "$B"
cp "$SRC/backup-all.sh" "$B/backup-all.sh"; chmod 700 "$B/backup-all.sh"
LINE="17 4 * * * bash $B/backup-all.sh > /dev/null 2>> $B/errors.log"
( crontab -l 2>/dev/null | grep -v 'backup-all.sh' || true; echo "$LINE" ) | crontab -
echo "✅ النسخ اليومي مفعّل (كل يوم 4:17 فجراً، يحتفظ بآخر 7 بالسيرفر)"
echo "== أول نسخة هسه"
bash "$B/backup-all.sh"
