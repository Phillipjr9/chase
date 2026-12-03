import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';

let row = null;
let failWrites = false;

function send(res, status, payload) {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify(payload));
}

function parseState(value) {
  if (value == null) return {};
  if (typeof value === 'string') return JSON.parse(value);
  return value;
}

const mock = http.createServer(async (req, res) => {
  let input = '';
  for await (const part of req) input += part;
  if (req.method !== 'POST' || req.url !== '/sql') {
    send(res, 405, {});
    return;
  }
  const body = JSON.parse(input || '{}');
  const query = String(body.query || '');
  const params = Array.isArray(body.params) ? body.params : [];
  if (/CREATE TABLE/i.test(query)) {
    send(res, 200, { rows: [], command: 'CREATE' });
    return;
  }
  if (/^\s*SELECT/i.test(query)) {
    send(res, 200, { rows: row ? [{ state: row.state, updated_at: row.updated_at }] : [] });
    return;
  }
  if (failWrites) {
    send(res, 503, {});
    return;
  }
  if (/^\s*INSERT/i.test(query)) {
    if (row) {
      send(res, 409, { code: '23505' });
      return;
    }
    row = { state: parseState(params[1]), updated_at: params[2] };
    send(res, 200, { rows: [{ updated_at: row.updated_at }] });
    return;
  }
  if (/^\s*UPDATE/i.test(query)) {
    await new Promise((resolve) => setTimeout(resolve, 75));
    if (!row || params[3] !== row.updated_at) {
      send(res, 200, { rows: [] });
      return;
    }
    row = { state: parseState(params[0]), updated_at: params[1] };
    send(res, 200, { rows: [{ updated_at: row.updated_at }] });
    return;
  }
  send(res, 400, {});
});

await new Promise((resolve) => mock.listen(3020, '127.0.0.1', resolve));
const env = {
  ...process.env,
  VERCEL: '0',
  DATABASE_URL: 'postgres://chase:chase@127.0.0.1:3020/neondb',
  CHASE_NEON_SQL_URL: 'http://127.0.0.1:3020/sql',
  CHASE_ADMIN_PASSWORD: 'Temporary-test-password-92!',
};
delete env.CHASE_DB_PATH;
delete env.SUPABASE_URL;
delete env.SUPABASE_SERVICE_ROLE_KEY;
const procs = [3021, 3022].map((port) => spawn(process.execPath, ['server/index.js'], {
  env: { ...env, PORT: String(port) },
  stdio: 'ignore',
}));
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
try {
  for (let i = 0; i < 100; i++) {
    try {
      const r = await fetch('http://127.0.0.1:3021/api/health');
      if (r.ok) break;
    } catch {}
    await delay(50);
  }
  async function api(port, path, body, token) {
    const r = await fetch(`http://127.0.0.1:${port}${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return { status: r.status, data: await r.json() };
  }
  const health = await api(3021, '/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.data.storage, 'neon-postgres');
  const login = await api(3021, '/api/admin/login', { username: 'dianasmith6525@gmail.com', password: 'Temporary-test-password-92!' });
  assert.equal(login.status, 200);
  const token = login.data.token;
  const create = (port, username) => api(port, '/api/admin/users', {
    username,
    fullName: 'Test Customer',
    email: `${username}@example.test`,
    password: 'customerPassword123!',
  }, token);
  const results = await Promise.all([create(3021, 'customer-1'), create(3022, 'customer-2')]);
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
  const failedIndex = results.findIndex((r) => r.status === 409);
  assert.equal((await create(failedIndex === 0 ? 3021 : 3022, failedIndex === 0 ? 'customer-1' : 'customer-2')).status, 201);
  assert.equal(row.state.users.length, 2);
  failWrites = true;
  const failed = await create(3021, 'customer-3');
  assert.equal(failed.status, 503);
  assert.equal(row.state.users.length, 2);
  failWrites = false;
  assert.equal((await create(3021, 'customer-3')).status, 201);
  assert.equal(row.state.users.length, 3);
  console.log('Neon optimistic concurrency and failure handling passed.');
} finally {
  for (const p of procs) p.kill();
  await new Promise((resolve) => mock.close(resolve));
}
