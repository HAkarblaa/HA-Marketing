// خدمة الدخول: نفس واجهة Supabase Auth (/auth/v1) اللي تستعملها مكتبة supabase-js
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { config } from './config.mjs';
import { pool, tx } from './db.mjs';
import { sign, verify, randomToken } from './jwt.mjs';
import { HttpError, sendJson, readJson, bearer } from './http.mjs';

const authError = (status, error_code, msg) => new HttpError(status, { code: status, error_code, msg });

const USER_COLUMNS = `id, aud, role, email, phone, encrypted_password, email_confirmed_at, phone_confirmed_at, confirmed_at,
  last_sign_in_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, banned_until, deleted_at, is_anonymous`;

function userJson(u, identities = []) {
  return {
    id: u.id,
    aud: u.aud || 'authenticated',
    role: u.role || 'authenticated',
    email: u.email || '',
    email_confirmed_at: u.email_confirmed_at || undefined,
    phone: u.phone || '',
    phone_confirmed_at: u.phone_confirmed_at || undefined,
    confirmed_at: u.confirmed_at || undefined,
    last_sign_in_at: u.last_sign_in_at || undefined,
    app_metadata: u.raw_app_meta_data || {},
    user_metadata: u.raw_user_meta_data || {},
    identities: identities.map((i) => ({
      identity_id: i.id, id: i.provider_id, user_id: i.user_id, identity_data: i.identity_data,
      provider: i.provider, last_sign_in_at: i.last_sign_in_at, created_at: i.created_at, updated_at: i.updated_at, email: i.email,
    })),
    created_at: u.created_at,
    updated_at: u.updated_at,
    is_anonymous: Boolean(u.is_anonymous),
  };
}

async function loadUser(db, id) {
  const { rows } = await db.query(`select ${USER_COLUMNS} from auth.users where id = $1 and deleted_at is null`, [id]);
  if (!rows[0]) return null;
  const identities = (await db.query('select * from auth.identities where user_id = $1 order by created_at', [id])).rows;
  return { row: rows[0], identities };
}

function accessToken(user, sessionId, method = 'password') {
  const now = Math.floor(Date.now() / 1000);
  return sign({
    aud: 'authenticated',
    exp: now + config.jwtExpiry,
    iat: now,
    iss: `${config.publicUrl}/auth/v1`,
    sub: user.id,
    email: user.email || '',
    phone: user.phone || '',
    app_metadata: user.raw_app_meta_data || {},
    user_metadata: user.raw_user_meta_data || {},
    role: 'authenticated',
    aal: 'aal1',
    amr: [{ method, timestamp: now }],
    session_id: sessionId,
    is_anonymous: Boolean(user.is_anonymous),
  });
}

async function issueSession(db, userId, { sessionId = crypto.randomUUID(), parent = null, method } = {}) {
  const loaded = await loadUser(db, userId);
  const refresh = randomToken(24);
  await db.query('insert into auth.refresh_tokens (token, user_id, session_id, parent) values ($1, $2, $3, $4)',
    [refresh, userId, sessionId, parent]);
  const now = Math.floor(Date.now() / 1000);
  return {
    access_token: accessToken(loaded.row, sessionId, method),
    token_type: 'bearer',
    expires_in: config.jwtExpiry,
    expires_at: now + config.jwtExpiry,
    refresh_token: refresh,
    user: userJson(loaded.row, loaded.identities),
  };
}

const normEmail = (e) => (typeof e === 'string' ? e.trim().toLowerCase() : '');
const normPhone = (p) => (typeof p === 'string' ? p.replace(/[\s()-]/g, '').replace(/^\+/, '') : '');

function checkPassword(password) {
  if (typeof password !== 'string' || password.length < config.minPasswordLength) {
    throw authError(422, 'weak_password', `Password should be at least ${config.minPasswordLength} characters.`);
  }
}

