# نقل HA-Marketing من Supabase إلى سيرفر كونتابو

هذا الشرح يخص **HA-Marketing بس**. باقي المشاريع ما انلمست.

## شنو اللي ينتقل

| الجزء | الحالة الحالية | بعد النقل |
|---|---|---|
| قاعدة البيانات (الجداول، الدوال، صلاحيات RLS) | `ubayrhtshgtgggxprrek.supabase.co` | Supabase على كونتابو |
| المستخدمين وكلمات السر | Supabase Auth | ينتقلون ويه القاعدة، وكلمات السر تبقى نفسها |
| الملفات والصور (Storage) | حوالي 17 حاوية: `shop-images` و`home-slider` و`study-materials`... | تنتقل بسكربت |
| Edge Functions | على Supabase | تنتقل لمجلد الدوال بكونتابو |
| Realtime (الدردشة والتحديث المباشر) | Supabase | يشتغل بكونتابو بدون شغل إضافي |
| Firebase (الإشعارات FCM) | Firebase | **يبقى مثل ما هو** |

> ملف `ha-generator.html` يحچي ويه قاعدة بيانات مشروع المولدات (`mjzbhaxahwvmtzssavpy`)، وما انلمس.

## الأدوات الجاهزة بمجلد `tools/contabo/`

| الملف | شغله |
|---|---|
| `export-from-supabase.sh` | ينزّل الأدوار والهيكل والبيانات من Supabase القديم |
| `import-to-contabo.sh` | يرجّع النسخة بقاعدة كونتابو |
| `migrate-storage.mjs` | ينقل كل الصور والملفات من الحاويات |
| `fix-stored-urls.sql` | يبدّل روابط الصور القديمة المخزونة داخل الجداول |
| `switch-backend.sh` | يبدّل العنوان والمفتاح بـ 146 ملف من ملفات الموقع بأمر واحد |

---

## الخطوات بالترتيب

### 0) إذا المشروع موقف (Paused) على Supabase
ادخل لوحة Supabase، افتح المشروع واضغط **Restore project**. بالخطة المجانية الاسترجاع ممكن خلال مدة محدودة من التوقيف (تقريباً 90 يوم). إذا ما ينفع الاسترجاع، نزّل آخر نسخة من **Database ← Backups** واستعملها بدل الخطوة 2.

### 1) جهّز Supabase على كونتابو
بنفس الطريقة اللي سوّيت بيها `dar` و`mahara` و`adam`:
1. سوّي نسخة Supabase جديدة لهذا المشروع، باستخدام Docker الرسمي لـ Supabase.
2. اربط النطاق، مثلاً `marketing.hakrb.cc`، وفعّل عليه SSL.
3. احفظ هاي القيم من ملف `.env` مالها: `ANON_KEY` و`SERVICE_ROLE_KEY` وكلمة سر Postgres.

### 2) نزّل القاعدة من Supabase القديم (على سيرفر كونتابو)
تحتاج رابط الاتصال من **Project Settings ← Database ← Connection string (Session pooler)**:
```bash
OLD_DB_URL='postgresql://postgres.ubayrhtshgtgggxprrek:كلمة_السر@aws-0-المنطقة.pooler.supabase.com:5432/postgres' bash tools/contabo/export-from-supabase.sh
```

### 3) رجّعها بقاعدة كونتابو
```bash
NEW_DB_URL='postgresql://postgres:كلمة_السر@127.0.0.1:5432/postgres' bash tools/contabo/import-to-contabo.sh ha-marketing-backup-التاريخ
```
بعدها افتح SQL Editor بكونتابو وشغّل ملف `tools/contabo/fix-stored-urls.sql`. إذا نطاقك غير `marketing.hakrb.cc`، عدّل السطر `new_url` بالملف قبل لا تشغّله.

### 4) انقل الصور والملفات
```bash
npm i @supabase/supabase-js
OLD_URL=https://ubayrhtshgtgggxprrek.supabase.co OLD_SERVICE_KEY=مفتاح_القديم \
NEW_URL=https://marketing.hakrb.cc NEW_SERVICE_KEY=مفتاح_الجديد \
node tools/contabo/migrate-storage.mjs
```
بالنهاية يطبعلك كم ملف انتقل وكم فشل.

### 5) انقل الـ Edge Functions
بنسخة Docker، كل دالة تنحط بمجلد `volumes/functions/اسم-الدالة/index.ts`:

| الملف بالمستودع | اسم الدالة |
|---|---|
| `EDGE-account-verification-index.ts` | `account-verification` |
| `EDGE-admin-reset-password-index.ts` | `admin-reset-password` |
| `EDGE-ai-assistant-index.ts` | `ai-assistant` |
| `EDGE-send-fcm-push-index.ts` | `send-fcm-push` |
| `EDGE-update-my-account-index.ts` | `update-my-account` |

⚠️ الموقع يستدعي أربع دوال **ما إلهن كود بالمستودع**: `ha-call-push` و`ha-chess` و`ha-ludo` و`ha-match-predictions`. نزّل كودهن من لوحة Supabase، من **Edge Functions**، قبل لا يتوقف المشروع نهائياً.

لا تنسى تنقل أسرار الدوال، مثل مفتاح الذكاء الاصطناعي ومفتاح Firebase، لملف `.env` بكونتابو.

### 6) إعدادات الدخول (Auth)
بملف `.env` بكونتابو:
- `SITE_URL` = رابط موقعك.
- `ADDITIONAL_REDIRECT_URLS` = نفس الروابط اللي جانت بـ Supabase.
- إعدادات SMTP إذا جنت ترسل إيميلات.

ملاحظة: مفتاح JWT بكونتابو يختلف عن القديم، فكل المستخدمين لازم يسجلون دخول مرة وحدة من جديد. كلمات السر تبقى نفسها.

### 7) بدّل عنوان الموقع
```bash
bash tools/contabo/switch-backend.sh https://marketing.hakrb.cc ANON_KEY_مال_كونتابو
```
هذا الأمر يبدّل العنوان القديم والمفتاح بكل ملفات الموقع. بعدها ارفع التغييرات لـ GitHub.

### 8) افحص
- تسجيل الدخول بحساب قديم.
- الصفحة الرئيسية والسلايدات والصور.
- إضافة طلب أو منتج.
- الدردشة (Realtime).
- المساعد الذكي (`ai-assistant`).
- لوحة الأدمن.

خلي مشروع Supabase القديم موجود لحد ما تتأكد إن كلشي يشتغل.

---

## شنو أحتاج منك حتى أكمل الخطوة 7 هنا
1. **النطاق الجديد**: هل هو `marketing.hakrb.cc` أو غيره؟
2. **الـ ANON_KEY** مال نسخة كونتابو. هذا مفتاح عام موجود بالموقع أصلاً، فعادي تدزه. أما **SERVICE_ROLE_KEY** وكلمات السر فلا تدزهن بالمحادثة أبداً.
