// الوقت الحقيقي: نفس بروتوكول Supabase Realtime (Phoenix) اللي تستعمله supabase-js.
// يدعم: postgres_changes (تغييرات الجداول، بعد فحص RLS لكل مشترك)، broadcast، presence.
import crypto from 'node:crypto';
import { WebSocketServer } from 'ws';
import { config } from './config.mjs';
import { pool, asUser } from './db.mjs';
import { verify } from './jwt.mjs';

const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 });
const topics = new Map(); // topic -> Set(channel)
const presence = new Map(); // topic -> Map(key -> Map(channelId -> meta))
const pkCache = new Map();
let nextId = 1;

function encode(socket, msg) {
  if (socket.vsn === '1.0.0') return JSON.stringify(msg);
  return JSON.stringify([msg.join_ref ?? null, msg.ref ?? null, msg.topic, msg.event, msg.payload]);
}

function send(socket, msg) {
  if (socket.readyState === socket.OPEN) socket.send(encode(socket, msg));
}

function decode(data, isBinary) {
  if (!isBinary) {
    const parsed = JSON.parse(data.toString('utf8'));
    if (Array.isArray(parsed)) {
      const [join_ref, ref, topic, event, payload] = parsed;
      return { join_ref, ref, topic, event, payload };
    }
    return parsed;
  }
  // بث ثنائي من العميل (kind 3 = userBroadcastPush)
  const buf = Buffer.isBuffer(data) ? data : Buffer.concat(data);
  if (buf[0] !== 3) return null;
  const [joinLen, refLen, topicLen, eventLen, metaLen, encoding] = [buf[1], buf[2], buf[3], buf[4], buf[5], buf[6]];
  let o = 7;
  const take = (n) => { const s = buf.subarray(o, o + n); o += n; return s; };
  const join_ref = take(joinLen).toString('utf8') || null;
  const ref = take(refLen).toString('utf8') || null;
  const topic = take(topicLen).toString('utf8');
  const userEvent = take(eventLen).toString('utf8');
  const meta = take(metaLen).toString('utf8');
  const raw = buf.subarray(o);
  const payload = { type: 'broadcast', event: userEvent, payload: encoding === 1 ? JSON.parse(raw.toString('utf8') || '{}') : raw.toString('base64') };
  if (meta) payload.meta = JSON.parse(meta);
  return { join_ref, ref, topic, event: 'broadcast', payload };
}

const reply = (socket, msg, status, response = {}) =>
  send(socket, { join_ref: msg.join_ref, ref: msg.ref, topic: msg.topic, event: 'phx_reply', payload: { status, response } });

function claimsFor(token, fallback) {
  if (!token) return fallback;
  return verify(token);
}

function presenceState(topic) {
  const out = {};
  for (const [key, metas] of presence.get(topic) || []) out[key] = { metas: [...metas.values()] };
  return out;
}

function broadcastPresenceDiff(topic, joins, leaves) {
  for (const ch of topics.get(topic) || []) {
    if (ch.presenceEnabled) send(ch.socket, { topic, event: 'presence_diff', payload: { joins, leaves }, join_ref: ch.joinRef });
  }
}

function untrack(ch) {
  const byKey = presence.get(ch.topic)?.get(ch.presenceKey);
  const meta = byKey?.get(ch.id);
  if (!meta) return;
  byKey.delete(ch.id);
  if (!byKey.size) presence.get(ch.topic).delete(ch.presenceKey);
  broadcastPresenceDiff(ch.topic, {}, { [ch.presenceKey]: { metas: [meta] } });
}

function leave(ch) {
  untrack(ch);
  const set = topics.get(ch.topic);
  set?.delete(ch);
  if (set && !set.size) topics.delete(ch.topic);
  ch.socket.channels.delete(ch.topic);
}

