// ملخص اليوم للأدمن الرئيسي: كل يوم الساعة 9 بالليل بتوقيت بغداد (UTC+3) يوصل إشعار.
// وكل يوم 6 المسا إشعار «اشتقنالك» للمستخدمين الغايبين من 3 لـ 14 يوم.
// الدالة بقاعدة البيانات تسجّل اليوم، فحتى لو السيرفر انعاد تشغيله ما يتكرر الإشعار.
import { pool } from './db.mjs';

const HOUR = Number(process.env.DAILY_SUMMARY_HOUR || 21);

export function startDailySummary() {
  const tick = async () => {
    const h = new Date(Date.now() + 3 * 3600_000).getUTCHours();
    const run = async (sql, name) => {
      try { await pool.query(sql); } catch (e) { if (!/does not exist/.test(String(e.message))) console.warn(name, e.message); }
    };
    // 6 المسا: «اشتقنالك» للي غايبين (الدالة تمنع التكرار باليوم)
    if (h >= 18) await run('select public.ha_nudge_daily()', 'nudges');
    if (h >= HOUR) await run('select public.ha_admin_daily_push()', 'daily summary');
    // أول كل شهر (أيام 1-5) بعد 10 الصبح: كشف حساب تلقائي لكل زبون عليه دين (الدالة تمنع التكرار)
    if (h >= 10) await run('select public.ha_biz_monthly_statements()', 'monthly statements');
    // أول كل شهر: ملخص «حسابات HA» للأدمن الرئيسي + المصاريف الشهرية المتكررة
    if (h >= 9) await run('select public.ha_fin_monthly_push()', 'finance month');
    // «مولدتي»: المولدات الي مفعلة التبليغ التلقائي، من يوصل يومها (مرة بالشهر لكل مشترك)
    if (h >= 11) await run('select public.ha_gen_notify_auto()', 'generator bills');
    // «حسابات متجري» و«مولدتي»: تذكير قبل انتهاء الاشتراك بـ3 أيام
    if (h >= 12) await run('select public.ha_app_remind()', 'app reminders');
    // «📔 دفتري»: تذكير المواعيد والأدوية وأعياد الميلاد (كل 5 دقايق، الدالة تمنع التكرار)
    await run('select public.ha_diary_tick()', 'diary reminders');
  };
  setInterval(tick, 5 * 60_000).unref();
  setTimeout(tick, 60_000).unref();
}
