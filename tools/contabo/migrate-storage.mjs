// ينقل كل ملفات Storage (الصور والمرفقات) من Supabase القديم إلى كونتابو.
// يشتغل على السيرفر:  npm i @supabase/supabase-js  ثم:
// OLD_URL=https://ubayrhtshgtgggxprrek.supabase.co OLD_SERVICE_KEY=... NEW_URL=https://marketing.hakrb.cc NEW_SERVICE_KEY=... node migrate-storage.mjs
import { createClient } from '@supabase/supabase-js';
const need = (k) => { const v = process.env[k]; if (!v) { console.error('ناقص: ' + k); process.exit(1); } return v; };
const oldDb = createClient(need('OLD_URL'), need('OLD_SERVICE_KEY'), { auth: { persistSession: false } });
const newDb = createClient(need('NEW_URL'), need('NEW_SERVICE_KEY'), { auth: { persistSession: false } });

async function listAll(bucket, prefix = '') {
  const out = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await oldDb.storage.from(bucket).list(prefix, { limit: 1000, offset });
    if (error) throw error;
    for (const item of data) {
      const path = prefix ? `${prefix}/${item.name}` : item.name;
      if (item.id === null) out.push(...await listAll(bucket, path)); // مجلد
      else out.push(path);
    }
    if (data.length < 1000) return out;
  }
}

const { data: buckets, error } = await oldDb.storage.listBuckets();
if (error) throw error;
let copied = 0, failed = 0;
for (const b of buckets) {
  const made = await newDb.storage.createBucket(b.id, { public: b.public, fileSizeLimit: b.file_size_limit ?? undefined, allowedMimeTypes: b.allowed_mime_types ?? undefined });
  if (made.error && !/exist/i.test(made.error.message)) throw made.error;
  const files = await listAll(b.id);
  console.log(`${b.id}: ${files.length} ملف`);
  for (const path of files) {
    const dl = await oldDb.storage.from(b.id).download(path);
    if (dl.error) { failed++; console.error('فشل تنزيل', b.id, path, dl.error.message); continue; }
    const up = await newDb.storage.from(b.id).upload(path, dl.data, { upsert: true, contentType: dl.data.type || undefined });
    if (up.error) { failed++; console.error('فشل رفع', b.id, path, up.error.message); continue; }
    copied++;
  }
}
console.log(`انتهى: ${copied} ملف انتقل، ${failed} فشل.`);
