# خادم HA-Marketing المستقل

يشتغل بدون Supabase، بنفس أسلوب dar وmahara: قاعدة Postgres خاصة، وPostgREST، وخدمة API صغيرة.
الموقع يبقى يستعمل مكتبة supabase-js مثل ما هو، وبس يتبدّل العنوان والمفتاح.

## الأجزاء

| الحاوية | شغلها |
|---|---|
| `db` | Postgres 17: الجداول والدوال وقواعد الحماية RLS، ويه المستخدمين وكلمات سرهم |
| `rest` | PostgREST: يخدم الجداول والدوال (`/rest/v1`) |
| `api` | الدخول (`/auth/v1`)، الملفات (`/storage/v1`)، الوقت الحقيقي (`/realtime/v1`)، وبديل pg_net |
| `functions` | Deno: الدوال (`/functions/v1`) |

المنفذ المحلي `18007`، وCaddy يربطه بـ `marketing.hakrb.cc`.

## الخطوات على السيرفر (بالترتيب)

كل الأوامر بمستخدم `claude`، والمستودع موجود بـ `~/hakrb/ha-marketing`.

**0. حدّث المستودع:**
```bash
cd ~/hakrb/ha-marketing && git pull
```

**1. نزّل الإضافات من Supabase** (صلاحيات الملفات والـ triggers وجداول الوقت الحقيقي). يطلب الـ host وكلمة سر القاعدة:
```bash
bash ~/hakrb/ha-marketing/server/scripts/export-extras.sh
```

**2. انسخ الخادم وسوّي الأسرار:**
```bash
bash ~/hakrb/ha-marketing/server/scripts/deploy.sh
```
أول مرة يگلك ماكو `.env`. شغّل:
```bash
bash /opt/ha-marketing-independent/scripts/setup.sh https://marketing.hakrb.cc
```
وبعدها `deploy.sh` مرة ثانية. يطبعلك **ANON_KEY**، وهذا المفتاح العام اللي ينحط بالموقع.

**3. حمّل البيانات** (مرة وحدة):
```bash
bash /opt/ha-marketing-independent/scripts/import.sh
```

**4. انقل الصور والملفات.** يطلب المفتاح السري القديم من Supabase:
```bash
bash /opt/ha-marketing-independent/scripts/pull-storage.sh
```

**5. أسرار الدوال:** افتح `/opt/ha-marketing-independent/.env` وعبّي `OPENAI_API_KEY` و`FIREBASE_*` و`WHATSAPP_*` من Supabase (Edge Functions ← Secrets)، وبعدها:
```bash
cd /opt/ha-marketing-independent && docker compose up -d
```

**6. النطاق:** ضيف محتوى `scripts/caddy-snippet.txt` لـ `/etc/caddy/Caddyfile`، وسوّي DNS لـ `marketing.hakrb.cc` يأشر على السيرفر، وبعدها:
```bash
sudo systemctl reload caddy
```

**7. افحص:**
```bash
curl -s https://marketing.hakrb.cc/health
```

## خادم TURN (صوت الألعاب والمكالمات)

يوصّل الصوت لما الاتصال المباشر بين موبايلين ما يمشي (خصوصاً على بيانات الموبايل).
- الحاوية `turn` (coturn)، الإعداد بـ `turn/turnserver.conf`، والمنافذ 3478 (UDP/TCP) و49160-49260 (UDP).
- الدالة `turn-credentials` تعطي المستخدم المسجّل كلمة سر مؤقتة (12 ساعة).
- الرمز السري `TURN_SECRET` يتولّد على السيرفر بـ `.env` وما ينرفع لـ GitHub.
- ممنوع يوصل لعناوين داخلية (Docker وباقي المشاريع).

يحتاج سجل DNS نوع A: `turn.hakrb.cc` → عنوان السيرفر. بعدها:
```bash
bash /opt/ha-marketing-independent/scripts/setup-turn.sh
```

