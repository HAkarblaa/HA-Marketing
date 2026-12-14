import { config } from './config.mjs';
import { verify } from './jwt.mjs';

export class HttpError extends Error {
  constructor(status, body) {
    super(typeof body === 'string' ? body : body?.msg || body?.message || 'error');
    this.status = status;
    this.body = typeof body === 'string' ? { message: body } : body;
  }
}

export function cors(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,HEAD,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers',
    req.headers['access-control-request-headers'] ||
    'authorization,apikey,content-type,x-client-info,x-upsert,prefer,range,accept-profile,content-profile,x-supabase-api-version,cache-control');
  res.setHeader('Access-Control-Expose-Headers', 'Content-Range,Content-Location,Range-Unit,Content-Profile,Preference-Applied,X-Supabase-Api-Version');
  res.setHeader('Access-Control-Max-Age', '86400');
}

export function sendJson(res, status, body, headers = {}) {
  if (res.headersSent) return;
  const text = body === undefined ? '' : JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...headers });
  res.end(text);
}

export async function readBody(req, limit = 2 * 1024 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new HttpError(413, { statusCode: '413', error: 'Payload too large', message: 'The object exceeded the maximum allowed size' });
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

export async function readJson(req) {
  const raw = await readBody(req);
  if (!raw.length) return {};
  try { return JSON.parse(raw.toString('utf8')); } catch { throw new HttpError(400, { code: 400, error_code: 'bad_json', msg: 'Could not parse request body as JSON' }); }
}

export function bearer(req) {
  const header = req.headers.authorization || '';
  const match = /^Bearer\s+(.+)$/i.exec(header);
  return match ? match[1].trim() : null;
}

// صاحب الطلب: من توكن المستخدم، أو من مفتاح apikey، أو زائر (anon)
export function callerClaims(req) {
  const token = bearer(req) || req.headers.apikey;
  if (token) {
    const claims = verify(token);
    if (claims) return { claims, token };
  }
  return { claims: { role: 'anon' }, token: config.anonKey, invalid: Boolean(token) };
}
