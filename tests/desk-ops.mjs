/**
 * Desk ops: away coverage, snapshot caps, and promoted-admin inbox visibility.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PORT = Number(process.env.TEST_PORT || 3127);
const BASE = `http://127.0.0.1:${PORT}`;
const ROOT_USER = 'root@chase.test';
const ROOT_PASS = 'RootPassword123!';
const STAFF_PASS = 'StaffPassword123!';
const CUSTOMER_PASS = 'CustomerPass123!';
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chase-desk-ops-'));
const dbFile = path.join(tempDir, 'db.json');

const server = spawn(process.execPath, ['server/index.js'], {
  env: {
    ...process.env,
    PORT: String(PORT),
    CHASE_DB_PATH: dbFile,
    CHASE_ADMIN_USERNAME: ROOT_USER,
    CHASE_ADMIN_PASSWORD: ROOT_PASS,
    ADMIN_SESSION_SECRET: 'desk-ops-secret-0123456789',
    SUPABASE_URL: '',
    SUPABASE_SERVICE_ROLE_KEY: '',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});

async function waitForHealth() {
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(`${BASE}/api/health`)).ok) return;
    } catch {
      /* starting */
    }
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

  const deskA = (await api('/api/admin/admins', {
    method: 'POST', token: root, expected: 201,
    body: { username: 'desk.alpha', fullName: 'Desk Alpha', password: STAFF_PASS, role: 'admin' },
  })).admin;
  const deskB = (await api('/api/admin/admins', {
    method: 'POST', token: root, expected: 201,
    body: { username: 'desk.bravo', fullName: 'Desk Bravo', password: STAFF_PASS, role: 'admin' },
  })).admin;
  const tokA = (await api('/api/admin/login', { method: 'POST', body: { username: 'desk.alpha', password: STAFF_PASS } })).token;
  const tokB = (await api('/api/admin/login', { method: 'POST', body: { username: 'desk.bravo', password: STAFF_PASS } })).token;

  const customer = (await api('/api/admin/users', {
    method: 'POST', token: tokA, expected: 201,
    body: { username: 'pat.desk', fullName: 'Pat Desk', email: 'pat.desk@example.test', password: CUSTOMER_PASS },
  })).user;
  await api('/api/admin/me/support-contact', {
    method: 'PUT', token: tokB,
    body: { email: 'bravo@example.test', phone: '+1 (305) 555-0199' },
  });

  /* Coverage is required to go away. */
  await api('/api/admin/me/coverage', { method: 'PUT', token: tokA, expected: 400, body: { away: true } });

  /* B cannot see A's customer until coverage is on. */
  assert.equal((await api('/api/admin/messages', { token: tokB })).threads.some((t) => t.userId === customer.id), false);

  await api('/api/admin/me/coverage', {
    method: 'PUT', token: tokA,
    body: { away: true, coverageAdminId: deskB.id },
  });
  const meA = await api('/api/admin/me', { token: tokA });
  assert.equal(meA.admin.away, true);
  assert.equal(meA.admin.coverageAdminId, deskB.id);
  assert.ok(meA.admin.coverageOptions.some((o) => o.id === deskB.id));

  const bThreads = (await api('/api/admin/messages', { token: tokB })).threads;
  const covered = bThreads.find((t) => t.userId === customer.id);
  assert.ok(covered, 'coverage admin sees the away desk’s chats');
  assert.equal(covered.covering, true);

  const custTok = (await api('/api/auth/login', { method: 'POST', body: { username: 'pat.desk', password: CUSTOMER_PASS } })).token;
  const inbox = await api('/api/messages', { token: custTok });
  assert.deepEqual(inbox.supportContact, { email: 'bravo@example.test', phone: '+1 (305) 555-0199' });

  await api('/api/messages', { method: 'POST', token: custTok, expected: 201, body: { body: 'Need help while Alpha is out.' } });
  assert.equal((await api('/api/admin/messages', { token: tokB })).threads.find((t) => t.userId === customer.id).unreadForAdmin, 1);
  await api(`/api/admin/users/${customer.id}/messages`, {
    method: 'POST', token: tokB, expected: 201,
    body: { body: 'Bravo covering — I can help.' },
  });

  /* Back on desk: coverage ends. */
  await api('/api/admin/me/coverage', { method: 'PUT', token: tokA, body: { away: false, coverageAdminId: deskB.id } });
  assert.equal((await api('/api/admin/messages', { token: tokB })).threads.some((t) => t.userId === customer.id), false);

  /* Disable with coverage (ownership stays with A). */
  await api(`/api/admin/admins/${deskA.id}`, {
    method: 'PUT', token: root,
    body: { status: 'disabled', lockMessage: 'Away from desk.', coverageAdminId: deskB.id },
  });
  assert.ok((await api('/api/admin/messages', { token: tokB })).threads.some((t) => t.userId === customer.id));

  /* Snapshot cap: oldest messages drop after 200. */
  const capUser = (await api('/api/admin/users', {
    method: 'POST', token: tokB, expected: 201,
    body: { username: 'cap.user', fullName: 'Cap User', email: 'cap@example.test', password: CUSTOMER_PASS },
  })).user;
  const capTok = (await api('/api/auth/login', { method: 'POST', body: { username: 'cap.user', password: CUSTOMER_PASS } })).token;
  for (let i = 0; i < 205; i += 1) {
    await api('/api/messages', { method: 'POST', token: capTok, expected: 201, body: { body: `msg-${i}` } });
  }
  const stored = (await api('/api/messages', { token: capTok })).messages;
  assert.equal(stored.length, 200, 'messages are capped at 200');
  assert.equal(stored[0].body, 'msg-204', 'newest message is kept');
  assert.equal(stored.some((m) => m.body === 'msg-0'), false, 'oldest messages are dropped');

  console.log('Desk ops (away coverage, support-number handoff, message cap) passed!');
} finally {
  try { server.kill('SIGTERM'); } catch { /* ignore */ }
  fs.rmSync(tempDir, { recursive: true, force: true });
}
