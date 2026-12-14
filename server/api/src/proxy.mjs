// تمرير الطلبات كما هي إلى PostgREST (/rest/v1) وإلى خادم الدوال (/functions/v1)
import http from 'node:http';
import { config } from './config.mjs';
import { HttpError, bearer, callerClaims } from './http.mjs';
import { verify } from './jwt.mjs';

const HOP = new Set(['host', 'connection', 'keep-alive', 'transfer-encoding', 'upgrade', 'proxy-authorization', 'te', 'trailer', 'apikey']);

function forward(req, res, target, extraHeaders) {
  return new Promise((resolve, reject) => {
    const headers = {};
    for (const [k, v] of Object.entries(req.headers)) if (!HOP.has(k)) headers[k] = v;
    Object.assign(headers, extraHeaders);
    const upstream = http.request(target, { method: req.method, headers }, (up) => {
      const out = {};
      for (const [k, v] of Object.entries(up.headers)) {
        if (!HOP.has(k) && !k.startsWith('access-control-')) out[k] = v;
      }
      res.writeHead(up.statusCode || 502, out);
      up.pipe(res);
      up.on('end', resolve);
      up.on('error', reject);
    });
    upstream.on('error', reject);
    req.pipe(upstream);
  });
}

export function proxyRest(req, res, rest, url) {
  // PostgREST يتحقق من التوكن بنفسه بنفس المفتاح السري. إذا ماكو توكن نستعمل مفتاح الزوار.
  const token = bearer(req) || req.headers.apikey || config.anonKey;
  const target = new URL(`/${rest}${url.search}`, config.postgrestUrl);
  return forward(req, res, target, { authorization: `Bearer ${token}` });
}

export function proxyFunctions(req, res, rest, url, { internal = false } = {}) {
  if (!internal) {
    // مثل Supabase: لازم يكون الطلب بمفتاح صالح (مفتاح الزوار أو توكن مستخدم)
    const token = bearer(req) || req.headers.apikey;
    if (!token || !verify(token)) throw new HttpError(401, { code: 401, message: 'Invalid JWT' });
  }
  const target = new URL(`/${rest}${url.search}`, config.functionsUrl);
  const auth = bearer(req) ? {} : { authorization: `Bearer ${req.headers.apikey || config.anonKey}` };
  return forward(req, res, target, auth);
}

export { callerClaims };