async function createUser(db, { email, phone, password, userMeta = {}, appMeta, anonymous = false, confirm = true }) {
  const id = crypto.randomUUID();
  const provider = anonymous ? 'anonymous' : email ? 'email' : 'phone';
  const hash = password ? await bcrypt.hash(password, 10) : '';
  const app = { provider, providers: [provider], ...(appMeta || {}) };
  try {
    await db.query(
      `insert into auth.users (instance_id, id, aud, role, email, phone, encrypted_password, email_confirmed_at, phone_confirmed_at,
         raw_app_meta_data, raw_user_meta_data, is_anonymous, created_at, updated_at)
       values ('00000000-0000-0000-0000-000000000000', $1::uuid, 'authenticated', 'authenticated', $2::text, $3::text, $4::text,
         case when $2::text is not null and $7::boolean then now() end, case when $3::text is not null and $7::boolean then now() end,
         $5::jsonb, $6::jsonb, $8::boolean, now(), now())`,
      [id, email || null, phone || null, hash, app, userMeta || {}, confirm, anonymous]);
  } catch (error) {
    if (error.code === '23505') throw authError(422, email ? 'email_exists' : 'phone_exists', 'User already registered');
    throw error;
  }
  if (!anonymous) {
    const identityData = { sub: id, email: email || undefined, phone: phone || undefined, email_verified: Boolean(email), phone_verified: false };
    await db.query(
      `insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
       values ($1::text, $2::uuid, $3::jsonb, $4::text, now(), now(), now())`, [id, id, identityData, provider]);
  }
  return id;
}

function requireUserClaims(req) {
  const token = bearer(req);
  const claims = token && verify(token);
  if (!claims) throw authError(401, 'bad_jwt', 'invalid JWT: unable to parse or verify signature, token is expired or invalid');
  return claims;
}

function requireService(req) {
  const claims = requireUserClaims(req);
  if (claims.role !== 'service_role') throw authError(403, 'not_admin', 'User not allowed');
  return claims;
}


// حماية الدخول: بعد 3 محاولات غلط (2026-12-31؛ كانت 5) لنفس الحساب أو نفس الجهاز يتقفل 15 دقيقة
const fails = new Map();
const clientIp = (req) => String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim();
function lockedFor(key) {
  const f = fails.get(key);
  if (!f) return 0;
  if (f.until && f.until > Date.now()) return f.until - Date.now();
  if (f.until && f.until <= Date.now()) fails.delete(key);
  return 0;
}
// الجهاز (IP) حدّه أعلى لأن شبكات الموبايل بالعراق يتشارك بيها هواية ناس نفس العنوان
function noteFail(key) {
  const max = key.startsWith('ip:') ? config.loginMaxFails * 4 : config.loginMaxFails;
  const f = fails.get(key) || { n: 0, until: 0, t: 0 };
  f.n += 1; f.t = Date.now();
  if (f.n >= max) { f.until = Date.now() + config.loginLockMinutes * 60_000; f.n = 0; }
  fails.set(key, f);
}
setInterval(() => {
  const old = Date.now() - 3600_000;
  for (const [k, f] of fails) if (f.until < Date.now() && f.t < old) fails.delete(k);
}, 600_000).unref();

async function checkCaptcha(req, body) {
  if (!config.turnstileSecret) return;
  const token = body.gotrue_meta_security?.captcha_token || body.captcha_token;
  if (!token) throw authError(400, 'captcha_failed', 'captcha protection: request disallowed (no captcha token)');
  const form = new URLSearchParams({ secret: config.turnstileSecret, response: String(token), remoteip: clientIp(req) });
  let ok = false;
  try {
    const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form, signal: AbortSignal.timeout(8000) });
    ok = Boolean((await r.json()).success);
  } catch { ok = false; }
  if (!ok) throw authError(400, 'captcha_failed', 'captcha protection: request disallowed');
}

async function signup(req, res) {
  const body = await readJson(req);
  if (body.email || body.phone) await checkCaptcha(req, body);
  const email = normEmail(body.email);
  const phone = normPhone(body.phone);
  const data = body.data || body.options?.data || {};
  const session = await tx(async (db) => {
    if (!email && !phone) {
      if (!config.allowAnonymous) throw authError(422, 'anonymous_provider_disabled', 'Anonymous sign-ins are disabled');
      const id = await createUser(db, { anonymous: true, userMeta: data });
      return issueSession(db, id, { method: 'anonymous' });
    }
    if (!config.allowSignup) throw authError(422, 'signup_disabled', 'Signups not allowed for this instance');
    checkPassword(body.password);
    const id = await createUser(db, { email, phone, password: body.password, userMeta: data });
    return issueSession(db, id);
  });
  sendJson(res, 200, session);
}

