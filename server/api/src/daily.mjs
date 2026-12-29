// ملخص اليوم للأدمن الرئيسي: كل يوم الساعة 9 بالليل بتوقيت بغداد (UTC+3) يوصل إشعار.
// الدالة بقاعدة البيانات تسجّل اليوم، فحتى لو السيرفر انعاد تشغيله ما يتكرر الإشعار.
import { pool } from './db.mjs';

const HOUR = Number(process.env.DAILY_SUMMARY_HOUR || 21);

export function startDailySummary() {
  const tick = async () => {
    const baghdad = new Date(Date.now() + 3 * 3600_000);
    if (baghdad.getUTCHours() < HOUR) return;
    try {
      await pool.query('select public.ha_admin_daily_push()');
    } catch (e) {
      if (!/does not exist/.test(String(e.message))) console.warn('daily summary', e.message);
    }
  };
  setInterval(tick, 5 * 60_000).unref();
  setTimeout(tick, 60_000).unref();
}
