// خدمة الملفات: نفس واجهة Supabase Storage (/storage/v1). الصلاحيات من قواعد RLS على storage.objects.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import Busboy from 'busboy';
import { config } from './config.mjs';
import { pool, asUser } from './db.mjs';
import { sign, verify } from './jwt.mjs';
import { HttpError, sendJson, readJson, callerClaims } from './http.mjs';

const storageError = (status, error, message) => new HttpError(status, { statusCode: String(status), error, message });

function cleanName(raw) {
  const name = raw.split('/').map((p) => decodeURIComponent(p)).join('/').replace(/^\/+/, '');
  if (!name || name.includes('\0') || name.split('/').some((p) => p === '..' || p === '.')) {
    throw storageError(400, 'InvalidKey', `Invalid key: ${name}`);
  }
  return name;
}

function filePath(bucket, name) {
  const root = path.resolve(config.storageDir);
  const full = path.resolve(root, bucket, name);
  if (!full.startsWith(root + path.sep)) throw storageError(400, 'InvalidKey', 'Invalid key');
  return full;
}

async function getBucket(id) {
  const { rows } = await pool.query('select * from storage.buckets where id = $1', [id]);
  if (!rows[0]) throw storageError(404, 'Bucket not found', 'Bucket not found');
  return rows[0];
}

function rlsError(error) {
  if (error.code === '42501') return storageError(403, 'Unauthorized', 'new row violates row-level security policy');
  if (error.code === '23505') return storageError(409, 'Duplicate', 'The resource already exists');
  return error;
}

// يستلم الملف: إما multipart (FormData من المتصفح) أو جسم خام، ويكتبه بملف مؤقت
async function receiveUpload(req, limit) {
  const tmp = path.join(config.storageDir, '.tmp', crypto.randomUUID());
  await fsp.mkdir(path.dirname(tmp), { recursive: true });
  const type = req.headers['content-type'] || 'application/octet-stream';
  let size = 0;
  let mimetype = type;
  let cacheControl = req.headers['cache-control'] || '3600';
  const counter = async function* (source) {
    for await (const chunk of source) {
      size += chunk.length;
      if (size > limit) throw storageError(413, 'Payload too large', 'The object exceeded the maximum allowed size');
      yield chunk;
    }
  };
  try {
    if (type.startsWith('multipart/form-data')) {
      await new Promise((resolve, reject) => {
        const bb = Busboy({ headers: req.headers, limits: { fileSize: limit + 1, files: 1 } });
        let wrote = null;
        bb.on('field', (name, value) => { if (name === 'cacheControl') cacheControl = value; });
        bb.on('file', (_name, stream, info) => {
          mimetype = info.mimeType || 'application/octet-stream';
          wrote = pipeline(stream, counter, fs.createWriteStream(tmp));
          wrote.catch(reject);
        });
        bb.on('close', () => (wrote ? wrote.then(resolve, reject) : reject(storageError(400, 'InvalidRequest', 'No file in request'))));
        bb.on('error', reject);
        req.pipe(bb);
      });
    } else {
      await pipeline(req, counter, fs.createWriteStream(tmp));
    }
  } catch (error) {
    await fsp.rm(tmp, { force: true });
    throw error;
  }
  if (/^\d+$/.test(String(cacheControl))) cacheControl = `max-age=${cacheControl}`;
  return { tmp, size, mimetype: mimetype.split(';')[0].trim() || 'application/octet-stream', cacheControl };
}

function checkMime(bucket, mimetype) {
  const allowed = bucket.allowed_mime_types;
  if (!allowed || !allowed.length) return;
  const ok = allowed.some((pattern) => pattern === mimetype || (pattern.endsWith('/*') && mimetype.startsWith(pattern.slice(0, -1))));
  if (!ok) throw storageError(415, 'invalid_mime_type', `mime type ${mimetype} is not supported`);
}