## المراسلة والاتصال (الرسائل)

جداول `ha_chat_*` (محادثات، مجموعات، قنوات، دعم، مكالمات) ودالة الإشعارات `ha-chat-push`.
- الملف: `db/migrations/2026-12-20-ha-chat.sql` (ينعاد بأمان).
- ملفات المحادثات بمخزن خاص `ha-chat`، ما يفتحها غير أعضاء المحادثة.
- إشعار التلفون يطلع تلقائياً من القاعدة لكل رسالة/مكالمة (الدالة ترفض أي طلب من المتصفح).

التطبيق على السيرفر (بعد `deploy.sh`):
```bash
cd /opt/ha-marketing-independent && docker compose exec -T db psql -U postgres -d postgres -v ON_ERROR_STOP=1 -f /platform/migrations/2026-12-20-ha-chat.sql
```

### رنين المكالمات بالتطبيق (2026-12-21)
- `db/migrations/2026-12-21-ha-chat-native-calls.sql`: يبلّغ التطبيق يوقف الرنين لمن الشخص يرد/يرفض/تفوته المكالمة، ويضيف `ha_chat_call_decline_native` (زر الرفض بشاشة المكالمة).
- `ha-chat-push` و`send-fcm-push`: أجهزة الأندرويد توصلها رسالة بيانات فقط، والتطبيق (نسخة 1.5.3 فما فوق) يبني الإشعار: رنين بشاشة كاملة للمكالمات، وإشعارات منبثقة للرسائل.
```bash
cd /opt/ha-marketing-independent && docker compose exec -T db psql -U postgres -d postgres -v ON_ERROR_STOP=1 -f /platform/migrations/2026-12-21-ha-chat-native-calls.sql
```

### الصورة الشخصية (2026-12-21)
- `db/migrations/2026-12-21-avatars.sql`: مخزن `avatars` (عام للقراءة، كل شخص يرفع بمجلده بس) ودالة `ha_set_my_avatar`.
```bash
cd /opt/ha-marketing-independent && docker compose exec -T db psql -U postgres -d postgres -v ON_ERROR_STOP=1 -f /platform/migrations/2026-12-21-avatars.sql
```

### ميزات الرسائل الجديدة (2026-12-22)
- `db/migrations/2026-12-22-ha-chat-plus.sql`: علامات «وصلت»، تفاعلات، رسائل تختفي، موقع مباشر، تحدي XO، نقاط ومستويات، نبذة وآخر ظهور، ستوري، قناة `ha_official`، إشعارات مجدولة، كروب لكل صف.
- دالة `ha-chat-transcribe` (الصوت لنص) تحتاج `OPENAI_API_KEY` بـ `functions.env`.
```bash
cd /opt/ha-marketing-independent && docker compose exec -T db psql -U postgres -d postgres -v ON_ERROR_STOP=1 -f /platform/migrations/2026-12-22-ha-chat-plus.sql
```

### المتابعة والخصوصية (2026-12-23)
- `db/migrations/2026-12-23-social.sql`: المتابعة، إخفاء الرقم، طلبات المراسلة، قائمة المحظورين.
```bash
cd /opt/ha-marketing-independent && docker compose exec -T db psql -U postgres -d postgres -v ON_ERROR_STOP=1 -f /platform/migrations/2026-12-23-social.sql
```

### ساحة الألعاب ولودو/شطرنج أونلاين (2026-12-24)
- `db/migrations/2026-12-24-games-lobby.sql`: لعب سريع (`ha_game_queue`) وأفضل اللاعبين.
- دالتين `ha-ludo` و`ha-chess`: يتأكدن من الحركة بقواعد اللعبة (النرد من السيرفر) ويحفظن عن طريق `ha_ludo_server` / `ha_chess_server` (أمر `commit`).

