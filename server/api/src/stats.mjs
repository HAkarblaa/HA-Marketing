// 2026-12-31: ضغط السيرفر لصفحة admin-server.html (الأدمن الرئيسي بس)
import os from 'node:os';
import fs from 'node:fs';
import { pool } from './db.mjs';
import { sendJson, HttpError, bearer } from './http.mjs';
import { verify } from './jwt.mjs';

const started = Date.now();
let cur = { t: Math.floor(Date.now() / 60000), req: 0, err: 0, ms: 0, slow: 0 };
const minutes = []; // آخر 120 دقيقة
let prevCpu = cpuTimes();

function cpuTimes() {
  let idle = 0, total = 0;
  for (const c of os.cpus()) { for (const v of Object.values(c.times)) total += v; idle += c.times.idle; }
  return { idle, total };
}
function roll() {
  const now = Math.floor(Date.now() / 60000);
  if (now === cur.t) return;
  const c = cpuTimes();
  const dt = c.total - prevCpu.total, di = c.idle - prevCpu.idle; prevCpu = c;
  const mem = 1 - os.freemem() / os.totalmem();
  minutes.push({ t: cur.t * 60000, req: cur.req, err: cur.err, avg: cur.req ? Math.round(cur.ms / cur.req) : 0, slow: cur.slow,
    cpu: dt > 0 ? Math.round((1 - di / dt) * 100) : 0, mem: Math.round(mem * 100), load: Math.round(os.loadavg()[0] * 100) / 100 });
  while (minutes.length > 120) minutes.shift();
  cur = { t: now, req: 0, err: 0, ms: 0, slow: 0 };
}
setInterval(roll, 5000).unref();

export function trackRequest(req, res) {
  const t0 = Date.now();
  res.on('finish', () => {
    roll();
    const ms = Date.now() - t0;
    cur.req += 1; cur.ms += ms; if (ms > 2000) cur.slow += 1; if (res.statusCode >= 500) cur.err += 1;
  });
}

function diskInfo() {
  try { const s = fs.statfsSync('/'); return { total: s.blocks * s.bsize, free: s.bavail * s.bsize }; } catch { return null; }
}

export async function handleStats(req, res, realtimeStats) {
  const claims = verify(bearer(req) || '');
  if (!claims?.sub) throw new HttpError(401, { message: 'login required' });
  const { rows: [a] } = await pool.query(
    'select exists (select 1 from public.app_admins where user_id = $1 and is_active and is_super_admin) as ok', [claims.sub]);
  if (!a?.ok) throw new HttpError(403, { message: 'للأدمن الرئيسي بس' });
  roll();
  const { rows: [db] } = await pool.query(`select
      (select count(*) from pg_stat_activity where datname = current_database())::int as conns,
      (select count(*) from pg_stat_activity where datname = current_database() and state = 'active')::int as active,
      (select setting::int from pg_settings where name = 'max_connections') as max_conns,
      pg_database_size(current_database())::bigint as size,
      (select count(*) from pg_stat_activity where datname = current_database() and state = 'active' and now() - query_start > interval '5 seconds')::int as long_q,
      (select count(*) from auth.users where last_sign_in_at > now() - interval '15 minutes')::int as signins_15m`);
  let online = null;
  try { const { rows: [o] } = await pool.query("select count(*)::int as n from public.profiles where last_seen_at > now() - interval '5 minutes'"); online = o.n; } catch {}
  const last = minutes.slice(-5);
  const rpm = last.length ? Math.round(last.reduce((s, m) => s + m.req, 0) / last.length) : cur.req;
  sendJson(res, 200, {
    now: Date.now(), up_api: Math.round((Date.now() - started) / 1000), up_host: Math.round(os.uptime()),
    cpus: os.cpus().length, load: os.loadavg(), mem_total: os.totalmem(), mem_free: os.freemem(),
    disk: diskInfo(), rss: process.memoryUsage().rss, db: { ...db, size: Number(db.size) }, online,
    realtime: typeof realtimeStats === 'function' ? realtimeStats() : null,
    rpm, current: { req: cur.req, err: cur.err }, minutes,
  });
}
