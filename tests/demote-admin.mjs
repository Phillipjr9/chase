/**
 * Demoting a promoted admin back to a customer strips every staff power:
 * admin login, /admin/me, switch-to-admin, owned customers, and coverage.
 * The personal banking profile remains.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PORT = Number(process.env.TEST_PORT || 3128);
const BASE = `http://127.0.0.1:${PORT}`;
const ROOT_USER = 'root@chase.test';
const ROOT_PASS = 'RootPassword123!';
const STAFF_PASS = 'StaffPassword123!';
const CUSTOMER_PASS = 'CustomerPass123!';
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chase-demote-'));
const dbFile = path.join(tempDir, 'db.json');

const server = spawn(process.execPath, ['server/index.js'], {
  env: {
    ...process.env,
    PORT: String(PORT),
    CHASE_DB_PATH: dbFile,
    CHASE_ADMIN_USERNAME: ROOT_USER,
    CHASE_ADMIN_PASSWORD: ROOT_PASS,
    ADMIN_SESSION_SECRET: 'demote-test-secret-0123456789',
    SUPABASE_URL: '',
    SUPABASE_SERVICE_ROLE_KEY: '',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});

async function waitForHealth() {
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(`${BASE}/api/health`)).ok) return;
    } catch { /* starting */ }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('Server did not start in time');
}

async function api(route, { method = 'GET', body, token, expected = 200 } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE}${route}`, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const data = await res.json().catch(() => ({}));
  assert.equal(res.status, expected, `${method} ${route} expected ${expected}, got ${res.status}: ${JSON.stringify(data)}`);
  return data;
}

try {
  await waitForHealth();
  const root = (await api('/api/admin/login', { method: 'POST', body: { username: ROOT_USER, password: ROOT_PASS } })).token;

  const customer = (await api('/api/admin/users', {
    method: 'POST', token: root, expected: 201,
    body: { username: 'promoted.pat', fullName: 'Promoted Pat', email: 'pat@example.test', password: CUSTOMER_PASS },
  })).user;
  const staff = (await api(`/api/admin/users/${customer.id}/promote`, {
    method: 'POST', token: root, expected: 201, body: { confirm: true },
  })).admin;
  const staffTok = (await api('/api/admin/login', { method: 'POST', body: { username: 'promoted.pat', password: CUSTOMER_PASS } })).token;
  const owned = (await api('/api/admin/users', {
    method: 'POST', token: staffTok, expected: 201,
    body: { username: 'owned.pat', fullName: 'Owned', email: 'owned@example.test', password: CUSTOMER_PASS },
  })).user;

  const demoted = await api(`/api/admin/users/${customer.id}/demote`, {
    method: 'POST', token: root, body: { confirm: true },
  });
  assert.equal(demoted.ok, true);
  assert.equal(demoted.user.id, customer.id);
  assert.equal(demoted.reassignedCount, 1);

  await api('/api/admin/me', { token: staffTok, expected: 401 });
  await api('/api/admin/login', { method: 'POST', expected: 401, body: { username: 'promoted.pat', password: CUSTOMER_PASS } });

  const custTok = (await api('/api/auth/login', { method: 'POST', body: { username: 'promoted.pat', password: CUSTOMER_PASS } })).token;
  const me = await api('/api/auth/me', { token: custTok });
  assert.equal(me.user.id, customer.id);
  assert.equal(me.linkedAdmin, undefined, 'customer session has no staff handle');
  await api('/api/auth/switch-to-admin', { method: 'POST', token: custTok, expected: 403 });

  const after = (await api('/api/admin/users', { token: root })).users;
  assert.equal(after.find((u) => u.id === owned.id).ownerAdminId, null, 'their book returns to Super admin');
  assert.equal(after.find((u) => u.id === customer.id).id, customer.id, 'personal profile kept');
  assert.equal((await api('/api/admin/admins', { token: root })).admins.some((a) => a.id === staff.id), false);

  console.log('Demote promoted admin to customer (strip staff access, keep banking) passed!');
} finally {
  try { server.kill('SIGTERM'); } catch { /* ignore */ }
  fs.rmSync(tempDir, { recursive: true, force: true });
}
