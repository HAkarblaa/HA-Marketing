#!/usr/bin/env bash
# يفعّل النسخ الاحتياطي اليومي (الساعة 4:17 فجراً بتوقيت السيرفر) ويسوي أول نسخة هسه.
set -euo pipefail
LINE='17 4 * * * bash /opt/ha-marketing-independent/scripts/backup.sh > /dev/null 2>> /opt/ha-marketing-independent/daily-backups/errors.log'
( crontab -l 2>/dev/null | grep -v 'ha-marketing-independent/scripts/backup.sh' || true; echo "$LINE" ) | crontab -
echo "✅ النسخ اليومي مفعّل:"; crontab -l | grep backup.sh
echo "== أول نسخة هسه"
bash /opt/ha-marketing-independent/scripts/backup.sh
ls -lh /opt/ha-marketing-independent/daily-backups
