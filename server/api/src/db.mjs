import pg from 'pg';
import { config } from './config.mjs';

export const pool = new pg.Pool({ connectionString: config.databaseUrl, max: 15 });

const ROLES = new Set(['anon', 'authenticated', 'service_role']);

// ينفّذ fn داخل معاملة بصلاحيات المستخدم، حتى تنطبق قواعد RLS مثل PostgREST بالضبط
export async function asUser(claims, fn) {
  const client = await pool.connect();
  try {
    await client.query('begin');
    const role = ROLES.has(claims?.role) ? claims.role : 'anon';
    await client.query(`set local role ${role}`);
    await client.query("select set_config('request.jwt.claims', $1, true), set_config('search_path', 'public, extensions', true)",
      [JSON.stringify(claims || { role: 'anon' })]);
    const result = await fn(client);
    await client.query('commit');
    return result;
  } catch (error) {
    await client.query('rollback').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export async function tx(fn) {
  const client = await pool.connect();
  try {
    await client.query('begin');
    const result = await fn(client);
    await client.query('commit');
    return result;
  } catch (error) {
    await client.query('rollback').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