function join(socket, msg) {
  const cfg = msg.payload?.config || {};
  const fallback = socket.claims;
  const claims = claimsFor(msg.payload?.access_token, fallback);
  if (!claims) return reply(socket, msg, 'error', { reason: 'InvalidJWTToken: Token has expired or is invalid' });
  const existing = socket.channels.get(msg.topic);
  if (existing) leave(existing);
  const changes = (cfg.postgres_changes || []).map((c) => ({
    event: c.event, schema: c.schema, table: c.table, filter: c.filter, id: nextId++,
  }));
  const ch = {
    id: crypto.randomUUID(),
    socket,
    topic: msg.topic,
    joinRef: msg.join_ref ?? msg.ref,
    claims,
    token: msg.payload?.access_token || socket.token,
    changes,
    broadcastSelf: Boolean(cfg.broadcast?.self),
    broadcastAck: Boolean(cfg.broadcast?.ack),
    presenceEnabled: cfg.presence?.enabled !== false,
    presenceKey: cfg.presence?.key || crypto.randomUUID(),
  };
  socket.channels.set(msg.topic, ch);
  if (!topics.has(msg.topic)) topics.set(msg.topic, new Set());
  topics.get(msg.topic).add(ch);
  reply(socket, msg, 'ok', { postgres_changes: changes.map(({ id, event, schema, table, filter }) => ({ id, event, schema, table, filter })) });
  if (changes.length) {
    send(socket, { topic: msg.topic, event: 'system', join_ref: ch.joinRef,
      payload: { channel: msg.topic.replace(/^realtime:/, ''), extension: 'postgres_changes', message: 'Subscribed to PostgreSQL', status: 'ok' } });
  }
  if (ch.presenceEnabled) send(socket, { topic: msg.topic, event: 'presence_state', payload: presenceState(msg.topic), join_ref: ch.joinRef });
}

function onBroadcast(socket, msg) {
  const ch = socket.channels.get(msg.topic);
  if (!ch) return;
  for (const other of topics.get(msg.topic) || []) {
    if (other === ch && !ch.broadcastSelf) continue;
    send(other.socket, { topic: msg.topic, event: 'broadcast', payload: msg.payload, join_ref: other.joinRef });
  }
  if (ch.broadcastAck && msg.ref) reply(socket, msg, 'ok');
}

function onPresence(socket, msg) {
  const ch = socket.channels.get(msg.topic);
  if (!ch) return reply(socket, msg, 'error', { reason: 'not joined' });
  if (msg.payload?.event === 'track') {
    if (!presence.has(ch.topic)) presence.set(ch.topic, new Map());
    const byTopic = presence.get(ch.topic);
    if (!byTopic.has(ch.presenceKey)) byTopic.set(ch.presenceKey, new Map());
    const old = byTopic.get(ch.presenceKey).get(ch.id);
    const meta = { ...(msg.payload.payload || {}), phx_ref: crypto.randomBytes(8).toString('base64url') };
    if (old) meta.phx_ref_prev = old.phx_ref;
    byTopic.get(ch.presenceKey).set(ch.id, meta);
    broadcastPresenceDiff(ch.topic, { [ch.presenceKey]: { metas: [meta] } }, old ? { [ch.presenceKey]: { metas: [old] } } : {});
  } else if (msg.payload?.event === 'untrack') {
    untrack(ch);
  }
  reply(socket, msg, 'ok');
}

function handleMessage(socket, msg) {
  if (!msg || !msg.topic) return;
  if (msg.topic === 'phoenix' && msg.event === 'heartbeat') return reply(socket, msg, 'ok');
  switch (msg.event) {
    case 'phx_join': return join(socket, msg);
    case 'phx_leave': {
      const ch = socket.channels.get(msg.topic);
      if (ch) leave(ch);
      return reply(socket, msg, 'ok');
    }
    case 'access_token': {
      const ch = socket.channels.get(msg.topic);
      const claims = verify(msg.payload?.access_token);
      if (ch && claims) { ch.claims = claims; ch.token = msg.payload.access_token; }
      return;
    }
    case 'broadcast': return onBroadcast(socket, msg);
    case 'presence': return onPresence(socket, msg);
    default: return reply(socket, msg, 'ok');
  }
}

export function handleUpgrade(req, socket, head, url) {
  const apikey = url.searchParams.get('apikey');
  const claims = verify(apikey);
  if (!claims) { socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n'); return socket.destroy(); }
  wss.handleUpgrade(req, socket, head, (ws) => {
    ws.vsn = url.searchParams.get('vsn') || '1.0.0';
    ws.claims = claims;
    ws.token = apikey;
    ws.channels = new Map();
    ws.alive = true;
    ws.on('pong', () => { ws.alive = true; });
    ws.on('message', (data, isBinary) => {
      ws.alive = true;
      let msg;
      try { msg = decode(data, isBinary); } catch { return; }
      try { handleMessage(ws, msg); } catch (e) { console.error('realtime', e.message); }
    });
    ws.on('close', () => { for (const ch of [...ws.channels.values()]) leave(ch); });
  });
}

setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.alive) { ws.terminate(); continue; }
    ws.alive = false;
    ws.ping();
  }
}, 30_000).unref();

// ===================== تغييرات الجداول =====================

async function primaryKey(schema, table) {
  const key = `${schema}.${table}`;
  if (!pkCache.has(key)) {
    const { rows } = await pool.query(
      `select a.attname from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey)
       where i.indrelid = format('%I.%I', $1::text, $2::text)::regclass and i.indisprimary order by a.attnum`, [schema, table]);
    pkCache.set(key, rows.map((r) => r.attname));
  }
  return pkCache.get(key);
}

