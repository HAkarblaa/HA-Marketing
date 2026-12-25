// بديل pg_net: ينفّذ الطلبات اللي تسجّلها القاعدة عن طريق net.http_post
import { config } from './config.mjs';
import { pool } from './db.mjs';

function resolveUrl(raw) {
  let url;
  try { url = new URL(raw); } catch { return null; }
  const origin = url.origin;
  const local = [config.publicUrl, ...config.legacyUrls].some((u) => u && new URL(u).origin === origin);
  if (local && url.pathname.startsWith('/functions/v1/')) {
    return new URL(url.pathname.slice('/functions/v1'.length) + url.search, config.functionsUrl).toString();
  }
  if (local && url.pathname.startsWith('/rest/v1/')) {
    return new URL(url.pathname.slice('/rest/v1'.length) + url.search, config.postgrestUrl).toString();
  }
  return url.toString();
}

async function run(id) {
  const claim = await pool.query(
    "update net._requests set status = 0 where id = $1 and status is null returning *", [id]);
  const row = claim.rows[0];
  if (!row) return;
  const target = resolveUrl(row.url);
  let status = null;
  let error = null;
  try {
    if (!target) throw new Error('invalid url');
    const headers = { 'content-type': 'application/json', ...(row.headers || {}) };
    if (target.startsWith(config.functionsUrl) && !Object.keys(headers).some((h) => h.toLowerCase() === 'authorization')) {
      headers.authorization = `Bearer ${config.serviceKey}`;
    }
    const response = await fetch(target, {
      method: row.method,
      headers,
      body: row.method === 'GET' ? undefined : JSON.stringify(row.body ?? {}),
      signal: AbortSignal.timeout(Math.max(1000, row.timeout_ms || 5000)),
    });
    status = response.status;
    await response.arrayBuffer();
  } catch (e) {
    error = String(e?.message || e).slice(0, 500);
  }
  await pool.query('update net._requests set status = $2, error = $3, done_at = now() where id = $1', [id, status, error]);
}

export async function startNetWorker() {
  const client = await pool.connect();
  client.on('notification', (msg) => { run(Number(msg.payload)).catch((e) => console.error('net', e.message)); });
  client.on('error', (e) => { console.error('net listener', e.message); process.exit(1); });
  await client.query('listen net_http');
  // الطلبات اللي سُجّلت والخادم طافي (آخر ساعة بس)
  const pending = await pool.query("select id from net._requests where status is null and created_at > now() - interval '1 hour' order by id");
  for (const r of pending.rows) run(r.id).catch((e) => console.error('net', e.message));
  setInterval(() => {
    pool.query("delete from net._requests where created_at < now() - interval '7 days'").catch(() => {});
  }, 6 * 3600 * 1000).unref();
  // كل دقيقة: الإشعارات المجدولة وتذكير الدراسة (إذا الدالة موجودة)
  setInterval(() => {
    pool.query('select public.ha_tick()').catch((e) => { if (!/does not exist/.test(e.message)) console.error('tick', e.message); });
  }, 60 * 1000).unref();
}