async function passwordGrant(body, req) {
  const email = normEmail(body.email);
  const phone = normPhone(body.phone);
  if ((!email && !phone) || typeof body.password !== 'string') throw authError(400, 'validation_failed', 'missing email or phone');
  const keys = ['u:' + (email || phone), 'ip:' + clientIp(req)];
  const wait = Math.max(...keys.map(lockedFor));
  if (wait > 0) throw authError(429, 'over_request_rate_limit', `Too many failed attempts, try again in ${Math.ceil(wait / 60000)} minutes`);
  await checkCaptcha(req, body);
  const { rows } = email
    ? await pool.query(`select ${USER_COLUMNS} from auth.users where lower(email) = $1 and deleted_at is null limit 1`, [email])
    : await pool.query(`select ${USER_COLUMNS} from auth.users where phone = $1 and deleted_at is null limit 1`, [phone]);
  const user = rows[0];
  const ok = user && user.encrypted_password && await bcrypt.compare(body.password, user.encrypted_password);
  if (!ok) { keys.forEach(noteFail); throw authError(400, 'invalid_credentials', 'Invalid login credentials'); }
  keys.forEach((k) => fails.delete(k));
  if (user.banned_until && new Date(user.banned_until) > new Date()) throw authError(400, 'user_banned', 'User is banned');
  return tx(async (db) => {
    await db.query('update auth.users set last_sign_in_at = now() where id = $1', [user.id]);
    return issueSession(db, user.id);
  });
}

async function refreshGrant(body) {
  const token = body.refresh_token;
  if (!token) throw authError(400, 'refresh_token_not_found', 'Invalid Refresh Token: Refresh Token Not Found');
  return tx(async (db) => {
    const { rows } = await db.query('select * from auth.refresh_tokens where token = $1 for update', [token]);
    const row = rows[0];
    if (!row) throw authError(400, 'refresh_token_not_found', 'Invalid Refresh Token: Refresh Token Not Found');
    // نسمح بإعادة استعمال نفس التوكن خلال 10 ثواني (مثل Supabase) لأن أكثر من تبويب ممكن يجدد سوة
    if (row.revoked && Date.now() - new Date(row.updated_at).getTime() > 10_000) {
      throw authError(400, 'refresh_token_already_used', 'Invalid Refresh Token: Already Used');
    }
    const user = (await db.query('select banned_until from auth.users where id = $1 and deleted_at is null', [row.user_id])).rows[0];
    if (!user) throw authError(400, 'user_not_found', 'User not found');
    if (user.banned_until && new Date(user.banned_until) > new Date()) throw authError(400, 'user_banned', 'User is banned');
    if (!row.revoked) await db.query('update auth.refresh_tokens set revoked = true, updated_at = now() where id = $1', [row.id]);
    return issueSession(db, row.user_id, { sessionId: row.session_id, parent: token });
  });
}

async function token(req, res, url) {
  const body = await readJson(req);
  const grant = url.searchParams.get('grant_type');
  if (grant === 'password') return sendJson(res, 200, await passwordGrant(body, req));
  if (grant === 'refresh_token') return sendJson(res, 200, await refreshGrant(body));
  throw authError(400, 'unsupported_grant_type', 'unsupported_grant_type');
}

async function getUser(req, res) {
  const claims = requireUserClaims(req);
  if (!claims.sub) throw authError(403, 'bad_jwt', 'invalid claim: missing sub claim');
  const loaded = await loadUser(pool, claims.sub);
  if (!loaded) throw authError(403, 'user_not_found', 'User from sub claim in JWT does not exist');
  sendJson(res, 200, userJson(loaded.row, loaded.identities));
}

