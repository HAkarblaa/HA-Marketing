#!/usr/bin/env bash
# المرحلة 1-ب: ينزّل من Supabase الأشياء اللي برّا مخطط public:
# صلاحيات الملفات (storage policies)، الـ triggers على جداول auth/storage، وجداول الوقت الحقيقي.
# الاستخدام:  bash server/scripts/export-extras.sh
set -euo pipefail
REF=ubayrhtshgtgggxprrek
OUT="$(ls -td /opt/ha-marketing-independent/backup/*/ | head -1)"
OUT="${OUT%/}"
echo "يحفظ بـ: $OUT"
[ -n "${PGHOST:-}" ] || read -rp "Host (نفس اللي استعملته قبل): " PGHOST
[ -n "${PGPASSWORD:-}" ] || { read -rsp "كلمة سر قاعدة البيانات: " PGPASSWORD; echo; }
export PGHOST PGPASSWORD PGUSER="postgres.$REF" PGPORT=5432 PGDATABASE=postgres PGSSLMODE=require
q() {
  docker run --rm -i --network host --user "$(id -u):$(id -g)" \
    -e PGHOST -e PGPASSWORD -e PGUSER -e PGPORT -e PGDATABASE -e PGSSLMODE postgres:17 \
    psql -qAt -v ON_ERROR_STOP=1 -c "set search_path = ''" -c "$1"
}
{
  echo "-- صلاحيات storage و auth"
  q "select format('drop policy if exists %I on %I.%I; create policy %I on %I.%I as %s for %s to %s%s%s;',
       policyname, schemaname, tablename, policyname, schemaname, tablename, permissive, cmd,
       array_to_string(array(select case when r = 'public' then 'public' else quote_ident(r) end from unnest(roles) r), ', '),
       case when qual is not null then ' using (' || qual || ')' else '' end,
       case when with_check is not null then ' with check (' || with_check || ')' else '' end)
     from pg_catalog.pg_policies where schemaname in ('storage', 'auth') order by schemaname, tablename, policyname"
  echo "-- triggers على جداول auth و storage"
  q "select pg_catalog.pg_get_triggerdef(t.oid) || ';'
     from pg_catalog.pg_trigger t
     join pg_catalog.pg_class c on c.oid = t.tgrelid join pg_catalog.pg_namespace n on n.oid = c.relnamespace
     join pg_catalog.pg_proc p on p.oid = t.tgfoid join pg_catalog.pg_namespace pn on pn.oid = p.pronamespace
     where not t.tgisinternal and n.nspname in ('auth', 'storage') and pn.nspname not in ('auth', 'storage', 'extensions')"
  echo "-- جداول الوقت الحقيقي"
  q "select format('select realtime.enable(%L);', format('%I.%I', schemaname, tablename))
     from pg_catalog.pg_publication_tables where pubname = 'supabase_realtime' order by 1"
} > "$OUT/extras.sql"
q "select jobname || ' | ' || schedule || ' | ' || command from cron.job" > "$OUT/cron-jobs.txt" 2>/dev/null || echo "(ماكو pg_cron)" > "$OUT/cron-jobs.txt"
chmod 600 "$OUT/extras.sql" "$OUT/cron-jobs.txt"
echo "✅ خلصت"
grep -c '^drop policy' "$OUT/extras.sql" | xargs echo "عدد صلاحيات الملفات:" || true
grep -c '^CREATE TRIGGER' "$OUT/extras.sql" | xargs echo "عدد الـ triggers:" || true
grep -c 'realtime.enable' "$OUT/extras.sql" | xargs echo "جداول الوقت الحقيقي:" || true
echo "مهام مجدولة:"; cat "$OUT/cron-jobs.txt"