const quote = (id) => `"${String(id).replace(/"/g, '""')}"`;

function matchFilter(filter, record) {
  if (!filter) return true;
  const m = /^([^=]+)=(eq|neq|lt|lte|gt|gte|in)\.(.*)$/.exec(filter);
  if (!m || !record) return false;
  const [, col, op, raw] = m;
  const value = record[col];
  const asStr = value === null || value === undefined ? 'null' : typeof value === 'object' ? JSON.stringify(value) : String(value);
  const cmp = (a, b) => {
    const na = Number(a); const nb = Number(b);
    return Number.isFinite(na) && Number.isFinite(nb) && a !== '' && b !== '' ? na - nb : String(a).localeCompare(String(b));
  };
  switch (op) {
    case 'eq': return asStr === raw;
    case 'neq': return asStr !== raw;
    case 'lt': return cmp(asStr, raw) < 0;
    case 'lte': return cmp(asStr, raw) <= 0;
    case 'gt': return cmp(asStr, raw) > 0;
    case 'gte': return cmp(asStr, raw) >= 0;
    case 'in': return raw.replace(/^\(|\)$/g, '').split(',').map((s) => s.trim().replace(/^"|"$/g, '')).includes(asStr);
    default: return false;
  }
}

async function canSee(claims, change, pk) {
  if (claims.role === 'service_role') return true;
  const record = change.record;
  const target = `${quote(change.schema)}.${quote(change.table)}`;
  try {
    return await asUser(claims, async (db) => {
      if (pk.length) {
        const where = pk.map((c, i) => `${quote(c)}::text = $${i + 1}`).join(' and ');
        const values = pk.map((c) => (record[c] === null || record[c] === undefined ? null : typeof record[c] === 'object' ? JSON.stringify(record[c]) : String(record[c])));
        return (await db.query(`select 1 from ${target} where ${where} limit 1`, values)).rowCount > 0;
      }
      return (await db.query(`select 1 from ${target} t where to_jsonb(t.*) = $1::jsonb limit 1`, [record])).rowCount > 0;
    });
  } catch {
    return false;
  }
}

async function dispatch(change) {
  const pk = await primaryKey(change.schema, change.table).catch(() => []);
  const pick = (rec) => (rec && pk.length ? Object.fromEntries(pk.map((c) => [c, rec[c]])) : {});
  const data = {
    schema: change.schema, table: change.table, commit_timestamp: change.commit_timestamp, type: change.type,
    columns: [], record: change.type === 'DELETE' ? {} : change.record, old_record: change.type === 'INSERT' ? {} : pick(change.old_record), errors: null,
  };
  const visibility = new Map();
  for (const set of topics.values()) {
    for (const ch of set) {
      const ids = ch.changes.filter((b) =>
        (b.event === '*' || b.event === change.type) &&
        (!b.schema || b.schema === '*' || b.schema === change.schema) &&
        (!b.table || b.table === '*' || b.table === change.table) &&
        matchFilter(b.filter, change.type === 'DELETE' ? change.old_record : change.record)).map((b) => b.id);
      if (!ids.length) continue;
      if (change.type !== 'DELETE') {
        const cacheKey = ch.token || JSON.stringify(ch.claims);
        if (!visibility.has(cacheKey)) visibility.set(cacheKey, canSee(ch.claims, change, pk));
        if (!(await visibility.get(cacheKey))) continue;
      }
      send(ch.socket, { topic: ch.topic, event: 'postgres_changes', payload: { ids, data }, join_ref: ch.joinRef });
    }
  }
}

export async function startRealtime() {
  const client = await pool.connect();
  client.on('error', (e) => { console.error('realtime listener', e.message); process.exit(1); });
  client.on('notification', async (msg) => {
    try {
      let change = JSON.parse(msg.payload);
      if (change.overflow) {
        const { rows } = await pool.query('delete from realtime._overflow where id = $1 returning payload', [change.overflow]);
        if (!rows[0]) return;
        change = rows[0].payload;
      }
      await dispatch(change);
    } catch (e) {
      console.error('realtime dispatch', e.message);
    }
  });
  await client.query('listen realtime_changes');
  setInterval(() => {
    pool.query("delete from realtime._overflow where created_at < now() - interval '1 hour'").catch(() => {});
  }, 3600 * 1000).unref();
}

export const realtimeStats = () => ({ sockets: wss.clients.size, topics: topics.size, url: `${config.publicUrl}/realtime/v1` });