async function applyUserUpdate(db, id, body, { admin = false } = {}) {
  const sets = [];
  const values = [];
  const add = (sql, value) => { values.push(value); sets.push(sql.replace('$?', `$${values.length}`)); };
  const current = (await db.query('select * from auth.users where id = $1 and deleted_at is null for update', [id])).rows[0];
  if (!current) throw authError(404, 'user_not_found', 'User not found');
  // 2026-12-31: تغيير كلمة السر أو الرقم (الإيميل) من حساب المستخدم يحتاج كلمة السر الحالية
  if (!admin && current.encrypted_password) {
    const changesLogin = (body.password !== undefined && body.password !== null)
      || (body.email !== undefined && body.email !== null && normEmail(body.email) !== (current.email || ''))
      || (body.phone !== undefined && body.phone !== null && (normPhone(body.phone) || null) !== (current.phone || null));
    if (changesLogin) {
      const key = 'pw:' + id;
      const wait = lockedFor(key);
      if (wait > 0) throw authError(429, 'over_request_rate_limit', `Too many failed attempts, try again in ${Math.ceil(wait / 60000)} minutes`);
      if (typeof body.current_password !== 'string' || !body.current_password) throw authError(400, 'reauthentication_needed', 'current password required');
      if (!await bcrypt.compare(body.current_password, current.encrypted_password)) { noteFail(key); throw authError(400, 'invalid_current_password', 'current password is wrong'); }
      fails.delete(key);
    }
  }
  if (body.email !== undefined && body.email !== null) {
    const email = normEmail(body.email);
    add('email = $?', email || null);
    if (admin ? body.email_confirm !== false : true) sets.push('email_confirmed_at = coalesce(email_confirmed_at, now())');
  }
  if (body.phone !== undefined && body.phone !== null) {
    add('phone = $?', normPhone(body.phone) || null);
    if (admin ? body.phone_confirm !== false : true) sets.push('phone_confirmed_at = coalesce(phone_confirmed_at, now())');
  }
  if (body.password !== undefined && body.password !== null) {
    checkPassword(body.password);
    add('encrypted_password = $?', await bcrypt.hash(body.password, 10));
  }
  const userMeta = admin ? body.user_metadata : (body.data ?? body.user_metadata);
  if (userMeta && typeof userMeta === 'object') add("raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || $?::jsonb", userMeta);
  if (admin && body.app_metadata && typeof body.app_metadata === 'object') add("raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || $?::jsonb", body.app_metadata);
  if (admin && body.ban_duration !== undefined) {
    if (body.ban_duration === 'none') sets.push('banned_until = null');
    else {
      const m = /^(\d+)h$/.exec(String(body.ban_duration));
      if (m) add("banned_until = now() + ($? || ' hours')::interval", m[1]);
    }
  }
  // الحساب المجهول يصير حساب عادي أول ما ينضاف إله إيميل أو رقم ويه كلمة سر
  const becomesPermanent = current.is_anonymous && (body.email || body.phone);
  if (becomesPermanent) {
    sets.push('is_anonymous = false');
    const provider = body.email ? 'email' : 'phone';
    sets.push(`raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"provider":"${provider}","providers":["${provider}"]}'::jsonb`);
  }
  if (sets.length) {
    sets.push('updated_at = now()');
    values.push(id);
    try {
      await db.query(`update auth.users set ${sets.join(', ')} where id = $${values.length}`, values);
    } catch (error) {
      if (error.code === '23505') throw authError(422, 'email_exists', 'A user with this email address has already been registered');
      throw error;
    }
  }
  if (becomesPermanent) {
    const u = (await db.query('select email, phone from auth.users where id = $1', [id])).rows[0];
    await db.query(
      `insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
       values ($1::text, $1::uuid, $2::jsonb, $3::text, now(), now(), now()) on conflict (provider_id, provider) do nothing`,
      [id, { sub: id, email: u.email || undefined, phone: u.phone || undefined }, body.email ? 'email' : 'phone']);
  }
  const loaded = await loadUser(db, id);
  return userJson(loaded.row, loaded.identities);
}

async function updateUser(req, res) {
  const claims = requireUserClaims(req);
  if (!claims.sub) throw authError(403, 'bad_jwt', 'invalid claim: missing sub claim');
  const body = await readJson(req);
  const user = await tx((db) => applyUserUpdate(db, claims.sub, body));
  sendJson(res, 200, user);
}

