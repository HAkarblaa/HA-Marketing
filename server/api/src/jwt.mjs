import crypto from 'node:crypto';
import { config } from './config.mjs';

const b64url = (input) => Buffer.from(input).toString('base64url');

export function sign(payload, secret = config.jwtSecret) {
  const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = b64url(JSON.stringify(payload));
  const signature = crypto.createHmac('sha256', secret).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${signature}`;
}

// يرجّع محتوى التوكن إذا التوقيع صحيح وما منتهي، وإلا null
export function verify(token, secret = config.jwtSecret) {
  if (typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, body, signature] = parts;
  let head;
  try { head = JSON.parse(Buffer.from(header, 'base64url').toString()); } catch { return null; }
  if (head.alg !== 'HS256') return null;
  const expected = crypto.createHmac('sha256', secret).update(`${header}.${body}`).digest();
  const given = Buffer.from(signature, 'base64url');
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;
  let claims;
  try { claims = JSON.parse(Buffer.from(body, 'base64url').toString()); } catch { return null; }
  if (claims.exp && Date.now() / 1000 >= claims.exp) return null;
  return claims;
}

export const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');
