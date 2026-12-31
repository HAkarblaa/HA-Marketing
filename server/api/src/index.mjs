import http from 'node:http';
import { config } from './config.mjs';
import { pool } from './db.mjs';
import { cors, sendJson, HttpError } from './http.mjs';
import { handleAuth } from './auth.mjs';
import { handleStorage } from './storage.mjs';
import { proxyRest, proxyFunctions } from './proxy.mjs';
import { handleUpgrade, startRealtime, realtimeStats } from './realtime.mjs';
import { startNetWorker } from './net.mjs';
import { startDailySummary } from './daily.mjs';
import { trackRequest, handleStats } from './stats.mjs';

const server = http.createServer(async (req, res) => {
  cors(req, res);
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  const url = new URL(req.url, 'http://local');
  const p = url.pathname;
  trackRequest(req, res);
  try {
    if (p === '/ha/stats') return await handleStats(req, res, realtimeStats);
    if (p.startsWith('/rest/v1/') || p === '/rest/v1') return await proxyRest(req, res, p.slice('/rest/v1/'.length), url);
    if (p.startsWith('/auth/v1/')) return await handleAuth(req, res, p.slice('/auth/v1/'.length), url);
    if (p.startsWith('/storage/v1/')) return await handleStorage(req, res, p.slice('/storage/v1/'.length), url);
    if (p.startsWith('/functions/v1/')) return await proxyFunctions(req, res, p.slice('/functions/v1/'.length), url);
    if (p === '/health') {
      await pool.query('select 1');
      return sendJson(res, 200, { ok: true, realtime: realtimeStats() });
    }
    throw new HttpError(404, { message: 'Not found' });
  } catch (error) {
    if (error instanceof HttpError) return sendJson(res, error.status, error.body);
    console.error(req.method, p, error);
    if (!res.headersSent) sendJson(res, 500, { message: 'Internal server error' });
    else res.destroy();
  }
});

server.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url, 'http://local');
  if (url.pathname === '/realtime/v1/websocket') return handleUpgrade(req, socket, head, url);
  socket.destroy();
});

server.requestTimeout = 0;
server.headersTimeout = 60_000;

await startRealtime();
await startNetWorker();
startDailySummary();
server.listen(config.port, () => console.log(`ha-marketing api on :${config.port}`));

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => { server.close(); pool.end().finally(() => process.exit(0)); });
}