async function logout(req, res, url) {
  const claims = verify(bearer(req));
  if (claims?.sub) {
    const scope = url.searchParams.get('scope') || 'global';
    if (scope === 'global') await pool.query('update auth.refresh_tokens set revoked = true, updated_at = now() where user_id = $1', [claims.sub]);
    else if (scope === 'others') await pool.query('update auth.refresh_tokens set revoked = true, updated_at = now() where user_id = $1 and session_id <> $2', [claims.sub, claims.session_id]);
    else await pool.query('update auth.refresh_tokens set revoked = true, updated_at = now() where session_id = $1', [claims.session_id]);
  }
  res.writeHead(204);
  res.end();
}

async function admin(req, res, parts, url) {
  requireService(req);
  const id = parts[1];
  if (!id) {
    if (req.method === 'GET') {
      const page = Math.max(1, Number(url.searchParams.get('page') || 1));
      const perPage = Math.min(1000, Math.max(1, Number(url.searchParams.get('per_page') || 50)));
      const { rows } = await pool.query(`select ${USER_COLUMNS} from auth.users where deleted_at is null order by created_at limit $1 offset $2`,
        [perPage, (page - 1) * perPage]);
      return sendJson(res, 200, { users: rows.map((r) => userJson(r)), aud: 'authenticated' });
    }
    if (req.method === 'POST') {
      const body = await readJson(req);
      const user = await tx(async (db) => {
        const email = normEmail(body.email);
        const phone = normPhone(body.phone);
        if (body.password) checkPassword(body.password);
        const newId = await createUser(db, {
          email, phone, password: body.password, userMeta: body.user_metadata || {}, appMeta: body.app_metadata,
          confirm: Boolean(body.email_confirm || body.phone_confirm),
        });
        const loaded = await loadUser(db, newId);
        return userJson(loaded.row, loaded.identities);
      });
      return sendJson(res, 200, user);
    }
  } else {
    if (req.method === 'GET') {
      const loaded = await loadUser(pool, id);
      if (!loaded) throw authError(404, 'user_not_found', 'User not found');
      return sendJson(res, 200, userJson(loaded.row, loaded.identities));
    }
    if (req.method === 'PUT') {
      const body = await readJson(req);
      return sendJson(res, 200, await tx((db) => applyUserUpdate(db, id, body, { admin: true })));
    }
    if (req.method === 'DELETE') {
      const body = await readJson(req);
      if (body.should_soft_delete) await pool.query('update auth.users set deleted_at = now() where id = $1', [id]);
      else await pool.query('delete from auth.users where id = $1', [id]);
      return sendJson(res, 200, {});
    }
  }
  throw authError(405, 'method_not_allowed', 'Method not allowed');
}

export async function handleAuth(req, res, rest, url) {
  const parts = rest.split('/').filter(Boolean);
  const head = parts[0] || '';
  if (head === 'signup' && req.method === 'POST') return signup(req, res);
  if (head === 'token' && req.method === 'POST') return token(req, res, url);
  if (head === 'user' && req.method === 'GET') return getUser(req, res);
  if (head === 'user' && req.method === 'PUT') return updateUser(req, res);
  if (head === 'logout' && req.method === 'POST') return logout(req, res, url);
  if (head === 'admin' && parts[1] === 'users') return admin(req, res, parts.slice(1), url);
  if (head === 'settings') {
    return sendJson(res, 200, {
      external: { email: true, phone: true, anonymous_users: config.allowAnonymous },
      disable_signup: !config.allowSignup, mailer_autoconfirm: true, phone_autoconfirm: true,
    });
  }
  if (head === 'health') return sendJson(res, 200, { name: 'ha-auth', version: '1' });
  // ماكو نظام إيميلات: نرجّع نجاح فارغ حتى الواجهة ما تنكسر
  if ((head === 'recover' || head === 'otp' || head === 'resend') && req.method === 'POST') { await readJson(req); return sendJson(res, 200, {}); }
  throw authError(404, 'not_found', 'Not found');
}