### البلاغات والإحصائيات والهدايا (2026-12-25)
- `db/migrations/2026-12-25-reports-stats-gifts.sql` (ينعاد تشغيله بأمان):
  - البلاغات: جدول `ha_reports`، والدوال `ha_report` و`ha_reports_list` و`ha_report_action` (حذف / إيقاف 7 أو 30 يوم / رفع الإيقاف / تجاهل). الصفحة بالموقع هي `admin-reports.html`.
  - الحساب الموقوف (`profiles.chat_banned_until`) ما يكدر يدز رسائل أو ستوري.
  - الإحصائيات: الدالة `ha_admin_stats()`، والصفحة `admin-stats.html`.
  - الهدايا: `ha_gift_catalog` و`ha_send_gift`. تنشرى بالنقاط الداخلية بس (ماكو فلوس)، والمستلم ياخذ نص قيمتها نقاط.
- النسخ الاحتياطي خارج السيرفر: `server-backup/setup-offsite.sh` (يحتاج Contabo Object Storage).

### الدراسة: ذكاء اصطناعي، بطاقات، مؤقت، وزاري، تذكير (2026-12-26)
- `db/migrations/2026-12-26-study-plus.sql` (ينعاد تشغيله بأمان): حد 30 طلب ذكاء اصطناعي باليوم لكل طالب، بطاقات الحفظ، جلسات الدراسة والسلسلة، مواعيد الوزاري (`ha_study_settings`)، بنك الأسئلة (`ha_quiz_questions`)، والتذكير اليومي (`ha_study_reminders`).
- الـ API يشغّل `ha_tick()` كل دقيقة (الإشعارات المجدولة + تذكير الدراسة).
- دالة `ai-assistant` تشتغل بـ Claude إذا `ANTHROPIC_API_KEY` موجود (وإلا OpenAI). المفتاح ينحط بـ `scripts/set-ai-key.sh`.
- الصفحات: `study-focus.html` و`study-flashcards.html` و`study-quiz.html` و`admin-study-plus.html`.

### الألعاب: مهام، عجلة، دوري، رجوع للعبة، بطولات كأس العالم (2026-12-27)
- `db/migrations/2026-12-27-games-plus.sql` (ينعاد تشغيله بأمان):
  - `ha_game_results`: كل جولة تنسجل تلقائياً بتريغر على غرف الألعاب الخمسة (`ha_*_rooms`) وعلى `ha_solo_scores` و`ha_game_scores`.
  - المهام اليومية والعجلة: `ha_daily_state` و`ha_mission_claim` و`ha_wheel_spin`. الدوري الأسبوعي (يبدي السبت): `ha_league`، وجوائز أول 3 تنطي تلقائياً.
  - الحضور وأخذ الفوز: `ha_game_ping` و`ha_game_claim` (إذا الخصم غايب أكثر من 90 ثانية)، و`ha_my_active_game` لزر «ارجع للعبتك».
  - البطولات: `ha_tournaments` و`ha_tm_players` و`ha_tm_matches`. مجموعات من 4، أول اثنين يتأهلون، ثم خروج المغلوب ومباراة المركز الثالث. البداية والمواعيد والفوز الإداري تنحسب كل دقيقة بـ `ha_tick()`.
- الصفحات: `games-daily.html` و`games-league.html` و`tournaments.html` و`admin-tournaments.html`، والسكربت `ha-game-plus.js` داخل الألعاب.

## ملاحظات
- الدوال اللي ما إلها كود بالمستودع (`ha-call-push` و`ha-chess` و`ha-ludo` و`ha-match-predictions`): نزّل كودها من لوحة Supabase وحطه بـ `functions/<الاسم>/index.ts`.
- `.env` و`data/` و`backup/` ما تنرفع لـ GitHub ولا يمسها `deploy.sh`.
- نسخة احتياطية للقاعدة:
```bash
cd /opt/ha-marketing-independent && docker compose exec -T db pg_dump -U postgres postgres | gzip > backup/db-$(date +%F).sql.gz
```