async function upload(req, res, bucketId, rawName, { update = false } = {}) {
  const { claims } = callerClaims(req);
  const bucket = await getBucket(bucketId);
  const name = cleanName(rawName);
  const limit = Math.min(config.maxUploadBytes, bucket.file_size_limit || Infinity);
  const upsert = update || String(req.headers['x-upsert']).toLowerCase() === 'true';
  const file = await receiveUpload(req, limit);
  try {
    checkMime(bucket, file.mimetype);
    const now = new Date();
    const metadata = {
      eTag: `"${crypto.randomUUID().replace(/-/g, '')}"`, size: file.size, mimetype: file.mimetype,
      cacheControl: file.cacheControl, lastModified: now.toISOString(), contentLength: file.size, httpStatusCode: 200,
    };
    const owner = claims.sub || null;
    const row = await asUser(claims, async (db) => {
      let result;
      if (update) {
        result = await db.query(
          `update storage.objects set metadata = $3, owner = coalesce(owner, $4::uuid), owner_id = coalesce(owner_id, $4::text), updated_at = now(), version = $5
           where bucket_id = $1 and name = $2 returning id`, [bucketId, name, metadata, owner, crypto.randomUUID()]);
        if (!result.rows[0]) throw storageError(404, 'not_found', 'Object not found');
      } else {
        result = await db.query(
          `insert into storage.objects (bucket_id, name, owner, owner_id, metadata, version)
           values ($1, $2, $3::uuid, $3::text, $4, $5)
           ${upsert ? 'on conflict (bucket_id, name) do update set metadata = excluded.metadata, updated_at = now(), version = excluded.version' : ''}
           returning id`, [bucketId, name, owner, metadata, crypto.randomUUID()]);
      }
      const dest = filePath(bucketId, name);
      await fsp.mkdir(path.dirname(dest), { recursive: true });
      await fsp.rename(file.tmp, dest);
      return result.rows[0];
    });
    sendJson(res, 200, { Key: `${bucketId}/${name}`, Id: row.id });
  } catch (error) {
    throw rlsError(error);
  } finally {
    await fsp.rm(file.tmp, { force: true });
  }
}

