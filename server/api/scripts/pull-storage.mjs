// ينزّل كل الملفات من Supabase القديم مباشرة لمجلد التخزين الجديد.
// node scripts/pull-storage.mjs /backup/<name>/storage-objects.csv   (يحتاج OLD_URL و OLD_SERVICE_KEY)
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';

const [file] = process.argv.slice(2);
async function readStdin() {
  const chunks = [];
  for await (const c of process.stdin) chunks.push(c);
  return Buffer.concat(chunks).toString('utf8');
}
const OLD_URL = (process.env.OLD_URL || '').replace(/\/$/, '');
const KEY = process.env.OLD_SERVICE_KEY || '';
const ROOT = path.resolve(process.env.STORAGE_DIR || '/data/storage');
if (!file || !OLD_URL || !KEY) { console.error('usage: OLD_URL=... OLD_SERVICE_KEY=... node pull-storage.mjs objects.csv'); process.exit(1); }

function parseCsv(text) {
  const rows = []; let row = []; let field = ''; let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else if (c !== '\r') field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows;
}

const [header, ...rows] = parseCsv(file === '-' ? await readStdin() : await fsp.readFile(file, 'utf8'));
const bi = header.indexOf('bucket_id'); const ni = header.indexOf('name');
const headers = { apikey: KEY };
if (!KEY.startsWith('sb_')) headers.Authorization = `Bearer ${KEY}`;
let ok = 0; let failed = 0;
for (const r of rows) {
  const bucket = r[bi]; const name = r[ni];
  if (!bucket || !name) continue;
  const dest = path.resolve(ROOT, bucket, name);
  if (!dest.startsWith(ROOT + path.sep) || name.split('/').includes('..')) { console.error('skip', bucket, name); failed++; continue; }
  const url = `${OLD_URL}/storage/v1/object/authenticated/${encodeURIComponent(bucket)}/${name.split('/').map(encodeURIComponent).join('/')}`;
  try {
    const res = await fetch(url, { headers });
    if (!res.ok) throw new Error(`HTTP ${res.status} ${(await res.text()).slice(0, 120)}`);
    await fsp.mkdir(path.dirname(dest), { recursive: true });
    await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(dest));
    ok++;
  } catch (e) {
    failed++;
    console.error('fail', bucket, name, e.message);
  }
}
console.log(`done: ${ok} downloaded, ${failed} failed, of ${rows.length}`);
if (failed) process.exitCode = 2;
