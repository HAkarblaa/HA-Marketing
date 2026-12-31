-- 2026-12-31: ملفات الدراسة للعرض بس داخل التطبيق
-- * الـ bucket «study-materials» يصير خاص: الروابط العامة القديمة توقف (ما تنفع للمشاركة أو التحميل).
-- * المستخدم المسجّل يكدر يفتح الملف عن طريق رابط مؤقت (دقيقتين) من صفحة study-view.html بس.
-- * الأدمن يرفع مثل قبل.
begin;

update storage.buckets set public = false where id = 'study-materials';

drop policy if exists study_materials_signed_read on storage.objects;
create policy study_materials_signed_read on storage.objects for select to authenticated
  using (bucket_id = 'study-materials');

commit;