async function serveFile(req, res, bucketId, name, meta, { download } = {}) {
  const full = filePath(bucketId, name);
  let stat;
  try { stat = await fsp.stat(full); } catch { throw storageError(404, 'not_found', 'Object not found'); }
  const headers = {
    'Content-Type': meta?.mimetype || 'application/octet-stream',
    'Content-Length': stat.size,
    'Cache-Control': meta?.cacheControl || 'max-age=3600',
    'Last-Modified': stat.mtime.toUTCString(),
    'Accept-Ranges': 'bytes',
  };
  if (meta?.eTag) headers.ETag = meta.eTag;
  if (download !== null && download !== undefined) {
    const fname = download || path.basename(name);
    headers['Content-Disposition'] = `attachment; filename*=UTF-8''${encodeURIComponent(fname)}`;
  }
  if (meta?.eTag && req.headers['if-none-match'] === meta.eTag) { res.writeHead(304, headers); return res.end(); }
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (range && stat.size > 0) {
    let start = range[1] === '' ? Math.max(0, stat.size - Number(range[2])) : Number(range[1]);
    let end = range[1] !== '' && range[2] !== '' ? Number(range[2]) : stat.size - 1;
    end = Math.min(end, stat.size - 1);
    if (start > end) { res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` }); return res.end(); }
    res.writeHead(206, { ...headers, 'Content-Length': end - start + 1, 'Content-Range': `bytes ${start}-${end}/${stat.size}` });
    if (req.method === 'HEAD') return res.end();
    return pipeline(fs.createReadStream(full, { start, end }), res);
  }
  res.writeHead(200, headers);
  if (req.method === 'HEAD') return res.end();
  return pipeline(fs.createReadStream(full), res);
}

async function readPublic(req, res, bucketId, rawName, url) {
  const bucket = await getBucket(bucketId);
  if (!bucket.public) throw storageError(400, 'not_found', 'Object not found');
  const name = cleanName(rawName);
  const { rows } = await pool.query('select metadata from storage.objects where bucket_id = $1 and name = $2', [bucketId, name]);
  if (!rows[0]) throw storageError(400, 'not_found', 'Object not found');
  return serveFile(req, res, bucketId, name, rows[0].metadata, { download: url.searchParams.get('download') });
}

async function readAuthenticated(req, res, bucketId, rawName, url) {
  const { claims } = callerClaims(req);
  const name = cleanName(rawName);
  const row = await asUser(claims, async (db) =>
    (await db.query('select metadata from storage.objects where bucket_id = $1 and name = $2', [bucketId, name])).rows[0]);
  if (!row) throw storageError(400, 'not_found', 'Object not found');
  return serveFile(req, res, bucketId, name, row.metadata, { download: url.searchParams.get('download') });
}

async function canRead(claims, bucketId, names) {
  return asUser(claims, async (db) => {
    const { rows } = await db.query('select name from storage.objects where bucket_id = $1 and name = any($2)', [bucketId, names]);
    return new Set(rows.map((r) => r.name));
  });
}

const signedPath = (bucketId, name, expiresIn) => {
  const now = Math.floor(Date.now() / 1000);
  const tokenValue = sign({ url: `${bucketId}/${name}`, iat: now, exp: now + Math.max(1, Number(expiresIn) || 60) });
  const encoded = name.split('/').map(encodeURIComponent).join('/');
  return `/object/sign/${encodeURIComponent(bucketId)}/${encoded}?token=${tokenValue}`;
};

async function createSigned(req, res, bucketId, rawName) {
  const { claims } = callerClaims(req);
  const body = await readJson(req);
  if (rawName) {
    const name = cleanName(rawName);
    const readable = await canRead(claims, bucketId, [name]);
    if (!readable.has(name)) throw storageError(400, 'not_found', 'Object not found');
    return sendJson(res, 200, { signedURL: signedPath(bucketId, name, body.expiresIn) });
  }
  const names = (body.paths || []).map((p) => cleanName(String(p)));
  const readable = await canRead(claims, bucketId, names);
  sendJson(res, 200, names.map((name) => readable.has(name)
    ? { error: null, path: name, signedURL: signedPath(bucketId, name, body.expiresIn) }
    : { error: 'Either the object does not exist or you do not have access to it', path: name, signedURL: null }));
}

async function readSigned(req, res, bucketId, rawName, url) {
  const name = cleanName(rawName);
  const claims = verify(url.searchParams.get('token'));
  if (!claims || claims.url !== `${bucketId}/${name}`) throw storageError(400, 'InvalidSignature', 'The signature is invalid or expired');
  const { rows } = await pool.query('select metadata from storage.objects where bucket_id = $1 and name = $2', [bucketId, name]);
  if (!rows[0]) throw storageError(400, 'not_found', 'Object not found');
  return serveFile(req, res, bucketId, name, rows[0].metadata, { download: url.searchParams.get('download') });
}

async function removeObjects(req, res, bucketId, rawName) {
  const { claims } = callerClaims(req);
  const names = rawName ? [cleanName(rawName)] : ((await readJson(req)).prefixes || []).map((p) => cleanName(String(p)));
  const deleted = await asUser(claims, async (db) =>
    (await db.query('delete from storage.objects where bucket_id = $1 and name = any($2) returning *', [bucketId, names])).rows)
    .catch((error) => { throw rlsError(error); });
  await Promise.all(deleted.map((o) => fsp.rm(filePath(bucketId, o.name), { force: true })));
  sendJson(res, 200, rawName ? { message: 'Successfully deleted' } : deleted.map((o) => ({
    bucket_id: o.bucket_id, name: o.name, id: o.id, owner: o.owner, metadata: o.metadata,
    created_at: o.created_at, updated_at: o.updated_at, last_accessed_at: o.last_accessed_at,
  })));
}

async function list(req, res, bucketId) {
  const { claims } = callerClaims(req);
  const body = await readJson(req);
  let prefix = String(body.prefix || '').replace(/^\/+/, '');
  if (prefix && !prefix.endsWith('/')) prefix += '/';
  const limit = Math.min(1000, Number(body.limit) || 100);
  const offset = Number(body.offset) || 0;
  const search = String(body.search || '');
  const sortColumn = { name: 'name', created_at: 'created_at', updated_at: 'updated_at', last_accessed_at: 'last_accessed_at' }[body.sortBy?.column] || 'name';
  const sortOrder = String(body.sortBy?.order).toLowerCase() === 'desc' ? 'desc' : 'asc';
  const rows = await asUser(claims, async (db) => (await db.query(
    `with items as (
       select split_part(substr(name, length($2) + 1), '/', 1) as item, name, id, created_at, updated_at, last_accessed_at, metadata,
              position('/' in substr(name, length($2) + 1)) > 0 as is_folder
       from storage.objects where bucket_id = $1 and name like $3 escape '\\'
     )
     select item as name, case when bool_or(is_folder) then null else (array_agg(id))[1] end as id,
            case when bool_or(is_folder) then null else max(created_at) end as created_at,
            case when bool_or(is_folder) then null else max(updated_at) end as updated_at,
            case when bool_or(is_folder) then null else max(last_accessed_at) end as last_accessed_at,
            case when bool_or(is_folder) then null else (array_agg(metadata))[1] end as metadata
     from items where item ilike $4 group by item
     order by ${sortColumn === 'name' ? 'item' : sortColumn} ${sortOrder} nulls first limit $5 offset $6`,
    [bucketId, prefix, prefix.replace(/[\\%_]/g, '\\$&') + '%', `%${search.replace(/[\\%_]/g, '\\$&')}%`, limit, offset])).rows);
  sendJson(res, 200, rows);
}

async function moveOrCopy(req, res, mode) {
  const { claims } = callerClaims(req);
  const body = await readJson(req);
  const bucketId = body.bucketId;
  const destBucket = body.destinationBucket || bucketId;
  const from = cleanName(String(body.sourceKey || ''));
  const to = cleanName(String(body.destinationKey || ''));
  await asUser(claims, async (db) => {
    if (mode === 'move') {
      const r = await db.query('update storage.objects set bucket_id = $3, name = $4, updated_at = now() where bucket_id = $1 and name = $2 returning id',
        [bucketId, from, destBucket, to]);
      if (!r.rows[0]) throw storageError(404, 'not_found', 'Object not found');
      await fsp.mkdir(path.dirname(filePath(destBucket, to)), { recursive: true });
      await fsp.rename(filePath(bucketId, from), filePath(destBucket, to));
    } else {
      const r = await db.query(
        `insert into storage.objects (bucket_id, name, owner, owner_id, metadata, version)
         select $3, $4, $5::uuid, $5::text, metadata, $6 from storage.objects where bucket_id = $1 and name = $2 returning id`,
        [bucketId, from, destBucket, to, claims.sub || null, crypto.randomUUID()]);
      if (!r.rows[0]) throw storageError(404, 'not_found', 'Object not found');
      await fsp.mkdir(path.dirname(filePath(destBucket, to)), { recursive: true });
      await fsp.copyFile(filePath(bucketId, from), filePath(destBucket, to));
    }
  }).catch((error) => { throw rlsError(error); });
  sendJson(res, 200, mode === 'move' ? { message: 'Successfully moved' } : { Key: `${destBucket}/${to}` });
}

async function buckets(req, res, parts) {
  const { claims } = callerClaims(req);
  const id = parts[1] ? decodeURIComponent(parts[1]) : null;
  if (req.method === 'GET') {
    if (claims.role !== 'service_role') {
      const { rows } = await pool.query('select * from storage.buckets where public order by name');
      return sendJson(res, 200, id ? (rows.find((b) => b.id === id) || null) : rows);
    }
    if (id) return sendJson(res, 200, await getBucket(id));
    return sendJson(res, 200, (await pool.query('select * from storage.buckets order by name')).rows);
  }
  if (claims.role !== 'service_role') throw storageError(403, 'Unauthorized', 'Only the service role can manage buckets');
  if (req.method === 'POST' && parts[2] === 'empty') {
    const objs = (await pool.query('delete from storage.objects where bucket_id = $1 returning name', [id])).rows;
    await Promise.all(objs.map((o) => fsp.rm(filePath(id, o.name), { force: true })));
    return sendJson(res, 200, { message: 'Successfully emptied' });
  }
  const body = await readJson(req);
  if (req.method === 'POST') {
    await pool.query(
      `insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ($1, $1, $2, $3, $4)`,
      [body.id || body.name, Boolean(body.public), body.file_size_limit || null, body.allowed_mime_types || null])
      .catch((error) => { throw rlsError(error); });
    return sendJson(res, 200, { name: body.id || body.name });
  }
  if (req.method === 'PUT') {
    await pool.query('update storage.buckets set public = $2, file_size_limit = $3, allowed_mime_types = $4, updated_at = now() where id = $1',
      [id, Boolean(body.public), body.file_size_limit || null, body.allowed_mime_types || null]);
    return sendJson(res, 200, { message: 'Successfully updated' });
  }
  if (req.method === 'DELETE') {
    await pool.query('delete from storage.buckets where id = $1', [id]);
    return sendJson(res, 200, { message: 'Successfully deleted' });
  }
  throw storageError(405, 'Method not allowed', 'Method not allowed');
}

export async function handleStorage(req, res, rest, url) {
  const parts = rest.split('/').filter((p, i) => p !== '' || i > 0);
  const [kind] = parts;
  if (kind === 'bucket') return buckets(req, res, parts);
  if (kind === 'render' && parts[1] === 'image' && parts[2] === 'public') {
    return readPublic(req, res, decodeURIComponent(parts[3]), parts.slice(4).join('/'), url);
  }
  if (kind !== 'object') throw storageError(404, 'not_found', 'Not found');
  const sub = parts[1];
  const isGet = req.method === 'GET' || req.method === 'HEAD';
  if (sub === 'public' && isGet) return readPublic(req, res, decodeURIComponent(parts[2]), parts.slice(3).join('/'), url);
  if (sub === 'authenticated' && isGet) return readAuthenticated(req, res, decodeURIComponent(parts[2]), parts.slice(3).join('/'), url);
  if (sub === 'sign' && isGet) return readSigned(req, res, decodeURIComponent(parts[2]), parts.slice(3).join('/'), url);
  if (sub === 'sign' && req.method === 'POST') return createSigned(req, res, decodeURIComponent(parts[2]), parts.slice(3).join('/'));
  if (sub === 'list' && req.method === 'POST') return list(req, res, decodeURIComponent(parts[2]));
  if (sub === 'move' && req.method === 'POST') return moveOrCopy(req, res, 'move');
  if (sub === 'copy' && req.method === 'POST') return moveOrCopy(req, res, 'copy');
  const bucketId = decodeURIComponent(sub || '');
  const name = parts.slice(2).join('/');
  if (req.method === 'POST') return upload(req, res, bucketId, name);
  if (req.method === 'PUT') return upload(req, res, bucketId, name, { update: true });
  if (req.method === 'DELETE') return removeObjects(req, res, bucketId, name || null);
  if (isGet) return readAuthenticated(req, res, bucketId, name, url);
  throw storageError(405, 'Method not allowed', 'Method not allowed');
}
